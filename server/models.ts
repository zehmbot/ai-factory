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

/** Each is painted by the function with the same name in docker/godot/model-maker/paint.py. */
const PATTERNS = ['plain', 'patches', 'spots', 'fur', 'skin', 'cloth', 'wood', 'planks', 'stone', 'bricks', 'leaves', 'metal'] as const;
const share = z.number().min(0).max(1);

const mark = z.strictObject({
  material: word,
  at: point,
  size,
  rotate: point.optional(),
  shape: z.enum(['egg', 'box']).optional(),
  mirror: z.boolean().optional(),
  ragged: share.optional(),
  on: word.optional(),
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
        pattern: z.enum(PATTERNS).optional(),
        second: color.optional(),
        grain: z.number().min(0.005).max(20).optional(),
        contrast: share.optional(),
      }),
    ),
    texture: z
      .strictObject({
        look: z.enum(['pixel', 'painted']),
        pixels: z.literal([64, 128, 256, 512, 1024]).optional(),
        shading: share.optional(),
        edges: share.optional(),
        seed: z.int().min(0).max(9999).optional(),
      })
      .optional(),
    marks: z.array(mark).max(60).optional(),
    outline: z.strictObject({ color, width: z.number().positive().max(0.2) }).optional(),
    pieces: z.record(word, point).optional(),
    parts: z.array(part).min(1).max(200),
  })
  .superRefine(({ materials, pieces = {}, parts, texture, marks = [] }, context) => {
    if (!texture && (marks.length > 0 || Object.values(materials).some(({ pattern }) => pattern))) {
      context.addIssue({ code: 'custom', path: ['texture'], message: 'Patterns and marks need a texture.' });
    }
    for (const [i, { material, on }] of marks.entries()) {
      for (const used of [material, on]) {
        if (!used || used in materials) continue;
        context.addIssue({ code: 'custom', path: ['marks', i], message: `"${used}" is not in materials.` });
      }
    }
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
/** From the front, the side and two corners. */
export const viewsOf = (name: string) => join(MODELS, 'pictures', `${name}-views.jpg`);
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
    sheet: await readInside(folder, viewsOf(name)),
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
  texture: { look: 'painted', pixels: 512 },
  materials: {
    fur: { color: '#d9743a', second: '#e58a4a', pattern: 'fur', grain: 0.07, roughness: 0.9 },
    cream: { color: '#fbe9cf', second: '#f0d3ab', pattern: 'fur', grain: 0.07, contrast: 0.3, roughness: 0.9 },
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
    { name: 'tail', shape: 'tube', path: [[0, 0.28, -0.18], [0, 0.3, -0.38], [0, 0.52, -0.56], [0, 0.78, -0.52]], radius: [0.06, 0.13], material: 'fur', piece: 'tail' },
  ],
  marks: [
    { material: 'cream', at: [0, 0.4, 0.24], size: [0.36, 0.44, 0.3], ragged: 0.25, on: 'fur' },
    { material: 'cream', at: [0, 0.86, -0.5], size: [0.4, 0.36, 0.4], ragged: 0.4, on: 'fur' },
    { material: 'dark', at: [0, 0.75, 0.38], size: [0.1, 0.014, 0.12], shape: 'box', on: 'cream' },
  ],
};

/** The advice on form and painting draws on two MIT-licensed skill collections named in the README. */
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
- Material: color, roughness, metalness, glow (1 to 5), opacity. Use three to five colours from the approved
  look. With a texture it can also have: pattern, second (a second colour in the pattern), grain (the size
  of one strand, stone or board in metres) and contrast (0 to 1, normally 0.5).
- Patterns: ${PATTERNS.join(', ')}.
- "texture" paints the whole model, with shadows in the hollows, light from above and worn edges:
  { look, pixels, shading, edges }. look "pixel" has crisp square pixels and few tones, for retro games:
  64 to 256 pixels. look "painted" is soft, like brushwork: 512, or 1024 for the hero. shading and edges
  go from 0 to 1. Give nearly every model a texture. Leave it out only if the approved style is flat colour.
- "marks" paint details onto the surface without adding shapes: a pale belly, a mouth, stripes, a scar,
  moss, a badge. A mark is an egg or a "box" in the model's space, and colours every surface inside it, so
  let it reach through the skin: { material, at, size, rotate, shape, mirror: true, ragged (0 to 1, a rough
  edge), on (only this material) }. Later marks cover earlier ones.
- "outline": { color, width } draws a dark line around the model, for cartoon and comic styles. About 1% of
  its height. Use it on every model of a game or on none.
- Shapes: box size. sphere radius. egg size. cylinder radius height. cone radius top height. capsule
  radius height. torus radius thickness. lathe profile [[radius, y], …] turned around Y. extrude outline
  [[x, y], …] depth. tube path [[x, y, z], …] radius, or radius [start, end] for limbs, horns and branches.
  A tube's round ends reach one radius past its path.
- Every part has a shape and a material, and can have: name, at, rotate, scale, segments (few sides look
  low-poly), smooth true or false, bevel (rounds edges; use it on nearly every box), cut (shapes
  taken out), mirror ["x"] for a left and right copy, repeat { count, step, turn }.
- "melt": parts with the same melt name fuse into one smooth skin. Use it for bodies, heads and anything
  that is alive or soft, and overlap the parts well. Keep eyes and other small crisp things out of it.
  With smooth false on one of them and a low budget (700 to 2000) the skin gets flat facets, like a
  classic low-poly character.
- "lumpy": 0.05 to 0.25 pushes the surface in and out. Use it for rocks, leaves and clouds, with few segments.
- "piece": a part that moves on its own, such as an arm, a door or a wheel. Give each piece a pivot in
  "pieces". Write left and right pieces as two parts, not with mirror.
- The approved style comes first: smooth and round, blocky, few sides, muted or loud colours.

How good models are made:
- Look at every reference picture with Read first. Write down for yourself: how many heads tall it is, the
  widest and thinnest places, the pose, the three main colours, how surfaces are painted, and whether it has
  outlines. After each build, compare your picture with the reference on exactly those points, and fix the
  biggest difference first. Take the style and proportions, but never copy a character from another game.
- Work from big to small. First only the main masses, until the outline of the shape alone says what it is.
  Then the second forms: shoulders, brow, hands, folds. Small details come last, and as marks if possible.
- Proportions carry the character. A person is 7 to 8 heads tall, a game hero 4 to 6, a cute one 2 to 4.
  Eyes sit halfway up the head, wrists reach the hips, and a hand is as long as the face. Exaggerate on purpose:
  bigger hands, feet and head read better from far away.
- Avoid a row of separate balls and boxes. Limbs taper, joints overlap deeply, and bodies lean or bend a little.
- Paint has three layers: a base colour, a pattern that says what it is made of, and marks where the eye should
  go. Keep calm areas next to busy ones. Neighbouring materials differ clearly in lightness, not only in hue.
- Use the same look, grain and outline width per metre for every model of the game, so they belong together.
- Parts overlap instead of floating.

This recipe builds a small fox:
${JSON.stringify(EXAMPLE)}`;
