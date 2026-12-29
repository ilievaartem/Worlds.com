import {test,expect} from '@playwright/test';
test.use({launchOptions:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--enable-unsafe-swiftshader','--use-angle=swiftshader']}});
test('opt-in room voice connects two fake microphones and stops on travel',async({browser,baseURL})=>{
  test.setTimeout(80000);
  const clients=await Promise.all([browser.newPage({viewport:{width:980,height:600}}),browser.newPage({viewport:{width:980,height:600}})]);
  try{
    for(const page of clients){
      await page.addInitScript(()=>{
        const connections:RTCPeerConnection[]=[];
        Object.assign(window,{connections,RTCPeerConnection:class extends RTCPeerConnection{
          constructor(options:RTCConfiguration){super(options);connections.push(this)}
        }});
      });
      const ui=(id:string)=>page.getByTestId(id);
      await page.goto(baseURL+'/?play=1');
      await expect(ui('connection-status')).toHaveText('Online');
      await expect(ui('mic')).toHaveCount(0);
      await ui('settings').click();await ui('voice-enable').click();
      await expect(ui('voice-enable')).toHaveAttribute('aria-pressed','true');
      await ui('close-dialog').click();
    }
    const first=clients[0];
    await expect.poll(()=>first.evaluate(()=>(window as any).connections.at(-1)?.connectionState)).toBe('connected');
    const enabled=()=>first.evaluate(()=>(window as any).connections.at(-1)?.getSenders()[0]?.track?.enabled);
    expect(await enabled()).toBe(false);
    await first.bringToFront();await first.keyboard.down('v');await expect.poll(enabled).toBe(true);
    await first.keyboard.up('v');await expect.poll(enabled).toBe(false);
    await first.getByTestId('room-ChatHall').click();await expect(first.getByTestId('mic')).toHaveCount(0);
    await expect.poll(()=>first.evaluate(()=>(window as any).connections.at(-1)?.connectionState)).toBe('closed');
  }finally{await Promise.all(clients.map(page=>page.close()))}
})
