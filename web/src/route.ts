import { useSyncExternalStore } from 'react';

import { stageOf, type Project } from '../../server/project.ts';

/** `#new`, `#settings`, `#<project>` for its office, `#<project>/meeting` or `#<project>/art`. Empty means "pick for me". */
export const NEW_PROJECT = '#new';
export const SETTINGS = '#settings';
export const officeOf = (id: string) => `#${id}`;
export const meetingOf = (id: string) => `#${id}/meeting`;
export const artRoomOf = (id: string) => `#${id}/art`;
/** The room where the user has something to decide. */
export const roomThatNeedsYou = (p: Project) => (stageOf(p) === 'art' ? artRoomOf(p.id) : meetingOf(p.id));

function subscribe(onChange: () => void) {
  addEventListener('hashchange', onChange);
  return () => removeEventListener('hashchange', onChange);
}

export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [id = '', room] = hash.slice(1).split('/');
  return { id, inMeeting: room === 'meeting', inArtRoom: room === 'art' };
}
