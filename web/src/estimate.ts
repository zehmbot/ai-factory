import type { Pace } from '../../server/project.ts';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FEW_SECONDS = 10;
const ALMOST_A_MINUTE = 50;

const median = (sorted: number[]) => sorted[Math.floor(sorted.length / 2)]!;

/**
 * Looks only at earlier jobs that took longer than this one already has, so the estimate grows when
 * a job turns out to be a long one. Null means no earlier job took this long.
 */
export function secondsLeft({ started, before }: Pace, now: number) {
  const worked = (now - started) / 1000;
  const longer = before.filter((seconds) => seconds > worked);
  return longer.length > 0 ? median(longer) - worked : null;
}

export function timeLeft(pace: Pace, now: number) {
  const left = secondsLeft(pace, now);
  if (left === null) return 'Taking longer than usual';
  if (left <= FEW_SECONDS) return 'A few seconds left';
  if (left < ALMOST_A_MINUTE) return 'Less than a minute left';
  return `About ${Math.round(left / MINUTE)} min left`;
}

export function duration(seconds: number) {
  if (seconds < ALMOST_A_MINUTE) return `${Math.max(1, Math.round(seconds))} sec`;
  return `${Math.round(seconds / MINUTE)} min`;
}

/** `at` is in seconds and `now` in milliseconds. */
export function waitUntil(at: number, now: number) {
  const left = at - now / 1000;
  if (left < MINUTE) return 'in less than a minute';
  if (left < HOUR) return `in ${Math.round(left / MINUTE)} min`;
  if (left >= 2 * DAY) return `in ${Math.round(left / DAY)} days`;
  const minutes = Math.round(left / MINUTE);
  return `in ${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

/** The shortest and longest an earlier job like this took. */
export function usualTime({ before }: Pace) {
  const [shortest, longest] = [duration(before[0]!), duration(before.at(-1)!)];
  return shortest === longest ? `about ${shortest}` : `${shortest} to ${longest}`;
}
