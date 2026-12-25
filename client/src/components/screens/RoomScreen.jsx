import React from 'react';
import RoomShare from '../RoomShare';
import ConnectionStatus from '../ConnectionStatus';
import GamePicker from '../../features/games/GamePicker';
import CategoryPicker from '../setup/CategoryPicker';
import ClueModePicker from '../setup/ClueModePicker';
import Lobby from '../game/Lobby';
import Chatbox from '../game/Chatbox';
import {
  Descriptions,
  Discussion,
  Voting,
  Results,
  GuessNumberScreen,
  GuessNumberConfirmationScreen,
  NeverSayDoQuestionScreen,
  NeverSayDoPredictionScreen,
  DrawingImposterScreen,
  GuessTheLieStatementScreen,
  GuessTheLieVoteScreen,
  MafiaNightScreen,
  MafiaDayScreen,
  MafiaVoteScreen,
  DrawingVotingScreen,
} from '../game/PhaseScreens';

export default function RoomScreen({
  room,
  assignment,
  results,
  personalResults,
  description,
  setDescription,
  error,
  setupStep,
  theme,
  currentPlayer,
  form,
  chooseGame,
  chooseCategories,
  chooseClueMode,
  goBackSetupStep,
  canGoBackSetup,
  start,
  submitDescription,
  vote,
  emit,
  leaveRoom,
  returnToLobby,
  playAgain,
  chooseAnotherGame,
  exitGame,
  liveDrawings,
  predictionOwnership,
  muted,
  toggleMuted,
  reconnecting,
  recoveryToast,
}) {
  return (
    <main className={`shell theme-${theme}`}>
      <ConnectionStatus reconnecting={reconnecting} roomCode={room.code} toast={recoveryToast} />
      <header className="topbar">
        <div className="masthead">
          <span className="mark">IF</span>
          <span>IF IMPOSTER AND FRIENDS</span>
        </div>

        <RoomShare code={room.code} />
        <button
          type="button"
          className="secondary sound-toggle"
          onClick={toggleMuted}
          aria-pressed={!muted}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
        >
          {muted ? '🔇 Sound Off' : '🔊 Sound On'}
        </button>
        <button className="secondary leave-button" onClick={leaveRoom}>Exit Game</button>
        <span className="room-pill">ROOM {room.code}</span>
      </header>

      <section className="game">
        <div className="phase">
          <span>ROUND {String(room.roundNumber || 1).padStart(2, '0')}</span>
          <strong>{room.phase.replace('-', ' ')}</strong>
        </div>

        {room.phase === 'lobby' && currentPlayer?.isAdmin && canGoBackSetup && (
          <button type="button" className="secondary" onClick={goBackSetupStep}>← Back</button>
        )}

        {room.phase === 'lobby' && currentPlayer?.isAdmin && setupStep === 'game' && (
          <GamePicker chooseGame={chooseGame} />
        )}

        {room.phase === 'lobby' && currentPlayer?.isAdmin && setupStep === 'categories' && (
          <CategoryPicker selected={room.categoryIds} chooseCategories={chooseCategories} />
        )}

        {room.phase === 'lobby' && currentPlayer?.isAdmin && setupStep === 'clue' && (
          <ClueModePicker chooseClueMode={chooseClueMode} />
        )}

        {room.phase === 'lobby' && (setupStep === 'ready' || !currentPlayer?.isAdmin) && (
          <Lobby room={room} currentPlayer={currentPlayer} start={start} error={error} emit={emit} leaveRoom={leaveRoom} />
        )}

        {room.phase === 'descriptions' && (
          <Descriptions
            assignment={assignment}
            room={room}
            value={description}
            setValue={setDescription}
            submit={submitDescription}
            clueMode={room.clueMode}
          />
        )}

        {room.phase === 'guessing' && room.modeId === 'guess-number' && (
          <GuessNumberScreen assignment={assignment} room={room} emit={emit} />
        )}

        {room.phase === 'confirmation' && room.modeId === 'guess-number' && (
          <GuessNumberConfirmationScreen assignment={assignment} room={room} emit={emit} />
        )}

        {room.phase === 'questions' && room.modeId === 'never-say-do' && (
          <NeverSayDoQuestionScreen assignment={assignment} emit={emit} />
        )}

        {room.phase === 'predictions' && room.modeId === 'never-say-do' && (
          <NeverSayDoPredictionScreen room={room} assignment={assignment} emit={emit} predictionOwnership={predictionOwnership} />
        )}

        {room.phase === 'drawing' && room.modeId === 'drawing-imposter' && (
            <DrawingImposterScreen assignment={assignment} room={room} emit={emit} liveDrawings={liveDrawings} currentPlayer={currentPlayer} />
        )}

        {room.phase === 'voting' && room.modeId === 'drawing-imposter' && (
          <DrawingVotingScreen room={room} currentPlayer={currentPlayer} vote={vote} />
        )}

        {room.phase === 'statements' && room.modeId === 'guess-the-lie' && (
          <GuessTheLieStatementScreen room={room} emit={emit} />
        )}

        {room.phase === 'voting' && room.modeId === 'guess-the-lie' && (
          <GuessTheLieVoteScreen room={room} emit={emit} />
        )}

        {room.phase === 'night' && room.modeId === 'mafia-mystery' && (
          <MafiaNightScreen assignment={assignment} room={room} emit={emit} />
        )}

        {room.phase === 'day' && room.modeId === 'mafia-mystery' && (
          <MafiaDayScreen room={room} currentPlayer={currentPlayer} emit={emit} />
        )}

        {room.phase === 'voting' && room.modeId === 'mafia-mystery' && (
          <MafiaVoteScreen room={room} emit={emit} />
        )}

        {room.phase === 'discussion' && (
          <Discussion room={room} startVoting={() => emit('round:start-voting')} />
        )}

        {room.phase === 'voting' && room.modeId === 'aware-imposter' && <Voting room={room} currentPlayer={currentPlayer} vote={vote} error={error} />}
        {room.phase === 'voting' && room.modeId === 'unaware-imposter' && <Voting room={room} currentPlayer={currentPlayer} vote={vote} error={error} />}
        {room.phase === 'results' && <Results results={results || room.lastResult} personalResults={personalResults} room={room} playAgain={playAgain} chooseAnotherGame={chooseAnotherGame} exitGame={exitGame} isAdmin={currentPlayer?.isAdmin} />}
        {room.phase === 'ended' && (
          <div className="content">
            <p className="eyebrow">Game ended</p>
            <h1>Not enough players remain.</h1>
            <p className="subtle">At least two active players are needed to start another round.</p>
            {currentPlayer?.isAdmin && <button className="primary" onClick={returnToLobby}>Return to lobby <span>→</span></button>}
            <button className="secondary" onClick={leaveRoom}>Exit game</button>
          </div>
        )}
      </section>
      <Chatbox room={room} currentPlayer={currentPlayer} emit={emit} />
    </main>
  );
}
