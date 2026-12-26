import type { RoleId } from '../../../server/crews.ts';
import type { Mood } from '../crew';
import { drawClawd } from './clawd';
import {
  BLUE, CREAM, DARK_WOOD, FADED, FLOOR, FLOOR_LINE, GREEN, GREY, INK, NIGHT, ORANGE, PALE, PURPLE, RED,
  SUN, WALL, WARM_WALL, WHITE, WOOD, type Rect,
} from './pixels';

export const ROOM_HEIGHT = 54;

type Scene = {
  wall: string;
  x: (w: number) => number;
  y?: number;
  look?: number;
  arms: (t: number) => readonly [number, number];
  behind: (r: Rect, w: number, t: number) => void;
  inFront?: (r: Rect, w: number, t: number) => void;
};

const centre = (w: number) => w / 2 - 8;
const typing = (t: number) => (t % 2 ? ([-1, 0] as const) : ([0, -1] as const));

function desk(r: Rect, x: number, w: number) {
  r(x, 42, w, 2, WOOD);
  r(x + 1, 44, w - 2, 7, DARK_WOOD);
  r(x + w / 2 - 5, 46, 10, 1, WOOD);
  r(x + w / 2 - 5, 40, 10, 2, INK);
  r(x + w / 2 - 4, 40, 8, 1, GREY);
}

function screen(r: Rect, x: number, y: number, w: number, h: number, color = NIGHT) {
  r(x - 1, y - 1, w + 2, h + 2, INK);
  r(x, y, w, h, color);
}

function plant(r: Rect, x: number) {
  r(x + 1, 38, 1, 5, GREEN);
  r(x + 3, 36, 1, 7, GREEN);
  r(x + 5, 39, 1, 4, GREEN);
  r(x, 40, 2, 2, GREEN);
  r(x + 4, 37, 2, 2, GREEN);
  r(x, 43, 7, 1, DARK_WOOD);
  r(x + 1, 44, 5, 3, WOOD);
}

function serverRack(r: Rect, x: number, t: number) {
  r(x, 12, 13, 36, INK);
  for (let i = 0; i < 6; i++) {
    const y = 14 + i * 5;
    r(x + 1, y, 11, 3, NIGHT);
    r(x + 2, y + 1, 1, 1, (t + i * 3) % 7 < 4 ? GREEN : NIGHT);
    r(x + 4, y + 1, 1, 1, (t * 2 + i * 5) % 9 < 4 ? SUN : NIGHT);
    r(x + 7, y + 1, 4, 1, GREY);
  }
}

const SELF_PORTRAIT = [
  '.OOOOOOOOOO.',
  '.OOKOOOOKOO.',
  '.OOKOOOOKOO.',
  '.OOOOOOOOOO.',
  'OOOOOOOOOOOO',
  '.OOOOOOOOOO.',
  '..O.O..O.O..',
  'BBBBBBBBBBBB',
];
const PAINT: Record<string, string> = { O: ORANGE, K: INK, B: BLUE };
const PORTRAIT_PIXELS = SELF_PORTRAIT.flatMap((row, y) =>
  [...row].flatMap((c, x) => (PAINT[c] ? [{ x, y, color: PAINT[c] }] : [])),
);

const NOTES = [
  [2, 2, WHITE], [12, 3, SUN], [22, 2, PALE], [4, 13, PALE], [14, 14, WHITE], [23, 13, SUN],
] as const;
const DIAGRAM = [
  [3, 9, 8, 5, BLUE], [11, 11, 3, 1, INK], [14, 9, 8, 5, ORANGE], [22, 11, 3, 1, INK],
  [25, 9, 8, 5, BLUE], [17, 14, 1, 7, INK], [14, 21, 8, 5, INK],
] as const;
const WEB_PAGE = [
  [2, 10, 44, 4, ORANGE], [2, 16, 13, 8, PALE], [17, 16, 13, 8, PALE], [32, 16, 14, 8, PALE],
  [4, 18, 6, 2, BLUE], [19, 18, 6, 2, BLUE], [34, 18, 6, 2, BLUE],
] as const;

const TREASURE_TRAIL = [[4, 13], [10, 10], [17, 14], [24, 11], [31, 15], [38, 11], [43, 15]] as const;
const COINS = [[10, 24], [14, 24], [22, 18], [26, 18], [30, 18]] as const;
const BALL_SIZE = 9;

/** A shaded ball lit by a lamp that circles it. */
function litBall(r: Rect, cx: number, cy: number, t: number) {
  const lamp = Math.cos(t / 8);
  for (let x = -BALL_SIZE; x <= BALL_SIZE; x++) {
    for (let y = -BALL_SIZE; y <= BALL_SIZE; y++) {
      if (x * x + y * y < 82) r(cx + x, cy + y, 1, 1, shade((x * lamp - y * 0.8) / BALL_SIZE));
    }
  }
}

function shade(light: number) {
  if (light > 0.55) return SUN;
  if (light > 0.05) return ORANGE;
  return light > -0.5 ? '#a9523a' : '#5e2e27';
}

const SCENES: Record<RoleId, Scene> = {
  research: {
    wall: WALL,
    x: (w) => w / 2 + 6,
    look: -1,
    arms: (t) => (t % 12 < 4 ? [-3, 0] : [0, 0]),
    behind(r, w, t) {
      const x = w / 2 - 29;
      r(x - 1, 5, 34, 26, DARK_WOOD);
      r(x, 6, 32, 24, '#d8aa7c');
      for (const [a, b, color] of NOTES.slice(0, 2 + (Math.floor(t / 12) % 5))) {
        r(x + a, 6 + b, 7, 7, color);
        r(x + a + 3, 6 + b, 1, 1, RED);
        r(x + a + 1, 9 + b, 5, 1, GREY);
        r(x + a + 1, 11 + b, 3, 1, GREY);
      }
      plant(r, w - 9);
    },
  },
  pm: {
    wall: WARM_WALL,
    x: (w) => w / 2 + 12,
    look: -1,
    arms: (t) => (t % 20 < 6 ? [-3, 0] : [0, 0]),
    behind(r, w, t) {
      const x = w / 2 - 32;
      r(x - 1, 5, 42, 26, GREY);
      r(x, 6, 40, 24, WHITE);
      for (const line of [13, 26]) r(x + line, 7, 1, 22, GREY);
      for (const [a, color] of [[2, SUN], [15, BLUE], [28, GREEN]] as const) r(x + a, 8, 9, 1, color);
      for (const [a, b] of [[2, 11], [2, 17], [15, 11], [28, 11], [28, 17]] as const) r(x + a, b, 9, 4, PALE);
      r(x + 2 + 13 * (Math.floor(t / 20) % 3), 23, 9, 4, SUN);
    },
    inFront(r, w) {
      r(w / 2 + 26, 38, 5, 7, WOOD);
      r(w / 2 + 27, 39, 3, 5, WHITE);
    },
  },
  cto: {
    wall: WALL,
    x: (w) => w / 2 + 9,
    look: -1,
    arms: (t) => (t % 10 < 5 ? [-3, 0] : [-2, 0]),
    behind(r, w, t) {
      const x = w / 2 - 31;
      r(x - 1, 5, 38, 26, GREY);
      r(x, 6, 36, 24, WHITE);
      for (const [a, y, dw, dh, color] of DIAGRAM.slice(0, 1 + (Math.floor(t / 6) % 9))) {
        r(x + a, y, dw, dh, color);
      }
      r(w - 9, 20, 9, 28, DARK_WOOD);
      for (let shelf = 21; shelf < 49; shelf += 7) {
        r(w - 8, shelf, 2, 5, RED);
        r(w - 6, shelf + 1, 2, 4, BLUE);
        r(w - 4, shelf, 2, 5, SUN);
      }
    },
  },
  design: {
    wall: WARM_WALL,
    x: (w) => w / 2 + 5,
    look: -1,
    arms: (t) => [t % 4 < 2 ? -3 : -1, 0],
    behind(r, w, t) {
      const x = w / 2 - 23;
      r(x + 3, 30, 2, 18, DARK_WOOD);
      r(x + 17, 30, 2, 18, DARK_WOOD);
      r(x - 1, 6, 24, 26, WOOD);
      r(x, 7, 22, 24, WHITE);
      for (const p of PORTRAIT_PIXELS.slice(0, 20 + (t % 150))) r(x + 5 + p.x, 15 + p.y, 1, 1, p.color);
      r(w - 13, 42, 11, 6, WOOD);
      [RED, SUN, BLUE].forEach((color, i) => r(w - 12 + i * 3, 39, 2, 3, color));
    },
    inFront(r, w, t) {
      const y = t % 4 < 2 ? 37 : 39;
      r(w / 2 + 1, y, 4, 1, DARK_WOOD);
      r(w / 2 - 1, y, 2, 1, BLUE);
    },
  },
  front: {
    wall: WALL,
    x: centre,
    y: 33,
    arms: typing,
    behind(r, w, t) {
      const x = w / 2 - 24;
      screen(r, x, 5, 48, 21, WHITE);
      r(x, 5, 48, 3, GREY);
      [RED, SUN, GREEN].forEach((color, i) => r(x + 1 + i * 2, 6, 1, 1, color));
      for (const [a, y, dw, dh, color] of WEB_PAGE.slice(0, Math.floor(t / 8) % 8)) r(x + a, y, dw, dh, color);
      plant(r, 1);
    },
    inFront: (r, w) => desk(r, w / 2 - 18, 36),
  },
  back: {
    wall: WARM_WALL,
    x: centre,
    y: 33,
    arms: typing,
    behind(r, w, t) {
      serverRack(r, 2, t);
      serverRack(r, w - 15, t + 4);
      const x = w / 2 - 18;
      screen(r, x, 6, 36, 19);
      for (let i = 0; i < 5; i++) {
        const line = i + Math.floor(t / 5);
        r(x + 2, 8 + i * 3, 2, 1, GREEN);
        r(x + 5, 8 + i * 3, 6 + ((line * 7) % 22), 1, line % 4 ? PALE : SUN);
      }
    },
    inFront: (r, w) => desk(r, w / 2 - 15, 30),
  },
  test: {
    wall: WALL,
    x: centre,
    y: 32,
    arms: (t) => (t % 12 < 3 ? [0, -2] : [0, 0]),
    behind(r, w) {
      const x = w / 2 - 19;
      screen(r, x, 6, 38, 15);
      for (let y = 8; y < 20; y += 3) {
        r(x + 3, y, 18, 1, GREY);
        r(x + 24, y, 2, 1, GREEN);
      }
      r(x + 29, 13, 2, 2, GREEN);
      r(x + 31, 15, 2, 2, GREEN);
      r(x + 33, 11, 2, 4, GREEN);
    },
    inFront(r, w, t) {
      r(0, 42, w, 8, INK);
      r(0, 43, w, 1, GREY);
      for (let i = 0; i < w; i += 6) r((i + t) % w, 46, 2, 2, GREY);
      for (let x = (t % 24) - 24; x < w; x += 24) {
        r(x, 37, 7, 5, WOOD);
        r(x + 3, 37, 1, 5, SUN);
      }
    },
  },
  review: {
    wall: WARM_WALL,
    x: (w) => w / 2 + 4,
    look: -1,
    arms: () => [-2, 0],
    behind(r, w, t) {
      const x = w / 2 - 24;
      r(x, 4, 22, 44, WHITE);
      r(x - 1, 3, 24, 2, GREY);
      for (let i = 0; i < 13; i++) {
        const line = i + Math.floor(t / 6);
        const color = [RED, GREY, GREY, GREY, BLUE, GREY][line % 6]!;
        r(x + 2 + (line % 3) * 2, 7 + i * 3, 5 + ((line * 5) % 10), 1, color);
      }
      r(w - 13, 28, 11, 20, WOOD);
      for (let y = 30; y < 48; y += 6) {
        r(w - 12, y, 9, 4, DARK_WOOD);
        r(w - 9, y + 1, 3, 1, SUN);
      }
    },
    inFront(r, w, t) {
      const x = w / 2 - 8;
      const y = 30 + Math.round(Math.sin(t / 6) * 3);
      r(x + 1, y, 5, 7, INK);
      r(x, y + 1, 7, 5, INK);
      r(x + 1, y + 1, 5, 5, PALE);
      r(x + 2, y + 2, 2, 1, WHITE);
      r(x + 7, y + 6, 2, 2, DARK_WOOD);
      r(x + 9, y + 8, 2, 2, DARK_WOOD);
    },
  },
  gamedesign: {
    wall: WALL,
    x: centre,
    y: 33,
    arms: (t) => (t % 14 < 5 ? [-3, 0] : [0, -2]),
    behind(r, w, t) {
      const x = w / 2 - 24;
      r(x - 1, 5, 50, 18, DARK_WOOD);
      r(x, 6, 48, 16, CREAM);
      TREASURE_TRAIL.slice(0, Math.floor(t / 7) % 9).forEach(([a, y], i) => r(x + a, y, 2, 2, i === 6 ? RED : WOOD));
      r(x + 2, 17, 5, 3, GREEN);
      r(x + 33, 8, 6, 3, BLUE);
    },
    inFront(r, w, t) {
      const x = w / 2 - 20;
      const die = 38 - (t % 14 < 3 ? 3 : 0);
      r(x, 42, 40, 2, WOOD);
      r(x + 1, 44, 38, 7, DARK_WOOD);
      r(x + 6, die, 4, 4, WHITE);
      r(x + 7, die + 1, 1, 1, INK);
      r(x + 29, 39, 2, 3, RED);
      r(x + 33, 39, 2, 3, BLUE);
    },
  },
  level: {
    wall: WARM_WALL,
    x: (w) => w / 2 + 9,
    look: -1,
    arms: (t) => (t % 8 < 4 ? [-4, 0] : [-2, 0]),
    behind(r, w, t) {
      const x = w / 2 - 32;
      const placed = 4 + (Math.floor(t / 5) % 13);
      screen(r, x, 5, 38, 30, '#9fd2df');
      for (let i = 0; i < Math.min(placed, 9); i++) {
        r(x + i * 4, 31, 3, 4, WOOD);
        r(x + i * 4, 31, 3, 1, GREEN);
      }
      for (const [a, y] of COINS.slice(0, Math.max(0, placed - 9))) r(x + a, y, 3, 3, SUN);
      r(x + 3, 28, 3, 3, ORANGE);
      r(w - 10, 42, 8, 6, WOOD);
      r(w - 9, 36, 6, 6, SUN);
    },
  },
  art: {
    wall: WALL,
    x: (w) => w / 2 + 6,
    look: -1,
    arms: (t) => (t % 6 < 3 ? [-2, 0] : [-1, 0]),
    behind(r, w, t) {
      const x = w / 2 - 26;
      screen(r, x, 5, 28, 26);
      litBall(r, x + 14, 18, t);
      r(x + 10, 32, 8, 14, GREY);
      r(x + 4, 46, 20, 2, INK);
      plant(r, w - 9);
    },
  },
  gamedev: {
    wall: WARM_WALL,
    x: (w) => w / 2 + 4,
    look: -1,
    arms: typing,
    behind(r, w, t) {
      const x = w / 2 - 24;
      const beat = t % 16;
      const jump = beat < 8 ? Math.min(beat, 7 - beat, 4) : 0;
      r(x, 4, 24, 44, PURPLE);
      r(x + 2, 6, 20, 4, SUN);
      screen(r, x + 3, 13, 18, 15);
      r(x + 3, 26, 18, 2, GREEN);
      r(x + 6, 23 - jump, 4, 3, ORANGE);
      r(x + 18 - beat, 23, 2, 3, RED);
      r(x + 2, 31, 20, 4, INK);
      r(x + 5, 29, 1, 3, GREY);
      r(x + 4, 28, 3, 2, RED);
      r(x + 13, 32, 2, 1, SUN);
      r(x + 17, 32, 2, 1, BLUE);
      plant(r, w - 9);
    },
  },
};

export function drawRoom(r: Rect, w: number, t: number, who: RoleId, mood: Mood) {
  const scene = SCENES[who];
  const busy = mood === 'working';
  const sceneTime = busy ? t : 42;
  r(0, 0, w, 46, scene.wall);
  r(0, 44, w, 2, WHITE);
  r(0, 46, w, 8, FLOOR);
  for (let x = 4; x < w; x += 14) r(x, 49, 8, 1, FLOOR_LINE);
  scene.behind(r, w, sceneTime);
  if (mood !== 'away') {
    const x = Math.floor(scene.x(w));
    const y = scene.y ?? 38;
    drawClawd(r, who, x, y, {
      t,
      bob: busy ? t % 8 < 4 : t % 24 < 12,
      asleep: mood === 'idle',
      arms: busy ? scene.arms(t) : [0, 0],
      look: busy ? scene.look : 0,
    });
    if (mood === 'stuck') drawAlert(r, x + 16, y - (t % 8 < 4 ? 16 : 17));
  }
  scene.inFront?.(r, w, sceneTime);
  if (mood === 'away' || mood === 'idle') r(0, 0, w, ROOM_HEIGHT, FADED);
  if (mood === 'idle') drawSnore(r, Math.floor(scene.x(w)) + 14, (scene.y ?? 38) - 2, t);
}

function drawAlert(r: Rect, x: number, y: number) {
  r(x, y, 9, 10, INK);
  r(x + 1, y + 1, 7, 8, WHITE);
  r(x + 4, y + 2, 1, 4, RED);
  r(x + 4, y + 7, 1, 1, RED);
  r(x - 1, y + 9, 2, 2, INK);
}

function drawSnore(r: Rect, left: number, top: number, t: number) {
  const rise = Math.floor(t / 6) % 4;
  const x = left + rise;
  const y = top - rise * 2 - 1;
  r(x, y, 4, 1, GREY);
  r(x + 2, y + 1, 1, 1, GREY);
  r(x + 1, y + 2, 1, 1, GREY);
  r(x, y + 3, 4, 1, GREY);
}
