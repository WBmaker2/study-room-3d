import type { AppController } from '../app/controller';
import { fruitCount, gardenLabel, hasFlower, plantStage } from '../domain/garden';
import {
  calcStreak,
  calcWeeklyStreak,
  heatmapWeeks,
  monthlyStats,
  shiftLocalDate,
  streakLabel,
  weeklyStats,
  weeklyStreakLabel,
} from '../domain/sessions';
import { triggerDownload } from './dom';

const W = 1080;
const H = 1350;
const FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.82, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlower(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  totalFocusMin: number,
): void {
  const stage = plantStage(totalFocusMin);
  const flower = hasFlower(totalFocusMin);
  const fruits = fruitCount(totalFocusMin);

  // 화분
  ctx.fillStyle = '#c66b3d';
  ctx.beginPath();
  ctx.moveTo(x - 70, y + 90);
  ctx.lineTo(x + 70, y + 90);
  ctx.lineTo(x + 52, y + 170);
  ctx.lineTo(x - 52, y + 170);
  ctx.closePath();
  ctx.fill();
  roundRect(ctx, x - 82, y + 70, 164, 32, 14);
  ctx.fillStyle = '#d27b4c';
  ctx.fill();

  // 줄기
  ctx.strokeStyle = '#606c38';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 74);
  ctx.lineTo(x, y - 30);
  ctx.stroke();

  // 잎
  const leafCount = Math.min(5, stage);
  for (let i = 0; i < leafCount; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const ly = y + 46 - i * 26;
    ctx.save();
    ctx.translate(x, ly);
    ctx.rotate(side * -0.62);
    ctx.fillStyle = i % 2 === 0 ? '#7f946f' : '#94a982';
    ctx.beginPath();
    ctx.ellipse(side * 46, 0, 44, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 꽃
  if (flower) {
    const cy = y - 56;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      ctx.fillStyle = '#e0a93e';
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * 34, cy + Math.sin(angle) * 34, 24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#c08e3a';
    ctx.beginPath();
    ctx.arc(x, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3ecdd';
    ctx.beginPath();
    ctx.arc(x, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // 열매
  const fruitPos: Array<[number, number]> = [
    [34, y + 52],
    [-34, y + 26],
    [10, y + 4],
  ];
  for (let i = 0; i < fruits; i += 1) {
    const pos = fruitPos[i];
    if (!pos) continue;
    ctx.fillStyle = '#c8553a';
    ctx.beginPath();
    ctx.arc(x + pos[0], pos[1], 15, 0, Math.PI * 2);
    ctx.fill();
  }
}

export async function downloadReportCard(
  controller: AppController,
  kind: 'week' | 'month',
  now = Date.now(),
): Promise<string | null> {
  const state = controller.store.getState();
  const sessions = state.sessions;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const week = weeklyStats(sessions, now, state.settings.weeklyGoalBlocks);
  const weekStreak = calcWeeklyStreak(sessions, now, state.settings.weeklyGoalBlocks);
  const month = monthlyStats(sessions, now);
  const streak = calcStreak(sessions, now);
  const cells = heatmapWeeks(sessions, now, 4);
  const today = new Date(now);
  const d = new Date(now);

  // 배경
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#efe4d0');
  bg.addColorStop(1, '#e2d2b7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  drawBlob(ctx, 990, 70, 280, 'rgba(139, 157, 131, 0.38)');
  drawBlob(ctx, 60, 1310, 240, 'rgba(192, 142, 58, 0.16)');

  // 헤더
  ctx.fillStyle = '#606c38';
  ctx.beginPath();
  ctx.ellipse(104, 118, 44, 40, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe4d0';
  ctx.beginPath();
  ctx.ellipse(104, 118, 15, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#2f3327';
  ctx.font = `800 54px ${FONT}`;
  ctx.fillText('모각실', 168, 122);
  ctx.fillStyle = '#58584a';
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText('같이 있는데 조용한 자습실', 170, 158);

  const kindLabel = kind === 'week' ? '주간 리포트' : '월간 리포트';
  roundRect(ctx, W - 132 - 230, 78, 230, 58, 29);
  ctx.fillStyle = '#606c38';
  ctx.fill();
  ctx.fillStyle = '#f3ecdd';
  ctx.font = `800 26px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(kindLabel, W - 132 - 115, 116);

  const rangeText =
    kind === 'week'
      ? `${week.weekStart.replaceAll('-', '.')} ~ ${shiftLocalDate(week.weekStart, 6).slice(5).replace('-', '.')}`
      : `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
  ctx.fillStyle = '#58584a';
  ctx.font = `600 26px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(rangeText, 100, 236);

  // 히어로 카드
  roundRect(ctx, 80, 270, 920, 320, 36);
  ctx.fillStyle = '#606c38';
  ctx.fill();
  ctx.fillStyle = '#f3ecdd';
  ctx.font = `700 27px ${FONT}`;
  ctx.fillText(kind === 'week' ? '이번 주 집중 시간' : '이번 달 집중 시간', 128, 336);
  const mainMin = kind === 'week' ? week.focusMin : month.focusMin;
  ctx.font = `800 150px ${FONT}`;
  ctx.fillText(String(mainMin), 122, 494);
  const numberWidth = ctx.measureText(String(mainMin)).width;
  ctx.font = `700 52px ${FONT}`;
  ctx.fillText('분', 138 + numberWidth, 492);
  const blocks = kind === 'week' ? week.blocks : month.blocks;
  const activeDays = kind === 'week' ? week.activeDays : month.activeDays;
  ctx.font = `600 27px ${FONT}`;
  ctx.fillStyle = 'rgba(243, 236, 221, 0.88)';
  ctx.fillText(`완료 ${blocks}블록 · 공부한 날 ${activeDays}일`, 128, 552);

  // 꽃 그림 (히어로 오른쪽에 겹치게)
  drawFlower(ctx, 848, 520, state.garden.totalFocusMin);

  // 요약 카드 3개
  const cards: Array<{ label: string; value: string; sub: string }> = [
    {
      label: '연속 일수',
      value: streak.days > 0 ? `${streak.days}일` : '시작 전',
      sub: streakLabel(streak),
    },
    {
      label: '내 화분',
      value: `${plantStage(state.garden.totalFocusMin)}단계`,
      sub: gardenLabel(state.garden.totalFocusMin),
    },
    {
      label: '주간 목표',
      value: `${blocks >= week.goalBlocks ? '달성' : `${blocks}/${week.goalBlocks}`}`,
      sub: weeklyStreakLabel(weekStreak),
    },
  ];
  cards.forEach((card, i) => {
    const x = 80 + i * 315;
    roundRect(ctx, x, 630, 290, 150, 26);
    ctx.fillStyle = '#e6d8c0';
    ctx.fill();
    ctx.fillStyle = '#58584a';
    ctx.font = `700 23px ${FONT}`;
    ctx.fillText(card.label, x + 26, 674);
    ctx.fillStyle = '#2f3327';
    ctx.font = `800 42px ${FONT}`;
    ctx.fillText(card.value, x + 26, 726, 240);
    ctx.fillStyle = '#58584a';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(card.sub, x + 26, 760, 244);
  });

  // 최근 4주 히트맵
  ctx.fillStyle = '#2f3327';
  ctx.font = `800 30px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('최근 4주', 80, 846);
  ctx.fillStyle = '#58584a';
  ctx.font = `600 21px ${FONT}`;
  ctx.fillText('칠할수록 깊어지는 초록 — 꾸준히 쌓인 날들', 214, 846);

  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  ctx.font = `700 19px ${FONT}`;
  ctx.textAlign = 'center';
  weekdays.forEach((w, i) => {
    ctx.fillStyle = '#6f6856';
    ctx.fillText(w, 118 + i * 124, 892);
  });
  const levelColors = ['rgba(96,108,56,0.12)', '#c3cdb6', '#9fb08f', '#7d9167', '#606c38'];
  cells.forEach((cell, index) => {
    const col = index % 7;
    const row = Math.floor(index / 7);
    const x = 80 + col * 124;
    const y = 910 + row * 82;
    let level = 0;
    if (cell.focusMin > 0) level = 1;
    if (cell.focusMin >= 25) level = 2;
    if (cell.focusMin >= 50) level = 3;
    if (cell.focusMin >= 75) level = 4;
    roundRect(ctx, x, y, 100, 66, 16);
    ctx.fillStyle = cell.isFuture ? 'rgba(96,108,56,0.05)' : (levelColors[level] ?? levelColors[0] ?? '#ddd');
    ctx.fill();
    if (cell.isToday) {
      ctx.strokeStyle = '#e0a93e';
      ctx.lineWidth = 5;
      roundRect(ctx, x, y, 100, 66, 16);
      ctx.stroke();
    }
    if (cell.focusMin > 0) {
      ctx.fillStyle = level >= 3 ? '#f3ecdd' : '#2f3327';
      ctx.font = `800 21px ${FONT}`;
      ctx.fillText(`${cell.focusMin}`, x + 50, y + 42);
    }
  });

  // 푸터
  ctx.textAlign = 'left';
  ctx.fillStyle = '#58584a';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('이 기록은 이 기기 안에만 저장돼요 · 모각실', 80, 1300);
  ctx.textAlign = 'right';
  ctx.fillText(
    `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`,
    W - 80,
    1300,
  );

  const filename =
    kind === 'week'
      ? `mogaksil-week-${week.weekStart}.png`
      : `mogaksil-report-${month.month}.png`;

  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((result) => resolve(result), 'image/png');
    } catch {
      resolve(null);
    }
  });
  if (!blob) return null;
  triggerDownload(blob, filename);
  return filename;
}
