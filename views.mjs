import { Cube, FACES } from './cube.mjs';

// Coordinates of each sticker: outward normal, up and right on its face.
const FRAME = [
  [[0, 1, 0], [0, 0, -1], [1, 0, 0]],
  [[1, 0, 0], [0, 1, 0], [0, 0, -1]],
  [[0, 0, 1], [0, 1, 0], [1, 0, 0]],
  [[0, -1, 0], [0, 0, 1], [1, 0, 0]],
  [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0, 0, -1], [0, 1, 0], [-1, 0, 0]],
];
const rotate = ([x, y, z]) => [z, x, y];
const ring = Array.from(FACES, (_, face) => FRAME.findIndex(([normal]) =>
  normal.join(',') === rotate(FRAME[face][0]).join(',')));
const dot = (left, right) => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

const stickerDestination = new Uint8Array(54);
for (let face = 0; face < 6; face++) {
  const [normal, up, right] = FRAME[face];
  const destination = ring[face];
  const [, newUp, newRight] = FRAME[destination];
  for (let i = 0; i < 9; i++) {
    const point = normal.map((value, axis) => value + (1 - ((i / 3) | 0)) * up[axis] + (i % 3 - 1) * right[axis]);
    const rotated = rotate(point);
    const row = 1 - dot(rotated, newUp);
    const column = 1 + dot(rotated, newRight);
    stickerDestination[face * 9 + i] = destination * 9 + row * 3 + column;
  }
}

function rotateFacelets(facelets) {
  const result = new Array(54);
  for (let i = 0; i < 54; i++) result[stickerDestination[i]] = FACES[ring[FACES.indexOf(facelets[i])]];
  return result.join('');
}

function invertCube(cube) {
  const inverse = new Cube();
  for (let i = 0; i < 8; i++) {
    inverse.cp[cube.cp[i]] = i;
    inverse.co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inverse.ep[cube.ep[i]] = i;
    inverse.eo[cube.ep[i]] = cube.eo[i];
  }
  return inverse;
}

export function cubeViews(cube) {
  const views = [];
  let facelets = cube.toFacelets();
  let originalFaces = Array.from(FACES, (_, index) => index);
  for (let axis = 0; axis < 3; axis++) {
    const rotated = axis === 0 ? cube : Cube.fromFacelets(facelets);
    views.push({ cube: rotated, originalFaces, inverse: false });
    views.push({ cube: invertCube(rotated), originalFaces, inverse: true });
    originalFaces = originalFaces.map((_, index) => originalFaces[ring.indexOf(index)]);
    facelets = rotateFacelets(facelets);
  }
  return views;
}

export function originalMoves(moves, view) {
  const result = moves.map((m) => view.originalFaces[(m / 3) | 0] * 3 + m % 3);
  return view.inverse ? result.reverse().map((m) => m + 2 - 2 * (m % 3)) : result;
}
