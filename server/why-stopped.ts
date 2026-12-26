/** Turns the way a worker's Claude session ended into something the user can act on. */

import type {
  SDKAssistantMessageError,
  SDKRateLimitInfo,
  SDKResultMessage,
} from '@anthropic-ai/claude-agent-sdk';
import { OutOfEnergy, Trouble } from './trouble.ts';

export type Ending = {
  result: SDKResultMessage | null;
  /** The plan limit that refused the last request. */
  blocked: SDKRateLimitInfo | null;
  apiError: SDKAssistantMessageError | null;
  crash: unknown;
};

const MEMORY_FULL = new Set(['prompt_too_long', 'blocking_limit', 'rapid_refill_breaker']);
const SIGNED_OUT = new Set(['authentication_failed', 'oauth_org_not_allowed', 'cloud_credential_error']);
const ACCOUNT = new Set(['billing_error', 'account_on_hold', 'verification_required']);
const CLAUDE_IS_DOWN = new Set(['overloaded', 'server_error']);

/** Trying again starts the job over with an empty memory, in the same folder. */
export const START_OVER = 'Try again to start this job over. Files already written are kept.';

export function whyStopped({ result, blocked, apiError, crash }: Ending): Trouble {
  const status = result?.subtype === 'success' ? (result.api_error_status ?? 0) : 0;
  const ending = result?.terminal_reason ?? '';
  const said = result?.subtype === 'success' ? result.result : (result?.errors.join(' ') ?? '');
  const error = apiError ?? '';

  if (ACCOUNT.has(error) || blocked?.errorCode === 'credits_required') {
    return new Trouble('Claude needs you to check your account. Open claude.ai, then try again.', 'account');
  }
  if (blocked || status === 429 || error === 'rate_limit' || ending === 'five_hour_line_reached') {
    return new OutOfEnergy(blocked?.resetsAt ?? null, limitOf(blocked, ending));
  }
  if (status === 401 || SIGNED_OUT.has(error)) {
    return new Trouble('Claude is signed out. Run “claude” in a terminal and sign in, then try again.', 'account');
  }
  if (MEMORY_FULL.has(ending) || /prompt is too long/i.test(said)) {
    return new Trouble(`This job was too much to remember at once. ${START_OVER}`, 'memory');
  }
  if (result?.subtype === 'error_max_turns') {
    return new Trouble(`This job took too many steps, so I stopped it. ${START_OVER}`, 'time');
  }
  if (status >= 500 || CLAUDE_IS_DOWN.has(error)) {
    return new Trouble('Claude isn’t answering right now. Wait a few minutes, then try again.', 'service');
  }
  const detail = said || result?.subtype || crash || 'no answer';
  return new Trouble(`Claude couldn’t finish this. Try again. (${detail})`);
}

function limitOf(blocked: SDKRateLimitInfo | null, ending: string) {
  const type = blocked?.rateLimitType ?? '';
  if (type === 'five_hour' || ending === 'five_hour_line_reached') return 'session';
  return type.startsWith('seven_day') ? 'week' : 'plan';
}
