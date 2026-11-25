import { test, expect } from '@playwright/test';
import * as THREE from 'three';
import { portalTransform, crossesPortal } from '../src/portalMath';

test('paired portals map their centres, preserve body size and round-trip camera position', () => {
  const a = new THREE.Matrix4().compose(new THREE.Vector3(30, 10, 40), new THREE.Quaternion(), new THREE.Vector3(500, 1.2, 290));
  const b = new THREE.Matrix4().compose(new THREE.Vector3(100, 40, -70), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), new THREE.Vector3(500, 290, 290));
  const forward = portalTransform(a, b), backward = portalTransform(b, a);
  const centreA = new THREE.Vector3(.5, 0, 0).applyMatrix4(a), centreB = new THREE.Vector3(.5, 0, 0).applyMatrix4(b);
  expect(centreA.clone().applyMatrix4(forward).distanceTo(centreB)).toBeLessThan(.001);
  const camera = new THREE.Vector3(71, 82, 93);
  expect(camera.clone().applyMatrix4(forward).applyMatrix4(backward).distanceTo(camera)).toBeLessThan(.001);
  expect(new THREE.Vector3(1, 0, 0).transformDirection(forward).length()).toBeCloseTo(1);
  expect(Math.abs(forward.determinant())).toBeCloseTo(1);
});

test('crossing requires passing through the bounded opening rather than its infinite plane', () => {
  const matrix = new THREE.Matrix4().makeScale(500, 1, 300);
  expect(crossesPortal(new THREE.Vector3(250, 5, 120), new THREE.Vector3(250, -5, 120), matrix)).toBe(true);
  expect(crossesPortal(new THREE.Vector3(900, 5, 120), new THREE.Vector3(900, -5, 120), matrix)).toBe(false);
  expect(crossesPortal(new THREE.Vector3(250, 5, 120), new THREE.Vector3(250, 1, 120), matrix)).toBe(false);
});

test('different portal heights preserve height above the lower edge', () => {
  const source = new THREE.Matrix4().makeScale(2148, 530, 530).setPosition(0, 0, 70);
  const destination = new THREE.Matrix4().makeScale(2148, 20_030, 20_030).setPosition(0, 0, 400);
  const eye = new THREE.Vector3(1074, -50, 190).applyMatrix4(portalTransform(source, destination));
  expect(eye.z).toBeCloseTo(520);
  expect(eye.x).toBeCloseTo(1074);
});
