import * as THREE from 'three';

/** A rigid frame on the bottom centre of a Worlds X/Z rectangle; native padding/scales
 * must not influence a traveller's speed or body size. */
export function portalFrame(matrix: THREE.Matrix4) {
  const x = new THREE.Vector3().setFromMatrixColumn(matrix, 0).normalize();
  const up = new THREE.Vector3().setFromMatrixColumn(matrix, 2).normalize();
  const normal = new THREE.Vector3().crossVectors(x, up).normalize();
  up.crossVectors(normal, x).normalize();
  return new THREE.Matrix4().makeBasis(x, up, normal)
    .setPosition(new THREE.Vector3(.5, 0, 0).applyMatrix4(matrix));
}

export function portalTransform(source: THREE.Matrix4, destination: THREE.Matrix4) {
  return portalFrame(destination).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(portalFrame(source).invert());
}

export function crossesPortal(from: THREE.Vector3, to: THREE.Vector3, matrix: THREE.Matrix4) {
  const inverse = matrix.clone().invert();
  const a = from.clone().applyMatrix4(inverse), b = to.clone().applyMatrix4(inverse);
  if (a.y * b.y > 0 || Math.abs(a.y - b.y) < 1e-7) return false;
  const t = a.y / (a.y - b.y);
  const hit = a.lerp(b, t);
  return hit.x >= -.015 && hit.x <= 1.015 && hit.z >= -.015 && hit.z <= 1.015;
}
