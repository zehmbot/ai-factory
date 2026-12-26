/**
 * Draws blocks seen from above at an angle, pixel by pixel, the way classic tycoon games look.
 * x runs down to the right, z runs down to the left, and y goes up. One unit is one art pixel.
 * Each pixel remembers how near it is, so blocks can be drawn in any order.
 */

type Shades = { top: number; left: number; right: number };

const PAGE = [250, 248, 244] as const;
const DARK_PAGE = [24, 22, 28] as const;
/** How much of its red, green and blue a thing keeps at night, unless it glows. */
const MOONLIGHT = [0.84, 0.8, 0.88] as const;
const NEAR_EDGE = 7;

const pack = ([r, g, b]: readonly number[]) => (255 << 24) | (b! << 16) | (g! << 8) | r!;
const parse = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const mix = (color: readonly number[], other: readonly number[], amount: number) =>
  color.map((c, i) => Math.round(c + (other[i]! - c) * amount));

const inMoonlight = (color: readonly number[]) => color.map((c, i) => Math.round(c * MOONLIGHT[i]!));

const WHITE = [255, 255, 255];
const SHADOW = [58, 38, 44];

const shadesOf = new Map<string, Shades>();
function shade(color: string, faded: boolean, glowing: boolean, night: boolean) {
  const key = `${color}${faded}${glowing}${night}`;
  let shades = shadesOf.get(key);
  if (!shades) {
    const lit = night && !glowing ? inMoonlight(parse(color)) : parse(color);
    const base = faded ? mix(lit, night ? DARK_PAGE : PAGE, 0.5) : lit;
    const [light, dark] = glowing ? [0, 0] : [0.16, 0.2];
    shades = { top: pack(mix(base, WHITE, light)), left: pack(base), right: pack(mix(base, SHADOW, dark)) };
    shadesOf.set(key, shades);
  }
  return shades;
}

type Origin = { left: number; top: number };

/** Where a point lands in a picture whose origin is at `origin`. */
export const projectFrom = (origin: Origin, x: number, y: number, z: number) => ({
  left: origin.left + x - z,
  top: origin.top + (x + z) / 2 - y,
});

export class Iso {
  readonly image: ImageData;
  /** Set while drawing things that are not in use right now. */
  faded = false;
  #night = false;
  readonly #pixels: Uint32Array;
  readonly #depth: Float32Array;
  readonly #width: number;
  readonly #height: number;
  readonly #origin: Origin;

  constructor(width: number, height: number, origin: Origin) {
    this.image = new ImageData(width, height);
    this.#pixels = new Uint32Array(this.image.data.buffer);
    this.#depth = new Float32Array(width * height);
    this.#width = width;
    this.#height = height;
    this.#origin = origin;
  }

  get night() {
    return this.#night;
  }

  /** Starts a new picture, by day or by night. */
  clear(night: boolean) {
    this.#night = night;
    this.#pixels.fill(0);
    this.#depth.fill(-Infinity);
  }

  /** A block standing at height y, with its far corner at x, z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, glowing = false) {
    const [x0, y0, z0] = [Math.round(x), Math.round(y), Math.round(z)];
    const [x1, y1, z1] = [x0 + w, y0 + h, z0 + d];
    const shades = shade(color, this.faded, glowing, this.#night);
    for (let i = x0; i < x1; i++) this.#column(i - z1, (i + z1) >> 1, y0, y1, i + z1, shades.left);
    for (let k = z0; k < z1; k++) this.#column(x1 - k - 1, (x1 + k) >> 1, y0, y1, x1 + k, shades.right);
    for (let sx = x0 - z1; sx < x1 - z0; sx++) {
      const from = Math.floor(Math.max(x0, sx + z0) - sx / 2) - y1;
      const to = Math.floor(Math.min(x1, sx + z1) - sx / 2) - y1;
      for (let sy = from; sy < to; sy++) this.#put(sx, sy, 2 * (sy + y1) + 1 + y1, shades.top);
    }
  }

  /** Flat pixels in front of everything, such as the z of a sleeping worker. */
  mark(at: { left: number; top: number }, rows: string[], color: string) {
    const packed = pack(parse(color));
    rows.forEach((row, y) =>
      [...row].forEach((dot, x) => {
        if (dot !== '.') this.#set(Math.round(at.left) + x, Math.round(at.top) + y, Infinity, packed);
      }),
    );
  }

  /** Darkens the rim behind near things, which separates them like a drawn outline. */
  outline() {
    const { length } = this.#pixels;
    const width = this.#width;
    for (let i = width; i < length - width; i++) {
      const limit = this.#depth[i]! + NEAR_EDGE;
      if (limit === -Infinity) continue;
      const covered = [i - 1, i + 1, i + width].some((n) => this.#depth[n]! > limit);
      if (covered) this.#pixels[i] = darker(this.#pixels[i]!);
    }
  }

  #column(sx: number, floor: number, y0: number, y1: number, near: number, color: number) {
    for (let y = y0; y < y1; y++) this.#put(sx, floor - y - 1, near + y, color);
  }

  #put(sx: number, sy: number, near: number, color: number) {
    this.#set(this.#origin.left + sx, this.#origin.top + sy, near, color);
  }

  #set(left: number, top: number, near: number, color: number) {
    if (left < 0 || top < 0 || left >= this.#width || top >= this.#height) return;
    const i = top * this.#width + left;
    if (near < this.#depth[i]!) return;
    this.#depth[i] = near;
    this.#pixels[i] = color;
  }
}

const darker = (packed: number) => (255 << 24) | (((packed & 0xfefefe) >> 1) + ((packed & 0xfcfcfc) >> 2));
