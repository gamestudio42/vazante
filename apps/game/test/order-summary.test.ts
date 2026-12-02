import { expect, test } from 'vitest';
import { SimulationEngine } from '@vazante/simulation';
import { orderSummary } from '../src/ui/order-summary.ts';

test('current destination uses straight-line distance, not partial paths or future route points', () => {
  const q = SimulationEngine.create(1).frame().squads[0];
  q.anchorX = 0; q.anchorY = 0;
  q.order = { kind: 'move', to: { x: 30, y: 40 } };
  q.path = [1, 1]; q.via = [100, 100, 200, 200];
  const before = structuredClone(q);
  expect(orderSummary(q)).toEqual({ x: 30, y: 40, distance: 50, queued: 2 });
  expect(q).toEqual(before);
  q.anchorX = 30; q.anchorY = 40;
  expect(orderSummary(q)?.distance).toBe(0);
});

test('stationary and eliminated squads have no active destination', () => {
  const q = SimulationEngine.create(1).frame().squads[0];
  q.order = { kind: 'idle' };
  expect(orderSummary(q)).toBeNull();
  q.order = { kind: 'hold', at: { x: 0, y: 0 } };
  expect(orderSummary(q)).toBeNull();
  q.order = { kind: 'move', to: { x: 0, y: 0 } }; q.alive = 0;
  expect(orderSummary(q)).toBeNull();
});

test('reading an actual move and hold frame preserves the simulation hash', () => {
  const engine = SimulationEngine.create(1);
  const q = engine.frame().squads[0];
  engine.enqueue({ type: 'move', squads: [q.id], to: { x: q.anchorX + 8, y: q.anchorY } });
  engine.tick();
  const hash = engine.hashState();
  expect(orderSummary(engine.frame().squads[0])).not.toBeNull();
  expect(engine.hashState()).toBe(hash);
  engine.enqueue({ type: 'hold', squads: [q.id] });
  engine.tick();
  expect(orderSummary(engine.frame().squads[0])).toBeNull();
});
