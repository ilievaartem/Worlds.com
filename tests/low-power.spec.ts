import {test,expect} from '@playwright/test';
import {Vector3} from 'three';
import {integrateVelocity,lowScale,movementSteps,simulationTime} from '../src/FrameBudget';

test('movement is consistent at 10–144 FPS including turns, sprint and release',()=>{
  function travel(fps:number){
    const velocity=new Vector3(),position=new Vector3();
    const dt=simulationTime(1/fps),steps=movementSteps(dt);
    for(const target of [new Vector3(0,0,-350),new Vector3(700,0,0),new Vector3()]){
      for(let i=0;i<fps*steps;i++){
        const delta=target.clone().multiplyScalar(dt/steps);
        integrateVelocity(velocity,delta,dt/steps);
        position.add(delta);
      }
    }
    expect(velocity.length()).toBe(0);
    return position;
  }
  const reference=travel(144);
  expect(reference.x).toBeGreaterThan(670);
  expect(reference.z).toBeCloseTo(-350,1);
  for(const fps of [10,15,20,30,60])expect(travel(fps).distanceTo(reference)).toBeLessThan(.03);
});

test('long pauses cannot replay seconds of movement',()=>{
  const seconds=simulationTime(60);
  expect(movementSteps(seconds)).toBe(4);
  expect(seconds*700/movementSteps(seconds)).toBeLessThan(24);
  expect(simulationTime(-1)).toBe(0);
});

test('Low bounds the WebGL buffer after resizing',async({page})=>{
  test.setTimeout(90000);
  await page.addInitScript(()=>{
    localStorage.setItem('worlds-modern','true');
    localStorage.setItem('worlds-quality','"low"');
  });
  await page.goto('/?play=1');
  const canvas=page.getByTestId('world-canvas');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');
  for(const [width,height] of [[1280,720],[1920,1080],[800,600]]){
    await page.setViewportSize({width,height});
    await expect.poll(()=>canvas.evaluate((el:HTMLCanvasElement)=>el.width*el.height)).toBeLessThanOrEqual(360000);
    await expect.poll(()=>canvas.evaluate((el:HTMLCanvasElement)=>el.width)).toBeGreaterThan(300);
  }
  expect(lowScale(3840,2160)).toBeCloseTo(800/3840);
});
