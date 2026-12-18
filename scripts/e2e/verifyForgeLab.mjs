import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
const dep=process.env.PLAYWRIGHT_MODULE||'playwright';
const {chromium}=createRequire(import.meta.url)(dep);
const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const base=new URL(process.argv[2]||'http://localhost:4189/');
const browser=await chromium.launch({...(exe?{executablePath:exe}:{}),chromiumSandbox:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const results=[],errors=[],bad=[],external=[];
const record=message=>{results.push(message);console.error('PASS '+message);};
function monitor(page){
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)bad.push(r.status()+' '+r.url());});
  page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==base.origin)external.push(r.url());});
}
try{
 const campaign=await browser.newPage({viewport:{width:920,height:780}});monitor(campaign);
 await campaign.goto(base.href);
 await campaign.getByRole('button',{name:/Open Sandbox, Director/}).click();
 await campaign.getByRole('tab',{name:'Director & Replay',exact:true}).click();
 const link=campaign.getByRole('link',{name:/Forge Observation Lab/});
 assert.equal(await link.getAttribute('href'),'./forgelab.html');
 assert.equal(await link.getAttribute('target'),'_blank');
 const [opened]=await Promise.all([campaign.waitForEvent('popup'),link.click()]);
 monitor(opened);
 await opened.waitForSelector('#scene canvas');
 assert.equal(new URL(opened.url()).pathname,new URL('forgelab.html',base).pathname);
 await opened.close();
 assert.equal(new URL(campaign.url()).pathname,base.pathname);
 await campaign.close();
 record('campaign Tools → Director opens native lab separately');

 const page=await browser.newPage({viewport:{width:390,height:820},reducedMotion:'reduce'});
 monitor(page);
 const status=page.locator('#status');
 const wait=(pattern)=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('#status').textContent),pattern,{timeout:12000});
 const nav=(name)=>page.getByRole('navigation',{name:'Forge exhibits'}).getByRole('button',{name,exact:true});
 const shot=()=>page.locator('#scene canvas').screenshot({timeout:15000});
 const click=(name)=>page.getByRole('button',{name,exact:true}).click();
 const view=async(name,readout)=>{await nav(name).click();await wait(readout);};
 const downloadJson=async(name)=>{
   const [file]=await Promise.all([page.waitForEvent('download'),click(name)]);
   return JSON.parse(await fs.readFile(await file.path(),'utf8'));
 };
 await page.goto(new URL('forgelab.html#10-04',base).href);
 await wait('Shutter blocks');
 const closed=await shot();
 for(let i=0;i<5;i++)await click('Step forward');
 await wait('visitor z 0.46 m · crossings 0');
 await click('Toggle shutter');
 await wait('Gate open');
 await click('Step forward');
 await wait('Far side reached · visitor z -0.69 m · crossings 1');
 assert.notDeepEqual(closed,await shot());
 record('10-04 original GLB renders; shutter stops approach, opens, and crossing increments');

 await view('Fleet silhouettes','11 m long');
 const skiff=await shot();
 await page.getByLabel('Specimen').selectOption('4');await wait('280 m long');
 assert.notDeepEqual(skiff,await shot());
 await page.getByLabel('Scale').selectOption('1');await wait('True scale');
 record('50-21 matched specimens and original 5-ship true-scale lineup');

 await view('Cinematic beacon','Standby · steady indicator');
 const idle=await shot();
 await page.getByLabel('Signal').selectOption('1');await wait('Transmit · steady indicator');
 await page.getByLabel('Signal').selectOption('2');await wait('Signal lost · steady indicator');
 assert.notDeepEqual(idle,await shot());
 assert.equal(await page.getByLabel('Enable slow pulse').isDisabled(),true);
 record('50-22 three relay states, reduced motion defeats pulse');

 await view('Archive cutaway','Shell lifted 0%');
 const whole=await shot();
 await page.getByLabel('Lift shell').evaluate(el=>{el.value='0.72';el.dispatchEvent(new Event('input'));});await wait('Shell lifted 72%');
 await page.getByLabel('Hide shell').check();await wait('Interior only · core fixed');
 assert.notDeepEqual(whole,await shot());
 record('50-23 original shell moves and hides independently');

 await view('Transfer starport','Arrival.*cargo shown');
 const crates=await shot();
 await page.getByLabel('Show cargo').uncheck();await wait('cargo hidden');
 assert.notDeepEqual(crates,await shot());
 await page.getByLabel('Camera').selectOption('1');await wait('Cargo detail');
 record('50-24 cargo visibility changes actual pixels; close and wide shot');

 await view('Six-shot board','Arrival');
 for(let i=1;i<6;i++){await page.getByRole('combobox',{name:'Shot',exact:true}).selectOption(String(i));await wait((i+1)+' / 6');}
 const cameras=await downloadJson('Export camera JSON');
 assert.equal(cameras.shots.length,6);assert.equal(cameras.canon,false);
 assert.ok(cameras.shots.every(r=>r.viewMatrix.length===4&&r.viewMatrix.flat().every(Number.isFinite)));
 assert.deepEqual(cameras.shots.map(x=>x.cutAtMs),[0,1600,3200,4800,6400,8000]);
 record('50-25 six native camera views and a parsed real matrix download');

 await view('Three lighting looks','Inspection · fixed Arrival camera');
 const daylight=await shot();
 await page.getByRole('combobox',{name:'Look',exact:true}).selectOption('1');await wait('Sodium dusk · fixed Arrival camera');
 assert.notDeepEqual(daylight,await shot());
 await page.getByRole('combobox',{name:'Look',exact:true}).selectOption('2');await wait('Blue hour · fixed Arrival camera');
 await page.getByLabel('Compare all three').check();await wait('Inspection / Sodium dusk / Blue hour · fixed Arrival camera');
 const lights=await downloadJson('Export light JSON');
 assert.equal(lights.looks.length,3);assert.equal(lights.camera.fov,42);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 record('50-26 three light rigs on fixed camera, parsed real lighting download, no mobile overflow');
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);assert.deepEqual(external,[]);

 const denied=await browser.newPage({viewport:{width:390,height:820}});monitor(denied);
 await denied.route('**/assets/forge/research-gate.glb',r=>r.fulfill({status:200,contentType:'model/gltf-binary',body:'wrong bytes'}));
 await denied.goto(new URL('forgelab.html',base).href);
 await denied.waitForSelector('#status.error');
 assert.match(await denied.locator('#status').textContent(),/Byte length differs/);
 assert.equal(await denied.getByRole('button',{name:'Step forward'}).count(),0);
 record('invalid fixture refuses rendering and does not expose traversal');
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({chromium:browser.version(),localServer:true,mobileViewport:390,results,exceptions:errors,badRequests:bad,externalRequests:external,physicalDevice:false},null,2));
}finally {await browser.close();}
