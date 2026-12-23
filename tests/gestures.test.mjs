import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureReader, readPose } from '../js/gestures.js';

// Main synthétique : chaque doigt vaut 1 (tendu) à 0 (replié).
function hand(fingers, pinch = false) {
  const p = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  fingers.forEach((f, i) => {
    const x = -.03 + i * .02, b = 5 + i * 4, a = (1 - f) * 2.6; p[b] = { x, y: -.09, z: 0 }; p[b + 1] = { x, y: -.13, z: 0 };
    p[b + 2] = { x, y: -.13 - Math.cos(a) * .02, z: -Math.sin(a) * .02 }; p[b + 3] = { x, y: -.13 - Math.cos(a) * .045, z: -Math.sin(a) * .045 };
  });
  p[4] = pinch ? { ...p[8], x: p[8].x + .01 } : { x: -.09, y: -.08, z: 0 };
  return p;
}
const play = (reader, steps) => { let now = 0; const seen = []; for (const [fingers, ms, pinch] of steps) for (let t = 0; t < ms; t += 33) { now += 33; const g = reader.update(readPose(hand(fingers, pinch), reader.current), now); if (seen.at(-1) !== g) seen.push(g); } return seen; };

test('reconnaît chaque pose', () => {
  for (const [f, g] of [[[1, 1, 1, 1], 'open'], [[0, 0, 0, 0], 'fist'], [[1, 0, 0, 0], 'index'], [[1, 1, 0, 0], 'victory'], [[1, 1, 1, 0], 'three'], [[1, 0, 0, 1], 'horns'], [[0, 0, 0, 1], 'pinky']]) assert.equal(readPose(hand(f)), g);
  assert.equal(readPose(hand([.75, 1, 1, 1], true)), 'pinch');
});
test('ouvrir le poing doigt par doigt lance le sort sans sortir la roue', () => {
  assert.deepEqual(play(new GestureReader(), [[[0, 0, 0, 0], 900], [[1, 0, 0, 0], 100], [[1, 1, 0, 0], 300], [[1, 1, 1, 0], 100], [[1, 1, 1, 1], 500]]), ['open', 'fist', 'open']);
});
test('rester sur deux doigts juste après un sort ne sort pas la roue', () => {
  assert.deepEqual(play(new GestureReader(), [[[0, 0, 0, 0], 600], [[1, 1, 1, 1], 100], [[1, 1, 0, 0], 600]]), ['open', 'fist', 'open']);
});
test('fermer la main en passant par un signe ne change pas de pouvoir', () => {
  assert.deepEqual(play(new GestureReader(), [[[1, 1, 1, 1], 900], [[1, 1, 0, 0], 250], [[1, 0, 0, 0], 200], [[0, 0, 0, 0], 300]]), ['open', 'fist']);
});
test('un signe tenu exprès est reconnu', () => {
  assert.deepEqual(play(new GestureReader(), [[[1, 1, 1, 1], 900], [[1, 1, 0, 0], 800]]), ['open', 'victory']);
});
