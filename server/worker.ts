/** Runs one worker on the Claude sign-in of this PC and reports what it is doing. */

import { readFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import {
  query,
  type SDKAssistantMessage,
  type SDKRateLimitInfo,
  type SDKResultMessage,
} from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { toolsFor, type Kit } from './kit.ts';
import type { RoleId } from './crews.ts';
import type { Energy } from './project.ts';
import { OutOfEnergy, Trouble } from './trouble.ts';

const MINUTE = 60 * 1000;
const THINKING = { minutes: 10, turns: 15 };
const BUILDING = { minutes: 40, turns: 120 };
const OPUS = 'claude-opus-5-6';
const SONNET = 'claude-sonnet-5-6';

type Role = { model: string; effort: 'low' | 'medium' | 'high' };

const ROLES: Record<RoleId, Role> = {
  research: { model: SONNET, effort: 'low' },
  pm: { model: SONNET, effort: 'medium' },
  cto: { model: OPUS, effort: 'high' },
  design: { model: SONNET, effort: 'medium' },
  gamedesign: { model: SONNET, effort: 'medium' },
  front: { model: SONNET, effort: 'medium' },
  back: { model: SONNET, effort: 'medium' },
  gamedev: { model: SONNET, effort: 'medium' },
  art: { model: SONNET, effort: 'medium' },
  level: { model: SONNET, effort: 'medium' },
  test: { model: SONNET, effort: 'low' },
  review: { model: OPUS, effort: 'high' },
};

export type Job<Answer> = {
  role: RoleId;
  prompt: string;
  answer: z.ZodType<Answer>;
  cwd: string;
  /** Given when the job is about the code itself. */
  kit?: Kit;
  signal: AbortSignal;
  onActivity: (text: string) => void;
  onEnergy: (energy: Energy) => void;
};

export type RunWorker = <Answer>(job: Job<Answer>) => Promise<Answer>;

export const runWorker: RunWorker = async (job) => {
  const { model, effort } = ROLES[job.role];
  const { minutes, turns } = job.kit ? BUILDING : THINKING;
  const searching = job.role === 'research' ? ['WebSearch'] : [];
  const timeout = AbortSignal.timeout(minutes * MINUTE);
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
        cwd: job.cwd,
        tools: searching,
        allowedTools: searching,
        ...(job.kit && toolsFor(job.kit)),
        permissionMode: 'dontAsk',
        settingSources: [],
        strictMcpConfig: true,
        maxTurns: turns,
        abortController,
        outputFormat: {
          type: 'json_schema',
          schema: z.toJSONSchema(job.answer, { target: 'draft-7' }),
        },
      },
    });
    for await (const message of messages) {
      if (message.type === 'assistant') describe(message, job.kit?.folder).forEach(job.onActivity);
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
  if (timeout.aborted) throw new Trouble('This took too long, so I stopped it. Try again.');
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
    throw new Trouble('Claude is signed out. Run “claude” in a terminal and sign in.');
  }
  if (result?.subtype !== 'success' || result.is_error) {
    const detail = result?.subtype === 'success' ? result.result : (result?.subtype ?? crash);
    throw new Trouble(`Claude couldn’t finish this. Try again. (${detail ?? 'no answer'})`);
  }
  const answer = schema.safeParse(result.structured_output);
  if (!answer.success) throw new Trouble('The answer came back incomplete. Try again.');
  return answer.data;
}

type ToolInput = Partial<Record<'query' | 'file_path' | 'purpose' | 'path', string>>;

function describe({ message }: SDKAssistantMessage, folder = '') {
  return message.content.flatMap((block) => {
    if (block.type === 'thinking') return ['Thinking it through'];
    if (block.type !== 'tool_use') return [];
    const input = block.input as ToolInput;
    const file = input.file_path ?? '';
    const name = isAbsolute(file) ? relative(folder, file).replaceAll('\\', '/') : file;
    switch (block.name) {
      case 'WebSearch':
        return [`Searching the web for “${input.query}”`];
      case 'Read':
        return [`Reading ${name}`];
      case 'Write':
      case 'Edit':
        return [`Writing ${name}`];
      case 'mcp__workshop__run':
        return [input.purpose || 'Running the code'];
      case 'mcp__workshop__try_app':
        return [`Trying the app${input.path ? ` at ${input.path}` : ''}`];
      case 'StructuredOutput':
        return ['Writing it up'];
      default:
        return ['Looking through the code'];
    }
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
