/** What each worker is asked to do, and the shape of the answer it hands back. */

import { z } from 'zod';
import type { Project } from './project.ts';

const HOUSE_RULES = `House rules:
- You work in a small software factory. The person you work for is not a specialist.
- Write in short, plain sentences. Avoid jargon. No emoji and no markdown.
- Every list item is one sentence. Keep the first version small.
- "say" is what you tell the person out loud in the meeting: one or two friendly sentences.
- Be honest about anything you are unsure of.
- The person has decided to build this. Help them do it well, and don't suggest buying something.
- Don't repeat what a colleague already said in the conversation.`;

const list = (description: string) => z.array(z.string()).min(1).describe(description);
const say = z.string();

const features = list('Three to six things it does');
const leftOut = z.array(z.string()).describe("Two to four things the first version won't do");
const summary = z.string().describe('One or two sentences: what it is and who it is for');
const build = list('Three to six build steps or tech choices');
const screens = list('Two to five screens and what is on each');

export type Brief<Answer> = {
  task: string;
  answer: z.ZodType<Answer>;
};

const brief = <Answer>(task: string, answer: z.ZodType<Answer>): Brief<Answer> => ({ task, answer });

export const RESEARCH = brief(
  'Find out what already exists and what people complain about. Do at most three web searches. ' +
    'Report only what helps decide what to build.',
  z.object({
    name: z.string().describe('A short project name, two or three words'),
    findings: list('Three to five useful facts'),
    say,
  }),
);

export const SPEC = brief(
  'Write the proposal for the first version, using the research.',
  z.object({ summary, features, leftOut, say }),
);

export const BUILD_PLAN = brief(
  'Decide how to build this in the simplest way that works.',
  z.object({ build, say }),
);

export const SCREENS = brief(
  'Describe the screens, keeping the number of screens and steps low.',
  z.object({ screens, say }),
);

export const REPLY = brief(
  "You are in the meeting, speaking for the team. Answer the person's latest messages. If they " +
    'want something changed, change the proposal and keep every part of it consistent.',
  z.object({
    reply: z.string().describe('Your answer to the person, one to three sentences'),
    proposal: z
      .object({ summary, features, leftOut, screens, build })
      .nullable()
      .describe('The whole updated proposal if anything in it should change, otherwise null'),
  }),
);

export function writePrompt({ idea, findings, proposal, chat }: Project, task: string) {
  const parts = [`The person asked for a web app:\n${idea}`];
  if (findings.length > 0) parts.push(`Research:\n${findings.map((f) => `- ${f}`).join('\n')}`);
  if (proposal) parts.push(`Current proposal:\n${JSON.stringify(proposal, null, 1)}`);
  if (chat.length > 0) {
    parts.push(`Conversation so far:\n${chat.map((m) => `${m.who}: ${m.text}`).join('\n')}`);
  }
  return [...parts, `Your task: ${task}`, HOUSE_RULES].join('\n\n');
}
