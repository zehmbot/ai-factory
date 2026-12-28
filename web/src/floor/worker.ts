/** Clawd in blocks, with an outfit for every role. */

import type { Seat } from '../../../server/crews.ts';
import {
  BLUE, DARK_WOOD, GREEN, GREY, INK, ORANGE, PALE, PURPLE, RED, SUN, WHITE, WOOD,
} from '../art/pixels';
import type { Iso } from './iso';

/** A block measured from the worker's left foot: across, up, and towards the front. */
type Block = (across: number, up: number, front: number, w: number, h: number, d: number, color: string) => void;

export type Pose = {
  t: number;
  /** Which way the worker looks: down to the left, down to the right, or away from you. */
  facing: 'left' | 'right' | 'away';
  lift?: number;
  arms?: readonly [number, number];
  asleep?: boolean;
};

const WORKER_DEPTH = 8;
const TOP = 10;

const OUTFITS: Record<Seat, (b: Block, t: number) => void> = {
  research(b, t) {
    b(7, TOP, 3, 2, 2, 2, INK);
    b(6, TOP + 2, 2, 4, 4, 4, t % 16 < 11 ? SUN : WHITE);
  },
  pm(b) {
    b(1, TOP, -1, 14, 1, 10, INK);
    b(3, TOP + 1, 1, 10, 1, 7, RED);
    b(3, TOP + 2, 1, 10, 3, 7, INK);
  },
  cto(b) {
    for (const lens of [2, 9]) {
      b(lens, 4, 8, 5, 5, 1, INK);
      b(lens + 1, 5, 9, 3, 3, 1, WHITE);
      b(lens + 2, 5, 10, 1, 2, 1, INK);
    }
    b(7, 6, 8, 2, 1, 1, INK);
  },
  design(b) {
    b(2, TOP, 0, 11, 2, 8, BLUE);
    b(4, TOP + 2, 1, 7, 1, 5, BLUE);
    b(7, TOP + 3, 3, 1, 1, 1, BLUE);
  },
  gamedesign(b) {
    b(0, TOP, -1, 16, 1, 10, PURPLE);
    b(4, TOP + 1, 1, 8, 2, 6, PURPLE);
    b(6, TOP + 3, 2, 5, 2, 4, PURPLE);
    b(8, TOP + 5, 3, 2, 2, 2, PURPLE);
    b(6, TOP + 1, 7, 1, 1, 1, SUN);
  },
  front(b) {
    b(1, TOP, 3, 14, 1, 2, INK);
    b(1, 6, 3, 1, 4, 2, INK);
    b(14, 6, 3, 1, 4, 2, INK);
    b(0, 5, 2, 2, 4, 4, BLUE);
    b(14, 5, 2, 2, 4, 4, BLUE);
  },
  back(b) {
    b(1, TOP - 1, -1, 14, 2, 10, INK);
    b(2, TOP + 1, 0, 12, 2, 8, GREY);
    b(7, TOP + 3, 3, 2, 2, 2, WHITE);
  },
  gamedev(b) {
    b(1, TOP - 1, -1, 14, 1, 10, RED);
    b(5, 3, 8, 6, 3, 2, INK);
    b(6, 4, 10, 1, 1, 1, WHITE);
    b(9, 4, 10, 1, 1, 1, RED);
  },
  sound(b, t) {
    b(1, TOP, 3, 14, 1, 2, INK);
    b(1, 6, 3, 1, 4, 2, INK);
    b(14, 6, 3, 1, 4, 2, INK);
    b(0, 4, 2, 2, 4, 4, GREEN);
    b(14, 4, 2, 2, 4, 4, GREEN);
    const up = Math.floor(t / 4) % 4;
    b(9, TOP + 3 + up, 3, 2, 2, 1, SUN);
    b(10, TOP + 4 + up, 3, 1, 4, 1, SUN);
  },
  art(b) {
    b(6, TOP, 0, 4, 3, 8, PURPLE);
    b(7, TOP + 3, 2, 2, 1, 4, PURPLE);
    b(3, 4, 8, 1, 1, 1, BLUE);
    b(10, 3, 8, 2, 1, 1, SUN);
  },
  level(b) {
    b(0, TOP, -1, 16, 1, 10, SUN);
    b(3, TOP + 1, 1, 10, 2, 6, SUN);
    b(7, TOP + 1, 0, 2, 3, 8, WHITE);
  },
  test(b) {
    b(1, 6, 7, 14, 1, 1, INK);
    for (const lens of [3, 9]) {
      b(lens, 5, 8, 4, 4, 1, INK);
      b(lens + 1, 6, 9, 2, 2, 1, PALE);
    }
    b(2, 2, 8, 3, 3, 1, WHITE);
    b(11, 2, 8, 3, 3, 1, WHITE);
  },
  review(b) {
    b(0, TOP, -2, 16, 1, 12, DARK_WOOD);
    b(4, TOP + 1, 1, 8, 1, 6, INK);
    b(4, TOP + 2, 1, 8, 3, 6, WOOD);
  },
  you(b) {
    b(4, TOP, 1, 8, 1, 6, SUN);
    for (const point of [4, 7, 11]) b(point, TOP + 1, 6, 1, 2, 1, SUN);
    b(4, TOP + 1, 1, 1, 2, 1, SUN);
    b(11, TOP + 1, 1, 1, 2, 1, SUN);
  },
};

export function drawWorker(iso: Iso, who: Seat, x: number, y: number, z: number, pose: Pose) {
  const { t, facing, lift = 0, arms = [0, 0], asleep = false } = pose;
  const body = who === 'you' ? WHITE : ORANGE;
  const place =
    (raise: number): Block =>
    (across, up, front, w, h, d, color) => {
      if (facing === 'left') iso.box(x + across, y + up + raise, z + front, w, h, d, color);
      else if (facing === 'right') iso.box(x + front, y + up + raise, z + across, d, h, w, color);
      else iso.box(x + across, y + up + raise, z + WORKER_DEPTH - front - d, w, h, d, color);
    };
  const still = place(0);
  const b = place(lift);
  for (const leg of [3, 5, 10, 12]) still(leg, 0, 3, 1, 2 + lift, 2, body);
  b(2, 2, 0, 12, 8, 8, body);
  b(0, 3 + arms[0], 3, 2, 2, 3, body);
  b(14, 3 + arms[1], 3, 2, 2, 3, body);
  const closed = asleep || t % 34 === 33;
  for (const eye of [4, 11]) b(eye, 6, 8, 1, closed ? 1 : 2, 1, INK);
  OUTFITS[who](b, asleep ? 11 : t);
}
