// Exercise a separate copy of the race rig so the intro and finish checks
// keep their own continuous spring state. The caller supplies both layouts.
module.exports=function ridgeCamera(base,T,physics,assert){
  const track=base.track,mode=base.cameraMode,dt=1/60;
  const camera=base.camera.clone(),p=new physics.PlayerCarPhysics();
  const rig=Object.assign(Object.create(Object.getPrototypeOf(base)),base,{
    camera,player:p,phase:'racing',keys:new Set(),bump:new T.Vector3(),bumpVelocity:new T.Vector3()
  });
  const unit=track.course.metresPerUnit ?? 1;
  // Slide along either edge at a fixed yaw. Project the extremities of
  // the chassis, since the centre can be visible with a wing cut off.
  if(mode<2)for(const aspect of [9/19.5,3/4,16/9]){
    camera.aspect=aspect;
    for(const wall of [-1,1])for(const side of [-1,1]){
      p.resetForRollingStart(track,'AT',0);
      Object.assign(p,{speed:60,lateral:wall*(track.wallOffset-1.15-2.2*Math.sin(.55)),
        rearSlip:1,driftAngle:side*.55,lateralVel:-side*7.7});
      for(let s=0;s<track.totalLength;s+=3){
        p.lateral=wall*(track.wallAt(s)-1.15-2.2*Math.sin(.55));
        p.s=p.totalDistance=s;p.syncTransform(track);
        rig.updateCamera(dt);camera.updateMatrixWorld();
        for(const x of [-1,1])for(const z of [-2.34,2.34]){
          const v=new T.Vector3(x,.4,z).applyQuaternion(p.worldQuat).add(p.worldPos).project(camera);
          assert(Math.abs(v.x)<1&&Math.abs(v.y)<1&&v.z<1,'Lost car at '+[mode,s,aspect,side,wall]);
        }
      }
    }
  }
  // At maximum incident pullback, find the nearest frame on the curved
  // road instead of using the tangent at the car as a proxy for clearance.
  camera.aspect=16/9;
  for(const wall of [-1,1]){
    p.resetForRollingStart(track,'AT',0);
    p.speed=82;p.lateral=wall*(track.wallOffset-1.16);
    assert(p.crash.launch(82,38,wall));
    rig.incidentView=rig.flightView=1;
    const spans=track.coast||track.harbour?track.course.switchbacks.map(b=>[b.brake,b.exit]):[[2180*unit,2500*unit]];
    for(const [start,end] of spans)for(let s=start;s<end;s+=1){
      p.lateral=wall*(track.wallAt(s)-1.16);
      p.s=p.totalDistance=s;p.syncTransform(track);
      rig.updateCamera(dt);
      let f=track.sampleAt(s),at=s;
      for(let k=0;k<6;k++){
        at+=camera.position.clone().sub(f.pos).dot(f.tangent);
        f=track.sampleAt(at);
      }
      const distance=Math.abs(camera.position.clone().sub(f.pos).dot(f.right));
      assert(distance<track.wallAt(at)-.45,'Hairpin impact camera outside margin '+[s,mode,wall]);
    }
  }
};
