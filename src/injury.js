// All distances in the UI are mm. The renderer uses meters.
export const types = {bone:'fracture',cartilage:'defect',ligaments:'tear',tendons:'tear',menisci:'tear',muscles:'tear',nerves:'compression',vessels:'narrowing'};
export const title = e => e.kind==='fracture' ? e.pattern+' fracture' : e.kind==='tear' ? e.pattern+' tear' : e.kind;
const answer = answer => ({action:'answer',answer});
export function pointCommand(text, site, current) {
  const s=text.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/^(?:(?:can|could|would) you )?(?:please )?/,'');
  if (/^(what|why|how|when|where|is|are|does|do|describe|explain|tell|if|should|i |my )\b/.test(s) || /\b(not|never|without|avoid|don.t)\b/.test(s)) return null;
  const local=/\b(here|this spot|this point|at the marker|right there)\b/.test(s);
  const injury=/\b(fracture[ds]?|break|broken|crack|spiral|oblique|transverse|tear|torn|rupture|rip|injure|damage|defect|lesion|wear|compress\w*|pinch\w*|narrow\w*|stenosis|separate|displace\w*|gap)\b/.test(s);
  const adjust=/\b(larger|bigger|wider|smaller|narrower|deeper|milder|worse|more severe)\b/.test(s);
  if(!site) return (local&&injury)||/^(separate the fragments|fracture it|tear it|make it a spiral)/.test(s) ? answer('Double-click the exact spot on the model first, then ask in the pop-up.') : null;
  if (current&&/^(clear|remove|heal|restore|repair|undo) (this|it|the injury|the damage|the fracture|the tear|injury here)( injury| damage| fracture| tear| here)?$/.test(s)) return {action:'site',id:site.id,edit:null};
  if (!injury && !(current&&adjust)) return null;
  if(/\b(and|then) (?:show|hide|rotate|focus|bend|explain|remove|add|tear|fracture)\b/.test(s))return answer('Ask for one point edit at a time, then give the next instruction.');
  if (/^(show|hide|clear|remove|reset) all|^undo$|grade [0-4]/.test(s)&&!local) return null;
  const named=s.match(/\b(tibia|fibula|femur|patella|shin|kneecap|acl|pcl|mcl|lcl|medial meniscus|lateral meniscus)\b/)?.[1];
  if(named&&({shin:'tibia',kneecap:'patella'}[named]??named.replace(' ','_'))!==site.id)
    return answer('The point is on a different structure. Double-click the '+named+' first.');
  const kind=types[site.layer];
  if(/^(remove|clear|heal|repair|restore)\b/.test(s)&&injury)return {action:'site',id:site.id,edit:null};
  const mismatch=/fractur|break|broken|spiral|oblique|transverse|fragments/.test(s)&&kind!=='fracture'
    || /tear|torn|rupture|rip\b/.test(s)&&kind!=='tear'
    || /defect|cartilage|wear/.test(s)&&kind!=='defect'
    || /compress|pinch|narrowing|stenosis/.test(s)&&!['compression','narrowing'].includes(kind);

  if (mismatch||/comminuted|avulsion|stress fracture|bucket.handle|root tear|horizontal tear|longitudinal tear/.test(s)) return answer('That edit does not fit this selection. Try “'+kind+' here” or select another structure.');
  if(!/^(?:show|add|give|make|simulate|put|generate|apply|cause|model|create|illustrate|display|injure|damage|fracture|break|crack|tear|rip|rupture|partially|fully|compress|narrow|pinch|separate|displace|set|widen|increase|decrease|a |small|large|spiral|oblique|transverse|defect|partial|complete|larger|smaller)\b/.test(s)) return null;
  if(!current&&/fragment|gap|displace/.test(s)&&!/(fractur|break|broken)/.test(s))return answer('Create a fracture here first, then set the gap in millimeters.');

  const pattern=kind==='fracture' ? s.match(/spiral|oblique|transverse/)?.[0] :
    kind==='tear' ? (/complete|fully|full tear|rupture/.test(s)?'complete':/partial/.test(s)?'partial':null) : null;
  const mm=s.match(/(-?\d+(?:\.\d+)?)\s*(?:mm|millimet(?:er|re)s?)\b/);
  const max=kind==='fracture'?10:kind==='defect'?20:8;
  if ((mm && (+mm[1]<.5||+mm[1]>max)) || /\d\s*(cm|inches|%|degrees)/.test(s)) return answer('Use 0.5–'+max+' mm for this illustration.');
  let size=current?.size??(kind==='defect'?8:kind==='tear'?2:3);
  if (/small|mild|slight|hairline/.test(s)) size*=.6;
  else if (/larger|bigger|wider|large|severe|deeper|worse/.test(s)) size*=1.55;
  size=mm?+mm[1]:Math.max(.5,Math.min(max,Math.round(size*10)/10));
  return {action:'site',id:site.id,edit:{site,kind,size,pattern:pattern??current?.pattern??(kind==='fracture'?'oblique':'partial')}};
}
