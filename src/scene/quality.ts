export type QualityOptions = {
  dpr?: number;
  minDpr?: number;
  step?: number;
  thresholdMs?: number;
  sampleSize?: number;
  maxDowngrades?: number;
  warmupFrames?: number;
};

export type QualityDecision = {
  dpr: number;
  changed: boolean;
  suggest2d: boolean;
};

export type QualityGovernor = {
  readonly dpr: number;
  readonly downgrades: number;
  recordFrame(frameMs: number): QualityDecision;
  markAsked(): void;
  resetSample(): void;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 연속 sampleSize 프레임 평균이 thresholdMs를 넘으면 DPR을 step씩 내린다.
 * maxDowngrades회 내린 뒤에도 느리거나 이미 하한(1.0)이면 suggest2d를 한 번 true로 올린다.
 */
export function createQualityGovernor(options: QualityOptions = {}): QualityGovernor {
  const minDpr = options.minDpr ?? 1.0;
  const step = options.step ?? 0.25;
  const thresholdMs = options.thresholdMs ?? 28;
  const sampleSize = options.sampleSize ?? 60;
  const maxDowngrades = options.maxDowngrades ?? 2;
  const warmupFrames = options.warmupFrames ?? 120;

  let dpr = Math.max(minDpr, options.dpr ?? 1.5);
  let downgrades = 0;
  let warmupLeft = warmupFrames;
  let sum = 0;
  let count = 0;
  let asked = false;

  const governor: QualityGovernor = {
    get dpr() {
      return dpr;
    },
    get downgrades() {
      return downgrades;
    },
    resetSample() {
      sum = 0;
      count = 0;
    },
    markAsked() {
      asked = true;
    },
    recordFrame(frameMs: number): QualityDecision {
      const unchanged: QualityDecision = { dpr, changed: false, suggest2d: false };
      if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 500) return unchanged;
      if (warmupLeft > 0) {
        warmupLeft -= 1;
        return unchanged;
      }
      sum += frameMs;
      count += 1;
      if (count < sampleSize) return unchanged;

      const average = sum / sampleSize;
      sum = 0;
      count = 0;
      if (average <= thresholdMs) return unchanged;

      if (dpr > minDpr + 1e-9 && downgrades < maxDowngrades) {
        dpr = round2(Math.max(minDpr, dpr - step));
        downgrades += 1;
        return { dpr, changed: true, suggest2d: false };
      }
      if (!asked) {
        asked = true;
        return { dpr, changed: false, suggest2d: true };
      }
      return unchanged;
    },
  };

  return governor;
}
