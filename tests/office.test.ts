import { beforeAll, expect, test } from 'vitest';
import { CREWS, type Kind, type RoleId } from '../server/crews.ts';
import type { Mood } from '../web/src/crew.ts';
import { OfficeScene, type Situation } from '../web/src/floor/office-scene.ts';

const LONGEST_WALK = 80;
const LATER = 5000;

beforeAll(() => {
  // Node has no pictures, and the scene only needs the pixels.
  globalThis.ImageData = class {
    data: Uint8ClampedArray;
    constructor(width: number, height: number) {
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  } as unknown as typeof ImageData;
});

const situation = (kind: Kind, mood: Mood, guests: RoleId[] = []): Situation => ({
  guests,
  moods: Object.fromEntries(
    CREWS[kind].roles.map((id) => [id, guests.includes(id) ? 'away' : mood]),
  ) as Record<RoleId, Mood>,
});

const picture = (scene: OfficeScene) => Buffer.from(scene.draw(LATER).data);

test.each(['web', 'game'] as const)('the %s crew walks to the meeting and back', (kind) => {
  const { designer, advisers } = CREWS[kind];
  const atWork = situation(kind, 'done');
  const inMeeting = situation(kind, 'done', ['research', 'pm', 'cto', designer, ...advisers]);
  const scene = new OfficeScene(kind, atWork);
  const before = picture(scene);

  for (const next of [inMeeting, atWork]) {
    scene.situation = next;
    const leaving = picture(scene);
    for (let t = 0; t < LONGEST_WALK; t++) scene.draw(t);
    const arrived = picture(new OfficeScene(kind, next));
    expect(leaving.equals(arrived)).toBe(false);
    expect(picture(scene).equals(arrived)).toBe(true);
  }
  expect(picture(scene).equals(before)).toBe(true);
});
