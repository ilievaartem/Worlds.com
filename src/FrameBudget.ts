import type { Vector3 } from 'three';

// Only the WebGL canvas is scaled. Leave chat, prompts and menus at CSS resolution.
export const lowScale = (width:number,height:number) =>
  Math.min(.75, Math.sqrt(800 * 450 / (width * height)));

// Bound catch-up after a stall and keep individual collision checks below 24 units at sprint speed.
export const simulationTime = (elapsed:number) => Math.max(0, Math.min(elapsed, 4/30));
export const movementSteps = (seconds:number) => Math.max(1, Math.ceil(seconds * 30));

// Integrate the exponential approach to target velocity over the whole interval.
// Reuse the requested displacement as the output to avoid allocations per substep.
export function integrateVelocity(velocity:Vector3, delta:Vector3, dt:number){
  if(dt<=0)return;
  const rate=delta.lengthSq()?12:18;
  const blend=-Math.expm1(-rate*dt);
  const oldWeight=blend/rate;
  const {x,y,z}=velocity;
  delta.multiplyScalar(1/dt);
  velocity.lerp(delta,blend);
  delta.multiplyScalar(dt-oldWeight);
  delta.x+=x*oldWeight;
  delta.y+=y*oldWeight;
  delta.z+=z*oldWeight;
  if(velocity.lengthSq()<.25)velocity.setScalar(0);
}
