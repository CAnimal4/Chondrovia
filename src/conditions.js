// A condition maps to a prepared mesh and a camera target in specimen space.
export const conditions = {
  fracture: { label: 'Tibial fracture', part: 'tibia', center: [.009,-.079,.01], distance: .21 },
  acl: { label: 'ACL tear', part: 'acl', center: [.002,.002,.003], distance: .14 },
  pcl: { label: 'PCL tear', part: 'pcl', center: [-.003,-.002,-.013], distance: .14, back: true },
  medial: { label: 'Medial meniscus tear', part: 'medial_meniscus', center: [-.028,-.01,0], distance: .15, above: true },
  lateral: { label: 'Lateral meniscus tear', part: 'lateral_meniscus', center: [.033,-.003,0], distance: .15, above: true },
  effusion: { label: 'Joint effusion', part: 'effusion', center: [0,.036,.025], distance: .31 },
  spurs: { label: 'Osteophytes', part: 'spurs', center: [-.031,-.016,0], distance: .18, side: true }
};

export function conditionAction(id, enabled=true) {
  return { action:'condition', id, enabled };
}

const answer = text => ({ action:'answer', answer:text });
const unsupported = answer('I can illustrate a tibial fracture, ACL or PCL tears, radial meniscus tears, cartilage loss, joint fluid and bone spurs. Which would you like to see?');

export function parseCondition(word, context) {
  if (/^(?:clear|reset|remove|hide) (?:all |the )?(?:injuries|conditions|changes|damage)$/.test(word)) return {action:'clear_conditions'};
  if (/^(?:what|why|how|when|where|is|does|explain|describe|tell me|could i|can i)\b/.test(word)) return null;
  if (!/\b(?:fractur\w*|broken|break|tear\w*|torn|ruptur\w*|effusion|swelling|swollen|fluid|osteophytes?|spurs?|cartilage loss|injur\w*|sprain\w*|dislocat\w*|cyst|bursitis|arthritis|tendinitis)\b/.test(word)) return null;
  if (/\b(?:don't|never|without|not|except|avoid)\b/.test(word)) return answer('Please name just the change you want to apply or remove.');
  if (!/^(?:show|add|apply|simulate|display|illustrate|generate|create|model|give me|visualize|make|tear|break|remove|clear|hide|heal|restore|reverse|undo|fix)\b/.test(word)) return null;
  const off = /^(remove|clear|hide|heal|restore|reverse|undo|fix)\b/.test(word);
  const ids=[];
  if (/fractur|broken|\bbreak\b/.test(word)) {
    if (/fibul|femur|patell|kneecap|plateau|ankle|stress|spiral|hairline|comminuted/.test(word)) return answer('The fracture model shows an oblique break in the upper tibial shaft. Ask “show a shin fracture” to see it.');
    if (!/shin|tibia/.test(word) && context !== 'tibia' && !off) return answer('I can show a fracture of the upper tibia. Say “show a shin fracture” to apply it.');
    ids.push('fracture');
  }
  if (/tear|torn|ruptur/.test(word)) {
    if (/mcl|lcl|tendon|partial|bucket.handle|horizontal|longitudinal|root tear/.test(word)) return unsupported;
    if (/\bacl\b|anterior cruciate/.test(word)) ids.push('acl');
    if (/\bpcl\b|posterior cruciate/.test(word)) ids.push('pcl');
    if (/menisc/.test(word)) {
      if (/lateral|outer|both/.test(word)) ids.push('lateral');
      if (/medial|inner|both/.test(word)) ids.push('medial');
      if (!/lateral|outer|medial|inner|both/.test(word)) {
        if (context?.endsWith('_meniscus')) ids.push(context.split('_')[0]);
        else return answer('Which side? Try “show a medial meniscus tear” for the inner side or “show a lateral meniscus tear” for the outer side.');
      }
    }
    if (!ids.length && /\b(it|this|that)\b/.test(word)) {
      const key=Object.keys(conditions).find(k=>conditions[k].part===context);
      if (['acl','pcl','medial','lateral'].includes(key)) ids.push(key);
    }
  }
  if (/effusion|swelling|swollen|fluid/.test(word)) ids.push('effusion');
  if (/osteophyte|spur/.test(word)) ids.push('spurs');
  if (/cartilage loss/.test(word)) {
    if (/lateral|outer|patellar|grade (?![0-4]\b)/.test(word)) return answer('The wear model covers the medial compartment at grades 0–4.');
    const wear={action:'grade',grade:off?0:Number(word.match(/grade ([0-4])\b/)?.[1]??3)};
    return ids.length ? [...ids.map(id=>conditionAction(id,!off)),wear] : wear;
  }
  if (!ids.length || /sprain|dislocat|cyst|bursitis|tendinitis/.test(word)) return unsupported;
  const actions=ids.map(id=>conditionAction(id,!off));
  return actions.length===1 ? actions[0] : actions;
}

export function safeBatch(prompt, commands, selected = null) {
  if (!Array.isArray(commands) || commands.length>5 || commands.some(c=>!c)) return [];
  if (/\b(?:don't|do not|never|without|avoid)\b/i.test(prompt)) return [];
  if (!/^(?:(?:can|could|would) you )?(?:please )?(?:hide|show|remove|restore|isolate|focus|make|set|change|bend|flex|turn|rotate|compare|display|apply|generate|reset|undo|play|pause|increase|decrease|adjust|switch|add|simulate|illustrate|clear|highlight|fade|visualize|bring|let me see|give me)\b/i.test(prompt.trim()) && !/\b(?:and then|then|and) (?:show|hide|focus|isolate|bend|apply|add)\b/i.test(prompt)) return [];
  const edits = commands.filter(c=>c.action==='condition');
  const request = prompt.trim().toLowerCase().replace(/^(?:(?:can|could|would) you )?(?:please )?/, '');
  const parsed = parseCondition(request, selected);
  if (parsed?.action==='answer') return [];
  if (edits.length) {
    // Never substitute a different injury or a different side for the requested one.
    const expected = [parsed].flat();
    if (edits.some(edit=>!expected.some(c=>c?.id===edit.id && c.enabled===edit.enabled))) return [];
  }
  if (commands.some(c=>c.action==='grade') && /lateral|outer|patellar/i.test(prompt)) return [];
  if (commands.some(c=>c.action==='undo') && commands.length>1) return [];
  return commands;
}
