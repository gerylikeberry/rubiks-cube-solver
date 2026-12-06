# Rubik's Cube solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/gerylikeberry/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/gerylikeberry/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

An entry for make.fun's [Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206) bounty, $150 in USDC.

`main.ts` is a two-phase (Kociemba) solver in TypeScript, standard library only. It reads each instance's
Kociemba facelet string from `cube.txt` and writes a half-turn-metric move string to `solution.txt`.

How it works:

- Cubie model with the six face turns, and the four coordinates two-phase needs: corner orientation, edge
  orientation, the UD-slice combination, and the permutations of corners, U/D edges and slice edges.
- Move tables for all 18 moves on the phase-1 coordinates and for the ten G1 moves on the phase-2 ones.
- Four pruning tables built at run time by breadth-first search over those coordinates (corner orientation ×
  slice, edge orientation × slice, corner permutation × slice permutation, U/D edge permutation × slice
  permutation). Nothing is shipped: the whole repository stays far under the 1 MiB cap.
- Phase 1 walks to G1 under those heuristics; every node already in G1 hands the rest of the length budget to
  phase 2, which is an IDA* over the phase-2 coordinates. The total length is tried from 22 down, keeping the
  best solution found.
- The search is bounded by a fixed node count per cube, never by a clock, so two executions on the same set
  produce byte-identical answers.

Run it locally on the kit's practice set:

```
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22.18 or later runs the TypeScript directly. `MAKEFUN_NODE_BUDGET` overrides the per-cube search budget.

Licensed under the MIT licence, see `LICENSE`.
