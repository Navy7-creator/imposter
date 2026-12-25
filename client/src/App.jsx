import React, { useCallback, useEffect, useRef, useState } from 'react';
import WelcomeScreen from './components/screens/WelcomeScreen';
import RoomScreen from './components/screens/RoomScreen';
import ConnectionStatus from './components/ConnectionStatus';
import useSoundEffects from './utils/useSoundEffects';

const SESSION_STORAGE_KEY = 'imposter_session';

function readSavedSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) || 'null');
    return saved && saved.roomCode && saved.playerId && saved.sessionToken ? saved : null;
  } catch {
    return null;
  }
}

function readInviteRoom() {
  const requestedRoom = new URLSearchParams(window.location.search).get('room') || '';
  const sanitizedRoom = requestedRoom.replace(/[^A-Za-z2-7]/g, '').toUpperCase();
  return /^[A-Z2-7]{4,8}$/.test(sanitizedRoom) ? sanitizedRoom : '';
}

export default function App({ socket }) {
  const { muted, toggleMuted, playSound } = useSoundEffects();
  // Core room state that drives the whole game flow.
  const [room, setRoom] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [results, setResults] = useState(null);
  const [personalResults, setPersonalResults] = useState({});
  const [savedSession, setSavedSession] = useState(readSavedSession);
  const [directRoom, setDirectRoom] = useState(readInviteRoom);
  const [showSplash, setShowSplash] = useState(!directRoom && !savedSession);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [liveDrawings, setLiveDrawings] = useState({});
  const [predictionOwnership, setPredictionOwnership] = useState([]);
  const [reconnecting, setReconnecting] = useState(false);
  const [recoveryToast, setRecoveryToast] = useState('');
  const reconnectOptOut = useRef(Boolean(directRoom));
  const handledSocketOpen = useRef(false);
  const savedSessionRef = useRef(savedSession);
  const directRoomRef = useRef(directRoom);
  const autoReconnectStarted = useRef(false);
  const recoveryToastTimer = useRef(null);
  savedSessionRef.current = savedSession;
  directRoomRef.current = directRoom;

  // Player form + session values used before joining a room.
  const [form, setForm] = useState(() => ({
    code: directRoom || savedSession?.roomCode || '',
    playerId: directRoom ? crypto.randomUUID() : savedSession?.playerId || sessionStorage.getItem('imposter-tab-id') || crypto.randomUUID(),
    name: directRoom ? '' : savedSession?.playerName || '',
    avatar: savedSession?.avatar || localStorage.getItem('imposter-avatar') || '😀',
    avatarColor: savedSession?.avatarColor || localStorage.getItem('imposter-avatar-color') || 'cyan',
  }));

  // Round-specific values for submissions and errors.
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  // Setup flow keeps the host's configuration steps easy to follow.
  const [setupStep, setSetupStep] = useState('game');
  const [entryStep, setEntryStep] = useState(directRoom || savedSession ? 'form' : 'choice');
  const [entryMode, setEntryMode] = useState(directRoom || savedSession ? 'join' : 'create');
  const [theme, setTheme] = useState(() => localStorage.getItem('imposter-theme') || 'neon-canteen');
  const roomRef = useRef(room);
  const setupStepRef = useRef(setupStep);
  const setupTrailRef = useRef([]);
  const roomNavigationRef = useRef({ code: null, url: null });
  roomRef.current = room;
  setupStepRef.current = setupStep;

  const clearInviteParameter = useCallback(() => {
    if (new URLSearchParams(window.location.search).has('room')) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    setDirectRoom('');
  }, []);

  const beginRoomNavigation = useCallback((roomCode, initialStep = 'game') => {
    if (roomNavigationRef.current.code !== roomCode) {
      roomNavigationRef.current = {
        code: roomCode,
        url: `${window.location.pathname}${window.location.search}${window.location.hash}`,
      };
      setupTrailRef.current = [initialStep];
      const historyState = { imposterRoomCode: roomCode };
      window.history.pushState(historyState, '', roomNavigationRef.current.url);
      window.history.pushState(historyState, '', roomNavigationRef.current.url);
      return;
    } else if (!setupTrailRef.current.length) {
      setupTrailRef.current = [initialStep];
    }

    if (window.history.state?.imposterRoomCode !== roomCode) {
      window.history.pushState(
        { imposterRoomCode: roomCode },
        '',
        roomNavigationRef.current.url,
      );
    }
  }, []);

  const resetRoomNavigation = useCallback(() => {
    setupTrailRef.current = [];
    roomNavigationRef.current = { code: null, url: null };
  }, []);

  const navigateSetupStep = useCallback((step, resetHistory = false) => {
    const trail = setupTrailRef.current;
    if (resetHistory || !trail.length) {
      setupTrailRef.current = [step];
    } else if (trail[trail.length - 1] !== step) {
      trail.push(step);
    }
    setupStepRef.current = step;
    setSetupStep(step);
  }, []);

  const goBackSetupStep = useCallback(() => {
    const trail = setupTrailRef.current;
    if (trail.length > 1) trail.pop();
    const previousStep = trail[trail.length - 1] || setupStepRef.current;
    setupStepRef.current = previousStep;
    setSetupStep(previousStep);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const activeRoom = roomRef.current;
      if (!activeRoom || roomNavigationRef.current.code !== activeRoom.code) return;

      if (activeRoom.phase === 'lobby') goBackSetupStep();
      window.history.pushState(
        { imposterRoomCode: activeRoom.code },
        '',
        roomNavigationRef.current.url || window.location.pathname,
      );
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [goBackSetupStep]);

  const clearSessionAndReturnHome = useCallback((message) => {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSavedSession(null);
    setRoom(null);
    setAssignment(null);
    setResults(null);
    setLiveDrawings({});
    setPredictionOwnership([]);
    setForm((current) => ({ ...current, code: '' }));
    setEntryStep('choice');
    setEntryMode('create');
    setShowSplash(false);
    setReconnecting(false);
    setError(message || 'That game room has ended.');
    clearInviteParameter();
    resetRoomNavigation();
    window.history.replaceState({}, '', window.location.pathname);
    socket.disconnect();
  }, [clearInviteParameter, resetRoomNavigation, socket]);

  useEffect(() => {
    const showRecoveryToast = (message) => {
      setRecoveryToast(message);
      window.clearTimeout(recoveryToastTimer.current);
      recoveryToastTimer.current = window.setTimeout(() => setRecoveryToast(''), 2000);
    };
    const joined = ({ room: joinedRoom, player, sessionToken }) => {
      setRoom(joinedRoom);
      setResults(joinedRoom.lastResult || null);
      setLiveDrawings(joinedRoom.liveDrawings || {});
      setAssignment(null);
      setupStepRef.current = 'game';
      setSetupStep('game');
      if (player && sessionToken) {
        const nextSession = {
          roomCode: joinedRoom.code,
          playerId: player.id,
          playerName: player.name,
          avatar: player.avatar,
          avatarColor: player.avatarColor,
          sessionToken,
        };
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
        setSavedSession(nextSession);
        reconnectOptOut.current = false;
      }
      setReconnecting(false);
      clearInviteParameter();
      beginRoomNavigation(joinedRoom.code);
    };
    const updated = (nextRoom) => { setRoom(nextRoom); setResults(nextRoom.lastResult || null); setLiveDrawings(nextRoom.liveDrawings || {}); };
    const assigned = (nextAssignment) => setAssignment(nextAssignment);
    const roundResults = (nextResults) => {
      setResults(nextResults);
      playSound('reveal');
    };
    const personal = (nextResults) => setPersonalResults(nextResults);
    const chatMessage = (message) => {
      if (
        message.senderId !== form.playerId
        && (message.audienceType === 'WHISPER' || message.audienceType === 'EXCLUDE')
      ) {
        playSound('message');
      }
      setRoom((current) => {
        if (!current || current.chat.some((item) => item.timestamp === message.timestamp && item.senderId === message.senderId)) return current;
        return { ...current, chat: [...current.chat, message].slice(-100) };
      });
    };
    const reconnected = ({ room: restoredRoom, player, privateAssignment }) => {
      setRoom(restoredRoom);
      setResults(restoredRoom.lastResult || null);
      setLiveDrawings(restoredRoom.liveDrawings || {});
      setAssignment(privateAssignment || null);
      if (restoredRoom.phase === 'lobby') {
        setupStepRef.current = 'ready';
        setSetupStep('ready');
      }
      clearInviteParameter();
      beginRoomNavigation(
        restoredRoom.code,
        restoredRoom.phase === 'lobby' ? 'ready' : setupStepRef.current,
      );
      setForm((current) => ({
        ...current,
        code: restoredRoom.code,
        playerId: player.id,
        name: player.name,
        avatar: player.avatar,
        avatarColor: player.avatarColor,
      }));
      setReconnecting(false);
      setError('');
      showRecoveryToast('✅ Back in the game!');
    };
    const playerReconnected = ({ playerId }) => setRoom((current) => current && ({
      ...current,
      players: current.players.map((player) => player.id === playerId ? { ...player, connected: true } : player),
    }));
    const roomClosed = (data) => clearSessionAndReturnHome(data?.message || 'That game room has ended.');
    const kicked = (data) => clearSessionAndReturnHome(data?.message || 'Your room session is no longer available.');
    const predictionOwner = ({ questionIds }) => setPredictionOwnership(questionIds || []);
    const drawingStroke = ({ playerId, stroke }) => {
      if (playerId === form.playerId) return;
      setLiveDrawings((current) => {
        if (stroke?.type === 'clear') return { ...current, [playerId]: [] };
        if (stroke?.type === 'start') return { ...current, [playerId]: [...(current[playerId] || []), { strokeId: stroke.strokeId, points: [stroke.point], color: stroke.color, erase: stroke.erase }] };
        if (stroke?.type === 'move') return { ...current, [playerId]: (current[playerId] || []).map((item) => item.strokeId === stroke.strokeId ? { ...item, points: [...item.points, stroke.point] } : item) };
        return current;
      });
    };
    socket.on('room:joined', joined);
    socket.on('room:updated', updated);
    socket.on('round:assignment', assigned);
    socket.on('round:results', roundResults);
    socket.on('round:personal-results', personal);
    socket.on('room:chat', chatMessage);
    socket.on('round:prediction-ownership', predictionOwner);
    socket.on('round:drawing:stroke', drawingStroke);
    socket.on('RECONNECT_SUCCESS', reconnected);
    socket.on('PLAYER_RECONNECTED', playerReconnected);
    socket.on('ROOM_CLOSED', roomClosed);
    socket.on('KICKED', kicked);

    const onConnectionChange = (status) => {
      if (status === 'open') {
        if (handledSocketOpen.current) return;
        handledSocketOpen.current = true;
        const session = readSavedSession();
        if (session && !directRoomRef.current && !reconnectOptOut.current) {
          setReconnecting(true);
          socket.emit('reconnect_player', {
            roomCode: session.roomCode,
            playerId: session.playerId,
            sessionToken: session.sessionToken,
          });
        } else {
          setReconnecting(false);
        }
      } else {
        handledSocketOpen.current = false;
        if (status === 'closed' && readSavedSession() && !directRoomRef.current) {
          setReconnecting(true);
        } else if (status === 'disconnected') {
          setReconnecting(false);
        }
      }
    };
    socket.onConnection(onConnectionChange);

    if (!autoReconnectStarted.current && savedSessionRef.current && !directRoomRef.current) {
      autoReconnectStarted.current = true;
      reconnectOptOut.current = false;
      setReconnecting(true);
      socket.connect();
    }
    return () => {
      window.clearTimeout(recoveryToastTimer.current);
      socket.off('room:joined', joined);
      socket.off('room:updated', updated);
      socket.off('round:assignment', assigned);
      socket.off('round:results', roundResults);
      socket.off('round:personal-results', personal);
      socket.off('room:chat', chatMessage);
      socket.off('round:prediction-ownership', predictionOwner);
      socket.off('round:drawing:stroke', drawingStroke);
      socket.off('RECONNECT_SUCCESS', reconnected);
      socket.off('PLAYER_RECONNECTED', playerReconnected);
      socket.off('ROOM_CLOSED', roomClosed);
      socket.off('KICKED', kicked);
      socket.offConnection(onConnectionChange);
    };
  }, [
    socket,
    form.playerId,
    playSound,
    clearSessionAndReturnHome,
    clearInviteParameter,
    beginRoomNavigation,
  ]);

  useEffect(() => () => window.clearTimeout(recoveryToastTimer.current), []);

  useEffect(() => {
    if (!['questions', 'voting', 'predictions'].includes(room?.phase) || typeof room.timerDeadline !== 'number') {
      return undefined;
    }

    let lastSecond = Math.ceil(room.timerDeadline - Date.now() / 1000);
    const timer = window.setInterval(() => {
      const secondsRemaining = Math.ceil(room.timerDeadline - Date.now() / 1000);
      if (secondsRemaining > 0 && secondsRemaining <= 5 && secondsRemaining !== lastSecond) {
        playSound('tick');
      }
      lastSecond = secondsRemaining;
    }, 200);
    return () => window.clearInterval(timer);
  }, [room?.phase, room?.timerDeadline, playSound]);

  // Shared socket helper keeps all event calls consistent and error-aware.
  const emit = useCallback((event, payload = {}) =>
    new Promise((resolve) => {
      socket.emit(event, payload, (response) => {
        if (response?.error) {
          setError(response.error);
        } else {
          setError('');
          if (['round:vote', 'round:guess-lie-vote', 'round:mafia-vote', 'round:prediction', 'round:confirm-guess'].includes(event)) {
            playSound('confirm');
          }
        }
        resolve(response);
      });
    }), [socket, playSound]);

  // Join flow is separated so it is easier to debug entry validation.
  const join = async (event) => {
    event.preventDefault();

    if (!form.name.trim()) {
      setError('Your name is missing. Even aliases count.');
      return;
    }

    if (entryMode === 'join' && !form.code.trim()) {
      setError('Enter the room code first. The room cannot read minds.');
      return;
    }

    sessionStorage.setItem('imposter-tab-id', form.playerId);
    reconnectOptOut.current = true;
    socket.connect();

    const response = await emit('room:join', form);
    if (response?.error) return;
  };

  // Round actions are grouped by responsibility.
  const start = () => emit('round:start');
  const submitDescription = async () => {
    await emit('round:description', { description });
    setDescription('');
  };
  const leaveRoom = async () => {
    const response = await emit('room:leave');
    if (!response?.error) {
      setConfirmLeave(false);
      setShowSplash(false);
      setRoom(null);
      setAssignment(null);
      setResults(null);
      setLiveDrawings({});
      setPredictionOwnership([]);
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      setSavedSession(null);
      setForm((current) => ({ ...current, code: '' }));
      setEntryStep('choice');
      setEntryMode('create');
      resetRoomNavigation();
      clearInviteParameter();
      window.history.replaceState({}, '', window.location.pathname);
      socket.disconnect();
    }
  };
  const requestLeave = () => setConfirmLeave(true);
  const returnToLobby = async () => {
    const response = await emit('room:return-lobby');
    if (!response?.error) navigateSetupStep('ready', true);
  };
  const playAgain = () => emit('room:play-again');
  const chooseAnotherGame = async () => {
    const response = await emit('room:return-lobby');
    if (!response?.error) navigateSetupStep('game', true);
  };
  const exitGame = requestLeave;
  const vote = (targetId) => emit('round:vote', { targetId });
  const chooseGame = async (modeId) => {
    const response = await emit('room:mode', { modeId });
    if (!response?.error) navigateSetupStep(modeId.includes('imposter') ? 'categories' : 'ready');
  };
  const chooseCategories = async (categoryIds) => {
    const response = await emit('room:categories', { categoryIds });
    if (!response?.error) navigateSetupStep('clue');
  };
  const chooseClueMode = async (clueMode) => {
    const response = await emit('room:clue-mode', { clueMode });
    if (!response?.error) navigateSetupStep('ready');
  };
  useEffect(() => {
    const handlePopState = () => {
      const activeRoom = roomRef.current;
      if (!activeRoom || roomNavigationRef.current.code !== activeRoom.code) return;

      if (activeRoom.phase === 'lobby') goBackSetupStep();
      window.history.pushState(
        { imposterRoomCode: activeRoom.code },
        '',
        roomNavigationRef.current.url || window.location.pathname,
      );
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [goBackSetupStep]);
  const changeTheme = (themeId) => {
    setTheme(themeId);
    localStorage.setItem('imposter-theme', themeId);
  };
  const changeAvatar = (avatar) => {
    setForm((current) => ({ ...current, avatar }));
    localStorage.setItem('imposter-avatar', avatar);
  };
  const changeAvatarColor = (avatarColor) => {
    setForm((current) => ({ ...current, avatarColor }));
    localStorage.setItem('imposter-avatar-color', avatarColor);
  };

  if (showSplash && !room) {
    return <SplashScreen onPlay={() => setShowSplash(false)} />;
  }

  if (!room) {
    return (
      <>
      <ConnectionStatus
        reconnecting={reconnecting}
        roomCode={savedSession?.roomCode || form.code}
        toast={recoveryToast}
      />
      <WelcomeScreen
        form={form}
        setForm={setForm}
        error={error}
        entryStep={entryStep}
        setEntryStep={setEntryStep}
        entryMode={entryMode}
        setEntryMode={setEntryMode}
        theme={theme}
        changeTheme={changeTheme}
        changeAvatar={changeAvatar}
        changeAvatarColor={changeAvatarColor}
        join={join}
        directInvite={Boolean(directRoom)}
        onBackFromInvite={() => {
          clearInviteParameter();
          setEntryStep('choice');
          setEntryMode('create');
        }}
      />
      </>
    );
  }

  const currentPlayer = room.players.find((player) => player.id === form.playerId);

  return (
    <>
      <RoomScreen
      room={room}
      assignment={assignment}
      results={results}
      personalResults={personalResults}
      description={description}
      setDescription={setDescription}
      error={error}
      setupStep={setupStep}
      theme={theme}
      currentPlayer={currentPlayer}
      form={form}
      chooseGame={chooseGame}
      chooseCategories={chooseCategories}
      chooseClueMode={chooseClueMode}
      goBackSetupStep={goBackSetupStep}
      canGoBackSetup={setupTrailRef.current.length > 1}
      start={start}
      submitDescription={submitDescription}
      vote={vote}
      emit={emit}
      leaveRoom={requestLeave}
      returnToLobby={returnToLobby}
      playAgain={playAgain}
      chooseAnotherGame={chooseAnotherGame}
        exitGame={exitGame}
        liveDrawings={liveDrawings}
        predictionOwnership={predictionOwnership}
          muted={muted}
          toggleMuted={toggleMuted}
          reconnecting={reconnecting}
          recoveryToast={recoveryToast}
      />
      {confirmLeave && <LeaveDialog cancel={() => setConfirmLeave(false)} leave={leaveRoom} />}
    </>
  );
}

function SplashScreen({ onPlay }) {
  return <main className="splash theme-neon-canteen"><div className="splash-art" aria-hidden="true"><span>👁️</span><span>🎭</span><span>🕵️</span></div><p className="splash-kicker">A party game of clues, chaos, and suspicion</p><h1>IF Imposter<br /><em>and Friends</em></h1><div className="splash-orbit" aria-hidden="true"><span>?</span><span>🤫</span><span>🔍</span></div><button className="primary splash-play" onClick={onPlay}>Play <span>→</span></button></main>;
}

function LeaveDialog({ cancel, leave }) {
  return <div className="dialog-backdrop" role="presentation"><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="leave-title"><p className="eyebrow">Exit room</p><h2 id="leave-title">Exit game?</h2><p>Are you sure you want to leave IF Imposter and Friends?</p><div><button className="secondary" onClick={cancel}>Cancel</button><button className="primary" onClick={leave}>Exit Game</button></div></section></div>;
}
