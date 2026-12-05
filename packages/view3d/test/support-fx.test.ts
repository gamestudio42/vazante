import { expect, test } from 'vitest';
import * as THREE from 'three';
import { Ground, MORTAR, type MapInfo } from '@vazante/shared';
import { RubbleLayer, SupportMarkers } from '../src/support-fx.ts';

function map(): MapInfo {
  const width = 16;
  const height = 16;
  const ground = new Uint8Array(width * height).fill(Ground.Street);
  for (let y = 4; y <= 5; y++) for (let x = 4; x <= 5; x++) ground[y * width + x] = Ground.Building;
  for (let y = 3; y <= 6; y++) for (let x = 3; x <= 6; x++) if (ground[y * width + x] !== Ground.Building) ground[y * width + x] = Ground.Sidewalk;
  return {
    seed: 1, width, height, cellSize: 4, ground, heights: new Uint8Array(width * height),
    buildings: [{ id: 1, x0: 4, y0: 4, x1: 5, y1: 5, height: 9 }], districts: [], sites: [],
  };
}

test('a collapsed building hides what stood on its footprint and leaves a heap of debris', () => {
  const city = new THREE.Group();
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
  // One instance on the building (centre of cells 4..5 = 20 m), one across the street.
  body.setMatrixAt(0, new THREE.Matrix4().makeTranslation(20, 4.5, 20));
  body.setMatrixAt(1, new THREE.Matrix4().makeTranslation(50, 4.5, 50));
  city.add(body);
  const layer = new RubbleLayer(map(), city);
  expect(layer.sync([1])).toEqual([1]);
  expect(layer.sync([1])).toEqual([]);
  const m = new THREE.Matrix4();
  body.getMatrixAt(0, m);
  expect(m.elements[0]).toBe(0);
  body.getMatrixAt(1, m);
  expect(m.elements[12]).toBe(50);
  const heap = layer.group.children[0] as THREE.InstancedMesh;
  expect(heap.count).toBeGreaterThan(20);
  // Debris stays on the footprint or the sidewalk around it, never on the street beyond.
  for (let i = 0; i < heap.count; i++) {
    heap.getMatrixAt(i, m);
    expect(m.elements[12]).toBeGreaterThan(12);
    expect(m.elements[12]).toBeLessThan(28);
    expect(m.elements[14]).toBeGreaterThan(12);
    expect(m.elements[14]).toBeLessThan(28);
  }
});

test('shell markers follow the shells on their way and the aim ring turns red when danger close', () => {
  const marks = new SupportMarkers();
  marks.setShells({ salvos: 3, maxSalvos: 4, readyIn: 100, shells: [{ x: 10, y: 12, inTicks: 70 }, { x: 14, y: 9, inTicks: 1 }] });
  const shells = marks.group.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
  expect(shells.count).toBe(2);
  const m = new THREE.Matrix4();
  shells.getMatrixAt(1, m);
  // A shell about to land has closed in to about its blast radius.
  expect(m.elements[0]).toBeCloseTo(MORTAR.radiusM * 0.6, 0);
  marks.setShells(undefined);
  expect(shells.count).toBe(0);
  marks.setAim({ x: 5, y: 5, danger: true });
  const aim = marks.group.children[0] as THREE.Mesh;
  expect(aim.visible).toBe(true);
  expect((aim.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0xff3b30);
  marks.setAim(null);
  expect(aim.visible).toBe(false);
});
