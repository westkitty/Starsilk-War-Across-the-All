import * as THREE from 'three';
import manifest from '../../FORGE_LAB_ASSETS.json';
import { loadForgeFixture, type ForgeFixture } from '../assets/assetLoader';
import { advanceGate, fromZUp, gallery, gateClear, initialGate, looks, moveVisitor, shipLengths, shipNames, shots, toggleGate, type ExhibitId } from './contract';
import './forge.css';

const el = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing workshop interface: ' + id);
  return node as T;
};
const sceneHost = el('scene'), status = el('status'), controls = el('controls'), files = el('files'), nav = el('exhibits');
const assets = new Map(manifest.assets.filter(item => item.category === 'forge-glb').map(item => [item.runtimeUri.split('/').at(-1)!, item]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const palette = [
  { name: 'Standby', color: '#62c2ff' },
  { name: 'Transmit', color: '#70f4bc' },
  { name: 'Signal lost', color: '#ffb373' },
] as const;
const models = {
  gate: ['research-gate.glb'],
  fleet: ['ship0.glb','ship1.glb','ship2.glb','ship3.glb','ship4.glb','fleet.glb'],
  relay: ['relay.glb'],
  pod: ['pod-shell.glb','pod-interior.glb'],
  port: ['port.glb'],
  board: ['port.glb'],
  light: ['port.glb'],
} as const;
const presents: Record<string, string> = {
  'port.glb':'Whole port GLB','port-gantry.glb':'Gantry GLB','port-crates.glb':'Crates GLB','pod.glb':'Whole pod GLB',
  'pod-shell.glb':'Shell GLB','pod-interior.glb':'Interior GLB','fleet.glb':'True-scale GLB',
};
function say(text: string, failed = false): void {
  if (status.textContent !== text) status.textContent = text;
  status.classList.toggle('error', failed);
}
function btn(label: string, action: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = () => action(b);
  controls.append(b);
  return b;
}
function pick(label: string, values: readonly string[], f: (i: number) => void): HTMLSelectElement {
  const wrap = document.createElement('label');
  wrap.append(label);
  const select = document.createElement('select');
  select.setAttribute('aria-label',label);
  for (const [i, label] of values.entries()) select.add(new Option(label, String(i)));
  select.onchange = () => f(Number(select.value));
  wrap.append(select);
  controls.append(wrap);
  return select;
}
function toggle(label: string, value: boolean, f: (v: boolean) => void): HTMLInputElement {
  const wrap = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = value;
  input.onchange = () => f(input.checked);
  wrap.append(input, label);
  controls.append(wrap);
  return input;
}
function range(label: string, max: number, fun: (n: number) => void): void {
  const wrap = document.createElement('label');
  const bar = document.createElement('input');
  bar.type = 'range'; bar.min = '0'; bar.max = String(max); bar.step = '0.01'; bar.value = '0';
  bar.oninput = () => fun(Number(bar.value));
  wrap.append(label, bar);
  controls.append(wrap);
}
function exportDocument(filename: string, documentObject: unknown): void {
  const blob = new Blob([JSON.stringify(documentObject, null, 2) + '\n'], {type:'application/json'});
  const uri = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = uri; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(uri), 2000);
}
function sourceLinks(names: readonly string[]): void {
  files.replaceChildren();
  for (const entry of names) {
    if (!assets.has(entry)) continue;
    const a = document.createElement('a');
    a.href = new URL('./assets/forge/' + entry, document.baseURI).href;
    a.download = entry;
    a.textContent = presents[entry] ?? (entry.startsWith('ship') ? shipNames[Number(entry.at(4))] + ' GLB' : entry);
    files.append(a);
  }
}
const requested = (): ExhibitId =>
  gallery.find(x => x.id === location.hash.slice(1) || x.code === location.hash.slice(1))?.id ?? 'gate';

function initialize(): void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({antialias: true, alpha: false, preserveDrawingBuffer: false});
  } catch {
    const failure = document.createElement('p');
    failure.textContent = 'WebGL could not start on this device. Original files remain available below.';
    sceneHost.append(failure);
    function fallback(id: ExhibitId): void {
      describe(id); sourceLinks(models[id]); say('3D rendering is unavailable. No fixture has been rendered.', true);
    }
    bindTabs(fallback); fallback(requested()); return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.domElement.setAttribute('aria-label', 'WebGL asset scene');
  sceneHost.append(renderer.domElement);
  const scene = new THREE.Scene();
  const world = new THREE.Group();
  scene.add(world);
  const camera = new THREE.PerspectiveCamera(43, 1, .03, 1800);
  const key = new THREE.DirectionalLight('#ffffff', 2.1);
  const hemi = new THREE.HemisphereLight('#c6e9ff', '#29415b', .58);
  const edge = new THREE.DirectionalLight('#417da8', .47);
  edge.position.set(-4,2,-4);
  scene.add(hemi,key,edge);
  const floor = new THREE.GridHelper(20,20, '#3f6680', '#213d55'); floor.position.y = -.7; scene.add(floor);
  const indicator = new THREE.Mesh(new THREE.CapsuleGeometry(.18,.33,4,12),new THREE.MeshStandardMaterial({color:'#82f7ed',emissive:'#27adad',emissiveIntensity:.8}));
  indicator.visible = false;
  scene.add(indicator);
  const pool = new Map<string, Promise<ForgeFixture>>();
  const ctl = new AbortController();
  let current: ExhibitId = 'gate', loaded: ForgeFixture[] = [], selectToken = 0, stopped = false, lost = false;
  let width = 1,height = 1, frame = 0, last = 0;
  let gate = initialGate(), ship = 0, inScale = false, spinning = false, spin = 0, gateLeft: THREE.Object3D | undefined,
      gateRight: THREE.Object3D | undefined, signal: THREE.Mesh | undefined, relay = 0, pulse = false, peel = 0,
      hideShell = false, cargo = true, shot = 0, cutting = false, reelStart = 0, look = 0;
  let routeLabel = '';
  let compareLooks = false;
  let moveTime = 0, moved = 0, direction = 0;

  function lookPreset(id: number): void {
    const p = looks[id];
    scene.background = new THREE.Color(p.sky);
    key.color.set(p.key); key.intensity = p.intensity; key.position.set(...fromZUp(p.direction)).multiplyScalar(8);
    hemi.intensity = p.ambient;
  }
  function orient(eye: readonly [number, number, number], at: readonly [number, number, number], fov: number): void {
    camera.position.set(...eye); camera.fov = fov; camera.aspect = width / Math.max(1,height);
    camera.lookAt(...at); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  function publishedShot(i: number): void {
    const s = shots[i];
    orient(fromZUp(s.eye), fromZUp(s.at), s.fov);
  }
  function acquire(name: string): Promise<ForgeFixture> {
    const existing = pool.get(name);
    if (existing) return existing;
    const record = assets.get(name);
    if (!record?.fileBytes) return Promise.reject(new Error('Missing verified fixture manifest entry: ' + name));
    const result = loadForgeFixture(name, record.fileBytes, ctl.signal).catch(error => {
      pool.delete(name);
      throw error;
    });
    pool.set(name,result);
    return result;
  }
  function viewText(text: string): void {
    const count = loaded.filter(o => o.root.visible).reduce((n,o)=>n+o.meshCount,0);
    say(text + ' · ' + count + ' source meshes');
  }
  function gateText(): string {
    return gateClear(gate) ? (gate.z < 0 ? 'Far side reached' : 'Gate open · route clear')
      : gate.target ? 'Opening · collision remains active' : 'Shutter blocks the route';
  }
  function request(): void {
    if (!frame && !stopped && !lost) frame = requestAnimationFrame(draw);
  }
  function animateMove(delta: number): void {
    const next = moveVisitor(gate, delta);
    if (next.z === gate.z) { routeLabel = gateText(); request(); return; }
    routeLabel = '';
    if (reduce.matches) { gate = next; request(); return; }
    direction = Math.sign(delta); moveTime = Math.abs(next.z - gate.z);
    moved = 0;
    request();
  }
  function interact(): void {
    if (current !== 'gate' || !loaded.length) return;
    const next = toggleGate(gate);
    if (next === gate) routeLabel = 'Stand clear before closing';
    else { routeLabel = ''; gate = next; if (reduce.matches) gate = { ...gate, openness: gate.target }; }
    request();
  }
  function renderGate(dt: number): void {
    const wasClear = gateClear(gate);
    gate = advanceGate(gate, dt);
    if (moveTime > moved) {
      const step = Math.min(moveTime - moved, dt * 3.2);
      const next = moveVisitor(gate, step * direction);
      if (next.z === gate.z && step > 0) moveTime = 0;
      else moved += step;
      gate = next;
    }
    if (wasClear !== gateClear(gate)) routeLabel = '';
    if (gateLeft) gateLeft.position.x = -1.54 * gate.openness;
    if (gateRight) gateRight.position.x = 1.54 * gate.openness;
    indicator.position.set(0,.42,gate.z);
    indicator.visible = true;
    orient([7.25,7.1,9.5],[0,1.22,0],41);
    viewText((routeLabel || gateText()) + ' · visitor z ' + gate.z.toFixed(2) + ' m · crossings ' + gate.crossings);
  }
  function draw(t: number): void {
    frame = 0;
    const dt = last ? Math.min(.05, (t - last) / 1000) : .016;
    last = t;
    indicator.visible = false;
    lookPreset(current === 'light' ? look : 0);
    floor.visible = !['gate','port','board','light'].includes(current);
    floor.position.y = current === 'fleet' && inScale ? -19 : -.7;
    if (current === 'gate' && loaded.length) renderGate(dt);
    if (current === 'fleet' && loaded.length) {
      if (spinning && !reduce.matches) spin = (spin + dt*.55)%(Math.PI*2);
      const only = inScale ? 5 : ship;
      loaded.forEach((o,i) => {
        o.root.visible = i===only;
        o.root.rotation.x = -Math.PI/2;
        o.root.rotation.z = i === ship && !inScale ? spin : 0;
        o.root.scale.setScalar(inScale ? 1 : 5.2 / shipLengths[Math.min(i,4)]);
      });
      orient(inScale ? [285,295,510] : [6.3,4.7,8.4], [0,0,0], inScale ? 50 : 40);
      viewText(inScale ? 'True scale · 11 to 280 m · all five specimens' : shipNames[ship] + ' · ' + shipLengths[ship] + ' m long · matched framing');
    }
    if (current === 'relay' && signal) {
      const p = palette[relay];
      const mat = signal.material as THREE.MeshStandardMaterial;
      mat.color.set(p.color);
      mat.emissive.set(p.color);
      mat.emissiveIntensity = pulse && relay===1 && !reduce.matches ? .47 + .25 * Math.sin(t/550) : .55;
      orient([5,4.1,7],[0,.65,0],35);
      viewText(p.name + (pulse && relay===1 && !reduce.matches ? ' · slow color intensity pulse' : ' · steady indicator'));
    }
    if (current === 'pod' && loaded.length) {
      const shell=loaded[0].root;
      shell.visible=!hideShell; shell.position.y = peel * 2;
      orient([4.5,3.4,6.5],[0,.55,0],36);
      viewText(hideShell ? 'Interior only · core fixed in place' : 'Shell lifted ' + Math.round(peel*100) + '% · core fixed in place');
    }
    if ((current==='port'||current==='board'||current==='light') && loaded.length) {
      loaded[0].root.traverse(object => { if (/^cargo(?:_|\s|$)/i.test(object.name)) object.visible = current !== 'port' || cargo; });
      if (current==='board' && cutting && !reduce.matches) {
        shot = Math.floor((t-reelStart)/1600)%shots.length;
        shotSelector!.value = String(shot);
      }
      publishedShot(current === 'light' ? 0 : shot);
      viewText(current === 'light' ? (compareLooks ? looks.map(p=>p.name).join(' / ') : looks[look].name) + ' · fixed Arrival camera' :
        (shot+1)+' / '+shots.length+' · '+shots[shot].name+' · '+shots[shot].fov+'° vertical lens' + (current==='port' ? (cargo?' · cargo shown':' · cargo hidden') : ''));
    }
    if (current === 'light' && compareLooks && loaded.length) {
      renderer.setScissorTest(true);
      for (let i=0;i<looks.length;i++) {
        const left=Math.floor(width*i/looks.length), right=Math.floor(width*(i+1)/looks.length);
        renderer.setViewport(left,0,right-left,height);
        renderer.setScissor(left,0,right-left,height);
        lookPreset(i);
        camera.aspect=(right-left)/height;
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,width,height);
    } else renderer.render(scene,camera);
    if ((current==='gate' && loaded.length && (gate.openness!==gate.target || moveTime > moved)) ||
        (current==='fleet' && spinning && !reduce.matches) ||
        (current==='relay' && relay===1 && pulse && !reduce.matches) ||
        (current==='board' && cutting && !reduce.matches)) request();
    else last = 0;
  }

  let shotSelector: HTMLSelectElement | undefined;
  function setup(id: ExhibitId): void {
    controls.replaceChildren();
    if (id === 'gate') {
      btn('Toggle shutter',interact);
      btn('Step forward',()=>animateMove(-1.15));
      btn('Step back',()=>animateMove(1.15));
      btn('Reset test',()=>{gate=initialGate();routeLabel='';moveTime=moved=0;request();});
    }
    if (id === 'fleet') {
      const size = pick('Scale',['Matched silhouette','True-scale lineup'],i=>{inScale=i===1;choose.disabled=inScale;request();});
      const choose = pick('Specimen',shipNames,i=>{ship=i;spin=0;request();});
      range('Turntable',Math.PI*2,v=>{spin=v;spinning=false;fly.setAttribute('aria-pressed','false');request();});
      const fly = btn('Rotate selection',b=>{spinning=!spinning;b.setAttribute('aria-pressed',String(spinning));request();});
      fly.setAttribute('aria-pressed','false');
      const initial=()=>{const reduced=reduce.matches;size.disabled=false;fly.disabled=reduced;};
      initial();
    }
    if (id === 'relay') {
      pick('Signal',palette.map(o=>o.name),i=>{relay=i;request();});
      const box=toggle('Enable slow pulse',false,v=>{pulse=v;request();});
      box.disabled=reduce.matches;
    }
    if (id === 'pod') {
      range('Lift shell',1,v=>{peel=v;request();});
      toggle('Hide shell',false,v=>{hideShell=v;request();});
    }
    if (id === 'port') {
      pick('Camera',['Wide approach','Cargo close-up'],i=>{shot=i?3:0;request();});
      toggle('Show cargo',true,v=>{cargo=v;request();});
    }
    if (id === 'board') {
      shotSelector=pick('Shot',shots.map(s=>s.name),i=>{cutting=false;reel.setAttribute('aria-pressed','false');shot=i;request();});
      const reel=btn('Play cuts',b=>{cutting=!cutting;reelStart=performance.now()-shot*1600;b.setAttribute('aria-pressed',String(cutting));request();});
      reel.setAttribute('aria-pressed','false');reel.disabled=reduce.matches;
      btn('Export camera JSON',()=>{
        const d=shots.map((s,i)=>{
          const eye=fromZUp(s.eye), target=fromZUp(s.at);
          const v=new THREE.PerspectiveCamera(s.fov,1,.03,1800);
          v.position.set(...eye);v.lookAt(...target);v.updateMatrixWorld();
          const m=v.matrixWorldInverse.elements;
          return {shot:s.name,cutAtMs:i*1600,eye,target,verticalFov:s.fov,
            viewMatrix:Array.from({length:4},(_,row)=>Array.from({length:4},(_,col)=>m[col*4+row]))};
        });
        exportDocument('starsilk-forge-50-25-camera-board.json',{canon:false,coordinateSystem:'right-handed Y-up, metres',matrixOrder:'row-major view matrix',shots:d});
      });
    }
    if (id === 'light') {
      pick('Look',looks.map(p=>p.name),i=>{look=i;request();});
      toggle('Compare all three',compareLooks,v=>{compareLooks=v;request();});
      btn('Export light JSON',()=>exportDocument('starsilk-forge-50-26-lighting.json',{
        canon:false,camera:{position:fromZUp(shots[0].eye),target:fromZUp(shots[0].at),fov:shots[0].fov},
        looks:looks.map(o=>({...o,direction:fromZUp(o.direction)})),
      }));
    }
  }
  const resize = new ResizeObserver(() => {
    width=Math.max(1,sceneHost.clientWidth);height=Math.max(1,sceneHost.clientHeight);
    renderer.setSize(width,height,false);request();
  });
  resize.observe(sceneHost);
  renderer.domElement.tabIndex=0;
  renderer.domElement.addEventListener('keydown',event=>{
    if(current!=='gate'||!loaded.length)return;
    if(event.key==='ArrowUp'||event.key==='w'){event.preventDefault();animateMove(-1.15);}
    if(event.key==='ArrowDown'||event.key==='s'){event.preventDefault();animateMove(1.15);}
    if(event.key.toLowerCase()==='e'&&!event.repeat){event.preventDefault();interact();}
  });
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;say('WebGL context paused. Source downloads are still available.',true);});
  renderer.domElement.addEventListener('webglcontextrestored',()=>{lost=false;request();});
  const reductionChange=()=>{if(reduce.matches){
    spinning=cutting=pulse=false;
    gate={...gate,openness:gate.target};
  }setup(current);request();};
  reduce.addEventListener('change',reductionChange);
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    stopped=true;
    ctl.abort();
    cancelAnimationFrame(frame);resize.disconnect();reduce.removeEventListener('change',reductionChange);
    for(const entry of pool.values())void entry.then(o=>o.release(),()=>{});
    indicator.geometry.dispose();indicator.material.dispose();floor.geometry.dispose();floor.material.dispose();renderer.dispose();
  });

  async function select(id: ExhibitId): Promise<void> {
    const token=++selectToken;
    current=id;loaded=[];world.clear();
    gate=initialGate();moveTime=moved=0;direction=0;routeLabel='';
    gateLeft=gateRight=undefined;signal=undefined;
    ship=0;inScale=spinning=false;spin=0;relay=0;pulse=false;peel=0;hideShell=false;cargo=true;shot=look=0;cutting=compareLooks=false;
    describe(id);
    controls.replaceChildren();
    const extras=id==='port'?['port-gantry.glb','port-crates.glb']:id==='pod'?['pod.glb']:[];
    sourceLinks([...models[id],...extras]);
    say('Loading verified workshop GLBs…');
    orient([5,4,8],[0,0,0],43);request();
    try{
      const acquired=await Promise.all(models[id].map(acquire));
      if(token!==selectToken||stopped)return;
      if(id==='gate'){
        gateLeft=acquired[0].root.getObjectByName('LeftLeaf');
        gateRight=acquired[0].root.getObjectByName('RightLeaf');
        if(!gateLeft||!gateRight)throw Error('Gate shutters are missing from its authored model.');
      }
      if(id==='relay'){
        const source=acquired[0].root.getObjectByName('signal');
        if(!(source instanceof THREE.Mesh))throw Error('Signal mesh is missing from its authored relay.');
        signal=source;
      }
      loaded=acquired;
      loaded.forEach(({root})=>{
        root.visible=true;
        root.position.set(0,0,0);root.rotation.set(id==='gate'?0:-Math.PI/2,0,0);root.scale.setScalar(1);
        world.add(root);
      });
      // The port GLB is deliberately shared across three native exhibits.
      // Reset the original cargo visibility before any view-specific filtering.
      loaded.forEach(o=>o.root.traverse(node=>{if(/^cargo(?:_|\s|$)/i.test(node.name))node.visible=true;}));
      setup(id);
      request();
    }catch(error){
      if(token===selectToken&&!stopped){world.clear();loaded=[];say(error instanceof Error?error.message:'Unable to decode the current fixture.',true);request();}
    }
  }
  bindTabs(id=>{void select(id);});void select(requested());
}
function describe(id: ExhibitId): void {
  const row=gallery.find(g=>g.id===id)!;
  el('current-title').textContent=row.title;el('code').textContent='NONCANONICAL STUDY · '+row.code;
  el('description').textContent=row.summary;
  for(const item of nav.querySelectorAll<HTMLButtonElement>('button'))item.setAttribute('aria-pressed',String(item.dataset.exhibit===id));
}
function bindTabs(select: (id: ExhibitId) => void): void {
  for(const row of gallery){
    const b=document.createElement('button');b.type='button';b.dataset.exhibit=row.id;b.textContent=row.title;
    b.onclick=()=>{history.replaceState(null,'','#'+row.id);select(row.id);};nav.append(b);
  }
  window.addEventListener('hashchange',()=>select(requested()));
}
initialize();
