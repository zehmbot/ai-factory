import type { Seat } from '../../../server/crews.ts';
import { BLUE, DARK_WOOD, GREEN, GREY, INK, ORANGE, PALE, PURPLE, RED, SUN, WHITE, WOOD, type Rect } from './pixels';

type Outfit = (r: Rect, x: number, y: number, t: number, look: number) => void;

export type Pose = {
  t: number;
  body?: string;
  bob?: boolean;
  asleep?: boolean;
  /** How far each arm is raised, in art pixels (negative is up). */
  arms?: readonly [number, number];
  /** Which way the eyes point: -1 left, 0 ahead, 1 right. */
  look?: number;
};

const isBlinking = (t: number) => t % 34 === 33;

const OUTFITS: Record<Seat, Outfit> = {
  research(r, x, y, t) {
    const glow = t % 16 < 11 ? SUN : WHITE;
    r(x + 7, y - 2, 2, 2, INK);
    r(x + 6, y - 6, 4, 4, glow);
    r(x + 7, y - 7, 2, 1, glow);
  },
  pm(r, x, y) {
    r(x + 1, y - 1, 14, 1, INK);
    r(x + 3, y - 2, 10, 1, RED);
    r(x + 3, y - 4, 10, 2, INK);
    r(x + 4, y - 5, 8, 1, INK);
  },
  cto(r, x, y, t, look) {
    for (const lens of [2, 9]) {
      r(x + lens, y + 1, 5, 5, INK);
      r(x + lens + 1, y + 2, 3, 3, WHITE);
      r(x + lens + 2 + look, y + 3, 1, isBlinking(t) ? 1 : 2, INK);
    }
    r(x + 7, y + 3, 2, 1, INK);
  },
  design(r, x, y) {
    r(x + 2, y - 1, 11, 1, BLUE);
    r(x + 3, y - 3, 10, 2, BLUE);
    r(x + 8, y - 4, 1, 1, BLUE);
  },
  front(r, x, y) {
    r(x + 1, y - 1, 14, 2, INK);
    r(x + 2, y, 12, 1, ORANGE);
    r(x, y + 1, 2, 4, BLUE);
    r(x + 14, y + 1, 2, 4, BLUE);
  },
  back(r, x, y) {
    r(x + 2, y - 1, 12, 2, GREY);
    r(x + 3, y - 3, 10, 2, GREY);
    r(x + 7, y - 5, 2, 2, WHITE);
    r(x + 2, y, 12, 1, INK);
  },
  test(r, x, y) {
    r(x + 2, y + 2, 12, 1, INK);
    for (const lens of [3, 9]) {
      r(x + lens, y + 1, 4, 4, INK);
      r(x + lens + 1, y + 2, 2, 2, PALE);
      r(x + lens + 1, y + 2, 1, 2, BLUE);
    }
    r(x + 2, y + 5, 3, 3, WHITE);
    r(x + 11, y + 5, 3, 3, WHITE);
  },
  review(r, x, y) {
    r(x, y - 1, 16, 1, DARK_WOOD);
    r(x + 4, y - 5, 8, 4, WOOD);
    r(x + 4, y - 2, 8, 1, INK);
  },
  gamedesign(r, x, y) {
    r(x + 1, y - 1, 14, 1, PURPLE);
    r(x + 4, y - 3, 8, 2, PURPLE);
    r(x + 6, y - 5, 5, 2, PURPLE);
    r(x + 8, y - 7, 2, 2, PURPLE);
    r(x + 7, y - 3, 1, 1, SUN);
    r(x + 9, y - 5, 1, 1, SUN);
  },
  level(r, x, y) {
    r(x + 1, y - 1, 14, 1, SUN);
    r(x + 3, y - 3, 10, 2, SUN);
    r(x + 7, y - 4, 2, 1, SUN);
    r(x + 7, y - 3, 2, 2, WHITE);
  },
  art(r, x, y) {
    r(x + 6, y - 4, 4, 4, PURPLE);
    r(x + 7, y - 5, 2, 1, PURPLE);
    r(x + 3, y + 5, 1, 1, BLUE);
    r(x + 10, y + 6, 2, 1, SUN);
  },
  sound(r, x, y, t) {
    r(x + 3, y - 2, 10, 1, INK);
    r(x + 1, y - 1, 2, 3, INK);
    r(x + 13, y - 1, 2, 3, INK);
    r(x, y + 2, 2, 4, GREEN);
    r(x + 14, y + 2, 2, 4, GREEN);
    // A note floats up from the headphones.
    const up = Math.floor(t / 4) % 4;
    r(x + 17, y - 1 - up, 2, 2, SUN);
    r(x + 18, y - 5 - up, 1, 4, SUN);
  },
  gamedev(r, x, y) {
    r(x + 2, y, 12, 1, RED);
    r(x + 14, y, 2, 1, RED);
    r(x + 15, y + 1, 1, 2, RED);
    r(x + 5, y + 5, 6, 3, INK);
    r(x + 6, y + 6, 1, 1, WHITE);
    r(x + 9, y + 6, 1, 1, RED);
  },
  you(r, x, y) {
    r(x + 4, y - 1, 8, 1, SUN);
    for (const point of [4, 7, 8, 11]) r(x + point, y - 3, 1, 2, SUN);
  },
};

/** Clawd, pixel for pixel from clawd.jpg: 12x8 body, 2x2 arms, 1px legs, 1x2 eyes. */
export function drawClawd(r: Rect, who: Seat, left: number, top: number, pose: Pose) {
  const { t, body = ORANGE, arms = [0, 0], look = 0 } = pose;
  const x = Math.floor(left);
  const y = top - (pose.bob ? 1 : 0);
  for (const leg of [3, 5, 10, 12]) r(x + leg, top + 7, 1, 3, body);
  r(x + 2, y, 12, 8, body);
  r(x, y + 5 + arms[0], 2, 2, body);
  r(x + 14, y + 5 + arms[1], 2, 2, body);
  const closed = pose.asleep || isBlinking(t);
  for (const eye of [4, 11]) r(x + eye + look, y + (closed ? 3 : 2), 1, closed ? 1 : 2, INK);
  OUTFITS[who](r, x, y, pose.asleep ? 33 : t, look);
}
