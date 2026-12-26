/** 3D models for games: the recipes a worker writes, and turning them into models with Blender. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { isInside } from './kit.ts';
import type { Model } from './project.ts';

const MODELS = 'models';
const MOST_TRIANGLES = 20_000;

const point = z.tuple([z.number(), z.number(), z.number()]);
const flatPoint = z.tuple([z.number(), z.number()]);
const length = z.number().positive().max(200);
const size = z.tuple([length, length, length]);
const word = z.string().regex(/^[a-z][a-z0-9_-]{0,40}$/, 'Use small letters, digits, - and _.');
const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Write colours like "#a0673c".');

const placed = {
  at: point.optional(),
  rotate: point.optional(),
  scale: point.optional(),
  segments: z.int().min(3).max(64).optional(),
};

const shapes = [
  { shape: z.literal('box'), size },
  { shape: z.literal('cylinder'), radius: length, height: length },
  { shape: z.literal('cone'), radius: length, top: z.number().min(0).optional(), height: length },
  { shape: z.literal('sphere'), radius: length },
  { shape: z.literal('egg'), size },
  { shape: z.literal('capsule'), radius: length, height: length },
  { shape: z.literal('torus'), radius: length, thickness: length },
  { shape: z.literal('lathe'), profile: z.array(flatPoint).min(2).max(100) },
  { shape: z.literal('extrude'), outline: z.array(flatPoint).min(3).max(100), depth: length },
  {
    shape: z.literal('tube'),
    path: z.array(point).min(2).max(60),
    radius: z.union([length, z.tuple([length, length])]),
    curved: z.boolean().optional(),
  },
] as const;

const anyShape = <Extra extends z.ZodRawShape>(extra: Extra) => {
  const [first, ...others] = shapes.map((shape) => z.strictObject({ ...shape, ...placed, ...extra }));
  return z.discriminatedUnion('shape', [first!, ...others]);
};

const part = anyShape({
  name: z.string().min(1).max(60).optional(),
  material: word,
  bevel: z.number().positive().max(2).optional(),
  smooth: z.boolean().optional(),
  lumpy: z.number().positive().max(0.5).optional(),
  melt: word.optional(),
  piece: word.optional(),
  cut: z.array(anyShape({})).max(20).optional(),
  mirror: z.array(z.enum(['x', 'y', 'z'])).max(3).optional(),
  repeat: z
    .strictObject({ count: z.int().min(1).max(60), step: point.optional(), turn: point.optional() })
    .optional(),
});

const Recipe = z
  .strictObject({
    description: z.string().min(1).max(200),
    size,
    budget: z.int().min(50).max(MOST_TRIANGLES).optional(),
    stands: z.boolean().optional(),
    materials: z.record(
      word,
      z.strictObject({
        color,
        roughness: z.number().min(0).max(1).optional(),
        metalness: z.number().min(0).max(1).optional(),
        glow: z.number().min(0).max(20).optional(),
        opacity: z.number().min(0.05).max(1).optional(),
      }),
    ),
    pieces: z.record(word, point).optional(),
    parts: z.array(part).min(1).max(200),
  })
  .superRefine(({ materials, pieces = {}, parts }, context) => {
    for (const [i, { material, piece }] of parts.entries()) {
      const complain = (field: string, message: string) =>
        context.addIssue({ code: 'custom', path: ['parts', i, field], message });
      if (!(material in materials)) complain('material', `"${material}" is not in materials.`);
      if (piece && !(piece in pieces)) complain('piece', `Give "${piece}" a pivot in pieces.`);
    }
  });

const Report = z.object({
  size: point,
  triangles: z.number(),
  pieces: z.array(z.string()),
  animations: z.array(z.string()).optional(),
  problems: z.array(z.string()),
});

export type Made = { text: string; sheet: Buffer | null; model: Model | null };
type Run = (script: string) => Promise<{ ok: boolean; output: string }>;

export const pictureOf = (name: string) => join(MODELS, 'pictures', `${name}.jpg`);
export const modelFile = (name: string) => join(MODELS, `${name}.glb`);

const VIEWS = 'The picture shows the front, the right side, and two corners. The grey person is 1.8 m tall.';

const failed = (text: string): Made => ({ text, sheet: null, model: null });

/** Builds models/<name>.json. Whatever goes wrong is told to the worker, who can fix the recipe. */
export async function makeModel(folder: string, name: string, run: Run): Promise<Made> {
  if (!word.safeParse(name).success) return failed('Use small letters, digits, - and _ in the name.');
  const text = await readInside(folder, join(MODELS, `${name}.json`));
  if (!text) return failed(`Write the recipe to ${MODELS}/${name}.json first.`);
  const recipe = readRecipe(text.toString());
  if (typeof recipe === 'string') return failed(recipe);
  const { ok, output } = await run(`make-model ${name}`);
  if (!ok) return failed(`Blender couldn’t build it.\n${output}`);
  const { size: [width, height, depth], triangles, pieces, problems } = Report.parse(JSON.parse(output));
  const report = [
    `Built ${modelFile(name)}: ${width} × ${height} × ${depth} m, ${triangles} triangles.`,
    ...(pieces.length > 0 ? [`Moving pieces: ${pieces.join(', ')}.`] : []),
    ...(problems.length > 0 ? ['Fix these problems:', ...problems] : []),
    VIEWS,
  ];
  return {
    text: report.join('\n'),
    sheet: await readInside(folder, join(MODELS, 'pictures', `${name}-views.jpg`)),
    model: { name, description: recipe.description, pictureAt: Date.now() },
  };
}

/** Shows a .glb the user gave. Only the names in `given` reach the command. */
export async function lookAtModel(folder: string, given: string[], name: string, run: Run): Promise<Made> {
  if (!given.includes(name)) return failed(`Choose one of: ${given.join(', ')}.`);
  const { ok, output } = await run(`make-model look ${name}`);
  if (!ok) return failed(`Blender couldn’t open it.\n${output}`);
  const { size: [width, height, depth], triangles, pieces, animations = [] } = Report.parse(JSON.parse(output));
  const text = [
    `${name}: ${width} × ${height} × ${depth} m, ${triangles} triangles.`,
    `Pieces: ${pieces.join(', ')}.`,
    `Animations: ${animations.join(', ') || 'none'}.`,
    VIEWS,
  ];
  const sheet = join(MODELS, 'pictures', `given-${name.replace('.glb', '')}-views.jpg`);
  return { text: text.join('\n'), sheet: await readInside(folder, sheet), model: null };
}

/** The recipe, or what is wrong with it in words the worker can act on. */
export function readRecipe(text: string) {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return `The recipe is not valid JSON. ${(error as Error).message}`;
  }
  const recipe = Recipe.safeParse(data);
  return recipe.success ? recipe.data : `The recipe has mistakes:\n${z.prettifyError(recipe.error)}`;
}

const readInside = async (folder: string, file: string) =>
  isInside(folder, file) ? readFile(join(folder, file)).catch(() => null) : null;

export const EXAMPLE = {
  description: 'A round little fox who can wave and walk',
  size: [0.9, 1.16, 1.15],
  budget: 5500,
  materials: {
    fur: { color: '#d9743a', roughness: 0.9 },
    cream: { color: '#fbe9cf', roughness: 0.9 },
    dark: { color: '#2a2230', roughness: 0.4 },
  },
  pieces: { 'arm-left': [0.25, 0.62, 0], 'arm-right': [-0.25, 0.62, 0], tail: [0, 0.3, -0.2] },
  parts: [
    { name: 'belly', shape: 'egg', size: [0.56, 0.62, 0.5], at: [0, 0.4, 0], material: 'fur', melt: 'skin' },
    { name: 'head', shape: 'egg', size: [0.6, 0.5, 0.52], at: [0, 0.85, 0.02], material: 'fur', melt: 'skin' },
    { name: 'muzzle', shape: 'egg', size: [0.26, 0.2, 0.26], at: [0, 0.78, 0.26], material: 'cream', melt: 'skin' },
    { name: 'ear', shape: 'cone', radius: 0.1, height: 0.24, at: [0.19, 1.08, 0], rotate: [0, 0, -14], material: 'fur', melt: 'skin', mirror: ['x'] },
    { name: 'leg', shape: 'capsule', radius: 0.09, height: 0.3, at: [0.14, 0.15, 0.02], material: 'dark', melt: 'skin', mirror: ['x'] },
    { name: 'eye', shape: 'sphere', radius: 0.045, at: [0.13, 0.91, 0.25], material: 'dark', mirror: ['x'] },
    { name: 'nose', shape: 'sphere', radius: 0.04, at: [0, 0.82, 0.39], material: 'dark' },
    { name: 'left arm', shape: 'tube', path: [[0.2, 0.62, 0], [0.34, 0.5, 0.05], [0.38, 0.36, 0.1]], radius: [0.08, 0.06], material: 'fur', piece: 'arm-left' },
    { name: 'right arm', shape: 'tube', path: [[-0.2, 0.62, 0], [-0.34, 0.5, 0.05], [-0.38, 0.36, 0.1]], radius: [0.08, 0.06], material: 'fur', piece: 'arm-right' },
    { name: 'tail', shape: 'tube', path: [[0, 0.28, -0.18], [0, 0.3, -0.38], [0, 0.52, -0.56], [0, 0.78, -0.52]], radius: [0.06, 0.13], material: 'cream', piece: 'tail' },
  ],
};

export const MODEL_GUIDE = `How you make 3D models here:
- Write a recipe in ${MODELS}/<name>.json, then call make_model with the name. Blender builds
  ${MODELS}/<name>.glb and you see it from four sides. Look closely, fix the recipe with small edits, and
  build again until it reads well at the size the game shows it. Two or three tries are normal. Never
  write Blender scripts, and never edit a .glb.
- Make the models the player sees most: the player's character first, then what they collect or avoid,
  then two or three big things that repeat, such as trees, rocks or houses. Turn, scale and recolour
  copies in the game instead of making many versions. Ground, sky, water and effects stay in Godot.
- Units are metres. Y is up, and the front faces +Z. It stands on y = 0, centred on x = 0 and z = 0.
  Angles are degrees. "at" is a part's middle.
- Recipe: description, size [wide, tall, deep], materials, parts, and optionally budget (most triangles,
  normally 8000; 300 to 2500 is right for things that repeat), "stands": false for things that hang or fly.
- Material: color, roughness, metalness, glow (1 to 5), opacity. There are no textures and no LODs: use three to five
  colours from the approved look, and let shape and light do the rest.
- Shapes: box size. sphere radius. egg size. cylinder radius height. cone radius top height. capsule
  radius height. torus radius thickness. lathe profile [[radius, y], …] turned around Y. extrude outline
  [[x, y], …] depth. tube path [[x, y, z], …] radius, or radius [start, end] for limbs, horns and branches.
  A tube's round ends reach one radius past its path.
- Every part has a shape and a material, and can have: name, at, rotate, scale, segments (few sides look
  low-poly), smooth true or false, bevel (rounds edges; use it on nearly every box), cut (shapes
  taken out), mirror ["x"] for a left and right copy, repeat { count, step, turn }.
- "melt": parts with the same melt name fuse into one smooth skin. Use it for bodies, heads and anything
  that is alive or soft, and overlap the parts well. Keep eyes and other small crisp things out of it.
- "lumpy": 0.05 to 0.25 pushes the surface in and out. Use it for rocks, leaves and clouds, with few segments.
- "piece": a part that moves on its own, such as an arm, a door or a wheel. Give each piece a pivot in
  "pieces". Write left and right pieces as two parts, not with mirror.
- The approved style comes first: smooth and round, blocky, few sides, muted or loud colours. Whatever
  the style, good models have a strong silhouette, big simple forms, and a little detail where
  people look. Parts overlap instead of floating.

This recipe builds a small fox:
${JSON.stringify(EXAMPLE)}`;
