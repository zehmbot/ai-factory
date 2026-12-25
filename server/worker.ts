/** Runs one worker on the Claude sign-in of this PC and reports what it is doing. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  query,
  type SDKAssistantMessage,
  type SDKRateLimitInfo,
  type SDKResultMessage,
} from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { Energy, RoleId } from './project.ts';

const TIME_LIMIT_MS = 10 * 60 * 1000;
const OPUS = 'claude-opus-5-6';
const SONNET = 'claude-sonnet-5-6';

type Role = { model: string; effort: 'low' | 'medium' | 'high'; tools: string[] };

const ROLES: Record<RoleId, Role> = {
  research: { model: SONNET, effort: 'low', tools: ['WebSearch'] },
  pm: { model: SONNET, effort: 'medium', tools: [] },
  cto: { model: OPUS, effort: 'high', tools: [] },
  design: { model: SONNET, effort: 'medium', tools: [] },
};

/** The message is shown to the user, so it says what to do next. */
export class WorkerFailed extends Error {}

export class OutOfEnergy extends WorkerFailed {
  readonly resetsAt: number | null;
  constructor(resetsAt: number | null) {
    super('Your Claude plan has reached its limit.');
    this.resetsAt = resetsAt;
  }
}

export type Job<Answer> = {
  role: RoleId;
  prompt: string;
  answer: z.ZodType<Answer>;
  cwd: string;
  signal: AbortSignal;
  onActivity: (text: string) => void;
  onEnergy: (energy: Energy) => void;
};

export type RunWorker = <Answer>(job: Job<Answer>) => Promise<Answer>;

export const runWorker: RunWorker = async (job) => {
  const { model, effort, tools } = ROLES[job.role];
  const timeout = AbortSignal.timeout(TIME_LIMIT_MS);
  const abortController = new AbortController();
  AbortSignal.any([job.signal, timeout]).addEventListener('abort', () => abortController.abort());

  let blocked: SDKRateLimitInfo | null = null;
  let result: SDKResultMessage | null = null;
  let crash: unknown = null;
  try {
    const messages = query({
      prompt: job.prompt,
      options: {
        systemPrompt: await readFile(join(import.meta.dirname, 'roles', `${job.role}.md`), 'utf8'),
        model,
        effort,
        tools,
        allowedTools: tools,
        permissionMode: 'dontAsk',
        settingSources: [],
        strictMcpConfig: true,
        cwd: job.cwd,
        maxTurns: 15,
        abortController,
        outputFormat: {
          type: 'json_schema',
          schema: z.toJSONSchema(job.answer, { target: 'draft-7' }),
        },
      },
    });
    for await (const message of messages) {
      if (message.type === 'assistant') describe(message).forEach(job.onActivity);
      if (message.type === 'result') result = message;
      if (message.type === 'rate_limit_event') {
        const info = message.rate_limit_info;
        blocked = info.status === 'rejected' ? info : null;
        readEnergy(info).forEach(job.onEnergy);
      }
    }
  } catch (error) {
    crash = error;
  }

  job.signal.throwIfAborted();
  if (timeout.aborted) throw new WorkerFailed('This took too long, so I stopped it. Try again.');
  return readAnswer(job.answer, result, blocked, crash);
};

function readAnswer<Answer>(
  schema: z.ZodType<Answer>,
  result: SDKResultMessage | null,
  blocked: SDKRateLimitInfo | null,
  crash: unknown,
) {
  const httpStatus = result?.subtype === 'success' ? result.api_error_status : null;
  if (blocked || httpStatus === 429) throw new OutOfEnergy(blocked?.resetsAt ?? null);
  if (httpStatus === 401) {
    throw new WorkerFailed('Claude is signed out. Run “claude” in a terminal and sign in.');
  }
  if (result?.subtype !== 'success' || result.is_error) {
    const detail = result?.subtype === 'success' ? result.result : (result?.subtype ?? crash);
    throw new WorkerFailed(`Claude couldn’t finish this. Try again. (${detail ?? 'no answer'})`);
  }
  const answer = schema.safeParse(result.structured_output);
  if (!answer.success) throw new WorkerFailed('The answer came back incomplete. Try again.');
  return answer.data;
}

function describe({ message }: SDKAssistantMessage) {
  return message.content.flatMap((block) => {
    if (block.type === 'thinking') return ['Thinking it through'];
    if (block.type !== 'tool_use') return [];
    if (block.name === 'StructuredOutput') return ['Writing it up'];
    const { query: search } = block.input as { query?: string };
    return search ? [`Searching the web for “${search}”`] : [];
  });
}

/** The SDK sends these windows but leaves them out of its types. */
const Windows = z.object({
  unifiedWindows: z.record(
    z.string(),
    z.object({ utilization: z.number(), resetsAt: z.number().optional() }),
  ),
});

function readEnergy(info: SDKRateLimitInfo): Energy[] {
  return Object.values(Windows.safeParse(info).data?.unifiedWindows ?? {})
    .toSorted((a, b) => b.utilization - a.utilization)
    .slice(0, 1)
    .map((w) => ({ left: Math.max(0, 1 - w.utilization), resetsAt: w.resetsAt ?? null }));
}
