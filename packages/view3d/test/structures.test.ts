import { expect, test } from 'vitest';
import * as THREE from 'three';
import { STRUCTURES, STRUCTURE_KINDS, type StructureView } from '@vazante/shared';
import { StructureLayer } from '../src/structures.ts';

const structures: StructureView[] = STRUCTURE_KINDS.map((kind, id) => ({
  id, kind, cx: id, cy: 0, hp: 100, maxHp: 100, built: true, progress: 1, open: false, pile: 0, ammo: 0, fired: 0,
}));

test('finished defenses have bounded, multicolored geometry in one batch per kind', () => {
  const layer = new StructureLayer(4, 8, 8);
  layer.update(structures);
  const meshes = layer.group.children.filter(o => (o as THREE.InstancedMesh).count === 1) as THREE.InstancedMesh[];
  // One per kind drawn here, plus the nest's gun, a batch of its own so it can turn.
  expect(meshes).toHaveLength(5);
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.00001);
    expect(bounds.min.x).toBeGreaterThan(-2);
    expect(bounds.max.x).toBeLessThan(2);
    expect(bounds.min.z).toBeGreaterThan(-2);
    expect(bounds.max.z).toBeLessThan(2);
    const colors = mesh.geometry.getAttribute('color');
    expect(colors.count).toBe(mesh.geometry.getAttribute('position').count);
    expect(new Set(colors.array).size).toBeGreaterThan(3);
  }
});

test('gate state, damage, ghosts and removal remain presentation only', () => {
  const layer = new StructureLayer(4, 8, 8);
  const input = structuredClone(structures);
  layer.update(input);
  expect(layer.heightAt[2]).toBe(3);
  const gate = input[2];
  layer.update([{ ...gate, open: true }]);
  expect(layer.heightAt[2]).toBe(0);
  const mesh = layer.group.children.find(o => (o as THREE.InstancedMesh).count === 1) as THREE.InstancedMesh;
  const positions = mesh.geometry.getAttribute('position');
  // Every raised vertex belongs to a side post; only the rail crosses the passage.
  for (let i = 0; i < positions.count; i++) if (positions.getY(i) > 0.1) expect(Math.abs(positions.getX(i))).toBeGreaterThan(1.2);
  layer.setGhosts('gate', [{ cx: 2, cy: 2, ok: false }]);
  layer.update([{ ...gate, hp: 20 }]);
  expect(input).toEqual(structures);
  layer.setGhosts(null, []);
  layer.update([]);
  expect(layer.group.children.every(o => (o as THREE.InstancedMesh).count === 0)).toBe(true);
});

test('the nest gun turns toward the zombie it fires at and keeps that heading', () => {
  const layer = new StructureLayer(4, 8, 8);
  const nest: StructureView = { id: 7, kind: 'mg_nest', cx: 2, cy: 2, hp: 100, maxHp: 100, built: true, progress: 1, open: false, pile: 0, ammo: -1, fired: 0 };
  const x = 2.5 * 4;
  const y = 2.5 * 4;
  const gun = () => layer.group.children.find((o) => {
    const m = o as THREE.InstancedMesh;
    m.geometry.computeBoundingBox();
    return m.count === 1 && m.geometry.boundingBox!.min.y > STRUCTURES.mg_nest.height - 0.1;
  }) as THREE.InstancedMesh;
  /** Where the muzzle points, in the map's x, y. */
  const muzzle = () => {
    const m = new THREE.Matrix4();
    gun().getMatrixAt(0, m);
    const tip = new THREE.Vector3(0, 0, -1).transformDirection(m);
    return [tip.x, tip.z];
  };
  // Target due east (+x): the barrel ends up pointing east.
  for (let i = 0; i < 20; i++) layer.update([{ ...nest, aimX: x + 30, aimY: y }]);
  expect(muzzle()[0]).toBeCloseTo(1, 3);
  expect(muzzle()[1]).toBeCloseTo(0, 3);
  // Target gone: it stays on that heading.
  layer.update([nest]);
  expect(muzzle()[0]).toBeCloseTo(1, 3);
  // Target behind it (+y, south on the map): it turns, not snaps.
  layer.update([{ ...nest, aimX: x, aimY: y + 30 }]);
  const halfway = muzzle();
  expect(halfway[0]).toBeGreaterThan(0.1);
  for (let i = 0; i < 20; i++) layer.update([{ ...nest, aimX: x, aimY: y + 30 }]);
  expect(muzzle()[1]).toBeCloseTo(1, 3);
});
