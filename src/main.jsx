import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createScene } from './scene.js';
import { layers, structures, targets, localAction, validAction } from './commands.js';
import './style.css';

const names = Object.keys(layers);
const apiBase = (import.meta.env.VITE_NOVA_API_BASE_URL ?? '').replace(/\/+$/, '');
const apiUrl = `${apiBase}/api/nova`;
const appBase = import.meta.env.BASE_URL;
const allLayers = Object.fromEntries(names.map(id => [id, true]));
const initialParts = {};
const initialLayers = { ...allLayers, muscles: false, nerves: false, vessels: false, tendons: false };
const colors = { bone: '#bd9e78', cartilage: '#4b9189', menisci: '#84a69e', ligaments: '#b27862', muscles: '#9d4d50', nerves: '#b49247', vessels: '#775980', tendons: '#a39b82' };
const grades = ['Smooth surface', 'Early surface changes', 'Patchy surface wear', 'More extensive wear', 'Severe surface loss'];

function App() {
  const [visible, setVisible] = useState(initialLayers);
  const [partFlags, setPartFlags] = useState(initialParts);
  const [opacity, setOpacity] = useState({});
  const [degrees, setDegrees] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [popup, setPopup] = useState(null);
  const [contextPart, setContextPart] = useState(null);
  const [expanded, setExpanded] = useState({});
  const popupInput = useRef(null);
  const popupElement = useRef(null);
  const popupDrag = useRef(null);
  const requestActive = useRef(false);
  const lastTarget = useRef(null);
  const history = useRef([]);
  const [grade, setGrade] = useState(0);
  const [panel, setPanel] = useState(() => !matchMedia('(max-width: 670px)').matches);
  const [angle, setAngle] = useState('orbit');
  const [inspectorTab, setInspectorTab] = useState('layers');
  const [loading, setLoading] = useState('Loading knee model…');
  const [prompt, setPrompt] = useState('');
  const [message, setMessage] = useState('');
  const [chat, setChat] = useState([]);
  const [usage, setUsage] = useState(null);
  const [novaInfo, setNovaInfo] = useState(false);
  const [busy, setBusy] = useState(false);
  const host = useRef(null);
  const scene = useRef(null);
  const help = useRef(null);

  useEffect(() => {
    try {
      scene.current = createScene(host.current, () => setLoading(''), () => setLoading('The bone model couldn’t load. Reload to try again.'));
    } catch {
      setLoading('This browser couldn’t start 3D rendering.');
    }
    const signal = new AbortController();
    const refreshUsage = () => fetch(apiUrl, { signal: signal.signal, cache: 'no-store' }).then(r => r.json()).then(data => setUsage(data.usage ?? null)).catch(() => {});
    refreshUsage();
    window.addEventListener('focus', refreshUsage);
    return () => { window.removeEventListener('focus', refreshUsage); signal.abort(); scene.current?.dispose(); };
  }, []);

  useEffect(() => { scene.current?.update(visible, partFlags, opacity, grade); }, [visible, partFlags, opacity, grade]);
  useEffect(() => { scene.current?.pose(degrees); }, [degrees]);
  useEffect(() => {
    if (!playing) return;
    let frame;
    const start = performance.now();
    const duration = 3800;
    const tick = now => {
      const elapsed = (now - start) % duration;
      setDegrees(Math.round(50 - 50 * Math.cos(elapsed / duration * Math.PI * 2)));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  useEffect(() => {
    function openNova(event) {
      if (event.target.closest?.('.nova-popup, input, textarea, dialog[open]')) return;
      event.preventDefault();
      const x = event.clientX || window.innerWidth / 2;
      const y = event.clientY || window.innerHeight / 2;
      const part = event.target.closest?.('[data-nova-part]')?.dataset.novaPart ?? (host.current?.contains(event.target) ? scene.current?.partAt(x, y) : null);
      setContextPart(part ?? null);
      setMessage('');
      setPopup({ left: x + 8, top: y + 8, anchorX: x, anchorY: y, dragged: false });
    }
    function closeOnEscape(event) { if (event.key === 'Escape') setPopup(null); }
    function closeOutside(event) { if (!event.target.closest?.('.nova-popup')) setPopup(null); }
    document.addEventListener('dblclick', openNova);
    document.addEventListener('contextmenu', openNova);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('dblclick', openNova);
      document.removeEventListener('contextmenu', openNova);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);
  useEffect(() => { if (popup) popupInput.current?.focus(); }, [Boolean(popup)]);
  useEffect(() => {
    if (!popup) return;
    const reposition = () => {
      const rect = popupElement.current?.getBoundingClientRect();
      if (!rect) return;
      const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
      const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
      const anchoredTop = popup.anchorY + 8;
      const preferredTop = !popup.dragged && anchoredTop + rect.height > window.innerHeight - 8
        ? popup.anchorY - rect.height - 8 : popup.top;
      const left = Math.max(8, Math.min(popup.left, maxLeft));
      const top = Math.max(8, Math.min(preferredTop, maxTop));
      if (Math.abs(left - popup.left) > 1 || Math.abs(top - popup.top) > 1) {
        setPopup(current => current ? { ...current, left, top } : current);
      }
    };
    const frame = requestAnimationFrame(reposition);
    window.addEventListener('resize', reposition);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', reposition); };
  }, [popup, chat, busy, novaInfo]);
  useEffect(() => { scene.current?.view(angle); }, [angle]);

  function startPopupDrag(event) {
    if (event.target.closest('button')) return;
    event.preventDefault();
    popupDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: popup.left, top: popup.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePopup(event) {
    const drag = popupDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = popupElement.current?.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - (rect?.width ?? 314) - 8);
    const maxTop = Math.max(8, window.innerHeight - (rect?.height ?? 220) - 8);
    setPopup(current => current ? {
      ...current,
      left: Math.max(8, Math.min(drag.left + event.clientX - drag.x, maxLeft)),
      top: Math.max(8, Math.min(drag.top + event.clientY - drag.y, maxTop)),
      dragged: true
    } : current);
  }

  function endPopupDrag(event) {
    if (popupDrag.current?.pointerId === event.pointerId) popupDrag.current = null;
  }

  function chooseView(view) {
    setAngle(view);
    scene.current?.view(view);
  }

  function chooseGrade(next) {
    setGrade(next);
    setLayer('cartilage', true);
  }

  function setLayer(id, checked) {
    setVisible(old => ({ ...old, [id]: checked }));
    setPartFlags(old => Object.fromEntries(Object.entries(old).filter(([part]) => !Object.hasOwn(structures[id], part))));
  }

  function changeOpacity(layer, percent) {
    setOpacity(old => {
      const next = { ...old, [layer]: percent };
      for (const part of Object.keys(structures[layer] ?? {})) delete next[part];
      return next;
    });
  }

  function apply(command) {
    const { action, layer } = command;
    let feedback = '';
    if (layer) lastTarget.current = layer;
    if (action === 'undo') {
      const old = history.current.pop();
      if (!old) return 'There is no recent change to undo.';
      setVisible(old.visible);
      setPartFlags(old.partFlags);
      setOpacity(old.opacity);
      setGrade(old.grade);
      setDegrees(old.degrees);
      setPlaying(false);
      chooseView(old.angle);
      lastTarget.current = old.lastTarget;
      feedback = 'Undid the last change.';
    } else if (action === 'show_all') {
      showAll();
      feedback = 'Showing all layers.';
    } else if (action === 'compare') {
      setVisible(Object.fromEntries(names.map(id => [id, command.layers.includes(id)])));
      setPartFlags(Object.fromEntries(command.layers.filter(id => !Object.hasOwn(layers, id)).map(id => [id, true])));
      feedback = 'Showing ' + command.layers.map(id => targets[id]).join(' and ') + '.';
    } else if (action === 'grade') {
      chooseGrade(command.grade);
      feedback = 'Set the illustrative cartilage wear to grade ' + command.grade + '.';
    } else if (action === 'reset') {
      setGrade(0);
      setVisible(initialLayers);
      setPartFlags(initialParts);
      setOpacity({});
      setPlaying(false);
      setDegrees(0);
      chooseView('orbit');
      feedback = 'Restored the original view and layers.';
    } else if (action === 'view') {
      chooseView(command.view);
      feedback = 'Switched to the ' + command.view + ' view.';
    } else if (action === 'flex' || action === 'play' || action === 'pause') {
      setPlaying(action === 'play');
      if (action === 'flex') setDegrees(command.degrees);
      feedback = action === 'flex' ? 'Set the knee angle to ' + command.degrees + '°.' : action === 'play' ? 'Started the flexion preview.' : 'Paused the flexion preview.';
    } else if (action === 'focus') {
      scene.current?.focus(layer);
      feedback = 'Focused on ' + targets[layer] + '.';
    } else if (action === 'opacity') {
      changeOpacity(layer, command.percent);
      feedback = 'Set ' + targets[layer] + ' to ' + command.percent + '% opacity.';
    } else {
      if (action === 'isolate') {
        const group = Object.hasOwn(layers, layer);
        setVisible(Object.fromEntries(names.map(id => [id, group && id === layer])));
        setPartFlags(group ? {} : { [layer]: true });
      } else if (Object.hasOwn(layers, layer)) {
        setLayer(layer, action === 'show');
      } else {
        setPartFlags(old => ({ ...old, [layer]: action === 'show' }));
      }
      feedback = { show: 'Showing ', hide: 'Hid ', isolate: 'Showing only ' }[action] + targets[layer] + '.';
    }
    setMessage(feedback);
    return feedback;
  }

  function showAll() {
    setVisible(allLayers);
    setPartFlags({});
    setOpacity({});
  }

  function applyBatch(commands) {
    if (commands.some(command => command.action !== 'undo')) {
      history.current = [...history.current.slice(-11), { visible, partFlags, opacity, grade, degrees, angle, lastTarget: lastTarget.current }];
    }
    return commands.map(apply);
  }

  function addChatMessage(role, text) {
    if (!text) return;
    setChat(old => [...old.slice(-11), { id: Date.now() + Math.random(), role, text }]);
  }

  function runQuickAction(command) {
    const feedback = applyBatch([command])[0];
    addChatMessage('assistant', feedback);
  }

  async function ask(event, selected = null) {
    event.preventDefault();
    const value = prompt.trim();
    if (!value || requestActive.current) return;
    setPrompt('');
    addChatMessage('user', value);
    const context = selected ?? lastTarget.current;
    const quick = localAction(value, context, { degrees, grade, angle, visible, partFlags });
    if (quick) {
      if (!Array.isArray(quick) && quick.action === 'answer') addChatMessage('assistant', quick.answer);
      else {
        const feedback = applyBatch(Array.isArray(quick) ? quick : [quick]);
        addChatMessage('assistant', feedback.join(' '));
      }
      return;
    }
    requestActive.current = true;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: value, selected: context, degrees, grade, angle,
          history: chat.slice(-6).map(({ role, text }) => ({ role, text: text.slice(0, 140) })) }),
        signal: AbortSignal.timeout(18000)
      });
      const result = await response.json();
      if (result.usage) setUsage(result.usage);
      const commands = (result.commands ?? []).slice(0, 5).map(validAction).filter(Boolean);
      const changes = commands.length ? applyBatch(commands) : [];
      const reply = [result.answer, ...changes].filter(Boolean).join(' ');
      addChatMessage('assistant', reply || result.error || 'I couldn’t answer that yet. Try naming a knee structure or describing one change.');
    } catch {
      fetch(apiUrl, { cache: 'no-store' }).then(r => r.json()).then(data => setUsage(data.usage ?? null)).catch(() => {});
      addChatMessage('assistant', 'I couldn’t reach the hosted AI just now. You can still use simple commands like “hide ligaments” or the anatomy controls.');
    } finally {
      requestActive.current = false;
      setBusy(false);
    }
  }

  const parentLayer = names.find(id => Object.hasOwn(structures[id], contextPart));
  const selectedOpacity = opacity[contextPart] ?? opacity[parentLayer] ?? 100;

  return <>
    <header className="topbar">
      <div className="brand"><img className="brand-mark" src={`${appBase}chondrovia-mark.png`} alt="" />Chondrovia</div>
      
      <button className="panel-toggle" aria-expanded={panel} aria-controls="studio-controls" onClick={() => setPanel(open => !open)}>{panel ? 'Hide controls' : 'Show controls'}</button>
      <button className="help-button" onClick={() => help.current.showModal()}><span aria-hidden="true">?</span> Help</button>
    </header>
    <main className="workspace">
      <section className="viewport" aria-label="Interactive knee model">
        <div className="canvas" ref={host}></div>
        {loading && <div role="status" className="loading">{loading}</div>}
        {!loading && !names.some(id => visible[id]) && <div className="loading">All layers are hidden.</div>}
        <div className="camera">
          <div className="camera-controls" aria-label="Camera angle">
            {[['orbit','3D'],['front','Front'],['side','Side'],['back','Back']].map(([id, label]) =>
              <button key={id} aria-pressed={angle === id} onClick={() => chooseView(id)}>{label}</button>
            )}
          </div>

        </div>
        <div className="credit-meter" title="Hosted AI requests shared by everyone using Chondrovia today. Simple local commands do not use this allowance.">
          <div><span>Shared AI</span><span>{usage ? usage.remaining + ' / ' + usage.limit : 'Offline'}</span></div>
          {usage ? <meter min={0} max={usage.limit} value={usage.remaining} aria-label="Shared hosted AI requests remaining today" /> : <span className="meter-offline" aria-hidden="true" />}
        </div>
      </section>
      <aside className="inspector" id="studio-controls" hidden={!panel}>
        <nav className="inspector-tabs" aria-label="Viewer controls">
          <button aria-pressed={inspectorTab === 'layers'} onClick={() => setInspectorTab('layers')}>Anatomy</button>
          <button aria-pressed={inspectorTab === 'nova'} onClick={() => setInspectorTab('nova')}>Nova</button>
        </nav>
        <section hidden={inspectorTab !== 'layers'}>
          <div className="section-head"><h2>Layers</h2><button className="text-button" onClick={showAll}>Show all</button></div>
          <div className="layers">
            {names.map(id => <div className="layer-group" key={id} data-nova-part={id}>
              <div className="layer">
                <button className="disclosure" aria-expanded={!!expanded[id]} aria-label={'Expand ' + layers[id]}
                  onClick={() => setExpanded(old => ({ ...old, [id]: !old[id] }))}>{expanded[id] ? '⌄' : '›'}</button>
                <span className="swatch" style={{backgroundColor: colors[id]}}></span>
                <label className="layer-control">
                  <span>{layers[id]}</span>
                  <input type="checkbox" role="switch" checked={visible[id]} onChange={e => setLayer(id, e.target.checked)} />
                  <span className="switch" aria-hidden="true"></span>
                </label>
              </div>
              {expanded[id] && <div className="subparts">
                {Object.entries(structures[id]).map(([part, label]) =>
                  <label key={part} data-nova-part={part}>
                    <span>{label}</span><input type="checkbox" checked={partFlags[part] ?? visible[id]}
                      onChange={e => { const checked = e.target.checked; setPartFlags(old => ({ ...old, [part]: checked })); }} />
                  </label>
                )}
              </div>}
            </div>)}
          </div>
        </section>
        <section hidden={inspectorTab !== 'layers'}>
          <h2>Cartilage wear</h2>
          <div className="grade-detail"><span>GRADE</span><span>{grades[grade]}</span></div>
          <div className="grades" aria-label="Cartilage wear grade">
            {grades.map((label, i) => <button key={label} aria-label={'Grade ' + i + ' · ' + label} aria-pressed={grade === i} onClick={() => chooseGrade(i)}>{i}</button>)}
          </div>
        </section>
        <section className="motion" hidden={inspectorTab !== 'layers'}>
          <div className="section-head"><h2>Flexion</h2><button className="text-button" aria-pressed={playing} onClick={() => setPlaying(value => !value)}>{playing ? 'Pause' : 'Play'}</button></div>
          <label><span>Joint angle</span><output>{degrees}°</output><input type="range" min="0" max="110" value={degrees} onChange={e => { setPlaying(false); setDegrees(Number(e.target.value)); }} /></label>
          
        </section>
        <section className="nova" hidden={inspectorTab !== 'nova'}>
          <ChatThread chat={popup ? [] : chat} busy={popup ? false : busy} />
          <form className="nova-composer" onSubmit={event => ask(event)}>
            <input aria-label="Ask Nova" maxLength={240} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Ask Nova…" />
            <button className="nova-info-toggle" type="button" aria-label="Nova help and examples" aria-expanded={novaInfo} onClick={() => setNovaInfo(open => !open)}>i</button>
            <button type="submit" aria-label="Send to Nova" disabled={busy || !prompt.trim()}>↑</button>
          </form>
          {novaInfo && <NovaInfo usage={usage} onClose={() => setNovaInfo(false)} />}
        </section>
      </aside>
    </main>
    {popup && <section ref={popupElement} className="nova nova-popup" role="dialog" aria-label="Nova contextual commands" style={{ left: popup.left, top: popup.top }}>
      <div className="popup-heading" onPointerDown={startPopupDrag} onPointerMove={movePopup} onPointerUp={endPopupDrag} onPointerCancel={endPopupDrag}>
        <h2>{contextPart ? targets[contextPart] : 'Nova'}</h2>
        <button type="button" onClick={() => setPopup(null)} aria-label="Close Nova">×</button>
      </div>
      <form className="nova-composer" onSubmit={event => ask(event, contextPart)}>
        <input ref={popupInput} value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={240} placeholder="Ask Nova…" aria-label="Context command" />
        <button className="nova-info-toggle" type="button" aria-label="Nova help and examples" aria-expanded={novaInfo} onClick={() => setNovaInfo(open => !open)}>i</button>
        <button type="submit" aria-label="Apply command" disabled={busy || !prompt.trim()}>↑</button>
      </form>
      {novaInfo && <NovaInfo usage={usage} onClose={() => setNovaInfo(false)} />}
      <ChatThread chat={chat} busy={busy} />
      {contextPart && <div className="quick-actions">
        <button onClick={() => runQuickAction({action:'hide', layer:contextPart})}>Hide</button>
        <button onClick={() => runQuickAction({action:'opacity',layer:contextPart,percent:selectedOpacity === 100 ? 25 : 100})}>{selectedOpacity === 100 ? 'Fade' : 'Restore opacity'}</button>
        <button onClick={() => runQuickAction({action:'focus',layer:contextPart})}>Focus</button>
      </div>}
      {contextPart && <label className="opacity-control"><span>Opacity</span><input type="range" min="5" max="100" value={selectedOpacity} onChange={e => changeOpacity(contextPart, Number(e.target.value))} /><output>{selectedOpacity}%</output></label>}
    </section>}
    <dialog ref={help} className="help-dialog">
      <form method="dialog">
        <div className="section-head"><h2>Quick guide</h2><button type="submit" aria-label="Close help">×</button></div>
        <dl>
          <dt>Explore</dt><dd>Drag to turn the knee. Scroll or pinch to zoom. Choose 3D, Front, Side, or Back for a preset view.</dd>
          <dt>Layers</dt><dd>Use a switch to show or hide an anatomy group. Open its arrow to control individual structures; hiding outer layers helps reveal deeper ones.</dd>
          <dt>Wear</dt><dd>Choose grade 0–4 to preview an illustrative cartilage surface change.</dd>
          <dt>Flexion</dt><dd>Move the joint angle slider or press Play to preview the knee bending.</dd>
        </dl>
        <section className="help-credits" aria-label="Model credits">
          <h3>Model credits</h3>
          <p>Bone, cartilage, meniscus, and ligament meshes come from the left-knee S192803 MRI specimen dataset (CC0). Muscle and vessel reference geometry is adapted from BodyParts3D; nerves and tendons are separately modeled overlays. Wear and bending are illustrative. <a href={`${appBase}models/credits.txt`}>View sources and full attribution.</a></p>
        </section>
      </form>
    </dialog>
  </>;
}

function ChatThread({ chat, busy }) {
  const thread = useRef(null);
  useEffect(() => { if (thread.current) thread.current.scrollTop = thread.current.scrollHeight; }, [chat, busy]);
  if (!chat.length && !busy) return null;
  return <div className="nova-chat" ref={thread} role="log" aria-label="Nova conversation" aria-live="polite">
    {chat.map(item => <div className={'chat-message chat-' + item.role} key={item.id}>
      <span>{item.role === 'user' ? 'You' : 'Nova'}</span><p>{item.text}</p>
    </div>)}
    {busy && <div className="chat-message chat-assistant"><span>Nova</span><p className="chat-typing">Thinking…</p></div>}
  </div>;
}

function NovaInfo({ usage, onClose }) {
  return <section className="nova-info-card" aria-label="How to use Nova">
    <div className="nova-info-heading"><strong>Using Nova</strong><button type="button" aria-label="Close Nova help" onClick={onClose}>×</button></div>
    <p>Ask a question or describe a change. Select a structure first to use “it” or “this.”</p>
    <div className="nova-examples">
      <div><span>Basic</span><p>“Hide the ACL” · “What does the meniscus do?”</p></div>
      <div><span>Explore</span><p>“Make the cartilage translucent” · “Show only the tibial nerve and popliteal artery”</p></div>
      <div><span>Advanced</span><p>“Set wear to grade 2, focus the medial meniscus, then bend to 45°” · “Compare ACL and PCL at 30°” · Select the ACL and ask, “What does it do, and how does it help stabilize the knee?”</p></div>
    </div>
    <p className="nova-info-credits">{usage ? `${usage.limit} hosted AI requests per day across everyone; resets daily. ` : 'Hosted AI allowance is currently unavailable. ' }Common commands and quick anatomy answers work offline without using this allowance. Anatomy and model sources are in <a href={`${appBase}models/credits.txt`} target="_blank" rel="noreferrer">model credits</a>.</p>
  </section>;
}

createRoot(document.getElementById('root')).render(<App />);
