import { conditions, safeBatch } from '../src/conditions.js';
import { DurableObject } from 'cloudflare:workers';
import { targets, validAction } from '../src/commands.js';

const DAILY_LIMIT = 100;
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

function json(data, status = 200, allowedOrigin = null) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Vary', 'Origin');
  }
  return Response.json(data, { status, headers });
}

export class NovaQuota extends DurableObject {
  async allowance(reserve = false) {
    return this.ctx.storage.transaction(async storage => {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      const resetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
      const stored = await storage.get('daily');
      let used = stored?.day === day ? stored.used : 0;
      const allowed = used < DAILY_LIMIT;
      if (reserve && allowed) {
        used += 1;
        await storage.put('daily', { day, used });
      }
      return { allowed, usage: { limit: DAILY_LIMIT, remaining: DAILY_LIMIT - used, resetAt } };
    });
  }

  async refund(reservedUntil) {
    return this.ctx.storage.transaction(async storage => {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      const resetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
      const stored = await storage.get('daily');
      const used = stored?.day === day ? stored.used : 0;
      const next = resetAt === reservedUntil ? Math.max(0, used - 1) : used;
      await storage.put('daily', { day, used: next });
      return { limit: DAILY_LIMIT, remaining: DAILY_LIMIT - next, resetAt };
    });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/nova') return env.ASSETS.fetch(request);
    const origin = request.headers.get('Origin');
    const allowedOrigins = new Set([url.origin, ...(env.NOVA_PAGES_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)]);
    const responseOrigin = origin && allowedOrigins.has(origin) ? origin : null;
    const respond = (data, status = 200) => json(data, status, responseOrigin);
    if (origin && !responseOrigin) return json({ error: 'This site is not approved to use Nova.' }, 403);
    if (request.method === 'OPTIONS') {
      if (!responseOrigin) return json({ error: 'Use Nova from the studio.' }, 403);
      return new Response(null, { status: 204, headers: {
        'Access-Control-Allow-Origin': responseOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
      } });
    }
    const quota = env.QUOTA.getByName('shared');
    if (request.method === 'GET') return respond(await quota.allowance());
    if (request.method !== 'POST') return respond({ error: 'Method unavailable.' }, 405);
    if (!origin || !responseOrigin) return respond({ error: 'Use Nova from the studio.' }, 403);
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) return respond({ error: 'Send a JSON prompt.' }, 415);

    const reader = request.body?.getReader();
    if (!reader) return respond({ error: 'Enter a short scene command.' }, 400);
    const decoder = new TextDecoder();
    let raw = '', bytes = 0;
    let prompt, selected, scene, history = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 6144) {
          await reader.cancel();
          return respond({ error: 'The prompt is too long.' }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      const input = JSON.parse(raw + decoder.decode());
      prompt = input.prompt?.trim();
      history = Array.isArray(input.history) ? input.history.slice(-6)
        .filter(item => ['user', 'assistant'].includes(item?.role) && typeof item?.text === 'string')
        .map(item => ({ role: item.role, content: item.text.slice(0, 200) })) : [];
      scene = {
        conditions: Object.keys(conditions).filter(id=>input.conditions?.[id]===true),
        degrees: Number.isInteger(input.degrees) && input.degrees >= 0 && input.degrees <= 110 ? input.degrees : 0,
        grade: Number.isInteger(input.grade) && input.grade >= 0 && input.grade <= 4 ? input.grade : 0,
        angle: ['front', 'side', 'back', 'orbit'].includes(input.angle) ? input.angle : 'orbit'
      };
      if (typeof input.selected === 'string' && Object.hasOwn(targets, input.selected)) selected = input.selected;
    } catch {
      return respond({ error: 'Enter a short scene command.' }, 400);
    }
    if (typeof prompt !== 'string' || !prompt || prompt.length > 240) {
      return respond({ error: 'Enter a command of up to 240 characters.' }, 400);
    }

    const asksForInformation = /^(?:(?:can|could|would) you (?:please )?)?(?:what|why|how|where|when|who|which|explain|describe|tell me|what's|whats|who's|how's)\b/i.test(prompt.trim()) || /\b(?:purpose|function|role) of\b/i.test(prompt) || /\?\s*$/.test(prompt);
    const actionVerb = '(?:add|simulate|illustrate|clear|visualize|hide|show|remove|restore|isolate|focus|make|set|change|bend|flex|turn|rotate|compare|display|apply|generate|reset|undo|play|pause|increase|decrease|adjust|switch)';
    const beginsWithAction = new RegExp('^(?:please\\s+)?' + actionVerb + '\\b', 'i').test(prompt)
      || new RegExp('^(?:can|could|would) you (?:please\\s+)?' + actionVerb + '\\b', 'i').test(prompt);
    const followsQuestionWithAction = new RegExp('(?:\\b(?:then|and then|and)\\s+|[.!?]\\s*)' + actionVerb + '\\b', 'i').test(prompt);
    const requestsSceneChange = beginsWithAction || followsQuestionWithAction || (!asksForInformation && new RegExp('\\b' + actionVerb + '\\b', 'i').test(prompt));
    const questionOnly = asksForInformation && !requestsSceneChange;

    const { allowed, usage } = await quota.allowance(true);
    if (!allowed) return respond({ usage, error: 'Today’s shared AI allowance is used up. Quick commands and manual controls still work.' }, 429);
    try {
      const result = await env.AI.run(MODEL, {
        messages: [
          { role: 'system', content: [
            'Return a single JSON object {"commands":[...],"answer":""} for requests in an anatomy viewer. At most 5 ordered commands. First determine whether the user asks a question, requests scene changes, or both. For a question without an explicit scene change, commands MUST be []. Never change the scene merely because a question names an anatomy structure. For mixed requests, answer the question AND return only the explicitly requested changes. Always put explanations in answer, even when commands are also returned. Speak directly to the user in a concise, conversational way. If the user names a structure, answer about that named structure rather than a previously selected one.',
            'Supported: {"action":"show|hide|isolate|focus","layer":target}, {"action":"opacity","layer":target,"percent":1-100},',
            '{"action":"flex","degrees":0-110}, {"action":"grade","grade":0-4}, {"action":"view","view":"front|side|back|orbit"},',
            '{"action":"reset"}, {"action":"play"}, {"action":"pause"}, {"action":"undo"}, {"action":"show_all"}, {"action":"compare","layers":[target,target]}. Use only one exact action per command and integer values.',
            'A transparency of 70% means an opacity of 30%. Resolve relative commands against scene, for example bend 15 more means current degrees plus 15, clamped to 110. Use compare for show only several structures. Use selected for pronouns like it, this, or that unless the request names a target.',
            'Illustrations use {"action":"condition","id":"fracture","enabled":true} or false to remove, or {"action":"clear_conditions"}. Available IDs: '+JSON.stringify(Object.fromEntries(Object.entries(conditions).map(([k,v])=>[k,v.label])))+'. Only upper tibial shaft fracture and radial meniscus tears are available. Ask for a side if unclear. Unsupported changes require empty commands and a brief explanation. Never say an edit was applied, the viewer confirms edits.',
            'Target IDs and names: ' + JSON.stringify(targets) + '. Explain general anatomy in up to two plain sentences. For injury, diagnosis, or treatment questions, limit the answer to general educational anatomy. The joint is MRI-derived; muscle and vessel overlays use a reference atlas; nerves, tendons, motion and wear are illustrative. Do not invent scene details.'
          ].join(' ') },
          ...history,
          { role: 'user', content: JSON.stringify({ request: prompt, selected, scene }) }
        ],
        max_tokens: 340,
        temperature: .1
      });
      const output = result.response ?? result.choices?.[0]?.message?.content ?? result;
      let response;
      if (typeof output === 'string') {
        const clean = output.trim().replace(/^`{3}(?:json)?\s*|\s*`{3}$/gi, '');
        try {
          response = JSON.parse(clean);
        } catch {
          const objectText = clean.match(/\{[\s\S]*\}/)?.[0];
          try { response = objectText ? JSON.parse(objectText) : null; } catch { response = null; }
          if (!response) response = { commands: [], answer: questionOnly ? clean.slice(0, 420) : 'I couldn’t safely turn that into a scene change. Try naming a structure and the change you want.' };
        }
      } else response = output;
      const commands = safeBatch(prompt,Array.isArray(response?.commands) ? response.commands.map(validAction) : [], selected);
      if (/^\s*(?:please\s+)?(?:show only|only show|keep only)\b/i.test(prompt)) {
        const firstOther = commands.findIndex(command => command.action !== 'show');
        const count = firstOther < 0 ? commands.length : firstOther;
        const ids = [...new Set(commands.slice(0, count).map(command => command.layer))];
        if (ids.length > 1) commands.splice(0, count, { action: 'compare', layers: ids });
        else if (ids.length === 1) commands.splice(0, count, { action: 'isolate', layer: ids[0] });
      }
      let answer = typeof response?.answer === 'string' ? response.answer.trim().slice(0, 420) : '';
      if (questionOnly) commands.length = 0;
      if (response?.commands?.length && !commands.length && !questionOnly) answer='I couldn’t match that change to the model. Try a condition from the Conditions tab.';
      if (questionOnly && !answer) {
        const promptLower = prompt.toLowerCase();
        const namedTopic = Object.keys(targets).sort((a, b) => targets[b].length - targets[a].length).find(id => promptLower.includes(targets[id].toLowerCase()));
        const topic = namedTopic ?? selected;
        const facts = {
          acl: 'The ACL helps limit forward movement and rotation of the tibia relative to the femur, contributing to knee stability.',
          pcl: 'The PCL helps limit backward movement of the tibia relative to the femur and contributes to knee stability.',
          mcl: 'The MCL supports the inner side of the knee and helps resist forces that push the knee inward.',
          lcl: 'The LCL supports the outer side of the knee and helps resist forces that push the knee outward.',
          medial_meniscus: 'The medial meniscus is a crescent-shaped fibrocartilage pad that helps distribute load, absorb shock, and improve fit between the femur and tibia.',
          lateral_meniscus: 'The lateral meniscus is a crescent-shaped fibrocartilage pad that helps distribute load, absorb shock, and improve fit between the femur and tibia.',
          femoral_cartilage: 'Articular cartilage covers the end of the femur, helping the joint surfaces glide with less friction and spread contact forces.',
          medial_tibial_cartilage: 'Articular cartilage covers the tibial joint surface, helping it glide against the femur and spread contact forces.',
          lateral_tibial_cartilage: 'Articular cartilage covers the tibial joint surface, helping it glide against the femur and spread contact forces.',
          cartilage: 'Articular cartilage covers the ends of bones in the joint, helping the surfaces glide and distribute load.',
          tibial_nerve: 'The tibial nerve carries motor and sensory signals through the back of the knee toward the lower leg and foot.',
          fibular_nerve: 'The common fibular nerve passes around the outer side of the knee and carries signals to and from parts of the lower leg and foot.',
          medial_sural_nerve: 'The medial sural cutaneous nerve branches near the back of the knee and provides sensation to part of the calf.',
          popliteal_artery: 'The popliteal artery carries blood through the back of the knee and supplies branches to the lower leg.',
          popliteal_vein: 'The popliteal vein returns blood from the lower leg through the back of the knee.',
          patella: 'The patella protects the front of the knee and improves the leverage of the quadriceps during knee extension.',
          femur: 'The femur forms the upper part of the knee joint and transfers load between the hip and lower leg.',
          tibia: 'The tibia is the main weight-bearing bone below the knee and forms the lower part of the joint.',
          patellar_ligament: 'The patellar tendon connects the kneecap to the tibia and transmits quadriceps force to straighten the knee.',
          quadriceps_tendon: 'The quadriceps tendon connects the quadriceps muscles to the kneecap and helps transmit force to straighten the knee.',
          menisci: 'The menisci are fibrocartilage pads that help distribute load, absorb shock, and improve the fit of the knee joint.',
          ligaments: 'The knee ligaments connect bone to bone and help guide and limit joint motion.',
          muscles: 'Muscles create and control movement around the knee; the specific role depends on which muscle you mean.',
          tendons: 'Tendons connect muscle to bone and transmit muscle force to move or stabilize the joint.',
          nerves: 'Nerves carry movement commands and sensory information between the leg and the nervous system.',
          vessels: 'Blood vessels carry blood to and from the tissues around the knee.'
        };
        if (!topic) answer = 'Which knee structure would you like me to explain?';
        else if (/\b(?:what does|what is|what are|purpose|function|role|why|how does|explain|describe)\b/i.test(prompt)) {
          answer = facts[topic] || `The ${targets[topic]} is part of the knee. I don’t have a reliable role description for that structure yet.`;
        } else answer = `I don’t have a reliable answer for that specific detail yet. I can explain the general role of the ${targets[topic]}.`;
      }
      return respond({ commands, answer, usage });
    } catch {
      const currentUsage = await quota.refund(usage.resetAt);
      return respond({ usage: currentUsage, error: 'Hosted AI is temporarily unavailable. Quick commands and manual controls still work.' }, 503);
    }
  }
};
