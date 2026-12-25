import { useCallback, useEffect, useRef, useState } from 'react';

function readMutedPreference() {
  try {
    return localStorage.getItem('imposter_muted') === 'true';
  } catch {
    return false;
  }
}

function vibrate(pattern) {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Haptics are optional on unsupported devices.
    }
  }
}

function tone(context, frequency, startTime, duration, options = {}) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const endTime = startTime + duration;

  oscillator.type = options.type || 'sine';
  oscillator.frequency.setValueAtTime(frequency, startTime);
  if (options.endFrequency) {
    oscillator.frequency.linearRampToValueAtTime(options.endFrequency, endTime);
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(options.volume || 0.08, startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, endTime);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startTime);
  oscillator.stop(endTime + 0.01);
}

export default function useSoundEffects() {
  const [muted, setMuted] = useState(readMutedPreference);
  const mutedRef = useRef(muted);
  const contextRef = useRef(null);
  mutedRef.current = muted;

  const getAudioContext = useCallback(() => {
    if (contextRef.current || typeof window === 'undefined') {
      return contextRef.current;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      try {
        contextRef.current = new AudioContextClass();
      } catch {
        return null;
      }
    }
    return contextRef.current;
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      const context = getAudioContext();
      if (context?.state === 'suspended') {
        context.resume().catch(() => {});
      }
    };

    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [getAudioContext]);

  useEffect(() => {
    try {
      localStorage.setItem('imposter_muted', String(muted));
    } catch {
      // Audio preference storage is optional.
    }
  }, [muted]);

  const playSound = useCallback((cue) => {
    if (cue === 'message') {
      vibrate(40);
    } else if (cue === 'confirm') {
      vibrate(50);
    } else if (cue === 'reveal') {
      vibrate([60, 40, 80]);
    }

    if (mutedRef.current) return;
    const context = getAudioContext();
    if (!context || context.state !== 'running') {
      return;
    }

    const now = context.currentTime + 0.01;
    if (cue === 'tick') {
      tone(context, 880, now, 0.06, { type: 'triangle', volume: 0.055 });
    } else if (cue === 'message') {
      tone(context, 523, now, 0.12, { volume: 0.045 });
      tone(context, 659, now + 0.13, 0.12, { volume: 0.045 });
    } else if (cue === 'confirm') {
      tone(context, 440, now, 0.1, { endFrequency: 880, type: 'triangle' });
    } else if (cue === 'reveal') {
      tone(context, 523, now, 0.28, { endFrequency: 659, volume: 0.06 });
      tone(context, 659, now + 0.12, 0.3, { endFrequency: 784, volume: 0.055 });
      tone(context, 784, now + 0.24, 0.36, { endFrequency: 1047, volume: 0.05 });
    }
  }, [getAudioContext]);

  const toggleMuted = useCallback(() => {
    setMuted((current) => !current);
  }, []);

  return { muted, toggleMuted, playSound };
}
