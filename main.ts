// A two-phase (Kociemba) Rubik's cube solver for make.fun's "Build the best Rubik's Cube solver" bounty.
// It reads /input/<id>/cube.txt (Kociemba facelets, U R F D L B) and writes /output/<id>/solution.txt,
// a half-turn-metric move string. Everything it needs is built here at run time: no table is shipped, so the
// repository stays far under the 1 MiB cap. The search is bounded by node counts, never by a clock, so two
// executions on the same set produce the same answers.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- cubie model
// Corner order URF UFL ULB UBR DFR DLF DBL DRB; edge order UR UF UL UB DR DF DL DB FR FL BL BR.
const CP_M: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO_M: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP_M: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO_M: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

interface Cubie {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

function solvedCube(): Cubie {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

const FACES = 'URFDLB';

// For each move (face * 3 + power) the permutation of the 18 moves, expanded once.
const MOVE_FACE: number[] = [];
const MOVE_POWER: number[] = [];
for (let f = 0; f < 6; f++) {
  for (let p = 0; p < 3; p++) {
    MOVE_FACE.push(f);
    MOVE_POWER.push(p);
  }
}

function turn(c: Cubie, m: number): void {
  const f = MOVE_FACE[m];
  const times = MOVE_POWER[m] + 1;
  const cpm = CP_M[f], com = CO_M[f], epm = EP_M[f], eom = EO_M[f];
  for (let k = 0; k < times; k++) {
    const cp: number[] = new Array(8), co: number[] = new Array(8);
    for (let to = 0; to < 8; to++) {
      cp[to] = c.cp[cpm[to]];
      co[to] = (c.co[cpm[to]] + com[to]) % 3;
    }
    const ep: number[] = new Array(12), eo: number[] = new Array(12);
    for (let to = 0; to < 12; to++) {
      ep[to] = c.ep[epm[to]];
      eo[to] = (c.eo[epm[to]] + eom[to]) % 2;
    }
    c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  }
}

function applyMoves(c: Cubie, moves: number[] | Int8Array, n: number): void {
  for (let i = 0; i < n; i++) turn(c, moves[i]);
}

// ---------------------------------------------------------------- facelets -> cubie
const CORNER_FACELET: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function fromFacelets(s: string): Cubie | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLOR[k];
      if (cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === c1 && cc[2] === c2) { j = k; break; }
    }
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = -1;
    let o = 0;
    for (let k = 0; k < 12; k++) {
      const ec = EDGE_COLOR[k];
      if (ec[0] === a && ec[1] === b) { j = k; o = 0; break; }
      if (ec[0] === b && ec[1] === a) { j = k; o = 1; break; }
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

function toFacelets(c: Cubie): string {
  const out: string[] = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

// ---------------------------------------------------------------- coordinates
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];

function permIndex(p: number[], n: number): number {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}

function permDecode(idx: number, n: number): number[] {
  const out: number[] = new Array(n);
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = Math.floor(idx / f);
    idx -= d * f;
    out[i] = avail[d];
    avail.splice(d, 1);
  }
  return out;
}

function coIndex(co: number[]): number {
  let idx = 0;
  for (let i = 6; i >= 0; i--) idx = idx * 3 + co[i];
  return idx;
}
function coDecode(idx: number): number[] {
  const co: number[] = new Array(8);
  let s = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = idx % 3;
    s += co[i];
    idx = Math.floor(idx / 3);
  }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}

function eoIndex(eo: number[]): number {
  let idx = 0;
  for (let i = 10; i >= 0; i--) idx = idx * 2 + eo[i];
  return idx;
}
function eoDecode(idx: number): number[] {
  const eo: number[] = new Array(12);
  let s = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = idx & 1;
    s += eo[i];
    idx >>= 1;
  }
  eo[11] = s & 1;
  return eo;
}

// The 4 slice edges (FR FL BL BR, ids 8..11) among the 12 positions, as a combination index 0..494.
// The order is reversed so that index 0 is the G1 arrangement (slice edges on positions 8..11) and the
// pruning tables, whose zero state is the solved one, line up with the subgroup phase 1 aims at.
const SLICE_MASKS: number[] = [];
for (let a = 0; a < 12; a++) {
  for (let b = a + 1; b < 12; b++) {
    for (let c = b + 1; c < 12; c++) {
      for (let d = c + 1; d < 12; d++) SLICE_MASKS.push((1 << a) | (1 << b) | (1 << c) | (1 << d));
    }
  }
}
SLICE_MASKS.reverse();
const SLICE_INDEX = new Map<number, number>();
for (let i = 0; i < SLICE_MASKS.length; i++) SLICE_INDEX.set(SLICE_MASKS[i], i);

function sliceIndex(ep: number[]): number {
  let mask = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) mask |= 1 << i;
  return SLICE_INDEX.get(mask) as number;
}

// For phase 2 the 8 U/D edges must sit in positions 0..7 and the 4 slice edges in 8..11.
function ep8Index(ep: number[]): number {
  return permIndex([ep[0], ep[1], ep[2], ep[3], ep[4], ep[5], ep[6], ep[7]], 8);
}
function spIndex(ep: number[]): number {
  return permIndex([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);
}

// ---------------------------------------------------------------- move tables
const N_CO = 2187, N_EO = 2048, N_SL = 495, N_CP = 40320, N_EP8 = 40320, N_SP = 24;
const N_MOVE = 18;
// The 10 phase-2 moves in the 18-move numbering: U U2 U' R2 F2 D D2 D' L2 B2
const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const N_P2 = P2_MOVES.length;

const coMove = new Uint16Array(N_CO * N_MOVE);
const eoMove = new Uint16Array(N_EO * N_MOVE);
const slMove = new Uint16Array(N_SL * N_MOVE);
const cpMove = new Uint16Array(N_CP * N_P2);
const epMove = new Uint16Array(N_EP8 * N_P2);
const spMove = new Uint16Array(N_SP * N_P2);

function buildMoveTables(): void {
  // Corner orientation.
  for (let i = 0; i < N_CO; i++) {
    const co = coDecode(i);
    for (let m = 0; m < N_MOVE; m++) {
      const f = MOVE_FACE[m], times = MOVE_POWER[m] + 1;
      let cur = co;
      for (let k = 0; k < times; k++) {
        const nxt: number[] = new Array(8);
        for (let to = 0; to < 8; to++) nxt[to] = (cur[CP_M[f][to]] + CO_M[f][to]) % 3;
        cur = nxt;
      }
      coMove[i * N_MOVE + m] = coIndex(cur);
    }
  }
  // Edge orientation.
  for (let i = 0; i < N_EO; i++) {
    const eo = eoDecode(i);
    for (let m = 0; m < N_MOVE; m++) {
      const f = MOVE_FACE[m], times = MOVE_POWER[m] + 1;
      let cur = eo;
      for (let k = 0; k < times; k++) {
        const nxt: number[] = new Array(12);
        for (let to = 0; to < 12; to++) nxt[to] = (cur[EP_M[f][to]] + EO_M[f][to]) % 2;
        cur = nxt;
      }
      eoMove[i * N_MOVE + m] = eoIndex(cur);
    }
  }
  // Slice combination.
  for (let i = 0; i < N_SL; i++) {
    const mask = SLICE_MASKS[i];
    for (let m = 0; m < N_MOVE; m++) {
      const f = MOVE_FACE[m], times = MOVE_POWER[m] + 1;
      let cur = mask;
      for (let k = 0; k < times; k++) {
        let nxt = 0;
        for (let to = 0; to < 12; to++) if (cur & (1 << EP_M[f][to])) nxt |= 1 << to;
        cur = nxt;
      }
      slMove[i * N_MOVE + m] = SLICE_INDEX.get(cur) as number;
    }
  }
  // Corner permutation, phase-2 moves only.
  for (let i = 0; i < N_CP; i++) {
    const p = permDecode(i, 8);
    for (let j = 0; j < N_P2; j++) {
      const f = MOVE_FACE[P2_MOVES[j]], times = MOVE_POWER[P2_MOVES[j]] + 1;
      let cur = p;
      for (let k = 0; k < times; k++) {
        const nxt: number[] = new Array(8);
        for (let to = 0; to < 8; to++) nxt[to] = cur[CP_M[f][to]];
        cur = nxt;
      }
      cpMove[i * N_P2 + j] = permIndex(cur, 8);
    }
  }
  // U/D edge permutation, phase-2 moves only. A half turn is the face twice, so expand the full 12-position
  // permutation of each move first; only then is the move known to keep positions 0..7 (and 8..11) to themselves.
  const fullP2: number[][] = [];
  for (let j = 0; j < N_P2; j++) {
    const f = MOVE_FACE[P2_MOVES[j]], times = MOVE_POWER[P2_MOVES[j]] + 1;
    let cur: number[] = [];
    for (let i = 0; i < 12; i++) cur.push(i);
    for (let k = 0; k < times; k++) {
      const nxt: number[] = new Array(12);
      for (let to = 0; to < 12; to++) nxt[to] = cur[EP_M[f][to]];
      cur = nxt;
    }
    fullP2.push(cur);
  }
  for (let i = 0; i < N_EP8; i++) {
    const p = permDecode(i, 8);
    for (let j = 0; j < N_P2; j++) {
      const map = fullP2[j];
      const nxt: number[] = new Array(8);
      for (let to = 0; to < 8; to++) nxt[to] = p[map[to]];
      epMove[i * N_P2 + j] = permIndex(nxt, 8);
    }
  }
  // Slice edge permutation, phase-2 moves only.
  for (let i = 0; i < N_SP; i++) {
    const p = permDecode(i, 4);
    for (let j = 0; j < N_P2; j++) {
      const map = fullP2[j];
      const nxt: number[] = new Array(4);
      for (let to = 0; to < 4; to++) nxt[to] = p[map[8 + to] - 8];
      spMove[i * N_P2 + j] = permIndex(nxt, 4);
    }
  }
}

// ---------------------------------------------------------------- pruning tables
const prCoSl = new Uint8Array(N_CO * N_SL);
const prEoSl = new Uint8Array(N_EO * N_SL);
const prCpSp = new Uint8Array(N_CP * N_SP);
const prEpSp = new Uint8Array(N_EP8 * N_SP);

function buildPrune(
  sizeA: number, sizeB: number, moveA: Uint16Array, moveB: Uint16Array,
  nMoves: number, out: Uint8Array,
): void {
  out.fill(255);
  const total = sizeA * sizeB;
  const queue = new Int32Array(total);
  let head = 0, tail = 0;
  out[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++];
    const a = (s / sizeB) | 0;
    const b = s - a * sizeB;
    const d = out[s] + 1;
    const baseA = a * nMoves;
    const baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const t = moveA[baseA + m] * sizeB + moveB[baseB + m];
      if (out[t] === 255) {
        out[t] = d;
        queue[tail++] = t;
      }
    }
  }
}

function buildPruning(): void {
  buildPrune(N_CO, N_SL, coMove, slMove, N_MOVE, prCoSl);
  buildPrune(N_EO, N_SL, eoMove, slMove, N_MOVE, prEoSl);
  buildPrune(N_CP, N_SP, cpMove, spMove, N_P2, prCpSp);
  buildPrune(N_EP8, N_SP, epMove, spMove, N_P2, prEpSp);
}

// ---------------------------------------------------------------- search
const ABORT = new Error('node budget');

let nodes = 0;
let nodeLimit = 0;

const path1 = new Int8Array(16);
const path2 = new Int8Array(24);
const bestPath = new Int8Array(24);
let bestLen = -1;

// Pruning of consecutive moves: no same face twice, and same-axis pairs in a fixed order.
const AXIS = [0, 1, 2, 0, 1, 2];
function allowedAfter(m: number, prev: number): boolean {
  if (prev < 0) return true;
  const f = MOVE_FACE[m], pf = MOVE_FACE[prev];
  if (f === pf) return false;
  if (AXIS[f] === AXIS[pf] && f < pf) return false;
  return true;
}

// The ten moves of G1: U, U2, U', D, D2, D', R2, F2, L2, B2.
function isG1Move(m: number): boolean {
  const f = MOVE_FACE[m];
  if (f === 0 || f === 3) return true;
  return MOVE_POWER[m] === 1;
}

let cube0: Cubie = solvedCube();
let baseCo = 0, baseEo = 0, baseSl = 0;
let totalLimit = 0;
const PHASE1_MAX = 12;


// Phase 2 from the state the phase-1 path ended in, with at most `budget` moves for it.
function tryPhase2From(d1: number, budget: number): boolean {
  const c: Cubie = { cp: cube0.cp.slice(), co: cube0.co.slice(), ep: cube0.ep.slice(), eo: cube0.eo.slice() };
  for (let i = 0; i < d1; i++) turn(c, path1[i]);
  const cp = permIndex(c.cp, 8);
  const ep8 = ep8Index(c.ep);
  const sp = spIndex(c.ep);
  const lastFace = d1 > 0 ? MOVE_FACE[path1[d1 - 1]] : -1;
  if (budget < 0) return false;
  const h = Math.max(prCpSp[cp * N_SP + sp], prEpSp[ep8 * N_SP + sp]);
  if (h > budget) return false;
  for (let d = h; d <= budget; d++) {
    if (dfs2b(cp, ep8, sp, d, lastFace, d1, 0)) {
      bestLen = d1 + d;
      return true;
    }
  }
  return false;
}

function dfs2b(cp: number, ep8: number, sp: number, depth: number, prevFace: number, d1: number, pos: number): boolean {
  if ((nodes & 8191) === 0 && nodes > nodeLimit) throw ABORT;
  nodes++;
  if (depth === 0) {
    if (cp === 0 && ep8 === 0 && sp === 0) {
      for (let i = 0; i < d1; i++) bestPath[i] = path1[i];
      for (let i = 0; i < pos; i++) bestPath[d1 + i] = path2[i];
      return true;
    }
    return false;
  }
  if (prCpSp[cp * N_SP + sp] > depth) return false;
  if (prEpSp[ep8 * N_SP + sp] > depth) return false;
  for (let j = 0; j < N_P2; j++) {
    const m = P2_MOVES[j];
    const f = MOVE_FACE[m];
    if (prevFace >= 0) {
      if (f === prevFace) continue;
      if (AXIS[f] === AXIS[prevFace] && f < prevFace) continue;
    }
    path2[pos] = m;
    if (dfs2b(cpMove[cp * N_P2 + j], epMove[ep8 * N_P2 + j], spMove[sp * N_P2 + j], depth - 1, f, d1, pos + 1)) return true;
  }
  return false;
}

// One phase-1 walk with its own depth allowance. Every node already in G1 hands what is left of the total
// length budget to phase 2; a G1 node whose phase 2 fails ends the branch, since more phase-1 moves would only
// leave less for phase 2.
function dfs1(co: number, eo: number, sl: number, d1remain: number, budget: number, prev: number, d: number): boolean {
  if ((nodes & 8191) === 0 && nodes > nodeLimit) throw ABORT;
  nodes++;
  const h = Math.max(prCoSl[co * N_SL + sl], prEoSl[eo * N_SL + sl]);
  if (h > d1remain) return false;
  if (co === 0 && eo === 0 && sl === 0) {
    // A path ending on a G1 move repeats the shorter path without it.
    if (d === 0 || !isG1Move(prev)) {
      if (tryPhase2From(d, budget)) return true;
    }
    return false;
  }
  if (d1remain === 0) return false;
  for (let m = 0; m < N_MOVE; m++) {
    if (!allowedAfter(m, prev)) continue;
    path1[d] = m;
    if (dfs1(coMove[co * N_MOVE + m], eoMove[eo * N_MOVE + m], slMove[sl * N_MOVE + m], d1remain - 1, budget - 1, m, d + 1)) return true;
  }
  return false;
}

function attempt(total: number): boolean {
  totalLimit = total;
  bestLen = -1;
  const d1max = Math.min(PHASE1_MAX, Math.max(total - 1, 0));
  return dfs1(baseCo, baseEo, baseSl, d1max, total, -1, 0);
}

function solve(c: Cubie, limit: number): number[] | null {
  cube0 = c;
  baseCo = coIndex(c.co);
  baseEo = eoIndex(c.eo);
  baseSl = sliceIndex(c.ep);
  nodes = 0;
  nodeLimit = limit;
  let best: number[] | null = null;
  const keep = (): void => {
    best = [];
    for (let i = 0; i < bestLen; i++) best.push(bestPath[i]);
  };
  try {
    // A solution that is certainly there first, then shorter and shorter ones while the budget lasts.
    for (let total = 22; total <= 26; total++) {
      if (attempt(total)) { keep(); break; }
    }
    if (best) {
      for (let total = best.length - 1; total >= 16; total--) {
        if (!attempt(total)) break;
        keep();
      }
    }
  } catch (e) {
    if (e !== ABORT) throw e;
  }
  return best;
}

function verify(c: Cubie, moves: number[]): boolean {
  const t = { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
  applyMoves(t, moves, moves.length);
  return isSolved(t);
}

function moveName(m: number): string {
  return FACES[MOVE_FACE[m]] + ['', '2', "'"][MOVE_POWER[m]];
}

// ---------------------------------------------------------------- run
function main(): void {
  buildMoveTables();
  buildPruning();

  const ids = readdirSync(INPUT_DIR).filter((d) => !d.startsWith('.')).sort();
  const perCube = Number(process.env.MAKEFUN_NODE_BUDGET ?? 9000000);
  for (const id of ids) {
    const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    const cube = fromFacelets(text);
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    let sol: number[] | null = null;
    if (cube) sol = solve(cube, perCube);
    if (sol && cube && !verify(cube, sol)) sol = null;
    const line = sol ? sol.map(moveName).join(' ') : '';
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), line + '\n');
  }
}

main();





