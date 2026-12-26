/** What every room is made of: floor, walls, windows and chairs. */

import { DARK_WOOD, GREY, NIGHT, SUN, WHITE } from '../art/pixels';
import type { Iso } from './iso';

const DAY = {
  tiles: ['#e6dbcb', '#ded1bf'],
  wall: '#efe5d8',
  skirting: '#cdbda8',
  rug: '#cfbfab',
  busyRug: '#e59a7c',
  stuckRug: '#e8b3a0',
} as const;

const NIGHT_TIME = {
  tiles: ['#55505f', '#4d4856'],
  wall: '#5f586a',
  skirting: '#474150',
  rug: '#403b49',
  busyRug: '#a3553c',
  stuckRug: '#7d4a40',
} as const;

export const colorsOf = ({ night }: Iso) => (night ? NIGHT_TIME : DAY);

export const WALL_HEIGHT = 40;
export const WALL_THICKNESS = 4;
/** How high workers sit. */
export const CHAIR_HEIGHT = 4;

const FLOOR_TILE = 19;
const WINDOW_SPACE = 52;
const WINDOW_HEIGHT = 23;
const SKY = '#9fd2df';
const NIGHT_SKY = '#1d2547';
const NIGHT_HOUSES = '#10131f';

/** The floor from the far corner at x, z, with a wall along both far sides. */
export function drawRoom(iso: Iso, x: number, z: number, width: number, depth: number, height = WALL_HEIGHT) {
  const { tiles, wall, skirting } = colorsOf(iso);
  for (let a = 0, i = 0; a < width; a += FLOOR_TILE, i++) {
    for (let c = 0, k = 0; c < depth; c += FLOOR_TILE, k++) {
      const [w, d] = [Math.min(FLOOR_TILE, width - a), Math.min(FLOOR_TILE, depth - c)];
      iso.box(x + a, -1, z + c, w, 1, d, tiles[(i + k) % 2]!);
    }
  }
  const [wallX, wallZ] = [x - WALL_THICKNESS, z - WALL_THICKNESS];
  iso.box(wallX, 0, wallZ, width + WALL_THICKNESS, height, WALL_THICKNESS, wall);
  iso.box(wallX, 0, z, WALL_THICKNESS, height, depth, wall);
  iso.box(x, 0, z, width, 3, 1, skirting);
  iso.box(x, 0, z, 1, 3, depth, skirting);
}

type Pane = (across: number, up: number, w: number, h: number, color: string, glowing?: boolean) => void;

/** Windows along the wall at the far right, starting at x. */
export function drawRightWindows(iso: Iso, t: number, x: number, end: number, z: number) {
  for (let at = x; at < end; at += WINDOW_SPACE) {
    drawWindow(t, iso.night, (across, up, w, h, ...rest) => iso.box(at + across, WINDOW_HEIGHT + up, z, w, h, 1, ...rest));
  }
}

/** Windows along the wall at the far left, starting at z. */
export function drawLeftWindows(iso: Iso, t: number, z: number, end: number, x: number) {
  for (let at = z; at < end; at += WINDOW_SPACE) {
    drawWindow(t + 9, iso.night, (across, up, w, h, ...rest) => iso.box(x, WINDOW_HEIGHT + up, at + across, 1, h, w, ...rest));
  }
}

function drawWindow(t: number, night: boolean, pane: Pane) {
  pane(0, 0, 24, 13, WHITE);
  pane(1, 1, 22, 11, night ? NIGHT_SKY : SKY, night);
  for (const [x, h, w] of [[2, 6, 5], [8, 3, 4], [14, 7, 6]] as const) {
    pane(x, 1, w, h, night ? NIGHT_HOUSES : NIGHT, night);
    if ((x + Math.floor(t / 25)) % 3) pane(x + 1, h - 1, 2, 1, SUN, night);
  }
  pane(11, 1, 1, 11, WHITE);
}

/** A chair for a worker standing at x, z. Its back is behind them, or on your side of the table. */
export function drawChair(iso: Iso, x: number, z: number, facing: 'left' | 'right' | 'away') {
  if (facing === 'right') {
    iso.box(x, 0, z + 2, 8, CHAIR_HEIGHT, 12, GREY);
    iso.box(x - 2, CHAIR_HEIGHT, z + 2, 2, 8, 12, DARK_WOOD);
    return;
  }
  iso.box(x + 2, 0, z, 12, CHAIR_HEIGHT, 8, GREY);
  // Yours is low, or it would hide you.
  if (facing === 'left') iso.box(x + 2, CHAIR_HEIGHT, z - 2, 12, 8, 2, DARK_WOOD);
  else iso.box(x + 2, 2, z + 8, 12, 5, 2, DARK_WOOD);
}
