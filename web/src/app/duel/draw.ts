/**
 * Draws the duel on a canvas: the arena, and each fighter as a stick figure posed by what it's
 * doing. Kings are a little bigger, with a crown and a cape. Plain functions, no Angular.
 * Fight units: the arena is ARENA_WIDTH across, y up from the ground; `view` maps them to pixels.
 */
import { ARENA_WIDTH, Fighter } from '../../fight/fight';

export interface View {
  /** Pixels per fight unit. */
  scale: number;
  /** The ground line, in pixels from the top. */
  ground: number;
  width: number;
  height: number;
  /** Draws the player on the left: a mirrored view when they play the right-hand side. */
  mirror: boolean;
  /** The camera: the fight x (after mirroring) at the canvas's left edge. */
  left: number;
}

/**
 * Where the camera looks: close in on the two fighters, wider as they move apart, never
 * past the arena's walls. Returns the visible width and its left edge, in fight units.
 */
export function camera(a: number, b: number, mirror: boolean): { span: number; left: number } {
  const [x1, x2] = mirror ? [ARENA_WIDTH - a, ARENA_WIDTH - b] : [a, b];
  const span = Math.min(ARENA_WIDTH, Math.max(440, Math.abs(x2 - x1) + 280));
  const middle = (x1 + x2) / 2;
  const left = Math.min(ARENA_WIDTH - span, Math.max(0, middle - span / 2));
  return { span, left };
}

export interface Palette {
  ink: string;
  outline: string;
}

export const LIGHT_PALETTE: Palette = { ink: '#f4ecdc', outline: '#2a1d12' };
export const DARK_PALETTE: Palette = { ink: '#1e1a17', outline: '#cdbb9a' };

const toScreenX = (view: View, x: number) => ((view.mirror ? ARENA_WIDTH - x : x) - view.left) * view.scale;

export function drawArena(ctx: CanvasRenderingContext2D, view: View): void {
  const { width, height, ground } = view;
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, '#0b1612');
  sky.addColorStop(1, '#1d3a2e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, ground);
  // Hanging lanterns, for the café.
  const u = Math.min(width, height * 1.6) / 100; // lantern size, by the arena's width
  for (const fx of [0.18, 0.5, 0.82]) {
    const x = fx * width;
    const y = 12 * u;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 22 * u);
    glow.addColorStop(0, 'rgba(240, 200, 120, 0.35)');
    glow.addColorStop(1, 'rgba(240, 200, 120, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 22 * u, y - 22 * u, 44 * u, 44 * u);
    ctx.strokeStyle = 'rgba(240, 200, 120, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, y - 2.5 * u);
    ctx.stroke();
    ctx.fillStyle = '#d9a648';
    ctx.beginPath();
    ctx.ellipse(x, y, 1.6 * u, 2.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // A checkered dama board as the floor, seen from the side.
  const floor = ctx.createLinearGradient(0, ground, 0, height);
  floor.addColorStop(0, '#8a5a36');
  floor.addColorStop(1, '#4e301b');
  ctx.fillStyle = floor;
  ctx.fillRect(0, ground, width, height - ground);
  // The floor's squares move with the camera, so you feel it follow the fight.
  const tile = (ARENA_WIDTH / 16) * view.scale;
  const centre = width / 2;
  for (let i = 0; i < 16; i += 2) {
    ctx.fillStyle = 'rgba(236, 211, 165, 0.22)';
    const x0 = (i * ARENA_WIDTH) / 16 * view.scale - view.left * view.scale;
    const spread = (x: number) => centre + (x - centre) * 1.3;
    ctx.beginPath();
    ctx.moveTo(x0, ground);
    ctx.lineTo(x0 + tile, ground);
    ctx.lineTo(spread(x0 + tile), height);
    ctx.lineTo(spread(x0), height);
    ctx.fill();
  }
  ctx.fillStyle = '#f0c878';
  ctx.fillRect(0, ground - 1, width, 2);
}

interface Point {
  x: number;
  y: number;
}

/** A pose: joints relative to the hip, x forward (the way the fighter faces), y up. */
interface Pose {
  lean: number;
  neck: Point;
  head: Point;
  frontElbow: Point;
  frontHand: Point;
  backElbow: Point;
  backHand: Point;
  frontKnee: Point;
  frontFoot: Point;
  backKnee: Point;
  backFoot: Point;
}

const HIP = 78;

function pose(f: Fighter, tick: number): Pose {
  const t = f.actionTick;
  const bob = Math.sin(tick / 5) * 1.5;
  const guard: Pose = {
    lean: 0,
    neck: { x: 2, y: 56 + bob },
    head: { x: 4, y: 74 + bob },
    frontElbow: { x: 16, y: 38 + bob },
    frontHand: { x: 26, y: 54 + bob },
    backElbow: { x: -4, y: 36 + bob },
    backHand: { x: 12, y: 50 + bob },
    frontKnee: { x: 12, y: -40 },
    frontFoot: { x: 18, y: -HIP },
    backKnee: { x: -10, y: -40 },
    backFoot: { x: -18, y: -HIP },
  };
  switch (f.action) {
    case 'walk': {
      const s = Math.sin(f.x * 0.09);
      return {
        ...guard,
        frontKnee: { x: 10 + 10 * s, y: -38 },
        frontFoot: { x: 4 + 20 * s, y: -HIP + Math.max(0, s) * 8 },
        backKnee: { x: -6 - 10 * s, y: -38 },
        backFoot: { x: -4 - 20 * s, y: -HIP + Math.max(0, -s) * 8 },
      };
    }
    case 'punch': {
      // Wind up, strike, pull back.
      const out = t < 3 ? 0.2 : t < 6 ? 1 : Math.max(0, 1 - (t - 6) / 6);
      return {
        ...guard,
        lean: 4 * out,
        frontElbow: { x: 16 + 22 * out, y: 44 },
        frontHand: { x: 26 + 40 * out, y: 54 - 4 * out },
        backHand: { x: 8, y: 48 },
      };
    }
    case 'kick': {
      const out = t < 6 ? t / 6 * 0.4 : t < 9 ? 1 : Math.max(0, 1 - (t - 9) / 9);
      return {
        ...guard,
        lean: -10 * out,
        frontElbow: { x: 8, y: 40 },
        frontHand: { x: 18 - 8 * out, y: 52 },
        backElbow: { x: -16 * out - 4, y: 38 },
        backHand: { x: -24 * out, y: 30 },
        frontKnee: { x: 14 + 30 * out, y: -40 + 34 * out },
        frontFoot: { x: 18 + 70 * out, y: -HIP + 70 * out },
      };
    }
    case 'block':
      return {
        ...guard,
        lean: -3,
        frontElbow: { x: 18, y: 50 },
        frontHand: { x: 20, y: 74 },
        backElbow: { x: 12, y: 46 },
        backHand: { x: 16, y: 68 },
        frontKnee: { x: 14, y: -36 },
        backKnee: { x: -14, y: -36 },
        backFoot: { x: -24, y: -HIP },
      };
    case 'jump':
      return {
        ...guard,
        frontKnee: { x: 20, y: -22 },
        frontFoot: { x: 6, y: -50 },
        backKnee: { x: 0, y: -26 },
        backFoot: { x: -16, y: -52 },
        frontHand: { x: 24, y: 70 },
      };
    case 'hurt':
      return {
        ...guard,
        lean: -16,
        head: { x: -6, y: 72 },
        frontElbow: { x: 14, y: 50 },
        frontHand: { x: 26, y: 70 },
        backElbow: { x: -16, y: 48 },
        backHand: { x: -28, y: 62 },
      };
    default:
      return guard;
  }
}

/** One fighter. `flash`: hit this moment, drawn lit up. */
export function drawFighter(ctx: CanvasRenderingContext2D, view: View, f: Fighter, palette: Palette, tick: number, flash: boolean): void {
  if (f.action === 'waiting') return;
  const size = f.kind === 'king' ? 1.12 : 1;
  const k = view.scale * size;
  const facing = (view.mirror ? -f.facing : f.facing) as 1 | -1;
  const hipX = toScreenX(view, f.x);
  const hipY = view.ground - (f.y + HIP) * k;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (f.action === 'down') {
    // Lying on the floor, head away from where the hit came from.
    ctx.translate(hipX, view.ground - 6 * k);
    ctx.rotate((facing === 1 ? -1 : 1) * (Math.PI / 2) * Math.min(1, f.actionTick / 6));
    ctx.translate(-hipX, -(view.ground - 6 * k));
  }

  const p = pose(f, tick);
  const leanRad = (p.lean * Math.PI) / 180;
  const at = (q: Point, upper: boolean): [number, number] => {
    // Upper body leans around the hip; legs don't.
    let x = q.x;
    let y = q.y;
    if (upper) {
      const rx = x * Math.cos(leanRad) - y * Math.sin(leanRad);
      const ry = x * Math.sin(leanRad) + y * Math.cos(leanRad);
      x = rx;
      y = ry;
    }
    return [hipX + x * facing * k, hipY - y * k];
  };

  // Shadow on the floor, smaller as the fighter jumps.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(hipX, view.ground + 3, Math.max(8, 30 - f.y * 0.15) * k, 5 * k, 0, 0, Math.PI * 2);
  ctx.fill();

  if (f.kind === 'king') {
    // The cape, behind the body.
    const [nx, ny] = at(p.neck, true);
    ctx.fillStyle = '#9b2c2c';
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.quadraticCurveTo(nx - 26 * facing * k, ny + 40 * k, nx - 34 * facing * k, ny + 66 * k);
    ctx.lineTo(nx - 6 * facing * k, ny + 58 * k);
    ctx.closePath();
    ctx.fill();
  }

  const limbs: Array<[Point, Point, Point, boolean]> = [
    [{ x: 0, y: 0 }, p.backKnee, p.backFoot, false],
    [p.neck, p.backElbow, p.backHand, true],
    [{ x: 0, y: 0 }, p.frontKnee, p.frontFoot, false],
    [p.neck, p.frontElbow, p.frontHand, true],
  ];
  const stroke = (colour: string, width: number) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width * k;
    ctx.beginPath();
    const [hx, hy] = at({ x: 0, y: 0 }, true);
    const [nx, ny] = at(p.neck, true);
    ctx.moveTo(hx, hy);
    ctx.lineTo(nx, ny);
    for (const [from, mid, end, upper] of limbs) {
      const a = at(from, upper);
      const b = at(mid, upper);
      const c = at(end, upper);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
    }
    ctx.stroke();
    const [cx, cy] = at(p.head, true);
    ctx.beginPath();
    ctx.arc(cx, cy, 12 * k + (width - 7) * k * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  const ink = flash ? '#ffffff' : palette.ink;
  stroke(palette.outline, 11);
  stroke(ink, 7);

  const [cx, cy] = at(p.head, true);
  if (f.kind === 'king') {
    // A gold crown on the head.
    const w = 13 * k;
    const top = cy - 12 * k;
    ctx.fillStyle = '#f0c878';
    ctx.strokeStyle = '#8a5a1c';
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.moveTo(cx - w, top);
    ctx.lineTo(cx - w, top - 10 * k);
    ctx.lineTo(cx - w / 2, top - 4 * k);
    ctx.lineTo(cx, top - 14 * k);
    ctx.lineTo(cx + w / 2, top - 4 * k);
    ctx.lineTo(cx + w, top - 10 * k);
    ctx.lineTo(cx + w, top);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // An eye, so you can see which way it faces.
  ctx.fillStyle = palette.outline;
  ctx.beginPath();
  ctx.arc(cx + 5 * facing * k, cy - 2 * k, 2 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A burst where a hit landed: bigger for a kick, small and grey when blocked. */
export function drawSpark(ctx: CanvasRenderingContext2D, view: View, x: number, y: number, age: number, big: boolean, blocked: boolean): void {
  const sx = toScreenX(view, x);
  const sy = view.ground - y * view.scale;
  const r = (big ? 26 : 18) * view.scale * (0.6 + age * 0.25);
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - age / 6);
  ctx.strokeStyle = blocked ? '#b4c0b5' : '#f0c878';
  ctx.lineWidth = 3 * view.scale;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    ctx.moveTo(sx + Math.cos(a) * r * 0.35, sy + Math.sin(a) * r * 0.35);
    ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.restore();
}
