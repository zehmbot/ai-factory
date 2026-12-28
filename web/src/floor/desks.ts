/** Every worker's own corner of the office: a desk, and the things their job needs. */

import type { RoleId } from '../../../server/crews.ts';
import {
  BLUE, CREAM, DARK_WOOD, GREEN, GREY, INK, NIGHT, ORANGE, PALE, PURPLE, RED, SUN, WHITE, WOOD,
} from '../art/pixels';
import type { Iso } from './iso';

/** How much floor a desk and its things take, in both directions. */
export const CORNER = 40;

/** A block measured from the corner of the worker's tile. */
type Block = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, glowing?: boolean) => void;
/** `t` stands still while the worker does. */
type Things = (b: Block, t: number) => void;

const CORK = '#d8aa7c';
const SKY = '#9fd2df';

export function plant(b: Block, x: number, z: number) {
  b(x, 0, z, 6, 4, 6, WOOD);
  b(x + 1, 4, z + 1, 4, 1, 4, DARK_WOOD);
  b(x + 2, 5, z + 2, 2, 7, 2, GREEN);
  b(x, 7, z + 2, 2, 4, 2, GREEN);
  b(x + 4, 8, z + 2, 2, 4, 2, GREEN);
  b(x + 2, 9, z, 2, 4, 2, GREEN);
}

/** A board on legs. Returns a painter for its front. */
function board(b: Block, color: string, frame = GREY) {
  b(5, 0, 2, 1, 6, 1, DARK_WOOD);
  b(34, 0, 2, 1, 6, 1, DARK_WOOD);
  b(3, 6, 2, 34, 19, 1, frame);
  b(4, 7, 3, 32, 17, 1, color);
  return (x: number, y: number, w: number, h: number, ink: string, glowing = false) =>
    b(4 + x, 7 + y, 4, w, h, 1, ink, glowing);
}

const NOTES = [[2, 10, WHITE], [10, 9, SUN], [19, 10, PALE], [3, 2, PALE], [12, 1, WHITE], [22, 2, SUN]] as const;
const PORTRAIT = ['.OOOOOOOO.', '.OKOOOOKO.', '.OOOOOOOO.', 'OOOOOOOOOO', '.OOOOOOOO.', '..O.OO.O..'];

const THINGS: Record<RoleId, Things> = {
  research(b, t) {
    const pin = board(b, CORK, DARK_WOOD);
    for (const [x, y, color] of NOTES.slice(0, 2 + (Math.floor(t / 12) % 5))) pin(x, y, 7, 6, color);
  },
  pm(b, t) {
    const draw = board(b, WHITE);
    [SUN, BLUE, GREEN].forEach((color, i) => draw(1 + i * 11, 15, 8, 1, color));
    for (const [x, y] of [[1, 10], [1, 5], [12, 10], [23, 10], [23, 5]] as const) draw(x, y, 8, 3, PALE);
    draw(1 + 11 * (Math.floor(t / 20) % 3), 0, 8, 3, ORANGE);
  },
  cto(b, t) {
    const draw = board(b, WHITE);
    const plan = [[1, 10, 7, 4, BLUE], [8, 12, 4, 1, INK], [12, 10, 7, 4, ORANGE], [19, 12, 4, 1, INK], [23, 10, 7, 4, BLUE], [15, 5, 1, 5, INK], [12, 1, 7, 4, INK]] as const;
    for (const [x, y, w, h, color] of plan.slice(0, 1 + (Math.floor(t / 7) % 9))) draw(x, y, w, h, color);
  },
  design(b, t) {
    b(8, 0, 3, 2, 20, 1, DARK_WOOD);
    b(26, 0, 3, 2, 20, 1, DARK_WOOD);
    b(7, 7, 4, 22, 18, 1, WOOD);
    b(8, 8, 5, 20, 16, 1, WHITE);
    const dots = PORTRAIT.flatMap((row, y) => [...row].map((dot, x) => ({ x, y, dot }))).filter(({ dot }) => dot !== '.');
    for (const { x, y, dot } of dots.slice(0, 8 + (t % 90))) b(13 + x, 18 - y, 6, 1, 1, 1, dot === 'K' ? INK : ORANGE);
    [RED, SUN, BLUE].forEach((color, i) => b(33, 0, 4 + i * 5, 4, 4, 4, color));
  },
  gamedesign(b, t) {
    const draw = board(b, CREAM, DARK_WOOD);
    draw(1, 1, 6, 3, GREEN);
    draw(22, 11, 7, 3, BLUE);
    [[3, 6], [7, 9], [12, 6], [17, 8], [21, 5], [26, 7]].slice(0, Math.floor(t / 7) % 8).forEach(([x, y]) => draw(x!, y!, 2, 2, WOOD));
    draw(29, 9, 2, 2, RED);
  },
  level(b, t) {
    const draw = board(b, SKY, INK);
    const placed = 3 + (Math.floor(t / 5) % 13);
    for (let i = 0; i < Math.min(placed, 8); i++) draw(i * 4, 0, 3, 3, i % 2 ? WOOD : GREEN);
    for (const [x, y] of [[8, 7], [12, 7], [19, 11], [23, 11], [27, 11]].slice(0, Math.max(0, placed - 8))) draw(x!, y!, 3, 3, SUN);
    draw(2, 3, 3, 3, ORANGE);
  },
  art(b, t) {
    b(14, 0, 2, 12, 9, 8, GREY);
    const turn = Math.floor(t / 4) % 4;
    [6, 10, 12, 10, 6].forEach((size, i) => {
      b(20 - size / 2, 10 + i * 3, 6 - size / 2, size, 3, size, i > 2 ? SUN : ORANGE);
      if (i === 2) b(20 - size / 2 + turn * 3, 16, 6 + size / 2, 3, 3, 1, WHITE);
    });
  },
  sound(b, t) {
    // Two speakers that move with the beat, and a keyboard between them.
    const beat = t % 8 < 3 ? 1 : 0;
    for (const x of [2, 29]) {
      b(x, 0, 2, 10, 24, 8, INK);
      b(x + 2 - beat, 3 - beat, 10, 6 + 2 * beat, 6 + 2 * beat, 1, GREY);
      b(x + 4, 5, 11, 2, 2, 1, NIGHT);
      b(x + 3, 14, 10, 4, 4, 1, GREY);
      b(x + 4, 20, 10, 2, 1, 1, beat ? ORANGE : SUN, true);
    }
    b(14, 0, 4, 1, 9, 5, DARK_WOOD);
    b(25, 0, 4, 1, 9, 5, DARK_WOOD);
    b(13, 9, 3, 14, 2, 7, PURPLE);
    for (let key = 0; key < 6; key++) {
      const down = Math.floor(t / 3) % 6 === key;
      b(14 + key * 2, 11, 6, 1, down ? 1 : 2, 4, down ? SUN : WHITE);
    }
  },
  gamedev(b, t) {
    b(11, 0, 0, 18, 25, 8, PURPLE);
    b(12, 20, 8, 16, 4, 1, SUN, true);
    b(12, 10, 8, 16, 9, 1, NIGHT, true);
    b(12, 10, 9, 16, 2, 1, GREEN, true);
    const beat = t % 16;
    b(14, 12 + (beat < 8 ? Math.min(beat, 7 - beat, 3) : 0), 9, 3, 3, 1, ORANGE, true);
    b(12 + ((31 - t) % 13 + 13) % 13, 12, 9, 2, 2, 1, RED, true);
    b(11, 6, 8, 18, 2, 4, INK);
    b(14, 8, 10, 1, 2, 1, RED);
  },
  front(b, t) {
    const draw = board(b, WHITE, INK);
    draw(0, 15, 32, 2, GREY);
    const page = [[1, 10, 30, 4, ORANGE], [1, 2, 9, 7, PALE], [12, 2, 9, 7, PALE], [22, 2, 9, 7, PALE], [2, 6, 5, 1, BLUE], [13, 6, 5, 1, BLUE], [23, 6, 5, 1, BLUE]] as const;
    for (const [x, y, w, h, color] of page.slice(0, 1 + (Math.floor(t / 8) % 9))) draw(x, y, w, h, color);
  },
  back(b, t) {
    for (const [i, x] of [3, 15, 27].entries()) {
      b(x, 0, 0, 10, 25, 8, INK);
      for (let row = 0; row < 5; row++) {
        b(x + 1, 3 + row * 4, 8, 8, 2, 1, NIGHT);
        b(x + 2, 4 + row * 4, 9, 1, 1, 1, (t + row * 3 + i) % 7 < 4 ? GREEN : NIGHT, true);
        b(x + 4, 4 + row * 4, 9, 1, 1, 1, (t * 2 + row * 5 + i) % 9 < 4 ? SUN : NIGHT, true);
      }
    }
  },
  test(b, t) {
    b(0, 0, 2, 40, 6, 9, INK);
    b(0, 6, 3, 40, 1, 7, GREY);
    for (let x = (Math.floor(t / 2) % 13) - 13; x < 40; x += 13) {
      if (x < 0 || x > 33) continue;
      b(x, 7, 3, 7, 6, 7, WOOD);
      b(x + 3, 7, 3, 1, 7, 7, SUN);
    }
  },
  review(b, t) {
    b(5, 0, 2, 1, 26, 1, DARK_WOOD);
    b(24, 0, 2, 1, 26, 1, DARK_WOOD);
    b(4, 25, 2, 22, 1, 2, DARK_WOOD);
    b(6, 3, 3, 18, 22, 1, WHITE);
    for (let i = 0; i < 9; i++) {
      const line = i + Math.floor(t / 6);
      const color = [RED, GREY, GREY, BLUE, GREY][line % 5]!;
      b(8 + (line % 3) * 2, 22 - i * 2, 4, 5 + ((line * 5) % 7), 1, 1, color);
    }
    b(29, 0, 1, 9, 16, 8, WOOD);
    for (const y of [2, 7, 12]) b(31, y, 9, 5, 1, 1, SUN);
  },
};

/** The part every corner has: a rug, a chair, and a desk with a computer. */
function drawDesk(b: Block, t: number, busy: boolean) {
  b(10, 0, 13, 20, 4, 9, GREY);
  b(3, 7, 26, 34, 2, 10, WOOD);
  b(4, 0, 27, 2, 7, 8, DARK_WOOD);
  b(34, 0, 27, 2, 7, 8, DARK_WOOD);
  b(5, 0, 27, 30, 7, 1, DARK_WOOD);
  b(5, 9, 29, 2, 2, 3, INK);
  b(4, 11, 27, 2, 8, 9, INK);
  b(6, 12, 28, 1, 6, 7, busy ? PALE : NIGHT, busy);
  if (busy) for (let i = 0; i < 3; i++) b(7, 16 - i * 2, 28, 1, 1, 3 + ((t >> 2) + i * 2) % 4, i ? BLUE : ORANGE, true);
  b(14, 9, 30, 11, 1, 4, INK);
  b(30, 9, 29, 3, 3, 3, WHITE);
}

export function drawCorner(iso: Iso, id: RoleId, x: number, z: number, t: number, busy: boolean) {
  const b: Block = (bx, by, bz, ...rest) => iso.box(x + bx, by, z + bz, ...rest);
  THINGS[id](b, t);
  drawDesk(b, t, busy);
}
