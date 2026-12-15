import { expect, test } from 'vitest';
import { assessDenseRun, type DenseSample } from '../src/dense-bench.ts';
const sample: DenseSample = { visible: 5000, submitted: 6000, focused: true, tactical: true, cameraStable: true, speed: 1 };
const assess = (samples = [sample], fps = 60, gpu = 'Intel hardware', ticks = 200, seconds = 20) => assessDenseRun(samples, fps, gpu, ticks, seconds);
test('only a sustained hardware workload can pass; submitted population is insufficient', () => {
  expect(assess().status).toBe('pass');
  expect(assess([sample, { ...sample, visible: 4999 }]).status).toBe('invalid');
  expect(assess([], 100).status).toBe('invalid');
  expect(assess([sample], 59).status).toBe('fail');
});
test('focus, camera, GPU, sample duration and advancing simulation are mandatory', () => {
  for (const change of [{ focused: false }, { cameraStable: false }, { tactical: false }, { speed: 0 }]) expect(assess([{ ...sample, ...change }]).status).toBe('invalid');
  expect(assess([sample], 100, 'SwiftShader').status).toBe('invalid');
  expect(assess([sample], 100, 'unknown').status).toBe('invalid');
  expect(assess([sample], 100, 'Intel', 1).status).toBe('invalid');
  expect(assess([sample], 100, 'Intel', 200, 3).status).toBe('invalid');
  expect(assess([sample], NaN).status).toBe('invalid');
});
