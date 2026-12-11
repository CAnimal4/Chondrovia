export const layers = {
  bone: 'Bones', cartilage: 'Articular cartilage', menisci: 'Menisci', ligaments: 'Ligaments', muscles: 'Muscles', nerves: 'Nerves', vessels: 'Blood vessels', tendons: 'Tendons'
};

export const structures = {
  bone: { femur: 'Femur', tibia: 'Tibia and fibula', patella: 'Patella' },
  cartilage: {
    femoral_cartilage: 'Femoral cartilage',
    medial_tibial_cartilage: 'Medial tibial cartilage',
    lateral_tibial_cartilage: 'Lateral tibial cartilage'
  },
  menisci: { medial_meniscus: 'Medial meniscus', lateral_meniscus: 'Lateral meniscus' },
  ligaments: { acl: 'ACL', pcl: 'PCL', mcl: 'MCL', lcl: 'LCL' },
  muscles: { lateral_gastrocnemius: 'Lateral gastrocnemius', medial_gastrocnemius: 'Medial gastrocnemius', popliteus: 'Popliteus', rectus_femoris: 'Rectus femoris', semitendinosus: 'Semitendinosus', vastus_medialis: 'Vastus medialis', biceps_femoris: 'Biceps femoris' },
  nerves: { tibial_nerve: 'Tibial nerve', fibular_nerve: 'Common fibular nerve', medial_sural_nerve: 'Medial sural cutaneous nerve' },
  vessels: { popliteal_artery: 'Popliteal artery', popliteal_vein: 'Popliteal vein' },
  tendons: { patellar_ligament: 'Patellar tendon', quadriceps_tendon: 'Quadriceps tendon' }
};

export const parts = Object.assign({}, ...Object.values(structures));
export const targets = { ...layers, ...parts };

export function validAction(value) {
  if (!value || typeof value !== 'object') return null;
  if (['reset', 'play', 'pause', 'undo', 'show_all'].includes(value.action)) return { action: value.action };
  if (value.action === 'compare' && Array.isArray(value.layers)) {
    const ids = [...new Set(value.layers)];
    return ids.length >= 2 && ids.length <= 6 && ids.every(id => typeof id === 'string' && Object.hasOwn(targets, id))
      ? { action: 'compare', layers: ids } : null;
  }
  if (value.action === 'grade' && Number.isInteger(value.grade) && value.grade >= 0 && value.grade <= 4) {
    return { action: 'grade', grade: value.grade };
  }
  if (value.action === 'flex' && Number.isInteger(value.degrees) && value.degrees >= 0 && value.degrees <= 110) {
    return { action: 'flex', degrees: value.degrees };
  }
  if (['show', 'hide', 'isolate', 'opacity', 'focus'].includes(value.action) && Object.hasOwn(targets, value.layer)) {
    if (value.action === 'opacity') {
      return Number.isInteger(value.percent) && value.percent > 0 && value.percent <= 100
        ? { action: 'opacity', layer: value.layer, percent: value.percent } : null;
    }
    return { action: value.action, layer: value.layer };
  }
  if (value.action === 'view' && ['front', 'side', 'back', 'orbit'].includes(value.view)) {
    return { action: 'view', view: value.view };
  }
  return null;
}

const aliases = Object.fromEntries(Object.entries(targets).map(([id, name]) => [name.toLowerCase(), id]));
Object.assign(aliases, { bone: 'bone', cartilage: 'cartilage', meniscus: 'menisci', ligament: 'ligaments', kneecap: 'patella', shinbone: 'tibia', tibia: 'tibia', fibula: 'tibia', artery: 'popliteal_artery', vein: 'popliteal_vein', 'fibular nerve': 'fibular_nerve', 'peroneal nerve': 'fibular_nerve', 'patellar tendon': 'patellar_ligament', 'patellar ligament': 'patellar_ligament', 'anterior cruciate ligament': 'acl', 'posterior cruciate ligament': 'pcl', 'medial collateral ligament': 'mcl', 'lateral collateral ligament': 'lcl' });

const anatomyAnswers = {
  acl: 'The anterior cruciate ligament (ACL) helps limit forward movement and rotation of the tibia relative to the femur, contributing to knee stability.',
  pcl: 'The PCL helps limit backward movement of the tibia relative to the femur and contributes to knee stability.',
  mcl: 'The MCL supports the inner side of the knee and helps resist forces that push the knee inward.',
  lcl: 'The LCL supports the outer side of the knee and helps resist forces that push the knee outward.',
  medial_meniscus: 'The medial meniscus helps distribute load, absorb shock, and improve the fit between the femur and tibia.',
  lateral_meniscus: 'The lateral meniscus helps distribute load, absorb shock, and improve the fit between the femur and tibia.',
  patella: 'The kneecap protects the front of the knee and improves quadriceps leverage when straightening the leg.',
  tibial_nerve: 'The tibial nerve carries movement and sensory signals through the back of the knee toward the lower leg and foot.',
  fibular_nerve: 'The common fibular nerve passes around the outer knee and carries signals to and from parts of the lower leg and foot.',
  medial_sural_nerve: 'The medial sural cutaneous nerve provides sensation to part of the calf.',
  popliteal_artery: 'The popliteal artery carries blood through the back of the knee and supplies the lower leg.',
  popliteal_vein: 'The popliteal vein returns blood from the lower leg through the back of the knee.',
  patellar_ligament: 'The patellar tendon connects the kneecap to the tibia and transmits quadriceps force to straighten the knee.',
  quadriceps_tendon: 'The quadriceps tendon connects the quadriceps muscles to the kneecap and helps straighten the knee.',
  cartilage: 'Articular cartilage covers the bone ends, helping the joint surfaces glide and distribute load.',
  femoral_cartilage: 'Femoral cartilage helps the joint surfaces glide with less friction and spreads contact forces.',
  medial_tibial_cartilage: 'Tibial cartilage helps the joint surfaces glide and spreads contact forces.',
  lateral_tibial_cartilage: 'Tibial cartilage helps the joint surfaces glide and spreads contact forces.',
  menisci: 'The menisci help distribute load, absorb shock, and improve the fit between the femur and tibia.',
  ligaments: 'Knee ligaments connect bone to bone and help guide and limit joint motion.',
  muscles: 'Muscles create and control movement around the knee. Ask about a specific muscle for its role.',
  tendons: 'Tendons connect muscle to bone and transmit muscle force to move or stabilize the joint.',
  nerves: 'Nerves carry movement commands and sensory information between the leg and nervous system.',
  vessels: 'Blood vessels carry blood to and from the tissues around the knee.'
};

function findMentions(text) {
  const found = [];
  const spans = [];
  for (const [name, id] of Object.entries(aliases).sort(([a], [b]) => b.length - a.length)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const match of text.matchAll(new RegExp('\\b' + escaped + '\\b', 'gi'))) {
      const start = match.index, end = start + match[0].length;
      if (spans.some(([left, right]) => start < right && end > left)) continue;
      spans.push([start, end]);
      if (!found.includes(id)) found.push(id);
    }
  }
  return found;
}

export function localAction(text, context, scene = {}) {
  const word = text.trim().toLowerCase().replace(/[.!?]+$/, '');
  const target = raw => {
    const key = raw.replace(/^(?:the|this|that) /, '');
    return (['it', 'this', 'that'].includes(raw) || /^(?:this|that) (?:part|ligament|bone|layer|tissue)$/.test(raw)) ? context : aliases[key] ?? (key === 'part' ? context : undefined);
  };
  const usageQuestion = word.match(/^(?:how do i|how can i|how to|where do i) (.+)$/);
  if (usageQuestion) {
    const request = usageQuestion[1];
    const topic = findMentions(request)[0] ?? context;
    if (/\b(?:hide|remove|turn off)\b/.test(request) && topic) {
      const group = Object.entries(structures).find(([, members]) => Object.hasOwn(members, topic))?.[0];
      return { action: 'answer', answer: `To hide ${targets[topic]}, open Anatomy, expand ${layers[group] ?? 'its layer'}, then switch it off. Or ask “hide ${targets[topic]}” to do it directly.` };
    }
    if (/\b(?:show|restore|turn on)\b/.test(request) && topic) {
      const group = Object.entries(structures).find(([, members]) => Object.hasOwn(members, topic))?.[0];
      return { action: 'answer', answer: `To show ${targets[topic]}, open Anatomy, expand ${layers[group] ?? 'its layer'}, then switch it on. Or ask “show ${targets[topic]}” to do it directly.` };
    }
    if (/\b(?:transparent|opacity|fade)\b/.test(request) && topic) return { action: 'answer', answer: `Double-click or right-click ${targets[topic]} and use its opacity slider, or ask Nova to make it transparent.` };
    if (/\b(?:bend|flex|angle)\b/.test(request)) return { action: 'answer', answer: 'Open Anatomy and move the Flexion slider, or ask for an angle such as “bend to 45 degrees.”' };
    if (/\b(?:rotate|turn the view|zoom)\b/.test(request)) return { action: 'answer', answer: 'Drag the model to rotate it; scroll or pinch to zoom. Use the view buttons for Front, Side, Back, or 3D.' };
  }
  const asksAnatomy = /^(?:what does\b|what is\b|what are\b|why\b|how does\b|how do\b|explain\b|describe\b|tell me about\b|can you explain\b|could you explain\b)/.test(word) || /\b(?:purpose|function|role) of\b/.test(word);
  if (asksAnatomy && !/\b(?:hide|show|remove|restore|isolate|focus|make|set|bend|flex|rotate|change)\b/.test(word)) {
    const topic = findMentions(word)[0] ?? context;
    if (topic && anatomyAnswers[topic]) return { action: 'answer', answer: anatomyAnswers[topic] };
  }
  if (/^(?:undo|undo (?:that|last change)|go back)$/.test(word)) return { action: 'undo' };
  if (/^(?:show all|show everything|restore all layers)$/.test(word)) return { action: 'show_all' };
  if (/^(reset( the)? (scene|model|knee)|start over)$/.test(word)) return { action: 'reset' };
  if (/^(play|animate|loop)( the)? (knee|motion|flexion|bend)$/.test(word)) return { action: 'play' };
  if (/^(stop|pause)( the)? (motion|animation|flexion)$/.test(word)) return { action: 'pause' };
  const relative = word.match(/^(?:bend|flex|increase(?: the)? flexion)(?: the knee)? (?:(?:by )?(\d{1,3}) ?(?:degrees|°)? ?)(more|less)$/);
  if (relative) {
    const amount = Number(relative[1]);
    return validAction({ action: 'flex', degrees: Math.max(0, Math.min(110, (scene.degrees ?? 0) + (relative[2] === 'less' ? -amount : amount))) });
  }
  const flexBy = word.match(/^increase(?: the)? flexion by (\d{1,3})(?: degrees|°)?$/);
  if (flexBy) return validAction({ action: 'flex', degrees: Math.min(110, (scene.degrees ?? 0) + Number(flexBy[1])) });
  const angle = word.match(/^(?:bend|flex|set (?:the )?knee)(?: the knee)?(?: to)? (\d{1,3})(?: ?(?:degrees|°))?$/);
  if (angle) return validAction({ action: 'flex', degrees: +angle[1] });
  const grade = word.match(/^(?:(?:show|generate|apply|set|simulate|display) )?(?:(?:cartilage )?(?:wear|deterioration|cartilage wear|cartilage deterioration) (?:to )?|cartilage grade (?:to )?)?grade ([0-4])(?: cartilage(?: (?:wear|deterioration))?)?$/);
  if (grade) return { action: 'grade', grade: +grade[1] };
  const bareGrade = word.match(/^(?:(?:set|show|apply) )?cartilage grade(?: to)? ([0-4])$/);
  if (bareGrade) return { action: 'grade', grade: +bareGrade[1] };
  const only = word.match(/^(?:show only|only show|keep only) (.+)$/);
  if (only) {
    const ids = findMentions(only[1]);
    if (ids.length > 1) return { action: 'compare', layers: ids.slice(0, 6) };
    if (ids.length === 1) return { action: 'isolate', layer: ids[0] };
  }
  const invisible = word.match(/^make (.+?) invisible$/);
  if (invisible) return validAction({ action: 'hide', layer: target(invisible[1]) });
  const opacity = word.match(/^(?:make|set) (.+?) (?:to )?(?:(\d{1,3})% (?:opacity|opaque)|(\d{1,3})% transparent|(transparent)|(opaque))$/);
  if (opacity) return validAction({ action: 'opacity', layer: target(opacity[1]), percent: opacity[2] ? +opacity[2] : opacity[3] ? 100 - +opacity[3] : opacity[4] ? 30 : 100 });
  const toggle = word.match(/^toggle (.+)$/);
  if (toggle) {
    const id = findMentions(toggle[1])[0] ?? target(toggle[1]);
    if (!id) return null;
    const group = Object.hasOwn(layers, id);
    const parent = Object.entries(structures).find(([, members]) => Object.hasOwn(members, id))?.[0];
    const shown = group ? scene.visible?.[id] !== false : scene.partFlags?.[id] ?? scene.visible?.[parent] !== false;
    return { action: shown ? 'hide' : 'show', layer: id };
  }
  const layer = word.match(/^(show|hide|isolate|remove|restore|focus on|turn on|turn off) (.+)$/);
  if (layer) {
    const action = { remove: 'hide', restore: 'show', 'focus on': 'focus', 'turn on': 'show', 'turn off': 'hide' }[layer[1]] ?? layer[1];
    const ids = findMentions(layer[2]);
    if (ids.length > 1 && action !== 'focus') return ids.map(id => validAction({ action, layer: id })).filter(Boolean);
    return validAction({ action, layer: ids[0] ?? target(layer[2]) });
  }
  const view = word.match(/^(?:show (?:the )?)?(front|side|back|orbit) view$/);
  return view ? { action: 'view', view: view[1] } : null;
}
