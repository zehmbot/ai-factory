import { useSyncExternalStore } from 'react';
import type { Project } from '../../server/project.ts';
import { roomsThatNeedYou, type Room } from './crew';

/** `#new`, `#settings`, `#<project>` for its office, or `#<project>/<room>`. Empty means "pick for me". */
export const NEW_PROJECT = '#new';
export const SETTINGS = '#settings';
export const officeOf = (id: string) => `#${id}`;
export const roomOf = (id: string, room: Room) => `#${id}/${room}`;
export const meetingOf = (id: string) => roomOf(id, 'meeting');
/** The first room where the user has something to decide. */
export const roomThatNeedsYou = (p: Project) => roomOf(p.id, roomsThatNeedYou(p)[0] ?? 'meeting');

function subscribe(onChange: () => void) {
  addEventListener('hashchange', onChange);
  return () => removeEventListener('hashchange', onChange);
}

export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [id = '', room] = hash.slice(1).split('/');
  return { id, room: (['art', 'sound', 'meeting'] as const).find((one) => one === room) ?? null };
}
