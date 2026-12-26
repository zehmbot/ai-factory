import type { SDKResultMessage } from '@anthropic-ai/claude-agent-sdk';
import { expect, test } from 'vitest';
import { OutOfEnergy } from '../server/trouble.ts';
import { whyStopped, type Ending } from '../server/why-stopped.ts';

const NOTHING: Ending = { result: null, blocked: null, apiError: null, crash: null };
const ended = (parts: object) =>
  ({ type: 'result', subtype: 'error_during_execution', errors: [], ...parts }) as unknown as SDKResultMessage;
const refused = (rateLimitType: 'five_hour' | 'seven_day' | 'seven_day_opus' | 'overage') =>
  ({ status: 'rejected', resetsAt: 900, rateLimitType }) as const;

test.each<[string, Partial<Ending>, string]>([
  ['the five-hour session is used up', { blocked: refused('five_hour') }, 'session'],
  ['the week is used up', { blocked: refused('seven_day') }, 'week'],
  ['the week is used up for one model', { blocked: refused('seven_day_opus') }, 'week'],
  ['another plan limit is reached', { blocked: refused('overage') }, 'plan'],
  ['Claude refuses without saying which limit', { apiError: 'rate_limit' }, 'plan'],
  ['the conversation got too long', { result: ended({ terminal_reason: 'prompt_too_long' }) }, 'memory'],
  [
    'the conversation got too long, in words only',
    { result: ended({ subtype: 'success', is_error: true, result: 'Prompt is too long' }) },
    'memory',
  ],
  ['the job took too many steps', { result: ended({ subtype: 'error_max_turns' }) }, 'time'],
  ['Claude is signed out', { apiError: 'authentication_failed' }, 'account'],
  ['the account has a billing problem', { apiError: 'billing_error' }, 'account'],
  ['Claude is overloaded', { apiError: 'overloaded' }, 'service'],
  ['nobody knows', { crash: new Error('boom') }, 'other'],
])('when %s, it says so', (_, ending, reason) => {
  expect(whyStopped({ ...NOTHING, ...ending }).reason).toBe(reason);
});

test('a used-up session knows when the next one starts', () => {
  const stop = whyStopped({ ...NOTHING, blocked: refused('five_hour') });
  expect(stop).toBeInstanceOf(OutOfEnergy);
  expect((stop as OutOfEnergy).resetsAt).toBe(900);
});
