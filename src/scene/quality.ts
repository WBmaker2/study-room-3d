export type QualityOptions = {
  dpr?: number;
  minDpr?: number;
  step?: number;
  thresholdMs?: number;
  p95ThresholdMs?: number;
  sampleSize?: number;
  maxDowngrades?: number;
  warmupFrames?: number;
  lowEnd?: boolean;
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

/** 하드웨어 힌트로 저사양 기기를 추정한다. 실패하면 false */
export function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
  const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
  const saveData = nav.connection?.saveData === true;
  const slowNet = nav.connection?.effectiveType === 'slow-2g' || nav.connection?.effectiveType === '2g';
  return cores <= 4 || memory <= 4 || saveData || slowNet;
}

/**
 * 연속 sampleSize 프레임의 평균이 thresholdMs를 넘거나 p95가 p95ThresholdMs를 넘으면
 * DPR을 step씩 내린다. maxDowngrades회 내린 뒤에도 느리거나 이미 하한(1.0)이면
 * suggest2d를 한 번 true로 올린다.
 */
export function createQualityGovernor(options: QualityOptions = {}): QualityGovernor {
  const minDpr = options.minDpr ?? 1.0;
  const step = options.step ?? 0.25;
  const thresholdMs = options.thresholdMs ?? 28;
  const p95ThresholdMs = options.p95ThresholdMs ?? 45;
  const sampleSize = options.sampleSize ?? 60;
  const maxDowngrades = options.maxDowngrades ?? 2;
  const warmupFrames = options.warmupFrames ?? 120;
  const startDpr = options.dpr ?? (options.lowEnd ? 1.25 : 1.5);

  let dpr = Math.max(minDpr, startDpr);
  let downgrades = 0;
  let warmupLeft = warmupFrames;
  const samples: number[] = [];
  let asked = false;

  const governor: QualityGovernor = {
    get dpr() {
      return dpr;
    },
    get downgrades() {
      return downgrades;
    },
    resetSample() {
      samples.length = 0;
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
      samples.push(frameMs);
      if (samples.length < sampleSize) return unchanged;

      const sum = samples.reduce((acc, v) => acc + v, 0);
      const average = sum / samples.length;
      const sorted = [...samples].sort((a, b) => a - b);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
      samples.length = 0;

      if (average <= thresholdMs && p95 <= p95ThresholdMs) return unchanged;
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
