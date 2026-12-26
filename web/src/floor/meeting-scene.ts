/** A close-up of the meeting table: the team on the two far sides, and you in front. */

import type { Seat } from '../../../server/crews.ts';
import { DARK_WOOD, GREY, INK, NIGHT, ORANGE, PALE, SUN, WHITE, WOOD } from '../art/pixels';
import { plant } from './desks';
import { Iso, projectFrom } from './iso';
import { CHAIR_HEIGHT, colorsOf, drawChair, drawLeftWindows, drawRoom } from './room';
import { drawWorker, type Pose } from './worker';

const SEAT_WIDTH = 19;
const ALONG_THE_BACK = 4;
/** Keeps the two guests nearest the far corner, and their names, apart. */
const CORNER_GAP = 11;
const TABLE = { width: CORNER_GAP + ALONG_THE_BACK * SEAT_WIDTH, depth: CORNER_GAP + 2 * SEAT_WIDTH, height: 9 };
/** How far onto the table the names lie, so they don't cover faces. */
const CARD = 9;
const SIDE_CARD = 3;
const ROOM = { far: -34, size: 220, wall: 110 };
const WALL_SCREEN = { x: 46, y: 8, width: 40, height: 24 };
const DOTS = 3;

export const MEETING_HEIGHT = 101;
const originOf = (width: number) => ({
  left: Math.round((width - TABLE.width + TABLE.depth) / 2),
  top: 32,
});

type Place = { x: number; z: number; facing: Pose['facing']; card: { x: number; z: number } };

/** Four guests sit along the back, two at the side, and you across from them. */
function placeOf(i: number, who: Seat): Place {
  if (who === 'you') return { x: 34, z: TABLE.depth + 3, facing: 'away', card: { x: 42, z: TABLE.depth + 16 } };
  if (i < ALONG_THE_BACK) {
    const x = CORNER_GAP + i * SEAT_WIDTH;
    return { x, z: -11, facing: 'left', card: { x: x + 8, z: CARD } };
  }
  const z = CORNER_GAP + (i - ALONG_THE_BACK) * SEAT_WIDTH;
  return { x: -11, z, facing: 'right', card: { x: SIDE_CARD, z: z + 8 } };
}

/** Where a guest's name goes: on the table in front of them. */
export function namePlace(width: number, i: number, who: Seat) {
  const { card } = placeOf(i, who);
  return projectFrom(originOf(width), card.x, who === 'you' ? 0 : TABLE.height, card.z);
}

export type Meeting = { seats: Seat[]; teamIsHere: boolean; speaker: Seat | null; isAnswering: boolean };

export class MeetingScene {
  readonly #iso: Iso;
  readonly #width: number;

  constructor(width: number) {
    this.#width = width;
    this.#iso = new Iso(width, MEETING_HEIGHT, originOf(width));
  }

  draw(t: number, { seats, teamIsHere, speaker, isAnswering }: Meeting, night = false) {
    const iso = this.#iso;
    const { far, size } = ROOM;
    iso.clear(night);
    drawRoom(iso, far, far, size, size, ROOM.wall);
    drawLeftWindows(iso, t, 0, size, far);
    this.#drawScreen(teamIsHere);
    for (const spot of [{ x: far + 4, z: 30 }, { x: 94, z: far + 5 }]) {
      plant((x, y, z, ...rest) => iso.box(spot.x + x, y, spot.z + z, ...rest), 0, 0);
    }
    this.#drawTable(seats.length - 1);
    seats.forEach((who, i) => {
      const { x, z, facing } = placeOf(i, who);
      drawChair(iso, x, z, facing);
      if (who !== 'you' && !teamIsHere) return;
      const speaks = who === speaker && who !== 'you';
      drawWorker(iso, who, x, CHAIR_HEIGHT, z, {
        t: t + i * 7,
        facing,
        lift: (speaks ? t % 4 < 2 : (t + i * 3) % 16 < 8) ? 1 : 0,
        arms: speaks ? (t % 6 < 3 ? [5, 2] : [2, 5]) : [0, 0],
      });
    });
    iso.outline();
    if (teamIsHere && speaker && speaker !== 'you') this.#drawBubble(t, seats.indexOf(speaker), isAnswering);
    return iso.image;
  }

  #drawTable(guests: number) {
    const iso = this.#iso;
    const { width, depth, height } = TABLE;
    iso.box(-17, -1, -17, width + 26, 1, depth + 32, colorsOf(iso).rug);
    iso.box(0, height - 2, 0, width, 2, depth, WOOD);
    for (const x of [3, width - 6]) for (const z of [3, depth - 6]) iso.box(x, 0, z, 3, height - 2, 3, DARK_WOOD);
    for (let i = 0; i < guests; i++) {
      const { card, facing } = placeOf(i, 'pm');
      if (facing === 'left') iso.box(card.x - 4, height, 2, 7, 1, 5, WHITE);
      else iso.box(2, height, card.z - 4, 5, 1, 7, WHITE);
      if (facing === 'left' && i % 2) iso.box(card.x + 7, height, 3, 2, 2, 2, SUN);
    }
    iso.box(38, height, depth - 9, 9, 1, 6, WHITE);
    iso.box(51, height, depth - 8, 3, 3, 3, INK);
  }

  /** The idea they came to show you. */
  #drawScreen(on: boolean) {
    const { x, y, width, height } = WALL_SCREEN;
    const z = ROOM.far;
    const draw = (across: number, up: number, w: number, h: number, color: string) =>
      this.#iso.box(x + across, y + up, z + 1, w, h, 1, color, true);
    this.#iso.box(x - 1, y - 1, z, width + 2, height + 2, 1, INK);
    draw(0, 0, width, height, on ? WHITE : NIGHT);
    if (!on) return;
    draw(0, height - 4, width, 4, ORANGE);
    draw(3, 3, 13, 14, PALE);
    draw(6, 8, 7, 6, SUN);
    draw(7, 7, 5, 8, SUN);
    draw(8, 4, 3, 2, INK);
    [16, 12, 15, 9].forEach((length, i) => draw(20, 15 - i * 4, length, 2, i ? GREY : INK));
  }

  /** Dots that fill up while someone is thinking about an answer, and stand still once they spoke. */
  #drawBubble(t: number, seat: number, isAnswering: boolean) {
    const { x, z } = placeOf(seat, 'pm');
    const head = projectFrom(originOf(this.#width), x + 6, CHAIR_HEIGHT + 19, z);
    const shown = isAnswering ? Math.floor(t / 3) % (DOTS + 1) : DOTS;
    const at = { left: head.left, top: Math.max(1, head.top - 8) };
    const frame = ['.###########.', ...Array.from({ length: 5 }, () => '#############'), '.###########.', '..##.........'];
    const paper = Array.from({ length: 5 }, () => '###########');
    this.#iso.mark(at, frame, INK);
    this.#iso.mark({ left: at.left + 1, top: at.top + 1 }, paper, WHITE);
    for (let i = 0; i < shown; i++) this.#iso.mark({ left: at.left + 3 + i * 3, top: at.top + 3 }, ['#'], INK);
  }
}
