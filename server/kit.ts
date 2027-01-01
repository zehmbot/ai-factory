/** The tools a worker gets inside a project folder, and the walls around them. */

import { lstatSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  createSdkMcpServer,
  tool,
  type HookCallback,
  type Options,
} from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { LiveApp } from './live-app.ts';
import { Comparison, type Made } from './models.ts';
import type { MadePictures } from './screens.ts';
import type { MadeSounds } from './sounds.ts';
import { AppDidNotStart } from './workshop.ts';

type Run = (script: string) => Promise<{ ok: boolean; output: string }>;

export type Kit = {
  folder: string;
  canEdit?: boolean;
  run?: Run;
  app?: LiveApp;
  /** Builds the 3D model with this name from its recipe. */
  model?: (name: string) => Promise<Made>;
  /** Makes the sounds this script describes. */
  sounds?: (name: string) => Promise<MadeSounds>;
  /** Draws the frames, buttons and icons this script describes. */
  pictures?: (name: string) => Promise<MadePictures>;
  /** Puts a 3D model beside a picture the user gave. */
  compare?: (comparison: Comparison) => Promise<Made>;
  /** Shows a 3D model the user gave. */
  look?: (name: string) => Promise<Made>;
};

const READ_TOOLS = ['Read', 'Glob', 'Grep'];
const EDIT_TOOLS = ['Write', 'Edit'];

export function toolsFor({ folder, canEdit, run, app, model, compare, look, sounds, pictures }: Kit): Partial<Options> {
  const files = canEdit ? [...READ_TOOLS, ...EDIT_TOOLS] : READ_TOOLS;
  const custom = [
    ...(run ? [runTool(run)] : []),
    ...(app ? [tryAppTool(app)] : []),
    ...(model ? [makeModelTool(model)] : []),
    ...(compare ? [compareTool(compare)] : []),
    ...(look ? [lookTool(look)] : []),
    ...(sounds ? [soundsTool(sounds)] : []),
    ...(pictures ? [picturesTool(pictures)] : []),
  ];
  return {
    cwd: folder,
    tools: files,
    allowedTools: [...files, ...custom.map(({ name }) => `mcp__workshop__${name}`)],
    mcpServers: custom.length > 0 ? { workshop: createSdkMcpServer({ name: 'workshop', tools: custom }) } : {},
    hooks: { PreToolUse: [{ hooks: [stayInside(folder)] }] },
  };
}

const runTool = (run: Run) =>
  tool(
    'run',
    'Runs a shell command in the app container, in /app. Stops after five minutes.',
    {
      command: z.string(),
      purpose: z
        .string()
        .describe('What this is for, in two to six plain words, such as “Running the tests”'),
    },
    async ({ command }) => {
      const { ok, output } = await run(command);
      return { content: [{ type: 'text', text: `${ok ? 'It worked.' : 'It failed.'}\n${output}` }] };
    },
  );

const tryAppTool = (app: LiveApp) =>
  tool(
    'try_app',
    'Uses the app in a real browser, starting it with start.sh if needed. Opens a path if you give ' +
      'one, does the actions in order, then returns the visible text, any errors, and a picture. ' +
      'The page stays open between calls.',
    {
      restart: z.boolean().optional().describe('Restart the app first, to see changed code'),
      path: z.string().optional().describe('Such as /bookings'),
      phone: z.boolean().optional().describe('Use a phone-sized screen'),
      actions: z
        .array(
          z.object({
            do: z.enum(['click', 'fill', 'select', 'press', 'hold', 'wait', 'picture']),
            target: z
              .string()
              .optional()
              .describe('A Playwright selector, such as role=button[name="Save"]'),
            value: z
              .string()
              .optional()
              .describe('Text to fill, option to select, or keys such as ArrowRight+Space'),
            ms: z.number().optional().describe('How long to hold or wait at most'),
            until: z
              .string()
              .optional()
              .describe('For wait: JavaScript that stops the wait when true'),
          }),
        )
        .optional(),
      times: z.number().optional().describe('Repeat all the actions, up to 100 times'),
      read: z
        .string()
        .optional()
        .describe('JavaScript to read from the page afterwards, such as document.title. A plain value, nothing to wait for'),
      cover: z.boolean().optional().describe('Use the last picture to show the project to the person'),
    },
    async (visit) => {
      const sight = await app.visit(visit).catch((error: unknown) => {
        if (error instanceof AppDidNotStart) return error;
        throw error;
      });
      if (sight instanceof AppDidNotStart) {
        return { content: [{ type: 'text', text: `The app did not start.\n${sight.message}` }] };
      }
      const report = [
        sight.text,
        ...(sight.read === null ? [] : [`Read:\n${sight.read}`]),
        ...(sight.errors.length > 0 ? [`Errors:\n${sight.errors.join('\n')}`] : []),
      ];
      return {
        content: [{ type: 'text', text: report.join('\n\n') }, ...sight.pictures.map((picture) => asImage(picture))],
      };
    },
  );

const makeModelTool = (make: NonNullable<Kit['model']>) =>
  tool(
    'make_model',
    'Builds models/<name>.glb from the recipe in models/<name>.json, and for characters from the script ' +
      'models/<name>.py. Returns its size, any problems, pictures from four sides, and frames of its animations.',
    { name: z.string().describe('Such as fox') },
    async ({ name }) => showMade(await make(name)),
  );

const soundsTool = (make: NonNullable<Kit['sounds']>) =>
  tool(
    'make_sounds',
    'Makes all sounds and music described in sounds/<name>.py. Returns their length, loudness and pitch, any ' +
      'problems, and a picture of each.',
    { name: z.string().describe('Such as effects or music') },
    async ({ name }) => {
      const { text, picture } = await make(name);
      return { content: [{ type: 'text', text }, ...(picture ? [asImage(picture, 'image/png')] : [])] };
    },
  );

const picturesTool = (make: NonNullable<Kit['pictures']>) =>
  tool(
    'make_pictures',
    'Draws all pictures described in ui/<name>.py, such as frames, buttons and icons. Returns their sizes and a ' +
      'picture of all of them, enlarged.',
    { name: z.string().describe('Such as frames or icons') },
    async ({ name }) => {
      const { text, picture } = await make(name);
      return { content: [{ type: 'text', text }, ...(picture ? [asImage(picture, 'image/png')] : [])] };
    },
  );

const compareTool = (compare: NonNullable<Kit['compare']>) =>
  tool(
    'compare_model',
    'Shows a part of a picture the person gave on the left, and your finished model from the same side on ' +
      'the right. The person sees the latest one too.',
    Comparison.shape,
    async (comparison) => showMade(await compare(comparison)),
  );

const lookTool = (look: NonNullable<Kit['look']>) =>
  tool(
    'look_at_model',
    'Shows a .glb the person gave, from four sides, with its size, pieces and animations.',
    { name: z.string().describe('Its file name in given/, such as car.glb') },
    async ({ name }) => showMade(await look(name)),
  );

const showMade = ({ text, sheet, moves }: Made) => ({
  content: [{ type: 'text' as const, text }, ...[sheet, moves].flatMap((picture) => (picture ? [asImage(picture)] : []))],
});

const asImage = (picture: Buffer, mimeType = 'image/jpeg') => ({
  type: 'image' as const,
  data: picture.toString('base64'),
  mimeType,
});

/** Refuses any path outside the project folder, even through a link inside it. */
export function isInside(folder: string, path: string) {
  try {
    let entry = resolve(folder, path);
    while (!lstatSync(entry, { throwIfNoEntry: false })) {
      if (entry === dirname(entry)) return false;
      entry = dirname(entry);
    }
    const way = relative(realpathSync.native(folder), realpathSync.native(entry));
    return !isAbsolute(way) && way.split(/[\\/]/)[0] !== '..';
  } catch {
    return false;
  }
}

const isWildPattern = (pattern: string) => isAbsolute(pattern) || pattern.split(/[\\/]/).includes('..');

const stayInside =
  (folder: string): HookCallback =>
  async (input) => {
    if (input.hook_event_name !== 'PreToolUse' || input.tool_name.startsWith('mcp__')) return {};
    const { file_path, path, pattern, glob } = input.tool_input as Record<string, unknown>;
    const paths = [file_path, path].filter((x) => typeof x === 'string');
    const patterns = [input.tool_name === 'Glob' ? pattern : null, glob].filter((x) => typeof x === 'string');
    if (paths.every((x) => isInside(folder, x)) && !patterns.some(isWildPattern)) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'Stay inside the project folder.',
      },
    };
  };
