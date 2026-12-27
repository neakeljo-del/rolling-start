// Construct real Three.js geometry, stub canvas paint only. No GPU or browser required.
const assert=require('node:assert/strict'),ts=require('typescript'),T=require('three');
const mock=new Proxy(()=>mock,{get:(_,key)=>key==='measureText'?()=>({width:200}):mock});
global.document={createElement:()=>({getContext:()=>mock})};
global.Path2D=class { addPath(){} ellipse(){} roundRect(){} };
const cache={three:T,'./courseProps':{},'./textures':new Proxy({},{get:()=>()=>new T.Texture()}),
  './landscape':{paintClouds(){},addMountainRanges(){}}};
function load(id) {
  if(cache[id])return cache[id];
  const result=cache[id]={};
  const source=require('fs').readFileSync('src/'+id+'.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('exports','require',js)(result,load);
  return result;
}
cache['./landscape'].addRubber=()=>{};
const {SpeedwayTrack}=load('./track'),{coast}=load('./coast');
const t=new SpeedwayTrack(coast),unit=coast.metresPerUnit;
assert.equal(coast.laps,2);
const root=t.group.getObjectByName('Crescent Bay');
t.updateScenery(.03);
t.group.updateMatrixWorld(true);
const V=T.Vector3;
{
  const mill=root.getObjectByName('Vineyard windmill sails');
  assert(mill?.isMesh);
  for(const mirror of [false,true]){
    t.setMirror(mirror);
    const pivot=mill.getWorldPosition(new V()),start=mill.rotation.x;
    t.updateScenery(0);
    assert.equal(mill.rotation.x,start);
    for(let i=0;i<30;i++)t.updateScenery(1/60);
    assert(Math.abs(mill.rotation.x-start-Math.PI/10)<1e-8);
    assert(mill.getWorldPosition(new V()).distanceTo(pivot)<1e-8);
  }
  t.setMirror(false);
  console.log('Windmill rotation, fixed axle and pause passed in both layouts.');
}
// Sample the street-facing lettering, including the former balcony line.
let casino,logo;
root.traverse(o=>{
  const name=o.material?.map?.name;
  if(name==='Bay sign ★ CASINO ÉTOILE ★')casino=o;
  if(name==='Bay sign CRESCENT BAY')logo=o;
});
assert(casino&&logo);
assert.equal(logo.material.map.image.width/logo.material.map.image.height,35/4);
for(const mirror of [false,true]){
  t.setMirror(mirror);t.group.updateMatrixWorld(true);
  for(const s of [0,100,165]){
    const eye=t.trackToWorld(s,0,2.4);
    for(const x of [-18,0,18])for(const y of [-2,0,2]){
      const direction=casino.localToWorld(new V(x,y,0)).sub(eye).normalize();
      const hit=new T.Raycaster(eye,direction).intersectObject(root,true)[0];
      assert(hit?.object===casino,'obstructed Casino Étoile lettering');
    }
  }
}
t.setMirror(false);t.group.updateMatrixWorld(true);
// Compare every visible ribbon edge with the actual collision envelope.
const ribbons=new Set();
t.group.traverse(o=>{if(o.name==='Bay ribbon')ribbons.add(o.geometry.attributes.position)});
assert.equal(ribbons.size,5);
for(const p of ribbons){
 const stride=p.count/(t.samples.length+1);
 assert([2,4,7].includes(stride));
 for(let i=0;i<t.samples.length;i++){
   const f=t.samples[i];
   const at=j=>Math.abs(new V().fromBufferAttribute(p,i*stride+j).multiplyScalar(unit).sub(f.pos).dot(f.right));
   const road=t.halfWidthAt(f.s),wall=t.wallAt(f.s);
   assert(Math.abs(at(0)-(stride===4?wall:road))<.001);
   if(stride===2)assert(Math.abs(at(1)-wall-.05*unit)<.001);
   if(stride===7)assert(Math.abs(at(6)-road)<.001);
 }
}
assert(t.wallAt(3400*unit)>t.wallAt(4800*unit)&&t.wallAt(400*unit)<t.wallAt(4800*unit));
const pillars=root.getObjectByName('Cistern columns');
assert.equal(pillars.count,coast.hall.rows.length*3);
for(const mirror of [false,true]){
 t.setMirror(mirror);t.group.updateMatrixWorld(true);
 let i=0;
 for(const [s,...xs] of coast.hall.rows){
   const wall=t.wallAt(s*unit)/unit,r=coast.hall.radius;
   const edges=[-wall,...xs,wall];
   const clear=(2*wall-6*r)/4;
   for(let j=0;j<4;j++){
     const left=edges[j]+(j===0?0:r),right=edges[j+1]-(j===3?0:r);
     assert(Math.abs(right-left-clear)<1e-6);
     const mid=(left+right)*.5*unit*t.direction;
     for(const yaw of [-Math.PI/6,Math.PI/6])for(const error of [-2,0,2]){
       assert.equal(t.pillarPush(s*unit,mid+error,yaw,.8),0);
       assert(Math.abs(mid+error)+1.14+2.2*Math.abs(Math.sin(yaw))<wall*unit);
     }
   }
   for(const x of xs){
     const m=new T.Matrix4();pillars.getMatrixAt(i++,m);
     const p=new V().setFromMatrixPosition(m).applyMatrix4(pillars.matrixWorld);
     assert(p.distanceTo(t.trackToWorld(s*unit,x*unit*t.direction))<.002);
     for(const ds of [-.8,.8])for(const angle of [0,.67,-.67,Math.PI]){
       const push=t.pillarPush(s*unit,x*unit*t.direction,angle,ds);
       assert(Math.abs(push)>=coast.hall.radius*unit+1.14);
     }
   }
   for(let j=0;j<4;j++){
     const centre=(edges[j]+edges[j+1])*.5*unit*t.direction;
     assert.equal(t.pillarPush(s*unit,centre,.5,.8),0);
   }
 }
}
t.setMirror(false);t.group.updateMatrixWorld(true);
const bins=new Map();
const key=p=>Math.floor(p.x/40)*1000+Math.floor(p.z/40);
const frames=t.samples.map((f,i)=>{
  const m=new T.Matrix4().makeBasis(f.right,f.up,f.tangent).setPosition(f.pos).invert();
  const k=key(f.pos);
  if(!bins.has(k))bins.set(k,[]);
  bins.get(k).push(i);return m;
});
let faces=0,meshes=0;
const hits=new Map(),tri=new T.Triangle(),local=new T.Triangle(),box=new T.Box3(new V(-15.45*unit,.025,-1.2),new V(15.45*unit,7.6,1.2));
const bounds=new T.Box3(),broad=new T.Box3();
root.traverse(o=>{
 if(!o.isMesh||o.geometry.isInstancedBufferGeometry)return;
 meshes++;
 const g=o.geometry,p=g.attributes.position,m=new T.Matrix4();
 assert(p.array.every(Number.isFinite));
 for(let i=0;i<(o.isInstancedMesh?o.count:1);i++){
   if(o.isInstancedMesh){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld)}else m.copy(o.matrixWorld);
   assert(m.elements.every(Number.isFinite));
   if(o.isInstancedMesh&&g.type==="BoxGeometry")assert(m.getMaxScaleOnAxis()<t.totalLength,"oversized scenery beam");
   const v=Array.from({length:p.count},(_,j)=>new V().fromBufferAttribute(p,j).applyMatrix4(m));
   faces+=(g.index?.count??p.count)/3;
   if(o.material.isShaderMaterial||o===pillars)continue;
   broad.setFromPoints(v).expandByScalar(18*unit);
   const nearby=[];
   for(let x=Math.floor(broad.min.x/40);x<=Math.floor(broad.max.x/40);x++)
    for(let z=Math.floor(broad.min.z/40);z<=Math.floor(broad.max.z/40);z++)
      for(const j of bins.get(x*1000+z)??[])if(broad.containsPoint(t.samples[j].pos))nearby.push(j);
   if(!nearby.length)continue;
   const get=j=>v[g.index?g.index.getX(j):j];
   for(let j=0;j<(g.index?.count??p.count);j+=3){
    tri.set(get(j),get(j+1),get(j+2));
    bounds.setFromPoints([tri.a,tri.b,tri.c]).expandByScalar(18*unit);
    for(const k of nearby){
      const f=t.samples[k];
      if(!bounds.containsPoint(f.pos))continue;
      local.copy(tri);
      for(const a of [local.a,local.b,local.c])a.applyMatrix4(frames[k]);
      box.max.x=t.wallAt(f.s)-.15*unit;box.min.x=-box.max.x;
      if(box.intersectsTriangle(local))hits.set(Math.floor(f.s/10),[g.type,tri.a.toArray().map(Math.round)]);
    }
   }
 }
});
console.log({faces,meshes,length:t.totalLength,hits:[...hits].map(([s,[type,p]])=>s*10+' '+type+' '+p)});
assert.equal(hits.size,0);
for(const mirror of [true,false]){
 t.setMirror(mirror);
 assert.equal(t.direction,mirror?-1:1);
 assert.equal(t.tunnelShade(2750*unit),.48);
 assert.equal(t.tunnelShade(2920*unit),1);
 for(const b of coast.switchbacks)assert.equal(Math.sign(t.sampleAt(b.apex).curvature),(b.right?1:-1)*t.direction);
}
const scene=new T.Scene(), {Daylight}=load('./daylight');
scene.add(t.group);
const light=new Daylight({shadowMap:{},capabilities:{maxTextureSize:2048}},scene,t.group,[]);
require('./ridge-budget.cjs')(t,scene,light,scene.children.find(o=>o.isDirectionalLight),T,assert);
global.document.getElementById=()=>mock;
cache['./buttons']={keycap:()=>''};
const {FinishSequence}=load('./finish');
require('./cairn-camera.cjs')({track:t,physics:load('./physics'),FinishSequence,T,ts,assert});
const track=t,physics=load("./physics");
// Even an edge-of-road or dead-centre finish must clear both arch banks.
for(const mirror of [false,true]){
  t.setMirror(mirror);
  for(const x of [-19.5,-16,-8,-3,0,3,8,16,19.5]){
    const car=new physics.PlayerCarPhysics(), finish=new FinishSequence();
    car.resetForRollingStart(t,'AT',0);
    Object.assign(car,{speed:94,lateral:x,lap:3});
    finish.start(car,'1ST',false,false,true);
    const lens=new T.PerspectiveCamera(60,9/19.5,.3,1800);
    const dt=1/60;
    for(let frame=0;frame<5000&&!finish.complete;frame++){
      const old=car.lateral;
      finish.advance(dt,car,t);
      assert(Math.abs(car.lateral-old)<=12*dt+1e-8,'Abrupt lane change');
      const extent=Math.abs(car.lateral)+1.15+2.5*Math.abs(Math.sin(car.bodyYaw));
      if(car.s>80)assert(extent<=t.halfWidthAt(car.s),'Pavement at '+car.s);
      assert.equal(t.pillarPush(car.s,car.lateral,car.bodyYaw,car.speed*dt),0);
      if(car.s/unit>3286&&car.s/unit<3556){
        finish.frame(lens,car,t,[]);
        const road=t.sampleAt(car.s),eye=lens.position.clone().sub(road.pos);
        const offset=eye.dot(road.right)*Math.sign(car.lateral);
        assert(offset>2 && offset<coast.hall.rows[0][3]*unit-2,'Lens outside aisle');
      }
    }
    assert(finish.complete && car.lap===3);
  }
}
t.setMirror(false);
console.log('Victory lap road, pillar and lens clearance passed for 18 finishes.');
// A scrape on the display side releases the same pooled geometry once per lap.
{
  const oranges=root.getObjectByName('Market oranges'),boards=root.getObjectByName('Citrus crate slats');
  const initial=oranges.instanceMatrix.array.slice(),wood=boards.instanceMatrix.array.slice();
  const station=load('./bayStories').citrusStation*unit;
  for(const mirror of [false,true]){
    t.setMirror(mirror);t.roadside.reset();t.updateScenery(0,station,1);
    const hit=(s,side,gap=0)=>{
      const p=new physics.PlayerCarPhysics();
      p.resetForRollingStart(t,'MT',s);
      p.speed=82;p.lateral=side*t.direction*(t.wallAt(s)-1.12-gap);
      p.lateralVel=side*t.direction*7;
      const ev=p.update(1/120,{throttle:true},t,false,0);
      t.updateScenery(.08,p.s,1);
      return ev.wallHitIntensity;
    };
    assert(hit(station,-1)>0);
    assert(hit(station+18,1)>0);
    assert.equal(hit(station,1,1),0);
    assert.deepEqual(oranges.instanceMatrix.array,initial);
    assert(hit(station,1)>0);
    assert.notDeepEqual(oranges.instanceMatrix.array,initial);
    assert.notDeepEqual(boards.instanceMatrix.array,wood);
    for(let j=0;j<84;j++){
      t.updateScenery(1/60,station+j,1);
      for(const mesh of [oranges,boards])assert(mesh.instanceMatrix.array.every(Number.isFinite));
    }
    assert(!oranges.visible&&!boards.visible);
    hit(station,1);assert(!oranges.visible);
    t.updateScenery(.016,0,2);
    assert(oranges.visible&&boards.visible);
    assert.deepEqual(oranges.instanceMatrix.array,initial);
    t.roadside.scrape(station,t.direction,-75);
    for(let i=0;i<3;i++)t.updateScenery(1/30,station,2);
    assert.equal(oranges.count,18);
    assert(!boards.visible);
    assert.notDeepEqual(oranges.instanceMatrix.array,initial);
    t.roadside.reset();
    assert.equal(oranges.count,36);
    assert(boards.visible);
    assert.deepEqual(boards.instanceMatrix.array,wood);
  }
  t.setMirror(false);t.group.updateMatrixWorld(true);
}
// Fixed-speed arc length comparison isolates the route from pack traffic.
for(const mirror of [false,true]){
  t.setMirror(mirror);
  const route=(a,b,aisle)=>{
    let seconds=0;
    for(let s=3290*unit;s<3550*unit;){
      const blend=T.MathUtils.smoothstep(s/unit,3388,3463);
      let target=a+(b-a)*blend;
      if(aisle!==undefined){
        // Trace all four aisles independently.
        const rows=coast.hall.rows;
        const mid=r=>((aisle===0?-14.75:r[aisle])+(r[aisle+1]??14.75))*.5;
        let j=0;
        while(j+2<rows.length&&s/unit>rows[j+1][0])j++;
        const r=rows[j],next=rows[j+1];
        target=unit*T.MathUtils.lerp(mid(r),mid(next),T.MathUtils.smoothstep(s/unit,r[0],next[0]));
      }
      const x=target*t.direction;
      const ds=82/120*(1+physics.pathGain(t,s,t.sampleAt(s,true).curvature,x));
      assert.equal(t.pillarPush(s,x,.42*t.direction,ds),0);
      s+=ds;seconds+=1/120;
    }
    return seconds;
  };
  const quick=route(5.8,-5.8);
  const alternatives=[0,1,2,3].map(i=>route(0,0,i));
  console.log('Cistern route times',mirror,quick,alternatives);
  assert(quick<Math.min(...alternatives));
  for(const ds of [-.7,.7]){
    const p=new physics.PlayerCarPhysics(),events={};
    p.resetForRollingStart(t,'MT',0);
    p.speed=82;p.s=coast.hall.rows[0][0]*unit-ds*5;
    p.lateral=coast.hall.rows[0][2]*unit*t.direction;
    p.advance(t,ds,events);
    assert(events.pillarSide&&events.wallHitIntensity>0&&p.speed<80);
  }
}
t.setMirror(false);
{
  const {ArcadeHUD}=load('./hud');
  const hud=Object.create(ArcadeHUD.prototype);
  const rotations=[];
  const ctx=new Proxy({rotate:r=>rotations.push(r)},{get:(o,k)=>o[k]??mock});
  Object.assign(hud,{hudEl:mock,minimapCanvas:{width:420},minimapCtx:ctx,
    mapBase:{getContext:()=>ctx},board:{dataset:{}}});
  const car=new physics.PlayerCarPhysics();
  const original=track.direction;
  for(const mirror of [false,true]){
    track.setMirror(mirror);
    rotations.length=0;
    car.resetForRollingStart(track,'AT',0);
    for(const s of [0,track.checkpointS,1670*unit,2055*unit]){
      car.s=s;
      car.syncTransform(track);
      hud.drawMinimap(track,car,[]);
      const {tangent}=track.sampleAt(s);
      assert(Math.cos(rotations.at(-1)-Math.atan2(tangent.x,-tangent.z))>.99999);
    }
    assert.equal(rotations.length,5,'static map should only paint once per layout');
    const gate=track.sampleAt(track.checkpointS).tangent;
    assert(Math.abs(rotations[0]-Math.atan2(gate.x,-gate.z))<.001);
    for(const {x,z} of track.minimapPoints){
      assert(hud.mapX(z)>24 && hud.mapX(z)<396);
      assert(hud.mapY(x)>24 && hud.mapY(x)<hud.minimapCanvas.height-24);
    }
  }
  track.setMirror(original<0);
  for(const [delta,pace] of [[-.25,'ahead'],[.13,'behind'],[-.001,'even'],[null,undefined]]){
    hud.showSplit(delta);
    assert.equal(hud.board.dataset.pace,pace);
  }
  assert.equal(hud.board.dataset.split,undefined);
  console.log('Crescent Bay map, gate orientation, heading, split and reset passed.');
}

// Follow both cabins through the stations, crossing and return journey.
{
 const cars=root.getObjectByName('Bellavista funicular'),m=new T.Matrix4();
 const positions=cars.geometry.attributes.position;
 const camera=new T.PerspectiveCamera(62,16/9,.3,1800);
 for(const mirror of [false,true]){
   t.setMirror(mirror);t.group.updateMatrixWorld(true);
   camera.position.copy(t.trackToWorld(4793*unit,0,2.4));
   camera.lookAt(t.trackToWorld(4793*unit+18,0,.1));camera.updateMatrixWorld();
   const a=new V(),b=new V(),q=new V();
   let min=Infinity,max=-Infinity,crossings=0,prev=0;
   for(let i=0;i<640;i++){
     t.updateScenery(.05,4793*unit+6,1);
     cars.getMatrixAt(0,m);a.setFromMatrixPosition(m);
     cars.getMatrixAt(1,m);b.setFromMatrixPosition(m);
     min=Math.min(min,a.x);max=Math.max(max,a.x);
     if((a.x-b.x)*prev<0)crossings++;
     prev=a.x-b.x;
     assert(Math.abs(a.x+b.x+484)<.001 && Math.abs(a.z-b.z)>10);
     for(const cabin of [a,b]){
       assert(Math.abs(cabin.y-7+(cabin.x+142)*.54)<.001);
       for(let j=0;j<positions.count;j++){
         q.fromBufferAttribute(positions,j).add(cabin);
         assert(cars.boundingSphere.containsPoint(q));
         assert(q.y>7-(q.x+142)*.54+.43,'cabins must clear both rails');
         for(const x of [-342,-142])if(Math.abs(q.x-x)<18)
           assert(q.y<7-(x+142)*.54+(x===-142?26:21),'station roof clearance');
       }
       q.copy(cabin);q.y+=7;q.applyMatrix4(cars.matrixWorld).project(camera);
       assert(q.x*t.direction<0 && Math.max(Math.abs(q.x),Math.abs(q.y),Math.abs(q.z))<1);
     }
   }
   assert(min===-342&&max===-142&&crossings===2);
 }
 console.log('Bellavista rail grade, cab crossings, bounds and bridge views passed.');
}

// The final-lap bridge belongs to the dolphins, including in mirror mode.
for(const mirror of [false,true]){
  t.setMirror(mirror);
  for(const lap of [1,2]){
    t.updateScenery(.03,4411*unit,lap);
    assert.equal(root.getObjectByName('Bridge flypast'),undefined);
    assert.equal(root.getObjectByName('Bay aerobatic team'),undefined);
  }
  t.updateScenery(.03,0,1);
}

// Check the actual triangle tips after the course reflection, in camera space.
for(const mirror of [false,true]){
 t.setMirror(mirror);t.group.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(61,16/9,.3,1800);
 // Check all eight ceramic panels from the driving line, including
 // their outside edges where a curved wall could hide the artwork.
 const [entry,exit]=coast.gallery,span=(exit-entry)/8;
 for(let j=0;j<8;j++)for(const x of [-7,0,7]){
   const s=(entry+(j+.5)*span+x)*unit;
   const eye=t.trackToWorld(s-26*unit,0,3);
   const delta=t.trackToWorld(s,-16.03*unit*t.direction,6*unit).sub(eye);
   const ray=new T.Raycaster(eye,delta.clone().normalize(),.1,delta.length()+1);
   const hit=ray.intersectObject(root,true)[0];
   assert.equal(hit?.object.material.map?.name,'Riviera ceramics','hidden ceramic panel '+j);
   assert.equal(Math.floor(hit.uv.x*2)+2*Math.floor((1-hit.uv.y)*4),j);
 }
 // Sample across the illuminated lettering on both approaches. A flipped
 // texture, a new palm or a misplaced yacht should fail this check.
 const sign=root.getObjectByName('Casino liner marquee');
 assert(sign);
 for(const n of [3000,3080,3390,3410,3430]){
   const s=n*unit,eye=t.trackToWorld(s-7,0,2.5);
   camera.position.copy(eye);camera.lookAt(t.trackToWorld(s+26,0,1));camera.updateMatrixWorld();
   let last=-1;
   for(const dx of [-31,-15,0,15,31]){
     const target=sign.localToWorld(new V(dx,0,0));
     const delta=target.clone().sub(eye);
     const ray=new T.Raycaster(eye,delta.clone().normalize(),.3,delta.length()-.4);
     assert.equal(ray.intersectObject(root,true).length,0,'obstructed ship at '+s);
     const ndc=target.project(camera);
     assert(ndc.x>last&&ndc.x<1&&Math.abs(ndc.y)<1&&ndc.z<1,'mirrored or cropped casino sign');
     last=ndc.x;
   }
 }
 let warnings=0;
 root.traverse(o=>{
   if(o.name!=='Vineyard warning')return;
   const {s,apex}=o.userData,centre=o.getWorldPosition(new V());
   const tip=new V(-.17,-.41,0).applyMatrix4(o.matrixWorld);
   camera.position.copy(t.trackToWorld(s-70,0,3));
   camera.lookAt(t.trackToWorld(s,0,2));camera.updateMatrixWorld();
   const board=centre.project(camera);
   assert(Math.abs(board.x)<.9 && Math.abs(board.y)<.9 && board.z<1);
   assert((tip.project(camera).x-board.x)*t.sampleAt(apex).curvature>0);
   // The camera must also see the tip past any trackside planting.
   for(const d of [70,45,30]){
     const eye=t.trackToWorld(s-d,0,3);
     const delta=new V(-.17,-.41,0).applyMatrix4(o.matrixWorld).sub(eye);
     const ray=new T.Raycaster(eye,delta.clone().normalize(),.3,delta.length()-.25);
     assert(!ray.intersectObject(root,true).length,'hidden warning at '+s+' from '+d);
   }
   warnings++;
 });
 assert.equal(warnings,coast.switchbacks.length);
 let checked=0;
 for(const o of root.children.filter(m=>m.name==='Bay chevrons')){
   const g=o.geometry.attributes.position;
   const verts=Array.from({length:g.count},(_,i)=>new V().fromBufferAttribute(g,i));
   const tip=verts.find(p=>Math.abs(p.y)<.01&&Math.abs(p.x)>.4);
   for(let i=0;i<o.count;i++){
     const s=o.userData.distances[i],f=t.sampleAt(s),turn=Math.sign(f.curvature);
     const m=new T.Matrix4();o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);
     const centre=new V().setFromMatrixPosition(m);
     assert(centre.clone().sub(f.pos).dot(f.right)*turn<0,'inside board '+s);
     // Confirm direction independently from the change in road heading.
     const heading=t.sampleAt(s+7).tangent.dot(t.sampleAt(s-7).right);
     assert(heading*turn>0,'turn sign disagrees with road at '+s);
     // Sight the actual arrowhead and both tails from a forward-facing camera.
     // A correctly oriented sign can still be buried in a villa or arcade pier.
     const eye=t.trackToWorld(s-48,0,2.4);
     camera.position.copy(eye);camera.lookAt(t.trackToWorld(s-30,0,.1));camera.updateMatrixWorld();
     const screen=centre.clone().project(camera);
     assert(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&Math.abs(screen.z)<1);
     for(const point of [tip,new V(-tip.x,.48,0),new V(-tip.x,-.48,0)]){
       const target=point.clone().applyMatrix4(m);
       const delta=target.clone().sub(eye);
       const ray=new T.Raycaster(eye,delta.clone().normalize(),.25,delta.length()-.06);
       assert(!ray.intersectObject(root,true).length,'obscured chevron at '+s);
       if(point===tip)assert((target.project(camera).x-screen.x)*turn>0);
     }
     for(const d of [22,45]){
       camera.position.copy(t.trackToWorld(s-d,0,2.4));camera.lookAt(centre);camera.updateMatrixWorld();
       const arrow=tip.clone().applyMatrix4(m).project(camera);
       assert(arrow.x*turn>0,'reversed chevron at '+s);
     }
     checked++;
   }
 }
 assert(checked>70);console.log('Projected chevrons',mirror,checked);
 const pod=root.getObjectByName('Final lap dolphins'),school=pod.children[0];
 for(let lap=0;lap<coast.laps;lap++){t.updateScenery(.016,4500*unit,lap);assert(!pod.visible)}
 let seen=0,peaks=0;
 const m=new T.Matrix4(),eye=new V(),target=new V();
 for(let i=0;i<450*unit;i++){
   const s=4300*unit+i*1.4;t.updateScenery(1/60,s,coast.laps);
   const f=t.sampleAt(s);
   eye.copy(f.pos).addScaledVector(f.tangent,-6).addScaledVector(f.up,2.36);
   camera.position.copy(eye);camera.lookAt(t.trackToWorld(s+13,0,0));camera.updateMatrixWorld();
   for(let j=0;j<school.count;j++){
     school.getMatrixAt(j,m);target.setFromMatrixPosition(m).applyMatrix4(school.matrixWorld);
     if(target.y<2)continue;
     peaks++;
     const ndc=target.clone().project(camera);
     if(ndc.z>1||Math.abs(ndc.x)>.98||Math.abs(ndc.y)>.95)continue;
     // Test the line of sight against the road and the guardrail at its edge.
     let clear=true;
     for(let k=1;k<40;k++){
       const p=eye.clone().lerp(target,k/40);
       let at=s-6;
       for(let n=0;n<3;n++){
         const a=t.sampleAt(at);
         at+=p.clone().sub(a.pos).dot(a.tangent);
       }
       const a=t.sampleAt(at);p.sub(a.pos);
       const x=Math.abs(p.dot(a.right)),y=p.dot(a.up);
       if(x<=17*unit&&y<(x>14*unit?1.42:.12)*unit){clear=false;break}
     }
     if(clear){seen++;break}
   }
 }
 console.log('Dolphin frames',mirror,seen,peaks);assert(seen>90);
 t.updateScenery(.01,0,1);assert(!pod.visible);
}
// Repeat one brake-and-turn input with each gear and actual automatic shifts.
for(const mirror of [false,true]){
 t.setMirror(mirror);
 for(const gear of [0,1,2,3,4]){
   const p=new physics.PlayerCarPhysics();
   const offset=coast.switchback.apex-2035;
   p.resetForRollingStart(t,gear?'MT':'AT',1800+offset);
   p.gear=4;p.lateral=5*t.direction;p.speed=84;
   let hits=0,driftTicks=0,apexGear=0;
   for(let i=0;i<1200&&p.s<2125+offset;i++){
     const s=p.s-offset,brake=s>=1902&&s<2005&&p.speed>44;
     const ev=p.update(1/120,{steerAxis:s>1975&&s<2075?-t.direction:0,
       throttle:!brake,brake,selectedGear:s>1962&&s<2060?gear:4},t,false,0);
     if(ev.wallHitIntensity)hits++;
     if(p.isDrifting&&s>1990&&s<2070)driftTicks++;
     if(s<=2035&&p.s>2035+offset)apexGear=p.gear;
   }
   assert.equal(apexGear,gear||2);
   if(gear<=2)assert(hits===0&&driftTicks>190);
   else {
     // Third rotates into the wall. Fourth takes a shallower line and clears it.
     assert.equal(hits,gear===3?1:0);
     assert(driftTicks>0&&driftTicks<120);
   }
   assert(p.s>=2125+offset,'Switchback exit not reached');
 }
 assert.equal(root.getObjectByName('Marina helicopter'),undefined);
 console.log('Gear, drift and helicopter exclusion checks passed',mirror);

}
// Check moving gulls from the driver's viewpoint at both sound cues
// and on the approach to the TV crew, including reflected world matrices.
const gulls=root.getObjectByName('Crescent Bay gulls');
assert.equal(gulls.count,21);
const gullShader={uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader};
gulls.material.onBeforeCompile(gullShader);
assert(gullShader.vertexShader.includes('float cycle=gullTime'));
for(const mirror of [false,true]){
 t.setMirror(mirror);
 const camera=new T.PerspectiveCamera(62,16/9,.3,1800),m=new T.Matrix4();
 for(const [index,cue] of [3050,3870,4860].entries()){
   const s=cue*unit;
   camera.position.copy(t.trackToWorld(s-6,0,2.4));
   camera.lookAt(t.trackToWorld(s+12,0,.1));camera.updateMatrixWorld();
   const before=gullShader.uniforms.gullTime.value;
   let sightings=0;
   for(let i=0;i<100;i++){
     t.updateScenery(.2,s,2);t.group.updateMatrixWorld(true);
     for(let j=index*7;j<index*7+7;j++){
       gulls.getMatrixAt(j,m);
       const p=new V().setFromMatrixPosition(m).applyMatrix4(gulls.matrixWorld);
       if(index===2)assert(Math.abs(p.x)<9*unit && p.y>21*unit);
       const v=p.project(camera);
       if(v.z>0&&v.z<1&&Math.abs(v.x)<.94&&Math.abs(v.y)<.94)sightings++;
     }
   }
   assert(sightings>150);
   assert(gullShader.uniforms.gullTime.value>before+19);
 }
}
// The camera drone is a first-lap spectator. Test its actual optical axis
// while the driver sweeps from side to side, in both reflected frames.
{
 const drone=root.getObjectByName('Fan camera drone'),lens=drone.getObjectByName('Fan gimbal');
 const camera=new T.PerspectiveCamera(62,16/9,.3,1800);
 for(const mirror of [false,true]){
   t.setMirror(mirror);
   for(const lap of [0,2]){t.updateScenery(0,4400*unit,lap);assert(!drone.visible)}
   let visible=0;
   for(let i=0;i<=470;i++){
     const s=(4160+i)*unit,x=t.direction*11*Math.sin(i*.022);
     const player=t.trackToWorld(s,x,.05),before=player.clone();
     t.updateScenery(1/60,s,1,player);t.group.updateMatrixWorld(true);
     assert(player.equals(before));
     assert.equal(drone.visible,i>0&&i<470);
     if(!drone.visible)continue;
     const point=drone.getWorldPosition(new V());
     const target=player.clone().add(new V(0,.82*unit,0)).sub(lens.getWorldPosition(new V())).normalize();
     assert(lens.getWorldDirection(new V()).dot(target)>.99999);
     if(i>=105&&i<=360){
       const f=t.sampleAt(s);
       camera.position.copy(player).addScaledVector(f.tangent,-6.04).addScaledVector(f.up,2.31);
       camera.lookAt(player.clone().addScaledVector(f.tangent,13));camera.updateMatrixWorld();
       const v=point.project(camera);
       if(v.z>0&&v.z<1&&Math.abs(v.x)<.9&&v.y>.04&&v.y<.94)visible++;
     }
   }
   console.log('Drone in chase view',mirror,visible,'of 256');
   assert(visible>230);
 }
}
