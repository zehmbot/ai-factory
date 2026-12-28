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
  voxel: word.optional(),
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

const voxelGroup = z.strictObject({
  size: z.number().min(0.005).max(10),
  at: point.optional(),
  rotate: point.optional(),
  rough: share.optional(),
  mirror: z.boolean().optional(),
  piece: word.optional(),
  mirrorPiece: word.optional(),
});

const outline = z.strictObject({ color, width: z.number().positive().max(0.2) });
const stage = z.strictObject({
  toon: z.boolean().optional(),
  pixelate: z.int().min(1).max(6).optional(),
  sky: color.optional(),
  ground: color.optional(),
});

/** What a character script needs besides itself, models/<name>.py. */
const CharacterRecipe = z.strictObject({
  character: z.literal(true),
  description: z.string().min(1).max(200),
  size,
  budget: z.int().min(100).max(MOST_TRIANGLES).optional(),
  /** Pixels of the texture per metre. */
  detail: z.number().min(8).max(600).optional(),
  outline: outline.optional(),
  stage: stage.optional(),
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
        look: z.enum(['pixel', 'painted', 'facets']),
        pixels: z.literal([64, 128, 256, 512, 1024]).optional(),
        shading: share.optional(),
        edges: share.optional(),
        variety: share.optional(),
        seed: z.int().min(0).max(9999).optional(),
      })
      .optional(),
    marks: z.array(mark).max(60).optional(),
    outline: outline.optional(),
    stage: stage.optional(),
    pieces: z.record(word, point).optional(),
    voxels: z.record(word, voxelGroup).optional(),
    /** The artist wrote models/<name>.py for what the parts can't do. */
    script: z.boolean().optional(),
    parts: z.array(part).max(300).default([]),
  })
  .superRefine(({ materials, pieces = {}, parts, texture, marks = [], voxels = {}, script }, context) => {
    if (parts.length === 0 && !script) {
      context.addIssue({ code: 'custom', path: ['parts'], message: 'Add at least one part.' });
    }
    if (Object.keys(voxels).length > 0 && texture?.look !== 'facets') {
      context.addIssue({ code: 'custom', path: ['texture'], message: 'Voxels need a texture with the look "facets".' });
    }
    for (const [name, group] of Object.entries(voxels)) {
      for (const piece of [group.piece, group.mirrorPiece]) {
        if (!piece || piece in pieces) continue;
        context.addIssue({ code: 'custom', path: ['voxels', name], message: `Give "${piece}" a pivot in pieces.` });
      }
    }
    if (!texture && (marks.length > 0 || Object.values(materials).some(({ pattern }) => pattern))) {
      context.addIssue({ code: 'custom', path: ['texture'], message: 'Patterns and marks need a texture.' });
    }
    for (const [i, { material, on }] of marks.entries()) {
      for (const used of [material, on]) {
        if (!used || used in materials) continue;
        context.addIssue({ code: 'custom', path: ['marks', i], message: `"${used}" is not in materials.` });
      }
    }
    for (const [i, { material, piece, voxel }] of parts.entries()) {
      const complain = (field: string, message: string) =>
        context.addIssue({ code: 'custom', path: ['parts', i, field], message });
      if (!(material in materials)) complain('material', `"${material}" is not in materials.`);
      if (piece && !(piece in pieces)) complain('piece', `Give "${piece}" a pivot in pieces.`);
      if (voxel && !(voxel in voxels)) complain('voxel', `"${voxel}" is not in voxels.`);
      if (voxel && piece) complain('piece', `Set the piece on the voxel group "${voxel}" instead.`);
    }
  });

const Report = z.object({
  size: point,
  triangles: z.number(),
  pieces: z.array(z.string()),
  animations: z.array(z.string()).optional(),
  problems: z.array(z.string()),
});

export type Made = {
  text: string;
  sheet: Buffer | null;
  /** Frames of every animation. */
  moves?: Buffer | null;
  model: Model | null;
};
type Run = (script: string) => Promise<{ ok: boolean; output: string }>;

const picture = (ending: string) => (name: string) => join(MODELS, 'pictures', `${name}${ending}.jpg`);
/** Where the pictures of a model are. */
export const PICTURES = {
  corner: picture(''),
  /** From the front, the side and two corners. */
  all: picture('-views'),
  /** Beside the user's own picture. */
  compared: picture('-compared'),
};
export type Side = keyof typeof PICTURES;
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
  const isCharacter = 'character' in recipe;
  if ((isCharacter || recipe.script) && !(await readInside(folder, join(MODELS, `${name}.py`)))) {
    return failed(`Write the script to ${MODELS}/${name}.py first.`);
  }
  const { ok, output } = await run(`make-model ${isCharacter ? 'character ' : ''}${name}`);
  if (!ok) return failed(`Blender couldn’t build it.\n${output}`);
  const { size: [width, height, depth], triangles, pieces, animations, problems } = Report.parse(JSON.parse(output));
  const report = [
    `Built ${modelFile(name)}: ${width} × ${height} × ${depth} m, ${triangles} triangles.`,
    ...(pieces.length > 0 ? [`Moving pieces: ${pieces.join(', ')}.`] : []),
    ...(problems.length > 0 ? ['Fix these problems:', ...problems] : []),
    VIEWS,
    ...(animations?.length ? [`The second picture shows each animation from start to end, one per row: ${animations.join(', ')}.`] : []),
  ];
  const { description, stage: shownIn } = recipe;
  return {
    text: report.join('\n'),
    sheet: await readInside(folder, PICTURES.all(name)),
    moves: animations?.length ? await readInside(folder, join(MODELS, 'pictures', `${name}-moves.jpg`)) : null,
    model: { name, description, pictureAt: Date.now(), ...(animations?.length && { animations }), ...(shownIn && { stage: shownIn }) },
  };
}

const edge = z.number().min(0).max(1);
export const Comparison = z.object({
  name: z.string().describe('The model, such as goblin'),
  picture: z.string().describe('The file name of their picture in given/'),
  left: edge.describe('Where the wanted view starts in their picture, from 0 at the left to 1 at the right'),
  top: edge.describe('From 0 at the top to 1 at the bottom'),
  right: edge,
  bottom: edge,
  turn: z.number().min(-180).max(180).describe('The side it is seen from: 0 the front, 90 its left side (+X), 180 the back'),
  tilt: z.number().min(-10).max(80).describe('How far it is seen from above, in degrees. Often 5 to 25'),
});
export type Comparison = z.infer<typeof Comparison>;

/** Puts a model beside a picture the user gave. Only checked names and numbers reach the command. */
export async function compareModel(folder: string, comparison: Comparison, pictures: string[], run: Run): Promise<Made> {
  const wanted = Comparison.safeParse(comparison);
  if (!wanted.success) return failed(z.prettifyError(wanted.error));
  const { name, picture: given, left, top, right, bottom, turn, tilt } = wanted.data;
  if (!pictures.includes(given)) return failed(`Choose one of: ${pictures.join(', ')}.`);
  if (right - left < 0.02 || bottom - top < 0.02) return failed('That part of the picture is too small.');
  if (!word.safeParse(name).success || !(await readInside(folder, modelFile(name)))) {
    return failed('Build the model with make_model first.');
  }
  const { ok, output } = await run(`make-model compare ${[name, given, left, top, right, bottom, turn, tilt].join(' ')}`);
  if (!ok) return failed(`Blender couldn’t compare them.\n${output}`);
  return {
    text: 'Left: their picture. Right: your model. Compare the outline, proportions, pose, size of the details and colours.',
    sheet: await readInside(folder, PICTURES.compared(name)),
    model: null,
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
  const isCharacter = typeof data === 'object' && data !== null && 'character' in data;
  const recipe = (isCharacter ? CharacterRecipe : Recipe).safeParse(data);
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
  build again until it reads well at the size the game shows it. Two or three tries are normal. Never edit
  a .glb.
- Every project has a style of its own. Choose the way to build from the person's picture of the model, or
  else from the approved look. The ways below are choices, not house style:
  a creature or person that moves, unless it is made of cubes: a character script, explained below. Even
  cubes: "voxels". Flat, clean colours with sharp edges: the texture look "facets". Retro pixels: "pixel".
  Brushwork: "painted". Round and soft: "melt".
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
- look "facets" gives every face one flat shade, for voxel art and clean low-poly. variety (0 to 1, normally
  0.4) is how much neighbouring faces differ. Patterns work too: "patches" with a grain of two to four cubes
  gives the soft blotches of good voxel art.
- "voxels" builds parts from even cubes: { "body": { size }, "arm": { size, at, rotate, mirror, rough,
  piece, mirrorPiece } }. size is one cube. Give a part "voxel": "body", and its shape is filled with cubes. Use
  the same size for the whole model, and count the cubes in the picture to find it: for example, 35 cubes
  tall. Parts in one group share one grid, and later parts paint over earlier ones.
  In voxel pictures tilted arms, legs, ears and jaws have a tilted grid, so give each its own group: write its
  parts as if it stood straight at 0, 0, 0, then place it with "at" and "rotate". mirror: true adds the
  other side, with mirrorPiece as its moving piece. rough (0 to 1) lets cubes stick out, for leaves and fur.
  Build steps and rounded corners from overlapping boxes and eggs, not one big box, and keep shapes a
  whole number of cubes wide. Paint eyes, mouths, belts and glowing cracks with marks. A mark colours whole
  cubes whose middle it covers. Voxel models may use a budget of 6000 to 20000.
- "script": true runs your own Blender Python from ${MODELS}/<name>.py after the parts. Use it only for what
  parts and voxels can't do, such as rows of bent spikes or cloth. It can use bpy, bmesh and math, and hands
  over each shape, which is then painted and checked like a part:
  add(corners, faces, "material", piece="body", smooth=False) takes [[x, y, z], …] and [[0, 1, 2], …] in the
  recipe's directions. add_object(obj, "material", piece="body", smooth=False) takes a mesh object made with
  bpy, in Blender's directions: Z up, front along -Y. Don't save, export or render in it.
- "marks" paint details onto the surface without adding shapes: a pale belly, a mouth, stripes, a scar,
  moss, a badge. A mark is an egg or a "box" in the model's space, and colours every surface inside it, so
  let it reach through the skin: { material, at, size, rotate, shape, mirror: true, ragged (0 to 1, a rough
  edge), on (only this material) }. Later marks cover earlier ones.
- "stage": { toon, pixelate, sky, ground } is how the game shows its models, and how the person sees them in the
  art room: toon true for cartoon light in a few steps, pixelate 1 to 6 for chunky pixels, and two colours.
  Choose it once from the approved style, give every model the same one, and leave it out for soft, normal light.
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

Characters, for heroes, enemies, animals and people:
- They have a body made for them, a drawn texture, a skeleton that bends, and animations. Write
  ${MODELS}/<name>.py, a script for this one character, and ${MODELS}/<name>.json with only
  { "character": true, description, size, budget, detail, outline, stage }. Then call make_model.
- First read the whole example with the run tool: cat /opt/model-maker/example_character.py. It shows every
  function, and how much care a good character needs. Learn how it works, but never copy its design, clothes,
  colours or habits: yours follows the person's picture and this project's style. The functions themselves are
  in /opt/model-maker/character.py.
- Body: rings joined by loft and limb. Few sides (6 to 12) give the low-poly look, and 1000 to 3000 triangles are
  plenty. Put rings where the outline changes: hips, waist, chest, shoulders, jaw, brow.
- Texture: draw it. Every part has a painter, a function (p, n) that gets a spot and its direction, and returns a
  colour. Draw what makes this character special with plain conditions on p: seams, hems, buttons, straps,
  stripes, scars, brows, eyelids, pupils with a highlight. Use shade for calm surfaces, with ramps of five steps.
  "detail" is pixels per metre: 88 for chunky retro pixels, 200 to 300 for a finer painted look. In "rough" and
  noise lies the texture: 0 is clean and flat, 0.9 is rough and retro.
- Painters run after the whole script. Bind loop variables as default arguments, or every copy gets the last one.
- Skeleton: hips, spine, head, arms and legs in two parts, and extra bones for whatever should swing: tails,
  ears, scarves, coats, a weapon. Rings at a joint share both bones, so it bends smoothly.
- Animations: always Idle, then Walk or Run, then what the game needs, such as Jump, Attack, Hurt and Death, with
  exactly the names the task asks for. Loops use waves and end as they began. Actions use poses: a slow wind-up,
  a fast strike, a swing past the goal, a soft return. Spine, head and loose things follow a moment later.
- Study the picture of the moves each time: feet on the ground, elbows and knees bending the right way, nothing
  passing through the body, and every pose clear from its outline alone. Fix them as carefully as the body.

How good models are made:
- Look at every reference picture with Read first. Write down for yourself: how many heads tall it is, the
  widest and thinnest places, the pose, the three main colours, how surfaces are painted, and whether it has
  outlines. Then use compare_model with the view in the picture that shows most, and the same turn and tilt.
  Check exactly those points, and fix the biggest difference first. Check a second view if there is one. Take the style and proportions, but never copy a character from another game.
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
