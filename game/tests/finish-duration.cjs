// Exercise the real finish timer and course lengths without constructing scenery.
const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs');
const cache={three:require('three'),'./courseProps':{},'./fort':{},'./canyon':{},'./riviera':{},'./harbourScene':{},'./buttons':{},'./units':{}};
const document={querySelector:()=>null,createElement:()=>({setAttribute(k,v){this[k]=v}})};
function load(id){
  if(cache[id])return cache[id];
  const result=cache[id]={};
  const source=fs.readFileSync('src/'+id+'.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('exports','require','document',js)(result,load,document);
  return result;
}
const {bluewater,SpeedwayTrack}=load('track');
SpeedwayTrack.prototype.buildMeshes=()=>{};
const courses=[bluewater,load('cairn').cairn,load('redrock').redrock,load('coast').coast,load('harbour').harbour];
document.getElementById=()=>({querySelector:()=>({replaceChildren(){}}),classList:{remove(){}}});
const {FinishSequence}=load('finish');
const finish=new FinishSequence();
const {PlayerCarPhysics}=load('physics');
cache['./carMesh']={AI_LIVERIES:Array.from({length:39},()=>({number:'7'})),
  createStockCarMesh:()=>({root:new cache.three.Group()})};
const {AIPackManager}=load('ai');
function trafficTest(track,won,blocked,hz){
  const player=new PlayerCarPhysics(),pack=new AIPackManager();
  const dt=1/hz,origin=track.totalLength;
  const x=track.direction*3;
  Object.assign(player,{speed:88,s:origin-3,totalDistance:origin-3,lateral:x});
  pack.cars.length=blocked?3:1;
  pack.cars.forEach((car,i)=>Object.assign(car,{totalDistance:i?origin-3:20,
    s:i?origin-3:20,lateral:i?x+(i===1?-1:1)*track.direction*4:x,speed:i?88:75}));
  const leader=pack.cars[0];
  finish.start(player,'1st',false,true,won);
  for(let i=0;i<hz*5;i++){
    const prev=player.lateral;
    pack.updateRunout(dt,track,player,finish.runoutSpeed);
    finish.advance(dt,player,track,pack.cars);
    assert(Math.abs(player.lateral-prev)<=12*dt+1e-6);
    assert(Math.abs(player.lateral)<track.halfWidthAt(player.s)-1.5);
    for(const car of pack.cars){
      const d=car.s-player.s;
      if(Math.abs(d-Math.round(d/origin)*origin)<5.2)
        assert(Math.abs(player.lateral-car.lateral)>2.3,track.course.name+' contact '+i+' '+blocked);
    }
  }
  const passed=player.totalDistance>leader.totalDistance+origin+6;
  if(!blocked)assert.equal(passed,won,track.course.name+' pass');
}
for(const course of courses){
  const track=new SpeedwayTrack({...course,scenery:()=>()=>{}});
  for(const mirror of [false,true]){
    track.setMirror(mirror);
    for(const hz of [30,120]){
      trafficTest(track,true,false,hz);
      trafficTest(track,true,true,hz);
      trafficTest(track,false,false,hz);
    }
    for(const victory of [true,false]){
      const car={speed:75,s:0,lateral:0,heading:0,steerInput:0,totalDistance:0,settleAfterFinish(){},syncTransform(){}};
      finish.start(car,victory?'1ST':'2ND',false,true,victory);
      assert(!finish.complete&&!finish.shouldFade);
      const expected=victory?Math.min(track.totalLength/car.speed,30):5.4;
      let fade;
      while(!finish.complete&&finish.time<31){
        finish.advance(1/120,car,track);
        if(finish.shouldFade)fade??=finish.time;
      }
      assert(finish.complete&&Math.abs(finish.time-expected)<.009,course.name);
      assert(Math.abs(fade-(expected-1.4))<.009,course.name+' fade');
    }
  }
  console.log(course.name,Math.min(30,track.totalLength/75).toFixed(2),'s • both layouts and non-winning finishes passed');
}
