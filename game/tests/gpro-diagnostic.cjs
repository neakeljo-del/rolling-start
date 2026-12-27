// Run with node tests/gpro-diagnostic.cjs from game/. No hardware access.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../src/gproCheck.js','utf8').replace('export function setup','function setup')+'\nsetup(root,null);';
assert(!/sendReport|sendFeatureReport|receiveFeatureReport|inputreport|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|serialNumber/.test(source));
const fields={};
const make=()=>({textContent:'',children:[],replaceChildren(){this.children=[]},append(...x){this.children.push(...x)}});
const document={getElementById:id=>fields[id]??=make(),createElement:make};
let selection=[],opens=0,closes=0;
const hid=new EventTarget();
hid.requestDevice=async({filters})=>{
  assert.deepEqual(JSON.parse(JSON.stringify(filters)),[0xc272,0xc268].map(productId=>({vendorId:0x046d,productId})));
  return selection;
};
const window={isSecureContext:true};window.top=window;
const root={classList:{add(){}},querySelector:s=>document.getElementById(s.split('"')[1])};
let draft,copy;
window.open=(url,target,features)=>{draft=new URL(url);assert.equal(target,'_blank');assert.equal(features,'noopener,noreferrer')};
const run=hid=>vm.runInNewContext(source,{document,window,root,URL,navigator:{hid,clipboard:{writeText:async text=>{copy=text}}}});
const report=(reportId,reportCount)=>({reportId,items:[{reportCount,reportSize:8}]});
const wheel=productId=>({vendorId:0x046d,productId,productName:'Logitech PRO Racing Wheel',
  serialNumber:'private',async open(){opens++},async close(){closes++},
  collections:[{usagePage:65280,usage:1,inputReports:[report(18,63)],outputReports:[report(16,6)],
    children:[{usagePage:65280,usage:2,outputReports:[report(1,63)]}]}]});
(async()=>{
  run(undefined);assert(fields.scan.disabled);
  fields.scan.disabled=false;run(hid);
  const read=()=>JSON.parse(fields.raw.textContent).interfaces;
  await fields.scan.onclick();assert(fields.results.hidden);
  selection=[wheel(0xc26e)];await fields.scan.onclick();assert(fields.results.hidden);
  for(const pid of [0xc272,0xc268]){
    selection=[wheel(pid),{...wheel(pid),collections:[],async open(){throw Error('blocked')}}];
    await fields.scan.onclick();
    assert(!fields.results.hidden&&!fields.access.disabled);
    assert(!fields.raw.textContent.includes('private'));
    assert(read()[0].streamLayout&&read()[0].hidppLayout&&!read()[1].streamLayout);
    assert.equal(read()[0].access,'Not checked');
    await fields.access.onclick();
    assert.equal(read()[0].access,'Opened and closed');
    assert.match(read()[1].access,/Open failed/);
  }
  assert(!draft&&!copy);
  fields.github.onclick();
  assert.equal(draft.origin+draft.pathname,'https://github.com/takJohn/rolling-start/issues/new');
  assert.equal(draft.searchParams.get('body'),fields.summary.textContent);
  assert(!draft.href.includes('private')&&!draft.href.includes('collections'));
  await fields.copy.onclick();assert.equal(copy,fields.raw.textContent);
  fields.clear.onclick();assert(!fields.summary.textContent&&fields.github.disabled);
  assert.equal(opens,2);assert.equal(closes,2);
  selection=[{...wheel(0xc272),productName:'Logitech RS50 Base for PlayStation/PC'}];
  await fields.scan.onclick();assert(fields.access.disabled);assert.match(fields.model.textContent,/RS50/);
  selection=[wheel(0xc268)];await fields.scan.onclick();
  const pending=fields.access.onclick();
  hid.dispatchEvent(Object.assign(new Event('disconnect'),{device:selection[0]}));await pending;
  assert(fields.results.hidden);assert.equal(fields.raw.textContent,'');assert.equal(closes,3);
  console.log('G PRO diagnostic checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
