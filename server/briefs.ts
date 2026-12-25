/** What each worker is asked to do, and the shape of the answer it hands back. */

import { z } from 'zod';
import type { Project } from './project.ts';

const HOUSE_RULES = `House rules:
- You work in a small software factory. The person you work for is not a specialist.
- Write in short, plain sentences. Avoid jargon. No emoji and no markdown.
- Every list item is one sentence. Keep the first version small. Match its size to the idea: a tiny
  idea gets a tiny app, without extras nobody asked for.
- "say" is what you tell the person out loud in the meeting: one or two friendly sentences.
- Be honest about anything you are unsure of.
- The person has decided to build this. Help them do it well, and don't suggest buying something.
- Don't repeat what a colleague already said in the conversation.`;

const HOW_APPS_RUN = `How apps run here:
- The whole app runs in one Linux container made from one official Docker image.
- It serves everything on one port. If it needs a database, use one that runs inside that container.
- It must work without paid services or secret keys. Where one is needed later, read it from the
  environment and do something sensible without it, such as writing the message to the log.`;

const WORKSHOP_RULES = `How the workshop works:
- Your file tools open the project folder. Use paths relative to it.
- The run tool runs shell commands in the app's container, where the same folder is /app.
  Never use another way to run something. System packages can't be installed.
- The try_app tool opens the app in a real browser and shows you a picture. Don't install a browser.
- start.sh installs whatever is missing, then starts the app in the foreground on 0.0.0.0 and the
  port in $PORT. It must work in a fresh container and when run again.
- test.sh runs the automated tests and stops with an error if one fails.
- README.md says briefly what the app is and how to start it.
- Follow the look in the proposal on every screen, on phones too. A plain, unstyled page isn't
  finished.
- Don't leave servers running, and don't use git. The factory saves your work when you finish.
- Earlier work on your task may already be in the folder. Look before you start.
- Write clean, simple code without filler comments, unused code or placeholder features.`;

const list = (description: string) => z.array(z.string()).min(1).describe(description);
const say = z.string();
const RECHECK =
  'If the task list already has fixes, check only those and what they could have broken.';
const owner = z.enum(['front', 'back']).describe('front: what people see. back: data and logic.');

const features = list('Three to six things it does');
const leftOut = z.array(z.string()).describe("Two to four things the first version won't do");
const summary = z.string().describe('One or two sentences: what it is and who it is for');
const build = list('Three to six build steps');
const screens = list('Two to five screens and what is on each');
const look = list(
  'Three to five decisions on how it looks: exact colours, typefaces, shapes and mood, chosen for this subject',
);
const stack = z
  .array(
    z.object({
      part: z.string().describe('For example: screens, server, database'),
      choice: z.string().describe('The technology'),
      why: z.string().describe('One plain sentence on why it fits this project'),
    }),
  )
  .min(1);
const issues = z.array(
  z.object({
    title: z.string().describe('What is wrong, in three to seven lowercase words'),
    details: z.string().describe('What is wrong, where, and how to see it'),
    owner,
  }),
);
const tasks = z.array(
  z.object({
    title: z.string().describe('What gets added, in three to seven lowercase words'),
    details: z.string().describe('Everything the developer needs to know, and how to tell it works'),
    owner,
  }),
);

/** Official images only: they have no owner name, so no slash. */
const image = z
  .string()
  .regex(/^[a-z0-9]+([._-][a-z0-9]+)*:[a-zA-Z0-9][a-zA-Z0-9._-]*$/)
  .describe('An official Docker image with a version, such as python:3.14 or node:24');

export type Brief<Answer> = { task: string; answer: z.ZodType<Answer> };

const brief = <Answer>(task: string, answer: z.ZodType<Answer>): Brief<Answer> => ({
  task,
  answer,
});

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
  `Choose the stack and the build steps. There is no default stack: pick what fits this project best, and prefer few, well-known parts.\n\n${HOW_APPS_RUN}`,
  z.object({ stack, build, say }),
);

export const SCREENS = brief(
  'Describe the screens, keeping the number of screens and steps low. Then decide the look: give ' +
    'it a character that suits the subject and the people using it, not a generic template.',
  z.object({ screens, look, say }),
);

export const OPINION = brief(
  `The CTO proposed a stack. You will build with it. Say whether you agree from your side of the work. Disagree only if something else is clearly better for this project, and name it.\n\n${HOW_APPS_RUN}`,
  z.object({ agree: z.boolean(), say }),
);

export const SETTLE_STACK = brief(
  `A developer disagreed with your stack. Weigh what they said, make the final choice, and explain it.\n\n${HOW_APPS_RUN}`,
  z.object({ stack, build, say }),
);

export const REPLY = brief(
  "You are in the meeting, speaking for the team. Answer the person's latest messages. If they " +
    'want something changed, change the proposal and keep every part of it consistent.',
  z.object({
    reply: z.string().describe('Your answer to the person, one to three sentences'),
    proposal: z
      .object({ summary, features, leftOut, screens, look, stack, build })
      .nullable()
      .describe('The whole updated proposal if anything in it should change, otherwise null'),
  }),
);

export const SPLIT_WORK = brief(
  `The proposal is approved. Split the work into as few tasks as it needs, one to six, built one after another. A tiny app is one task. Build only what the proposal lists. The first task makes the smallest version that starts. Each later task adds something a person can see working. Choose the Docker image for the approved stack.\n\n${HOW_APPS_RUN}\n\n${WORKSHOP_RULES}`,
  z.object({ image, tasks: tasks.min(1), say }),
);

export const buildTask = (task: { title: string; details: string }) =>
  brief(
    `Build this, then check that it works by using it.\n${task.title}\n${task.details}\n\n${WORKSHOP_RULES}`,
    z.object({ say: z.string().describe('What works now, in one plain sentence') }),
  );

export const TEST = brief(
  `The app is running. Use it like a real person with the try_app tool: go through every feature in the proposal, wrong input, and a phone-sized screen. Run test.sh too. Report only what is broken, confusing, or doesn't follow the look in the proposal, not ideas for later. ${RECHECK}\n\n${WORKSHOP_RULES}`,
  z.object({ issues, say }),
);

export const REVIEW = brief(
  'Read the code. Report only what must be fixed before a person relies on it: bugs, security ' +
    `holes, lost data, or code the next developer could not follow. Style is not a reason. ${RECHECK}`,
  z.object({ issues, say }),
);

export const DEMO_REPLY = brief(
  "The person is trying the app and wrote to you. Answer their latest messages. If something " +
    'should change, turn it into as few tasks as possible. Otherwise leave the tasks empty.',
  z.object({
    reply: z.string().describe('Your answer to the person, one to three sentences'),
    tasks,
  }),
);

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

export function writePrompt(p: Project, task: string) {
  const { idea, findings, proposal, build: work, chat } = p;
  const parts = [`The person asked for a web app:\n${idea}`];
  if (findings.length > 0) parts.push(`Research:\n${bullets(findings)}`);
  if (proposal) parts.push(`${p.approved ? 'Approved' : 'Current'} proposal:\n${JSON.stringify(proposal, null, 1)}`);
  if (work) {
    const progress = work.tasks.map((t) => `${t.done ? 'Done' : 'To do'} (${t.owner}): ${t.title}`);
    parts.push(`The app runs in ${work.image}. Tasks:\n${bullets(progress)}`);
  }
  if (chat.length > 0) {
    parts.push(`Conversation so far:\n${chat.map((m) => `${m.who}: ${m.text}`).join('\n')}`);
  }
  return [...parts, `Your task: ${task}`, HOUSE_RULES].join('\n\n');
}
