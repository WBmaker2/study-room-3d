import type { SoundId } from '../domain/types';

export type SoundOption = {
  id: SoundId;
  label: string;
  hint: string;
  file?: string;
};

/** 배경음 선택지. 파일은 `/sounds/<file>`에서 지연 로드하고 오프라인 캐시는 서비스 워커가 맡는다. */
export const SOUND_OPTIONS: readonly SoundOption[] = [
  { id: 'none', label: '무음', hint: '소리 없이 조용히' },
  { id: 'rain', label: '빗소리', hint: '창밖에 비가 내려요', file: 'sounds/rain.mp3' },
  { id: 'library', label: '도서관', hint: '책장 넘기는 소리', file: 'sounds/library.mp3' },
  { id: 'fire', label: '모닥불', hint: '타닥타닥 따뜻하게', file: 'sounds/fire.mp3' },
  { id: 'cafe', label: '카페', hint: '잔잔한 카페 소음', file: 'sounds/cafe.mp3' },
  { id: 'white', label: '백색소음', hint: '집중을 덮는 고른 소리', file: 'sounds/white.mp3' },
  { id: 'waves', label: '파도', hint: '느린 파도 소리', file: 'sounds/waves.mp3' },
] as const;

export const SOUND_IDS: readonly SoundId[] = SOUND_OPTIONS.map((o) => o.id);

export const SOUND_FILES: Record<Exclude<SoundId, 'none'>, string> = {
  rain: 'sounds/rain.mp3',
  library: 'sounds/library.mp3',
  fire: 'sounds/fire.mp3',
  cafe: 'sounds/cafe.mp3',
  white: 'sounds/white.mp3',
  waves: 'sounds/waves.mp3',
};

export function soundLabel(id: SoundId): string {
  return SOUND_OPTIONS.find((o) => o.id === id)?.label ?? '무음';
}
