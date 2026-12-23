import type { SoundId } from '../domain/types';

export type ChimeKind = 'focusDone' | 'breakDone';

export type AudioEngine = {
  /** 사용자 제스처 안에서 호출: AudioContext를 만들거나 재개한다. */
  unlock(): void;
  playChime(kind: ChimeKind): void;
  /** 배경음 선택. 'none'이면 멈춘다. 사용자 제스처 안에서 호출해야 재생된다. */
  setBackground(soundId: SoundId, volume: number): void;
  setVolume(volume: number): void;
  pauseBackground(): void;
  resumeBackground(): void;
  stopAll(): void;
};

export type AudioEngineOptions = {
  onBackgroundError?: (soundId: SoundId) => void;
};

const SOUND_FILES: Record<Exclude<SoundId, 'none'>, string> = {
  rain: 'sounds/rain.mp3',
  library: 'sounds/library.mp3',
  fire: 'sounds/fire.mp3',
};

function resolveAsset(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/?$/, '/')}${path.replace(/^\//, '')}`;
}

export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  let ctx: AudioContext | null = null;
  let currentSound: SoundId = 'none';
  let currentVolume = 0.6;
  let bgAudio: HTMLAudioElement | null = null;
  let pausedByHide = false;
  let errorReportedFor: SoundId | null = null;

  const ensureContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  };

  const stopBackground = () => {
    if (bgAudio) {
      bgAudio.pause();
      bgAudio.removeAttribute('src');
      bgAudio.load();
      bgAudio = null;
    }
    pausedByHide = false;
  };

  const startTone = (
    context: AudioContext,
    frequency: number,
    startAt: number,
    duration: number,
    peak: number,
  ) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain).connect(context.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.05);
  };

  return {
    unlock() {
      ensureContext();
    },

    playChime(kind) {
      const context = ensureContext();
      if (!context) return;
      try {
        const now = context.currentTime + 0.02;
        if (kind === 'focusDone') {
          // 차분한 두 음: E5 → A5
          startTone(context, 659.25, now, 0.45, 0.11);
          startTone(context, 880, now + 0.2, 0.7, 0.12);
        } else {
          // 휴식 종료: A5 → E5, 더 짧고 부드럽게
          startTone(context, 880, now, 0.35, 0.07);
          startTone(context, 659.25, now + 0.16, 0.5, 0.07);
        }
      } catch {
        // 소리를 못 내도 기능은 계속 동작한다.
      }
    },

    setBackground(soundId, volume) {
      currentVolume = Math.min(1, Math.max(0, volume));
      if (soundId === currentSound && (soundId === 'none' || bgAudio)) {
        if (bgAudio) bgAudio.volume = currentVolume;
        return;
      }
      currentSound = soundId;
      stopBackground();
      errorReportedFor = null;
      if (soundId === 'none' || typeof Audio === 'undefined') return;

      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'none';
      audio.volume = currentVolume;
      audio.src = resolveAsset(SOUND_FILES[soundId]);
      bgAudio = audio;
      const playPromise = audio.play();
      if (playPromise) {
        playPromise.catch(() => {
          if (errorReportedFor !== soundId) {
            errorReportedFor = soundId;
            options.onBackgroundError?.(soundId);
          }
        });
      }
    },

    setVolume(volume) {
      currentVolume = Math.min(1, Math.max(0, volume));
      if (bgAudio) bgAudio.volume = currentVolume;
    },

    pauseBackground() {
      if (bgAudio && !bgAudio.paused) {
        bgAudio.pause();
        pausedByHide = true;
      }
    },

    resumeBackground() {
      if (bgAudio && pausedByHide && currentSound !== 'none') {
        pausedByHide = false;
        const playPromise = bgAudio.play();
        if (playPromise) playPromise.catch(() => undefined);
      }
    },

    stopAll() {
      currentSound = 'none';
      stopBackground();
    },
  };
}
