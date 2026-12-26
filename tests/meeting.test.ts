import { expect, test } from 'vitest';
import { CREWS, type Seat } from '../server/crews.ts';
import { namePlace } from '../web/src/floor/meeting-scene.ts';

/** The widest name on a phone, in art pixels, and the height of its badge. */
const BADGE = { width: 24, height: 9 };

test.each(['web', 'game'] as const)('names at the %s table never cover each other', (kind) => {
  const { designer, advisers } = CREWS[kind];
  const seats: Seat[] = ['research', 'pm', 'cto', designer, ...advisers, 'you'];
  const places = seats.map((who, i) => namePlace(170, i, who));
  for (const [i, a] of places.entries()) {
    for (const b of places.slice(i + 1)) {
      const apart = Math.abs(a.left - b.left) >= BADGE.width || Math.abs(a.top - b.top) >= BADGE.height;
      expect(apart, `${seats[i]} and ${seats[places.indexOf(b)]}`).toBe(true);
    }
  }
});
