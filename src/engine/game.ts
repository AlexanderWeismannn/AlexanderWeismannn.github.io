/**
 * Falling-block intro: pure game state, no rendering.
 * The board starts almost full; the first two pieces in the queue clear it.
 */
export const W = 8;
export const H = 14;
export const GOAL = 4;

/** Board column / row to local board-space position (board centred on the origin). */
export const X = (c: number) => c - (W - 1) / 2;
export const Y = (r: number) => r - (H - 1) / 2;

export type ShapeKey = 'I' | 'O' | 'T' | 'L' | 'J' | 'S' | 'Z';
type Cell = [number, number];

export const SHAPES: Record<ShapeKey, Cell[]> = {
  I: [[-1, 0], [0, 0], [1, 0], [2, 0]],
  O: [[0, 0], [1, 0], [0, 1], [1, 1]],
  T: [[-1, 0], [0, 0], [1, 0], [0, 1]],
  L: [[-1, 0], [0, 0], [1, 0], [1, 1]],
  J: [[-1, 0], [0, 0], [1, 0], [-1, 1]],
  S: [[-1, 0], [0, 0], [0, 1], [1, 1]],
  Z: [[-1, 1], [0, 1], [0, 0], [1, 0]],
};

/** Index into the palette for each shape. */
export const SHAPE_COLOR: Record<ShapeKey, number> = { I: 4, O: 2, T: 5, L: 1, J: 0, S: 3, Z: 0 };

export interface Piece {
  type: ShapeKey;
  cells: Cell[];
  x: number;
  y: number;
  /** Eased display position. */
  vx: number;
  vy: number;
}

export interface Clearing {
  rows: number[];
  t: number;
  final: boolean;
}

export interface BoardHooks {
  onLines(n: number): void;
  onToast(msg: string): void;
  onWin(): void;
}

const FIRST_PIECES: ShapeKey[] = ['O', 'I'];
const GRAVITY = 0.7;
const SOFT_GRAVITY = 0.04;
const LOCK_DELAY = 0.45;
const TOP_OUT_MSG = 'The board filled up. It starts again with the same two pieces.';

export class Board {
  grid: number[][] = [];
  piece: Piece | null = null;
  clearing: Clearing | null = null;
  lines = 0;
  softDrop = false;
  private queue: ShapeKey[] = [];
  private dropTimer = 0;
  private lockTimer = 0;

  constructor(private hooks: BoardHooks) {}

  reset() {
    this.prefill();
    this.queue = [...FIRST_PIECES];
    this.lines = 0;
    this.clearing = null;
    this.hooks.onLines(0);
    this.spawn();
  }

  /** Rows 0–1 miss column 7. Rows 2–3 also miss columns 3–4: an O fills those, then an I clears all four. */
  private prefill() {
    this.grid = Array.from({ length: H }, () => Array(W).fill(-1));
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < W; c++) {
        if (c === 7) continue;
        if (r >= 2 && (c === 3 || c === 4)) continue;
        this.grid[r][c] = (c * 2 + r * 3 + (c > 4 ? 1 : 0)) % 6;
      }
    }
  }

  private refill() {
    const bag = Object.keys(SHAPES) as ShapeKey[];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    this.queue.push(...bag);
  }

  collide(cells: Cell[], x: number, y: number): boolean {
    for (const [cx, cy] of cells) {
      const gx = x + cx;
      const gy = y + cy;
      if (gx < 0 || gx >= W || gy < 0) return true;
      if (gy < H && this.grid[gy][gx] >= 0) return true;
    }
    return false;
  }

  private spawn() {
    if (this.queue.length < 3) this.refill();
    const type = this.queue.shift()!;
    const cells = SHAPES[type].map((c) => [c[0], c[1]] as Cell);
    this.piece = { type, cells, x: 3, y: H - 2, vx: 3, vy: H - 2 };
    this.dropTimer = 0;
    this.lockTimer = 0;
    if (this.collide(cells, 3, H - 2)) this.topOut();
  }

  private topOut() {
    this.hooks.onToast(TOP_OUT_MSG);
    this.reset();
  }

  move(dx: number) {
    const p = this.piece;
    if (!p || this.clearing) return;
    if (!this.collide(p.cells, p.x + dx, p.y)) {
      p.x += dx;
      this.lockTimer = 0;
    }
  }

  rotate() {
    const p = this.piece;
    if (!p || this.clearing || p.type === 'O') return;
    const next = p.cells.map(([x, y]) => [y, -x] as Cell);
    const kicks: Cell[] = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, 1]];
    for (const [kx, ky] of kicks) {
      if (!this.collide(next, p.x + kx, p.y + ky)) {
        p.cells = next;
        p.x += kx;
        p.y += ky;
        this.lockTimer = 0;
        return;
      }
    }
  }

  stepDown() {
    const p = this.piece;
    if (p && !this.clearing && !this.collide(p.cells, p.x, p.y - 1)) p.y -= 1;
  }

  dropY(): number {
    const p = this.piece!;
    let y = p.y;
    while (!this.collide(p.cells, p.x, y - 1)) y--;
    return y;
  }

  hardDrop() {
    if (!this.piece || this.clearing) return;
    this.piece.y = this.dropY();
    this.lock();
  }

  private lock() {
    const p = this.piece!;
    for (const [cx, cy] of p.cells) {
      const gy = p.y + cy;
      if (gy >= H) {
        this.topOut();
        return;
      }
      this.grid[gy][p.x + cx] = SHAPE_COLOR[p.type];
    }
    this.piece = null;
    const full: number[] = [];
    for (let r = 0; r < H; r++) if (this.grid[r].every((v) => v >= 0)) full.push(r);
    if (full.length) {
      this.lines += full.length;
      this.hooks.onLines(Math.min(this.lines, GOAL));
      this.clearing = { rows: full, t: 0, final: this.lines >= GOAL };
    } else {
      this.spawn();
    }
  }

  clearDuration() {
    return this.clearing?.final ? 0.26 : 0.32;
  }

  private finishClear() {
    const c = this.clearing!;
    if (c.final) {
      this.hooks.onWin();
      return;
    }
    const keep = this.grid.filter((_, r) => !c.rows.includes(r));
    while (keep.length < H) keep.push(Array(W).fill(-1));
    this.grid = keep;
    this.clearing = null;
    this.spawn();
  }

  step(dt: number) {
    if (this.clearing) {
      this.clearing.t += dt;
      if (this.clearing.t >= this.clearDuration()) this.finishClear();
      return;
    }
    const p = this.piece;
    if (!p) return;
    if (this.collide(p.cells, p.x, p.y - 1)) {
      this.lockTimer += dt;
      if (this.lockTimer > LOCK_DELAY) this.lock();
    } else {
      this.lockTimer = 0;
      this.dropTimer += dt;
      if (this.dropTimer >= (this.softDrop ? SOFT_GRAVITY : GRAVITY)) {
        this.dropTimer = 0;
        p.y -= 1;
      }
    }
  }
}
