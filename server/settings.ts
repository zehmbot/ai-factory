/** What the user can change about the factory, kept in a small file they could also edit by hand. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { access, constants, mkdir } from 'node:fs/promises';
import { isAbsolute, join, normalize } from 'node:path';
import { z } from 'zod';
import { RECOMMENDED_EFFORT, type RoleId } from './crews.ts';
import { MOST_WORKERS, type Settings } from './project.ts';
import { Trouble } from './trouble.ts';

const roles = Object.keys(RECOMMENDED_EFFORT) as [RoleId, ...RoleId[]];

export const SettingsInput = z.object({
  workspace: z.string().trim().min(1),
  workersAtOnce: z.int().min(1).max(MOST_WORKERS),
  samples: z.boolean(),
  effort: z.record(z.enum(roles), z.enum(['low', 'medium', 'high'])),
});

const fileIn = (data: string) => join(data, 'settings.json');

/** Anything missing or damaged falls back to what the factory recommends. */
export function readSettings(data: string, workspace: string): Settings {
  const recommended: Settings = {
    workspace,
    workersAtOnce: 2,
    samples: true,
    effort: RECOMMENDED_EFFORT,
  };
  try {
    const saved = JSON.parse(readFileSync(fileIn(data), 'utf8')) as Partial<Settings>;
    const effort = { ...recommended.effort, ...saved.effort };
    return SettingsInput.parse({ ...recommended, ...saved, effort });
  } catch {
    return recommended;
  }
}

export function saveSettings(data: string, settings: Settings) {
  mkdirSync(data, { recursive: true });
  writeFileSync(fileIn(data), JSON.stringify(settings, null, 2));
}

/** Creates the folder if needed and makes sure projects can be saved in it. */
export async function prepareWorkspace(path: string) {
  if (!isAbsolute(path)) throw new Trouble('Use a full path, such as C:\\Projects.');
  const folder = normalize(path);
  try {
    await mkdir(folder, { recursive: true });
    await access(folder, constants.W_OK);
  } catch {
    throw new Trouble('The factory can’t save in that folder. Choose another one.');
  }
  return folder;
}
