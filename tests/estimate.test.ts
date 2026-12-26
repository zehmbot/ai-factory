import { expect, test } from 'vitest';
import type { Pace } from '../server/project.ts';
import { duration, secondsLeft, timeLeft, usualTime } from '../web/src/estimate.ts';

const pace = (...before: number[]): Pace => ({ name: 'build', effort: 'medium', started: 0, before, isGuess: false });
const after = (seconds: number) => seconds * 1000;

test('the estimate counts down, and grows when a job turns out to be a long one', () => {
  const builds = pace(60, 120, 600);
  expect(secondsLeft(builds, after(0))).toBe(120);
  expect(secondsLeft(builds, after(50))).toBe(70);
  expect(secondsLeft(builds, after(130))).toBe(470);
  expect(secondsLeft(builds, after(601))).toBeNull();
});

test('the time left reads like something a person would say', () => {
  const build = pace(300);
  expect(timeLeft(build, after(0))).toBe('About 5 min left');
  expect(timeLeft(build, after(245))).toBe('About 1 min left');
  expect(timeLeft(build, after(270))).toBe('Less than a minute left');
  expect(timeLeft(build, after(295))).toBe('A few seconds left');
  expect(timeLeft(build, after(301))).toBe('Taking longer than usual');
  expect(usualTime(pace(37, 75, 216))).toBe('37 sec to 4 min');
  expect(usualTime(pace(118, 121))).toBe('about 2 min');
  expect(duration(0)).toBe('1 sec');
});
