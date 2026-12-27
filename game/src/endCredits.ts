import type {CreditCamera} from './attract';
import {actionKey} from './buttons';
import {opening,tracks,closing} from './credits';
import {paints,scopedMark} from './courseMarks';
import './endCredits.css';

type Course={id:string,name:string};
type Shot=CreditCamera & {scene:string,rows:typeof opening,course?:Course,logo?:boolean};

export function creditShots(courses:readonly Course[]):Shot[]{
  // Harbour keeps running after its music card. Follow different cars
  // through the summit and descent without restarting the pack.
  const finale:Pick<CreditCamera,'view'|'driver'>[]=[
    {view:'front',driver:0},{view:'crane',driver:27},{view:'chase',driver:29}
  ];
  const views:Record<string,CreditCamera['view']>={
    '777':'chase',cairn:'front',redrock:'crane',coast:'front',harbour:'chase'
  };
  return [
    {scene:'harbour',view:'crane',driver:33,seconds:5,rows:opening,logo:true},
    ...courses.map(course=>({view:views[course.id],scene:course.id,seconds:3.5,course,
      rows:[{role:'Course music',name:tracks[course.id]}]})),
    ...closing.map((rows,i)=>({...finale[i],scene:'harbour',seconds:5,rows})),
    {scene:'harbour',seconds:4,view:'front',driver:32,rows:[{role:'',name:'Thanks for playing!',detail:'© 2026 Tak-John Cheung'}],logo:true}
  ];
}

export class EndCredits {
  private panel=document.createElement('dialog');
  private frame=document.createElement('div');
  private shots:Shot[];
  private index=0;
  private elapsed=0;
  private done?:()=>void;
  private sound?:()=>void;
  private signOff?:()=>void;

  constructor(courses:readonly Course[],private scene:(id:string,shot:CreditCamera,split:boolean)=>void){
    this.shots=creditShots(courses);
    this.panel.id='end-credits';
    this.panel.setAttribute('aria-label','Rolling Start credits');
    this.frame.className='ending-shot';
    const skip=document.createElement('button');
    skip.innerHTML=actionKey('confirm')+' Skip';
    skip.onclick=()=>this.finish();
    this.panel.oncancel=e=>{e.preventDefault();this.finish()};
    this.panel.onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){
        e.preventDefault();
        if(!e.repeat)this.finish();
      }
    };
    this.panel.append(this.frame,skip);
    document.getElementById('app')!.append(this.panel);
  }
  get open(){return this.panel.open}
  show(done:()=>void,sound:()=>void,signOff:()=>void){
    this.signOff=signOff;
    this.index=this.elapsed=0;
    this.done=done;
    this.sound=sound;
    this.draw();
    this.panel.showModal();
  }
  tick(dt:number){
    if(!this.open)return;
    this.elapsed+=dt;
    const duration=this.shots[this.index].seconds;
    if(this.elapsed<duration)return;
    this.elapsed-=duration;
    if(++this.index===this.shots.length)this.finish(false);
    else this.draw();
  }
  finish(skip=true){
    if(!this.open)return;
    if(skip)this.sound?.();
    this.panel.close();
    this.frame.replaceChildren();
    const next=this.done;
    this.done=this.sound=this.signOff=undefined;
    next?.();
  }
  private draw(){
    const shot=this.shots[this.index];
    const {scene,course,rows,logo}=shot;
    this.frame.style.setProperty('--ink',paints[scene][2]);
    this.frame.style.setProperty('--light',paints[scene][0]);
    this.scene(scene,shot,rows.length>1);
    if(this.index===this.shots.length-1)this.signOff?.();
    const mark=course?scopedMark(scene,course.name,'ending'):'';
    const wide=rows.length>1;
    this.frame.innerHTML=`<div class="ending-scene"></div>
      <div class="ending-mark">${mark}</div>
      <div class="ending-copy ${wide?'ensemble':'solo'}">
      ${rows.map((r,i)=>`<div>${r.role===rows[i-1]?.role?'':`<small>${r.role}</small>`}<strong>${r.name}</strong>${r.detail?`<span>${r.detail}</span>`:''}</div>`).join('')}
      </div>`;
    if(logo)this.frame.querySelector('.ending-mark')!.append(document.querySelector('.game-title svg')!.cloneNode(true));
  }
}
