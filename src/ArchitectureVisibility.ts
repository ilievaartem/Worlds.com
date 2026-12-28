import * as T from 'three';

// Three culls an InstancedMesh as a whole. Compact large static trim batches
// for each camera, keeping one draw per material and the original source order.
export function architectureVisibility(group:T.Object3D){
  const batches=group.children.flatMap(mesh=>{
    if(!(mesh instanceof T.InstancedMesh)||mesh.count<64||!mesh.instanceColor)return [];
    // Preserve full bounds even when the first camera sees no instances.
    mesh.computeBoundingSphere();
    mesh.geometry.computeBoundingSphere();
    const transform=new T.Matrix4();
    const spheres=Array.from({length:mesh.count},(_,i)=>{
      mesh.getMatrixAt(i,transform);
      return mesh.geometry.boundingSphere!.clone().applyMatrix4(transform);
    });
    return [{mesh,spheres,matrices:mesh.instanceMatrix.array.slice(),colors:mesh.instanceColor.array.slice(),
      indices:Int32Array.from(spheres,(_,i)=>i)}];
  });
  if(!batches.length)return;
  const frustum=new T.Frustum(),clip=new T.Matrix4(),previous=new T.Matrix4();
  let initialized=false;
  return (camera:T.Camera)=>{
    group.updateWorldMatrix(true,false);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld);
    if(initialized&&previous.equals(clip))return;
    initialized=true;
    previous.copy(clip);
    frustum.setFromProjectionMatrix(clip);
    for(const {mesh,spheres,matrices,colors,indices} of batches){
      let count=0,dirty=false;
      for(let i=0;i<spheres.length;i++){
        if(!frustum.intersectsSphere(spheres[i]))continue;
        if(indices[count]!==i){
          indices[count]=i;
          for(let k=0;k<16;k++)mesh.instanceMatrix.array[count*16+k]=matrices[i*16+k];
          for(let k=0;k<3;k++)mesh.instanceColor!.array[count*3+k]=colors[i*3+k];
          dirty=true;
        }
        count++;
      }
      mesh.count=count;
      if(dirty){
        mesh.instanceMatrix.needsUpdate=true;
        mesh.instanceColor!.needsUpdate=true;
      }
    }
  };
}
