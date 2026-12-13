import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pickSite, editSurface } from './surgery.js';
import { conditions } from './conditions.js';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const material = (color, roughness) => new T.MeshStandardMaterial({ color, roughness });

import { layers, structures } from './commands.js';

const front = new T.Vector3(0.018, 0.013, 0.42);
const views = {
  orbit: new T.Vector3(-0.145, 0.033, 0.40),
  front,
  side: new T.Vector3(0.43, 0.02, 0.001),
  back: new T.Vector3(-0.025, 0.018, -0.43)
};

function band(points, width, depth, mat, type = 'tendon') {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
  const steps = 96, sides = 36;
  const frames = curve.computeFrenetFrames(steps, false);
  if(type==='tendon') for(let i=0;i<=steps;i++){
    frames.normals[i].crossVectors(frames.tangents[i],new T.Vector3(0,0,1)).normalize();
    frames.binormals[i].crossVectors(frames.tangents[i],frames.normals[i]).normalize();
  }
  const vertices = [], indices = [];
  const colors = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const center = curve.getPointAt(t);
    const taper = type === 'nerve' ? 1 - .48 * t : 1.04 - .27 * Math.sin(Math.PI * t) + .07 * Math.cos(Math.PI * t);
    for (let j = 0; j <= sides; j++) {
      const angle = j / sides * Math.PI * 2;
      const grain = Math.cos(angle * 12 + t * .7);
      const v = center.clone().addScaledVector(frames.normals[i], Math.cos(angle) * width * taper)
        .addScaledVector(frames.binormals[i], Math.sin(angle) * depth * taper * (1 + .045 * grain));
      vertices.push(v.x, v.y, v.z);
      const tone = .92 + grain * (type === 'nerve' ? .022 : .055) + .018 * Math.sin(t * 12);
      colors.push(tone, tone, tone);
      const k = i * (sides + 1) + j;
      if (i && j) indices.push(k - sides - 2, k - sides - 1, k, k - sides - 2, k, k - 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  mat.vertexColors = true;
  geo.computeVertexNormals();
  mat.side = T.DoubleSide;
  return new T.Mesh(geo, mat);
}

function addSurfaceDetail(geometry, layer, id) {
  const position = geometry.attributes.position;
  const color = new T.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const grain = Math.sin(x * 3160 + y * 1910) * Math.sin(z * 3037 + x * 2771);
    const broad = Math.sin(x * 84 + z * 139) * Math.cos(y * 95 - z * 135);
    const fibers = Math.sin(x * 2750 + z * 2330 + Math.sin(y * 65 + x * 30) * 2);
    const depth = layer === 'muscles' ? .87 + .065 * fibers + .055 * broad : layer === 'ligaments' ? .92 + .04 * fibers + .03 * broad : .92 + .045 * broad + .027 * grain;
    const quad=id.startsWith('vastus_') || id==='rectus_femoris';
    const hamstring=['semitendinosus','semimembranosus','biceps_femoris','sartorius','gracilis'].includes(id);
    const tendon=quad ? 1-T.MathUtils.smoothstep(y+.006*fibers,.032,.079) :
      hamstring ? 1-T.MathUtils.smoothstep(y+.005*fibers,-.02,.038) : 0;
    color.setXYZ(i, depth*(1+.95*tendon), depth*(1+7*tendon)-.009*broad, depth*(1+4.7*tendon)-.018*broad);
  }
  geometry.setAttribute('color', color);
}

function paintWear(geometry, grade) {
  const points = geometry.attributes.position;
  const colors = geometry.attributes.color;
  const healthy = new T.Color('#b4d4d3');
  const rest=geometry.userData.healthy ??= points.array.slice();
  const delta=geometry.attributes._wear;
  points.array.set(rest);
  const worn = new T.Color(grade >= 4 ? '#bd9370' : '#ae7257');
  const sample = new T.Color();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const ripples = .58 + .21 * Math.sin(x * 890 + z * 550) + .19 * Math.sin(z * 990 - y * 790);
    const patch = Math.exp(-((x + .022) ** 2 + (z + .002) ** 2 + (y + .009) ** 2) / (.000044 * (1 + grade)));
    const damage = grade ? T.MathUtils.smoothstep(patch * (ripples + grade * .17), .19, .79) : 0;
    if (delta && grade) {
      const d=damage*[0,.05,.28,.57,.91][grade];
      points.setXYZ(i,x+d*delta.getX(i),y+d*delta.getY(i),z+d*delta.getZ(i));
    }
    sample.copy(healthy).lerp(worn, damage).multiplyScalar(.94 + .05 * ripples);
    colors.setXYZ(i, sample.r, sample.g, sample.b);
  }
  colors.needsUpdate = true;
  points.needsUpdate=true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

// Sample fibers in bind space so surface detail follows the tissue through flexion.
function finishSurface(node,layer){
  if(node.geometry.attributes.bindPoint||layer==='fluid')return;
  const geo=node.geometry;
  geo.setAttribute('bindPoint',new T.BufferAttribute(geo.attributes.position.array.slice(),3));
  const fibrous=['tendons','muscles','ligaments','nerves'].includes(layer);
  const code=fibrous
    ? 'float line = p.x*5.8+p.z*3.8+sin(p.y*.095+p.x*.11)*1.3; float detail = (sin(line)+.44*sin(line*1.91+p.z*.15))*.074;'
    : layer==='menisci'
    ? 'float detail = sin(length(vec2(abs(p.x)-23.,p.z+3.))*5.2)*.045;'
    : layer==='bone'
    ? 'float detail = (grain-.5)*.12+.032*sin(p.x*.7+p.z)*cos(p.y*.47+p.x);'
    : 'float detail = (grain-.5)*.024;';
  node.material.customProgramCacheKey=()=>layer;
  node.material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 bindPoint; varying vec3 tissue;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n tissue=bindPoint;');
    shader.fragmentShader='varying vec3 tissue;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n{ vec3 p=tissue*1000.; float grain=fract(sin(dot(floor(p*3.),vec3(17.41,59.23,26.78)))*3182.7);'+code+
      'diffuseColor.rgb*=1.+detail*(1.-smoothstep(.48,1.65,length(fwidth(p)))); }');
  };
}

const branches={
  fibular_nerve:[
    [[.055,-.055,-.006],[.048,-.063,-.004],[.041,-.083,-.005],[.035,-.124,.003]],
    [[.028,.014,-.043],[.038,-.005,-.048],[.038,-.041,-.058],[.031,-.088,-.06]]
  ],
  popliteal_artery:[-1,1].map(side=>[[-.001,.026,-.041],[side*.023,.036,-.035],[side*.041,.033,-.021],[side*.048,.023,.001],[side*.042,.013,.018]]),
  popliteal_vein:[-1,1].map(side=>[[.007,.023,-.044],[side*.022,.032,-.038],[side*.043,.03,-.024],[side*.05,.019,.001],[side*.044,.011,.016]])
};
function appendBranches(node,id){
  if(!branches[id])return;
  const radius=id==='fibular_nerve'?.001:.00135;
  const pieces=[node.geometry,...branches[id].map(path=>band(path,radius,radius*.9,node.material,'nerve').geometry)];
  for(const part of pieces)for(const key of Object.keys(part.attributes)){
    if(!['position','color','normal'].includes(key))part.deleteAttribute(key);
  }
  node.geometry=mergeGeometries(pieces);
  for(const part of pieces)part.dispose();
}

export function createScene(host, loaded, failed) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(33, 1, .004, 4);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.07;
  host.append(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .085;
  controls.minDistance = .065;
  controls.maxDistance = .9;
  const target = new T.Vector3(0, .002, .004);
  controls.target.copy(target);
  for(const v of Object.values(views)) v.setLength(.56);
  camera.position.copy(views.orbit).add(target);
  scene.add(new T.HemisphereLight(0xfff6ed, 0x79716a, 1.95));
  for (const [color, intensity, position] of [
    [0xfff4e7, 2.85, [-.4, .7, .8]], [0xb9cfd7, 1.85, [.4, .1, -.7]], [0xf5aa8e, .75, [.5, -.15, .45]]
  ]) {
    const light = new T.DirectionalLight(color, intensity);
    light.position.set(...position);
    scene.add(light);
  }

  const groups = Object.fromEntries([...Object.keys(layers),'fluid'].map(id => [id, new T.Group()]));
  scene.add(...Object.values(groups));
  const ivory = material(0xdecab0, .54);
  const cartilageMaterial = material(0xffffff, .36);
  cartilageMaterial.vertexColors = true;
  const meniscusMaterial = material(0xabbbb6, .36);
  const ligamentMaterial = material(0xc7a18b, .52);
  const materials = { fluid: material(0x6baacb,.16), bone: ivory, cartilage: cartilageMaterial, menisci: meniscusMaterial, ligaments: ligamentMaterial, muscles: material(0x8c4146,.66), vessels: material(0x854051,.52), nerves: material(0xd0ac56,.57), tendons: material(0xc7b89b,.61) };
  const byPart = new Map();
  const originals=new Map(), variants=new Map();
  const edited = new Map();
  let active={}, inspect=null;
  function syncEdits(){
    for(const [id,node] of edited){
      if(node.userData.edit&&node.userData.edit===active.sites?.[id])continue;
      node.removeFromParent();
      node.geometry.dispose();
      node.material.dispose();
      edited.delete(id);
      const original=originals.get(id);
      addPart(original,original.userData.layer,id);
    }
    for(const [id,edit] of Object.entries(active.sites??{})){
      const base=originals.get(id);
      if(!base||edited.has(id))continue;
      const node=new T.Mesh(editSurface(base,edit),base.material.clone());
      node.material.side=T.DoubleSide;
      node.userData.edit=edit;
      if(base.userData.rest)rigLigament(node);
      byPart.get(id)?.removeFromParent();
      edited.set(id,node);
      addPart(node,base.userData.layer,id);
    }
  }
  function syncVariants(){
    syncEdits();
    for(const [key,info] of Object.entries(conditions)){
      if(edited.has(info.part))continue;
      const id=info.part;
      const desired=active[key]?variants.get(id):originals.get(id);
      if(byPart.get(id)===desired) continue;
      byPart.get(id)?.removeFromParent();
      byPart.delete(id);
      if(desired) addPart(desired,desired.userData.layer,id);
    }
  }
  const ray = new T.Raycaster();
  const cursor = new T.Vector2();
  const lowerPivot = new T.Vector3(0, .012, -.005);
  const twist=new T.Quaternion(), vertical=new T.Vector3(0,1,0);
  const patellarPivot=new T.Vector3(-.003,.022,.010);
  const track=new T.Quaternion(), shift=new T.Vector3(), offset=new T.Vector3();
  const rotation = new T.Quaternion();
  const near = new T.Vector3(), far = new T.Vector3(), deformed = new T.Vector3();
  const axis = new T.Vector3(1, 0, 0);
  let displayAngle = -1, requestedAngle = 0;
  let displayedLayers = {}, displayedParts = {}, opacity = {};
  function addPart(node, layer, id) {
    finishSurface(node,layer);
    node.userData.layer = layer;
    node.userData.part = id;
    groups[layer].add(node);
    byPart.set(id, node);
  }
  let dirty = true;
  function updateVisibility() {
    dirty = true;
    for (const [id, mesh] of byPart) {
      const layer = mesh.userData.layer;
      mesh.visible = displayedParts[id] ?? displayedLayers[layer] ?? true;
      const parent=id==='spurs'?'tibia':id;
      if(id==='spurs') mesh.visible=displayedParts.tibia ?? displayedLayers.bone ?? true;
      let amount = (opacity[parent] ?? opacity[layer] ?? 100) / 100;
      if(id==='effusion') amount=.62;
      if(inspect==='wear' && id==='femoral_cartilage') amount=.12;
      if(inspect && ![conditions[inspect]?.part, ...(inspect==='wear'?Object.keys(structures.cartilage):[])].includes(id)) {
        const deep=['acl','pcl','medial','lateral','wear'].includes(inspect);
        if(inspect==='spurs' && layer==='ligaments') amount=.1;
        if(deep && ['muscles','tendons','vessels','nerves','fluid'].includes(layer)) mesh.visible=false;
        if (deep || ['muscles','tendons','vessels','nerves'].includes(layer)) amount=Math.min(amount,deep ? .12 : .14);
      }
      mesh.material.opacity = amount;
      const transparent = amount < 1;
      mesh.material.depthWrite = !transparent || Boolean(inspect && amount<.2);
      if (mesh.material.transparent !== transparent) {
        mesh.material.transparent = transparent;

        mesh.material.needsUpdate = true;
      }
    }
  }
  function bend(degrees) {
    const angle = T.MathUtils.degToRad(degrees);
    const flex=T.MathUtils.smoothstep(degrees,0,110);
    const unlock=T.MathUtils.smoothstep(degrees,0,35);
    rotation.setFromAxisAngle(axis,angle).multiply(twist.setFromAxisAngle(vertical,-.085*unlock-.042*flex));
    offset.copy(lowerPivot).sub(near.copy(lowerPivot).applyQuaternion(rotation));
    offset.z += .0035*flex;
    offset.y -= .002*Math.sin(angle);
    track.setFromAxisAngle(axis,angle*.54).multiply(twist.setFromAxisAngle(vertical,-.055*unlock));
    shift.copy(patellarPivot).sub(near.copy(patellarPivot).applyQuaternion(track));
    shift.x+=.0025*flex;
    shift.z+=.0035*Math.sin(angle);
    for (const [id, mesh] of byPart) {
      const moving = ['tibia','fibula','spurs','soleus'].includes(id) || id.endsWith('_tibial_cartilage') || id.endsWith('_meniscus');
      if (moving) {
        mesh.quaternion.copy(rotation);
        mesh.position.copy(offset);
        if(id.endsWith('_meniscus')){
          const travel=(id==='lateral_meniscus'?.0055:.003)*flex;
          mesh.position.add(near.set(0,0,-travel).applyQuaternion(rotation));
        }
      } else if (id === 'patella') {
        mesh.quaternion.copy(track);
        mesh.position.copy(shift);
      } else if (mesh.userData.rest) {
        if (!mesh.visible) continue;
        const position = mesh.geometry.attributes.position;
        const rest = mesh.userData.rest;
        const min = mesh.userData.minY, max = mesh.userData.maxY;
        for (let i = 0; i < position.count; i++) {
          near.fromArray(rest, i * 3);
          const layer=mesh.userData.layer;
          let weight = 1 - T.MathUtils.smoothstep(near.y, min, max);
          if(layer==='nerves'||layer==='vessels'){
            weight=1-T.MathUtils.smoothstep(near.y,-.076,.052);
            if(layer==='vessels'&&Math.abs(near.x)>.017&&near.y>0)
              weight*=1-T.MathUtils.smoothstep(Math.abs(near.x),.017,.032);
          }
          if(layer==='muscles'||id==='iliotibial_tract')weight=1-T.MathUtils.smoothstep(near.y,-.037,.028);
          far.copy(near).applyQuaternion(rotation).add(offset);
          if(id==='quadriceps_tendon'||id==='rectus_femoris'||id.startsWith('vastus_')){
            weight=1-T.MathUtils.smoothstep(near.y,.041,.117);
            far.copy(near).applyQuaternion(track).add(shift);
            far.z+=Math.sin(weight*Math.PI)*.007*flex;
            if(id==='quadriceps_tendon'){
              weight=T.MathUtils.clamp((.128-near.y)/.095,0,1);
              const front=near.z-(.039+.015*weight);
              far.set(near.x,.033,.054+front).applyQuaternion(track).add(shift);
              near.set(near.x,.128,.039+front);
            }
          }
          if(id==='patellar_ligament'){
            // Track the two insertions separately and interpolate along the tendon.
            weight=T.MathUtils.clamp((-.002-near.y)/.048,0,1);
            const dz=.053-.024*weight;
            far.set(near.x+.008-.01*weight,-.05,.029+near.z-dz).applyQuaternion(rotation).add(offset);
            near.set(near.x-.01*weight,-.002,.053+near.z-dz).applyQuaternion(track).add(shift);
          }
          deformed.copy(near).lerp(far,weight);
          const belly=4*weight*(1-weight);
          if(layer==='nerves'||layer==='vessels'||id.includes('gastrocnemius')){
            // Keep structures behind the joint as the two segments approach.
            deformed.z-=belly*.019*flex;
            deformed.y+=belly*.008*flex;
          }
          if(layer==='muscles'){
            const bulge=.075*belly*flex;
            deformed.x+=(near.x-mesh.userData.midX)*bulge;
            deformed.z+=(near.z-mesh.userData.midZ)*bulge;
          }
          if(layer==='ligaments'){
            const tension=id==='pcl'?flex:1-flex;
            deformed.z+=(id==='mcl'||id==='lcl'?.002:-.001)*belly*(1-tension);
          }
          if(id==='acl'||id==='pcl')deformed.x+=(id==='acl'?1:-1)*belly*.0014*flex;
          position.setXYZ(i, deformed.x, deformed.y, deformed.z);
        }
        position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
    }
  }
  function rigLigament(node) {
    const g = node.geometry;
    g.computeBoundingBox();
    node.userData.rest = g.attributes.position.array.slice();
    node.userData.midX=(g.boundingBox.min.x+g.boundingBox.max.x)/2;
    node.userData.midZ=(g.boundingBox.min.z+g.boundingBox.max.z)/2;
    node.userData.minY = g.boundingBox.min.y;
    node.userData.maxY = g.boundingBox.max.y;
  }
  const cartilageGeometries = [];
  let currentGrade = 0;

  // The patellar tendon is an illustrative overlay, separate from the MRI surfaces.
  const tendon = band([[-.002,-.002,.053],[0,-.012,.049],[.003,-.024,.042],[.006,-.039,.035],[.008,-.05,.029]], .009,.0028,materials.tendons.clone());
  originals.set('patellar_ligament',tendon);
  addPart(tendon, 'tendons', 'patellar_ligament');
  rigLigament(tendon);
  for (const [id, layer, points, width, depth] of [
    ['quadriceps_tendon','tendons', [[-.007,.128,.039],[-.006,.076,.043],[-.004,.053,.052],[-.002,.041,.055],[0,.033,.054]],.014,.0037],
    ['tibial_nerve','nerves', [[.005,.104,-.041],[.009,.041,-.044],[.004,-.006,-.049],[-.004,-.047,-.044],[-.012,-.105,-.030]],.0025,.002],
    ['medial_sural_nerve','nerves', [[.002,-.016,-.048],[-.006,-.032,-.057],[-.013,-.059,-.061],[-.018,-.102,-.054]],.00095,.0008],
    ['fibular_nerve','nerves', [[.009,.041,-.044],[.027,.015,-.043],[.046,-.018,-.035],[.056,-.035,-.026],[.059,-.047,-.014],[.053,-.059,-.002],[.043,-.101,.018]],.0019,.0015]
  ]) {
    const mesh = band(points, width, depth, materials[layer].clone(), layer === 'nerves' ? 'nerve' : 'tendon');
    appendBranches(mesh,id);
    originals.set(id,mesh);
    addPart(mesh, layer, id);
    rigLigament(mesh);
  }

  let disposed = false;
  let frame;
  let destination = null;
  const aim = target.clone();
  const currentOrbit = new T.Spherical(), nextOrbit = new T.Spherical();
  const currentOffset = new T.Vector3(), nextOffset = new T.Vector3();
  function importModel({ scene: model },variant=false) {
    if (disposed) {
      model.traverse(node => { if (node.isMesh) { node.geometry.dispose(); node.material.dispose(); } });
      return;
    }
    const meshes = [];
    model.traverse(node => { if (node.isMesh) meshes.push(node); });
    const importedMaterials = new Set();
    for (const node of meshes) {
      const [layer, id] = node.name.split('__');
      if (!Object.hasOwn(materials, layer)) continue;
      importedMaterials.add(node.material);
      if (!variant && byPart.has(id)) {
        const previous = byPart.get(id);
        previous.removeFromParent();
        previous.geometry.dispose();
        previous.material.dispose();
      }
      node.material = materials[layer].clone();
      if (id === 'popliteal_vein') node.material.color.set(0x595080);
      node.geometry.computeVertexNormals();
      if (layer === 'cartilage') {
        const count = node.geometry.attributes.position.count;
        node.geometry.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(count * 3), 3));
        cartilageGeometries.push(node.geometry);
        paintWear(node.geometry, currentGrade);
      } else {
        addSurfaceDetail(node.geometry, layer, id);
        node.material.vertexColors = true;
      }
      appendBranches(node,id);
      if(layer==='cartilage') node.material.roughness=.36+.1*currentGrade;
      if (['ligaments', 'muscles', 'vessels','tendons'].includes(layer)) rigLigament(node);
      node.userData.layer=layer;
      node.removeFromParent();
      if(variant) {
        variants.set(id,node);
        if(id==='spurs') node.material.color.set(0xeac99b);
        if(id==='effusion') node.material.side=T.DoubleSide;
        if(['acl','pcl','medial_meniscus','lateral_meniscus'].includes(id)) node.material.color.set(id.length===3?0xb56c56:0x91b5b8);
      } else {
        originals.set(id,node);
        addPart(node,layer,id);
      }
    }
    for (const mat of importedMaterials) mat.dispose();
    syncVariants();
    updateVisibility();
    bend(requestedAngle);
  }
  const loader = new GLTFLoader();
  Promise.all(['knee-s192803','knee-atlas-tissue','knee-variants'].map(async name=>{
    const result=await loader.loadAsync(import.meta.env.BASE_URL+'models/'+name+'.glb?v=3');
    importModel(result,name==='knee-variants');
  })).then(()=>{if(!disposed) loaded()}).catch(error=>{console.error(error); if(!disposed) failed()});

  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    dirty = true;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  });
  resize.observe(host);
  controls.addEventListener('start', () => { destination = null; });
  controls.addEventListener('change', () => { dirty = true; });
  const pin=document.createElement('div');
  pin.className='surface-pin';
  pin.hidden=true;
  host.appendChild(pin);
  let selected=null;
  function locatePin(){
    const node=byPart.get(selected?.id);
    pin.hidden=true;
    if(!node?.visible||selected.meshId!==node.geometry.uuid)return;
    const v=new T.Vector3();
    const positions=node.geometry.attributes.position;
    if(selected.indices.some(i=>i>=positions.count))return;
    selected.indices.forEach((i,k)=>v.addScaledVector(near.fromBufferAttribute(positions,i),selected.weights[k]));
    node.localToWorld(v).project(camera);
    if(Math.abs(v.x)>1||Math.abs(v.y)>1||Math.abs(v.z)>1)return;
    pin.hidden=false;
    pin.style.left=(v.x+1)*50+'%';
    pin.style.top=(1-v.y)*50+'%';
  }
  let previous = performance.now();
  function draw(now = performance.now()) {
    const frames = Math.min(15, (now-previous)*.06);
    previous = now;
    const step = 1 - Math.pow(.89, frames);
    frame = requestAnimationFrame(draw);
    if (destination) {
      dirty = true;
      currentOrbit.setFromVector3(currentOffset.copy(camera.position).sub(controls.target));
      nextOrbit.setFromVector3(nextOffset.copy(destination).sub(aim));
      const arc = T.MathUtils.euclideanModulo(nextOrbit.theta - currentOrbit.theta + Math.PI, Math.PI * 2) - Math.PI;
      currentOrbit.theta += arc * step;
      currentOrbit.phi = T.MathUtils.lerp(currentOrbit.phi, nextOrbit.phi, step);
      currentOrbit.radius = T.MathUtils.lerp(currentOrbit.radius, nextOrbit.radius, step);
      controls.target.lerp(aim, step);
      camera.position.setFromSpherical(currentOrbit).add(controls.target);
      if (camera.position.distanceTo(destination) < .0003 && controls.target.distanceTo(aim) < .0003) {
        camera.position.copy(destination);
        controls.target.copy(aim);
        destination = null;
      }
    }
    if (displayAngle !== requestedAngle) {
      dirty = true;
      displayAngle = T.MathUtils.lerp(displayAngle, requestedAngle, 1-Math.pow(.77,frames));
      if(Math.abs(displayAngle-requestedAngle)<.08) displayAngle=requestedAngle;
      bend(displayAngle);
    }
    controls.update();
    if (dirty) { renderer.render(scene, camera); locatePin(); dirty = false; }
  }
  draw();
  return {
    inspect(key) {
      const info=conditions[key] ?? {center:[-.022,-.009,0],above:true,distance:.17};
      aim.set(...info.center);
      const dir=info.above?[.12,1,.32]:info.back?[.23,.14,-1]:info.side?[-1,.25,.45]:[-.24,.15,1];
      destination=new T.Vector3(...dir).setLength(info.distance).add(aim);
    },
    update(layers, partFlags, amounts, grade, changes, review) {
      inspect=review;
      if(currentGrade!==grade){
        currentGrade=grade;
        for(const geometry of cartilageGeometries)paintWear(geometry,grade);
        for(const id of Object.keys(structures.cartilage)){
          const original=originals.get(id);
          if(original)original.material.roughness=.36+.1*grade;
          if(edited.has(id))edited.get(id).userData.edit=null;
        }
        active=null;
      }
      if(active!==changes){
        active=changes;
        syncVariants();
      }
      displayedLayers = layers;
      displayedParts = partFlags;
      opacity = amounts;
      updateVisibility();
      bend(requestedAngle);
    },
    pose(degrees) { requestedAngle = degrees; },
    mark(site){ selected=site;dirty=true; },
    partAt(x, y) {
      const box = renderer.domElement.getBoundingClientRect();
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
      cursor.set((x - box.left) / box.width * 2 - 1, 1 - (y - box.top) / box.height * 2);
      ray.setFromCamera(cursor, camera);
      const hits=ray.intersectObjects([...byPart.values()].filter(m=>m.visible&&m.material.opacity>.15&&originals.has(m.userData.part)),false);
      const hit=hits.find(h=>h.object.material.opacity>.5)??hits[0];
      if(!hit)return null;
      const site=pickSite(hit);
      return site&&{...site,meshId:hit.object.geometry.uuid};
    },
    inspectPoint(edit){
      const node=byPart.get(edit.site.id);
      if(!node?.visible)return;
      const g=node.geometry;
      const base=g.userData.source??node.userData.rest??g.userData.healthy??g.attributes.position.array;
      const point=new T.Vector3(...edit.site.point);
      let distance=Infinity, index=0;
      for(let i=0;i<base.length;i+=3){
        const d=near.fromArray(base,i).distanceToSquared(point);
        if(d<distance){distance=d;index=i/3}
      }
      const direction=camera.position.clone().sub(controls.target).normalize();
      aim.fromBufferAttribute(g.attributes.position,index);
      node.localToWorld(aim);
      const radius=edit.kind==='fracture'?.18:Math.max(.08,edit.size*.009);
      destination=direction.multiplyScalar(radius).add(aim);
    },
    focus(id) {
      const group = byPart.get(id) ?? groups[id];
      if (!group) return;
      new T.Box3().setFromObject(group).getCenter(aim);
      destination = camera.position.clone().sub(controls.target).setLength(.23).add(aim);
    },
    view(name) {
      aim.copy(target);
      destination = views[name].clone().add(target);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.dispose();
      scene.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
      for(const mesh of [...originals.values(),...variants.values()]) if(!mesh.parent){mesh.geometry.dispose();mesh.material.dispose()}
      for (const m of Object.values(materials)) m.dispose();
      pin.remove();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
