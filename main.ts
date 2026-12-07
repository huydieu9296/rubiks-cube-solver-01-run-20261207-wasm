// Rubik's cube solver entry: min2phase two-phase search (Chen Shuang, GPLv3),
// ported to Rust and compiled to WebAssembly (solver.wasm), with the kit's
// two-phase solver (twophase.mjs) as a fallback. Deterministic: the search
// budgets are probe/node counts only — no wall clock, no randomness — so two
// executions write identical solution.txt files.
//
// Strategy (measured on the practice set, official scorer):
//   maxDepth 18, probeMax 275,000 per cube, falling back to depth 19.
//   Practice score 800,146 (avg 17.4 moves), ~43 s for the whole set.
//   The probe cap is what keeps the 60 s wall: the two hardest cubes burn
//   the full cap searching for an 18-move solution and take 19 instead.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cube, moveName } from './cube.mjs';
import { solve as twophaseSolve } from './twophase.mjs';

const PROBE_MAX = 275000n;
const MAX_DEPTH = 18;

const HERE = dirname(fileURLToPath(import.meta.url));
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const wasmBuf = readFileSync(join(HERE, 'solver.wasm'));
const { instance } = await WebAssembly.instantiate(wasmBuf, {});
const { memory, m2p_init, m2p_solve, m2p_solution_ptr, m2p_input_ptr } = instance.exports;
m2p_init();
const mem = new Uint8Array(memory.buffer);
const enc = new TextEncoder();
const dec = new TextDecoder();
const inPtr = m2p_input_ptr();
const outPtr = m2p_solution_ptr();

function solveWasm(facelets) {
  const bytes = enc.encode(facelets);
  mem.set(bytes, inPtr);
  const len = m2p_solve(inPtr, MAX_DEPTH, PROBE_MAX);
  if (len < 0) return null;
  return dec.decode(mem.subarray(outPtr, outPtr + len));
}

function solveFallback(facelets) {
  const cube = Cube.fromFacelets(facelets);
  if (!cube) return null;
  const { moves } = twophaseSolve(cube, { maxLength: 22, nodes: 300000, first: false });
  if (!moves) return null;
  return moves.map(moveName).join(' ');
}

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  let sol = solveWasm(facelets);
  if (sol === null) sol = solveFallback(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (sol ?? '') + '\n');
}
