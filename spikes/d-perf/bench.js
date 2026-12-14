// Spike (d): SVG scene with N mixed objects on an A0 landscape page (mm units).
// Architecture under test (what the real canvas would do):
//  - Objects live in a plain data model (id, kind, x, y, bbox); the SVG DOM mirrors it.
//  - Pan/zoom change ONE transform on #viewport.
//  - Repeated APP-6 symbols are rendered once into <defs> and placed with <use>.
//  - Click selection uses the browser's hit test (topmost wins); marquee scans model bboxes.
//  - Dragging writes a transform to each selected element per frame; the model is updated on drop.
// window.bench exposes timed scenarios for the automated runner (run.mjs).
(() => {
  const params = new URLSearchParams(location.search);
  const N = Number(params.get('n') ?? 2000);
  const SEED = 42;
  const NS = 'http://www.w3.org/2000/svg';
  const PAGE_W = 1189, PAGE_H = 841;
  const svg = document.getElementById('scene');
  const vp = document.getElementById('viewport');
  const layer = document.getElementById('objects');
  const overlay = document.getElementById('overlay');
  const defs = document.getElementById('defs');
  const marquee = document.getElementById('marquee');

  let rnd = SEED;
  const rand = () => ((rnd = (rnd * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  // ~48 distinct APP-6(E) Ver 1 symbols (valid in milsymbol): 12 land-unit entities x 2 identities x 2 echelons.
  const ENTITIES = ['121100', '120500', '121102', '130300', '120400', '121300', '110200', '141600', '163600', '163400', '140700', '121000'];
  const SIDCS = [];
  for (const e of ENTITIES) for (const si of ['3', '6']) for (const ech of ['15', '16']) SIDCS.push(`140${si}1000${ech}${e}0000000000000000`.slice(0, 30));

  const t0 = performance.now();
  const symDefs = new Map();
  for (const sidc of SIDCS) {
    const s = new ms.Symbol(sidc, { size: 30 });
    const { width, height } = s.getSize();
    const a = s.getAnchor();
    const id = `s${symDefs.size}`;
    const inner = s.asSVG().replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    const vb = s.asSVG().match(/viewBox="([^"]+)"/)[1];
    const sym = el('symbol', { id, viewBox: vb, overflow: 'visible' });
    sym.innerHTML = inner;
    defs.appendChild(sym);
    const k = 12 / 30; // 12 mm per 30 px symbol size
    symDefs.set(sidc, { id, w: width * k, h: height * k, ax: a.x * k, ay: a.y * k });
  }
  const tDefs = performance.now();

  // Model + DOM.
  const model = [];
  const nodes = [];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < N; i++) {
    const r = rand();
    const x = 10 + rand() * (PAGE_W - 40), y = 10 + rand() * (PAGE_H - 40);
    let node, bbox;
    if (r < 0.5) {
      const d = symDefs.get(pick(SIDCS));
      node = el('use', { href: `#${d.id}`, x: -d.ax, y: -d.ay, width: d.w, height: d.h });
      bbox = [x - d.ax, y - d.ay, d.w, d.h];
    } else if (r < 0.7) {
      let px = 0, py = 0; const pts = ['M0 0'];
      for (let j = 0; j < 6; j++) { px += 5 + rand() * 15; py += (rand() - 0.5) * 20; pts.push(`L${px.toFixed(1)} ${py.toFixed(1)}`); }
      node = el('path', { d: pts.join(' '), fill: 'none', stroke: pick(['#000', '#c00000', '#0070c0']), 'stroke-width': 0.6, 'stroke-dasharray': rand() < 0.3 ? '3 1.5' : 'none' });
      bbox = [x, y - 60, px, 120];
    } else if (r < 0.85) {
      const w = 15 + rand() * 40, h = 10 + rand() * 30;
      node = el('polygon', { points: `0,0 ${w},${h * 0.1} ${w * 0.9},${h} ${w * 0.1},${h * 0.9}`, fill: pick(['#00b050', '#ffc000', '#7030a0']), 'fill-opacity': 0.3, stroke: '#333', 'stroke-width': 0.4 });
      bbox = [x, y, w, h];
    } else {
      const text = `PL ${pick(['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'])} ${i}`;
      node = el('text', { 'font-size': 4, 'font-family': 'Arial, sans-serif' });
      node.textContent = text;
      bbox = [x, y - 4, text.length * 2.2, 5];
    }
    const g = el('g', { transform: `translate(${x} ${y})`, 'data-id': i });
    g.appendChild(node);
    frag.appendChild(g);
    model.push({ id: i, x, y, bbox });
    nodes.push(g);
  }
  layer.appendChild(frag);

  // View.
  const view = { tx: 20, ty: 20, s: 1 };
  const applyView = () => vp.setAttribute('transform', `translate(${view.tx} ${view.ty}) scale(${view.s})`);
  const fit = () => {
    const r = svg.getBoundingClientRect();
    view.s = Math.min((r.width - 40) / PAGE_W, (r.height - 40) / PAGE_H);
    view.tx = 20; view.ty = 20; applyView();
  };
  fit();
  const toWorld = (cx, cy) => { const r = svg.getBoundingClientRect(); return [(cx - r.left - view.tx) / view.s, (cy - r.top - view.ty) / view.s]; };

  // Selection.
  const selected = new Set();
  const drawSelection = () => {
    overlay.replaceChildren(...[...selected].map((id) => {
      const m = model[id]; return el('rect', { class: 'sel-box', x: m.bbox[0] - 1, y: m.bbox[1] - 1, width: m.bbox[2] + 2, height: m.bbox[3] + 2 });
    }));
  };
  const hit = (cx, cy) => {
    const e = document.elementFromPoint(cx, cy);
    const g = e?.closest?.('g[data-id]');
    return g ? Number(g.dataset.id) : null;
  };
  const marqueeSelect = (x0, y0, x1, y1) => {
    const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
    selected.clear();
    for (const m of model) { const [x, y, w, h] = m.bbox; if (x >= ax && y >= ay && x + w <= bx && y + h <= by) selected.add(m.id); }
    drawSelection();
  };
  const moveSelected = (dx, dy) => {
    for (const id of selected) { const m = model[id]; nodes[id].setAttribute('transform', `translate(${m.x + dx} ${m.y + dy})`); }
    overlay.setAttribute('transform', `translate(${dx} ${dy})`);
  };
  const commitMove = (dx, dy) => {
    for (const id of selected) { const m = model[id]; m.x += dx; m.y += dy; m.bbox[0] += dx; m.bbox[1] += dy; }
    overlay.removeAttribute('transform'); drawSelection();
  };

  // Manual interaction.
  let mode = null, start = null, space = false;
  addEventListener('keydown', (e) => { if (e.code === 'Space') space = true; });
  addEventListener('keyup', (e) => { if (e.code === 'Space') space = false; });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect(); const cx = e.clientX - r.left, cy = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015); const ns = Math.min(40, Math.max(0.2, view.s * f));
    view.tx = cx - (cx - view.tx) * (ns / view.s); view.ty = cy - (cy - view.ty) * (ns / view.s); view.s = ns; applyView();
  }, { passive: false });
  svg.addEventListener('pointerdown', (e) => {
    svg.setPointerCapture(e.pointerId);
    start = { cx: e.clientX, cy: e.clientY, w: toWorld(e.clientX, e.clientY), tx: view.tx, ty: view.ty };
    if (space || e.button === 1) { mode = 'pan'; return; }
    const id = hit(e.clientX, e.clientY);
    if (id === null) { mode = 'marquee'; if (!e.shiftKey) { selected.clear(); drawSelection(); } return; }
    if (e.shiftKey) selected.has(id) ? selected.delete(id) : selected.add(id);
    else if (!selected.has(id)) { selected.clear(); selected.add(id); }
    drawSelection(); mode = 'move';
  });
  svg.addEventListener('pointermove', (e) => {
    if (!mode) return;
    if (mode === 'pan') { view.tx = start.tx + e.clientX - start.cx; view.ty = start.ty + e.clientY - start.cy; applyView(); }
    if (mode === 'move') { const w = toWorld(e.clientX, e.clientY); moveSelected(w[0] - start.w[0], w[1] - start.w[1]); }
    if (mode === 'marquee') {
      const r = svg.getBoundingClientRect();
      marquee.setAttribute('visibility', 'visible');
      marquee.setAttribute('x', Math.min(start.cx, e.clientX) - r.left); marquee.setAttribute('y', Math.min(start.cy, e.clientY) - r.top);
      marquee.setAttribute('width', Math.abs(e.clientX - start.cx)); marquee.setAttribute('height', Math.abs(e.clientY - start.cy));
    }
  });
  svg.addEventListener('pointerup', (e) => {
    if (mode === 'move') { const w = toWorld(e.clientX, e.clientY); commitMove(w[0] - start.w[0], w[1] - start.w[1]); }
    if (mode === 'marquee') { const w = toWorld(e.clientX, e.clientY); marqueeSelect(start.w[0], start.w[1], w[0], w[1]); marquee.setAttribute('visibility', 'hidden'); }
    mode = null;
  });

  // FPS display (manual use).
  let last = performance.now(), frames = 0;
  const fpsEl = document.getElementById('fps');
  const tick = (t) => { frames++; if (t - last > 500) { fpsEl.textContent = `${N.toLocaleString()} objects · ${(frames * 1000 / (t - last)).toFixed(0)} fps · selected ${selected.size}`; frames = 0; last = t; } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);

  // Automated scenarios: each runs `count` animation frames, calling step(i) once per frame,
  // and returns frame-interval statistics (ms).
  const frameStats = (count, step) => new Promise((resolve) => {
    const times = []; let i = 0, prev = null;
    const f = (t) => {
      if (prev !== null) times.push(t - prev);
      prev = t;
      if (i < count) { step(i++); requestAnimationFrame(f); }
      else {
        times.sort((a, b) => a - b);
        const avg = times.reduce((a, b) => a + b, 0) / times.length;
        resolve({ frames: times.length, avgMs: +avg.toFixed(2), p95Ms: +times[Math.floor(times.length * 0.95)].toFixed(2), maxMs: +times[times.length - 1].toFixed(2), fps: +(1000 / avg).toFixed(1) });
      }
    };
    requestAnimationFrame(f);
  });

  // ---- Optimised interaction paths ----
  // Pan/zoom: during the gesture only a CSS transform on the <svg> element changes (the GPU moves the
  // already painted picture); on release the real viewport transform is updated once (one repaint).
  const gesture = (dx, dy, k, ox, oy) => { svg.style.transformOrigin = `${ox}px ${oy}px`; svg.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`; };
  const commitGesture = (dx, dy, k, ox, oy) => {
    view.tx = ox + (view.tx - ox) * k + dx; view.ty = oy + (view.ty - oy) * k + dy; view.s *= k;
    svg.style.transform = ''; applyView();
  };
  // Drag: selected nodes move to the drag layer (a placeholder keeps their z-order), the layer is
  // shifted with a CSS transform per frame, and on drop the nodes go back with their new positions.
  const dragVp = document.getElementById('dragViewport');
  const dragLayer = document.getElementById('dragLayer');
  let placeholders = [];
  const liftSelection = () => {
    dragVp.setAttribute('transform', vp.getAttribute('transform'));
    placeholders = [...selected].map((id) => { const c = document.createComment(''); nodes[id].replaceWith(c); dragVp.appendChild(nodes[id]); return [c, id]; });
    dragVp.appendChild(overlay);
  };
  const dragFastTo = (dx, dy) => { dragLayer.style.transform = `translate(${dx * view.s}px, ${dy * view.s}px)`; };
  const dropSelection = (dx, dy) => {
    for (const [c, id] of placeholders) { const m = model[id]; m.x += dx; m.y += dy; m.bbox[0] += dx; m.bbox[1] += dy; nodes[id].setAttribute('transform', `translate(${m.x} ${m.y})`); c.replaceWith(nodes[id]); }
    placeholders = []; vp.appendChild(overlay); dragLayer.style.transform = ''; drawSelection();
  };
  const afterPaint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  const timed = async (fn) => { const t = performance.now(); fn(); await afterPaint(); return +(performance.now() - t).toFixed(1); };

  const firstPaint = new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now()))));
  window.bench = {
    N,
    setup: firstPaint.then((tp) => ({ symbolDefsMs: +(tDefs - t0).toFixed(1), buildAndFirstPaintMs: +(tp - t0).toFixed(1), domNodes: document.getElementsByTagName('*').length })),
    fit,
    pan: () => { fit(); return frameStats(120, (i) => { view.tx += i < 60 ? 6 : -6; applyView(); }); },
    zoom: () => { fit(); const s0 = view.s; return frameStats(120, (i) => { view.s = s0 * (i < 60 ? 1 + i * 0.05 : 1 + (120 - i) * 0.05); applyView(); }); },
    zoomedInPan: () => { fit(); view.s *= 6; applyView(); return frameStats(120, (i) => { view.tx += i < 60 ? 10 : -10; applyView(); }); },
    hitTest: () => {
      fit();
      const r = svg.getBoundingClientRect();
      const pts = model.filter((m, i) => i % Math.max(1, Math.floor(N / 200)) === 0).map((m) => [r.left + view.tx + (m.bbox[0] + m.bbox[2] / 2) * view.s, r.top + view.ty + (m.bbox[1] + m.bbox[3] / 2) * view.s]);
      const t = performance.now(); let found = 0;
      for (const [x, y] of pts) if (hit(x, y) !== null) found++;
      return { calls: pts.length, avgMs: +((performance.now() - t) / pts.length).toFixed(3), found };
    },
    marquee: (fraction) => {
      fit();
      const w = PAGE_W * Math.sqrt(fraction), h = PAGE_H * Math.sqrt(fraction);
      const t = performance.now(); marqueeSelect(0, 0, w, h); const ms = performance.now() - t;
      return { selected: selected.size, ms: +ms.toFixed(2) };
    },
    selectOne: () => { selected.clear(); selected.add(0); drawSelection(); return selected.size; },
    panFast: async () => { fit(); let dx = 0; const s = await frameStats(120, (i) => { dx += i < 60 ? 6 : -5; gesture(dx, 0, 1, 0, 0); });
      return { ...s, commitMs: await timed(() => commitGesture(dx, 0, 1, 0, 0)) }; },
    zoomFast: async () => { fit(); const r = svg.getBoundingClientRect(); let k = 1;
      const s = await frameStats(120, (i) => { k = i < 60 ? 1 + i * 0.05 : 1 + (120 - i) * 0.05 + 0.5; gesture(0, 0, k, r.width / 2, r.height / 2); });
      return { ...s, commitMs: await timed(() => commitGesture(0, 0, k, r.width / 2, r.height / 2)) }; },
    dragFast: async () => { fit(); const liftMs = await timed(liftSelection); let d = 0;
      const s = await frameStats(120, (i) => { d = i < 60 ? i * 0.5 : (120 - i) * 0.5 + 1; dragFastTo(d, d * 0.6); });
      return { ...s, selected: selected.size, liftMs, dropMs: await timed(() => dropSelection(d, d * 0.6)) }; },
    drag: () => { fit(); return frameStats(120, (i) => { const d = i < 60 ? i * 0.5 : (120 - i) * 0.5; moveSelected(d, d * 0.6); }).then((s) => { commitMove(0, 0); return { ...s, selected: selected.size }; }); },
  };
})();
