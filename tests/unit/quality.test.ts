import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQualityGovernor, detectLowEndDevice } from '../../src/scene/quality';

function feed(governor: ReturnType<typeof createQualityGovernor>, frameMs: number, count: number) {
  let last = { dpr: governor.dpr, changed: false, suggest2d: false };
  for (let i = 0; i < count; i += 1) last = governor.recordFrame(frameMs);
  return last;
}

describe('quality: 자동 품질 하향', () => {
  it('느린 프레임 60개가 이어지면 DPR을 0.25 내린다', () => {
    const g = createQualityGovernor({ warmupFrames: 0 });
    expect(g.dpr).toBe(1.5);
    const decision = feed(g, 30, 60);
    expect(decision.changed).toBe(true);
    expect(decision.dpr).toBe(1.25);
    expect(g.downgrades).toBe(1);
  });

  it('빠른 프레임만 있으면 아무것도 바꾸지 않는다', () => {
    const g = createQualityGovernor({ warmupFrames: 0 });
    const decision = feed(g, 16.7, 600);
    expect(decision.changed).toBe(false);
    expect(g.dpr).toBe(1.5);
    expect(g.downgrades).toBe(0);
  });

  it('2회 하향 후에도 느리면 2D 전환을 한 번만 제안한다', () => {
    const g = createQualityGovernor({ warmupFrames: 0 });
    expect(feed(g, 35, 60).changed).toBe(true);
    expect(g.dpr).toBe(1.25);
    expect(feed(g, 35, 60).changed).toBe(true);
    expect(g.dpr).toBe(1.0);
    const third = feed(g, 35, 60);
    expect(third.suggest2d).toBe(true);
    expect(third.changed).toBe(false);
    const fourth = feed(g, 35, 60);
    expect(fourth.suggest2d).toBe(false);
  });

  it('DPR 하한은 1.0이고, 이미 1.0이면 바로 2D를 제안한다', () => {
    const g = createQualityGovernor({ dpr: 1.0, warmupFrames: 0 });
    const decision = feed(g, 40, 60);
    expect(decision.changed).toBe(false);
    expect(decision.dpr).toBe(1.0);
    expect(decision.suggest2d).toBe(true);
  });

  it('워밍업 프레임은 무시한다', () => {
    const g = createQualityGovernor({ warmupFrames: 10 });
    feed(g, 80, 10); // 워밍업 10개
    expect(g.dpr).toBe(1.5);
    expect(g.downgrades).toBe(0);
    const decision = feed(g, 16.7, 60); // 빠른 프레임
    expect(decision.changed).toBe(false);
  });

  it('resetSample은 쌓인 표본을 버린다', () => {
    const g = createQualityGovernor({ warmupFrames: 0 });
    feed(g, 40, 59);
    g.resetSample();
    feed(g, 40, 59);
    expect(g.downgrades).toBe(0);
    expect(feed(g, 40, 1).changed).toBe(true);
  });

  it('비정상적으로 큰 프레임(탭 전환 등)은 표본에서 뺀다', () => {
    const g = createQualityGovernor({ warmupFrames: 0 });
    feed(g, 5000, 100);
    expect(g.downgrades).toBe(0);
    feed(g, Number.NaN, 5);
    expect(g.downgrades).toBe(0);
  });

  it('평균이 딱 28ms이면 하향하지 않는다', () => {
    const g = createQualityGovernor({ warmupFrames: 0, sampleSize: 10 });
    const decision = feed(g, 28, 10);
    expect(decision.changed).toBe(false);
  });

  it('평균은 낮아도 p95가 45ms를 넘으면 하향한다', () => {
    const g = createQualityGovernor({ warmupFrames: 0, sampleSize: 20 });
    feed(g, 10, 19);
    const decision = g.recordFrame(200);
    expect(decision.changed).toBe(true);
    expect(decision.dpr).toBe(1.25);
  });

  it('저사양 추정 기기는 1.25에서 시작한다', () => {
    const g = createQualityGovernor({ warmupFrames: 0, lowEnd: true });
    expect(g.dpr).toBe(1.25);
    expect(feed(g, 35, 60).changed).toBe(true);
    expect(g.dpr).toBe(1.0);
    expect(feed(g, 35, 60).suggest2d).toBe(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('navigator가 없는 환경에서는 저사양 추정이 false다', () => {
    vi.stubGlobal('navigator', undefined);
    expect(detectLowEndDevice()).toBe(false);
  });

  it('코어·메모리·세이브데이터·느린 연결 힌트로 저사양을 추정한다', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    expect(detectLowEndDevice()).toBe(false);
    vi.stubGlobal('navigator', { hardwareConcurrency: 4, deviceMemory: 8 });
    expect(detectLowEndDevice()).toBe(true);
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 2 });
    expect(detectLowEndDevice()).toBe(true);
    vi.stubGlobal('navigator', {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      connection: { saveData: true },
    });
    expect(detectLowEndDevice()).toBe(true);
    vi.stubGlobal('navigator', {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      connection: { effectiveType: '2g' },
    });
    expect(detectLowEndDevice()).toBe(true);
    vi.stubGlobal('navigator', {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      connection: { effectiveType: '4g' },
    });
    expect(detectLowEndDevice()).toBe(false);
  });
});
