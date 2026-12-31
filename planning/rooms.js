/* Room templates, grouped room blocks, leftover merging and option ranking (profile option "roomTemplates", off by default).
   Works on plain rects in metres, y down. Template sizes are the upgrade pack's provisional starting values
   (spec/room_templates.json), not code requirements: see ASSUMPTIONS.md. */
const ROOM_TEMPLATES = {
  phone:   { zid: 'Z-02', name: 'Phone Booth', seats: 1, w: 1.2, d: 1.5 },
  focus:   { zid: 'Z-02', name: 'Focus Room', seats: 1, w: 1.8, d: 2.1 },
  m4:      { zid: 'Z-08', name: 'Meeting Room', seats: 4, w: 2.7, d: 3.0 },                  // round table
  m6:      { zid: 'Z-08', name: 'Meeting Room', seats: 6, w: 3.0, d: 3.6, table: [1.8, 1.0] },
  m8:      { zid: 'Z-08', name: 'Meeting Room', seats: 8, w: 3.3, d: 4.5, table: [2.4, 1.2] },
  m10:     { zid: 'Z-08', name: 'Meeting Room', seats: 10, w: 3.6, d: 5.4, table: [3.0, 1.2] },
  c10:     { zid: 'Z-07', name: 'Conference', seats: 10, w: 3.6, d: 5.4, table: [3.0, 1.2] }, // the 10P size used for a conference room
  conf16:  { zid: 'Z-07', name: 'Conference', seats: 16, w: 4.8, d: 7.2, table: [4.8, 1.5] },
  cabin_m: { zid: 'Z-05', name: 'Manager Cabin', seats: 1, w: 2.7, d: 3.0 },
  cabin_d: { zid: 'Z-04', name: 'Director Cabin', seats: 1, w: 3.3, d: 3.9 },
  cabin_x: { zid: 'Z-03', name: 'CXO Cabin', seats: 1, w: 3.9, d: 5.4 }
};
/* block = depth of two rows back to back, row = depth of a single row, strip = leftovers narrower than this are merged, pitch = chair spacing
   at a table, clear = free width kept between a table and a wall or cabinet, social = most pieces one kind of open area is split into,
   run = manager cabins that may follow each other before they are spread between other rooms */
const ROOM_RULES = { block: 7.5, row: 3.9, strip: 2.4, pitch: 0.6, clear: 0.9, social: 4, run: 3, mix: [6, 4, 8, 4, 6, 10, 4, 6] };
const roomsOn = S => !!(S && S.profile && S.profile.roomTemplates) && !S.floorKind;

/* ---------- programme: the brief's room counts as a mix of templates ---------- */
/* n meeting rooms averaging `seats` each, never fewer seats in total than the brief asks for */
function roomMix(n, seats) {
  const out = Array.from({ length: n }, (_, i) => ROOM_RULES.mix[i % ROOM_RULES.mix.length]), up = { 4: 6, 6: 8, 8: 10 };
  for (let i = n - 1, g = 0; n && out.reduce((s, v) => s + v, 0) < n * seats && g++ < 4 * n; i = i ? i - 1 : n - 1) out[i] = up[out[i]] || out[i];
  return out;
}
/* items: the engine's room items. Sizes typed in by the user (seats or area) are kept. pods = programme row of the focus pods */
function roomProgramme(items, zonesIn, pods, grouped) {
  const own = id => (zonesIn && zonesIn[id]) || {}, n = {}, k = {}; items.forEach(i => { n[i.z.id] = (n[i.z.id] || 0) + 1; });
  const mix = own('Z-08').seats == null ? roomMix(n['Z-08'] || 0, 6) : null;
  const rooms = items.map(it => {
    const id = it.z.id, i = k[id] = (k[id] ?? -1) + 1; let tpl = null, seats = it.seats;
    if (own(id).unit != null) return it;
    if (id === 'Z-08') { if (mix) seats = mix[i]; tpl = ['m4', 'm6', 'm8', 'm10'].find(t => ROOM_TEMPLATES[t].seats >= seats); }
    else if (id === 'Z-07') { if (own(id).seats == null) { tpl = !i && n[id] > 1 ? 'conf16' : 'c10'; seats = ROOM_TEMPLATES[tpl].seats; } else tpl = seats <= 10 ? 'c10' : seats <= 16 ? 'conf16' : null; }
    else tpl = { 'Z-03': 'cabin_x', 'Z-04': 'cabin_d', 'Z-05': 'cabin_m' }[id] || null;
    return tpl ? { ...it, tpl, seats, area: ROOM_TEMPLATES[tpl].w * ROOM_TEMPLATES[tpl].d } : it;
  });
  const focus = pods && own('Z-02').unit == null ? Array.from({ length: pods.qty }, (_, i) => { const tpl = i % 2 ? 'phone' : 'focus', T = ROOM_TEMPLATES[tpl]; return { r: pods, z: pods.z, tpl, area: T.w * T.d, label: T.name }; }) : [];
  return { rooms: grouped ? rooms : roomSpread(rooms), focus };
}
/* Manager cabins are the longest run of one room type in most briefs: they go in pairs between the other rooms from the first cabin or meeting room on */
function roomSpread(rooms) {
  const cab = rooms.filter(r => r.tpl === 'cabin_m'), rest = rooms.filter(r => r.tpl !== 'cabin_m'), at = rest.findIndex(r => r.tpl === 'cabin_d' || r.tpl === 'm4' || r.tpl === 'm6');
  if (cab.length <= ROOM_RULES.run || at < 0) return rooms;
  const out = rest.slice(0, at), tail = rest.slice(at), g = Math.ceil(cab.length / 2), step = tail.length / g;
  for (let i = 0, k = 0; i < tail.length || cab.length; i++) { if (i < tail.length) out.push(tail[i]); while (cab.length && (i >= tail.length - 1 || i + 1 >= (k + 1) * step)) { out.push(...cab.splice(0, 2)); k++; } }
  return out;
}
/* Width along the corridor a room needs at depth d, or null when that depth does not suit it */
function roomFit(it, d, doorMin) {
  const T = ROOM_TEMPLATES[it.tpl];
  if (!T) { const w = Math.max(2.7, it.area / d); return d >= 2.6 && Math.max(w / d, d / w) <= 3 ? w : null; }
  if (T.zid === 'Z-02') return d >= T.d - 0.01 && d <= 2.8 ? Math.max(T.w, (doorMin || 0.8) + 0.4) : null;
  const o = [[T.w, T.d], [T.d, T.w]].filter(q => q[1] <= d + 0.01).map(q => q[0]);
  return o.length ? Math.min(...o) : it.tpl === 'conf16' && d >= 3.6 ? it.area / d : null;
}
const roomRowWidth = (it, d) => it.tpl ? roomFit(it, d) ?? Math.max(2.4, it.area / d) : Math.max(2.4, it.area / d);

/* ---------- circulation: a second loop, so room blocks sit between two corridors ---------- */
/* On each side of the core: a double block where a good strip is left at the facade, a single row where less is, otherwise no loop there */
function roomLoop(core, ring, pts, C, mode) {
  const R = ROOM_RULES, need = C + 3.4, gap = k => [0.2, 0.5, 0.8].map(t => {
    let g = 0; for (; g < 60; g += 0.1) { const v = g + 0.05, p = k === 'N' ? [core.x + core.w * t, ring.y - v] : k === 'S' ? [core.x + core.w * t, ring.y + ring.h + v] : k === 'W' ? [ring.x - v, core.y + core.h * t] : [ring.x + ring.w + v, core.y + core.h * t]; if (!pip(p, pts)) break; } return g;
  }).sort((a, b) => a - b)[1];
  const o = {}; ['N', 'S', 'W', 'E'].forEach(k => { const g = gap(k); o[k] = mode === 'double' && g >= R.block + need ? R.block : g >= R.row + need ? R.row : null; });
  const b = bbox(pts), x0 = o.W ? ring.x - o.W - C : b.x, x1 = o.E ? ring.x + ring.w + o.E + C : b.x + b.w, y0 = o.N ? ring.y - o.N - C : b.y, y1 = o.S ? ring.y + ring.h + o.S + C : b.y + b.h;
  const strips = [], links = [], mx = core.x + core.w / 2 - C / 2, my = core.y + core.h / 2 - C / 2, v0 = o.N ? y0 + C : y0, v1 = o.S ? y1 - C : y1;
  if (o.N) { strips.push({ x: x0, y: y0, w: x1 - x0, h: C }); links.push({ x: mx, y: y0 + C, w: C, h: o.N }); }
  if (o.S) { strips.push({ x: x0, y: y1 - C, w: x1 - x0, h: C }); links.push({ x: mx, y: ring.y + ring.h, w: C, h: o.S }); }
  if (o.W) { strips.push({ x: x0, y: v0, w: C, h: v1 - v0 }); links.push({ x: x0 + C, y: my, w: o.W, h: C }); }
  if (o.E) { strips.push({ x: x1 - C, y: v0, w: C, h: v1 - v0 }); links.push({ x: ring.x + ring.w, y: my, w: o.E, h: C }); }
  return { any: strips.length > 0, strips, links, inner: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

/* ---------- packing rooms into bands ---------- */
/* Stretches of a band by which of its long sides lie on a corridor */
function roomStretches(b, corridors) {
  const on = (u, v) => { const x = b.x + (b.hz ? u : v), y = b.y + (b.hz ? v : u); return corridors.some(k => x > k.x && x < k.x + k.w && y > k.y && y < k.y + k.h); }, out = [];
  for (let u = 0; u < b.L - 0.05; u += 0.1) { const lo = on(u + 0.05, -0.1), hi = on(u + 0.05, b.D + 0.1), l = out[out.length - 1], e = Math.min(b.L, u + 0.1); if (l && l.lo === lo && l.hi === hi) l.e = e; else out.push({ a: u, e, lo, hi }); }
  if (out.length) out[out.length - 1].e = b.L;
  for (let i; out.length > 1 && (i = out.findIndex(s => s.e - s.a < 2.7)) >= 0;) {   // too short to build on: joins a neighbour, with the poorer access of the two
    const j = i ? i - 1 : 0, p = out[j], q = out[j + 1]; out.splice(j, 2, { a: p.a, e: q.e, lo: p.lo && q.lo, hi: p.hi && q.hi });
  }
  return out;
}
/* Fill bands with rooms, a module at a time: one room through the whole depth, or a room with others back to back behind it. The module that
   wastes least floor wins; repeating the previous one, or a column in the middle of a room, counts against it. Consumes items and focus.
   -> { rooms:[{ it, rect }], open:[band] }, open = stretches left for desks and social areas */
function roomPack(bands, items, focus, corridors, colR, doorMin) {
  const rooms = [], open = [], fit = (it, d) => roomFit(it, d, doorMin), key = it => it.tpl || it.z.id, MAX = 1.35;
  const sub = (b, u, v, lu, lv) => b.hz ? { x: b.x + u, y: b.y + v, w: lu, h: lv } : { x: b.x + v, y: b.y + u, w: lv, h: lu };
  const firsts = skip => { const seen = new Set(), out = []; [items, focus].forEach(l => l.forEach((it, i) => { if (skip && skip.includes(it)) return; const k = key(it); if (!seen.has(k)) { seen.add(k); out.push({ it, i, k }); } })); return out; };
  const inCol = r => colR.filter(c => c.x < r.x + r.w - 0.7 && c.x + c.w > r.x + 0.7 && c.y < r.y + r.h - 0.7 && c.y + c.h > r.y + 0.7).length;
  /* best row of rooms of depth d behind a room of width w */
  const behind = (d, w, skip, room) => {
    let best = null; const types = firsts(skip), pool = [...items, ...focus].filter(it => !skip.includes(it)), n = {}; pool.forEach(it => { n[key(it)] = (n[key(it)] || 0) + 1; });
    const rec = (at, list, sum) => {
      if (list.length) { const W = Math.max(w, sum); if (W / sum <= MAX && W / w <= MAX && W <= room + 1e-6) { const waste = W * d - list.reduce((s, t) => s + t.it.area, 0) + (W - w) * 2 + new Set(list.map(t => t.k)).size * 0.1; if (!best || waste < best.waste - 1e-9) best = { list: list.map(t => t.k), ws: list.map(t => t.w * W / sum), W, waste }; } }
      if (list.length > 4) return;
      for (let i = at; i < types.length; i++) { const t = types[i], tw = fit(t.it, d); if (tw == null || sum + tw > Math.min(w * MAX, room) + 1e-6 || list.filter(q => q.k === t.k).length >= n[t.k]) continue; rec(i, [...list, { ...t, w: tw }], sum + tw); }
    };
    rec(0, [], 0);
    if (best) { const left = pool.slice(); best.its = best.list.map(k => left.splice(left.findIndex(it => key(it) === k), 1)[0]); }
    return best;
  };
  bands.flatMap(b => roomStretches(b, corridors).map(s => ({ b, ...s }))).sort((p, q) => (q.lo && q.hi) - (p.lo && p.hi)).forEach(({ b, a, e, lo, hi }) => {
    const D = b.D, mods = []; let u = a, last = '';
    while ((lo || hi) && items.length && e - u >= 2.4) {
      const rem = e - u; let best = null;
      const offer = (W, parts, extra) => {                    // parts: { it, u, v, w, d } relative to the module
        const left = rem - W, area = parts.reduce((s, p) => s + p.it.area, 0), id = parts.map(p => key(p.it)).join();
        const cost = (W * D - area + extra + (id === last ? 0.14 * W * D : 0) + (left > 0.05 && left < 2.4 ? left * D * 0.4 : 0) + 5 * parts.reduce((s, p) => s + inCol(sub(b, u + p.u, p.v, p.w, p.d)), 0)) / (W * D);
        if (!best || cost < best.cost - 1e-9) best = { cost, W, parts, id };
      };
      firsts().filter(t => items.includes(t.it)).forEach(({ it, i }) => {
        const w = fit(it, D); if (w != null && w <= rem + 1e-6) offer(w, [{ it, u: 0, v: 0, w, d: D }], i * 0.15 + (lo && hi && D > 5.6 ? 0.12 * w * D : 0));
        if (lo && hi && D > 5.6) [5.4, 4.8, 4.5, 3.9, D / 2].forEach(d => {
          const wa = fit(it, d), d2 = D - d; if (wa == null || wa > rem + 1e-6) return;
          const B = behind(d2, wa, [it], rem);
          if (B) { let v = 0; offer(B.W, [{ it, u: 0, v: 0, w: B.W, d }].concat(B.its.map((q, k) => { const p = { it: q, u: v, v: d, w: B.ws[k], d: d2 }; v += B.ws[k]; return p; })), i * 0.15); }
          else if (d2 >= 3) offer(wa, [{ it, u: 0, v: 0, w: wa, d }], i * 0.15 + wa * d2 * -0.55);   // nothing fits behind: an open nook on the other corridor
        });
      });
      if (!best || best.cost > 0.5) break;
      best.parts.forEach(p => { const l = items.includes(p.it) ? items : focus; l.splice(l.indexOf(p.it), 1); });
      mods.push({ ...best, u }); u += best.W; last = best.id;
    }
    const rem = e - u, f = mods.length && rem < 2.4 ? (e - a) / (u - a) : 1;      // a short rest is shared out among the rooms
    mods.forEach(m => {
      const at = a + (m.u - a) * f; let deep = 0; m.parts.forEach(p => { rooms.push({ it: p.it, rect: sub(b, at + p.u * f, p.v, p.w * f, p.d) }); deep = Math.max(deep, p.v + p.d); });
      if (deep < D - 0.05) open.push({ u: at, L: m.W * f, v: deep, D: D - deep, b });
    });
    if (f === 1 && rem > 0.05) open.push({ u, L: rem, v: 0, D, b });
  });
  open.sort((p, q) => bands.indexOf(p.b) - bands.indexOf(q.b) || p.v - q.v || p.u - q.u);
  const out = []; open.forEach(o => { const l = out[out.length - 1]; if (l && l.b === o.b && l.v === o.v && Math.abs(l.u + l.L - o.u) < 0.01) l.L += o.L; else out.push({ ...o }); });
  return { rooms, open: out.map(o => ({ ...sub(o.b, o.u, o.v, o.L, o.D), hz: o.b.hz, L: o.L, D: o.D, kind: 'open', rev: false, dmin: 1e9 })) };
}

/* ---------- leftovers ---------- */
/* Hand strips narrower than ROOM_RULES.strip to the zones along them (or widen a corridor that runs their whole length). Returns m2 merged */
function roomMerge(zones, corridors) {
  let done = 0; const T = 0.03;
  for (let guard = 0; guard < 200; guard++) {
    let best = null;
    zones.forEach(sp => {
      const r = sp.rect; if (sp.zid !== 'SPARE' || Math.min(r.w, r.h) >= ROOM_RULES.strip) return;
      ['N', 'S', 'W', 'E'].forEach(sd => {
        const hz = sd === 'N' || sd === 'S', a0 = hz ? r.x : r.y, a1 = a0 + (hz ? r.w : r.h), dep = hz ? r.h : r.w, line = sd === 'N' ? r.y : sd === 'S' ? r.y + r.h : sd === 'W' ? r.x : r.x + r.w, hits = [];
        const side = q => { const c = sd === 'N' ? q.y + q.h : sd === 'S' ? q.y : sd === 'W' ? q.x + q.w : q.x, s = hz ? q.x : q.y, t = s + (hz ? q.w : q.h); return Math.abs(c - line) < T && s >= a0 - T && t <= a1 + T ? [s, t] : null; };
        zones.forEach(z => { if (z === sp || z.zid === 'SPARE') return; const s = side(z.rect); if (!s) return; const ar = z.rect.w * z.rect.h, add = (s[1] - s[0]) * dep; if (z.enclosed && add > 0.6 * ar && !z.tpl) return; if (z.enclosed && add > 0.45 * ar) return; hits.push({ z, s, w: z.enclosed ? 0.8 : 1 }); });
        if (!hits.length) corridors.forEach(k => { const s = side(k); if (s && s[1] - s[0] > a1 - a0 - T && dep < 1.2) hits.push({ k, s, w: 0.3 }); });
        const got = hits.reduce((t, h) => t + (h.s[1] - h.s[0]) * dep * h.w, 0); if (hits.length && (!best || got > best.got + 1e-9)) best = { sp, hits, got, hz, a0, a1, dep };
      });
    });
    if (!best) break;
    const { sp, hits, hz, a0, a1, dep } = best, r = sp.rect, part = (s, t) => hz ? { x: s, y: r.y, w: t - s, h: r.h } : { x: r.x, y: s, w: r.w, h: t - s };
    let at = a0; const rest = [];
    hits.sort((p, q) => p.s[0] - q.s[0]).forEach(h => {
      if (h.s[0] > at + 0.05) rest.push(part(at, h.s[0]));
      const o = h.z ? h.z.rect : h.k, p = part(h.s[0], h.s[1]), x = hz ? o.x : Math.min(o.x, p.x), y = hz ? Math.min(o.y, p.y) : o.y, n = hz ? { x, y, w: o.w, h: o.h + dep } : { x, y, w: o.w + dep, h: o.h };
      if (h.z) h.z.rect = n; else Object.assign(h.k, n);
      done += (h.s[1] - h.s[0]) * dep; at = h.s[1];
    });
    if (a1 > at + 0.05) rest.push(part(at, a1));
    zones.splice(zones.indexOf(sp), 1, ...rest.map(q => ({ ...sp, rect: q })));
  }
  return done;
}
/* Give the leftover areas that are big enough a use: the social setting the floor has least of, unlike its neighbours. Marked `leftover` and still counted as spare when options are ranked */
function roomUse(zones, S) {
  const made = [], kinds = ['Z-10', 'Z-15', 'Z-11'], area = id => zones.filter(z => z.zid === id).reduce((s, z) => s + z.rect.w * z.rect.h, 0);
  zones.forEach((sp, i) => {
    const r = sp.rect; if (sp.zid !== 'SPARE' || Math.min(r.w, r.h) < 1.6 || r.w * r.h < 6) return;
    const near = id => zones.some(z => z.zid === id && rectsOverlap(z.rect, r, 0.1)), pick = kinds.slice().sort((a, b) => near(a) - near(b) || area(a) - area(b))[0], z = ZONES.find(q => q.id === pick);
    zones[i] = { zid: pick, label: z.short, rect: r, enclosed: false, cat: z.cat, uid: sp.uid || 'z' + (zones.length + 100 + i), leftover: true }; made.push(zones[i]);
  });
  kinds.forEach(id => { const l = zones.filter(z => z.zid === id && !z.edited); if (made.length && l.length > 1) l.forEach((z, k) => { z.label = `${ZONES.find(q => q.id === id).short} ${k + 1}`; }); });
  return made;
}

/* ---------- furniture ---------- */
/* Generator for a zone, or null to use the engine's own. g works in local coordinates: u along the long side L, v along S */
function roomGen(zone, P) {
  const T = ROOM_TEMPLATES[zone.tpl];
  if (T && T.zid === zone.zid && zone.enclosed) return T.table || zone.tpl === 'm4' ? roomTable : T.zid === 'Z-02' ? roomSpot(roomFocus) : roomCabin;
  if (!P || !P.rooms) return null;
  if (zone.zid === 'Z-06') return roomBoard;
  if (zone.zid === 'Z-13') return (g, L, S, z) => { const q = z.seats > 0 ? z : { ...z, seats: Math.max(2, Math.floor(L * S / 1.5)) }; return (S < 2.7 ? roomCafe : GEN['Z-13'])(g, L, S, q, P); };   // a second dining area has no seat target of its own
  if (zone.zid === 'Z-20' && !(zone.seats > 0)) return (g, L, S, z) => GEN['Z-20'](g, L, S, { ...z, seats: 8 * Math.floor(L / 0.42) });   // nor has a second locker bay
  if (zone.zid === 'Z-14') return roomPantry;
  return ['Z-10', 'Z-11', 'Z-15'].includes(zone.zid) ? roomSpot(roomSocial) : null;
}
/* Slide a table with its chairs off structural columns (g.blk), keeping it in the middle of the room when nothing is in the way.
   Returns the seats that stay, 0 when the table itself cannot be cleared */
function roomClear(g, L, S, make, tt) {
  const t = G(); let n = make(t); const set = t.items.filter(i => i.t === tt || /chair/.test(i.t)), rest = t.items.filter(i => !set.includes(i));
  const box = i => i.sh === 'c' ? [i.u - i.rad, i.v - i.rad, 2 * i.rad, 2 * i.rad] : [i.u, i.v, i.lu, i.lv], bs = set.map(box), hit = (b, du, dv) => g.blk && g.blk(b[0] + du, b[1] + dv, b[2], b[3]);
  let best = null;
  if (g.blk) for (let a = -15; a <= 15; a++) for (let b = -15; b <= 15; b++) {
    const du = a * 0.1, dv = b * 0.1; if ((a || b) && bs.some(q => q[0] + du < 0.08 || q[1] + dv < 0.08 || q[0] + q[2] + du > L - 0.08 || q[1] + q[3] + dv > S - 0.08)) continue;
    const lost = bs.filter((q, i) => /chair/.test(set[i].t) && hit(q, du, dv)).length, table = bs.some((q, i) => set[i].t === tt && hit(q, du, dv)), over = rest.some(r => { const q = box(r); return bs.some(w => w[0] + du < q[0] + q[2] && w[0] + w[2] + du > q[0] && w[1] + dv < q[1] + q[3] && w[1] + w[3] + dv > q[1]); }) && (a || b), cost = lost + (table ? 100 : 0) + (over ? 50 : 0) + Math.hypot(du, dv) * 0.5;
    if (!best || cost < best.cost - 1e-9) best = { cost, du, dv, lost, table };
  }
  best = best || { du: 0, dv: 0, table: false };
  set.forEach(i => { i.u += best.du; i.v += best.dv; }); g.items.push(...t.items);
  return best.table ? 0 : n;                                 // chairs that hit a column are taken out, and counted, by the engine
}
function roomBoard(g, L, S, z) {                             // the full table, or the longest one that clears the columns
  let first = null;
  for (let n = z.seats; n >= 6; n -= 2) {
    const h = { items: [], blk: g.blk }, got = roomClear(h, L, S, t => tableRoom(t, L, S, n, 'board'), 'btable');
    if (!first) first = { h, got }; if (got) { g.items.push(...h.items); return got; }
  }
  if (first) g.items.push(...first.h.items); return first ? first.got : 0;
}
function roomTable(g, L, S, z) {                             // fewest seats lost to columns: the full table, then shorter ones
  const T = ROOM_TEMPLATES[z.tpl]; let first = null;
  for (let n = Math.min(z.seats || T.seats, z.zid === 'Z-07' ? 16 : 10); n >= 4; n -= 2) {
    const h = { items: [], blk: g.blk }, got = roomClear(h, L, S, t => roomTableAt(t, L, S, z, n), z.zid === 'Z-07' ? 'ctable' : 'mtable');
    if (!first) first = { h, got }; if (got) { g.items.push(...h.items); return got; }
  }
  g.items.push(...first.h.items); return first.got;
}
/* When columns take every piece of a small area, one stool table goes where there is room for it */
function roomSpot(make) {
  return (g, L, S, z, P) => {
    const n = make(g, L, S, z, P), b = i => i.sh === 'c' ? [i.u - i.rad, i.v - i.rad, 2 * i.rad, 2 * i.rad] : [i.u, i.v, i.lu, i.lv];
    if (!g.blk || g.items.some(i => !g.blk(...b(i)))) return n;
    for (let v = 0.1; v + 0.6 <= S - 0.1; v += 0.1) for (let u = 0.1; u + 1.1 <= L - 0.1; u += 0.1) if (!g.blk(u, v, 1.1, 0.6)) { g.items.length = 0; g.c(u + 0.3, v + 0.3, 0.3, 'bistro'); g.c(u + 0.88, v + 0.3, 0.2, 'stool'); return 1; }
    return n;
  };
}
function roomPantry(g, L, S, z) {                            // the counter stops at a column instead of being left out
  if (!g.blk || !g.blk(0.3, 0.3, L - 0.6, 0.6)) return GEN['Z-14'](g, L, S, z);
  const end = L - 0.3; let a = null;
  for (let u = 0.3; ; u += 0.1) { const free = u + 0.1 <= end + 1e-6 && !g.blk(u, 0.3, 0.1, 0.6); if (free && a == null) a = u; if (!free && a != null) { if (u - a >= 0.9) g.r(a, 0.3, u - a, 0.6, 'pcounter'); a = null; } if (u > end) break; }
  if (S >= 2.6) for (let u = 0.9, k = 0; u + 0.4 <= L - 0.3 && k < 3; u += 1.4, k++) if (!g.blk(u - 0.35, S - 1.15, 0.7, 0.7)) g.c(u, S - 0.8, 0.35, 'bistro');
  return 1;
}
function roomCafe(g, L, S, z) {                              // a strip too narrow for four-seat tables
  let n = 0; if (S < 1.4) return 0;
  for (let u = 0.3; u + 1.8 <= L - 0.2 && n < z.seats; u += 2.1) { g.r(u + 0.55, S / 2 - 0.35, 0.7, 0.7, 'dtable'); g.c(u + 0.28, S / 2, 0.23, 'cafechair'); g.c(u + 1.52, S / 2, 0.23, 'cafechair'); n += 2; }
  return n;
}
function roomTableAt(g, L, S, z, seats) {
  const big = z.zid === 'Z-07', tt = big ? 'ctable' : 'mtable', ct = big ? 'cchair' : 'mchair', cl = ROOM_RULES.clear, room = 2 * Math.floor((L - 2 * cl + 1e-6) / ROOM_RULES.pitch);
  const n = Math.min(seats, room), screen = u => g.r(u, (S - 1.2) / 2, 0.1, 1.2, 'tv');
  if (n <= 4 || S < 2.6) { const rad = clamp((Math.min(L, S) - 2 * cl) / 2, 0.45, 0.6); g.c(L / 2, S / 2, rad, tt); chairsAround(g, L / 2, S / 2, rad, 4, ct); screen(0.08); return 4; }
  const per = n >> 1, len = per * ROOM_RULES.pitch, w = Math.min(n <= 6 ? 1.0 : n <= 10 ? 1.2 : 1.5, S - 2 * cl), cab = n >= 8 && L - len >= 2 * cl + 0.5;   // the credenza only goes in where it leaves the clear width
  const u0 = cab ? (L - 0.5 - len) / 2 : (L - len) / 2, v0 = (S - w) / 2;
  g.r(u0, v0, len, w, tt);
  for (let i = 0; i < per; i++) { const u = u0 + ROOM_RULES.pitch * (i + 0.5); g.c(u, v0 - 0.3, 0.25, ct); g.c(u, v0 + w + 0.3, 0.25, ct); }
  if (cab) g.r(L - 0.52, (S - 1.6) / 2, 0.45, 1.6, 'side');
  screen(0.08); if (n >= 16 && !cab) screen(L - 0.18);
  return per * 2;
}
function roomFocus(g, L, S, z) {
  if (z.tpl === 'phone' && Math.min(L, S) < 1.75) { g.r(0.08, 0.15, 0.4, S - 0.3, 'shelf'); g.c(0.8, S / 2, 0.2, 'stool'); return 1; }
  const d = Math.min(1.4, S - 0.2); g.r(0.08, (S - d) / 2, 0.6, d, 'desk'); g.c(1.0, S / 2, 0.26, 'task'); return 1;
}
function roomCabin(g, L, S, z, P) {
  GEN[z.zid](g, L, S, z, P);
  if (z.zid === 'Z-04' && S >= 3) { const dl = Math.min(1.6, S - 0.7); g.r(0.82, (S + dl) / 2 - 0.45, 0.67, 0.45, 'runner'); }   // side return of the L-shaped desk
  if (z.zid === 'Z-03' && L >= 5.3 && L < 5.9) g.c(L - 1.6, S / 2, 0.3, 'ctab');
  return 1;
}
/* Open settings, a different one in each cell so that no area is a row of the same seats */
const ROOM_SETS = {
  high: g => { g.r(0.9, 1.2, 1.6, 0.8, 'htable'); [1.3, 2.1].forEach(u => { g.c(u, 0.9, 0.2, 'stool'); g.c(u, 2.3, 0.2, 'stool'); }); return 4; },
  media: g => { g.r(0.8, 0.35, 1.8, 0.5, 'media'); g.r(0.7, 1.95, 2.0, 0.85, 'sofa'); g.r(0.3, 0.5, 0.1, 1.2, 'wb'); return 3; },
  round: g => { g.c(1.7, 1.6, 0.5, 'itable'); chairsAround(g, 1.7, 1.6, 0.5, 4, 'uchair'); return 4; },
  sofa: g => { g.r(0.7, 0.3, 2.0, 0.85, 'sofa'); g.r(1.2, 1.4, 1.0, 0.5, 'ctab'); g.r(0.7, 2.15, 0.8, 0.8, 'arm'); g.r(1.9, 2.15, 0.8, 0.8, 'arm'); return 5; },
  booth: g => { g.r(0.5, 0.25, 2.4, 0.85, 'psofa'); g.r(1.0, 1.35, 1.4, 0.6, 'dtable'); g.r(0.5, 2.2, 2.4, 0.85, 'psofa'); return 6; },
  bean: g => { g.c(1.7, 1.6, 0.4, 'ctab'); [[0.9, 0.9], [2.5, 0.9], [0.9, 2.3], [2.5, 2.3]].forEach(([u, v]) => g.c(u, v, 0.38, 'bean')); return 4; },
  bistro: g => { [0.9, 2.5].forEach(u => { g.c(u, 1.6, 0.35, 'bistro'); g.c(u, 1.0, 0.2, 'stool'); g.c(u, 2.2, 0.2, 'stool'); }); return 4; }
};
const ROOM_SOCIAL = { 'Z-10': ['high', 'media', 'round', 'bistro'], 'Z-11': ['sofa', 'booth', 'round', 'high'], 'Z-15': ['bean', 'sofa', 'bistro', 'booth'] };
function roomSocial(g, L, S, z) {
  const sets = ROOM_SOCIAL[z.zid], seed = parseInt(String(z.uid || '').replace(/\D/g, ''), 10) || 0, cw = 3.4, ch = 3.2; let n = 0, k = 0;
  const nu = Math.floor((L + 0.01) / cw), nv = Math.floor((S + 0.01) / ch);
  if (nu && nv) {
    const du = L / nu, dv = S / nv;                          // cells share the spare width between them
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const at = [i * du + (du - cw) / 2, j * dv + (dv - ch) / 2]; n += ROOM_SETS[sets[(seed + k + j) % sets.length]]({ r: (u, v, a, b, t) => g.r(at[0] + u, at[1] + v, a, b, t), c: (u, v, r, t) => g.c(at[0] + u, at[1] + v, r, t) }); k++; }
    return n;
  }
  if (S < 1.4) return 0;                                     // narrow: settings side by side in a single line
  const v = S / 2, line = [[2.0, u => { g.r(u, v - 0.42, 2.0, 0.85, 'sofa'); return 3; }], [1.7, u => { g.c(u + 0.85, v, 0.35, 'bistro'); g.c(u + 0.25, v, 0.2, 'stool'); g.c(u + 1.45, v, 0.2, 'stool'); return 2; }], [2.3, u => { g.r(u, v - 0.4, 0.8, 0.8, 'arm'); g.c(u + 1.15, v, 0.22, 'ctab'); g.r(u + 1.5, v - 0.4, 0.8, 0.8, 'arm'); return 2; }], [1.2, u => { g.r(u, v - 0.6, 1.2, 0.5, 'planter'); return 0; }]];
  for (let u = 0.4; ; k++) { const [w, f] = line[(seed + k) % line.length]; if (u + w > L - 0.4) break; n += f(u); u += w + 0.6; }
  return n;
}

/* ---------- ranking (rule P10 of the planning workbook) ---------- */
/* Five criteria, weights unchanged from the workbook. Each is scored against the best plan of the set, 0 to 1:
     more is better: value / best        less is better: best / value
   Spare area is scored through the share of the floor that has a planned use (1 - spare / usable), so that 0 m2 spare is a valid best.
   score = 100 x sum(weight x criterion). Order: plans without layout errors first, then plans where no room is reached only through another room, then plans that hold the rooms of the brief (at
   least 95% of the rooms and 95% of the desks of the fullest plans), then those that hold the rest of it (no more than 5% of all items left out beyond the best, desks as above), then score, then more desks, less spare, shorter exit route, and last the order they were given in. */
const RANK_WEIGHTS = { desks: 0.40, m2PerDesk: 0.15, spare: 0.15, glazing: 0.15, exit: 0.15 };
function planMeasures(plan) {
  const real = plan.zones.filter(z => z.zid !== 'SPARE' && !z.leftover), A = l => l.reduce((s, r) => s + r.w * r.h, 0), a = plan.area || areaStatsFromPlan(plan), desks = plan.zones.filter(z => z.zid === 'Z-01'), arch = plan.arch;
  const n = desks.reduce((s, z) => s + (z.placedN || 0), 0), glz = (arch && arch.envelope && arch.envelope.glazing) || [];
  const near = (x, y) => glz.some(g => { const dx = g.x2 - g.x1, dy = g.y2 - g.y1, t = clamp(((x - g.x1) * dx + (y - g.y1) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - g.x1 - t * dx, y - g.y1 - t * dy) <= 6; });
  const floor = Math.max(0, (a.gross || 0) - (a.exclTotal || 0));
  return { desks: n, usable: arR2(floor), m2PerDesk: n ? arR2(A(desks.map(z => z.rect)) / n) : null, floorPerDesk: n ? arR2(floor / n) : null,
    spare: arR2(Math.max(0, floor - A(real.map(z => z.rect)) - A(plan.corridors || []))),   // everything without a planned use, whether or not it was furnished afterwards
    glazing: desks.reduce((s, z) => s + (z.furn || []).filter(f => f.t === 'desk' && near(f.x + f.w / 2, f.y + f.h / 2)).length, 0),
    exit: arch && arch.metrics ? arch.metrics.egress.max_travel_m : null, errors: arch && arch.diag ? arch.diag.counts.errors : 0, via: arch && arch.diag ? arch.diag.warnings.filter(w => w.code === 'access_via_room').length : 0, rooms: plan.zones.filter(z => z.enclosed && z.zid !== 'Z-02').length, lost: plan.lost ?? null };
}
function rankPlans(plans) {
  const M = plans.map(planMeasures), hi = k => Math.max(0, ...M.map(m => m[k] || 0)), lo = k => Math.min(...M.map(m => m[k] || Infinity)), used = m => m.usable ? 1 - m.spare / m.usable : 0;
  const best = { desks: hi('desks'), glazing: hi('glazing'), m2: lo('m2PerDesk'), exit: lo('exit'), used: Math.max(0, ...M.map(used)), lost: Math.min(...M.map(m => m.lost || 0)), rooms: hi('rooms') }, up = (v, b) => b > 0 ? (v || 0) / b : 1, down = (v, b) => !v ? 0 : isFinite(b) ? b / v : 1;
  const out = M.map((m, i) => {
    const parts = { desks: up(m.desks, best.desks), m2PerDesk: down(m.m2PerDesk, best.m2), spare: up(used(m), best.used), glazing: up(m.glazing, best.glazing), exit: down(m.exit, best.exit) };
    return { index: i, measures: m, parts, score: Math.round(1000 * Object.keys(RANK_WEIGHTS).reduce((s, k) => s + RANK_WEIGHTS[k] * parts[k], 0)) / 10, holds: m.rooms >= 0.95 * best.rooms - 1e-9 && m.desks >= 0.95 * best.desks - 1e-9, open: m.desks >= 0.95 * best.desks - 1e-9 && (m.lost || 0) - best.lost <= 0.05 * (m.rooms + (m.lost || 0)) };
  });
  out.slice().sort((a, b) => (a.measures.errors > 0) - (b.measures.errors > 0) || (a.measures.via > 0) - (b.measures.via > 0) || b.holds - a.holds || b.open - a.open || b.score - a.score || b.measures.desks - a.measures.desks || a.measures.spare - b.measures.spare || (a.measures.exit || 1e9) - (b.measures.exit || 1e9) || a.index - b.index).forEach((r, k) => { r.rank = k + 1; });
  return out;
}
/* Room arrangements tried for one layout option; the best ranked one is kept and the comparison stays on the plan (plan.roomRank) */
const ROOM_MODES = { double: 'Room blocks back to back round the core', single: 'One row of rooms round the core', inner: 'Rooms on the inner side of each wing', ends: 'Rooms at the ends of the floor', option: 'Rooms where the layout option puts them' };
function roomSolve(S, tune, dry) {
  if (dry) return buildPlan({ ...S, roomMode: 'option' }, tune, dry);
  const names = Object.keys(ROOM_MODES).filter(m => (m !== 'double' && m !== 'single') || S.floor.cores.length), pre = [], modes = [], seen = new Set();
  const attempt = grouped => names.forEach(m => { const o = { roomMode: m, roomGrouped: grouped }, p = buildPlan({ ...S, ...o, roomPre: true }, tune), k = JSON.stringify([p.corridors, p.zones.map(z => z.rect)]); if (!seen.has(k)) { seen.add(k); pre.push(p); modes.push(o); } });
  attempt(false);
  if (pre.every(p => p.lost)) attempt(true);                 // spreading the cabins may cost rooms: cabins kept together are the fallback
  // shortlist on everything that is known before doors are placed (all but errors and exit distance), then finish the best and, where the exit distance could
  // still change the order, the runner-up, and rank those in full
  const first = rankPlans(pre), late = r => !r.holds ? 2 : modes[r.index].roomGrouped ? 1 : 0, order = first.slice().sort((a, b) => late(a) - late(b) || a.rank - b.rank).map(r => r.index), done = [];
  for (const i of order) { if (done.some(d => { const m = planMeasures(d.p); return !m.errors && !m.via; }) && (done.length > 1 || late(first[i]) !== late(first[done[0].i]) || first[i].holds !== first[order[0]].holds || first[i].open !== first[order[0]].open || first[order[0]].score - first[i].score > 100 * RANK_WEIGHTS.exit)) break; done.push({ i, p: buildPlan({ ...S, ...modes[i], roomQuick: true }, pre[i].tune) }); }
  const last = rankPlans(done.map(d => d.p)), win = last.find(r => r.rank === 1); let out = done[win.index].p;
  if (win.measures.errors) { const p = buildPlan({ ...S, ...modes[done[win.index].i] }); if (planMeasures(p).errors < win.measures.errors) out = p; }   // the engine's own rescue settings
  out.roomRank = { used: modes[done[win.index].i].roomMode, grouped: modes[done[win.index].i].roomGrouped, tried: order.map((i, k) => { const n = done.findIndex(d => d.i === i), r = n >= 0 ? last[n] : first[i]; return { mode: modes[i].roomMode, grouped: modes[i].roomGrouped, label: ROOM_MODES[modes[i].roomMode], rank: n >= 0 ? r.rank : done.length + 1 + order.slice(0, k).filter(q => !done.some(d => d.i === q)).length, finished: n >= 0, score: r.score, holds: r.holds, open: r.open, ...r.measures }; }).sort((a, b) => a.rank - b.rank) };
  return out;
}
