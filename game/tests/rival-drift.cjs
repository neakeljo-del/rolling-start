// Run with node tests/rival-drift.cjs. Exercise real curves, pack traffic and tyre effects.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');
const THREE = require('three');

// Use the real track spline, gearbox, traffic and collision code. Skip only rendering.
function load(name, imports = {}) {
  const filename = path.join(__dirname, '..', 'src', name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const modules = { three: THREE, ...imports };
  compileFunction(outputText, ['exports', 'require'], { filename })(exports, id => modules[id]);
  return exports;
}
const { SpeedwayTrack } = load('track', { './courseProps': { addCourseProps: () => () => {} } });
SpeedwayTrack.prototype.buildMeshes = () => {};
const physics = load('physics');
const { BodyDamage } = load('bodyDamage');
const {brands}=load('sponsors');
const liveries = load('carMesh', { './sponsors': {brands}, './carPaint': {}, './bodyDamage': { BodyDamage } });
const { AIPackManager } = load('ai', {
  './physics': physics,
  './carMesh': {
    AI_LIVERIES: liveries.AI_LIVERIES,
    createStockCarMesh: () => ({ frontWheels:[new THREE.Group(),new THREE.Group()], setCrash() {}, damage: new BodyDamage(), root: new THREE.Group(), brakeLights: { color: new THREE.Color() } }),
  },
});
const {cairn}=load('cairn',{'./fort':{buildFort:()=>()=>{}}});
const pack=new AIPackManager(new BodyDamage()),player=new physics.PlayerCarPhysics();
const dt=1/120;
const {redrock}=load('redrock',{'./canyon':{buildCanyon:()=>()=>{}}});
const {coast}=load('coast',{'./riviera':{buildRiviera:()=>()=>{}}});
const {harbour}=load('harbour',{'./harbourRamps':load('harbourRamps'),'./harbourScene':{buildHarbour:()=>()=>{}}});
const {RaceEffects}=load('raceEffects');
const effects=new RaceEffects();
assert.equal(new Set(pack.cars.map(c=>c.style)).size,5);
assert.equal(pack.cars.filter(car=>car.style==='drift').length,16);
for (const course of [undefined,cairn,redrock,coast,harbour]) {
  const track=new SpeedwayTrack(course);
  let normal;
  for (const mirror of [false,true]) {
    track.setMirror(mirror);
    effects.reset();
    pack.resetForRollingStart(track);
    player.resetForRollingStart(track,'MT');
    assert(pack.cars.every(c=>!c.slip&&!c.lineSlip&&!c.slideYaw&&!c.slideCooldown));
    const streak=pack.cars.map(()=>0),longest=pack.cars.map(()=>0);
    const lineStreak=pack.cars.map(()=>0),lineLongest=pack.cars.map(()=>0);
    const peak=pack.cars.map(()=>0),duration=pack.cars.map(()=>0);
    const dt=1/120;
    let seen=0,sliding=0,countersteering=0,corrections=0; const nearby=new Set();
    for(let tick=0;tick<track.totalLength/70/dt;tick++) {
      player.speed=85;
      player.totalDistance+=dt*player.speed;
      player.s=track.wrapS(player.totalDistance);
      pack.update(dt,track,player,true);
      for (const c of pack.cars) {
        assert(Number.isFinite(c.slip)&&Math.abs(c.slip)<=.471);
        // The physics line and the visible car unwind at different rates.
        assert(Number.isFinite(c.lineSlip)&&Math.abs(c.lineSlip)<=.471);
        if(c.style==='grip')assert.equal(c.lineSlip,0);
        if(Math.abs(c.lineSlip)>.17)lineLongest[c.id]=Math.max(lineLongest[c.id],++lineStreak[c.id]);
        else lineStreak[c.id]=0;
        if(c.style==='grip')assert.equal(c.slip,0);
        if(Math.abs(c.slip)>.17){
          duration[c.id]++;
          longest[c.id]=Math.max(longest[c.id],++streak[c.id]);
          if(Math.abs(c.slip)>Math.abs(peak[c.id]))peak[c.id]=track.direction*c.slip;
          const gap=track.wrapS(c.s-player.s);
          if(gap>0&&gap<120){seen++; nearby.add(c.id);}
        }else streak[c.id]=0;
      }
      if(tick%3===0) {
        pack.syncVisuals(track);
        for(const c of pack.cars){
          const [left,right]=c.visual.frontWheels.map(w=>w.rotation.y);
          assert.equal(left,right);
          assert(Number.isFinite(left)&&Math.abs(left)<=.47);
          if(!c.slip)assert.equal(left,0);
          if(Math.abs(c.slip)>.17){
            sliding++;
            if(left*c.slip<0)countersteering++;
            if(Math.abs(left+c.slip*.78)>.01)corrections++;
          }
        }
        effects.rivalSlides(dt*3,pack.cars,player,track);
      }
    }
    assert(countersteering>sliding*.95,'Wheels should oppose a sustained slide');
    assert(corrections>sliding*.1,'Missing visible steering corrections');
    const drifters=pack.cars.filter(c=>c.style==='drift');
    const mean=values=>drifters.reduce((sum,c)=>sum+values[c.id]*dt,0)/drifters.length;
    assert(mean(longest)>mean(lineLongest)+.2,'Specialists should hold the slide past the normal unwind');
    console.log(track.course.name,mirror,'drifter mean longest slide',mean(longest).toFixed(3),'total',mean(duration).toFixed(3));
    const count=duration.filter(x=>x>36).length;
    assert(count>=3&&seen>0);
    assert(effects.trails.mesh.visible && effects.smoke.mesh.visible);
    assert(effects.trails.mesh.geometry.attributes.position.array.every(Number.isFinite));
    if(mirror)assert.deepEqual({peak,duration,longest,seen,nearby},normal);
    else normal={peak,duration,longest,seen,nearby};
    console.log(track.course.name,mirror,nearby.size,'ahead',seen,'ticks',count,'drivers above 10 degrees for >0.3s', Math.round(Math.max(...peak.map(Math.abs))*180/Math.PI),'degrees peak');
  }
}

// Interleave two axles on the same ring buffer, then check each patch
// stayed on its own side of the straight and smoke came from both sides.
{
  const track=new SpeedwayTrack();
  const pair=pack.cars.slice(0,2);
  effects.reset();
  pack.resetForRollingStart(track);
  player.s=5;
  for(let step=0;step<18;step++){
    pair.forEach((car,i)=>Object.assign(car,{s:30+step*.65,lateral:i?6:-6,slip:.32,slideYaw:.32}));
    effects.rivalSlides(1/120,pair,player,track);
  }
  const geometry=effects.trails.mesh.geometry;
  const segmentCount=geometry.drawRange.count/12;
  assert(segmentCount>=12);
  const xs=new Set();
  for(let k=0;k<segmentCount;k++){
    const position=geometry.attributes.position;
    const side=Math.sign(position.getX(k*8));
    xs.add(side);
    for(let j=0;j<8;j++)assert(position.getX(k*8+j)*side>3);
  }
  assert.equal(xs.size,2);
  const smoke=effects.smoke;
  assert(smoke.geometry.instanceCount>=4);
  assert(smoke.origin.getX(0)*smoke.origin.getX(2)<0);
  effects.reset();
  assert(!effects.smoke.mesh.visible && !effects.trails.mesh.visible);
}
