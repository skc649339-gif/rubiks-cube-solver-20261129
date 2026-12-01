import {
  buildTables, EDGE_FLIPS, HALF_TURNS_AND_UD, orientationRank,
  PERMUTATIONS_4, permutationRank, sliceRank, SLICE_POSITIONS, TURN_COUNT, TURNS,
} from './coordinates.mjs';
import { Cube } from './cube.mjs';
import { cubeViews, originalMoves } from './views.mjs';

const START = 6;
const TURN_FACE = Array.from(TURNS, (_, move) => (move / 3) | 0);
const IN_PHASE_TWO = TURNS.map((_, move) => HALF_TURNS_AND_UD.includes(move));
const PHASE_TWO_COUNT = HALF_TURNS_AND_UD.length;

// Opposite faces commute. For each pair keep only the order U D, R L, F B.
function movesAfter(faces) {
  return Array.from({ length: 7 }, (_, previous) =>
    faces.flatMap((face, move) => face === previous || (previous < START && face === previous - 3) ? [] : [move]));
}

const PHASE_ONE_CHOICES = movesAfter(TURN_FACE);
const REVERSE_PHASE_ONE_CHOICES = PHASE_ONE_CHOICES.map((moves) => [...moves].reverse());
const PHASE_TWO_FACES = HALF_TURNS_AND_UD.map((move) => TURN_FACE[move]);
const PHASE_TWO_CHOICES = movesAfter(PHASE_TWO_FACES);

function appendMove(moves, move) {
  const last = moves.at(-1);
  if (TURN_FACE[last] !== TURN_FACE[move]) {
    moves.push(move);
    return;
  }
  moves.pop();
  const power = (last % 3 + move % 3 + 2) % 4;
  if (power !== 0) moves.push(TURN_FACE[move] * 3 + power - 1);
}

export function createSolver() {
  const {
    twist, flip, slice, twistSlice, flipSlice, twistFlip,
    corners, edges, slicePerm, cornerBand, edgeBand, bandCount,
    cornerSlice, edgeSlice, cornerEdgeBand, edgeCornerBand,
  } = buildTables();

  function phaseOneBound(t, f, s) {
    return Math.max(
      twistSlice[t * SLICE_POSITIONS + s],
      flipSlice[f * SLICE_POSITIONS + s],
      twistFlip[t * EDGE_FLIPS + f],
    );
  }

  function phaseTwoBound(c, e, s) {
    return Math.max(
      cornerSlice[c * PERMUTATIONS_4 + s],
      edgeSlice[e * PERMUTATIONS_4 + s],
      cornerEdgeBand[c * bandCount + edgeBand[e]],
      edgeCornerBand[e * bandCount + cornerBand[c]],
    );
  }

  return function solve(cube) {
    if (cube.isSolved()) return [];
    function coordinates(view, position, tail = []) {
      const t = orientationRank(position.co, 3);
      const f = orientationRank(position.eo, 2);
      const s = sliceRank(position.ep);
      return { ...view, cube: position, tail, t, f, s, minimum: phaseOneBound(t, f, s) };
    }
    const views = cubeViews(cube).map((view) => coordinates(view, view.cube));
    function preMovedViews(seeds, maximumBound) {
      const candidates = [];
      for (const seed of seeds) {
        const face = seed.tail.length === 0 ? START : TURN_FACE[seed.tail[0]];
        for (const move of PHASE_ONE_CHOICES[face]) {
          if (IN_PHASE_TWO[move]) continue;
          // If (M * cube) * W is solved, then cube * W * M is solved too.
          const position = new Cube(TURNS[move]).cornerMultiply(seed.cube).edgeMultiply(seed.cube);
          const candidate = coordinates(seed, position, [move, ...seed.tail]);
          if (candidate.minimum <= maximumBound) candidates.push(candidate);
        }
      }
      return candidates;
    }
    const onePreMove = preMovedViews(views, 10);
    const twoPreMoves = preMovedViews(onePreMove, 9);
    const threePreMoves = preMovedViews(twoPreMoves, 8);
    // The search carries only coordinates. The full permutations are
    // materialized on demand at a phase-one endpoint, reusing its prefix.
    const cornerPath = Array.from({ length: 32 }, () => new Uint8Array(8));
    const edgePath = Array.from({ length: 32 }, () => new Uint8Array(12));
    const firstPath = new Uint8Array(32);
    const secondPath = new Uint8Array(20);
    let view;
    let prefixReady;
    let firstLength;
    let nodesLeft;
    let stopAtFirst;
    let firstChoices;
    let best = null;
    let bestLength = 31;

    function phaseTwo(c, e, s, left, previous, level) {
      if (--nodesLeft <= 0) return false;
      if (left === 0) return c === 0 && e === 0 && s === 0;
      const cOffset = c * PHASE_TWO_COUNT;
      const eOffset = e * PHASE_TWO_COUNT;
      const sOffset = s * PHASE_TWO_COUNT;
      for (const m of PHASE_TWO_CHOICES[previous]) {
        const nc = corners[cOffset + m];
        const ne = edges[eOffset + m];
        const ns = slicePerm[sOffset + m];
        if (cornerSlice[nc * PERMUTATIONS_4 + ns] >= left ||
            edgeSlice[ne * PERMUTATIONS_4 + ns] >= left ||
            cornerEdgeBand[nc * bandCount + edgeBand[ne]] >= left ||
            edgeCornerBand[ne * bandCount + cornerBand[nc]] >= left) continue;
        secondPath[level] = HALF_TURNS_AND_UD[m];
        if (phaseTwo(nc, ne, ns, left - 1, PHASE_TWO_FACES[m], level + 1)) return true;
        if (nodesLeft <= 0) return false;
      }
      return false;
    }

    function finishPhaseOne(previous) {
      for (; prefixReady < firstLength; prefixReady++) {
        const turn = TURNS[firstPath[prefixReady]];
        const oldCorners = cornerPath[prefixReady];
        const oldEdges = edgePath[prefixReady];
        const newCorners = cornerPath[prefixReady + 1];
        const newEdges = edgePath[prefixReady + 1];
        for (let i = 0; i < 8; i++) newCorners[i] = oldCorners[turn.cp[i]];
        for (let i = 0; i < 12; i++) newEdges[i] = oldEdges[turn.ep[i]];
      }

      const c = permutationRank(cornerPath[firstLength], 0, 8);
      const e = permutationRank(edgePath[firstLength], 0, 8);
      const s = permutationRank(edgePath[firstLength], 8, 4);
      const maximum = Math.min(18, bestLength - firstLength - view.tail.length - 1);
      for (let depth = phaseTwoBound(c, e, s); depth <= maximum; depth++) {
        if (phaseTwo(c, e, s, depth, stopAtFirst ? START : previous, 0)) {
          const moves = [...firstPath.subarray(0, firstLength)];
          for (const move of secondPath.subarray(0, depth)) appendMove(moves, move);
          for (const move of view.tail) appendMove(moves, move);
          bestLength = moves.length;
          best = originalMoves(moves, view);
          return true;
        }
        if (nodesLeft <= 0) return false;
      }
      return false;
    }

    function phaseOne(t, f, s, left, previous, level) {
      if (--nodesLeft <= 0 || bestLength <= firstLength || (!stopAtFirst && bestLength <= 14)) return true;
      if (left === 0) {
        if (t === 0 && f === 0 && s === 0 && finishPhaseOne(previous) && stopAtFirst) return true;
        return nodesLeft <= 0;
      }

      const tOffset = t * TURN_COUNT;
      const fOffset = f * TURN_COUNT;
      const sOffset = s * TURN_COUNT;
      for (const m of firstChoices[previous]) {
        // A suffix of phase-two moves belongs in phase two.
        if (left === 1 && IN_PHASE_TWO[m]) continue;
        const nt = twist[tOffset + m];
        const nf = flip[fOffset + m];
        const ns = slice[sOffset + m];
        if (twistSlice[nt * SLICE_POSITIONS + ns] >= left ||
            flipSlice[nf * SLICE_POSITIONS + ns] >= left ||
            twistFlip[nt * EDGE_FLIPS + nf] >= left) continue;
        firstPath[level] = m;
        if (prefixReady > level) prefixReady = level;
        if (phaseOne(nt, nf, ns, left - 1, TURN_FACE[m], level + 1)) return true;
      }
      return false;
    }

    function search(candidate, depth, budget, first, choices = PHASE_ONE_CHOICES) {
      view = candidate;
      firstLength = depth;
      nodesLeft = budget;
      stopAtFirst = first;
      firstChoices = choices;
      prefixReady = 0;
      cornerPath[0].set(view.cube.cp);
      edgePath[0].set(view.cube.ep);
      phaseOne(view.t, view.f, view.s, depth, START, 0);
    }

    // Establish an incumbent before spending a bounded number of nodes
    // testing deeper reductions across all axes and both directions.
    for (let depth = views[0].minimum; best === null && depth <= 12; depth++) {
      search(views[0], depth, Infinity, true);
    }
    if (best === null) throw new Error('No two-phase solution found');

    const groups = [
      { candidates: views, budgets: [8000, 32000, 96000, 220000, 350000, 350000] },
      { candidates: onePreMove, budgets: [1600, 5000, 16000, 30000] },
      { candidates: twoPreMoves, budgets: [350, 1000, 2000] },
      { candidates: threePreMoves, budgets: [180, 400] },
    ];
    const firstDepth = Math.min(...groups.flatMap(({ candidates }) => candidates.map(({ minimum }) => minimum)));
    for (let depth = firstDepth; depth <= 14 && depth < bestLength && bestLength > 14; depth++) {
      for (const { candidates, budgets } of groups) {
        for (const candidate of candidates) {
          const extra = depth - candidate.minimum;
          if (extra < 0 || extra >= budgets.length) continue;
          search(candidate, depth, budgets[extra], false);
        }
      }
    }

    // A long incumbent gets a second pass from the other end of the move
    // ordering. This reaches prefixes skipped by the first pass's node caps.
    if (bestLength > 17) {
      for (let depth = 10; depth <= 13 && bestLength > 16; depth++) {
        for (const candidate of views) {
          if (candidate.minimum > depth) continue;
          search(candidate, depth, 105000, false, REVERSE_PHASE_ONE_CHOICES);
        }
        for (const candidate of onePreMove) {
          if (candidate.minimum > depth || depth - candidate.minimum > 3) continue;
          search(candidate, depth, 6500, false, REVERSE_PHASE_ONE_CHOICES);
        }
      }
    }
    return best;
  };
}
