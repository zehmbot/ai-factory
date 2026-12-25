import { useSyncExternalStore } from 'react';

/** `#new`, `#<project>` for its office, or `#<project>/meeting`. Empty means "pick for me". */
export const NEW_PROJECT = '#new';
export const officeOf = (id: string) => `#${id}`;
export const meetingOf = (id: string) => `#${id}/meeting`;

function subscribe(onChange: () => void) {
  addEventListener('hashchange', onChange);
  return () => removeEventListener('hashchange', onChange);
}

export function useRoute() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [id = '', room] = hash.slice(1).split('/');
  return { id, inMeeting: room === 'meeting' };
}
