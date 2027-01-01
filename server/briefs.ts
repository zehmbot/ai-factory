/** What each worker is asked to do, and the shape of the answer it hands back. */

import { z } from 'zod';
import { CREWS, type DeveloperId, type Kind } from './crews.ts';
import { describeFiles, GIVEN } from './given-files.ts';
import { CHOOSING_GODOT, GODOT_IMAGE, GODOT_RULES } from './godot.ts';
import type { ArtPiece, JobName, Project, ScreenPiece, SoundPiece } from './project.ts';
import { scriptOf } from './sounds.ts';

const HOUSE_RULES = `House rules:
- You work in a small software factory. The person you work for is not a specialist.
- Write in short, plain sentences. Avoid jargon. No emoji and no markdown.
- Every list item is one sentence. Keep the first version small. Match its size to the idea: a tiny
  idea gets a tiny app, without extras nobody asked for.
- "say" is what you tell the person out loud in the meeting: one or two friendly sentences.
- Be honest about anything you are unsure of.
- The person has decided to build this. Help them do it well, and don't suggest buying something.
- Don't repeat what a colleague already said in the conversation.`;

const HOW_APPS_RUN = `How things run here:
- Everything runs in one Linux container made from one official Docker image.
- It serves everything on one port. If it needs a database, use one that runs inside that container.
- It must work without paid services or secret keys. Where one is needed later, read it from the
  environment and do something sensible without it, such as writing the message to the log.`;

const WORKSHOP_RULES = `How the workshop works:
- Your file tools open the project folder. Use paths relative to it.
- The run tool runs shell commands in the app's container, where the same folder is /app.
  Never use another way to run something. System packages can't be installed.
- The try_app tool opens your work in a real browser and shows you a picture. Don't install a browser.
- start.sh installs whatever is missing, then starts the app in the foreground on 0.0.0.0 and the
  port in $PORT. It must work in a fresh container and when run again.
- test.sh runs the automated tests and stops with an error if one fails.
- README.md says briefly what this is and how to start it.
- Follow the style and look in the proposal on every screen, on phones too. They win over any other
  advice here about how things should look. A plain, unstyled page isn't
  finished.
- Don't leave servers running, and don't use git. The factory saves your work when you finish.
- Earlier work on your task may already be in the folder. Look before you start.
- Write clean, simple code without filler comments, unused code or placeholder features.`;

const GAME_RULES = `Rules for games:
- It always has a browser version, because that is how it gets tested. If the person asked for a
  Windows game, that is the real one: describe it as a Windows game.
- It can be played with a keyboard. Browser games can also be played by touch.
- The crew makes all art, sound and music itself, in code or as files, unless the person gave some.
  Nothing is copied from other
  games, and nothing loads from other websites.
- It has a start screen, sound that can be muted, a pause, and a quick restart.
- window.game.state() returns the facts a tester needs: the current screen, score, lives, and where
  the player and nearby things are.
- In try_app a game stands still between your calls. Time only passes during "hold" and "wait".
  So "read" and "until" can't wait for a timer, a frame or a promise, and the frame rate can't be measured there.
  To play well, wait "until" window.game.state() shows the right moment, act, and repeat with
  "times". Use several pictures to judge movement.`;

/** What differs between the kinds of project. */
const KINDS: Record<
  Kind,
  { thing: string; rules: string; owners: Partial<Record<DeveloperId, string>>; test: string }
> = {
  web: {
    thing: 'web app',
    rules: '',
    owners: { front: 'what people see', back: 'data and logic' },
    test: 'Use it like a real person with the try_app tool: go through every feature in the proposal, wrong input, and a phone-sized screen.',
  },
  game: {
    thing: 'browser game',
    rules: `\n\n${GAME_RULES}`,
    owners: {
      gamedev: 'rules, movement, controls, and connecting the screens to the game',
      art: 'how it looks and moves: characters, 3D models, backgrounds, effects',
      design: 'how the screens look: start, display during play, menus and the end',
      sound: 'sound effects and music, and playing them at the right moment',
      level: 'levels, difficulty and pacing',
    },
    test: 'Play it for real with the try_app tool: start, do well, lose, restart, pause and mute, with the keyboard and on a phone-sized screen. Play at least one long run that reaches the hardest part. Check that it is fair, that the goal is clear, and that it gets harder at a good pace. Set "cover" once, on the call that shows the game at its best.',
  },
};

const list = (description: string) => z.array(z.string()).min(1).describe(description);
const say = z.string();
/** What the designer can promise. Update it whenever the crew gets a new way to make art. */
const STYLE_RULES = `The art style:
- If they picked or described no style, choose one the crew makes well. Start from clean,
  colourful low-poly for 3D, or bold, simple cartoon shapes for 2D. Then fit it to the subject: a horror
  game is dark, a cooking game is warm.
- The style the person asked for always wins over your own taste and over any default. Plan the look for it.
- The crew makes all art in code or, for 3D games, in Blender. It has no image generator, and
  can only use artwork from elsewhere if the person gives it. Judge honestly how well it can make the style:
  strong: flat, minimal, geometric, neon, low-poly 3D, toy-like, cartoon, simple pixel art and retro, and for 3D
  games also voxel art and pixel-textured or hand-painted low-poly characters, animated, with or without dark outlines.
  partly: hand-drawn, watercolour, comic, detailed or smoothly animated pixel art.
  weak: realistic, photographic, anime characters, detailed illustrations.
- Files the person gave change this. If they cover most of what people will see, the fit is strong.
- If it isn't strong, say so in "say", tell them they can add their own files in the chat, and name the closest style the crew can make well. The person decides.
  Until they do, plan the look for the style they asked for, as well as the crew can make it.`;
const RECHECK =
  'If the task list already has fixes, check only those and what they could have broken.';

const features = list('Three to six things it does');
const leftOut = z.array(z.string()).describe("Two to four things the first version won't do");
const summary = z.string().describe('One or two sentences: what it is and who it is for');
const build = list('Three to six build steps');
const play = list(
  'Four to seven rules: what the player does over and over, the goal, how it ends, and how it gets harder',
);
const screens = list('Two to five screens and what is on each');
const look = list(
  'Three to five decisions on how it looks: exact colours, typefaces, shapes and mood, chosen for this subject',
);
const style = z
  .object({
    wanted: z.string().describe('The art style, in a few plain words'),
    chosenBy: z.enum(['person', 'team']).describe('Whether they asked for it, or you picked it for them'),
    fit: z.enum(['strong', 'partly', 'weak']).describe('How well this crew can make it'),
    why: z
      .string()
      .describe('One honest sentence. If they asked: what will look right and what will not. If you picked: why it suits this.'),
    closest: z
      .string()
      .describe('Unless the fit is strong: the nearest style you can make well, in one sentence. Otherwise empty.'),
  });
const stack = z
  .array(
    z.object({
      part: z.string().describe('For example: screens, server, database'),
      choice: z.string().describe('The technology'),
      why: z.string().describe('One plain sentence on why it fits this project'),
    }),
  )
  .min(1);

/** Official images only: they have no owner name, so no slash. */
const image = z
  .string()
  .regex(/^[a-z0-9]+([._-][a-z0-9]+)*:[a-zA-Z0-9][a-zA-Z0-9._-]*$/)
  .describe('An official Docker image with a version, such as python:3.14 or node:24');

export type Brief<Answer> = {
  name: JobName;
  task: string;
  answer: z.ZodType<Answer>;
  /** For jobs that should stay shorter than usual. */
  limits?: { minutes: number; turns: number };
  /** For jobs that need the best model, whoever does them. */
  isHard?: boolean;
};

const brief = <Answer>(
  name: JobName,
  task: string,
  answer: z.ZodType<Answer>,
  limits?: Brief<Answer>['limits'],
): Brief<Answer> => ({ name, task, answer, limits });

function briefsFor(kind: Kind) {
  const { thing, rules, owners, test } = KINDS[kind];
  const isGame = kind === 'game';
  const styleRules = isGame ? `\n\n${STYLE_RULES}` : '';
  const runs = `${HOW_APPS_RUN}${rules}${isGame ? `\n\n${CHOOSING_GODOT}` : ''}`;
  const workshop = `${WORKSHOP_RULES}${rules}`;
  const jobs = Object.entries(owners).map(([id, job]) => `${id}: ${job}`);
  const owner = z.enum(CREWS[kind].developers).describe(jobs.join('. '));
  const design = isGame ? { play, screens, look, style } : { screens, look };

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

  const models = z
    .array(
      z.object({
        name: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/).describe('Its file name, such as goblin'),
        title: z.string().describe('What the person reads, in one to four words'),
        details: z.string().describe('What it is, its size in metres, how it should look, and for anything alive the animations the game needs, such as Idle, Run, Attack, Hurt and Death'),
      }),
    )
    .max(6)
    .describe(
      'Only for games made with Godot in 3D, otherwise empty. The one to six models people will see most, for the person to approve before anything is built. The player\'s character comes first, because it sets the style for the rest',
    );
  const sounds = z
    .array(
      z.object({
        name: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/).describe('Its file name, such as sword-hit'),
        title: z.string().describe('What the person reads, in one to four words'),
        details: z.string().describe('The moment it plays, what makes it, and how it should feel'),
        kind: z.enum(['effect', 'music']),
      }),
    )
    .max(18)
    .describe(
      'Only for games made with Godot, otherwise empty. Every sound the game needs, for the person to approve before anything is built: six to fourteen effects, and one or two pieces of music. Music that changes with the action, such as calm and battle, is one piece with layers, not two',
    );
  const uiScreens = z
    .array(
      z.object({
        name: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/).describe('Its file name, such as start, hud, pause, win or lose'),
        title: z.string().describe('What the person reads, in one to three words'),
        details: z.string().describe('When it shows, what is on it, and what the player can do there'),
      }),
    )
    .max(8)
    .describe(
      'Only for games made with Godot, otherwise empty. Every screen from the approved proposal, for the person to approve before anything is built: usually the start, the display during play, pause, and the end',
    );
  const forGames: { models?: typeof models; sounds?: typeof sounds; screens?: typeof uiScreens } = isGame
    ? { models, sounds, screens: uiScreens }
    : {};

  return {
    research: brief(
      'research',
      `Find out which ${thing}s like this already exist, and what people love and complain about. Do at most three web searches. Report only what helps decide what to build.`,
      z.object({
        name: z.string().describe('A short project name, two or three words'),
        findings: list('Three to five useful facts'),
        say,
      }),
    ),
    spec: brief(
      'spec',
      `Write the proposal for the first version, using the research.${isGame ? ' Every game here gets simple sound with a mute button, a pause and a quick restart, so never list those as left out.' : ''}`,
      z.object({ summary, features, leftOut, say }),
    ),
    buildPlan: brief(
      'plan',
      `Choose the stack and the build steps. There is no default stack: pick what fits this project and the art style they asked for best, and prefer few, well-known parts.\n\n${runs}`,
      z.object({ stack, build, say }),
    ),
    design: brief(
      'design',
      `${
        isGame
          ? 'Design the game. Find the one action that is fun to repeat, and build everything on it. Keep the first version to what one person can finish playing in a few minutes. Then decide the look: give it a character of its own.'
          : 'Describe the screens, keeping the number of screens and steps low. Then decide the look: give it a character that suits the subject and the people using it, not a generic template.'
      }${styleRules}`,
      z.object({ ...design, say }),
    ),
    opinion: brief(
      'opinion',
      `The CTO proposed a stack. You will build with it. Say whether you agree from your side of the work. Disagree only if something else is clearly better for this project, and name it.\n\n${runs}`,
      z.object({ agree: z.boolean(), say }),
    ),
    settleStack: brief(
      'settle',
      `A developer disagreed with your stack. Weigh what they said, make the final choice, and explain it.\n\n${runs}`,
      z.object({ stack, build, say }),
    ),
    reply: brief(
      'reply',
      `You are in the meeting, speaking for the team. Answer the person's latest messages. If they want something changed, change the proposal and keep every part of it consistent.${isGame ? ' If they choose another art style, update "style" and "look" together.' : ''}${styleRules}`,
      z.object({
        reply: z.string().describe('Your answer to the person, one to three sentences'),
        proposal: z
          .object({ summary, features, leftOut, ...design, stack, build })
          .nullable()
          .describe('The whole updated proposal if anything in it should change, otherwise null'),
        ...(isGame && {
          newSample: z
            .boolean()
            .describe('True if the sample picture must be made again: they want it to look different, or the art style, the main character or the files for it changed'),
        }),
      }),
    ),
    splitWork: brief(
      'split',
      `The proposal is approved. Split the work into as few tasks as it needs, one to six, built one after another. Something tiny is one task. Build only what the proposal lists. The first task makes the smallest version that starts${isGame ? ' and can be played' : ''}. Each later task adds something a person can see working. Choose the Docker image for the approved stack.\n\n${runs}\n\n${WORKSHOP_RULES}`,
      z.object({ image, tasks: tasks.min(1), ...forGames, say }),
    ),
    model: brief(
      'model',
      `You are in the art room, working on one 3D model for this game with the person who asked for it. Nothing
else is built yet, so make only this model. No scenes, scripts or tests, and don't run the game.
- If the person wrote to you, do what they asked and keep what they already liked. If they only asked a
  question, answer it and change nothing.
- If they gave a picture of this model, that picture decides everything: the way it is built, shapes,
  proportions, pose, colours, and whether it has outlines. It wins over the approved look, the sample
  picture and the other models. Leave out what isn't in it, such as moss or outlines. If the game needs
  something extra, ask the person in "say" instead of adding it.
- Work on it with compare_model: after your first good version, put it beside the picture, name the three
  biggest differences for yourself, fix them, and compare again. Do this at least twice, and end with a
  comparison of the final version, because the person sees that one.
- Never change another model. Without a picture of its own, this one should look like the finished ones.`,
      z.object({
        say: z
          .string()
          .describe('What you tell the person about this model, one to three sentences. Be honest about what does not match yet'),
      }),
      { minutes: 45, turns: 110 },
    ),
    screens: brief(
      'screens',
      `You are in the art room, working on the screens of this game with the person who asked for it. The game itself
isn't built yet. This folder is a small Godot project that is already set up and only shows your screens.
- Keep to the approved proposal: its screens, its look, its colours and its words.
- If the person wrote to you about a screen, do what they asked and keep what they already liked. If they only
  asked a question, answer it and change nothing.
- Leave the other screens as they are, unless the change is about something they share, such as the letters. Then
  say so in your answer.
- Work only in ui/. Don't change project.godot, scenes/ or scripts/.`,
      z.object({
        answers: z
          .array(
            z.object({
              name: z.string().describe('The name of the screen'),
              say: z.string().describe('What you tell the person about this screen, one or two plain sentences: the idea behind it, or what you changed'),
            }),
          )
          .describe('One answer for every screen you were asked for'),
      }),
      { minutes: 45, turns: 130 },
    ),
    sounds: brief(
      'sound',
      `You are in the sound room, working on the sounds of this game with the person who asked for it. Nothing else
is built yet, so make only the sounds you are asked for now. No scenes, other scripts or tests, and don't run the game.
- If the person wrote to you about a sound, do what they asked and keep what they already liked. If they only
  asked a question, answer it and change nothing.
- Never change a sound you were not asked about. Leave its part of the script exactly as it is.
- If there are models, look at their pictures in models/pictures/, and at the moves in models/<name>.py. A sound
  must fit the size, the material and the timing of what makes it.
- All sounds of the game belong together: the same world, the same roughness, one loudest sound.`,
      z.object({
        answers: z
          .array(
            z.object({
              name: z.string().describe('The name of the sound'),
              say: z.string().describe('What you tell the person about this sound, one or two plain sentences: how it is built, or what you changed'),
            }),
          )
          .describe('One answer for every sound you were asked for'),
      }),
      { minutes: 40, turns: 90 },
    ),
    buildTask: brief(
      'build',
      `Build your task, then check that it works by ${isGame ? 'playing' : 'using'} it.\n\n${workshop}`,
      z.object({ say: z.string().describe('What works now, in one plain sentence') }),
    ),
    test: brief(
      'test',
      `The ${thing} is running. ${test} Run test.sh too. Report only what is broken, confusing, or doesn't follow the proposal, not ideas for later. ${RECHECK}\n\n${workshop}`,
      z.object({ issues, say }),
    ),
    review: brief(
      'review',
      `Read the code. Report only what must be fixed before a person relies on it: bugs, security holes, lost data, or code the next developer could not follow. Style is not a reason. ${RECHECK}`,
      z.object({ issues, say }),
    ),
    demoReply: brief(
      'demoReply',
      `The person is trying the ${thing} and wrote to you. Answer their latest messages. If something should change, turn it into as few tasks as possible. Otherwise leave the tasks empty.`,
      z.object({
        reply: z.string().describe('Your answer to the person, one to three sentences'),
        tasks,
      }),
    ),
  };
}

export const BRIEFS = { web: briefsFor('web'), game: briefsFor('game') } satisfies Record<Kind, object>;

const SAMPLE_IN_MEETING =
  'The person sees a sample picture of the art style: sample/picture.jpg. The Technical Artist makes a new one when it should change.';
const APPROVED_SAMPLE = `The person approved this look: sample/picture.jpg. Look at it with Read before you make or judge
anything people will see. The game must look like it, or better. Reuse what is useful from sample/, such as the
recipes in sample/models/, by copying it. Never change sample/ itself.`;

const describeMessages = (chat: Project['chat']) =>
  chat
    .map(({ who, text, files = [] }) =>
      [`${who}: ${text}`, ...files.map((name) => `(${who} added ${GIVEN}/${name})`)].join(' '),
    )
    .join('\n');

/** What was decided in the art room, so nobody has to ask again. */
const describeArt = (art: ArtPiece[]) => `Models from the art room:
${art
  .map(({ name, title, details, status, chat }) => {
    const wishes = chat.filter(({ who }) => who === 'you');
    const said = wishes.length > 0 ? `\n  The person said about it:\n${describeMessages(wishes).replaceAll(/^/gm, '  ')}` : '';
    const progress = { waiting: 'not made yet', ready: 'waiting for approval', approved: 'approved' }[status];
    return `- models/${name}.glb (${title}, ${progress}): ${details}${said}`;
  })
  .join('\n')}
The person approved these models themselves. Use them as they are, and change an approved one only if your task
says so. It then goes back to the person for approval.`;

/** What was decided in the sound room, and what the files are called. */
const describeSounds = (sounds: SoundPiece[]) => `Sounds from the sound room:
${sounds
  .map(({ name, title, details, kind, status, files, chat }) => {
    const wishes = chat.filter(({ who }) => who === 'you');
    const said = wishes.length > 0 ? `\n  The person said about it:\n${describeMessages(wishes).replaceAll(/^/gm, '  ')}` : '';
    const where = files.length > 0 ? files.map((file) => `sounds/${file}`).join(', ') : 'not made yet';
    return `- ${name} (${title}, ${kind}, ${status}): ${details} Files: ${where}${said}`;
  })
  .join('\n')}
The person approved these sounds themselves. Play them as they are, at the moments described. Numbered files are
versions of one effect, to choose from at random. The other files of a piece of music are layers that play together.`;

/** What was decided about the screens, and where they are. */
const describeScreens = (pieces: ScreenPiece[]) => `Screens from the art room:
${pieces
  .map(({ name, title, details, status, chat }) => {
    const wishes = chat.filter(({ who }) => who === 'you');
    const said = wishes.length > 0 ? `\n  The person said about it:\n${describeMessages(wishes).replaceAll(/^/gm, '  ')}` : '';
    return `- ui/${name}.tscn (${title}, ${status}): ${details}${said}`;
  })
  .join('\n')}
The person approved these screens themselves. Use them as they are.`;

/** The rest of a screens job: which ones are due, and what was said about each. */
export const screensTask = (due: ScreenPiece[]) =>
  `Work on these screens, each as ui/<name>.tscn with exactly its name:
${due
  .map(({ name, title, details, status, chat }) => {
    const talk = chat.length > 0 ? `\n  Your conversation about it:\n${describeMessages(chat).replaceAll(/^/gm, '  ')}` : '';
    return `- ${name} (${title}, ${status === 'waiting' ? 'new' : 'already made'}): ${details}${talk}`;
  })
  .join('\n')}`;

/** The rest of a sound room job: which sounds are due, and what was said about each. */
export const soundsTask = (due: SoundPiece[]) =>
  `Work on these, all in sounds/${scriptOf(due[0]!)}.py, each with exactly its name:
${due
  .map(({ name, title, details, status, chat }) => {
    const talk = chat.length > 0 ? `\n  Your conversation about it:\n${describeMessages(chat).replaceAll(/^/gm, '  ')}` : '';
    return `- ${name} (${title}, ${status === 'waiting' ? 'new' : 'already made'}): ${details}${talk}`;
  })
  .join('\n')}`;

/** The rest of an art room job: which model it is about, and what was said about it. */
export const pieceTask = ({ name, title, details, chat }: ArtPiece) =>
  `Make ${title} as models/${name}.json and models/${name}.glb.
${details}${chat.length > 0 ? `\n\nYour conversation about this model:\n${describeMessages(chat)}` : ''}`;

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

export function writePrompt(p: Project, task: string) {
  const { kind, idea, findings, proposal, build: work, chat } = p;
  const parts = [`The person asked for a ${KINDS[kind].thing}:\n${idea}`];
  // Once there is a proposal with a style, that one counts.
  if (p.style && !proposal?.style) parts.push(`The art style they picked: ${p.style}`);
  if (findings.length > 0) parts.push(`Research:\n${bullets(findings)}`);
  if (proposal) parts.push(`${p.approved ? 'Approved' : 'Current'} proposal:\n${JSON.stringify(proposal, null, 1)}`);
  if (work) {
    const progress = work.tasks.map((t) => `${t.done ? 'Done' : 'To do'} (${t.owner}): ${t.title}`);
    parts.push(`It runs in ${work.image}. Tasks:\n${bullets(progress)}`);
    if (work.image === GODOT_IMAGE) parts.push(GODOT_RULES);
  }
  if (p.files.length > 0) parts.push(describeFiles(p.files));
  if (p.sample?.pictureAt) parts.push(p.approved ? APPROVED_SAMPLE : SAMPLE_IN_MEETING);
  if (work?.art?.length) parts.push(describeArt(work.art));
  if (work?.sounds?.length) parts.push(describeSounds(work.sounds));
  if (work?.screens?.length) parts.push(describeScreens(work.screens));
  if (chat.length > 0) parts.push(`Conversation so far:\n${describeMessages(chat)}`);
  return [...parts, `Your task: ${task}`, HOUSE_RULES].join('\n\n');
}
