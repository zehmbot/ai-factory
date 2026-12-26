/** The whole office: the room, every corner, the meeting table, and the workers moving about. */

import { CREWS, type Kind, type RoleId } from '../../../server/crews.ts';
import { DARK_WOOD, FLOOR, GREY, INK, NIGHT, SUN, WHITE, WOOD } from '../art/pixels';
import type { Mood } from '../crew';
import { CORNER, drawCorner, plant } from './desks';
import { Iso, projectFrom } from './iso';
import { cornerOf, deskSeat, ROOM, TABLE, tableSeat, tableStart, yourSeat, type Spot } from './plan';
import { drawWorker } from './worker';

const WALL_HEIGHT = 40;
const RIM = 4;
const SLAB = 5;
const FLOOR_TILE = 19;
const WINDOW_SPACE = 52;
const CHAIR = 4;
const STEP = 5;
const HOP_LENGTH = 24;
const HOP_HEIGHT = 11;

export const PICTURE = {
  width: ROOM.width + ROOM.depth + 4 * RIM,
  height: WALL_HEIGHT + SLAB + Math.ceil((ROOM.width + ROOM.depth) / 2) + 2 * RIM + 2,
};
const ORIGIN = { left: ROOM.depth + 2 * RIM, top: WALL_HEIGHT + RIM + 1 };

/** Where a point in the office lands in the picture. */
export const projectToPicture = (x: number, y: number, z: number) => projectFrom(ORIGIN, x, y, z);

const COLORS = {
  tiles: ['#e6dbcb', '#ded1bf'],
  wall: '#efe5d8',
  skirting: '#cdbda8',
  rug: '#cfbfab',
  busyRug: '#e59a7c',
  stuckRug: '#e8b3a0',
};
const SKY = '#9fd2df';
const SLEEP = ['###', '..#', '.#.', '#..', '###'];
const ALARM = ['##', '##', '##', '##', '..', '##'];

export type Situation = { moods: Record<RoleId, Mood>; guests: RoleId[] };

export class OfficeScene {
  readonly #kind: Kind;
  readonly #roles: RoleId[];
  readonly #iso = new Iso(PICTURE.width, PICTURE.height, ORIGIN);
  readonly #places = new Map<RoleId, Spot>();
  #situation: Situation;

  constructor(kind: Kind, situation: Situation) {
    this.#kind = kind;
    this.#roles = CREWS[kind].roles;
    this.#situation = situation;
    this.settle();
  }

  set situation(situation: Situation) {
    this.#situation = situation;
  }

  /** Puts everyone where they belong without walking there. */
  settle() {
    for (const id of this.#roles) this.#places.set(id, this.#target(id));
  }

  /** Draws moment `t` and lets everyone take a step. */
  draw(t: number) {
    const iso = this.#iso;
    iso.clear();
    this.#drawRoom(t);
    this.#drawTable();
    for (const [i, id] of this.#roles.entries()) this.#drawDesk(id, t + i * 5);
    const marks = this.#roles.flatMap((id, i) => this.#drawWorker(id, t + i * 5));
    const you = yourSeat(this.#kind);
    drawWorker(iso, 'you', you.x, CHAIR, you.z, { t, facing: 'right', lift: t % 16 < 8 ? 1 : 0 });
    iso.outline();
    for (const { at, rows, color } of marks) iso.mark(at, rows, color);
    return iso.image;
  }

  #target(id: RoleId): Spot {
    const seat = this.#situation.guests.indexOf(id);
    return seat < 0 ? deskSeat(this.#kind, id) : tableSeat(this.#kind, seat);
  }

  #drawWorker(id: RoleId, t: number) {
    const iso = this.#iso;
    const mood = this.#situation.moods[id];
    const { place, lift, moving } = this.#move(id);
    const busy = mood === 'working' && !moving;
    const asleep = mood === 'idle' && !moving;
    const typing = t % 2 ? ([3, 2] as const) : ([2, 3] as const);
    iso.faded = asleep;
    drawWorker(iso, id, place.x, CHAIR + lift, place.z, {
      t,
      facing: 'left',
      asleep,
      lift: (busy ? t % 8 : t % 24) < (busy ? 4 : 12) ? 1 : 0,
      arms: busy ? typing : [0, 0],
    });
    iso.faded = false;
    const head = projectToPicture(place.x + 12, CHAIR + 18, place.z);
    if (mood === 'stuck') return [{ at: { left: head.left + 2, top: head.top - (t % 8 < 4 ? 8 : 7) }, rows: ALARM, color: '#c23b3b' }];
    if (!asleep) return [];
    const rise = Math.floor(t / 6) % 4;
    return [{ at: { left: head.left + 4 + rise, top: head.top - 3 - rise * 2 }, rows: SLEEP, color: '#6d6675' }];
  }

  /** Workers hop in a straight line to where they are needed, over whatever is in the way. */
  #move(id: RoleId) {
    const place = this.#places.get(id)!;
    const target = this.#target(id);
    const [dx, dz] = [target.x - place.x, target.z - place.z];
    const left = Math.hypot(dx, dz);
    if (left <= STEP) {
      this.#places.set(id, target);
      return { place: target, lift: 0, moving: false };
    }
    const next = { x: place.x + (dx / left) * STEP, z: place.z + (dz / left) * STEP };
    this.#places.set(id, next);
    const lift = Math.round(Math.abs(Math.sin((left / HOP_LENGTH) * Math.PI)) * HOP_HEIGHT);
    return { place: next, lift, moving: true };
  }

  #drawDesk(id: RoleId, t: number) {
    const iso = this.#iso;
    const { x, z } = cornerOf(this.#kind, id);
    const mood = this.#situation.moods[id];
    const rugs: Partial<Record<Mood, string>> = { working: COLORS.busyRug, stuck: COLORS.stuckRug };
    const busy = mood === 'working';
    iso.faded = mood === 'idle' || mood === 'away';
    iso.box(x - 1, -1, z + 10, CORNER + 2, 1, CORNER - 3, rugs[mood] ?? COLORS.rug);
    drawCorner(iso, id, x, z, busy ? t : 60, busy);
    iso.faded = false;
  }

  #drawRoom(t: number) {
    const iso = this.#iso;
    const { width, depth } = ROOM;
    iso.box(-RIM, -SLAB, -RIM, width + 2 * RIM, SLAB, depth + 2 * RIM, FLOOR);
    for (let x = 0, i = 0; x < width; x += FLOOR_TILE, i++) {
      for (let z = 0, k = 0; z < depth; z += FLOOR_TILE, k++) {
        const [w, d] = [Math.min(FLOOR_TILE, width - x), Math.min(FLOOR_TILE, depth - z)];
        iso.box(x, -1, z, w, 1, d, COLORS.tiles[(i + k) % 2]!);
      }
    }
    iso.box(-RIM, 0, -RIM, width + RIM, WALL_HEIGHT, RIM, COLORS.wall);
    iso.box(-RIM, 0, 0, RIM, WALL_HEIGHT, depth, COLORS.wall);
    iso.box(0, 0, 0, width, 3, 1, COLORS.skirting);
    iso.box(0, 0, 0, 1, 3, depth, COLORS.skirting);
    for (let x = 13; x < width; x += WINDOW_SPACE) this.#drawWindow(t, (across, up, w, h, color) => iso.box(x + across, 23 + up, 0, w, h, 1, color));
    for (let z = 17; z < depth; z += WINDOW_SPACE) this.#drawWindow(t + 9, (across, up, w, h, color) => iso.box(0, 23 + up, z + across, 1, h, w, color));
  }

  #drawWindow(t: number, draw: (across: number, up: number, w: number, h: number, color: string) => void) {
    draw(0, 0, 24, 13, WHITE);
    draw(1, 1, 22, 11, SKY);
    for (const [x, h, w] of [[2, 6, 5], [8, 3, 4], [14, 7, 6]] as const) {
      draw(x, 1, w, h, NIGHT);
      if ((x + Math.floor(t / 25)) % 3) draw(x + 1, h - 1, 2, 1, SUN);
    }
    draw(11, 1, 1, 11, WHITE);
  }

  #drawTable() {
    const iso = this.#iso;
    const x = tableStart(this.#kind);
    const { length, depth, z } = TABLE;
    iso.box(x - 16, -1, z - 15, length + 24, 1, depth + 22, COLORS.rug);
    for (let i = 0; i < 6; i++) {
      const seat = tableSeat(this.#kind, i);
      iso.box(seat.x + 2, 0, seat.z, 12, CHAIR, 8, GREY);
      iso.box(seat.x + 2, CHAIR, seat.z - 2, 12, 8, 2, DARK_WOOD);
      iso.box(seat.x + 3, 9, z + 4, 7, 1, 5, WHITE);
      iso.box(seat.x + 12, 9, z + 3, 2, 2, 2, i % 2 ? SUN : INK);
    }
    const you = yourSeat(this.#kind);
    iso.box(you.x, 0, you.z + 2, 8, CHAIR, 12, GREY);
    iso.box(you.x - 2, CHAIR, you.z + 2, 2, 8, 12, DARK_WOOD);
    iso.box(x, 7, z, length, 2, depth, WOOD);
    iso.box(x + 4, 0, z + 2, 3, 7, depth - 4, DARK_WOOD);
    iso.box(x + length - 7, 0, z + 2, 3, 7, depth - 4, DARK_WOOD);
    for (const spot of [{ x: ROOM.width - 10, z: ROOM.depth - 11 }, { x: 4, z: ROOM.depth - 11 }]) {
      plant((px, py, pz, ...rest) => iso.box(spot.x + px, py, spot.z + pz, ...rest), 0, 0);
    }
  }
}
