// Measure CPU spacing and natural pace order. MIRROR=1 also checks reflected races.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');
const THREE = require('three');

// Use the real track spline, gearbox, traffic and collision code. Skip only rendering.
function load(name, imports = {}) {
  const filename = path.join(process.argv[2] || path.join(__dirname, '..'), 'src', name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const modules = { three: THREE, ...imports };
  compileFunction(outputText, ['exports', 'require'], { filename })(exports, id => modules[id]);
  return exports;
}
const { SpeedwayTrack,bluewater } = load('track', { './courseProps': { addCourseProps: () => () => {} } });
SpeedwayTrack.prototype.buildMeshes = () => {};
const physics = load('physics');
const { BodyDamage } = load('bodyDamage');
const {brands}=load('sponsors');
const liveries = load('carMesh', { './sponsors': {brands}, './carPaint': {}, './bodyDamage': { BodyDamage } });
const { AIPackManager } = load('ai', {
  './physics': physics,
  './carMesh': {
    AI_LIVERIES: liveries.AI_LIVERIES,
    createStockCarMesh: () => ({ setCrash() {}, damage: new BodyDamage(), root: new THREE.Group(), brakeLights: { color: new THREE.Color() } }),
  },
});
const {coast}=load('coast',{'./riviera':{buildRiviera:()=>()=>{}}});
const {cairn}=load('cairn',{'./fort':{buildFort:()=>()=>{}}});
const {redrock}=load('redrock',{'./canyon':{buildCanyon:()=>()=>{}}});
const {harbour}=load('harbour',{'./harbourRamps':load('harbourRamps'),'./harbourScene':{buildHarbour:()=>()=>{}}});
const {Attract}=load('attract');
const {creditShots}=load('endCredits',{'./credits':load('credits')});
const courses=[bluewater,cairn,redrock,coast,harbour];
const shots=creditShots(courses);
assert.deepEqual(shots.filter(s=>s.heading).map(s=>s.heading),['Course music']);
assert.deepEqual(shots[1].rows.map(r=>r.role),courses.map(c=>c.name));
assert.deepEqual(shots[1].rows.map(r=>r.name),['Full Throttle','Skybound','Burn the Sky','Départ Lancé','Neon Empire']);
assert.deepEqual(shots.map(s=>!!s.logo),[true,false,false,false,false,true]);
assert.equal(shots.reduce((n,s)=>n+s.seconds,0),32.5);
function checkCredits(track,pack,demo){
 if(!track.harbour)return;
 const camera=new THREE.PerspectiveCamera();
 const point=new THREE.Vector3();
 for(const shot of shots){
  if(shot.start!==undefined)demo.start(track,pack,shot.start);
  let peak=0,exit=0;
  for(let i=0;i<=shot.seconds*120;i++){
   if(i)demo.step(1/120,track,pack);
   if(i%6)continue;
   pack.syncVisuals(track);
   for(const portrait of [false,true])for(const reduced of [false,true]){
    const w=portrait?390:1600,h=portrait?844:900,split=shot.rows.length>1;
    camera.setViewOffset(w,h,split&&!portrait?-w*.24:0,split&&portrait?h*.33:0,w,h);
    const subject=demo.frame(camera,track,pack,reduced,shot,i/120);
    exit=Math.abs(subject.slip);
    peak=Math.max(peak,exit);
    camera.updateMatrixWorld();
    point.copy(subject.visual.root.position).project(camera);
    const x=(point.x+1)/2,y=(1-point.y)/2;
    assert(Math.abs(point.z)<1 && Math.abs(x-(split&&!portrait ? .74 : .5))<.15 &&
      Math.abs(y-(split&&portrait ? .17 : .5))<.12,'Credits framing '+[shot.driver,shot.view,x,y]);
   }
  }
  assert(peak>.2&&exit<.11,'Credits drift '+[shot.driver,shot.view,peak,exit]);
 }
}
function checkDemo(track,pack,player){
 const camera=new THREE.PerspectiveCamera(60,16/9,.3,1800);
 const demo=new Attract(player);
 for(const mirror of [false,true]){
  track.setMirror(mirror);
  demo.start(track,pack);
  let passes=0,peakSlip=0;
  for(let i=0;i<1440;i++){
   const before=pack.cars.map(c=>c.totalDistance);
   demo.step(1/120,track,pack);
   if(i%8===0)pack.syncVisuals(track);
   const subject=demo.frame(camera,track,pack,false);
   peakSlip=Math.max(peakSlip,Math.abs(subject.slip));
   // Sample just before the cut, while the outgoing car is still in frame.
   if((i+1)%480===479){
    const label=track.course.id+' shot '+Math.ceil((i+1)/480);
    assert(peakSlip>.2,label+' missing drift');
    assert(Math.abs(subject.slip)<.06,label+' cut before recovery');
    peakSlip=0;
   }
   for(const other of pack.cars){
    if(before[subject.id]<before[other.id]&&subject.totalDistance>=other.totalDistance&&
       Math.abs(subject.lateral-other.lateral)<8&&subject.speed-other.speed>2)passes++;
   }
   if(i%8===0){
    camera.updateMatrixWorld();
    const pos=subject.visual.root.position.clone().project(camera);
    assert(Math.abs(pos.x)<1&&Math.abs(pos.y)<1&&Math.abs(pos.z)<1,'Demo framing '+track.course.id);
   }
  }
  assert(passes>0,'No featured pass on '+track.course.id);
  checkCredits(track,pack,demo);
  console.log('Attract',track.course.id,mirror?'mirror':'standard',passes,'featured passes');
 }
}
const names=liveries.AI_LIVERIES.map(l=>l.sponsor);
console.log(names.join(' '));
for(const course of [undefined,cairn,redrock,coast,harbour]){
 const t=new SpeedwayTrack(course);
 if(process.env.STAGE && t.course.id!==process.env.STAGE)continue;
 const pack=new AIPackManager(new BodyDamage()),player=new physics.PlayerCarPhysics();
 checkDemo(t,pack,player);
 if(process.env.DEMO_ONLY)continue;
 function run(mode,seed,mirror){
  t.setMirror(mirror);
  pack.resetForRollingStart(t,seed,physics.GRID_DISTANCE);
  player.resetForRollingStart(t,mode,physics.GRID_DISTANCE);
  const hz=Number(process.env.HZ||120),dt=1/hz;
  for(let j=0;j<hz*5;j++){
    player.update(dt,{throttle:true,selectedGear:4},t,true,0);
    pack.update(dt,t,player,false);
  }
  // Run the full field without a player interfering with overtakes.
  player.lateral=1000;
  let n=0,close=0,train=0,gap=0;
  const spans=[0,0,0,0],end=t.totalLength*t.course.laps;
  let order;
  for(let tick=0;tick<400*hz;tick++){
    pack.update(dt,t,player,true);
    if(tick%hz)continue;
    order=pack.cars.slice().sort((a,b)=>b.totalDistance-a.totalDistance);
    const d=order.map(c=>c.totalDistance);
    if(tick>=10){
      n++;
      let biggest=1,run=1;
      for(let j=1;j<39;j++){
        const g=d[j-1]-d[j];
        if(g<6)close++;
        run=g<12?run+1:1;
        biggest=Math.max(run,biggest);
      }
      train+=biggest;
      gap+=d[1]-d[2];
      for(const [j,start] of [0,9,19,29].entries())spans[j]+=d[start]-d[[9,19,29,38][j]];
    }
    if(d[0]>=end)break;
  }
  assert(order[0].totalDistance>=end);
  return {leaders:order.slice(0,5).map(c=>names[c.id]),seconds:n+9,close:+(close/n).toFixed(2),train:+(train/n).toFixed(2),gap:Math.round(gap/n),spans:spans.map(s=>Math.round(s/n)),top:order.slice(0,6).map(c=>Math.round(order[0].totalDistance-c.totalDistance))};
 }
 for(const seed of (process.env.SEEDS||'0').split(',').map(Number))for(const mode of ['AT','MT']){
   const row=run(mode,seed,false);
   console.log(JSON.stringify({stage:t.course.id,seed,mode,...row}));
   if(process.env.MIRROR)assert.deepEqual(run(mode,seed,true),row);
 }
}
