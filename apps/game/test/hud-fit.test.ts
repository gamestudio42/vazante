import { expect, test } from 'vitest';
import { hudFit } from '../src/shell.ts';

test('phones shrink to the floor and desktops stay within the 1280×720 design', () => {
  expect(hudFit(1280, 720, false)).toBe(1);
  expect(hudFit(800, 450, false)).toBe(0.7);
  expect(hudFit(412, 839, true)).toBe(0.7);
  expect(hudFit(863, 360, true)).toBe(0.7);
});

test('tablets keep at least full interface size', () => {
  expect(hudFit(834, 1194, true)).toBeGreaterThanOrEqual(1);
  expect(hudFit(834, 1194, true)).toBeCloseTo(834 / 720, 5);
  expect(hudFit(1138, 712, true)).toBe(1);
  expect(hudFit(1194, 834, true)).toBeCloseTo(834 / 720, 5);
  // A fine pointer at the same size still follows the desktop design, floored for small windows.
  expect(hudFit(834, 1194, false)).toBe(0.7);
  expect(hudFit(1600, 1000, false)).toBe(1);
});
