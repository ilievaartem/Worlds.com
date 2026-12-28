import {test,expect} from '@playwright/test';
import * as T from 'three';
import {architectureVisibility} from '../src/ArchitectureVisibility';

test('Low culls individual instances without losing their colors across camera passes',()=>{
  const group=new T.Group();
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),100);
  group.add(mesh);
  for(let i=0;i<100;i++){
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,i%2?10:-10));
    mesh.setColorAt(i,new T.Color(i/100,0,0));
  }
  const update=architectureVisibility(group)!;
  const camera=new T.PerspectiveCamera(60,1,.1,100);
  const check=(angle:number,first:number)=>{
    camera.rotation.y=angle;
    camera.updateMatrixWorld();
    update(camera);
    expect(mesh.count).toBe(50);
    const color=new T.Color(),matrix=new T.Matrix4();
    for(let i=0;i<50;i++){
      mesh.getColorAt(i,color);
      mesh.getMatrixAt(i,matrix);
      expect(color.r).toBeCloseTo((2*i+first)/100);
      expect(matrix.elements[14]).toBe(first?10:-10);
    }
    const version=mesh.instanceMatrix.version;
    update(camera);
    expect(mesh.instanceMatrix.version).toBe(version);
  };
  camera.rotation.y=Math.PI/2;
  camera.updateMatrixWorld();
  update(camera);
  expect(mesh.count).toBe(0);
  check(0,0);
  check(Math.PI,1);
  check(0,0);
  camera.position.z=30;
  camera.updateMatrixWorld();
  update(camera);
  expect(mesh.count).toBe(100);
  group.position.x=100;
  update(camera);
  expect(mesh.count).toBe(0);
});

test('small batches keep the native rendering path',()=>{
  expect(architectureVisibility(new T.Group())).toBeUndefined();
});
