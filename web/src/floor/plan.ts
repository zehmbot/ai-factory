/** Where everyone sits. */

import { CREWS, type Kind, type RoleId } from '../../../server/crews.ts';
import { CORNER } from './desks';

const COLUMNS = 4;
const ROWS = 3;
/** Desks stand apart, so it is clear what belongs to whom. */
const SPACE = { x: CORNER + 12, z: CORNER + 17 };
export const ROOM = { width: COLUMNS * SPACE.x, depth: ROWS * SPACE.z };

/** Chairs behind the meeting table, one per guest, and yours at the end. */
const CHAIR_WIDTH = 18;
export const TABLE = { length: 6 * CHAIR_WIDTH, z: (ROWS - 1) * SPACE.z + 27, depth: 14 };

export type Spot = { x: number; z: number };

export function cornerOf(kind: Kind, id: RoleId): Spot {
  const i = CREWS[kind].roles.indexOf(id);
  return { x: (i % COLUMNS) * SPACE.x + 5, z: Math.floor(i / COLUMNS) * SPACE.z + 2 };
}

export const deskSeat = (kind: Kind, id: RoleId): Spot => {
  const { x, z } = cornerOf(kind, id);
  return { x: x + 12, z: z + 13 };
};

/** The table stands in what the desks leave free in the last row. */
export const tableStart = (kind: Kind) => (CREWS[kind].roles.length > (ROWS - 1) * COLUMNS ? 80 : 50);

export const tableSeat = (kind: Kind, i: number): Spot => ({
  x: tableStart(kind) + 1 + i * CHAIR_WIDTH,
  z: TABLE.z - 9,
});

export const yourSeat = (kind: Kind): Spot => ({ x: tableStart(kind) - 10, z: TABLE.z - 2 });
