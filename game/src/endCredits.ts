import type {CreditCamera} from './attract';
import {actionKey} from './buttons';
import {opening,tracks,closing} from './credits';
import {paints} from './courseMarks';
import './endCredits.css';

type Course={id:string,name:string};
type Shot=CreditCamera & {rows:typeof opening,heading?:string,logo?:boolean};

export function creditShots(courses:readonly Course[]):Shot[]{
  // Two runs on Harbour City. Keep the music list visible for one longer shot.
  const finale:Omit<CreditCamera,'seconds'>[]=[
    {view:'front',driver:27,start:5650},{view:'crane',driver:0},{view:'chase',driver:25}
  ];
  return [
    {view:'crane',driver:26,start:1480,seconds:5,rows:opening,logo:true},
    {view:'chase',driver:11,seconds:8.5,heading:'Course music',
      rows:courses.map(c=>({role:c.name,name:tracks[c.id]}))},
    ...closing.map((rows,i)=>({...finale[i],seconds:5,rows})),
    {seconds:4,view:'front',driver:22,rows:[{role:'',name:'Thanks for playing!',detail:'© 2026 Tak-John Cheung'}],logo:true}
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

  constructor(courses:readonly Course[],private scene:(shot:CreditCamera,split:boolean)=>void){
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
    const {heading,rows,logo}=shot;
    this.frame.style.setProperty('--ink',paints.harbour[2]);
    this.frame.style.setProperty('--light',paints.harbour[0]);
    this.scene(shot,rows.length>1);
    if(this.index===this.shots.length-1)this.signOff?.();
    const wide=rows.length>1;
    this.frame.innerHTML=`<div class="ending-scene"></div>
      <div class="ending-mark"></div>
      <div class="ending-copy ${wide?'ensemble':'solo'}${heading?' music':''}">
      ${heading?`<h2>${heading}</h2>`:''}
      ${rows.map((r,i)=>`<div>${r.role===rows[i-1]?.role?'':`<small>${r.role}</small>`}<strong>${r.name}</strong>${r.detail?`<span>${r.detail}</span>`:''}</div>`).join('')}
      </div>`;
    if(logo)this.frame.querySelector('.ending-mark')!.append(document.querySelector('.game-title svg')!.cloneNode(true));
  }
}
