/** Sounds and music for games: scripts a worker writes, turned into files by the sound kit. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { isInside, type Kit } from './kit.ts';
import type { SoundPiece } from './project.ts';

const SOUNDS = 'sounds';
const Name = z.string().regex(/^[a-z][a-z0-9_-]{0,40}$/);

const Reports = z.array(
  z.object({
    name: z.string(),
    /** The sound this file belongs to, and its file name. */
    of: z.string(),
    file: z.string(),
    seconds: z.number(),
    loudness: z.number(),
    peakAt: z.number(),
    deep: z.number(),
    middle: z.number(),
    bright: z.number(),
    problems: z.array(z.string()),
  }),
);

export type SoundFile = { of: string; file: string };
export type MadeSounds = { text: string; picture: Buffer | null; files: SoundFile[] };

export const soundPath = (file: string) => join(SOUNDS, file);
/** The script that makes them. */
export const scriptOf = ({ kind }: Pick<SoundPiece, 'kind'>) => (kind === 'music' ? 'music' : 'effects');

/**
 * Which files belong to which sound. Usually a script uses the planned name. But two planned sounds can also be
 * layers of one song, "pirate" with "calm" and "chase", and then only the files are called pirate-calm and pirate-chase.
 */
export function sortFiles(names: string[], made: SoundFile[]) {
  const sorted = new Map<string, string[]>();
  for (const { of, file } of made) {
    const stem = file.replace(/\.\w+$/, '');
    const fits = names.filter((name) => stem === name || stem.startsWith(`${name}-`)).toSorted((a, b) => b.length - a.length);
    const owner = names.includes(of) ? of : fits[0];
    if (owner) sorted.set(owner, [...(sorted.get(owner) ?? []), file]);
  }
  return sorted;
}

const failed = (text: string): MadeSounds => ({ text, picture: null, files: [] });
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Runs sounds/<name>.py. Whatever goes wrong is told to the worker, who can fix the script. */
export async function makeSounds(folder: string, name: string, run: NonNullable<Kit['run']>): Promise<MadeSounds> {
  if (!Name.safeParse(name).success) return failed('Use small letters, digits, - and _ in the name.');
  const read = async (file: string) => (isInside(folder, file) ? readFile(join(folder, file)).catch(() => null) : null);
  if (!(await read(join(SOUNDS, `${name}.py`)))) return failed(`Write the script to ${SOUNDS}/${name}.py first.`);
  const { ok, output } = await run(`make-sounds ${name}`);
  if (!ok) return failed(`The script stopped.\n${output}`);
  const reports = Reports.parse(JSON.parse(output));
  const lines = reports.map(
    ({ name: file, seconds, loudness, peakAt, deep, middle, bright, problems }) =>
      `- ${file}: ${seconds} s, ${loudness} dB at its loudest, peak at ${peakAt} s, ` +
      `${percent(deep)} deep, ${percent(middle)} middle, ${percent(bright)} bright.${problems.map((one) => ` Fix: ${one}`).join('')}`,
  );
  return {
    text: [
      'Made these, in this order from top to bottom in the picture:',
      ...lines,
      'For each one the picture shows the waveform, and below it which pitches it has over time, from 40 Hz at the ' +
        'bottom to 16 kHz at the top. The dotted lines are 100 Hz, 1 kHz and 10 kHz.',
    ].join('\n'),
    picture: await read(join(SOUNDS, 'pictures', `${name}.png`)),
    files: reports.map(({ of, file }) => ({ of, file })),
  };
}

/** Draws on the audio generator the user made with Claude, which is also the example in the sound kit. */
export const SOUND_GUIDE = `How you make sounds and music here:
- Write a script, ${SOUNDS}/<name>.py, then call make_sounds with the name. It writes .wav files for effects and .ogg
  files for music into ${SOUNDS}/. Use effects.py for all effects and music.py for the music. Never make sounds
  any other way, and never from bare beeps or plain noise.
- First read the whole example with the run tool: cat /opt/sound-maker/example_sounds.py. The functions are
  explained in /opt/sound-maker/sound.py. Learn how it works, but don't copy its melody, chords or sounds: yours
  follow this game's world, creatures and mood.
- Think of what really happens: what hits what, how heavy it is, what it is made of, how big the room is. Build each
  effect from two to five layers: a click for the moment of contact, a falling thump for weight, the material
  (metal with other partials for stone, wood, glass or bone), moving air, and what is left behind, such as
  crackle, dust or echo. Press strong hits together with np.tanh.
- Creatures speak with voice(): low mouth numbers and a slow rattle for big ones, high and quick for small ones.
  Mix in breath, made with sweep(noise(…)). A pain sound rises or breaks, a death falls and runs out of air.
- If the person gave sound files, given("name.mp3") brings one in, to use as it is or as a layer. You can't hear it, so
  look at its picture first, and do with it what they asked.
- Match the animations: a sound peaks when the hit lands, and starts within 0.05 s. Give every sound that is heard often
  three versions. What is heard often is short, soft and dark. What is rare and important may be long and bright.
- Loudness: big hits 0.9, the player's own moves 0.6 to 0.75, footsteps and clicks 0.2 to 0.4, music 0.5 to 0.6. Keep
  something between 300 and 3000 Hz in every effect, because small speakers play nothing deep.
- Music: pick a scale, a speed and three to five instruments that fit the world, 24 to 48 bars in clear parts:
  a start, a melody people remember, a second idea, a calm part, and the way back. A melody has a rhythm that
  comes back, steps more than it jumps, and rests. Repeat it with a change. Let some notes come late or softer.
  For a game with fights, use layers: one that always plays, and one that joins in danger.
- You can't hear, so check what you can: the picture and the numbers. Does the energy sit where the real thing has
  it? Do hits have a sharp start and a natural tail? Do different sounds look different? Say honestly in your answer
  that nobody has listened yet.
- In Godot: play effects with an AudioStreamRandomizer that holds all versions, with random_pitch 1.06. Put music and
  effects on their own buses. Set stream.loop = true for music, start its layers at the same moment, and fade them with
  volume_db over about a second. Never start more than four of the same sound at once. Leave out ${SOUNDS}/*.py
  and ${SOUNDS}/pictures when you list what the game needs.`;
