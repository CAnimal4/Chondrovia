import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localAction, validAction, parts } from '../src/commands.js';
import { conditions, safeBatch } from '../src/conditions.js';

for (const [prompt,id] of Object.entries({
  'show a shin fracture':'fracture','simulate a torn ACL':'acl','add a PCL rupture':'pcl',
  'show a medial meniscus tear':'medial','show a lateral meniscal tear':'lateral',
  'show swelling':'effusion','display bone spurs':'spurs'
})) {
  assert.deepEqual(localAction(prompt),{action:'condition',id,enabled:true});
  assert.equal(localAction('remove '+conditions[id].label).enabled,false);
}
assert.equal(localAction('tear it','acl').id,'acl');
assert.equal(localAction('show a meniscus tear').action,'answer');
assert.equal(localAction('show a fibula fracture').action,'answer');
assert.equal(localAction('show cartilage loss').grade,3);
assert.equal(localAction('show grade 2 cartilage deterioration').grade,2);
assert.equal(localAction('hide fibula').layer,'fibula');
assert.equal(localAction('show front view').view,'front');
assert.equal(localAction('make it 100% transparent','acl').action,'hide');
assert.equal(localAction('compare ACL and PCL at 30°')[1].degrees,30);
assert.deepEqual(localAction('Set wear to grade 2, focus the medial meniscus, then bend to 45°').map(c=>c.action),['grade','focus','flex']);
for (const prompt of ['what does the ACL do?', 'I have a torn ACL', 'how do I show an ACL tear?', 'is the PCL torn?', 'do not hide my ACL','what is a shin fracture?']) {
  const result=localAction(prompt);
  assert.ok(!result || result.action==='answer',prompt);
  assert.deepEqual(safeBatch(prompt,[{action:'hide',layer:'acl'}]),[]);
}
for(const cmd of [{action:'flex',degrees:111},{action:'grade',grade:5},{action:'condition',id:'constructor',enabled:true},{action:'condition',id:'acl',enabled:'false'},{action:'show',layer:['acl']},{action:'opacity',layer:'acl',percent:-1}]) assert.equal(validAction(cmd),null);
const tear = {action:'condition',id:'acl',enabled:true};
assert.deepEqual(safeBatch('show a PCL tear',[tear]),[]);
assert.deepEqual(safeBatch('show a femur fracture',[{...tear,id:'fracture'}]),[]);
assert.deepEqual(safeBatch('remove an ACL tear',[tear]),[]);
assert.deepEqual(safeBatch('Please illustrate an ACL tear and explain what it does.',[tear]),[tear]);
assert.match(localAction('How do I show an ACL tear?').answer,/Conditions/);
function nodes(name){
  const b=readFileSync(new URL('../public/models/'+name+'.glb',import.meta.url));
  const gltf=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  return gltf.nodes.filter(n=>n.mesh!=null).map(n=>n.name.split('__')[1]);
}
const core=nodes('knee-s192803').concat(nodes('knee-atlas-tissue'));
assert.equal(core.length,29);
for(const key of core) assert.ok(parts[key],key);
assert.deepEqual(nodes('knee-variants').sort(),Object.values(conditions).map(c=>c.part).sort());

// Substitute only the Cloudflare runtime base class and bindings for offline tests.
const source=readFileSync(new URL('../worker/index.js',import.meta.url),'utf8')
  .replace("import { DurableObject } from 'cloudflare:workers';",'class DurableObject {}')
  .replaceAll('../src/',new URL('../src/',import.meta.url).href);
const {default:worker,NovaQuota}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const quota=new NovaQuota();
const store=new Map();
quota.ctx={storage:{transaction:fn=>fn({get:k=>store.get(k),put:(k,v)=>store.set(k,v)})}};
const origin='https://canimal4.github.io', host='https://chondrovia.clark-alden.workers.dev';
let output;
const env={NOVA_PAGES_ORIGINS:origin, QUOTA:{getByName:()=>quota},AI:{run:async()=>{if(output instanceof Error) throw output;return {response:output}}}};
const send=(prompt,site=origin,method='POST')=>worker.fetch(new Request(host+'/api/nova',{method,headers:{Origin:site,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify({prompt}):undefined}),env);
for(const site of [host,origin]){
  const response=await send('',site,'OPTIONS');
  assert.equal(response.status,204);
  assert.equal(response.headers.get('access-control-allow-origin'),site);
}
assert.equal((await send('x','https://invalid.example')).status,403);
assert.equal((await send('')).status,400);
assert.equal((await send('x'.repeat(6200))).status,413);
output='{"commands":[{"action":"hide","layer":"acl"}],"answer":"A ligament."}';
assert.deepEqual((await (await send('What does the ACL do?')).json()).commands,[]);
output='broken JSON';
assert.deepEqual((await (await send('show the ACL')).json()).commands,[]);
output={commands:[{action:'condition',id:'acl',enabled:true}]};
assert.equal((await (await send('illustrate an ACL tear')).json()).commands[0].id,'acl');
output=new Error('offline');
assert.equal((await send('x')).status,503);
assert.equal((await quota.allowance()).usage.remaining,97);
for(let i=0;i<97;i++)await quota.allowance(true);
assert.equal((await send('x')).status,429);
console.log('Passed command, asset, Worker, origin and quota checks');
