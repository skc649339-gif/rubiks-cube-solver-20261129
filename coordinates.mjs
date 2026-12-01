import { Cube } from './cube.mjs';

export const TURN_COUNT = 18;
export const CORNER_TWISTS = 2187;
export const EDGE_FLIPS = 2048;
export const SLICE_POSITIONS = 495;
export const PERMUTATIONS_8 = 40320;
export const PERMUTATIONS_4 = 24;
export const HALF_TURNS_AND_UD = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
export const TURNS = Array.from({ length: TURN_COUNT }, (_, move) => new Cube().turn(move));

export function orientationRank(orientation, base) {
  let rank = 0;
  for (let i = 0; i < orientation.length - 1; i++) rank = rank * base + orientation[i];
  return rank;
}

function orientationFromRank(rank, size, base, values) {
  let sum = 0;
  for (let i = size - 2; i >= 0; i--) {
    values[i] = rank % base;
    sum += values[i];
    rank = (rank / base) | 0;
  }
  values[size - 1] = (base - sum % base) % base;
}

export function permutationRank(values, start, size) {
  let rank = 0;
  const end = start + size;
  for (let i = start; i < end - 1; i++) {
    let smaller = 0;
    for (let j = i + 1; j < end; j++) smaller += values[j] < values[i];
    rank = rank * (end - i) + smaller;
  }
  return rank;
}

function permutationFromRank(rank, size, values) {
  for (let i = size - 1; i >= 0; i--) {
    const digit = rank % (size - i);
    rank = (rank / (size - i)) | 0;
    for (let j = i + 1; j < size; j++) {
      if (values[j] >= digit) values[j]++;
    }
    values[i] = digit;
  }
}

function placements(size, selected) {
  const masks = [];
  const ranks = new Int16Array(1 << size).fill(-1);
  for (let mask = ranks.length - 1; mask >= 0; mask--) {
    let count = 0;
    for (let bits = mask; bits !== 0; bits &= bits - 1) count++;
    if (count !== selected) continue;
    ranks[mask] = masks.length;
    masks.push(mask);
  }
  return { masks, ranks };
}

const SLICE = placements(12, 4);
const BAND = placements(8, 4);

function placementMask(permutation, start, size, pieces) {
  let mask = 0;
  for (let i = 0; i < size; i++) {
    if ((pieces & (1 << permutation[start + i])) !== 0) mask |= 1 << i;
  }
  return mask;
}

export function sliceRank(edges) {
  return SLICE.ranks[placementMask(edges, 0, 12, 0xf00)];
}

function orientationMoves(count, size, base, permutationKey, orientationKey) {
  const table = new Uint16Array(count * TURN_COUNT);
  const values = new Uint8Array(size);
  for (let rank = 0; rank < count; rank++) {
    orientationFromRank(rank, size, base, values);
    for (let m = 0; m < TURN_COUNT; m++) {
      const move = TURNS[m];
      let next = 0;
      for (let i = 0; i < size - 1; i++) {
        next = next * base + (values[move[permutationKey][i]] + move[orientationKey][i]) % base;
      }
      table[rank * TURN_COUNT + m] = next;
    }
  }
  return table;
}

function placementMoves(placement, permutationKey, start, size, moves) {
  const table = new Uint16Array(placement.masks.length * moves.length);
  for (let rank = 0; rank < placement.masks.length; rank++) {
    const mask = placement.masks[rank];
    for (let m = 0; m < moves.length; m++) {
      const permutation = moves[m][permutationKey];
      let next = 0;
      for (let i = 0; i < size; i++) {
        next |= ((mask >> (permutation[start + i] - start)) & 1) << i;
      }
      table[rank * moves.length + m] = placement.ranks[next];
    }
  }
  return table;
}

function permutationMoves(count, key, start, size, moves, bandPieces = 0) {
  const table = new Uint16Array(count * moves.length);
  const bands = bandPieces === 0 ? null : new Uint8Array(count);
  const values = new Uint8Array(size);
  const next = new Uint8Array(size);
  for (let rank = 0; rank < count; rank++) {
    permutationFromRank(rank, size, values);
    if (bands !== null) bands[rank] = BAND.ranks[placementMask(values, 0, size, bandPieces)];
    for (let m = 0; m < moves.length; m++) {
      const permutation = moves[m][key];
      for (let i = 0; i < size; i++) next[i] = values[permutation[start + i] - start];
      table[rank * moves.length + m] = permutationRank(next, 0, size);
    }
  }
  return { table, bands };
}

// Breadth-first search from the solved projection gives exact distances for
// each pair of coordinates. The maximum of these distances is admissible.
function distances(left, right, columns, moveCount, rightGoal = 0) {
  const result = new Uint8Array(left.length / moveCount * columns).fill(255);
  const queue = new Uint32Array(result.length);
  result[rightGoal] = 0;
  queue[0] = rightGoal;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const index = queue[head];
    const leftOffset = ((index / columns) | 0) * moveCount;
    const rightOffset = (index % columns) * moveCount;
    const depth = result[index] + 1;
    for (let m = 0; m < moveCount; m++) {
      const next = left[leftOffset + m] * columns + right[rightOffset + m];
      if (result[next] !== 255) continue;
      result[next] = depth;
      queue[tail++] = next;
    }
  }
  return result;
}

export function buildTables() {
  const twist = orientationMoves(CORNER_TWISTS, 8, 3, 'cp', 'co');
  const flip = orientationMoves(EDGE_FLIPS, 12, 2, 'ep', 'eo');
  const slice = placementMoves(SLICE, 'ep', 0, 12, TURNS);
  const twistSlice = distances(twist, slice, SLICE_POSITIONS, TURN_COUNT);
  const flipSlice = distances(flip, slice, SLICE_POSITIONS, TURN_COUNT);
  const twistFlip = distances(twist, flip, EDGE_FLIPS, TURN_COUNT);

  const phaseTwoMoves = HALF_TURNS_AND_UD.map((move) => TURNS[move]);
  const moveCount = phaseTwoMoves.length;
  const { table: corners, bands: cornerBand } = permutationMoves(PERMUTATIONS_8, 'cp', 0, 8, phaseTwoMoves, 0xa5);
  const { table: edges, bands: edgeBand } = permutationMoves(PERMUTATIONS_8, 'ep', 0, 8, phaseTwoMoves, 0x0f);
  const { table: slicePerm } = permutationMoves(PERMUTATIONS_4, 'ep', 8, 4, phaseTwoMoves);
  const cornerBandMoves = placementMoves(BAND, 'cp', 0, 8, phaseTwoMoves);
  const edgeBandMoves = placementMoves(BAND, 'ep', 0, 8, phaseTwoMoves);
  const bandCount = BAND.masks.length;
  return {
    twist, flip, slice, twistSlice, flipSlice, twistFlip,
    corners, edges, slicePerm, cornerBand, edgeBand, bandCount,
    cornerSlice: distances(corners, slicePerm, PERMUTATIONS_4, moveCount),
    edgeSlice: distances(edges, slicePerm, PERMUTATIONS_4, moveCount),
    cornerEdgeBand: distances(corners, edgeBandMoves, bandCount, moveCount, edgeBand[0]),
    edgeCornerBand: distances(edges, cornerBandMoves, bandCount, moveCount, cornerBand[0]),
  };
}
