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
  const steps = 64, sides = 20;
  const frames = curve.computeFrenetFrames(steps, false);
  const vertices = [], indices = [];
  const colors = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const center = curve.getPointAt(t);
    const taper = type === 'nerve' ? 1 - .48 * t : .65 + .36 * Math.sin(Math.PI * t) + .15 * Math.cos(Math.PI * t);
    for (let j = 0; j <= sides; j++) {
      const angle = j / sides * Math.PI * 2;
      const grain = Math.cos(angle * 6 + t * .45);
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

function addSurfaceDetail(geometry, layer) {
  const position = geometry.attributes.position;
  const color = new T.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const grain = Math.sin(x * 3160 + y * 1910) * Math.sin(z * 3037 + x * 2771);
    const broad = Math.sin(x * 84 + z * 139) * Math.cos(y * 95 - z * 135);
    const fibers = Math.sin(x * 2750 + z * 2330 + Math.sin(y * 65 + x * 30) * 2);
    const depth = layer === 'muscles' ? .87 + .065 * fibers + .055 * broad : layer === 'ligaments' ? .92 + .04 * fibers + .03 * broad : .92 + .045 * broad + .027 * grain;
    color.setXYZ(i, depth, depth - .009 * broad, depth - .018 * broad);
  }
  geometry.setAttribute('color', color);
}

function paintWear(geometry, grade) {
  const points = geometry.attributes.position;
  const colors = geometry.attributes.color;
  const healthy = new T.Color('#9cbcb5');
  const worn = new T.Color(grade >= 4 ? '#bd9370' : '#ae7257');
  const sample = new T.Color();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const ripples = .58 + .21 * Math.sin(x * 890 + z * 550) + .19 * Math.sin(z * 990 - y * 790);
    const patch = Math.exp(-((x - .019) ** 2 + (z - .006) ** 2 + (y + .015) ** 2) / (.000035 * (1 + grade)));
    const damage = grade ? T.MathUtils.smoothstep(patch * ripples + grade * .09, .37, .78) : 0;
    sample.copy(healthy).lerp(worn, damage).multiplyScalar(.94 + .05 * ripples);
    colors.setXYZ(i, sample.r, sample.g, sample.b);
  }
  colors.needsUpdate = true;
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
  controls.minDistance = .13;
  controls.maxDistance = .9;
  const target = new T.Vector3(0, .002, .004);
  controls.target.copy(target);
  camera.position.copy(views.orbit).add(target);
  scene.add(new T.HemisphereLight(0xfff6ed, 0x79716a, 1.95));
  for (const [color, intensity, position] of [
    [0xfff4e7, 2.85, [-.4, .7, .8]], [0xb9cfd7, 1.85, [.4, .1, -.7]], [0xf5aa8e, .75, [.5, -.15, .45]]
  ]) {
    const light = new T.DirectionalLight(color, intensity);
    light.position.set(...position);
    scene.add(light);
  }

  const groups = Object.fromEntries(Object.keys(layers).map(id => [id, new T.Group()]));
  scene.add(...Object.values(groups));
  const ivory = material(0xd5c4aa, .47);
  const cartilageMaterial = material(0xffffff, .36);
  cartilageMaterial.vertexColors = true;
  const meniscusMaterial = material(0x95a6a3, .56);
  const ligamentMaterial = material(0xae887a, .61);
  const materials = { bone: ivory, cartilage: cartilageMaterial, menisci: meniscusMaterial, ligaments: ligamentMaterial, muscles: material(0x8c4146,.66), vessels: material(0x854051,.52), nerves: material(0xd0ac56,.57), tendons: material(0xc7b89b,.61) };
  const byPart = new Map();
  const ray = new T.Raycaster();
  const cursor = new T.Vector2();
  const lowerPivot = new T.Vector3(0, .004, -.010);
  const rotation = new T.Quaternion();
  const near = new T.Vector3(), far = new T.Vector3(), deformed = new T.Vector3();
  const axis = new T.Vector3(1, 0, 0);
  let displayAngle = -1, requestedAngle = 0;
  let displayedLayers = {}, displayedParts = {}, opacity = {};
  function addPart(node, layer, id) {
    node.userData.layer = layer;
    node.userData.part = id;
    groups[layer].add(node);
    byPart.set(id, node);
  }
  function updateVisibility() {
    for (const [id, mesh] of byPart) {
      const layer = mesh.userData.layer;
      mesh.visible = displayedParts[id] ?? displayedLayers[layer] ?? true;
      const amount = (opacity[id] ?? opacity[layer] ?? 100) / 100;
      mesh.material.opacity = amount;
      const transparent = amount < 1;
      if (mesh.material.transparent !== transparent) {
        mesh.material.transparent = transparent;
        mesh.material.depthWrite = !transparent;
        mesh.material.needsUpdate = true;
      }
    }
  }
  function bend(degrees) {
    const angle = T.MathUtils.degToRad(degrees);
    rotation.setFromAxisAngle(axis, angle);
    const slide = Math.sin(angle) * .004;
    for (const [id, mesh] of byPart) {
      const moving = id === 'tibia' || id.includes('tibial_') || id.endsWith('_meniscus');
      if (moving) {
        mesh.quaternion.copy(rotation);
        mesh.position.copy(lowerPivot).sub(near.copy(lowerPivot).applyQuaternion(rotation));
        mesh.position.z -= slide;
      } else if (id === 'patella') {
        mesh.rotation.x = angle * .26;
        mesh.position.y = -Math.sin(angle) * .008;
        mesh.position.z = -Math.sin(angle) * .008;
      } else if (mesh.userData.rest) {
        const position = mesh.geometry.attributes.position;
        const rest = mesh.userData.rest;
        const min = mesh.userData.minY, max = mesh.userData.maxY;
        for (let i = 0; i < position.count; i++) {
          near.fromArray(rest, i * 3);
          let weight = 1 - T.MathUtils.smoothstep(near.y, min, max);
          if (['quadriceps_tendon', 'rectus_femoris', 'vastus_medialis'].includes(id)) {
            near.y -= weight * Math.sin(angle) * .009;
            near.z -= weight * Math.sin(angle) * .008;
            weight = 0;
          }
          far.copy(near).sub(lowerPivot).applyQuaternion(rotation).add(lowerPivot);
          far.z -= slide;
          if (id === 'patellar_ligament') {
            near.applyAxisAngle(axis, angle * .26);
            near.y -= Math.sin(angle) * .008;
            near.z -= Math.sin(angle) * .008;
          }
          deformed.copy(near).lerp(far, weight);
          position.setXYZ(i, deformed.x, deformed.y, deformed.z);
        }
        position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingSphere();
      }
    }
  }
  function rigLigament(node) {
    const g = node.geometry;
    g.computeBoundingBox();
    node.userData.rest = g.attributes.position.array.slice();
    node.userData.minY = g.boundingBox.min.y;
    node.userData.maxY = g.boundingBox.max.y;
  }
  const cartilageGeometries = [];
  let currentGrade = 0;

  // The patellar tendon is an illustrative overlay, separate from the MRI surfaces.
  const tendon = band([[-.001,-.003,.044],[-.002,-.012,.042],[-.003,-.024,.037],[-.004,-.039,.030],[-.004,-.050,.025]], .009,.0028,materials.tendons.clone());
  addPart(tendon, 'tendons', 'patellar_ligament');
  rigLigament(tendon);
  for (const [id, layer, points, width, depth] of [
    ['quadriceps_tendon','tendons', [[-.007,.092,.041],[-.006,.071,.044],[-.004,.053,.049],[-.002,.041,.051],[0,.033,.050]],.014,.0037],
    ['tibial_nerve','nerves', [[.005,.104,-.041],[.009,.041,-.044],[.004,-.006,-.049],[-.004,-.047,-.044],[-.012,-.105,-.030]],.0025,.002],
    ['medial_sural_nerve','nerves', [[.004,-.016,-.047],[-.006,-.032,-.057],[-.013,-.059,-.061],[-.018,-.102,-.054]],.00095,.0008],
    ['fibular_nerve','nerves', [[.008,.045,-.044],[.027,.015,-.043],[.046,-.018,-.035],[.053,-.042,-.022],[.048,-.070,.001],[.043,-.101,.018]],.0019,.0015]
  ]) {
    const mesh = band(points, width, depth, materials[layer].clone(), layer === 'nerves' ? 'nerve' : 'tendon');
    addPart(mesh, layer, id);
    rigLigament(mesh);
  }

  let disposed = false;
  let frame;
  let destination = null;
  const aim = target.clone();
  const currentOrbit = new T.Spherical(), nextOrbit = new T.Spherical();
  const currentOffset = new T.Vector3(), nextOffset = new T.Vector3();
  function importModel({ scene: model }) {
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
      if (byPart.has(id)) {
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
        addSurfaceDetail(node.geometry, layer);
        node.material.vertexColors = true;
      }
      addPart(node, layer, id);
      if (['ligaments', 'muscles', 'vessels'].includes(layer)) rigLigament(node);
    }
    for (const mat of importedMaterials) mat.dispose();
    updateVisibility();
    bend(requestedAngle);
  }
  const loader = new GLTFLoader();
  loader.load(`${import.meta.env.BASE_URL}models/knee-s192803.glb`, result => {
    importModel(result);
    if (!disposed) loaded();
  }, undefined, () => { if (!disposed) failed(); });
  loader.load(`${import.meta.env.BASE_URL}models/knee-atlas-tissue.glb`, importModel, undefined, () => {
    if (!disposed) failed('Soft tissue model couldn’t load.');
  });

  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  });
  resize.observe(host);
  controls.addEventListener('start', () => { destination = null; });
  function draw() {
    frame = requestAnimationFrame(draw);
    if (destination) {
      currentOrbit.setFromVector3(currentOffset.copy(camera.position).sub(controls.target));
      nextOrbit.setFromVector3(nextOffset.copy(destination).sub(aim));
      const arc = T.MathUtils.euclideanModulo(nextOrbit.theta - currentOrbit.theta + Math.PI, Math.PI * 2) - Math.PI;
      currentOrbit.theta += arc * .11;
      currentOrbit.phi = T.MathUtils.lerp(currentOrbit.phi, nextOrbit.phi, .11);
      currentOrbit.radius = T.MathUtils.lerp(currentOrbit.radius, nextOrbit.radius, .11);
      controls.target.lerp(aim, .11);
      camera.position.setFromSpherical(currentOrbit).add(controls.target);
      if (camera.position.distanceTo(destination) < .0003 && controls.target.distanceTo(aim) < .0003) {
        camera.position.copy(destination);
        controls.target.copy(aim);
        destination = null;
      }
    }
    if (Math.abs(displayAngle - requestedAngle) > .08) {
      displayAngle = T.MathUtils.lerp(displayAngle, requestedAngle, .23);
      bend(displayAngle);
    }
    controls.update();
    renderer.render(scene, camera);
  }
  draw();
  return {
    update(layers, partFlags, amounts, grade) {
      displayedLayers = layers;
      displayedParts = partFlags;
      opacity = amounts;
      updateVisibility();
      if (currentGrade !== grade) {
        currentGrade = grade;
        for (const geometry of cartilageGeometries) paintWear(geometry, grade);
        for (const id of Object.keys(structures.cartilage)) {
          const mesh = byPart.get(id);
          if (mesh) mesh.material.roughness = .36 + .10 * grade;
        }
      }
    },
    pose(degrees) { requestedAngle = degrees; },
    partAt(x, y) {
      const box = renderer.domElement.getBoundingClientRect();
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
      cursor.set((x - box.left) / box.width * 2 - 1, 1 - (y - box.top) / box.height * 2);
      ray.setFromCamera(cursor, camera);
      return ray.intersectObjects([...byPart.values()].filter(mesh => mesh.visible), false)[0]?.object.userData.part ?? null;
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
      for (const m of Object.values(materials)) m.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
