// HID++ 2.0 feature 0x8123. Protocol references: Linux hid-logitech-hidpp.c
// and mescon/logitech-trueforce-linux-driver (Xbox G923). No mode switches,
// global gain, reset, autocentre changes or direct-drive streaming commands.
import {Force,hid,type Base} from './wheelForce';

const models=new Set([0xc262,0xc26e]);
export function logitechProduct(id:string){
  const match=/\b046d(?:[ -]+|\s+Product:\s*)([a-f0-9]{4})\b/i.exec(id);
  if(!match)return;
  const pid=parseInt(match[1],16);
  return models.has(pid)?pid:undefined;
}
type Device=Base & EventTarget;
type Input=Event & {reportId:number,data:DataView};
function compatible(base:Base,pid:number){
  return models.has(pid)&&base.vendorId===0x046d&&base.productId===pid&&
    base.collections.some(c=>{
      const long=(reports:typeof c.outputReports)=>reports?.some(r=>r.reportId===17&&
        r.items.reduce((bits,i)=>bits+i.reportSize*i.reportCount,0)===152);
      return long(c.outputReports)&&long(c.inputReports??[]);
    });
}
export async function chooseLogitech(pid:number){
  if(!models.has(pid))throw Error('Unsupported wheel.');
  const [base]=await hid()!.requestDevice({filters:[{vendorId:0x046d,productId:pid}]});
  if(!base||!compatible(base,pid))throw Error('No matching HID++ interface.');
  return base as Device;
}

export class LogitechForce extends Force {
  private feature=0;
  private sequence=3;
  private queue=Promise.resolve();
  private failed=false;
  constructor(private device:Device,fault:()=>void){super(device,fault)}
  // Only one outstanding exchange. After a lost acknowledgement we cannot
  // trust the slot state. Leave the finite effect to expire and close USB.
  private command(feature:number,fn:number,...params:number[]){
    const result=this.queue.then(()=>new Promise<Uint8Array>((resolve,reject)=>{
      if(this.failed){reject(Error('HID++ session ended.'));return}
      const tag=(fn<<4)|this.sequence;
      this.sequence=this.sequence===14?3:this.sequence+1;
      const packet=new Uint8Array(19);
      packet.set([255,feature,tag,...params]);
      const finish=(reply?:Uint8Array)=>{
        clearTimeout(timer);
        this.device.removeEventListener('inputreport',receive);
        if(reply)resolve(reply);
        else{this.failed=true;reject(Error('HID++ command failed.'))}
      };
      const receive=(event:Event)=>{
        const {reportId,data}=event as Input;
        if(reportId!==17||data.byteLength!==19||data.getUint8(0)!==255)return;
        const bytes=new Uint8Array(data.buffer,data.byteOffset,19);
        if(bytes[1]===255&&bytes[2]===feature&&bytes[3]===tag)finish();
        else if(bytes[1]===feature&&bytes[2]===tag)finish(bytes.slice(3));
      };
      const timer=setTimeout(()=>finish(),150);
      this.device.addEventListener('inputreport',receive);
      void this.device.sendReport(17,packet).catch(()=>finish());
    }));
    this.queue=result.then(()=>{},()=>{});
    return result;
  }
  async init(){
    if(!compatible(this.device,this.device.productId))throw Error('Unsupported wheel.');
    await this.device.open();
    const [index]=await this.command(0,0,0x81,0x23);
    if(!index||index>=254)throw Error('Missing timed feedback.');
    this.feature=index;
    const [count]=await this.command(index,0);
    if(count<2||count>128)throw Error('Invalid effect capacity.');
    const slot=await this.download(0);
    if(!slot||slot>count)throw Error('Invalid effect slot.');
    this.slot=slot;
  }
  private async download(level:number){
    // Duration in milliseconds, zero delay, signed big-endian torque.
    const [slot]=await this.command(this.feature,2,this.slot,0,0,75,0,0,level>>8,level&255);
    return slot;
  }
  protected async setLevel(level:number){
    const before=performance.now();
    if(await this.download(level)!==this.slot||performance.now()-before>75)throw Error('Invalid or stale effect acknowledgement.');
  }
  protected async start(){await this.command(this.feature,3,this.slot,2)}
  protected async halt(){await this.command(this.feature,3,this.slot,1)}
  protected async release(){await this.command(this.feature,4,this.slot)}
}
