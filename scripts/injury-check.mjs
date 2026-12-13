import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {readFileSync} from 'node:fs';
import {pickSite,editSurface} from '../src/surgery.js';
import {pointCommand,types} from '../src/injury.js';
let checks=0;
for(const file of ['s192803','atlas-tissue']){
 const data=readFileSync('public/models/knee-'+file+'.glb');
 const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
 scene.traverse(mesh=>{
  if(!mesh.geometry)return;
  const [layer,id]=mesh.name.split('__');
  Object.assign(mesh.userData,{part:id,layer});
  const g=mesh.geometry,p=g.attributes.position;
  const source=p.array.slice();
  g.setAttribute('color',new T.BufferAttribute(new Float32Array(p.count*3).fill(1),3));
  mesh.rotation.x=.84;mesh.position.z=.012;mesh.updateMatrixWorld();
  for(const fraction of [.17,.58,.87]){
   const k=3*Math.floor(g.index.count/3*fraction);
   const [a,b,c]=g.index.array.slice(k,k+3);
   const center=new T.Vector3();
   for(const i of [a,b,c])center.addScaledVector(new T.Vector3().fromBufferAttribute(p,i),1/3);
   const site=pickSite({object:mesh,point:mesh.localToWorld(center.clone()),face:{a,b,c}});
   assert.ok(new T.Vector3(...site.point).distanceTo(center)<1e-6,id);
   for(const phrase of layer==='bone'?['fracture it here','make it spiral','transverse fracture here']:['injure here']){
    const {edit}=pointCommand(phrase,site);
    assert.equal(edit.kind,types[layer]);
    const result=editSurface(mesh,edit);
    assert.ok(result.attributes.position.array.every(Number.isFinite),id);
    assert.ok(result.index.array.every(i=>i<result.attributes.position.count),id);
    if(['tear','fracture'].includes(edit.kind))assert.ok(result.index.count>g.index.count+60,id);
    else assert.ok(result.attributes.color.array.some(v=>v<.98),id);
    assert.deepEqual(p.array,source);
    result.dispose();checks++;
   }
  }
 });
}
const site={layer:'bone',id:'tibia'};
for(const s of ['What is a fracture here?','never fracture it here','do not fracture it','how do I fracture it?','is it broken?'])assert.ok(!pointCommand(s,site)?.edit);
const current=pointCommand('fracture it here',site).edit;
assert.equal(pointCommand('separate the fragments by 3 mm',site,current).edit.size,3);
assert.equal(pointCommand('make it a spiral fracture',site,current).edit.pattern,'spiral');
assert.equal(pointCommand('make the gap 400 mm',site,current).action,'answer');
assert.equal(pointCommand('tear it here',site).action,'answer');
assert.equal(pointCommand('fracture it here',null).action,'answer');
console.log('Passed',checks,'surface and deformation checks plus point commands');
