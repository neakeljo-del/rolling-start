// Estimate mesh submissions, not GPU frame time. Sample both the main
// view and the real moving shadow frustum at equal distances round a lap.
module.exports=function ridgeBudget(track,scene,light,sun,T,assert,lap=4){
  const camera=new T.PerspectiveCamera(64,16/9,.3,1800);
  const frustum=new T.Frustum(), matrix=new T.Matrix4();
  const original=track.direction;
  for(const mirror of [false,true]){
    track.setMirror(mirror);
    light.setSky(track.sunDirection,!!track.course.lateSun,track.canyon,track.coast);
    const totals={main:0,shadow:0,draws:0};
    const views=96;
    for(let i=0;i<views;i++){
      const s=i*track.totalLength/views,frame=track.sampleAt(s);
      track.updateScenery(1/60,s,lap);
      track.group.updateMatrixWorld(true);
      camera.position.copy(track.trackToWorld(s-8,0,4));
      camera.lookAt(track.trackToWorld(s+30,0,1));
      camera.updateMatrixWorld();
      light.follow(frame.pos,frame.tangent);
      scene.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      for(const view of [camera,sun.shadow.camera]){
        frustum.setFromProjectionMatrix(matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
        track.group.traverseVisible(o=>{
          if(!o.isMesh || (view!==camera && !o.castShadow))return;
          if(o.frustumCulled && !frustum.intersectsObject(o))return;
          if(view===camera)o.onBeforeRender(null,scene,view);
          else o.onBeforeShadow(null,o,camera,view);
          const vertices=Math.min(o.geometry.drawRange.count,o.geometry.index?.count??o.geometry.attributes.position.count);
          totals[view===camera?'main':'shadow']+=vertices/3*(o.count??1);
          if(o.count!==0)totals.draws++;
          if(view===camera)o.onAfterRender(null,scene,view);
          else o.onAfterShadow(null,o,camera,view);
        });
      }
    }
    for(const key in totals)totals[key]=Math.round(totals[key]/views);
    console.log(track.course.name+' mean track submissions',{mirror,...totals});
    assert(totals.main<350000 && totals.shadow<230000 && totals.draws<120);
  }
  track.setMirror(original<0);
  track.updateScenery(0,0,0);
  track.group.updateMatrixWorld(true);
};
