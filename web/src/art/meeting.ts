import type { RoleId } from '../../../server/project.ts';
import { PLANNERS } from '../crew';
import { drawClawd } from './clawd';
import { BLUE, DARK_WOOD, FLOOR, GREY, INK, NIGHT, ORANGE, PALE, SUN, WHITE, WOOD, type Rect } from './pixels';

export const MEETING_HEIGHT = 74;
export const SEATS = [...PLANNERS, 'you'] as const;
const WIDE_ROOM = 170;

export type Meeting = { teamIsHere: boolean; speaker: RoleId | 'you' | null };

export function drawMeeting(r: Rect, w: number, t: number, { teamIsHere, speaker }: Meeting) {
  r(0, 0, w, 58, BLUE);
  r(0, 56, w, 2, WHITE);
  r(0, 58, w, 16, FLOOR);
  if (w > WIDE_ROOM) {
    drawWindow(r, 8, t);
    drawWindow(r, w - 50, t);
  }
  drawIdeaScreen(r, w / 2 - 28, teamIsHere);

  const seatX = (i: number) => Math.floor(((i + 0.5) * w) / SEATS.length - 8);
  SEATS.forEach((who, i) => {
    const x = seatX(i);
    r(x - 1, 41, 18, 20, INK);
    r(x, 42, 16, 18, DARK_WOOD);
    if (who !== 'you' && !teamIsHere) return;
    const speaking = who === speaker && who !== 'you';
    const waving = t % 6 < 3 ? ([-3, 0] as const) : ([0, -3] as const);
    drawClawd(r, who, x, 46, {
      t: t + i * 7,
      body: who === 'you' ? WHITE : ORANGE,
      bob: speaking ? t % 4 < 2 : (t + i * 3) % 16 < 8,
      arms: speaking ? waving : [0, 0],
    });
    if (speaking) drawSpeech(r, x + 12, 33, t);
  });

  r(3, 56, w - 6, 3, WOOD);
  r(3, 59, w - 6, 7, DARK_WOOD);
  r(8, 66, 3, 6, INK);
  r(w - 11, 66, 3, 6, INK);
}

function drawIdeaScreen(r: Rect, x: number, on: boolean) {
  r(x - 1, 4, 58, 30, INK);
  r(x, 5, 56, 28, on ? WHITE : NIGHT);
  if (!on) return;
  r(x, 5, 56, 5, ORANGE);
  r(x + 4, 13, 18, 16, PALE);
  r(x + 9, 15, 8, 6, SUN);
  r(x + 10, 14, 6, 8, SUN);
  r(x + 11, 22, 4, 2, SUN);
  r(x + 11, 25, 4, 2, INK);
  [24, 18, 21, 12].forEach((width, i) => r(x + 27, 14 + i * 4, width, 2, i ? GREY : INK));
}

function drawWindow(r: Rect, x: number, t: number) {
  r(x - 1, 7, 44, 28, WHITE);
  r(x, 8, 42, 26, '#9fd2df');
  for (const [a, height, width] of [[2, 14, 8], [11, 8, 7], [19, 17, 9], [29, 11, 10]] as const) {
    r(x + a, 34 - height, width, height, NIGHT);
    for (let y = 0; y < height - 3; y += 3) {
      r(x + a + 2, 36 - height + y, 2, 1, (y + a + Math.floor(t / 20)) % 4 ? SUN : NIGHT);
    }
  }
  r(x + 20, 8, 1, 26, WHITE);
}

function drawSpeech(r: Rect, x: number, y: number, t: number) {
  r(x, y, 13, 7, INK);
  r(x + 1, y + 1, 11, 5, WHITE);
  r(x, y + 7, 2, 1, INK);
  for (let dot = 0; dot < 3; dot++) if (t % 8 > dot * 2) r(x + 3 + dot * 3, y + 3, 1, 1, INK);
}
