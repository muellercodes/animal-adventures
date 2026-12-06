// ---------- Animals: procedural 3D animal rigs (three.js r149, skinned lofts) ----------
const Animals = (() => {
  const ids = ['duck', 'swan', 'chicken', 'frog', 'lizard', 'snake', 'bunny', 'squirrel', 'turtle', 'fox', 'owl', 'deer', 'parrot', 'moose'];
  const TAU = Math.PI * 2, PI = Math.PI, DEG = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const fract = (x) => x - Math.floor(x);

  // ---------- noise ----------
  function hash3(x, y, z) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function noise(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const a = lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx);
    const b = lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx);
    const c = lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx);
    const d = lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx);
    return lerp(lerp(a, b, fy), lerp(c, d, fy), fz);
  }
  function fbm(x, y, z, oct) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f + i * 17.3, y * f, z * f); n += a; f *= 2.07; a *= 0.5; }
    return s / n;
  }
  // Worley F1 distance (cell units) for spots and mottling
  function cells(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let best = 9;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j, cz = iz + k;
      const dx = cx + hash3(cx, cy, cz) - x, dy = cy + hash3(cx + 31, cy, cz) - y, dz = cz + hash3(cx, cy + 57, cz) - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // ---------- color ----------
  const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  function linColor(h) { const a = hex(h), c = new THREE.Color(); c.r = s2l(a[0]); c.g = s2l(a[1]); c.b = s2l(a[2]); return c; }
  // paint output helpers (C holds sRGB 0..1 plus roughness/metalness)
  const cset = (C, c) => { C.r = c[0]; C.g = c[1]; C.b = c[2]; };
  const cmix = (C, c, t) => { if (t <= 0) return; if (t > 1) t = 1; C.r += (c[0] - C.r) * t; C.g += (c[1] - C.g) * t; C.b += (c[2] - C.b) * t; };
  const cmul = (C, f) => { C.r *= f; C.g *= f; C.b *= f; };

  // ---------- loft geometry ----------
  // key: [x, y, z, halfWidth, top, bottom, exponent]; cross sections are perpendicular to the path.
  const SF = ['x', 'y', 'z', 'w', 't', 'b', 'e'];
  function station(a) { return { x: a[0], y: a[1], z: a[2], w: a[3], t: a[4], b: a[5] === undefined ? a[4] : a[5], e: a[6] || 2 }; }
  function crStation(k0, k1, k2, k3, t) {
    const o = {}, t2 = t * t, t3 = t2 * t;
    for (let i = 0; i < 7; i++) {
      const f = SF[i], p0 = k0[f], p1 = k1[f], p2 = k2[f], p3 = k3[f];
      let v = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      if (i >= 3) { const lo = Math.min(p1, p2), hi = Math.max(p1, p2); v = clamp(v, lo * 0.9, hi * 1.08); }
      o[f] = v;
    }
    return o;
  }
  function sectionPoint(w, t, b, e, th, out) {
    const s = Math.sin(th), c = Math.cos(th), h = c >= 0 ? t : b;
    if (e === 2) { out[0] = w * s; out[1] = h * c; } else {
      const k = 2 / e;
      out[0] = w * Math.sign(s) * Math.pow(Math.abs(s), k);
      out[1] = h * Math.sign(c) * Math.pow(Math.abs(c), k);
    }
    return out;
  }
  function buildLoft(def) {
    const keys = def.keys.map(station), segs = def.segs || 10, sub = def.sub || 3;
    const n = keys.length, st = [];
    const refl = (a, b) => { const o = Object.assign({}, a); o.x = 2 * a.x - b.x; o.y = 2 * a.y - b.y; o.z = 2 * a.z - b.z; return o; };
    for (let i = 0; i < n - 1; i++) {
      const k0 = i > 0 ? keys[i - 1] : refl(keys[0], keys[1]);
      const k3 = i + 2 < n ? keys[i + 2] : refl(keys[n - 1], keys[n - 2]);
      for (let s = 0; s < sub; s++) st.push(crStation(k0, keys[i], keys[i + 1], k3, s / sub));
    }
    st.push(Object.assign({}, keys[n - 1]));
    const V = (s) => new THREE.Vector3(s.x, s.y, s.z);
    const addCap = (atEnd, nr, lenScale) => {
      const B = atEnd ? st[st.length - 1] : st[0], C2 = atEnd ? st[st.length - 2] : st[1];
      const T = V(B).sub(V(C2)).normalize();
      const r = (B.w + (B.t + B.b) * 0.5) * 0.5, L = r * (lenScale || 0.9);
      const caps = [];
      for (let k = 1; k <= nr; k++) {
        const ph = (k / nr) * PI * 0.5, c = Math.cos(ph);
        const p = V(B).addScaledVector(T, L * Math.sin(ph));
        caps.push({ x: p.x, y: p.y, z: p.z, w: B.w * c, t: B.t * c, b: B.b * c, e: B.e });
      }
      if (atEnd) st.push(...caps); else st.unshift(...caps.reverse());
    };
    if (def.cap0) addCap(false, def.cap0 === true ? 3 : def.cap0, def.capLen0);
    if (def.cap1) addCap(true, def.cap1 === true ? 3 : def.cap1, def.capLen1);
    const R = st.length, side0 = new THREE.Vector3().fromArray(def.side || [1, 0, 0]);
    const rings = [];
    let arc = 0;
    for (let i = 0; i < R; i++) {
      const s = st[i], C = V(s);
      const a = st[Math.max(0, i - 1)], b = st[Math.min(R - 1, i + 1)];
      const T = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      if (T.lengthSq() < 1e-12) T.set(0, 0, 1); T.normalize();
      const N = new THREE.Vector3().crossVectors(T, side0);
      if (N.lengthSq() < 1e-8) N.set(0, 1, 0); N.normalize();
      const S = new THREE.Vector3().crossVectors(N, T).normalize();
      if (i > 0) arc += C.distanceTo(rings[i - 1].C);
      rings.push({ C, T, N, S, w: s.w, t: s.t, b: s.b, e: s.e, arc });
    }
    const len = arc || 1e-6;
    const pos = [], idx = [], uvu = [], arcs = [], ringOf = [], tmp = [0, 0];
    const fz = def.fuzz || 0, fzf = def.fuzzFreq || 9;
    for (let i = 0; i < R; i++) {
      const r = rings[i];
      for (let j = 0; j <= segs; j++) {
        const th = (j / segs) * TAU;
        sectionPoint(r.w, r.t, r.b, r.e, th, tmp);
        if (fz) {
          const jj = j % segs, ends = sstep(0, 0.12, r.arc / Math.max(arc, 1e-6)) * sstep(1, 0.88, r.arc / Math.max(arc, 1e-6));
          const k = 1 + fz * ends * (noise(i * 0.9 + 0.5, (jj / segs) * fzf, 3.7) - 0.45) * 2;
          tmp[0] *= k; tmp[1] *= k;
        }
        pos.push(r.C.x + r.S.x * tmp[0] + r.N.x * tmp[1], r.C.y + r.S.y * tmp[0] + r.N.y * tmp[1], r.C.z + r.S.z * tmp[0] + r.N.z * tmp[1]);
        uvu.push(j / segs); arcs.push(r.arc); ringOf.push(i);
      }
    }
    const rw = segs + 1;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < segs; j++) {
      const a = i * rw + j, b = a + rw, c = a + 1, d = b + 1;
      idx.push(a, b, c, b, d, c);
    }
    const nrm = computeNormals(pos, idx);
    for (let i = 0; i < R; i++) {
      const a = i * rw, b = a + segs;
      let x = nrm[a * 3] + nrm[b * 3], y = nrm[a * 3 + 1] + nrm[b * 3 + 1], z = nrm[a * 3 + 2] + nrm[b * 3 + 2];
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      nrm[a * 3] = nrm[b * 3] = x; nrm[a * 3 + 1] = nrm[b * 3 + 1] = y; nrm[a * 3 + 2] = nrm[b * 3 + 2] = z;
      const r = rings[i];
      if (Math.max(r.w, r.t, r.b) < 1e-4) {
        const sg = i === 0 ? -1 : 1;
        for (let j = 0; j <= segs; j++) { const k = (a + j) * 3; nrm[k] = r.T.x * sg; nrm[k + 1] = r.T.y * sg; nrm[k + 2] = r.T.z * sg; }
      }
    }
    return { rings, segs, pos, idx, nrm, uvu, arcs, ringOf, len };
  }
  function computeNormals(pos, idx) {
    const n = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
    return Array.from(n);
  }
  // interpolated ring at arc length s (for texture painting)
  function ringAt(L, s, o) {
    const rs = L.rings;
    let i = 0;
    while (i < rs.length - 2 && rs[i + 1].arc < s) i++;
    const a = rs[i], b = rs[i + 1] || a, span = b.arc - a.arc, f = span > 1e-9 ? clamp((s - a.arc) / span, 0, 1) : 0;
    o.C.lerpVectors(a.C, b.C, f); o.S.lerpVectors(a.S, b.S, f).normalize(); o.N.lerpVectors(a.N, b.N, f).normalize();
    o.w = lerp(a.w, b.w, f); o.t = lerp(a.t, b.t, f); o.b = lerp(a.b, b.b, f); o.e = lerp(a.e, b.e, f);
    return o;
  }

  // ---------- skin weights for a loft part ----------
  // bones: ordered names along the path. Each bone after the first takes over at the projection of its pivot onto the path.
  function skinStarts(L, names, rest) {
    const R = L.rings.length, starts = [];
    for (let k = 0; k < names.length; k++) {
      if (k === 0) { starts.push(-1e9); continue; }
      const p = rest[names[k]];
      let best = 1e9, bi = 0;
      for (let i = 0; i < R; i++) { const d = L.rings[i].C.distanceToSquared(p); if (d < best) { best = d; bi = i; } }
      starts.push(L.rings[bi].arc);
    }
    return starts;
  }
  // bone weights at arc length s along the path
  function skinAt(starts, names, s, blend) {
    let k = 0;
    while (k < names.length - 1 && s >= starts[k + 1]) k++;
    const w = new Map();
    w.set(k, 1);
    if (k + 1 < names.length) { const f = 1 - sstep(starts[k + 1] - blend, starts[k + 1] + blend, s); const g = 1 - f; if (g > 0.001) { w.set(k + 1, g); w.set(k, f); } }
    if (k > 0) { const g = 1 - sstep(starts[k] - blend, starts[k] + blend, s); if (g > 0.001) { const cur = w.get(k); w.set(k - 1, g * cur); w.set(k, cur * (1 - g)); } }
    return Array.from(w.entries()).map(([kk, ww]) => [names[kk], ww]);
  }
  function skinLoft(L, names, rest, blend) {
    const starts = skinStarts(L, names, rest);
    return L.rings.map((r) => skinAt(starts, names, r.arc, blend));
  }

  // ---------- geometry assembly ----------
  // A "part" is a loft or custom mesh with per-vertex bone weights. Parts are merged per material into one skinned geometry.
  function newBatch(age) { return { pos: [], nrm: [], uv: [], duv: [], col: [], si: [], sw: [], idx: [], age: age || null, mor: age ? [] : null, parts: [] }; }
  const _pv = new THREE.Vector3(), _pn = new THREE.Vector3(), _pd = new THREE.Vector3();
  function pushPart(bt, P, boneIndex, uvFn, colFn, mirror) {
    const base = bt.pos.length / 3, nv = P.pos.length / 3;
    // index range of this part (fur shells pick parts by name)
    bt.parts.push({ name: P.name || '', i0: bt.idx.length, i1: bt.idx.length + P.idx.length });
    for (let v = 0; v < nv; v++) {
      const x = P.pos[v * 3], y = P.pos[v * 3 + 1], z = P.pos[v * 3 + 2];
      bt.pos.push(mirror ? -x : x, y, z);
      bt.nrm.push(mirror ? -P.nrm[v * 3] : P.nrm[v * 3], P.nrm[v * 3 + 1], P.nrm[v * 3 + 2]);
      const uv = uvFn ? uvFn(v) : [0, 0];
      bt.uv.push(uv[0], uv[1]);
      if (P.duv) bt.duv.push(mirror ? -P.duv[v * 3] : P.duv[v * 3], P.duv[v * 3 + 1], P.duv[v * 3 + 2]); else bt.duv.push(0, 0, 0);
      const c = colFn ? colFn(v, x, y, z) : [1, 1, 1];
      bt.col.push(s2l(c[0]), s2l(c[1]), s2l(c[2]));
      const ws = P.weights(v);
      const four = [[0, 0], [0, 0], [0, 0], [0, 0]];
      let tot = 0;
      for (let k = 0; k < Math.min(4, ws.length); k++) { let nm = ws[k][0]; if (mirror) nm = mirrorName(nm, boneIndex); four[k] = [boneIndex[nm], ws[k][1]]; tot += ws[k][1]; }
      for (let k = 0; k < 4; k++) { four[k][0] = four[k][0] || 0; four[k][1] = tot > 0 ? four[k][1] / tot : (k === 0 ? 1 : 0); bt.si.push(four[k][0]); bt.sw.push(four[k][1]); }
      if (bt.mor) {
        _pv.set(mirror ? -x : x, y, z); _pn.set(mirror ? -P.nrm[v * 3] : P.nrm[v * 3], P.nrm[v * 3 + 1], P.nrm[v * 3 + 2]);
        babyDelta(bt.age, _pv, P.fluff === false ? null : _pn, four, _pd);
        // parts can bring an extra newborn offset (hair cards: a foal's short mane and tail)
        if (P.babyAdd) { const b = P.babyAdd(v); _pd.x += mirror ? -b[0] : b[0]; _pd.y += b[1]; _pd.z += b[2]; }
        // a part's own baby shape change (adult space), through the linear part of its bones' baby maps
        if (P.bdelta) {
          const dx = P.bdelta[v * 3] * (mirror ? -1 : 1), dy = P.bdelta[v * 3 + 1], dz = P.bdelta[v * 3 + 2];
          for (let k = 0; k < 4; k++) {
            const w = four[k][1];
            if (w <= 0) continue;
            const M = bt.age.maps[four[k][0]].M;
            _pd.x += w * (M[0] * dx + M[1] * dy + M[2] * dz); _pd.y += w * (M[3] * dx + M[4] * dy + M[5] * dz); _pd.z += w * (M[6] * dx + M[7] * dy + M[8] * dz);
          }
        }
        bt.mor.push(_pd.x, _pd.y, _pd.z);
      }
    }
    for (let i = 0; i < P.idx.length; i += 3) {
      if (mirror) bt.idx.push(base + P.idx[i], base + P.idx[i + 2], base + P.idx[i + 1]);
      else bt.idx.push(base + P.idx[i], base + P.idx[i + 1], base + P.idx[i + 2]);
    }
  }
  function mirrorName(nm, boneIndex) {
    if (nm.endsWith('L')) { const r = nm.slice(0, -1) + 'R'; if (boneIndex[r] !== undefined) return r; }
    return nm;
  }
  function batchGeometry(bt, withColor) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bt.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bt.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bt.uv, 2));
    if (!withColor) g.setAttribute('duv', new THREE.Float32BufferAttribute(bt.duv, 3));
    if (withColor) g.setAttribute('color', new THREE.Float32BufferAttribute(bt.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bt.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(bt.sw, 4));
    g.setIndex(bt.idx);
    if (bt.mor) { g.morphAttributes.position = [new THREE.Float32BufferAttribute(bt.mor, 3)]; g.morphTargetsRelative = true; }
    g.computeBoundingSphere();
    g.boundingSphere.radius *= 1.35;
    return g;
  }

  // ---------- custom small meshes (in rest root space) ----------
  // flat fan / web: outline points (closed polygon, roughly convex) around a center, thickness via two layers
  function fanPart(center, outline, thick, normalDir) {
    const pos = [], idx = [];
    const n = outline.length;
    const up = new THREE.Vector3().fromArray(normalDir || [0, 1, 0]).normalize();
    for (let s = 0; s < 2; s++) {
      const off = (s ? -0.5 : 0.5) * thick;
      pos.push(center[0] + up.x * off, center[1] + up.y * off, center[2] + up.z * off);
      for (const p of outline) pos.push(p[0] + up.x * off, p[1] + up.y * off, p[2] + up.z * off);
    }
    const b = n + 1;
    for (let i = 0; i < n; i++) {
      const a = 1 + i, c = 1 + ((i + 1) % n);
      idx.push(0, a, c);
      idx.push(b, b + c, b + a);
      idx.push(a, b + a, c, c, b + a, b + c);
    }
    const nrm = computeNormals(pos, idx);
    // make the face normals crisp up/down
    for (let i = 0; i < pos.length / 3; i++) { const sg = i < b ? 1 : -1; nrm[i * 3] = up.x * sg; nrm[i * 3 + 1] = up.y * sg; nrm[i * 3 + 2] = up.z * sg; }
    return { pos, nrm, idx };
  }
  // tube along a 3D polyline with radii (for antlers, toes, claws, whiskers); uses parallel transport frames
  function tubePart(pts, radii, segs, capEnd) {
    const P = pts.map((p) => new THREE.Vector3().fromArray(p));
    const n = P.length, pos = [], idx = [];
    let prevN = null;
    const frames = [];
    for (let i = 0; i < n; i++) {
      const T = new THREE.Vector3().subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      let N;
      if (!prevN) { N = Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); N.sub(T.clone().multiplyScalar(N.dot(T))).normalize(); }
      else { N = prevN.clone().sub(T.clone().multiplyScalar(prevN.dot(T))).normalize(); }
      prevN = N;
      const B = new THREE.Vector3().crossVectors(T, N);
      frames.push([T, N, B]);
    }
    for (let i = 0; i < n; i++) {
      const [, N, B] = frames[i], r = radii[i];
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r;
        pos.push(P[i].x + N.x * c + B.x * s, P[i].y + N.y * c + B.y * s, P[i].z + N.z * c + B.z * s);
      }
    }
    const rw = segs + 1;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < segs; j++) { const a = i * rw + j, b = a + rw; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    if (capEnd) {
      const tip = P[n - 1].clone().addScaledVector(frames[n - 1][0], radii[n - 1] * 0.8);
      const ti = pos.length / 3; pos.push(tip.x, tip.y, tip.z);
      for (let j = 0; j < segs; j++) { const a = (n - 1) * rw + j; idx.push(a, a + 1, ti); }
    }
    const nrm = computeNormals(pos, idx);
    for (let i = 0; i < n; i++) { const a = i * rw, b = a + segs; for (let k = 0; k < 3; k++) { const m = (nrm[a * 3 + k] + nrm[b * 3 + k]) * 0.5; nrm[a * 3 + k] = nrm[b * 3 + k] = m; } }
    return { pos, nrm, idx };
  }
  // thick plate from a closed 2D outline (star shaped around ctr); map(u, v, w, out) places points in 3D.
  // rings of scaled outlines give smooth bending; thickness tapers to the rim.
  function platePart(outline, ctr, nRing, thick, map) {
    const n = outline.length, pos = [], idx = [], o3 = new THREE.Vector3();
    const put = (u, v, w) => { map(u, v, w, o3); pos.push(o3.x, o3.y, o3.z); };
    const ringPt = (k, i) => { const s = k / nRing; return [ctr[0] + (outline[i][0] - ctr[0]) * s, ctr[1] + (outline[i][1] - ctr[1]) * s]; };
    for (let side = 0; side < 2; side++) {
      const sg = side ? -1 : 1;
      put(ctr[0], ctr[1], sg * thick * 0.5);
      for (let k = 1; k <= nRing; k++) {
        const th = thick * 0.5 * (1 - 0.65 * Math.pow(k / nRing, 2));
        for (let i = 0; i < n; i++) { const q = ringPt(k, i); put(q[0], q[1], sg * th); }
      }
    }
    const per = 1 + nRing * n, vi = (side, k, i) => side * per + (k === 0 ? 0 : 1 + (k - 1) * n + (i % n));
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < n; i++) {
        const a = [vi(side, 0, 0), vi(side, 1, i), vi(side, 1, i + 1)];
        if (side) idx.push(a[0], a[2], a[1]); else idx.push(a[0], a[1], a[2]);
        for (let k = 1; k < nRing; k++) {
          const p0 = vi(side, k, i), p1 = vi(side, k, i + 1), p2 = vi(side, k + 1, i), p3 = vi(side, k + 1, i + 1);
          if (side) idx.push(p0, p3, p2, p0, p1, p3); else idx.push(p0, p2, p3, p0, p3, p1);
        }
      }
    }
    for (let i = 0; i < n; i++) { const a = vi(0, nRing, i), b = vi(0, nRing, i + 1), c = vi(1, nRing, i), d = vi(1, nRing, i + 1); idx.push(a, c, b, b, c, d); }
    return { pos, nrm: computeNormals(pos, idx), idx };
  }
  function spherePart(c, r, ws, hs, sx, sy, sz) {
    const g = new THREE.SphereGeometry(1, ws || 10, hs || 8);
    const p = g.attributes.position.array, nn = g.attributes.normal.array, pos = [], nrm = [];
    for (let i = 0; i < p.length; i += 3) {
      pos.push(c[0] + p[i] * r * (sx || 1), c[1] + p[i + 1] * r * (sy || 1), c[2] + p[i + 2] * r * (sz || 1));
      const nx = nn[i] / (sx || 1), ny = nn[i + 1] / (sy || 1), nz = nn[i + 2] / (sz || 1), l = Math.hypot(nx, ny, nz);
      nrm.push(nx / l, ny / l, nz / l);
    }
    const idx = Array.from(g.index.array);
    g.dispose();
    return { pos, nrm, idx };
  }

  // ---------- atlas painting ----------
  const PAD = 3;
  function paintAtlas(W, H, bands, paint, wantOrm, defRough, baby) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    let cv2 = null, ctx2 = null, img2 = null, d2 = null;
    if (wantOrm) { cv2 = document.createElement('canvas'); cv2.width = W; cv2.height = H; ctx2 = cv2.getContext('2d'); img2 = ctx2.createImageData(W, H); d2 = img2.data; }
    const RG = { C: new THREE.Vector3(), S: new THREE.Vector3(), N: new THREE.Vector3(), w: 0, t: 0, b: 0, e: 2 };
    const P = { part: '', x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0, up: 0, sd: 0, arc: 0, len: 0, cx: 0, cy: 0, baby: !!baby };
    const C = { r: 0, g: 0, b: 0, ro: defRough, me: 0, fl: 1 }, tmp = [0, 0];
    for (const bd of bands) {
      const L = bd.loft, inner = bd.y1 - bd.y0 - 2 * PAD;
      P.part = bd.name; P.len = L ? L.len : 1;
      for (let y = bd.y0; y < bd.y1; y++) {
        const v = clamp((y + 0.5 - bd.y0 - PAD) / Math.max(1, inner), 0, 1);
        if (L) ringAt(L, v * L.len, RG);
        for (let x = 0; x < W; x++) {
          const u = (x + 0.5) / W, th = u * TAU;
          P.u = u; P.v = v; P.arc = v * P.len;
          if (L) {
            sectionPoint(RG.w, RG.t, RG.b, RG.e, th, tmp);
            const s = Math.sin(th), c = Math.cos(th);
            P.sd = s; P.up = c;
            P.x = RG.C.x + RG.S.x * tmp[0] + RG.N.x * tmp[1];
            P.y = RG.C.y + RG.S.y * tmp[0] + RG.N.y * tmp[1];
            P.z = RG.C.z + RG.S.z * tmp[0] + RG.N.z * tmp[1];
            const a = s / Math.max(RG.w, 1e-4), bb = c / Math.max(c >= 0 ? RG.t : RG.b, 1e-4);
            let nx = RG.S.x * a + RG.N.x * bb, ny = RG.S.y * a + RG.N.y * bb, nz = RG.S.z * a + RG.N.z * bb;
            const l = Math.hypot(nx, ny, nz) || 1; P.nx = nx / l; P.ny = ny / l; P.nz = nz / l;
            const rr = (RG.w + RG.t) * 0.5 + 0.004;
            P.cx = c * rr; P.cy = s * rr;
          } else { P.sd = Math.sin(th); P.up = Math.cos(th); }
          C.r = C.g = C.b = 0.5; C.ro = defRough; C.me = 0; C.fl = bd.fl == null ? 1 : bd.fl;
          paint(P, C);
          const o = (y * W + x) * 4;
          d[o] = clamp(C.r * 255, 0, 255); d[o + 1] = clamp(C.g * 255, 0, 255); d[o + 2] = clamp(C.b * 255, 0, 255); d[o + 3] = 255;
          // second map: R fur length (for fur shells), G roughness, B metalness
          if (d2) { d2[o] = clamp(C.fl * 255, 0, 255); d2[o + 1] = clamp(C.ro * 255, 0, 255); d2[o + 2] = clamp(C.me * 255, 0, 255); d2[o + 3] = 255; }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 2;
    let orm = null;
    if (ctx2) { ctx2.putImageData(img2, 0, 0); orm = new THREE.CanvasTexture(cv2); orm.wrapS = THREE.RepeatWrapping; orm.wrapT = THREE.ClampToEdgeWrapping; }
    return { tex, orm };
  }
  // fur/feather grain helper: streaks along the part axis
  function grain(P, around, along, oct) { return fbm(P.cx * around + 3.1, P.cy * around + 7.7, P.arc * along, oct || 3); }

  // ---------- surface detail ----------
  // One shared tiling texture, made once: R fur strands (along +v), G overlapping feather tips (pointing +v),
  // B scales (cells with grooves), A fine skin grain. Each fur loft gets a 'duv' attribute in tile units
  // (around x along), so the pattern keeps a real-world size on every part.
  let detailTexC = null;
  function detailTex() {
    if (detailTexC) return detailTexC;
    const N = 128, fur = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
    const wrap = (v) => ((v % N) + N) % N;
    let sd = 7;
    const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
    for (let k = 0; k < 700; k++) {
      const x0 = rnd() * N, y0 = rnd() * N, len = 6 + rnd() * 14, w = 0.6 + rnd() * 0.7, sl = (rnd() - 0.5) * 0.25, hg = 0.4 + 0.6 * rnd();
      for (let j = 0; j < len; j++) {
        const f = j / len, x = x0 + sl * j, a = hg * Math.sqrt(Math.sin(PI * f)), xi = Math.floor(x), yy = wrap(Math.floor(y0 + j)) * N;
        for (let dx = -1; dx <= 1; dx++) {
          const px = xi + dx, dd = Math.abs(px + 0.5 - x) / w;
          if (dd >= 1) continue;
          const o = yy + wrap(px), v = a * (1 - dd * dd);
          if (v > fur[o]) fur[o] = v;
        }
      }
    }
    // periodic value noise (period P cells)
    const pv = (x, y, P, s) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const h = (i, j) => hash3(((i % P) + P) % P, ((j % P) + P) % P, s);
      return lerp(lerp(h(ix, iy), h(ix + 1, iy), fx), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), fx), fy);
    };
    // feathers: 4 columns x 4 rows per tile, staggered; the front-most feather covering a pixel wins
    const FC = 4, FR = 4, cw = N / FC, rh = N / FR;
    // scales: periodic worley, 8 x 8 cells
    const SC = 8, sw = N / SC;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = y * N + x;
      const clump = pv(x / N * 8, y / N * 3, 8, 3) * 0.6 + pv(x / N * 16, y / N * 6, 16, 4) * 0.4;
      const R = clamp(fur[o] * 0.8 + 0.25 * clump, 0, 1);
      let G = 0.35;
      const r0 = Math.floor(y / rh);
      for (let r = r0 - 1; r <= r0 + 2; r++) {
        let best = -1, bq = 9, bk = 1;
        const rw = ((r % FR) + FR) % FR, ro = (r & 1) * 0.5 + (hash3(rw, 0, 21) - 0.5) * 0.35;
        for (let c = -1; c <= FC; c++) {
          const cc = ((c % FC) + FC) % FC, hw = cw * (0.56 + 0.14 * hash3(rw, cc, 23));
          const cx = (c + 0.5 + ro) * cw, q = (wrap(x - cx + N / 2) - N / 2) / hw;
          if (Math.abs(q) >= 1) continue;
          const tip = (r + 1) * rh + (hash3(rw, cc, 22) - 0.5) * 0.3 * rh - rh * 0.5 * (1 - Math.sqrt(1 - q * q));
          if (y < tip && y > tip - rh * 2.2 && Math.abs(q) < bq) { bq = Math.abs(q); best = tip; bk = 0.88 + 0.24 * hash3(rw, cc, 24); }
        }
        if (best >= 0) {
          const e = (best - y) / rh;
          G = (0.42 + 0.5 * (1 - Math.min(1, e * 1.1)) - 0.1 * sstep(0.12, 0.0, bq)) * bk;
          break;
        }
      }
      let f1 = 9, f2 = 9;
      const gx = x / sw, gy = y / sw, ix = Math.floor(gx), iy = Math.floor(gy);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = ix + i, cy = iy + j, wx = ((cx % SC) + SC) % SC, wy = ((cy % SC) + SC) % SC;
        const dx = cx + 0.15 + 0.7 * hash3(wx, wy, 11) - gx, dy = cy + 0.15 + 0.7 * hash3(wx, wy, 12) - gy, dd = Math.sqrt(dx * dx + dy * dy);
        if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
      }
      const B = sstep(0.0, 0.22, f2 - f1) * (1 - 0.35 * f1);
      const A = 0.5 + 0.35 * (pv(x / N * 16, y / N * 16, 16, 5) - 0.5) + 0.3 * (pv(x / N * 32, y / N * 32, 32, 6) - 0.5);
      d[o * 4] = R * 255; d[o * 4 + 1] = G * 255; d[o * 4 + 2] = B * 255; d[o * 4 + 3] = clamp(A, 0, 1) * 255;
    }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    detailTexC = t;
    return t;
  }
  const DETAIL_KIND = { fur: 0, feather: 1, scale: 2, skin: 3 };
  // detail settings per species: kind, tile (m), amt (color), bump, sheen (soft rim light of fur)
  const DETAIL_DEF = {
    fur: { amt: 0.2, bump: 0.35, sheen: 0.32 }, feather: { amt: 0.14, bump: 0.3, sheen: 0.1 },
    scale: { amt: 0.22, bump: 0.45, sheen: 0.04 }, skin: { amt: 0.12, bump: 0.25, sheen: 0.06 },
  };
  function detailOf(spec) {
    const d = spec.detail || {}, kind = d.kind || (spec.feathers ? 'feather' : 'fur');
    return Object.assign({ kind, tile: clamp(spec.size.length * 0.045, 0.01, 0.07) }, DETAIL_DEF[kind], d);
  }
  // fur / skin material patch. Uniforms live in material.userData.aa; one function so all species share programs.
  // aaK = (color amount, bump strength, rim sheen); shells: aaShell (offset along the normal), aaShellK (cut, layer 0..1, lean)
  function aaFurCompile(sh) {
    Object.assign(sh.uniforms, this.userData.aa);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 duv;\nvarying vec3 vDuv;\nuniform float aaShell;\n#ifdef AA_SHELL\nattribute float shl;\nvarying float vShl;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDuv = duv;\n#ifdef AA_SHELL\nvShl = shl;\ntransformed += normal * aaShell * shl;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDuv;\nuniform sampler2D aaDet;\nuniform vec3 aaK;\nuniform vec3 aaShellK;\nuniform float aaKO;\n#ifdef AA_SHELL\nvarying float vShl;\n#endif')
      .replace('#include <map_fragment>', `#include <map_fragment>
  float aaZ = floor(vDuv.z + 0.5), aaAm = floor(aaZ / 4.0 + 0.01) / 8.0;
  vec4 aaMask = vec4(equal(vec4(aaKO >= 0.0 ? aaKO : aaZ - 4.0 * floor(aaZ / 4.0 + 0.01)), vec4(0.0, 1.0, 2.0, 3.0)));
#ifdef AA_SHELL
  vec2 aaUv = vDuv.xy * 1.7 + vec2(0.0, aaShellK.z * vShl);
  float aaH = texture2D(aaDet, aaUv).r;
  float aaFl = texture2D(roughnessMap, vUv).r;
  if (aaH * (0.35 + 0.65 * aaFl) < mix(aaShellK.x, aaShellK.y, vShl) || aaFl < vShl * 0.9) discard;
  diffuseColor.rgb *= 0.82 + 0.3 * vShl;
#else
  vec2 aaUv = vDuv.xy;
  float aaH = dot(texture2D(aaDet, aaUv), aaMask);
  diffuseColor.rgb *= 1.0 + aaK.x * aaAm * (aaH - 0.5) * 2.0;
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifndef AA_SHELL
{
  vec2 aaDx = dFdx(aaUv), aaDy = dFdy(aaUv);
  float aaHx = dot(texture2D(aaDet, aaUv + aaDx), aaMask) - aaH, aaHy = dot(texture2D(aaDet, aaUv + aaDy), aaMask) - aaH;
  vec3 aaSx = dFdx(-vViewPosition), aaSy = dFdy(-vViewPosition);
  vec3 aaR1 = cross(aaSy, normal), aaR2 = cross(normal, aaSx);
  float aaDet0 = dot(aaSx, aaR1) * faceDirection;
  vec3 aaG = sign(aaDet0) * aaK.y * aaAm * (aaHx * aaR1 + aaHy * aaR2);
  normal = normalize(abs(aaDet0) * normal - aaG);
}
#endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float aaRim = pow(1.0 - saturate(dot(normal, geometry.viewDir)), 2.5) * aaK.z;
  reflectedLight.directDiffuse *= 1.0 + aaRim; reflectedLight.indirectDiffuse *= 1.0 + aaRim;
}`);
  }
  function furMaterial(map, orm, rough, det, shell) {
    const m = new THREE.MeshStandardMaterial({ map, roughness: orm ? 1 : rough, metalness: orm ? 1 : 0 });
    if (orm) { m.roughnessMap = orm; m.metalnessMap = orm; }
    m.extensions = { derivatives: true };
    m.userData.aa = {
      aaDet: { value: detailTex() },
      aaK: { value: new THREE.Vector3(det.amt, det.bump * det.tile * 0.03, det.sheen) }, aaShell: { value: 0 }, aaShellK: { value: new THREE.Vector3(0, 0, 0) }, aaKO: { value: -1 },
    };
    if (shell) m.defines = { AA_SHELL: '' };
    m.onBeforeCompile = aaFurCompile;
    return m;
  }

  // ---------- round 16: the realism lift ----------
  // One shared change to how every animal is lit (all but the monarch butterfly and its caterpillar, which stay as they
  // were). A material takes part when it has the AA_LIFT define (liftMat); its shader then gets:
  // - light from the sky in its reflections: an environment worked out in the shader from a few colors the game sets
  //   each frame (setSky: the sky above, the horizon, the ground and the sun), blurred by the surface's roughness, so wet
  //   eyes, noses, beaks, scales and skin catch the sky and the horizon, and fur gets a soft sheen at its edges. No
  //   texture and no extra render pass, so it costs no memory and changes with the time of day for free.
  // - softer light across the shadow line (light that wraps round, as it does through fur and skin), and less of the
  //   sun's plastic-looking shine on fur;
  // - a little more light on the side that faces the sun's half of the sky, so the shaded side is not flat.
  // How much of each, by the coat (detail kind): x sky reflection, y sun shine, z wrap.
  const LIFT_KIND = { fur: [0.45, 0.45, 0.25], feather: [0.7, 0.7, 0.15], scale: [1.1, 1.0, 0.05], skin: [1.0, 0.85, 0.15] };
  // (round 17: a metal body, the robot eagle's sculpt with metal in its json: the sky's full reflection and sun shine, no wrap)
  LIFT_KIND.metal = [1.25, 1.0, 0.0];
  const LIFT_SKIP = { butterfly: 1, caterpillar: 1 };   // (the monarch, its caterpillar and its chrysalis keep their look)
  const LIFT = {
    aaSkyZ: { value: new THREE.Vector3(0.6, 0.69, 0.8) }, aaSkyH: { value: new THREE.Vector3(0.9, 0.98, 1.05) },
    aaSkyG: { value: new THREE.Vector3(0.28, 0.33, 0.18) }, aaSunD: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
    aaSunC: { value: new THREE.Vector3(0.2, 0.19, 0.17) },
  };
  // the game sets these from its lights each frame (70_game timeOfDay); sky and ground are radiance (the hemisphere
  // light's colors times its intensity), the horizon a little brighter and paler than the sky above
  const _lc = new THREE.Color();
  function setSky(hemi, horizon, sunDir, sun) {
    const I = hemi.intensity, s = hemi.color, g = hemi.groundColor;
    LIFT.aaSkyZ.value.set(s.r * I * 0.82, s.g * I * 0.82, s.b * I * 0.82);
    _lc.copy(s).lerp(horizon, 0.5);
    LIFT.aaSkyH.value.set(_lc.r * I * 1.2, _lc.g * I * 1.2, _lc.b * I * 1.2);
    LIFT.aaSkyG.value.set(g.r * I, g.g * I, g.b * I);
    LIFT.aaSunD.value.copy(sunDir);
    const k = sun.intensity * 0.12;
    LIFT.aaSunC.value.set(sun.color.r * k, sun.color.g * k, sun.color.b * k);
  }
  const LIFT_PARS = `
#ifdef AA_LIFT
uniform vec3 aaSkyZ, aaSkyH, aaSkyG, aaSunD, aaSunC, aaLiftK;
// the sky's light coming from world direction d, blurred by roughness r
vec3 aaSkyRad(vec3 d, float r) {
  float w = 0.04 + 0.7 * r * r;
  vec3 c = mix(aaSkyG, mix(aaSkyH, aaSkyZ, smoothstep(0.0, 0.45 + 0.5 * r, d.y)), smoothstep(-w, w, d.y));
  return c + aaSunC * pow(max(dot(d, aaSunD), 0.0), mix(24.0, 2.0, r)) * (1.0 - 0.6 * r);
}
void RE_Direct_AA(const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  float aaNL = dot(geometry.normal, directLight.direction);
  vec3 irradiance = saturate(aaNL) * directLight.color;
  reflectedLight.directSpecular += irradiance * BRDF_GGX(directLight.direction, geometry.viewDir, geometry.normal, material.specularColor, material.specularF90, material.roughness) * aaLiftK.y;
  reflectedLight.directDiffuse += saturate((aaNL + aaLiftK.z) / (1.0 + aaLiftK.z)) * directLight.color * BRDF_Lambert(material.diffuseColor);
}
#undef RE_Direct
#define RE_Direct RE_Direct_AA
#endif`;
  const LIFT_END = `
#ifdef AA_LIFT
{
  vec3 aaNw = inverseTransformDirection(geometry.normal, viewMatrix);
  irradiance *= 1.0 + 0.3 * dot(aaNw, normalize(vec3(aaSunD.x, 0.25, aaSunD.z))) * step(0.0, aaSunD.y);
  radiance += aaSkyRad(inverseTransformDirection(reflect(-geometry.viewDir, geometry.normal), viewMatrix), material.roughness) * aaLiftK.x * (1.0 - 0.5 * material.roughness);
  // (the sky's light then lights the coat as image light does: what the surface reflects is taken off its diffuse
  // light, so the sheen does not wash the colors out)
  iblIrradiance += irradiance; irradiance = vec3(0.0);
}
#endif`;
  // adds the lift to a MeshStandardMaterial shader (inert without the define)
  function liftPatch(sh) {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + LIFT_PARS)
      .replace('#include <lights_fragment_end>', LIFT_END + '\n#include <lights_fragment_end>');
  }
  // for materials with no shader patch of their own (feather blades, hair cards, beaks, tusks, tongues)
  function aaLiftCompile(sh) { Object.assign(sh.uniforms, this.userData.aa); liftPatch(sh); }
  function liftMat(m, kind) {
    if (!m || !m.isMeshStandardMaterial || (m.defines && m.defines.AA_LIFT !== undefined)) return m;
    const k = LIFT_KIND[kind] || LIFT_KIND.skin;
    m.defines = Object.assign(m.defines || {}, { AA_LIFT: '' });
    m.userData.aa = Object.assign(m.userData.aa || {}, LIFT, { aaLiftK: { value: new THREE.Vector3(k[0], k[1], k[2]) } });
    if (m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) m.onBeforeCompile = aaLiftCompile;
    m.needsUpdate = true;
    return m;
  }

  // ---------- feathers (wings and tails) ----------
  // Each feather is a rigid, slightly cambered blade bound to one bone. Blades are defined in their bone's rest frame.
  function featherBlade(len, wid, curl, tipRound, rootW) {
    // returns pos, nrm, idx, uv (u across 0..1, v along 0..1) in a frame where the feather points along +X, width along Z, up +Y
    const nL = 4, pos = [], uv = [], idx = [];
    for (let i = 0; i <= nL; i++) {
      const t = i / nL;
      let wf = t < 0.15 ? lerp(rootW == null ? 0.55 : rootW, 1, t / 0.15) : 1;
      if (t > 1 - tipRound) wf *= Math.sqrt(Math.max(0, 1 - Math.pow((t - (1 - tipRound)) / tipRound, 2)));
      if (i === nL) wf = Math.max(wf, 0.08);
      const droop = curl * t * t * len;
      for (let j = 0; j <= 2; j++) {
        const s = j - 1;
        const zz = s * wid * 0.5 * wf;
        const yy = -droop - Math.abs(s) * wid * 0.08 * wf;
        pos.push(t * len, yy, zz);
        uv.push(j / 2, t);
      }
    }
    for (let i = 0; i < nL; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const nrm = computeNormals(pos, idx);
    return { pos, nrm, idx, uv };
  }

  // blade for a feather atlas cell (sculpted birds): a rectangle along +X (width along Z, up +Y) that the atlas alpha
  // cuts to the feather's outline; the vane arches a little across (shaft on top), the blade bends down by curl
  // (round 12: arc, in radians, bends the blade's middle line in its own plane through that angle, toward local +z, or
  // -z when negative: a rooster's long arching sickle feathers; only the rooster's blades have one)
  function featherBladeCut(len, wid, curl, camber, arc) {
    const nL = arc ? 12 : len > 0.09 ? 6 : 3, cb = camber == null ? 0.06 : camber, pos = [], uv = [], idx = [];
    for (let i = 0; i <= nL; i++) {
      const t = i / nL, droop = curl * t * t * len;
      if (arc) {
        const r = len / arc, th = arc * t, cx = r * Math.sin(th), cz = r * (1 - Math.cos(th)), nx = -Math.sin(th), nz = Math.cos(th);
        for (let j = 0; j <= 2; j++) { const s = j - 1; pos.push(cx + nx * s * wid * 0.5, -droop - Math.abs(s) * wid * cb, cz + nz * s * wid * 0.5); uv.push(j / 2, t); }
      } else for (let j = 0; j <= 2; j++) { const s = j - 1; pos.push(t * len, -droop - Math.abs(s) * wid * cb, s * wid * 0.5); uv.push(j / 2, t); }
    }
    for (let i = 0; i < nL; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    return { pos, nrm: computeNormals(pos, idx), idx, uv };
  }
  // feather material from a model's atlas (alpha tested, so the shadows get the outlines too); hidden until the
  // maps are decoded, so the bare rectangles never show
  function featherModelMaterial(M, fs, baby) {
    // (round 17: fs.metal, the robot eagle's metal feather plates; 0 for every other bird)
    const mm = M.maps, m = new THREE.MeshStandardMaterial({ roughness: fs.rough || 0.8, metalness: fs.metal || 0, side: THREE.DoubleSide, alphaTest: 0.5 });
    m.visible = false;
    // round 13 (winged lion): fs.under (an sRGB color and an amount) makes the undersides of the blades (their front
    // faces: featherBladeCut's triangles face down) paler, toward that color, keeping the light and dark of the atlas
    // (the bars): a spread wing seen from below. No other species gives one, so their feather materials are as before.
    if (fs.under && !baby) { const u = linColor(fs.under[0]); m.userData.aa = { aaUnder: { value: new THREE.Vector4(u.r, u.g, u.b, fs.under[1]) } }; m.onBeforeCompile = featherUnderCompile; }
    const apply = () => { m.map = (baby ? mm.tex.babyFeather : mm.tex.feather) || null; m.normalMap = baby ? null : mm.tex.featherNormal || null; m.visible = !!m.map; m.needsUpdate = true; };
    if (mm.ready === mm.need) apply(); else mm.waiters.push(apply);
    return m;
  }
  // round 13 (winged lion, fs.under): the undersides of the feather blades paler, by their brightness in the atlas
  function featherUnderCompile(sh) {
    Object.assign(sh.uniforms, this.userData.aa);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 aaUnder;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  if (gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, aaUnder.rgb * clamp(0.45 + 4.0 * dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), 0.0, 1.4), aaUnder.a);`);
    liftPatch(sh);   // (round 16)
  }

  // ---------- module temps ----------
  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
  const _q4 = new THREE.Quaternion(), _q5 = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);

  // root-space position of a bone pivot and root-space orientation, walking up the hierarchy (no matrix updates needed)
  function rootPos(bone, root, out) {
    out.set(0, 0, 0);
    let o = bone;
    while (o && o !== root) { out.applyQuaternion(o.quaternion).add(o.position); o = o.parent; }
    return out;
  }
  function rootQuat(bone, root, out) {
    out.identity();
    let o = bone;
    while (o && o !== root) { out.premultiply(o.quaternion); o = o.parent; }
    return out;
  }
  // two-bone IK: returns middle joint position
  function ik2(P0, T, L1, L2, pole, out) {
    _v5.subVectors(T, P0);
    let d = _v5.length();
    if (d < 1e-6) { _v5.set(0, -1, 0); d = 1e-6; }
    _v5.divideScalar(d);
    d = clamp(d, Math.abs(L1 - L2) + 1e-4, L1 + L2 - 1e-4);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    _v6.copy(pole).addScaledVector(_v5, -pole.dot(_v5));
    if (_v6.lengthSq() < 1e-8) _v6.set(0, 0, 1);
    _v6.normalize();
    return out.copy(P0).addScaledVector(_v5, a).addScaledVector(_v6, h);
  }
  // point bone (whose rest direction is restDir in its own frame) from a to b; parentQ = root-space orientation of parent; writes root-space orientation of bone into outQ
  function aimBone(bone, parentQ, a, b, restDir, outQ) {
    _v4.subVectors(b, a);
    if (_v4.lengthSq() < 1e-12) { outQ.copy(parentQ).multiply(bone.quaternion); return outQ; }
    _v4.normalize();
    _q5.copy(parentQ).invert();
    _v4.applyQuaternion(_q5);
    bone.quaternion.setFromUnitVectors(restDir, _v4);
    return outQ.multiplyQuaternions(parentQ, bone.quaternion);
  }
  // set a bone's local quaternion so that its root-space orientation is rotation about X by ang
  function orientX(bone, parentQ, ang) {
    _q4.setFromAxisAngle(AX, ang);
    _q5.copy(parentQ).invert();
    bone.quaternion.multiplyQuaternions(_q5, _q4);
  }
  // rotate a vector about X axis by angle (in place)
  function rotX(v, a) { const c = Math.cos(a), s = Math.sin(a), y = v.y, z = v.z; v.y = y * c - z * s; v.z = y * s + z * c; return v; }

  // planar FK (about X axes) for solving head-reach poses at build time
  function chainReach(pivots, point, angles) {
    let y = point[1], z = point[2];
    for (let k = pivots.length - 1; k >= 0; k--) {
      const py = pivots[k][1], pz = pivots[k][2], a = angles[k], c = Math.cos(a), s = Math.sin(a);
      const dy = y - py, dz = z - pz;
      y = py + dy * c - dz * s; z = pz + dy * s + dz * c;
    }
    return [y, z];
  }
  // eat pose from target segment elevations (deg, + up): interpolates each neck segment from its rest elevation toward
  // the target until the mouth reaches targetY. pre = [hipPivot, bodyPitch, drop]. Returns local X rotations per neck bone.
  function solveElev(pivots, point, target, targetY, pre) {
    const n = pivots.length, pts = pivots.concat([point]);
    const L = [], e0 = [];
    for (let i = 0; i < n; i++) { const dy = pts[i + 1][1] - pts[i][1], dz = pts[i + 1][2] - pts[i][2]; L.push(Math.hypot(dy, dz)); e0.push(Math.atan2(dy, dz)); }
    // pre: [hipPivot, hipPitch, drop, chestPivot?, chestPitch?] applied to the neck base (rotations about X, root space)
    let p = 0, by = pivots[0][1], bz = pivots[0][2];
    const rot = (piv, a) => { const dy = by - piv[1], dz = bz - piv[2], c = Math.cos(a), s = Math.sin(a); by = piv[1] + dy * c - dz * s; bz = piv[2] + dy * s + dz * c; };
    if (pre) {
      if (pre[3] && pre[4]) rot(pre[3], pre[4]);
      rot(pre[0], pre[1]);
      by -= pre[2];
      p = pre[1] + (pre[4] || 0);
    }
    const elev = (a, i) => lerp(e0[i] - p, target[i] * DEG, a);
    const mouthY = (a) => { let y = by; for (let i = 0; i < n; i++) y += L[i] * Math.sin(elev(a, i)); return y; };
    let a = 1;
    if (mouthY(1.25) <= targetY) {
      let lo = 0, hi = 1.25;
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (mouthY(m) > targetY) lo = m; else hi = m; }
      a = (lo + hi) / 2;
    }
    const out = []; let prev = 0;
    for (let i = 0; i < n; i++) { const c = e0[i] - p - elev(a, i); out.push(c - prev); prev = c; }
    return out;
  }
  // find scale a so that angles = a * dist bring point down to height targetY (first crossing).
  // pre = [pivot, angle, drop] applied as a fixed parent rotation (body crouch) before the neck chain.
  function solveDown(pivots, point, dist, targetY, maxA, pre) {
    const f = (a) => {
      const ang = dist.map((d) => d * a);
      if (pre) { const r = chainReach([pre[0]].concat(pivots), point, [pre[1]].concat(ang)); return r[0] - pre[2]; }
      return chainReach(pivots, point, ang)[0];
    };
    const top = maxA || 2.4;
    let prev = 0;
    for (let a = 0.02; a <= top; a += 0.02) {
      if (f(a) <= targetY) { let lo = prev, hi = a; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (f(m) > targetY) lo = m; else hi = m; } return (lo + hi) / 2; }
      prev = a;
    }
    // unreachable: pick the angle with the lowest mouth
    let best = 0, by = 1e9;
    for (let a = 0; a <= top; a += 0.02) { const yy = f(a); if (yy < by) { by = yy; best = a; } }
    return best;
  }

  // ---------- per-species specs ----------
  // Each spec: bones [name, parent, x, y, z, mirror?] in rest root space (pivot positions);
  // fur: lofts sharing one painted atlas; accent: vertex colored small parts; eyes; mouth; anim.
  const SPEC = {};
  const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  // generic fur finish: grain streaks, fine noise, roughness
  function furFinish(P, C, amt, around, along) {
    const g = grain(P, around || 90, along || 30);
    const fine = noise(P.x * 420, P.y * 420, P.z * 420);
    cmul(C, 1 - amt + amt * 2 * g + 0.06 * (fine - 0.5));
    C.ro = 0.84 + 0.12 * fine;
    return g;
  }

  // ===== FOX =====
  SPEC.fox = () => {
    const xL = 0.046, xF = 0.047;
    const K = {
      top: hex(0xA94A18), side: hex(0xCF6726), low: hex(0xDE8A45), belly: hex(0xEDE4D6), white: hex(0xF3EEE6),
      black: hex(0x241A15), dark: hex(0x4A2A1A), ear: hex(0x1E1714), earIn: hex(0xE9DCC8), tailDark: hex(0x6A3519),
    };
    return {
      size: { length: 1.0, height: 0.47, radius: 0.22, eyeHeight: 0.42 },
      tex: [256, 256], rough: 0.88,
      detail: { kind: 'fur', tile: 0.032, amt: 0.2, bump: 0.35, sheen: 0.32 },
      shell: { parts: ['body', 'head', 'tail'], d1: ['tail'], n1: 2, len: 0.016, n: 4 },
      bones: [
        ['hips', null, 0, 0.31, -0.14],
        ['chest', 'hips', 0, 0.31, 0.1],
        ['neck', 'chest', 0, 0.335, 0.175],
        ['neck2', 'neck', 0, 0.365, 0.225],
        ['head', 'neck2', 0, 0.398, 0.272],
        ['tail1', 'hips', 0, 0.305, -0.235],
        ['tail2', 'tail1', 0, 0.262, -0.33],
        ['tail3', 'tail2', 0, 0.205, -0.44],
        ['thighL', 'hips', xL, 0.285, -0.15, 1],
        ['shinL', 'thighL', xL, 0.19, -0.1, 1],
        ['hmetaL', 'shinL', xL, 0.098, -0.188, 1],
        ['hpawL', 'hmetaL', xL, 0.022, -0.162, 1],
        ['armL', 'chest', xF, 0.27, 0.118, 1],
        ['foreL', 'armL', xF, 0.178, 0.088, 1],
        ['fmetaL', 'foreL', xF, 0.058, 0.108, 1],
        ['fpawL', 'fmetaL', xF, 0.022, 0.118, 1],
        ['earL', 'head', 0.028, 0.432, 0.282, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.05, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.312, -0.245, 0.036, 0.03, 0.034],
          [0, 0.315, -0.205, 0.058, 0.05, 0.062],
          [0, 0.317, -0.135, 0.066, 0.054, 0.075],
          [0, 0.312, -0.045, 0.06, 0.054, 0.068],
          [0, 0.312, 0.045, 0.066, 0.058, 0.092],
          [0, 0.313, 0.115, 0.066, 0.06, 0.105],
          [0, 0.33, 0.172, 0.058, 0.053, 0.082],
          [0, 0.364, 0.222, 0.046, 0.045, 0.052],
          [0, 0.398, 0.268, 0.037, 0.037, 0.04],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.7, keys: [
          [0, 0.405, 0.242, 0.038, 0.034, 0.034],
          [0, 0.41, 0.27, 0.055, 0.047, 0.045],
          [0, 0.407, 0.303, 0.05, 0.04, 0.039],
          [0, 0.397, 0.335, 0.031, 0.029, 0.028],
          [0, 0.391, 0.365, 0.019, 0.019, 0.019],
          [0, 0.387, 0.39, 0.011, 0.012, 0.011],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3'], blend: 0.05, segs: 12, cap1: 3, capLen1: 1.1, fuzz: 0.12, keys: [
          [0, 0.31, -0.2, 0.02, 0.02, 0.02],
          [0, 0.306, -0.245, 0.026, 0.026, 0.026],
          [0, 0.272, -0.315, 0.043, 0.045, 0.043],
          [0, 0.222, -0.405, 0.055, 0.056, 0.052],
          [0, 0.19, -0.5, 0.054, 0.055, 0.05],
          [0, 0.178, -0.585, 0.04, 0.042, 0.038],
          [0, 0.18, -0.63, 0.02, 0.022, 0.02],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [xL - 0.004, 0.335, -0.15, 0.03, 0.05, 0.05],
          [xL, 0.285, -0.148, 0.036, 0.058, 0.052],
          [xL, 0.235, -0.125, 0.03, 0.045, 0.04],
          [xL, 0.19, -0.105, 0.021, 0.024, 0.03],
          [xL, 0.145, -0.145, 0.016, 0.015, 0.022],
          [xL, 0.1, -0.186, 0.012, 0.012, 0.016],
          [xL, 0.055, -0.175, 0.01, 0.01, 0.01],
          [xL, 0.024, -0.162, 0.014, 0.016, 0.014],
          [xL, 0.014, -0.133, 0.013, 0.01, 0.009],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [xF - 0.006, 0.31, 0.125, 0.028, 0.04, 0.035],
          [xF, 0.27, 0.12, 0.03, 0.04, 0.038],
          [xF, 0.22, 0.103, 0.024, 0.026, 0.03],
          [xF, 0.178, 0.09, 0.019, 0.017, 0.022],
          [xF, 0.12, 0.1, 0.015, 0.014, 0.015],
          [xF, 0.06, 0.108, 0.012, 0.011, 0.011],
          [xF, 0.025, 0.116, 0.014, 0.015, 0.013],
          [xF, 0.014, 0.145, 0.013, 0.01, 0.009],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.026, 0.425, 0.287, 0.021, 0.007, 0.005],
          [0.031, 0.45, 0.283, 0.019, 0.006, 0.004],
          [0.037, 0.475, 0.277, 0.011, 0.004, 0.003],
          [0.04, 0.492, 0.273, 0.001, 0.001, 0.001],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.39, 0.394], r: 0.0095, s: [1.1, 0.8, 0.9], col: 0x161210 },
      ],
      accentRough: 0.35,
      eyes: [{ bone: 'head', p: [0.032, 0.419, 0.324], r: 0.0084, dir: [0.55, 0.12, 0.83], iris: 0xC8892A, pupil: 'v', irisR: 0.75 }],
      mouth: [0, 0.378, 0.385],
      paint(P, C) {
        switch (P.part) {
          case 'body': {
            cset(C, K.side);
            cmix(C, K.top, sstep(0.3, 0.95, P.ny));
            cmix(C, K.low, sstep(-0.1, -0.5, P.ny));
            cmix(C, K.belly, sstep(-0.55, -0.85, P.ny) * 0.9);
            // white bib: throat and chest front
            const bib = sstep(0.06, 0.16, P.z) * sstep(0.1, -0.35, P.ny - P.nz * 0.6) * sstep(0.42, 0.3, P.y + P.ny * 0.03);
            cmix(C, K.white, bib);
            break;
          }
          case 'head': {
            cset(C, K.side);
            cmix(C, K.top, sstep(0.2, 0.9, P.ny) * 0.6);
            const cheek = sstep(0.1, -0.15, P.ny + (P.z - 0.31) * 1.6) * sstep(0.24, 0.27, P.z);
            cmix(C, K.white, cheek);
            cmix(C, K.dark, sstep(0.355, 0.39, P.z) * sstep(-0.2, 0.4, P.ny) * 0.75);
            break;
          }
          case 'tail': {
            cset(C, K.side);
            cmix(C, K.top, sstep(0.0, 0.9, P.ny) * 0.5);
            cmix(C, K.tailDark, sstep(0.45, 0.8, grain(P, 60, 20)) * 0.6);
            cmix(C, K.white, sstep(P.len - 0.085, P.len - 0.055, P.arc));
            break;
          }
          case 'hleg': {
            cset(C, K.side);
            cmix(C, K.belly, sstep(0.0, -0.7, P.nx) * sstep(0.26, 0.2, P.y) * 0.6);
            cmix(C, K.black, sstep(0.17, 0.11, P.y) + sstep(0.4, 0.9, P.nz) * sstep(0.22, 0.16, P.y));
            break;
          }
          case 'fleg': {
            cset(C, K.side);
            cmix(C, K.white, sstep(0.0, -0.5, P.nz) * sstep(0.22, 0.28, P.y) * 0.5);
            cmix(C, K.black, sstep(0.21, 0.15, P.y) + sstep(0.35, 0.9, P.nz) * sstep(0.29, 0.22, P.y));
            break;
          }
          case 'ear': {
            cset(C, K.ear);
            cmix(C, K.earIn, sstep(0.0, 0.5, P.nz) * sstep(0.04, 0.015, P.arc) * 0.9);
            cmix(C, K.side, sstep(0.014, 0.0, P.arc) * 0.7 * sstep(-0.2, 0.3, -P.nz));
            break;
          }
        }
        furFinish(P, C, 0.16);
        // fur length for the shells: long brush, medium coat, short face and legs
        C.fl = P.part === 'tail' ? 1 : P.part === 'body' ? 0.6 : P.part === 'head' ? 0.35 : 0.2;
      },
      anim: {
        type: 'legged', walk: 1.1, trot: 2.3, run: 4.2, stride: 0.56, strideMax: 2.0,
        duty: [0.64, 0.46, 0.36], lift: [0.05, 0.05], flexF: 1.5, flexH: 0.9,
        bob: [0.006, 0.014, 0.025], pitchRun: 0.12, flexRun: 0.12, roll: 0.04,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], eatPitch: 0.3, eatDrop: 0.04, eatElev: [-62, -82, -100], eatSplay: [0.12, 0.15], chestEat: 0.1,
        tail: ['tail1', 'tail2', 'tail3'], tailRun: [0.2, 0.05, -0.05], tailIdle: [-0.15, -0.05, 0.05], tailSway: 0.12,
        ears: ['earL', 'earR'], floatDepth: 0.3, swimHead: -0.35,
        sleep: { style: 'curl', neck: [2.3, 0.45], tail: [2.2, 0.12], front: [0.2, 0.3, 0.6] }, wag: 0.5,
      },
      baby: { head: 1.45, muzzle: 0.62, eye: 1.12, ear: 1.0, leg: [0.72, 1.2], tail: 0.55 },
      // fox kits: fluffy dark gray-brown, only a little red, pale muzzle and tail tip
      babyPaint(P, C) {
        const kit = hex(0x5C4A40), kitHi = hex(0x7A5E4C);
        const keep = (P.part === 'body' ? sstep(0.06, 0.16, P.z) * sstep(0.1, -0.35, P.ny - P.nz * 0.6) : 0) + (P.part === 'tail' ? sstep(P.len - 0.085, P.len - 0.055, P.arc) : 0) + (P.part === 'head' ? sstep(0.1, -0.15, P.ny + (P.z - 0.31) * 1.6) * sstep(0.24, 0.27, P.z) : 0);
        const g = grain(P, 120, 40);
        cmix(C, mixc(kit, kitHi, g), 0.78 * (1 - Math.min(1, keep)) * (P.part === 'ear' ? 0.5 : 1));
      },
    };
  };

  // ===== DEER (white-tailed buck) =====
  SPEC.deer = () => {
    const xF = 0.1, xH = 0.096;
    const K = {
      top: hex(0x5E4430), side: hex(0x86623F), low: hex(0x9C7A58), white: hex(0xF0ECE4), cream: hex(0xD9C8AE),
      dark: hex(0x221A15), legs: hex(0x8A6646), legsDk: hex(0x5E4632), hoof: hex(0x26211D), ear: hex(0x7E5E42), earIn: hex(0xD7CCBD), face: hex(0x6A4C34),
    };
    const antler = (x, y, z) => mixc(hex(0x8C7A60), hex(0xE8DFCC), sstep(1.5, 1.72, y));
    const tubes = [
      [[[0.035, 1.43, 0.61], [0.085, 1.49, 0.585], [0.15, 1.535, 0.59], [0.195, 1.575, 0.645], [0.195, 1.6, 0.73], [0.15, 1.625, 0.8], [0.09, 1.64, 0.835]], [0.017, 0.016, 0.014, 0.013, 0.011, 0.008, 0.005]],
      [[[0.09, 1.495, 0.585], [0.088, 1.56, 0.6], [0.08, 1.61, 0.62]], [0.009, 0.007, 0.004]],
      [[[0.16, 1.54, 0.595], [0.165, 1.63, 0.6], [0.158, 1.71, 0.6]], [0.01, 0.0075, 0.004]],
      [[[0.198, 1.585, 0.675], [0.2, 1.66, 0.685], [0.192, 1.73, 0.69]], [0.0095, 0.007, 0.004]],
      [[[0.175, 1.613, 0.77], [0.172, 1.67, 0.778], [0.162, 1.71, 0.785]], [0.008, 0.006, 0.0035]],
    ];
    return {
      size: { length: 1.8, height: 1.75, radius: 0.36, eyeHeight: 1.45 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'fur', tile: 0.04, amt: 0.12, bump: 0.2, sheen: 0.22 },
      bones: [
        ['hips', null, 0, 0.94, -0.42],
        ['chest', 'hips', 0, 0.95, 0.3],
        ['neck', 'chest', 0, 1.02, 0.44],
        ['neck2', 'neck', 0, 1.18, 0.54],
        ['head', 'neck2', 0, 1.35, 0.61],
        ['tail1', 'hips', 0, 0.96, -0.64],
        ['tail2', 'tail1', 0, 0.9, -0.7],
        ['thighL', 'hips', xH, 0.93, -0.42, 1],
        ['shinL', 'thighL', xH, 0.64, -0.31, 1],
        ['hmetaL', 'shinL', xH, 0.45, -0.5, 1],
        ['hpawL', 'hmetaL', xH, 0.1, -0.47, 1],
        ['armL', 'chest', xF, 0.88, 0.33, 1],
        ['foreL', 'armL', xF, 0.61, 0.27, 1],
        ['fmetaL', 'foreL', xF, 0.36, 0.31, 1],
        ['fpawL', 'fmetaL', xF, 0.1, 0.31, 1],
        ['earL', 'head', 0.045, 1.44, 0.6, 1],
        ['antler', 'head', 0, 1.45, 0.61],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.08, segs: 14, cap0: 3, capLen0: 0.7, keys: [
          [0, 0.96, -0.68, 0.06, 0.05, 0.07],
          [0, 0.97, -0.62, 0.13, 0.1, 0.17],
          [0, 0.96, -0.48, 0.16, 0.12, 0.25],
          [0, 0.93, -0.25, 0.165, 0.12, 0.27],
          [0, 0.93, 0.0, 0.17, 0.125, 0.29],
          [0, 0.95, 0.22, 0.155, 0.135, 0.31],
          [0, 0.995, 0.38, 0.125, 0.12, 0.27],
          [0, 1.08, 0.47, 0.1, 0.12, 0.17],
          [0, 1.2, 0.535, 0.08, 0.09, 0.11],
          [0, 1.31, 0.58, 0.064, 0.066, 0.076],
          [0, 1.37, 0.6, 0.05, 0.05, 0.05],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.6, keys: [
          [0, 1.39, 0.56, 0.04, 0.04, 0.04],
          [0, 1.4, 0.61, 0.06, 0.058, 0.062],
          [0, 1.385, 0.68, 0.058, 0.052, 0.058],
          [0, 1.35, 0.76, 0.044, 0.043, 0.048],
          [0, 1.31, 0.84, 0.034, 0.033, 0.039],
          [0, 1.28, 0.9, 0.028, 0.027, 0.032],
          [0, 1.27, 0.93, 0.021, 0.02, 0.023],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [0, 0.96, -0.6, 0.03, 0.03, 0.03],
          [0, 0.96, -0.645, 0.045, 0.022, 0.026],
          [0, 0.91, -0.7, 0.05, 0.018, 0.026],
          [0, 0.85, -0.73, 0.038, 0.016, 0.022],
          [0, 0.81, -0.74, 0.012, 0.01, 0.01],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.04, segs: 10, cap1: 2, keys: [
          [0.065, 1.0, -0.44, 0.085, 0.14, 0.14],
          [0.088, 0.83, -0.4, 0.08, 0.13, 0.13],
          [0.094, 0.68, -0.34, 0.052, 0.072, 0.068],
          [0.095, 0.57, -0.4, 0.034, 0.042, 0.05],
          [xH, 0.46, -0.49, 0.022, 0.026, 0.036],
          [xH, 0.3, -0.48, 0.016, 0.018, 0.017],
          [xH, 0.14, -0.472, 0.016, 0.018, 0.02],
          [xH, 0.07, -0.455, 0.0145, 0.016, 0.015],
          [xH, 0.025, -0.432, 0.018, 0.026, 0.017],
          [xH, 0.008, -0.418, 0.016, 0.024, 0.013],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.04, segs: 10, cap1: 2, keys: [
          [0.08, 0.92, 0.33, 0.065, 0.1, 0.1],
          [0.098, 0.77, 0.3, 0.058, 0.08, 0.075],
          [xF, 0.62, 0.27, 0.042, 0.05, 0.046],
          [xF, 0.49, 0.29, 0.028, 0.032, 0.028],
          [xF, 0.36, 0.31, 0.021, 0.024, 0.023],
          [xF, 0.23, 0.31, 0.016, 0.017, 0.017],
          [xF, 0.11, 0.31, 0.016, 0.018, 0.02],
          [xF, 0.06, 0.322, 0.015, 0.016, 0.016],
          [xF, 0.022, 0.342, 0.019, 0.026, 0.018],
          [xF, 0.008, 0.356, 0.017, 0.022, 0.014],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.045, 1.43, 0.605, 0.02, 0.013, 0.009],
          [0.085, 1.485, 0.59, 0.045, 0.013, 0.007],
          [0.135, 1.53, 0.575, 0.05, 0.011, 0.006],
          [0.18, 1.555, 0.565, 0.034, 0.009, 0.005],
          [0.21, 1.567, 0.56, 0.003, 0.002, 0.002],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 1.275, 0.93], r: 0.024, s: [1.05, 0.8, 0.75], col: 0x17120F },
        ...tubes.map((tb) => ({ kind: 'tube', bone: 'antler', pts: tb[0], radii: tb[1], segs: 6, mirror: true, colFn: antler })),
        { kind: 'sphere', bone: 'antler', c: [0.04, 1.435, 0.61], r: 0.02, mirror: true, colFn: antler },
      ],
      accentRough: 0.55,
      eyes: [{ bone: 'head', p: [0.05, 1.405, 0.68], r: 0.0155, dir: [0.85, 0.15, 0.4], iris: 0x24160C, irisR: 0.95, pupil: 'h', pupilR: 0.4, lidCol: 0x2E2018 }],
      mouth: [0, 1.255, 0.91],
      paint(P, C) {
        switch (P.part) {
          case 'body': {
            cset(C, K.side);
            cmix(C, K.top, sstep(0.35, 0.95, P.ny));
            cmix(C, K.low, sstep(-0.2, -0.55, P.ny));
            cmix(C, K.white, sstep(-0.6, -0.85, P.ny) * sstep(0.45, 0.3, P.z));
            // white throat patch
            cmix(C, K.white, sstep(0.3, 0.7, P.nz) * sstep(1.15, 1.22, P.y) * sstep(1.33, 1.28, P.y));
            cmix(C, K.cream, sstep(-0.3, -0.7, P.ny) * sstep(0.3, 0.42, P.z) * 0.6);
            break;
          }
          case 'head': {
            cset(C, K.side);
            cmix(C, K.face, sstep(0.3, 0.9, P.ny) * sstep(0.62, 0.82, P.z));
            // white eye ring
            const ex = Math.abs(P.x) - 0.05, ey = P.y - 1.405, ez = P.z - 0.68;
            const ed = Math.sqrt(ex * ex * 4 + ey * ey + ez * ez);
            cmix(C, K.white, sstep(0.03, 0.022, ed) * 0.85);
            // muzzle band, chin, dark nose surround
            cmix(C, K.white, sstep(0.82, 0.85, P.z) * sstep(0.9, 0.87, P.z) * sstep(-0.2, 0.2, P.ny) * 0.9);
            cmix(C, K.white, sstep(-0.3, -0.7, P.ny) * sstep(0.74, 0.8, P.z));
            cmix(C, K.dark, sstep(0.89, 0.915, P.z));
            cmix(C, K.cream, sstep(-0.4, -0.8, P.ny) * 0.5);
            break;
          }
          case 'tail': {
            cset(C, K.side);
            cmix(C, K.top, sstep(0.2, 0.9, -P.nz + P.ny) * 0.5);
            cmix(C, K.white, sstep(0.0, 0.5, P.nz - P.ny * 0.5) + sstep(0.006, 0.0, Math.abs(P.arc - P.len) - 0.03));
            break;
          }
          case 'hleg': case 'fleg': {
            // brown outside, white inside the upper legs, darker down the front of the cannons, black hooves
            cset(C, K.legs);
            cmix(C, K.side, sstep(0.55, 0.75, P.y));
            cmix(C, K.white, sstep(0.1, -0.6, P.nx) * sstep(0.4, 0.55, P.y) * 0.85);
            cmix(C, K.cream, sstep(0.1, -0.6, P.nx) * sstep(0.55, 0.35, P.y) * 0.55);
            if (P.part === 'hleg') cmix(C, K.white, sstep(0.0, -0.8, P.nx) * sstep(0.5, 0.75, P.y) * sstep(1.0, 0.85, P.y));
            cmix(C, K.legsDk, sstep(0.3, 0.9, P.nz) * sstep(0.45, 0.32, P.y) * 0.6);
            if (P.part === 'hleg') cmix(C, K.top, sstep(0.4, 0.8, P.nx) * sstep(0.025, 0.0, Math.abs(P.y - 0.3)) * 0.7);
            cmix(C, K.white, sstep(0.13, 0.1, P.y) * sstep(0.05, 0.075, P.y) * 0.45);
            cmix(C, K.hoof, sstep(0.048, 0.038, P.y));
            if (P.y < 0.045) { C.ro = 0.4; C.fl = 0; }
            break;
          }
          case 'ear': {
            cset(C, K.ear);
            cmix(C, K.earIn, sstep(0.0, 0.5, P.nz) * 0.85);
            cmix(C, K.dark, sstep(0.135, 0.15, P.arc) * 0.7);
            break;
          }
        }
        const ro = C.ro;
        furFinish(P, C, 0.12, 70, 20);
        if (P.y < 0.045 && (P.part === 'hleg' || P.part === 'fleg')) C.ro = ro;
      },
      anim: {
        type: 'legged', walk: 1.7, trot: 3.4, run: 6.5, stride: 1.35, strideMax: 2.6,
        duty: [0.66, 0.46, 0.34], lift: [0.12, 0.1], flexF: 1.7, flexH: 1.0,
        gaits: { g: [0.42, 0.5, 0.0, 0.06] },
        bob: [0.012, 0.025, 0.06], pitchRun: 0.14, flexRun: 0.1, roll: 0.025,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.5, 0.35, 0.15], nod: 0.05, runNeck: 0.35, trotNeck: 0.05,
        eatPitch: 0.2, eatDrop: 0.06, eatElev: [-70, -85, -100], eatSplay: [0.2, 0.12], chestEat: 0.08,
        tail: ['tail1', 'tail2'], tailRun: [1.7, 0.4], tailIdle: [0, 0], tailSway: 0.08, tailFlick: 0.4,
        ears: ['earL', 'earR'], floatDepth: 1.02, swimHead: -0.55,
        sleep: { style: 'fold', neck: [1.6, 0.25], tail: [0, -0.2] }, wag: 0.5, tailHappy: 0.8,
      },
      baby: { head: 1.4, muzzle: 0.7, eye: 1.12, ear: 0.9, neck: [0.75, 1.12], leg: [0.95, 1.08], tail: 0.6 },
      // fawn: warmer red-brown with rows of white spots along the back and flanks
      babyPaint(P, C) {
        if (P.part === 'body') {
          const side = sstep(-0.35, 0.0, P.ny) * sstep(0.95, 0.6, P.ny) * sstep(-0.66, -0.55, P.z) * sstep(0.4, 0.3, P.z);
          const sp = sstep(0.24, 0.16, cells(P.x * 26, P.y * 18, P.z * 18));
          cmix(C, hex(0xA4693E), side * 0.45);
          cmix(C, hex(0xF2ECE2), side * sp * 0.9);
        }
      },
    };
  };

  // ===== MOOSE (bull) =====
  SPEC.moose = () => {
    const xF = 0.17, xH = 0.165;
    const K = {
      top: hex(0x2B1F17), side: hex(0x3A2A1F), low: hex(0x463427), legs: hex(0x7E7062), legsDark: hex(0x4E4237),
      muzzle: hex(0x4C3A2E), nose: hex(0x2A211B), hoof: hex(0x1F1B18), ear: hex(0x4A3A2E), earIn: hex(0x7A6858), bell: hex(0x2A1F18),
    };
    // palmate antler plate: a cupped, tined plate rising outward from the burr (left side; mirrored)
    function palm() {
      const N = 60, outline = [];
      for (let k = 0; k < N; k++) {
        const a = -PI + (k / N) * TAU;
        // ellipse longer along the outward axis (u); v runs front (+) to back (-)
        let r = 1 / Math.sqrt(Math.pow(Math.cos(a) / 0.33, 2) + Math.pow(Math.sin(a) / 0.21, 2));
        // tines on the outer rim only, plus a brow palm toward the front
        const outer = sstep(1.9, 1.1, Math.abs(a)) + 0.7 * sstep(1.2, 1.7, a) * sstep(2.7, 2.1, a);
        const tn = fract((a + PI) / TAU * 17 + 0.5), spike = Math.pow(1 - Math.abs(2 * tn - 1), 2);
        r *= 1 + Math.min(1, outer) * (0.3 * spike - 0.04);
        // narrow beam toward the skull
        r *= 1 - 0.55 * sstep(2.3, 3.14, Math.abs(a));
        outline.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      const C = new THREE.Vector3(0.44, 2.03, 0.93), U = new THREE.Vector3(0.94, 0.3, -0.12).normalize();
      const Nn = new THREE.Vector3(-0.3, 0.75, 0.6).normalize();
      Nn.addScaledVector(U, -Nn.dot(U)).normalize();
      const Vd = new THREE.Vector3().crossVectors(Nn, U).normalize();
      return platePart(outline, [-0.05, 0], 4, 0.05, (u, v, w, o) => {
        const cup = 0.5 * (u + 0.33) * (u + 0.33) * 0.35 + 0.9 * v * v;
        o.copy(C).addScaledVector(U, u).addScaledVector(Vd, v).addScaledVector(Nn, w + cup);
      });
    }
    const aCol = (x, y) => mixc(hex(0x5E4D3B), hex(0xA89272), sstep(0.15, 0.75, Math.abs(x)) * 0.8 + 0.2 * sstep(2.1, 2.3, y));
    return {
      size: { length: 2.8, height: 2.45, radius: 0.55, eyeHeight: 1.85 },
      tex: [256, 256], rough: 0.9,
      detail: { kind: 'fur', tile: 0.06, amt: 0.16, bump: 0.25, sheen: 0.22 },
      bones: [
        ['hips', null, 0, 1.45, -0.6],
        ['chest', 'hips', 0, 1.5, 0.45],
        ['neck', 'chest', 0, 1.6, 0.76],
        ['neck2', 'neck', 0, 1.69, 0.91],
        ['head', 'neck2', 0, 1.78, 1.02],
        ['tail1', 'hips', 0, 1.63, -1.02],
        ['thighL', 'hips', xH, 1.45, -0.62, 1],
        ['shinL', 'thighL', xH, 1.0, -0.47, 1],
        ['hmetaL', 'shinL', xH, 0.68, -0.76, 1],
        ['hpawL', 'hmetaL', xH, 0.15, -0.72, 1],
        ['armL', 'chest', xF, 1.42, 0.52, 1],
        ['foreL', 'armL', xF, 1.02, 0.42, 1],
        ['fmetaL', 'foreL', xF, 0.58, 0.49, 1],
        ['fpawL', 'fmetaL', xF, 0.15, 0.49, 1],
        ['earL', 'head', 0.09, 1.9, 0.98, 1],
        ['antler', 'head', 0, 1.9, 0.99],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.12, fuzz: 0.06, fuzzFreq: 5, segs: 14, cap0: 3, capLen0: 0.6, keys: [
          [0, 1.58, -1.1, 0.07, 0.06, 0.08],
          [0, 1.585, -1.03, 0.17, 0.13, 0.21],
          [0, 1.565, -0.86, 0.25, 0.175, 0.3],
          [0, 1.52, -0.45, 0.29, 0.21, 0.36],
          [0, 1.51, -0.1, 0.3, 0.25, 0.39],
          [0, 1.54, 0.22, 0.3, 0.36, 0.41],
          [0, 1.57, 0.47, 0.27, 0.44, 0.42],
          [0, 1.6, 0.68, 0.21, 0.36, 0.34],
          [0, 1.65, 0.84, 0.16, 0.22, 0.25],
          [0, 1.71, 0.95, 0.125, 0.14, 0.17],
          [0, 1.78, 1.01, 0.1, 0.1, 0.12],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 3, capLen1: 0.5, keys: [
          [0, 1.85, 0.95, 0.08, 0.08, 0.08],
          [0, 1.85, 1.03, 0.11, 0.095, 0.12],
          [0, 1.8, 1.15, 0.098, 0.085, 0.12],
          [0, 1.72, 1.29, 0.084, 0.075, 0.11],
          [0, 1.64, 1.42, 0.085, 0.08, 0.115],
          [0, 1.585, 1.53, 0.097, 0.088, 0.125],
          [0, 1.55, 1.61, 0.085, 0.078, 0.105],
          [0, 1.53, 1.65, 0.055, 0.05, 0.06],
        ] },
        { name: 'bell', bones: ['neck2'], segs: 8, cap1: 2, fuzz: 0.3, keys: [
          [0, 1.66, 1.06, 0.045, 0.07, 0.07],
          [0, 1.55, 1.05, 0.032, 0.055, 0.05],
          [0, 1.43, 1.03, 0.022, 0.04, 0.035],
          [0, 1.36, 1.02, 0.012, 0.022, 0.018],
        ] },
        { name: 'tail', bones: ['tail1'], segs: 8, cap1: 2, keys: [
          [0, 1.62, -1.0, 0.04, 0.03, 0.03],
          [0, 1.58, -1.08, 0.04, 0.025, 0.03],
          [0, 1.52, -1.11, 0.02, 0.015, 0.02],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.06, segs: 10, cap1: 2, keys: [
          [0.1, 1.6, -0.63, 0.12, 0.2, 0.18],
          [0.135, 1.32, -0.58, 0.105, 0.17, 0.16],
          [0.155, 1.06, -0.5, 0.0975, 0.13, 0.13],
          [0.165, 0.86, -0.62, 0.065, 0.0845, 0.091],
          [xH, 0.69, -0.76, 0.062, 0.072, 0.088],
          [xH, 0.45, -0.745, 0.046, 0.05, 0.05],
          [xH, 0.18, -0.725, 0.045, 0.05, 0.053],
          [xH, 0.1, -0.7, 0.045, 0.049, 0.049],
          [xH, 0.04, -0.67, 0.05, 0.064, 0.047],
          [xH, 0.012, -0.645, 0.045, 0.058, 0.038],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.06, segs: 10, cap1: 2, keys: [
          [0.11, 1.55, 0.52, 0.1, 0.16, 0.15],
          [0.15, 1.3, 0.48, 0.085, 0.13, 0.12],
          [xF, 1.04, 0.42, 0.0845, 0.0975, 0.091],
          [xF, 0.8, 0.46, 0.07, 0.08, 0.072],
          [xF, 0.58, 0.49, 0.06, 0.064, 0.06],
          [xF, 0.38, 0.49, 0.047, 0.05, 0.05],
          [xF, 0.17, 0.49, 0.046, 0.051, 0.055],
          [xF, 0.1, 0.505, 0.046, 0.05, 0.05],
          [xF, 0.04, 0.535, 0.05, 0.064, 0.047],
          [xF, 0.012, 0.56, 0.045, 0.058, 0.038],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.08, 1.89, 0.985, 0.035, 0.02, 0.012],
          [0.14, 1.93, 0.965, 0.05, 0.018, 0.01],
          [0.21, 1.965, 0.945, 0.045, 0.014, 0.008],
          [0.26, 1.985, 0.93, 0.022, 0.01, 0.006],
          [0.28, 1.99, 0.925, 0.003, 0.003, 0.003],
        ] },
      ],
      accent: [
        { kind: 'tube', bone: 'antler', pts: [[0.06, 1.88, 1.0], [0.12, 1.92, 0.98], [0.17, 1.95, 0.965]], radii: [0.042, 0.036, 0.04], segs: 7, mirror: true, colFn: aCol },
        { kind: 'raw', bone: 'antler', make: palm, mirror: true, colFn: aCol },
        { kind: 'sphere', bone: 'head', c: [0.045, 1.57, 1.655], r: 0.016, s: [0.8, 1.2, 0.6], mirror: true, col: 0x120E0B },
      ],
      accentRough: 0.65,
      eyes: [{ bone: 'head', p: [0.088, 1.85, 1.12], r: 0.018, dir: [0.9, 0.15, 0.35], iris: 0x1E140C, irisR: 0.95, pupil: 'h', pupilR: 0.42 }],
      mouth: [0, 1.48, 1.62],
      paint(P, C) {
        switch (P.part) {
          case 'body': {
            cset(C, K.side);
            cmix(C, K.top, sstep(0.3, 0.9, P.ny));
            cmix(C, K.low, sstep(-0.3, -0.8, P.ny) * 0.6);
            // lighter saddle behind the hump
            cmix(C, hex(0x5A4636), sstep(0.5, 0.9, P.ny) * sstep(-0.6, -0.2, P.z) * sstep(0.2, -0.1, P.z) * 0.5);
            break;
          }
          case 'head': {
            cset(C, K.side);
            cmix(C, K.muzzle, sstep(1.3, 1.5, P.z) * 0.8);
            cmix(C, hex(0x5E4A3A), sstep(0.4, 0.9, P.ny) * sstep(1.0, 1.2, P.z) * sstep(1.45, 1.3, P.z) * 0.6);
            cmix(C, K.nose, sstep(1.58, 1.63, P.z) * sstep(0.2, -0.3, P.ny));
            break;
          }
          case 'bell': cset(C, K.bell); break;
          case 'tail': cset(C, K.side); break;
          case 'hleg': case 'fleg': {
            cset(C, K.legs);
            cmix(C, K.side, sstep(0.9, 1.2, P.y));
            cmix(C, K.legsDark, sstep(0.4, 0.9, P.nz) * sstep(1.0, 0.8, P.y) * 0.45);
            cmix(C, hex(0xB7AA9A), sstep(0.0, -0.8, P.nx) * sstep(1.1, 0.8, P.y) * 0.5);
            cmix(C, K.hoof, sstep(0.07, 0.055, P.y));
            break;
          }
          case 'ear': {
            cset(C, K.ear);
            cmix(C, K.earIn, sstep(0.0, 0.6, P.nz) * 0.6);
            break;
          }
        }
        furFinish(P, C, 0.18, 50, 14);
        if (P.y < 0.06) C.ro = 0.45;
      },
      anim: {
        type: 'legged', walk: 1.8, trot: 3.6, run: 6.0, stride: 1.9, strideMax: 2.2,
        duty: [0.66, 0.48, 0.38], lift: [0.16, 0.14], flexF: 1.6, flexH: 1.0,
        bob: [0.015, 0.035, 0.06], pitchRun: 0.08, flexRun: 0.05, roll: 0.03,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.55, 0.3, 0.15], nod: 0.05, runNeck: 0.2,
        eatPitch: 0.22, eatDrop: 0.22, chestEat: 0.1, eatElev: [-70, -85, -100], eatY: 0.06, eatSplay: [0.3, 0.15],
        tail: ['tail1'], tailRun: [0.3], tailSway: 0.1,
        ears: ['earL', 'earR'], floatDepth: 1.68, swimHead: -0.5, paddleR: 0.18,
        sleep: { style: 'fold', neck: [1.3, 0.3], tail: [0, -0.2] },
      },
      baby: { head: 1.35, muzzle: 0.75, eye: 1.12, ear: 0.9, neck: [0.8, 1.1], leg: [0.95, 1.08], tail: 0.7 },
      // calf: lighter reddish brown
      babyPaint(P, C) { if (P.part !== 'hleg' && P.part !== 'fleg') cmix(C, hex(0x7A4C30), 0.6); },
    };
  };

  // ===== BUNNY (eastern cottontail) =====
  SPEC.bunny = () => {
    const xH = 0.062, xF = 0.042;
    const K = {
      base: hex(0x87705A), dark: hex(0x3A2C20), tip: hex(0xC4AD8E), belly: hex(0xEDE6DC), white: hex(0xF6F3EE),
      nape: hex(0xB0703C), earIn: hex(0xD6A496), earEdge: hex(0x2E241C), feet: hex(0xC2A986), buff: hex(0xB89A74),
    };
    // grizzled agouti coat: dark guard hair tips over buff, fine flecks
    const agouti = (P, C) => {
      const n = fbm(P.x * 260, P.y * 260, P.z * 260, 3);
      const t = fbm(P.x * 900, P.y * 900 + 5, P.z * 900, 2);
      cmix(C, K.dark, sstep(0.45, 0.75, n) * 0.6);
      cmix(C, K.tip, sstep(0.55, 0.85, t) * 0.45);
      cmix(C, K.dark, sstep(0.68, 0.8, noise(P.x * 1400, P.y * 1400, P.z * 1400)) * 0.35);
    };
    return {
      size: { length: 0.42, height: 0.45, radius: 0.11, eyeHeight: 0.25 },
      tex: [256, 256], rough: 0.92,
      detail: { kind: 'fur', tile: 0.018, amt: 0.15, bump: 0.3, sheen: 0.38 },
      shell: { parts: ['body', 'head', 'haunch', 'tail'], len: 0.006, n: 4 },
      bones: [
        ['hips', null, 0, 0.13, -0.06],
        ['chest', 'hips', 0, 0.13, 0.06],
        ['neck', 'chest', 0, 0.17, 0.1],
        ['head', 'neck', 0, 0.225, 0.13],
        ['nose', 'head', 0, 0.225, 0.208],
        ['tail1', 'hips', 0, 0.15, -0.16],
        ['thighL', 'hips', xH, 0.13, -0.07, 1],
        ['shinL', 'thighL', xH + 0.006, 0.075, -0.0, 1],
        ['hmetaL', 'shinL', xH + 0.004, 0.022, -0.115, 1],
        ['hpawL', 'hmetaL', xH, 0.008, -0.01, 1],
        ['armL', 'chest', xF, 0.12, 0.075, 1],
        ['foreL', 'armL', xF, 0.075, 0.068, 1],
        ['fmetaL', 'foreL', xF, 0.028, 0.08, 1],
        ['fpawL', 'fmetaL', xF, 0.008, 0.088, 1],
        ['earL', 'head', 0.02, 0.265, 0.125, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.03, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.15, -0.18, 0.045, 0.045, 0.045],
          [0, 0.15, -0.155, 0.075, 0.068, 0.07],
          [0, 0.14, -0.09, 0.088, 0.085, 0.085],
          [0, 0.133, -0.015, 0.082, 0.08, 0.08],
          [0, 0.14, 0.05, 0.068, 0.068, 0.074],
          [0, 0.17, 0.095, 0.052, 0.052, 0.058],
          [0, 0.21, 0.12, 0.044, 0.044, 0.045],
        ] },
        { name: 'head', bones: ['head', 'nose'], blend: 0.01, segs: 14, cap0: 3, cap1: 3, capLen1: 0.8, keys: [
          [0, 0.235, 0.095, 0.04, 0.04, 0.04],
          [0, 0.237, 0.125, 0.052, 0.054, 0.05],
          [0, 0.232, 0.16, 0.046, 0.046, 0.042],
          [0, 0.224, 0.19, 0.032, 0.032, 0.03],
          [0, 0.219, 0.206, 0.02, 0.02, 0.019],
        ] },
        { name: 'tail', bones: ['tail1'], segs: 10, cap0: 3, cap1: 3, capLen0: 1, capLen1: 1, fuzz: 0.25, keys: [
          [0, 0.152, -0.16, 0.024, 0.024, 0.022],
          [0, 0.156, -0.18, 0.032, 0.032, 0.03],
          [0, 0.16, -0.196, 0.022, 0.022, 0.02],
        ] },
        { name: 'haunch', mirror: true, bones: ['thighL'], segs: 12, cap0: 3, cap1: 3, capLen0: 1, capLen1: 1, keys: [
          [xH - 0.008, 0.155, -0.11, 0.022, 0.035, 0.035],
          [xH - 0.004, 0.125, -0.075, 0.033, 0.06, 0.055],
          [xH, 0.085, -0.035, 0.028, 0.045, 0.04],
        ] },
        { name: 'hfoot', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.012, segs: 10, cap0: 2, cap1: 2, keys: [
          [xH + 0.004, 0.07, -0.02, 0.018, 0.02, 0.02],
          [xH + 0.004, 0.04, -0.075, 0.016, 0.016, 0.015],
          [xH + 0.004, 0.022, -0.11, 0.016, 0.017, 0.012],
          [xH + 0.002, 0.016, -0.06, 0.018, 0.012, 0.01],
          [xH, 0.012, -0.01, 0.017, 0.01, 0.008],
          [xH, 0.011, 0.012, 0.012, 0.008, 0.007],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.01, segs: 10, cap1: 2, keys: [
          [xF - 0.006, 0.13, 0.07, 0.025, 0.03, 0.03],
          [xF, 0.1, 0.072, 0.019, 0.022, 0.021],
          [xF, 0.07, 0.07, 0.013, 0.013, 0.013],
          [xF, 0.035, 0.078, 0.0115, 0.0115, 0.0115],
          [xF, 0.012, 0.088, 0.013, 0.012, 0.011],
          [xF, 0.008, 0.103, 0.011, 0.007, 0.006],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 10, sub: 3, keys: [
          [0.02, 0.262, 0.125, 0.016, 0.011, 0.008],
          [0.03, 0.3, 0.116, 0.024, 0.01, 0.007],
          [0.043, 0.335, 0.106, 0.026, 0.009, 0.006],
          [0.054, 0.372, 0.097, 0.02, 0.007, 0.005],
          [0.06, 0.392, 0.093, 0.007, 0.004, 0.003],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'nose', c: [0, 0.226, 0.214], r: 0.0065, s: [1.3, 0.7, 0.6], col: 0x7A5A55 },
      ],
      accentRough: 0.4,
      eyes: [{ bone: 'head', p: [0.039, 0.247, 0.153], r: 0.0125, dir: [0.92, 0.15, 0.3], col: 0x150E0A }],
      mouth: [0, 0.205, 0.205],
      mouthBone: 'nose',
      paint(P, C) {
        switch (P.part) {
          case 'body': case 'haunch': {
            cset(C, K.base);
            agouti(P, C);
            cmix(C, K.nape, sstep(0.14, 0.17, P.z) * sstep(0.2, 0.7, P.ny) * 0.8);
            // the haunch is pale only on its inner side (its underside turns outward when the leg swings)
            const inner = P.part === 'haunch' ? sstep(0.1, -0.5, P.nx) : 1;
            cmix(C, K.belly, sstep(-0.35, -0.75, P.ny) * inner);
            break;
          }
          case 'head': {
            cset(C, K.base);
            agouti(P, C);
            // buff cheeks, pale eye ring, whitish chin and lip, rosy brown nose leather area
            const ex = Math.abs(P.x) - 0.039, ey = P.y - 0.247, ez = P.z - 0.153, ed = Math.sqrt(ex * ex * 3 + ey * ey + ez * ez);
            cmix(C, K.buff, sstep(0.2, -0.4, P.ny) * sstep(0.13, 0.16, P.z) * 0.5);
            cmix(C, hex(0xE0D2BC), sstep(0.023, 0.0175, ed) * 0.7);
            cmix(C, K.dark, sstep(0.0165, 0.014, ed) * 0.6);
            cmix(C, K.belly, sstep(-0.3, -0.7, P.ny) * sstep(0.15, 0.18, P.z));
            cmix(C, hex(0xBFA588), sstep(0.19, 0.205, P.z) * 0.35);
            if (P.z > 0.2) C.fl = 0.2;
            break;
          }
          case 'tail': cset(C, K.white); cmix(C, K.base, sstep(0.3, 0.9, P.ny) * sstep(-0.3, 0.2, -P.nz) * 0.6); C.fl = 1.3; break;
          case 'fleg': cset(C, K.base); agouti(P, C); cmix(C, K.feet, sstep(0.1, -0.6, P.nx) * 0.7 + sstep(0.04, 0.015, P.y) * 0.6); C.fl = 0.6; break;
          case 'hfoot': cset(C, K.feet); agouti(P, C); cmix(C, K.base, sstep(0.05, 0.09, P.y) * 0.7 + sstep(0.3, 0.9, P.nx) * 0.4); cmix(C, hex(0xE2D6C4), sstep(0.3, 0.8, P.ny) * sstep(0.03, 0.015, P.y) * 0.6); C.fl = 0.6; break;
          case 'ear': {
            cset(C, K.base);
            agouti(P, C);
            cmix(C, K.earIn, sstep(0.1, 0.6, P.nz) * sstep(0.012, 0.03, P.arc) * 0.9);
            cmix(C, K.earEdge, sstep(0.13, 0.155, P.arc) * 0.8);
            break;
          }
        }
        furFinish(P, C, 0.1, 140, 50);
        C.fl = Math.min(C.fl, P.part === 'tail' ? 1 : P.part === 'head' ? 0.5 : P.part === 'ear' ? 0.2 : 0.8);
      },
      anim: {
        type: 'legged', walk: 0.9, trot: 1.8, run: 3.6, stride: 0.32, strideMax: 2.4,
        duty: [0.6, 0.45, 0.35], lift: [0.03, 0.03], flexF: 1.3, flexH: 0.6,
        gaits: { w: [0.5, 0.55, 0.0, 0.05], t: [0.5, 0.55, 0.0, 0.05], g: [0.45, 0.5, 0.0, 0.02] },
        bob: [0.012, 0.02, 0.03], pitchRun: 0.2, flexRun: 0.12, roll: 0.02,
        hop: {
          gather: { f: [0, 0.05, 0.3], h: [0, 0, 0] }, gatherPitch: 0.06, gatherDrop: 0.008,
          up: { f: [0.35, 0.2, 1.2], h: [-0.35, -0.75, -1.0], pitch: -0.35 },
          mid: { f: [0.15, 0.35, 0.4], h: [0.1, -0.35, -0.3] },
          down: { f: [-0.15, 0.55, -0.3], h: [0.25, 0.15, 0.3], pitch: 0.3 },
        },
        sitUp: 0.12, sitDrop: 0.0, sitNeck: 0.6,
        neck: ['neck', 'head'], neckDist: [0.6, 0.4], nod: 0.03, chew: 0.05, chewRate: 14, eatY: 0.02, eatElev: [-60, -85], eatPitch: 0.12,
        tail: ['tail1'], tailRun: [0.5], tailAir: [0.6], tailSway: 0.05,
        ears: ['earL', 'earR'], earBack: 1.0, earEat: 1.0, floatDepth: 0.12, swimHead: -0.4,
        sleep: { style: 'loaf', neck: [0, 0.25], tail: [0, 0] }, happyHop: 0.15, wiggle: 0.5,
      },
      baby: { head: 1.35, eye: 1.0, ear: 0.82, muzzle: 0.75 },
    };
  };

  // ===== SQUIRREL (red squirrel) =====
  SPEC.squirrel = () => {
    const xH = 0.042, xF = 0.032;
    const K = {
      red: hex(0xA44C22), top: hex(0x7A3E20), side: hex(0x9C5632), belly: hex(0xEFE9DD), dark: hex(0x5A2A14), line: hex(0x241A14),
      tail: hex(0x8E4624), tailTip: hex(0x2E1E16), fringe: hex(0xC9935E), ear: hex(0x8C4A2A), tuft: hex(0x3A2216), feet: hex(0xA8683E),
    };
    return {
      size: { length: 0.4, height: 0.32, radius: 0.09, eyeHeight: 0.16 },
      tex: [256, 256], rough: 0.9,
      detail: { kind: 'fur', tile: 0.016, amt: 0.16, bump: 0.3, sheen: 0.35 },
      shell: { parts: ['body', 'head', 'tail', 'haunch'], d1: ['tail'], n1: 2, len: 0.014, n: 4, lean: 0.5 },
      bones: [
        ['hips', null, 0, 0.1, -0.05],
        ['chest', 'hips', 0, 0.1, 0.045],
        ['neck', 'chest', 0, 0.12, 0.085],
        ['head', 'neck', 0, 0.152, 0.108],
        ['tail1', 'hips', 0, 0.103, -0.11],
        ['tail2', 'tail1', 0, 0.15, -0.165],
        ['tail3', 'tail2', 0, 0.225, -0.175],
        ['tail4', 'tail3', 0, 0.28, -0.135],
        ['thighL', 'hips', xH, 0.1, -0.055, 1],
        ['shinL', 'thighL', xH + 0.004, 0.062, -0.005, 1],
        ['hmetaL', 'shinL', xH + 0.003, 0.02, -0.075, 1],
        ['hpawL', 'hmetaL', xH, 0.006, 0.002, 1],
        ['armL', 'chest', xF, 0.092, 0.06, 1],
        ['foreL', 'armL', xF, 0.058, 0.052, 1],
        ['fmetaL', 'foreL', xF, 0.022, 0.064, 1],
        ['fpawL', 'fmetaL', xF, 0.006, 0.072, 1],
        ['earL', 'head', 0.019, 0.178, 0.1, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.02, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.108, -0.125, 0.025, 0.025, 0.025],
          [0, 0.106, -0.105, 0.045, 0.045, 0.045],
          [0, 0.1, -0.055, 0.054, 0.052, 0.05],
          [0, 0.097, 0.005, 0.047, 0.045, 0.045],
          [0, 0.102, 0.05, 0.039, 0.04, 0.042],
          [0, 0.12, 0.085, 0.03, 0.031, 0.033],
          [0, 0.148, 0.103, 0.026, 0.026, 0.026],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 3, capLen1: 0.9, keys: [
          [0, 0.157, 0.087, 0.025, 0.026, 0.024],
          [0, 0.161, 0.108, 0.032, 0.032, 0.029],
          [0, 0.157, 0.13, 0.028, 0.027, 0.025],
          [0, 0.15, 0.148, 0.019, 0.018, 0.017],
          [0, 0.146, 0.157, 0.012, 0.012, 0.011],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3', 'tail4'], blend: 0.02, segs: 12, cap1: 3, capLen1: 1, fuzz: 0.22, keys: [
          [0, 0.104, -0.095, 0.014, 0.014, 0.014],
          [0, 0.106, -0.122, 0.026, 0.026, 0.026],
          [0, 0.135, -0.17, 0.032, 0.042, 0.04],
          [0, 0.195, -0.19, 0.038, 0.05, 0.05],
          [0, 0.256, -0.163, 0.04, 0.05, 0.048],
          [0, 0.285, -0.11, 0.035, 0.044, 0.042],
          [0, 0.285, -0.065, 0.024, 0.03, 0.03],
        ] },
        { name: 'haunch', mirror: true, bones: ['thighL'], segs: 12, cap0: 3, cap1: 3, capLen0: 1, capLen1: 1, keys: [
          [xH - 0.006, 0.118, -0.085, 0.016, 0.025, 0.025],
          [xH - 0.003, 0.095, -0.055, 0.023, 0.04, 0.036],
          [xH, 0.07, -0.02, 0.018, 0.028, 0.025],
        ] },
        { name: 'hfoot', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.008, segs: 10, cap0: 2, cap1: 2, keys: [
          [xH + 0.004, 0.06, -0.01, 0.012, 0.013, 0.013],
          [xH + 0.003, 0.035, -0.05, 0.011, 0.011, 0.01],
          [xH + 0.003, 0.02, -0.072, 0.011, 0.011, 0.008],
          [xH + 0.001, 0.013, -0.035, 0.012, 0.008, 0.007],
          [xH, 0.009, 0.0, 0.011, 0.007, 0.006],
          [xH, 0.008, 0.014, 0.008, 0.005, 0.005],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.008, segs: 10, cap1: 2, keys: [
          [xF - 0.004, 0.1, 0.058, 0.016, 0.019, 0.019],
          [xF, 0.078, 0.057, 0.0125, 0.015, 0.014],
          [xF, 0.055, 0.054, 0.0095, 0.0095, 0.0095],
          [xF, 0.028, 0.062, 0.008, 0.008, 0.008],
          [xF, 0.009, 0.072, 0.008, 0.008, 0.007],
          [xF, 0.006, 0.083, 0.007, 0.005, 0.004],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.018, 0.175, 0.1, 0.009, 0.006, 0.005],
          [0.021, 0.19, 0.097, 0.011, 0.005, 0.004],
          [0.023, 0.204, 0.094, 0.008, 0.004, 0.003],
          [0.024, 0.214, 0.092, 0.004, 0.003, 0.003],
          [0.025, 0.226, 0.09, 0.001, 0.001, 0.001],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.147, 0.165], r: 0.0045, s: [1.2, 0.8, 0.7], col: 0x2A1A14 },
      ],
      accentRough: 0.4,
      eyes: [{ bone: 'head', p: [0.025, 0.167, 0.125], r: 0.0082, dir: [0.9, 0.2, 0.3], iris: 0x1C120C, irisR: 0.95, pupilR: 0.55, lid: [0.8, -0.8, 0.15] }],
      mouth: [0, 0.14, 0.16],
      paint(P, C) {
        switch (P.part) {
          case 'body': case 'haunch': case 'head': {
            // American red squirrel: rusty back, olive-orange flanks, white belly split off by a dark side line
            cset(C, K.side);
            cmix(C, K.top, sstep(0.3, 0.9, P.ny) * 0.8);
            cmix(C, hex(0x8A6A48), sstep(0.2, -0.1, P.ny) * sstep(-0.25, 0.0, P.ny) * 0.35);
            cmix(C, K.belly, sstep(-0.22, -0.45, P.ny) * (P.part === 'haunch' ? sstep(0.1, -0.5, P.nx) : 1));
            if (P.part === 'body') cmix(C, K.line, sstep(0.07, 0.02, Math.abs(P.ny + 0.2)) * sstep(-0.1, -0.06, P.z) * sstep(0.07, 0.03, P.z) * 0.85);
            if (P.part === 'head') {
              const ex = Math.abs(P.x) - 0.025, ey = P.y - 0.167, ez = P.z - 0.125, ed = Math.sqrt(ex * ex * 3 + ey * ey + ez * ez);
              cmix(C, hex(0xF0E8DA), sstep(0.0135, 0.0108, ed) * 0.9);
              cmix(C, K.belly, sstep(-0.1, -0.5, P.ny) * sstep(0.13, 0.145, P.z) * 0.7);
            }
            break;
          }
          case 'tail': {
            // rusty plume frosted with buff, a black band toward the edges
            cset(C, K.tail);
            const g = grain(P, 40, 12);
            cmix(C, K.tailTip, sstep(0.5, 0.85, g) * 0.55);
            cmix(C, K.fringe, sstep(0.6, 0.85, noise(P.x * 700, P.y * 700, P.z * 700)) * 0.35);
            break;
          }
          case 'hfoot': case 'fleg': cset(C, K.side); cmix(C, K.feet, sstep(0.06, 0.03, P.y) * 0.6); cmix(C, hex(0xC8B49A), sstep(0.1, -0.6, P.nx) * 0.5); cmix(C, K.belly, sstep(0.0, -0.8, P.nz) * sstep(0.05, 0.09, P.y) * 0.4); break;
          case 'ear': cset(C, K.ear); cmix(C, K.tuft, sstep(0.025, 0.04, P.arc)); break;
        }
        furFinish(P, C, P.part === 'tail' ? 0.25 : 0.12, P.part === 'tail' ? 60 : 160, P.part === 'tail' ? 8 : 50);
        C.fl = P.part === 'tail' ? 1 : P.part === 'head' ? 0.3 : 0.45;
      },
      anim: {
        type: 'legged', walk: 1.0, trot: 2.0, run: 3.8, stride: 0.3, strideMax: 2.6,
        duty: [0.55, 0.42, 0.32], lift: [0.025, 0.03], flexF: 1.3, flexH: 0.6,
        gaits: { w: [0.5, 0.55, 0.0, 0.05], t: [0.5, 0.55, 0.0, 0.05], g: [0.42, 0.47, 0.0, 0.03] },
        bob: [0.008, 0.015, 0.025], pitchRun: 0.25, flexRun: 0.15, roll: 0.02,
        hop: {
          gather: { f: [0, 0.04, 0.3], h: [0, 0, 0] }, gatherPitch: 0.05, gatherDrop: 0.006,
          up: { f: [0.35, 0.25, 1.2], h: [-0.3, -0.8, -1.0], pitch: -0.3 },
          mid: { f: [0.1, 0.45, 0.2], h: [0.1, -0.35, -0.3] },
          down: { f: [-0.1, 0.65, -0.3], h: [0.25, 0.2, 0.3], pitch: 0.3 },
        },
        sitUp: 0.55, sitDrop: 0.0, sitNeck: 0.55, sitPaws: [0.55, 0.35, 1.6],
        neck: ['neck', 'head'], neckDist: [0.6, 0.4], nod: 0.05, chew: 0.08, chewRate: 16, eatY: 0.02, eatElev: [-60, -85], eatPitch: 0.1,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailRun: [-0.25, -0.3, -0.3, -0.2], tailIdle: [0.18, 0.12, 0.08, 0.0], tailAir: [-0.4, -0.3, -0.2, -0.1], tailSway: 0.12, tailFlick: 0.25,
        ears: ['earL', 'earR'], earBack: 0.5, floatDepth: 0.1, swimHead: -0.4, tailSwim: -0.9,
        climb: { splay: 0.55, drop: 0.55, reach: 0.3, neck: -0.45, tail: [-0.35, -1.15, -0.85, -0.45], flex: 0.3, toe: 0.9 },
        sleep: { style: 'curl', neck: [2.0, 0.7], tail: [3.0, -0.35], bend: 1.2, roll: 0.25 }, happyHop: 0.12,
      },
      baby: { head: 1.35, eye: 1.0, ear: 0.8, muzzle: 0.75, tail: 0.65 },
    };
  };

  // ---------- birds ----------
  // Wing model: a planar linkage. In the rest (bind) pose the wing is spread flat (span along +X, chord along Z, up +Y).
  // Joints (wing = humerus, fore, hand) and feather bones rotate in that plane about local Y; the shoulder also rolls the plane.
  // Each feather bone has a spread angle and a folded angle (absolute, in plane; 0 = pointing out along the span, 90 = straight back).
  const FNC = 8; // feather atlas columns
  const fcell = (k) => [k / FNC + 0.004, 0, 1 / FNC - 0.008, 1];
  function birdWing(o) {
    // o: sh [x,y,z], arm [a,b,c], fold {hum, elb, wri} (deg), sec, pri, ter: feather sets, layers
    const bones = [], feathers = [], fb = [];
    const [a, b, c] = o.arm, sh = o.sh;
    const el = [sh[0] + a, sh[1], sh[2]], wr = [el[0] + b, el[1], el[2]], tp = [wr[0] + c, wr[1], wr[2]];
    bones.push(['wingL', o.parent || 'hips', sh[0], sh[1], sh[2], 1], ['wforeL', 'wingL', el[0], el[1], el[2], 1], ['whandL', 'wforeL', wr[0], wr[1], wr[2], 1]);
    const F = o.fold, absP = { wingL: F.hum, wforeL: F.hum + F.elb, whandL: F.hum + F.elb + F.wri };
    const startOf = { wingL: sh, wforeL: el, whandL: wr }, lenOf = { wingL: a, wforeL: b, whandL: c };
    let k = 0;
    for (const set of o.sets) {
      for (let i = 0; i < set.n; i++) {
        const u = set.n > 1 ? i / (set.n - 1) : 0;
        const par = set.parent, st = startOf[par];
        const along = lerp(set.at[0], set.at[1], u) * lenOf[par];
        const bx = st[0] + along, by = st[1] + (set.y || 0), bz = st[2] + (set.z || 0);
        const name = 'f' + k++ + 'L';
        bones.push([name, par, bx, by, bz, 1]);
        const spreadA = lerp(set.spread[0], set.spread[1], u), foldA = lerp(set.fold[0], set.fold[1], u);
        fb.push({ name, d: (foldA - absP[par] - spreadA) * DEG });
        // blades on this bone: the flight feather plus optional covert layers
        for (const bl of set.blades) {
          const len = lerp(bl.len[0], bl.len[1], u), wid = lerp(bl.wid[0], bl.wid[1], u);
          const back = bl.back || 0; // shift blade base back along its own direction (negative = toward root)
          const ya = spreadA * DEG;
          feathers.push({
            bone: name, mirror: true, len, wid, curl: bl.curl == null ? 0.06 : bl.curl, tip: bl.tip, rootW: bl.rootW, camber: bl.camber,
            base: [bx + Math.cos(ya) * back, by + (bl.layer || 0) + (set.layerStep || 0) * (set.layerDir === -1 ? -i : i), bz - Math.sin(ya) * back],
            // dyaw (deg): a second feather on the same bone, turned a little (sculpted birds' fuller wings)
            yaw: ya + (bl.dyaw || 0) * DEG, roll: (bl.twist || 0) * DEG, pitch: (bl.pitch || 0) * DEG, cell: fcell(bl.cell),
          });
        }
      }
    }
    return { bones, feathers, wing: { fold: F, spread: o.spread, folded: o.folded, foldedPos: o.foldedPos, fb, flap: o.flap } };
  }
  // standard wing layout scaled per species. o: s (scale), sh, prim (primary length mult), wid (width mult), tip (primary roundness),
  // cells { prim, sec, gcov, lcov, tert, pcov }, fold/spread/folded/foldedPos/flap overrides
  function stdWing(o) {
    const s = o.s, wm = (o.wid || 1) * s, pl = o.prim || 1, c = o.cells || {}, tp = o.tip;
    const ff = o.featherFold || {}, ps = o.primSpread || [72, 6];
    // atlas: blades for a sculpted bird's feather atlas (real outlines cut by its alpha): flatter layers so the folded
    // wing lies close to the body, a second primary on each hand bone (half a step out), tertial and marginal coverts
    const A = !!o.atlas, ls = A ? 0.55 : 1, aw = A ? 1.15 : 1;
    const tert = [{ len: [0.12 * s, 0.115 * s], wid: [0.04 * wm * aw, 0.04 * wm * aw], cell: c.tert == null ? 4 : c.tert, layer: 0.012 * s * ls, curl: 0.12 }];
    const sec = [
      { len: [0.115 * s, 0.105 * s], wid: [0.034 * wm * aw, 0.032 * wm * aw], cell: c.sec == null ? 1 : c.sec, layer: 0, curl: 0.1, tip: o.secTip },
      { len: [0.07 * s, 0.065 * s], wid: [0.032 * wm * aw, 0.03 * wm * aw], cell: c.gcov == null ? 2 : c.gcov, layer: 0.005 * s * ls, back: -0.006 * s, curl: 0.1 },
      { len: [0.045 * s, 0.042 * s], wid: [0.03 * wm * aw, 0.028 * wm * aw], cell: c.lcov == null ? 3 : c.lcov, layer: 0.009 * s * ls, back: -0.01 * s, curl: 0.1 },
    ];
    const prim = [
      { len: [0.16 * s * pl, 0.21 * s * pl], wid: [0.036 * wm * aw, 0.03 * wm * (o.primTipWid || 1) * aw], cell: c.prim == null ? 0 : c.prim, layer: -0.006 * s * ls, curl: 0.05, tip: tp },
      { len: [0.065 * s, 0.055 * s], wid: [0.03 * wm * aw, 0.024 * wm * aw], cell: c.pcov == null ? 3 : c.pcov, layer: 0.003 * s * ls, back: -0.012 * s, curl: 0.06 },
    ];
    if (A) {
      tert.push({ len: [0.06 * s, 0.055 * s], wid: [0.04 * wm * aw, 0.038 * wm * aw], cell: c.lcov == null ? 3 : c.lcov, layer: 0.016 * s * ls, back: -0.014 * s, curl: 0.08 });
      sec.push({ len: [0.03 * s, 0.028 * s], wid: [0.028 * wm * aw, 0.026 * wm * aw], cell: c.mcov != null ? c.mcov : c.lcov == null ? 3 : c.lcov, layer: 0.0115 * s * ls, back: -0.016 * s, curl: 0.06 });
      prim.push(Object.assign({}, prim[0], { len: [0.155 * s * pl, 0.205 * s * pl], layer: -0.0066 * s * ls, dyaw: (ps[1] - ps[0]) / 12 }));
    }
    return birdWing({
      sh: o.sh, arm: [0.08 * s, 0.1 * s, 0.075 * s], parent: o.parent,
      fold: o.fold || { hum: 86, elb: -170, wri: 172 },
      spread: o.spread || { roll: 4, yaw: 0, pitch: 0 },
      folded: o.folded, foldedPos: o.foldedPos, flap: o.flap,
      sets: [
        { parent: 'wingL', n: 3, at: [0.2, 0.9], spread: [100, 94], fold: ff.tert || [112, 104], y: 0.004 * s, blades: tert },
        { parent: 'wforeL', n: 6, at: [0.0, 0.97], spread: [92, 78], fold: ff.sec || [106, 89], layerStep: -0.0012 * s, blades: sec },
        { parent: 'whandL', n: 7, at: [0.0, 1.0], spread: ps, fold: ff.prim || [96, 86], layerStep: -0.0012 * s, blades: prim },
      ],
    });
  }
  // fan of tail feathers on one bone. n feathers spread over +-spreadDeg, pointing back (yaw 90) with pitch (deg, + raises tips)
  function tailFan(bone, base, n, len, wid, spreadDeg, pitch, cell, o) {
    o = o || {};
    const out = [];
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0, a = Math.abs(u);
      out.push({ bone, base: [base[0] + u * (o.dx || 0), base[1] - a * (o.dy || 0), base[2] - (1 - a) * (o.dz || 0)], yaw: (90 + u * spreadDeg) * DEG, pitch: (pitch - a * (o.droop || 0)) * DEG, roll: u * (o.roll || 0) * DEG,
        len: len * (1 - a * (o.taper || 0)), wid, curl: o.curl == null ? 0.04 : o.curl, tip: o.tip, cell: fcell(typeof cell === 'function' ? cell(i, u) : cell) });
    }
    return out;
  }

  // baby down: soft fuzzy feather painter (u across atlas cells, t along the blade)
  function downFeather(base, edge, bars) {
    return (u, t, C) => {
      const s = fract(u * FNC);
      cset(C, base);
      cmix(C, edge, sstep(0.45, 1, Math.abs(s - 0.5) * 2) * 0.55);
      if (bars) cmix(C, bars, sstep(0.55, 0.85, Math.sin(t * 30 + s) * 0.5 + 0.5) * 0.35);
      cmul(C, 0.92 + 0.14 * noise(s * 9, t * 14, 4.2));
    };
  }
  // tag accent parts with a baby color
  const babyC = (list, col) => list.map((a) => Object.assign(a, { babyCol: col }));
  // fluffy down on the fur atlas: base color with soft fuzz
  function downPaint(C, P, col, amt) { cset(C, col); cmul(C, 1 - amt + amt * 2 * grain(P, 160, 60)); }

  // toes: tubes from the foot pivot; angles in degrees from +Z (forward), positive toward +X (outside of left foot)
  function birdToes(foot, toes, col, bone) {
    const out = [];
    for (const t of toes) {
      const a = t.a * DEG, L = t.len, n = 4, pts = [], radii = [];
      for (let i = 0; i <= n; i++) {
        const f = i / n, d = L * f;
        pts.push([foot[0] + Math.sin(a) * d, foot[1] + (t.lift || 0) * f - 0.25 * (t.r || 0.004) * Math.sin(f * PI), foot[2] + Math.cos(a) * d]);
        radii.push(lerp(t.r || 0.004, (t.r || 0.004) * 0.45, f));
      }
      out.push({ kind: 'tube', bone, pts, radii, segs: 5, mirror: true, col, capEnd: true });
      if (t.claw) {
        const e = pts[n], d2 = [Math.sin(a), 0, Math.cos(a)];
        out.push({ kind: 'tube', bone, pts: [e, [e[0] + d2[0] * t.claw * 0.6, e[1] - t.claw * 0.25, e[2] + d2[2] * t.claw * 0.6], [e[0] + d2[0] * t.claw, e[1] - t.claw * 0.75, e[2] + d2[2] * t.claw]], radii: [radii[n] * 0.9, radii[n] * 0.55, radii[n] * 0.15], segs: 4, mirror: true, col: t.clawCol || 0x2A2522, capEnd: true });
      }
    }
    return out;
  }
  // webbing between the three front toes
  function birdWeb(foot, toes, col, bone) {
    const pts = [];
    const fr = toes.filter((t) => !t.back);
    const L = fr.map((t) => t.len * 0.92);
    const P = (t, d) => [foot[0] + Math.sin(t.a * DEG) * d, foot[1] + 0.002, foot[2] + Math.cos(t.a * DEG) * d];
    pts.push(P(fr[0], L[0]));
    pts.push(P({ a: (fr[0].a + fr[1].a) / 2 }, Math.min(L[0], L[1]) * 0.78));
    pts.push(P(fr[1], L[1]));
    pts.push(P({ a: (fr[1].a + fr[2].a) / 2 }, Math.min(L[1], L[2]) * 0.78));
    pts.push(P(fr[2], L[2]));
    pts.push(P(fr[2], L[2] * 0.15));
    pts.push(P(fr[0], L[0] * 0.15));
    const c = [foot[0] + Math.sin(fr[1].a * DEG) * L[1] * 0.35, foot[1] + 0.002, foot[2] + Math.cos(fr[1].a * DEG) * L[1] * 0.35];
    return { kind: 'fan', bone, c, outline: pts, thick: 0.0025, n: [0, 1, 0], mirror: true, col };
  }
  // feather atlas painters: s across (0..1, 0.5 = shaft), t along (0 base .. 1 tip)
  function vane(s, t, C, base, edge, shaftCol) {
    cset(C, base);
    const e = Math.abs(s - 0.5) * 2;
    cmix(C, edge, sstep(0.55, 1.0, e) * 0.5);
    if (shaftCol) cmix(C, shaftCol, sstep(0.06, 0.02, Math.abs(s - 0.5)) * 0.7 * (1 - t * 0.5));
    // barb streaks
    const bb = noise(s * 6 + t * 40, t * 4, 2.3);
    cmul(C, 0.9 + 0.2 * bb);
  }

  // ===== DUCK (male mallard) =====
  SPEC.duck = () => {
    const xL = 0.042;
    const K = {
      green: hex(0x1D5235), greenHi: hex(0x2C7A4E), ring: hex(0xF4F2EC), chest: hex(0x6A3324), chestHi: hex(0x84452F),
      flank: hex(0xC4C1BA), flankDk: hex(0x8A8781), back: hex(0x8A7F72), backDk: hex(0x5E554B), rump: hex(0x151515),
      belly: hex(0xD8D5CE), wing: hex(0x7E7468), wingDk: hex(0x564E46), blue: hex(0x2C3EAA), purple: hex(0x4A2E98),
      white: hex(0xF5F4F0), black: hex(0x141414), tailW: hex(0xE9E7E2), leg: hex(0xF0892A),
    };
    const wing = (bl, fo) => birdWing({
      sh: [0.05, 0.262, 0.06], arm: [0.08, 0.1, 0.075],
      fold: { hum: 86, elb: -170, wri: 172 },
      spread: { roll: 4, yaw: 0, pitch: 0 },
      folded: (fo || {}).folded || { roll: -24, yaw: 2, pitch: -6 },
      foldedPos: (fo || {}).pos || [0.016, 0.012, -0.03],
      flap: { amp: 60, rate: 6.0, upFold: 0.35, twist: 12, glide: 4 },
      sets: [
        { parent: 'wingL', n: 3, at: [0.2, 0.9], spread: [100, 94], fold: [109, 105], y: 0.004, blades: bl[0] },
        { parent: 'wforeL', n: 6, at: [0.0, 0.97], spread: [92, 78], fold: [104, 90], layerStep: -0.0012, blades: bl[1] },
        { parent: 'whandL', n: 7, at: [0.0, 1.0], spread: [72, 6], fold: [95, 87], layerStep: -0.0012, blades: bl[2] },
      ],
    });
    // wide, overlapping blades so the folded wing reads as one smooth surface on the back
    const W = wing([
      [{ len: [0.12, 0.115], wid: [0.05, 0.048], cell: 4, layer: 0.012, curl: 0.12 }],
      [
        { len: [0.115, 0.105], wid: [0.042, 0.04], cell: 1, layer: 0, curl: 0.1 },
        { len: [0.07, 0.065], wid: [0.04, 0.038], cell: 2, layer: 0.005, back: -0.006, curl: 0.1 },
        { len: [0.045, 0.042], wid: [0.038, 0.035], cell: 3, layer: 0.009, back: -0.01, curl: 0.1 },
      ],
      [
        { len: [0.16, 0.21], wid: [0.042, 0.036], cell: 0, layer: -0.006, curl: 0.05 },
        { len: [0.065, 0.055], wid: [0.036, 0.03], cell: 3, layer: 0.003, back: -0.012, curl: 0.06 },
      ],
    ]);
    // the sculpted duck's feather atlas: real feather outlines, so more of them (same bones): two primaries per hand
    // bone, marginal coverts over the leading edge, tertial coverts; thinner layers, so the folded wing lies flat
    const WA = wing([
      [{ len: [0.125, 0.118], wid: [0.054, 0.05], cell: 4, layer: 0.0066, curl: 0.1 }, { len: [0.06, 0.055], wid: [0.05, 0.046], cell: 3, layer: 0.0088, back: -0.014, curl: 0.08 }],
      [
        { len: [0.118, 0.108], wid: [0.046, 0.044], cell: 1, layer: 0, curl: 0.08 },
        { len: [0.072, 0.066], wid: [0.046, 0.044], cell: 2, layer: 0.0026, back: -0.006, curl: 0.08 },
        { len: [0.046, 0.043], wid: [0.044, 0.042], cell: 3, layer: 0.0046, back: -0.01, curl: 0.08 },
        { len: [0.03, 0.028], wid: [0.038, 0.036], cell: 3, layer: 0.0062, back: -0.016, curl: 0.06 },
      ],
      [
        { len: [0.165, 0.215], wid: [0.048, 0.042], cell: 0, layer: -0.003, curl: 0.04 },
        { len: [0.16, 0.21], wid: [0.048, 0.042], cell: 0, layer: -0.0036, curl: 0.04, dyaw: -5.5 },
        { len: [0.066, 0.056], wid: [0.042, 0.036], cell: 3, layer: 0.0016, back: -0.012, curl: 0.05 },
      ],
    ], { folded: { roll: -36, yaw: 2, pitch: 0 }, pos: [-0.004, 0.012, -0.03] });
    const toes = [{ a: -26, len: 0.046, r: 0.0038 }, { a: 0, len: 0.054, r: 0.004 }, { a: 26, len: 0.044, r: 0.0038 }, { a: 180, len: 0.012, r: 0.0028, back: true, lift: 0.006 }];
    const foot = [xL, 0.006, -0.008];
    return {
      size: { length: 0.58, height: 0.43, radius: 0.12, eyeHeight: 0.38 },
      tex: [256, 256], rough: 0.85, orm: true,
      detail: { kind: 'feather', tile: 0.024, amt: 0.07, bump: 0.18 },
      shell: { parts: ['body', 'head'], len: 0.005, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.2, 0.0],
        ['tail', 'hips', 0, 0.225, -0.19],
        ['neck', 'hips', 0, 0.24, 0.135],
        ['neck2', 'neck', 0, 0.29, 0.162],
        ['head', 'neck2', 0, 0.365, 0.165],
        ['thighL', 'hips', xL - 0.01, 0.17, -0.03, 1],
        ['shinL', 'thighL', xL, 0.115, 0.0, 1],
        ['hmetaL', 'shinL', xL, 0.06, -0.03, 1],
        ['hpawL', 'hmetaL', xL, 0.006, -0.008, 1],
        ...W.bones,
      ],
      fur: [
        // boat shaped body: long flat back, full breast, tail drawn out to a point; thick neck base into a round head
        { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'head'], blend: 0.025, segs: 16, cap0: 3, capLen0: 0.9, keys: [
          [0, 0.246, -0.262, 0.016, 0.008, 0.01],
          [0, 0.238, -0.235, 0.042, 0.022, 0.03],
          [0, 0.224, -0.185, 0.07, 0.045, 0.06],
          [0, 0.211, -0.115, 0.088, 0.062, 0.08],
          [0, 0.207, -0.03, 0.094, 0.07, 0.088],
          [0, 0.214, 0.045, 0.09, 0.08, 0.09],
          [0, 0.232, 0.1, 0.074, 0.076, 0.082],
          [0, 0.262, 0.136, 0.052, 0.05, 0.06],
          [0, 0.297, 0.156, 0.035, 0.033, 0.036],
          [0, 0.335, 0.165, 0.027, 0.027, 0.028],
          [0, 0.365, 0.164, 0.024, 0.024, 0.024],
        ] },
        { name: 'head', bones: ['head'], segs: 16, cap0: 3, cap1: 2, capLen1: 0.5, dtile: 0.35, keys: [
          [0, 0.383, 0.134, 0.017, 0.018, 0.017],
          [0, 0.388, 0.151, 0.023, 0.027, 0.022],
          [0, 0.389, 0.17, 0.024, 0.028, 0.021],
          [0, 0.384, 0.188, 0.021, 0.022, 0.018],
          [0, 0.376, 0.203, 0.016, 0.014, 0.013],
          [0, 0.373, 0.21, 0.013, 0.01, 0.01],
        ] },
        { name: 'leg', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.006, segs: 8, cap0: 2, cap1: 2, dkind: 'scale', dtile: 0.4, keys: [
          [xL, 0.13, -0.002, 0.016, 0.018, 0.018],
          [xL, 0.095, -0.013, 0.01, 0.011, 0.011],
          [xL, 0.06, -0.03, 0.0055, 0.0055, 0.0055],
          [xL, 0.032, -0.019, 0.0044, 0.0048, 0.0048],
          [xL, 0.01, -0.009, 0.005, 0.0055, 0.0055],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.012, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.045, 0.262, 0.06, 0.012, 0.007, 0.007],
          [0.13, 0.262, 0.058, 0.014, 0.006, 0.006],
          [0.23, 0.262, 0.056, 0.011, 0.005, 0.005],
          [0.3, 0.262, 0.054, 0.006, 0.003, 0.003],
        ] },
      ],
      paint(P, C) {
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        C.ro = 0.85; C.me = 0;
        switch (P.part) {
          case 'body': {
            const ver = Math.sin(P.y * 950 + Math.sin(P.z * 320) * 2.5 + noise(P.x * 200, P.y * 200, P.z * 200) * 4);
            cset(C, K.flank);
            cmix(C, K.flankDk, sstep(0.5, 0.95, ver) * 0.45);
            cmix(C, K.belly, sstep(-0.5, -0.85, P.ny));
            cmix(C, K.back, sstep(0.25, 0.6, P.ny));
            cmix(C, K.backDk, sstep(0.75, 0.97, P.ny) * 0.4);
            const br = sstep(0.06, 0.1, P.z) * sstep(0.283, 0.272, P.y) * sstep(-0.75, -0.45, P.ny + P.nz * 0.4);
            cmix(C, K.chest, br);
            cmix(C, K.chestHi, br * sstep(0.2, 0.7, P.nz) * 0.4);
            cmix(C, K.rump, sstep(-0.165, -0.2, P.z));
            cmix(C, K.white, sstep(-0.145, -0.165, P.z) * sstep(-0.18, -0.165, P.z) * sstep(0.3, -0.2, P.ny) * 0.6);
            const nk = sstep(0.11, 0.13, P.z);
            cmix(C, K.ring, nk * sstep(0.276, 0.281, P.y) * sstep(0.291, 0.286, P.y));
            const gr = nk * sstep(0.288, 0.293, P.y);
            cmix(C, K.green, gr);
            if (gr > 0.5) { C.ro = 0.38; C.me = 0.2; cmix(C, K.greenHi, sstep(0.3, 0.9, P.nx * P.nx) * 0.35); }
            break;
          }
          case 'head': {
            cset(C, K.green);
            cmix(C, K.greenHi, sstep(0.3, 0.95, Math.abs(P.nx)) * 0.45);
            cmix(C, hex(0x1B3F5A), sstep(0.5, 0.95, P.ny) * 0.25);
            C.ro = 0.3; C.me = 0.28;
            break;
          }
          case 'leg': cset(C, K.belly); cmix(C, K.leg, sstep(0.12, 0.105, P.y)); C.ro = 0.55; break;
          case 'wcov': cset(C, K.wing); break;
        }
        if (P.part !== 'leg') cmul(C, 0.93 + 0.12 * fine);
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.8,
        list: md ? [
          ...WA.feathers,
          // tail: a fan of whitish rectrices, black uppertail coverts over its base, the drake's two curled feathers
          ...[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => ({ bone: 'tail', base: [i * 0.0055, 0.246 - Math.abs(i) * 0.0014, -0.236 + Math.abs(i) * 0.002], yaw: (90 + i * 7.5) * DEG, pitch: (7 - Math.abs(i) * 0.9) * DEG, len: 0.094 - Math.abs(i) * 0.0045, wid: 0.034, curl: 0.03, cell: fcell(5) })),
          ...[-2, -1, 0, 1, 2].map((i) => ({ bone: 'tail', base: [i * 0.008, 0.253 - Math.abs(i) * 0.002, -0.212], yaw: (90 + i * 11) * DEG, pitch: 7 * DEG, len: 0.056, wid: 0.04, curl: 0.04, cell: fcell(6) })),
          // (round 12: a hen, duckf.json "look": "hen", has no curled feathers)
          ...(md.look === 'hen' ? [] : [-1, 1]).map((i) => ({ bone: 'tail', base: [i * 0.004, 0.257, -0.226], yaw: (90 - i * 6) * DEG, roll: 90 * DEG, pitch: 35 * DEG, len: 0.042, wid: 0.016, curl: 0.9, camber: 0.02, cell: fcell(6) })),
        ] : [
          ...W.feathers,
          ...[-2, -1, 0, 1, 2].map((i) => ({ bone: 'tail', base: [i * 0.01, 0.245 - Math.abs(i) * 0.002, -0.24], yaw: (90 + i * 12) * DEG, pitch: 4 * DEG, len: 0.088 - Math.abs(i) * 0.007, wid: 0.028, curl: 0.03, tip: 0.6, cell: fcell(5) })),
          ...[-1, 1].map((i) => ({ bone: 'tail', base: [i * 0.004, 0.252, -0.222], yaw: (90 - i * 6) * DEG, roll: 90 * DEG, pitch: 35 * DEG, len: 0.04, wid: 0.01, curl: 0.9, tip: 0.5, cell: fcell(6) })),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          switch (k) {
            case 0: vane(s, t, C, K.wingDk, K.backDk, hex(0x3A332D)); cmix(C, hex(0x8B8379), sstep(0.3, 0.0, t) * 0.5); break;
            case 1: vane(s, t, C, K.wing, K.wingDk); cmix(C, mixc(K.blue, K.purple, s), sstep(0.32, 0.4, t)); cmix(C, K.black, sstep(0.8, 0.84, t)); cmix(C, K.white, sstep(0.9, 0.93, t)); break;
            case 2: vane(s, t, C, K.wing, K.wingDk); cmix(C, K.black, sstep(0.66, 0.7, t)); cmix(C, K.white, sstep(0.78, 0.82, t)); break;
            case 3: vane(s, t, C, K.wing, K.wingDk); cmul(C, 0.95 + 0.1 * t); break;
            case 4: vane(s, t, C, hex(0x968A7C), K.backDk, hex(0x5A5148)); cmix(C, hex(0x4E3B2C), sstep(0.32, 0.1, Math.abs(s - 0.5)) * 0.65); break;
            case 5: vane(s, t, C, hex(0x8F8C87), K.tailW); cmix(C, K.tailW, sstep(0.6, 0.9, Math.abs(s - 0.5) * 2) + sstep(0.85, 1, t)); break;
            case 6: cset(C, K.black); break;
            default: vane(s, t, C, K.back, K.backDk);
          }
        },
        babyPaint: downFeather(hex(0x5A4630), hex(0xD9C060)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, col: 0xD6C12E, babyCol: 0x3E3833, keys: [
          [0, 0.377, 0.2, 0.013, 0.01, 0.009, 2.5],
          [0, 0.37, 0.222, 0.0135, 0.0075, 0.0058, 3],
          [0, 0.362, 0.245, 0.0145, 0.0055, 0.0045, 3],
          [0, 0.357, 0.258, 0.013, 0.0045, 0.0038, 3],
        ] },
        { kind: 'sphere', bone: 'head', c: [0, 0.359, 0.262], r: 0.0055, s: [1.1, 0.5, 0.8], col: 0x2A2420 },
        // nostrils
        { kind: 'sphere', bone: 'head', c: [0.0055, 0.3735, 0.217], r: 0.0016, s: [0.7, 0.6, 1.6], ws: 6, hs: 4, mirror: true, col: 0x3A3420, babyCol: 0x2A2420 },
        ...babyC(birdToes(foot, toes, 0xF08A2B, 'hpawL'), 0x6A5A44),
        ...babyC([birdWeb(foot, toes, 0xE87F25, 'hpawL')], 0x5E5040),
      ],
      accentRough: 0.45,
      modelSpec: { anim: { wing: WA.wing }, baby: { muzzle: 0.44, fluff: 0, wing: 0.2, eye: 1.0, neck: [0.5, 1.35] } },
      eyes: [{ bone: 'head', p: [0.02, 0.392, 0.183], r: 0.0045, dir: [0.92, 0.2, 0.2], col: 0x1A0F08 }],
      mouth: [0, 0.358, 0.258],
      anim: {
        type: 'bird', walk: 0.8, run: 2.2, stride: 0.26, strideMax: 1.6, duty: [0.6, 0.45], lift: 0.022, flex: 1.1,
        bob: 0.005, waddle: 0.09, yawSway: 0.06,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], eatPitch: 0.3, eatMax: 2.4, peck: 0.12, peckRate: 3, eatElev: [-45, -80, -85], eatY: 0.015,
        flyElev: [8, 4, -8], flyPitch: 0.05, floatDepth: 0, swimDrop: 0.18, swimEatPitch: 0.15,
        tail: 'tail', tailWag: 0.25, wing: W.wing, canFly: true, flyLegs: [-0.25, -0.9, 2.8], flyFlex: 1.6, jumpFlap: 0.6,
        paddleY: 0.4, paddleZ: 0.35, dabble: true,   // (round 19: it tips up to dabble)
        sleepNeck: [[0.95, 2.9], [0.1, 0.25], [0.3, 0.2]],
      },
      baby: { head: 1.6, muzzle: 0.58, eye: 1.12, neck: [0.6, 1.25], body: [1.1, 1.15, 0.85], leg: [0.8, 1.3], tail: 0.35, wing: 0.42, fluff: 0.006 },
      // duckling: yellow down with a dark brown cap, eye line and back with yellow spots
      babyPaint(P, C) {
        const yel = hex(0xEFD45E), brn = hex(0x4E3C24);
        if (P.part === 'leg') { cset(C, hex(0x5E5040)); return; }
        downPaint(C, P, yel, 0.12);
        if (P.part === 'body' || P.part === 'wcov') {
          const back = sstep(0.25, 0.55, P.ny) * (P.part === 'body' ? sstep(0.17, 0.12, P.z) : 1);
          const spot = sstep(0.022, 0.012, Math.hypot(Math.abs(P.x) - 0.05, P.z + 0.06)) + sstep(0.02, 0.01, Math.hypot(Math.abs(P.x) - 0.045, P.z - 0.04));
          cmix(C, brn, back * (1 - Math.min(1, spot)));
        }
        if (P.part === 'head') {
          cmix(C, brn, sstep(0.45, 0.75, P.ny));
          cmix(C, brn, sstep(0.006, 0.002, Math.abs(P.y - 0.388 + (P.z - 0.18) * 0.25)) * sstep(0.3, 0.6, Math.abs(P.nx)));
        }
        C.ro = 0.95; C.me = 0;
      },
    };
  };

  // ===== SWAN (mute swan) =====
  SPEC.swan = () => {
    const xL = 0.085;
    const K = { white: hex(0xE6E5DF), shade: hex(0xC4C7C4), cream: hex(0xE2DACB), black: hex(0x1A1A1A) };
    const W = stdWing({
      s: 2.35, sh: [0.1, 0.5, 0.16], prim: 1.05, wid: 1.05, tip: 0.45,
      folded: { roll: -14, yaw: 2, pitch: 2 }, foldedPos: [0.0, 0.012, -0.05],
      featherFold: { tert: [118, 106], sec: [108, 91], prim: [97, 88] },
      flap: { amp: 55, rate: 2.6, upFold: 0.3, twist: 10, glide: 3 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 1, pcov: 2 },
    });
    // the sculpted swan's wing (feather atlas blades, same bones), folded close over the back
    const WA = stdWing({
      s: 2.35, sh: [0.1, 0.5, 0.16], prim: 0.94, wid: 1.05, tip: 0.45, atlas: true,
      folded: { roll: -26, yaw: 5, pitch: 0.5 }, foldedPos: [-0.045, -0.035, -0.05],
      featherFold: { tert: [118, 106], sec: [108, 91], prim: [97, 88] },
      flap: { amp: 55, rate: 2.6, upFold: 0.3, twist: 10, glide: 3 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3 },
    });
    const toes = [{ a: -28, len: 0.11, r: 0.007 }, { a: 0, len: 0.13, r: 0.0075 }, { a: 28, len: 0.105, r: 0.007 }, { a: 180, len: 0.025, r: 0.005, back: true, lift: 0.01 }];
    const foot = [xL, 0.01, -0.06];
    const bill = (x, y, z) => {
      if (z < 0.425) return hex(0x151414);
      const tip = sstep(0.555, 0.57, z);
      return mixc(mixc(hex(0xE0662A), hex(0xC9542A), sstep(0.47, 0.55, z)), hex(0x1E1A18), tip);
    };
    return {
      size: { length: 1.3, height: 1.12, radius: 0.24, eyeHeight: 1.0 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'feather', tile: 0.05, amt: 0.1, bump: 0.3 },
      shell: { parts: ['body', 'head'], len: 0.01, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.36, 0.0],
        ['tail', 'hips', 0, 0.41, -0.4],
        ['neck', 'hips', 0, 0.45, 0.3],
        ['neck2', 'neck', 0, 0.6, 0.42],
        ['neck3', 'neck2', 0, 0.8, 0.375],
        ['head', 'neck3', 0, 0.97, 0.39],
        ['thighL', 'hips', xL - 0.01, 0.28, -0.08, 1],
        ['shinL', 'thighL', xL, 0.19, -0.03, 1],
        ['hmetaL', 'shinL', xL, 0.1, -0.08, 1],
        ['hpawL', 'hmetaL', xL, 0.01, -0.06, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'neck3', 'head'], blend: 0.05, segs: 16, cap0: 3, capLen0: 0.9, keys: [
          [0, 0.44, -0.52, 0.03, 0.02, 0.02],
          [0, 0.43, -0.46, 0.09, 0.05, 0.06],
          [0, 0.4, -0.36, 0.15, 0.1, 0.12],
          [0, 0.375, -0.2, 0.185, 0.14, 0.16],
          [0, 0.365, -0.02, 0.195, 0.155, 0.17],
          [0, 0.375, 0.14, 0.175, 0.15, 0.17],
          [0, 0.405, 0.25, 0.135, 0.135, 0.145],
          [0, 0.46, 0.33, 0.088, 0.088, 0.096],
          [0, 0.535, 0.395, 0.064, 0.064, 0.068],
          [0, 0.625, 0.43, 0.052, 0.052, 0.054],
          [0, 0.725, 0.418, 0.045, 0.045, 0.046],
          [0, 0.82, 0.38, 0.04, 0.04, 0.04],
          [0, 0.905, 0.357, 0.037, 0.037, 0.037],
          [0, 0.98, 0.375, 0.035, 0.035, 0.035],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.6, dtile: 0.35, keys: [
          [0, 1.0, 0.352, 0.031, 0.031, 0.031],
          [0, 1.018, 0.385, 0.037, 0.04, 0.035],
          [0, 1.016, 0.42, 0.034, 0.036, 0.031],
          [0, 0.998, 0.452, 0.025, 0.025, 0.023],
        ] },
        { name: 'leg', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.01, segs: 8, cap0: 2, cap1: 2, dkind: 'scale', dtile: 0.35, keys: [
          [xL, 0.21, -0.03, 0.035, 0.04, 0.04],
          [xL, 0.15, -0.055, 0.02, 0.022, 0.022],
          [xL, 0.1, -0.08, 0.012, 0.013, 0.013],
          [xL, 0.05, -0.07, 0.01, 0.011, 0.011],
          [xL, 0.015, -0.062, 0.011, 0.012, 0.012],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.03, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.09, 0.5, 0.16, 0.03, 0.016, 0.016],
          [0.3, 0.5, 0.155, 0.033, 0.014, 0.014],
          [0.53, 0.5, 0.15, 0.026, 0.011, 0.011],
          [0.7, 0.5, 0.145, 0.015, 0.007, 0.007],
        ] },
      ],
      paint(P, C) {
        const fine = noise(P.x * 300, P.y * 300, P.z * 300);
        switch (P.part) {
          case 'body': case 'wcov': cset(C, K.white); cmix(C, K.shade, sstep(-0.3, -0.9, P.ny) * 0.4); cmix(C, K.cream, sstep(0.85, 0.98, P.y) * 0.25); break;
          case 'head': {
            cset(C, K.white); cmix(C, K.cream, 0.3);
            // black lores between eye and bill
            // black lores: from the bill base back to the eye
            const ex = Math.abs(P.x) - 0.026, ey = P.y - 1.023, ez = P.z - 0.41;
            const lo = sstep(0.405, 0.43, P.z) * sstep(0.018, 0.008, Math.abs(ey + (P.z - 0.41) * 0.35)) + sstep(0.012, 0.007, Math.sqrt(ex * ex * 2 + ey * ey + ez * ez));
            cmix(C, K.black, lo);
            break;
          }
          case 'leg': cset(C, K.black); C.ro = 0.6; break;
        }
        if (P.part !== 'leg') { cmul(C, 0.95 + 0.08 * fine); C.ro = 0.86; }
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.85,
        list: md ? [
          ...WA.feathers,
          ...tailFan('tail', [0, 0.468, -0.47], 7, 0.13, 0.045, 14, 12, 5, { dx: 0.025, dz: 0.01, taper: 0.35, curl: 0.04 }),
        ] : [
          ...W.feathers,
          ...tailFan('tail', [0, 0.43, -0.44], 7, 0.15, 0.05, 30, 12, 3, { dx: 0.06, dz: 0.01, taper: 0.3, curl: 0.05 }),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          vane(s, t, C, K.white, K.shade, hex(0xE4E4E0));
          if (k === 0) cmix(C, hex(0xCFCFCB), sstep(0.5, 1, t) * 0.25);
        },
        babyPaint: downFeather(hex(0xA29B92), hex(0xBDB7AE)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, colFn: bill, babyCol: 0x3A3634, keys: [
          [0, 1.01, 0.415, 0.022, 0.026, 0.018, 2.4],
          [0, 0.995, 0.45, 0.02, 0.019, 0.013, 2.6],
          [0, 0.975, 0.5, 0.019, 0.014, 0.01, 2.8],
          [0, 0.957, 0.545, 0.017, 0.01, 0.008, 2.8],
          [0, 0.95, 0.565, 0.013, 0.007, 0.006, 2.5],
        ] },
        { kind: 'sphere', bone: 'head', c: [0, 1.027, 0.434], r: 0.021, s: [0.6, 0.85, 1.3], col: 0x161515, babyCol: 0x3A3634 },
        { kind: 'sphere', bone: 'head', c: [0.008, 0.997, 0.47], r: 0.0028, s: [0.6, 0.6, 1.8], ws: 6, hs: 4, mirror: true, col: 0x2A1A14, babyCol: 0x2A2624 },
        ...babyC(birdToes(foot, toes, 0x232323, 'hpawL'), 0x3A3634),
        ...babyC([birdWeb(foot, toes, 0x1D1D1D, 'hpawL')], 0x34302E),
      ],
      accentRough: 0.45,
      // the sculpted swan: the folded wing's blades tucked under the sculpted wing, asleep the neck laid back over the
      // body with the head resting on the back
      modelSpec: {
        anim: { wing: WA.wing, sleepNeck: [[-0.66, 0.12], [-1.03, -0.49], [0.01, -1.14], [-1.25, -0.85]] },
        // round 19: the re-sculpted swan's head is 1.2 times bigger (so its face reads), so the cygnet's head grows a
        // little less with it; a cygnet's neck is short and thick, not a long tube
        baby: { muzzle: 0.45, fluff: 0, wing: 0.04, eye: 1.0, head: 1.32, neck: [0.32, 1.6] },
      },
      eyes: [{ bone: 'head', p: [0.026, 1.023, 0.41], r: 0.0065, dir: [0.9, 0.2, 0.25], col: 0x120A06 }],
      mouth: [0, 0.95, 0.565],
      anim: {
        type: 'bird', walk: 0.9, run: 2.0, stride: 0.42, strideMax: 1.5, duty: [0.62, 0.48], lift: 0.04, flex: 1.0,
        bob: 0.008, waddle: 0.08, yawSway: 0.05,
        neck: ['neck', 'neck2', 'neck3', 'head'], neckDist: [0.38, 0.32, 0.2, 0.1], eatPitch: 0.2, eatMax: 2.6, peck: 0.05, peckRate: 1.5,
        eatElev: [-20, -60, -80, -75], drinkElev: [10, -30, -70, -70],
        flyElev: [12, 6, 2, -12], flyPitch: 0.06, floatDepth: 0, swimDrop: 0.33, swimEatPitch: 0.1,
        tail: 'tail', tailWag: 0.15, wing: W.wing, canFly: true, flyLegs: [-0.2, -1.2, 2.8], flyFlex: 1.6, jumpFlap: 0.5,
        paddleY: 0.25, paddleZ: 0.3, lookAmp: 0.6, lookDist: [0.3, 0.3, 0.2, 0.2],
        fl: { bias: 4, bob: 0.03, sweep: 8 }, dabble: true,   // (round 19: deep slow beats; it upends to feed)
        sleepNeck: [[0.2, 1.1], [1.6, 0.5], [0.5, 0.3], [0.3, 0.1]],
      },
      baby: { head: 1.55, muzzle: 0.6, eye: 1.1, neck: [0.55, 1.3], body: [1.12, 1.15, 0.85], leg: [0.8, 1.3], tail: 0.35, wing: 0.4, fluff: 0.012 },
      // cygnet: soft gray-brown down
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x3A3634)); return; }
        downPaint(C, P, hex(0xA8A198), 0.1);
        cmix(C, hex(0xC9C4BC), sstep(-0.3, -0.8, P.ny) * 0.6);
        C.ro = 0.95;
      },
    };
  };

  // ===== CHICKEN (Rhode Island Red hen) =====
  SPEC.chicken = () => {
    const xL = 0.042;
    const K = {
      rust: hex(0x8E3A17), rustHi: hex(0xA9522A), dark: hex(0x5E2410), gold: hex(0xB4602A), black: hex(0x1A1714), tailG: hex(0x1F2A1E),
      red: hex(0xC4241C), redDk: hex(0x96160F), leg: hex(0xE7B83A), beak: hex(0xE2B95A),
    };
    const W = stdWing({
      s: 0.92, sh: [0.06, 0.29, 0.05], prim: 0.85, wid: 1.15, tip: 0.5,
      folded: { roll: -38, yaw: 3, pitch: 8 }, foldedPos: [0.012, 0.0, -0.02],
      featherFold: { tert: [110, 102], sec: [104, 90], prim: [96, 88] },
      flap: { amp: 50, rate: 7, upFold: 0.3, twist: 10, glide: 3 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 2, pcov: 2 },
    });
    // the sculpted hen's wing (feather atlas blades, same bones)
    const WA = stdWing({
      s: 0.92, sh: [0.06, 0.29, 0.05], prim: 0.85, wid: 1.15, tip: 0.5, atlas: true,
      folded: { roll: -78, yaw: 0, pitch: 10 }, foldedPos: [0.022, 0.0, -0.02],
      featherFold: { tert: [110, 102], sec: [104, 90], prim: [96, 88] },
      flap: { amp: 50, rate: 7, upFold: 0.3, twist: 10, glide: 3 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 2, pcov: 3 },
    });
    // round 12: the rooster (his own sculpt, chickenm.json "look": "rooster"): the same wing with its tertials in the red
    // of the wing bow (cell 3; the green-black wing bar is cell 2), and his own tail: a steep tent of green-black tail
    // feathers (cell 4), two long sickles each side arching up, back and down (cell 5, blades bent in their own plane),
    // lesser sickles over the tail's sides (cell 7) and golden saddle hackles hanging from the saddle over the base of
    // the tail and the wing tips (cell 6). He stands taller (grownStance: body raised in front, neck upright, tail up).
    const ROOSTER = (md) => !!md && md.look === 'rooster';
    const WR = stdWing({
      s: 0.92, sh: [0.06, 0.29, 0.05], prim: 0.85, wid: 1.15, tip: 0.5, atlas: true,
      folded: { roll: -78, yaw: 0, pitch: 10 }, foldedPos: [0.022, 0.0, -0.02],
      featherFold: { tert: [110, 102], sec: [104, 90], prim: [96, 88] },
      flap: { amp: 50, rate: 7, upFold: 0.3, twist: 10, glide: 3 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 3, pcov: 3 },
    });
    const roosterTail = () => [
      ...[0, 1, 2, 3, 4, 5].map((i) => ({ bone: 'tail', mirror: true, base: [0.005 + i * 0.004, 0.312 - i * 0.006, -0.118 - i * 0.003], yaw: (86 + i * 4) * DEG, pitch: (64 - i * 6) * DEG, roll: (-42 - i * 6) * DEG, len: 0.165 - i * 0.009, wid: 0.044, curl: -0.1, cell: fcell(4) })),
      ...[0, 1, 2, 3].map((i) => ({ bone: 'tail', mirror: true, base: [0.012 + i * 0.006, 0.316 - i * 0.007, -0.104 - i * 0.006], yaw: (92 + i * 5) * DEG, pitch: (52 - i * 7) * DEG, roll: (-72 + i * 6) * DEG, len: 0.17 - i * 0.02, wid: 0.03, arc: -1.5 + i * 0.2, curl: 0.06, cell: fcell(7) })),
      ...[0, 1].map((i) => ({ bone: 'tail', mirror: true, base: [0.004 + i * 0.004, 0.32 - i * 0.004, -0.11 - i * 0.004], yaw: (91 + i * 4) * DEG, pitch: (66 - i * 6) * DEG, roll: (-84 + i * 4) * DEG, len: 0.28 - i * 0.04, wid: 0.032 - i * 0.002, arc: -2.4 + i * 0.2, curl: 0.05, cell: fcell(5) })),
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ bone: 'tail', mirror: true, base: [0.008 + i * 0.0032, 0.36 - i * 0.0012, -0.066 - i * 0.0075], yaw: (94 + i * 3.5) * DEG, pitch: (-4 - i * 1.8) * DEG, roll: (-20 - i * 2.5) * DEG, len: 0.1 + i * 0.005, wid: 0.023, curl: 0.5, cell: fcell(6) })),
    ];
    const toes = [{ a: -30, len: 0.045, r: 0.0045, claw: 0.008, clawCol: 0x8A6A3A }, { a: 0, len: 0.055, r: 0.005, claw: 0.009, clawCol: 0x8A6A3A }, { a: 30, len: 0.043, r: 0.0045, claw: 0.008, clawCol: 0x8A6A3A }, { a: 180, len: 0.025, r: 0.004, lift: 0.004, claw: 0.007, clawCol: 0x8A6A3A }];
    const foot = [xL, 0.007, 0.004];
    const comb = [[0.105, 0.43], [0.112, 0.452], [0.12, 0.442], [0.127, 0.466], [0.135, 0.448], [0.142, 0.472], [0.15, 0.452], [0.157, 0.466], [0.163, 0.446], [0.17, 0.452], [0.172, 0.432]].map((p) => [0, p[1], p[0]]);
    return {
      size: { length: 0.45, height: 0.48, radius: 0.1, eyeHeight: 0.4 },
      tex: [256, 256], rough: 0.88,
      detail: { kind: 'feather', tile: 0.032, amt: 0.12, bump: 0.28 },
      shell: { parts: ['body', 'head', 'drum'], len: 0.005, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.24, 0.0],
        ['tail', 'hips', 0, 0.29, -0.12],
        ['neck', 'hips', 0, 0.29, 0.085],
        ['neck2', 'neck', 0, 0.35, 0.11],
        ['head', 'neck2', 0, 0.4, 0.125],
        ['comb', 'head', 0, 0.42, 0.15],
        ['thighL', 'hips', xL - 0.005, 0.215, -0.01, 1],
        ['shinL', 'thighL', xL, 0.165, 0.03, 1],
        ['hmetaL', 'shinL', xL, 0.1, -0.008, 1],
        ['hpawL', 'hmetaL', xL, 0.007, 0.004, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'head'], blend: 0.025, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.305, -0.16, 0.025, 0.02, 0.02],
          [0, 0.29, -0.13, 0.058, 0.05, 0.058],
          [0, 0.262, -0.07, 0.085, 0.075, 0.088],
          [0, 0.248, -0.005, 0.09, 0.08, 0.098],
          [0, 0.255, 0.05, 0.083, 0.078, 0.094],
          [0, 0.28, 0.088, 0.063, 0.064, 0.075],
          [0, 0.32, 0.108, 0.046, 0.048, 0.05],
          [0, 0.36, 0.118, 0.035, 0.036, 0.036],
          [0, 0.395, 0.124, 0.028, 0.028, 0.028],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, dtile: 0.3, keys: [
          [0, 0.405, 0.1, 0.022, 0.022, 0.022],
          [0, 0.412, 0.125, 0.029, 0.03, 0.027],
          [0, 0.408, 0.148, 0.025, 0.025, 0.022],
          [0, 0.401, 0.165, 0.016, 0.016, 0.015],
        ] },
        { name: 'drum', mirror: true, bones: ['thighL', 'shinL'], blend: 0.01, segs: 10, cap1: 2, keys: [
          [xL - 0.004, 0.2, 0.01, 0.028, 0.03, 0.03],
          [xL, 0.16, 0.025, 0.026, 0.028, 0.028],
          [xL, 0.125, 0.012, 0.018, 0.018, 0.018],
        ] },
        { name: 'leg', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.006, segs: 8, cap1: 2, dkind: 'scale', dtile: 0.35, keys: [
          [xL, 0.13, 0.01, 0.009, 0.01, 0.01],
          [xL, 0.1, -0.008, 0.0068, 0.0072, 0.0072],
          [xL, 0.05, -0.003, 0.0062, 0.0066, 0.0066],
          [xL, 0.012, 0.003, 0.0065, 0.007, 0.007],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.012, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.055, 0.29, 0.05, 0.014, 0.008, 0.008],
          [0.13, 0.29, 0.048, 0.015, 0.007, 0.007],
          [0.22, 0.29, 0.046, 0.011, 0.005, 0.005],
          [0.29, 0.29, 0.044, 0.006, 0.003, 0.003],
        ] },
      ],
      paint(P, C) {
        const fine = noise(P.x * 450, P.y * 450, P.z * 450);
        switch (P.part) {
          case 'body': case 'drum': case 'wcov': {
            cset(C, K.rust);
            cmix(C, K.dark, sstep(0.4, 0.9, P.ny) * 0.55);
            cmix(C, K.rustHi, sstep(-0.1, -0.7, P.ny) * 0.35);
            // golden hackles on the neck with dark feather shafts
            const hk = sstep(0.3, 0.34, P.y);
            cmix(C, K.gold, hk * 0.7);
            cmix(C, K.dark, hk * sstep(0.55, 0.8, noise(P.cx * 120, P.cy * 120, P.y * 40)) * 0.5);
            // scalloped feather edges
            const sc = cells(P.x * 70, P.y * 70, P.z * 70);
            cmix(C, K.dark, sstep(0.55, 0.8, sc) * 0.35);
            cmix(C, K.black, sstep(-0.13, -0.16, P.z) * sstep(0.27, 0.3, P.y) * 0.6);
            break;
          }
          case 'head': {
            cset(C, K.rustHi);
            // bare red face around the eye and the earlobe
            const ex = Math.abs(P.x) - 0.024, ey = P.y - 0.413, ez = P.z - 0.137;
            cmix(C, K.red, sstep(0.017, 0.011, Math.sqrt(ex * ex * 1.5 + ey * ey + ez * ez)));
            const lx = ey + 0.012, lz = P.z - 0.122;
            cmix(C, K.red, sstep(0.009, 0.006, Math.sqrt(lx * lx + lz * lz)) * sstep(0.3, 0.7, Math.abs(P.nx)));
            cmix(C, K.red, sstep(0.152, 0.16, P.z) * 0.8);
            break;
          }
          case 'leg': cset(C, K.leg); C.ro = 0.55; break;
        }
        if (P.part !== 'leg') { cmul(C, 0.9 + 0.18 * fine); C.ro = 0.88; }
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: ROOSTER(md) ? 0.62 : 0.85,
        list: ROOSTER(md) ? [...WR.feathers, ...roosterTail()] : md ? [
          ...WA.feathers,
          // tail: a steep tent of black feathers, black-and-red coverts over it, pointed red saddle feathers at its base
          ...[0, 1, 2, 3, 4, 5].map((i) => ({ bone: 'tail', mirror: true, base: [0.006 + i * 0.0042, 0.305 - i * 0.006, -0.118 - i * 0.003], yaw: (84 + i * 4) * DEG, pitch: (56 - i * 6) * DEG, roll: (-38 - i * 6) * DEG, len: 0.145 - i * 0.008, wid: 0.044, curl: -0.12, cell: fcell(4) })),
          ...[0, 1, 2, 3].map((i) => ({ bone: 'tail', mirror: true, base: [0.01 + i * 0.006, 0.31 - i * 0.006, -0.1 - i * 0.008], yaw: (88 + i * 3) * DEG, pitch: (42 - i * 7) * DEG, roll: (-48 - i * 4) * DEG, len: 0.09, wid: 0.042, curl: -0.08, cell: fcell(5) })),
          ...[0, 1, 2, 3].map((i) => ({ bone: 'tail', mirror: true, base: [0.016 + i * 0.008, 0.318 - i * 0.008, -0.074 - i * 0.01], yaw: (92 + i * 4) * DEG, pitch: (16 - i * 4) * DEG, roll: (-34 - i * 5) * DEG, len: 0.072, wid: 0.032, curl: 0.06, cell: fcell(6) })),
        ] : [
          ...W.feathers,
          // tail: steep tent of dark feathers
          ...[0, 1, 2, 3].map((i) => ({ bone: 'tail', mirror: true, base: [0.012 + i * 0.004, 0.3 - i * 0.008, -0.12 - i * 0.004], yaw: (90 - 8 + i * 3) * DEG, pitch: (52 - i * 9) * DEG, roll: (-48 - i * 6) * DEG, len: 0.15 - i * 0.012, wid: 0.045, curl: -0.18, tip: 0.45, cell: fcell(i < 2 ? 4 : 5) })),
          ...[0, 1].map((i) => ({ bone: 'tail', mirror: true, base: [0.02, 0.29, -0.09 - i * 0.015], yaw: (88) * DEG, pitch: (35 - i * 8) * DEG, roll: -55 * DEG, len: 0.11, wid: 0.05, curl: -0.1, tip: 0.5, cell: fcell(6) })),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          switch (k) {
            case 0: vane(s, t, C, K.rust, K.dark, K.dark); cmix(C, K.black, sstep(0.5, 0.95, t) * sstep(0.2, 0.6, Math.abs(s - 0.5) * 2 + (s < 0.5 ? 0.4 : 0))); break;
            case 1: vane(s, t, C, K.rust, K.dark, K.dark); cmix(C, K.black, sstep(0.6, 0.95, t) * 0.6); break;
            case 2: vane(s, t, C, K.rust, K.dark, K.dark); cmix(C, K.rustHi, sstep(0.6, 0.95, t) * 0.25); break;
            case 4: vane(s, t, C, K.black, K.tailG, hex(0x2A2A22)); cmix(C, K.dark, sstep(0.35, 0.0, t) * 0.8); break;
            case 5: vane(s, t, C, K.tailG, K.black); cmix(C, K.rust, sstep(0.3, 0.0, t) * 0.6); break;
            case 6: vane(s, t, C, K.rust, K.dark, K.dark); cmix(C, K.black, sstep(0.75, 1, t) * 0.7); break;
            default: vane(s, t, C, K.rust, K.dark);
          }
        },
        babyPaint: downFeather(hex(0xEFD26A), hex(0xF8E7A0)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0xE0B35A, babyCol: 0xE8B87A, keys: [
          [0, 0.403, 0.158, 0.009, 0.009, 0.007],
          [0, 0.401, 0.172, 0.0065, 0.007, 0.004],
          [0, 0.396, 0.184, 0.0035, 0.0042, 0.0025],
          [0, 0.39, 0.19, 0.0012, 0.0014, 0.001],
        ] },
        { kind: 'fan', bone: 'comb', c: [0, 0.445, 0.14], outline: comb, thick: 0.007, n: [1, 0, 0], col: 0xC8261C },
        { kind: 'sphere', bone: 'comb', c: [0.006, 0.381, 0.158], r: 0.011, s: [0.55, 1.35, 0.8], mirror: true, col: 0xBE2018 },
        ...babyC(birdToes(foot, toes, 0xE4B23A, 'hpawL'), 0xE8B87A),
      ],
      accentRough: 0.55,
      modelSpec: (md) => ({ anim: Object.assign({ wing: WA.wing }, ROOSTER(md) ? { grownStance: { pitch: -0.14, elev: [84, 80, -3], tail: 0.12 } } : null), baby: { muzzle: 0.42, fluff: 0, wing: 0.12, eye: 1.0 } }),
      eyes: [{ bone: 'head', p: [0.024, 0.415, 0.138], r: 0.0058, dir: [0.92, 0.15, 0.3], iris: 0xD48A26, irisR: 0.8, pupilR: 0.45, babyIris: 0x1E140E }],
      mouth: [0, 0.392, 0.188],
      anim: {
        type: 'bird', walk: 0.9, run: 2.6, stride: 0.22, strideMax: 1.8, duty: [0.6, 0.42], lift: 0.03, flex: 1.3,
        bob: 0.006, waddle: 0.04, yawSway: 0.04, headBob: 1.0,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], eatPitch: 0.45, eatMax: 2.4, peck: 0.25, peckRate: 2.5, eatElev: [-40, -75, -85], eatY: 0.025,
        tail: 'tail', tailWag: 0.2, wing: W.wing, canFly: false, jumpFlap: 0.75, runPitch: 0.15,
        lookPeriod: 1.6, lookRate: 9, lookAmp: 0.9, scratch: true,   // (round 19: scratches the ground for food)
        sleepNeck: [[0.95, 2.8], [0.1, 0.3], [0.35, 0.2]],
      },
      baby: { head: 1.6, muzzle: 0.6, eye: 1.12, neck: [0.6, 1.25], body: [1.12, 1.15, 0.92], leg: [0.8, 1.25], tail: 0.2, wing: 0.4, fluff: 0.008, roles: { comb: 'horn' } },
      // chick: pale yellow down all over
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0xE8B87A)); C.ro = 0.6; return; }
        downPaint(C, P, hex(0xF3DA74), 0.1);
        cmix(C, hex(0xFAEBA8), sstep(-0.3, -0.8, P.ny) * 0.4);
        C.ro = 0.95;
      },
    };
  };

  // ===== OWL (great horned owl), built upright =====
  SPEC.owl = () => {
    const xL = 0.05;
    const K = {
      base: hex(0x7E6249), dark: hex(0x33261C), light: hex(0xC2AD8E), buff: hex(0xB89C78), white: hex(0xEDE6D8),
      disc: hex(0xA8784C), rim: hex(0x22190F), tuft: hex(0x3A2B1F), gray: hex(0x8C8378), toe: hex(0xCDB894),
    };
    const W = stdWing({
      s: 1.25, sh: [0.07, 0.35, -0.035], prim: 0.95, wid: 1.45, tip: 0.6, secTip: 0.5, primTipWid: 1.2,
      folded: { roll: -6, yaw: 7, pitch: -76 }, foldedPos: [-0.014, 0.0, -0.028],
      featherFold: { tert: [108, 100], sec: [102, 92], prim: [96, 90] },
      flap: { amp: 68, rate: 2.2, upFold: 0.25, twist: 8, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 2, pcov: 2 },
    });
    // the sculpted owl's wing (feather atlas blades, same bones), hanging close along the back
    const WA = stdWing({
      s: 1.25, sh: [0.07, 0.35, -0.035], prim: 0.95, wid: 1.45, tip: 0.6, secTip: 0.5, primTipWid: 1.2, atlas: true,
      folded: { roll: -6, yaw: -24, pitch: -76 }, foldedPos: [0.012, 0.0, -0.02],
      featherFold: { tert: [108, 100], sec: [102, 92], prim: [96, 90] },
      flap: { amp: 68, rate: 2.2, upFold: 0.25, twist: 8, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3 },
    });
    const toes = [{ a: -22, len: 0.03, r: 0.0085, claw: 0.022 }, { a: 18, len: 0.032, r: 0.0085, claw: 0.022 }, { a: 165, len: 0.022, r: 0.008, lift: 0.004, claw: 0.02 }, { a: -150, len: 0.02, r: 0.008, lift: 0.004, claw: 0.018 }];
    const foot = [xL, 0.009, 0.02];
    const mottle = (P, C) => {
      const m = cells(P.x * 38, P.y * 38, P.z * 38), n = fbm(P.x * 90, P.y * 90, P.z * 90, 3);
      cmix(C, K.dark, sstep(0.5, 0.25, m) * 0.6 * sstep(0.35, 0.6, n));
      cmix(C, K.light, sstep(0.55, 0.85, n) * 0.4);
    };
    return {
      size: { length: 0.45, height: 0.56, radius: 0.13, eyeHeight: 0.46 },
      tex: [256, 256], rough: 0.9,
      detail: { kind: 'feather', tile: 0.04, amt: 0.05, bump: 0.15 },
      shell: { parts: ['body', 'head'], len: 0.01, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.18, 0.0],
        ['tail', 'hips', 0, 0.13, -0.075],
        ['neck', 'hips', 0, 0.37, 0.0],
        ['head', 'neck', 0, 0.42, 0.005],
        ['earL', 'head', 0.04, 0.505, 0.008, 1],
        ['thighL', 'hips', xL - 0.01, 0.14, 0.005, 1],
        ['shinL', 'thighL', xL, 0.095, 0.035, 1],
        ['hmetaL', 'shinL', xL, 0.065, 0.005, 1],
        ['hpawL', 'hmetaL', xL, 0.009, 0.02, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck'], blend: 0.04, segs: 14, cap0: 3, capLen0: 0.7, keys: [
          [0, 0.07, -0.035, 0.035, 0.03, 0.03],
          [0, 0.1, -0.025, 0.08, 0.065, 0.08],
          [0, 0.16, -0.012, 0.102, 0.08, 0.1],
          [0, 0.24, -0.004, 0.108, 0.082, 0.102],
          [0, 0.31, 0.0, 0.1, 0.078, 0.09],
          [0, 0.37, 0.002, 0.082, 0.07, 0.072],
          [0, 0.41, 0.002, 0.07, 0.064, 0.064],
        ] },
        { name: 'head', bones: ['head'], segs: 16, cap0: 3, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.395, 0.0, 0.06, 0.055, 0.055, 2.2],
          [0, 0.425, 0.003, 0.08, 0.07, 0.066, 2.4],
          [0, 0.46, 0.005, 0.083, 0.07, 0.062, 2.5],
          [0, 0.495, 0.004, 0.07, 0.06, 0.05, 2.4],
          [0, 0.515, 0.0, 0.045, 0.04, 0.035, 2.2],
        ] },
        { name: 'tuft', mirror: true, bones: ['earL'], segs: 6, sub: 2, keys: [
          [0.035, 0.5, 0.01, 0.014, 0.008, 0.006],
          [0.045, 0.525, 0.006, 0.012, 0.006, 0.005],
          [0.056, 0.55, 0.0, 0.007, 0.004, 0.003],
          [0.062, 0.565, -0.004, 0.001, 0.001, 0.001],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.01, segs: 8, cap1: 2, keys: [
          [xL - 0.01, 0.135, 0.005, 0.03, 0.03, 0.03],
          [xL, 0.1, 0.03, 0.026, 0.026, 0.026],
          [xL, 0.065, 0.008, 0.018, 0.018, 0.018],
          [xL, 0.035, 0.012, 0.015, 0.015, 0.015],
          [xL, 0.012, 0.02, 0.014, 0.012, 0.014],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.015, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.065, 0.35, -0.035, 0.02, 0.012, 0.012],
          [0.17, 0.35, -0.037, 0.022, 0.011, 0.011],
          [0.3, 0.35, -0.04, 0.017, 0.008, 0.008],
          [0.38, 0.35, -0.042, 0.009, 0.005, 0.005],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': {
            cset(C, K.base);
            mottle(P, C);
            // buff breast with fine dark bars, a band of dark streaks under a small white bib
            const fr = sstep(-0.1, 0.5, P.nz);
            const bar = sstep(0.62, 0.9, Math.sin(P.y * 430 + noise(P.x * 70, P.y * 50, 1) * 3.5) * 0.5 + 0.5);
            const streak = sstep(0.6, 0.85, noise(P.x * 160, P.y * 30, 4.2)) * sstep(0.26, 0.31, P.y) * sstep(0.36, 0.33, P.y);
            cmix(C, K.buff, fr * 0.85);
            cmix(C, K.dark, fr * (bar * 0.5 + streak * 0.6));
            const bx = P.x / 0.042, by = (P.y - 0.378) / 0.02;
            cmix(C, K.white, fr * sstep(1.0, 0.6, bx * bx + by * by) * 0.75);
            break;
          }
          case 'head': {
            cset(C, K.base);
            mottle(P, C);
            // facial disc: rufous ovals around each eye, black rim, white brows and chin
            const fz = sstep(0.0, 0.55, P.nz);
            const dx = Math.abs(P.x) - 0.032, dy = P.y - 0.462, dd = Math.sqrt(dx * dx * 1.1 + dy * dy * 0.9);
            cmix(C, K.disc, fz * sstep(0.05, 0.04, dd));
            cmix(C, K.rim, fz * sstep(0.042, 0.048, dd) * sstep(0.058, 0.05, dd) * sstep(0.3, 0.6, Math.abs(P.nx) + 0.2));
            cmix(C, K.white, fz * sstep(0.008, 0.002, Math.abs(P.y - 0.49 + Math.abs(P.x) * 0.25)) * sstep(0.04, 0.015, Math.abs(P.x)) );
            cmix(C, K.white, fz * sstep(0.425, 0.415, P.y) * sstep(0.03, 0.01, Math.abs(P.x)));
            cmix(C, K.gray, sstep(0.3, 0.9, P.ny) * 0.25);
            break;
          }
          case 'tuft': cset(C, K.tuft); cmix(C, K.base, sstep(0.0, 0.6, P.nz) * 0.3); break;
          case 'leg': cset(C, K.toe); cmix(C, K.light, 0.3); break;
          case 'wcov': cset(C, K.base); mottle(P, C); break;
        }
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        cmul(C, 0.92 + 0.14 * fine);
        C.ro = 0.9;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.9,
        list: md ? [
          ...WA.feathers,
          ...tailFan('tail', [0, 0.14, -0.076], 9, 0.155, 0.052, 20, -58, 5, { dx: 0.04, dz: 0.005, taper: 0.12, curl: 0.04 }),
        ] : [
          ...W.feathers,
          ...tailFan('tail', [0, 0.14, -0.078], 7, 0.155, 0.05, 18, -58, 3, { dx: 0.035, dz: 0.005, taper: 0.12, curl: 0.04, tip: 0.5 }),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          const bar = sstep(0.4, 0.75, Math.sin(t * (k === 3 ? 34 : 40) + s * 1.2) * 0.5 + 0.5);
          switch (k) {
            case 0: vane(s, t, C, K.buff, K.base, K.dark); cmix(C, K.dark, bar * 0.75); cmix(C, K.base, sstep(0.0, 0.3, 1 - t) * 0.3); break;
            case 1: vane(s, t, C, K.base, K.buff, K.dark); cmix(C, K.dark, bar * 0.6); break;
            case 3: vane(s, t, C, K.buff, K.base, K.dark); cmix(C, K.dark, bar * 0.7); break;
            default: { vane(s, t, C, K.base, K.light, K.dark); const m = cells(s * 4, t * 6, k); cmix(C, K.dark, sstep(0.45, 0.2, m) * 0.6); cmix(C, K.light, sstep(0.75, 0.95, m) * 0.5); }
          }
        },
        babyPaint: downFeather(hex(0xE2DCD0), hex(0xF2EEE6), hex(0x8E867C)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.5, col: 0x2E2B28, keys: [
          [0, 0.452, 0.06, 0.008, 0.007, 0.008],
          [0, 0.445, 0.07, 0.007, 0.006, 0.007],
          [0, 0.435, 0.075, 0.005, 0.004, 0.005],
          [0, 0.426, 0.073, 0.002, 0.002, 0.002],
        ] },
        ...birdToes(foot, toes, 0xCDB894, 'hpawL'),
      ],
      accentRough: 0.5,
      modelSpec: { anim: { wing: WA.wing }, baby: { fluff: 0, wing: 0.25, eye: 1.0 } },
      eyes: [{ bone: 'head', p: [0.032, 0.464, 0.054], r: 0.0145, dir: [0.28, 0.04, 1], iris: 0xF0A51C, irisR: 0.9, pupilR: 0.42, rim: 0x2A1A0A }],
      mouth: [0, 0.432, 0.074],
      anim: {
        type: 'bird', walk: 0.7, run: 1.8, stride: 0.2, strideMax: 1.6, duty: [0.62, 0.48], lift: 0.025, flex: 1.1,
        bob: 0.006, waddle: 0.11, yawSway: 0.07,
        neck: ['neck', 'head'], neckDist: [0.5, 0.5], eatPitch: 1.1, eatDrop: 0.07, eatMax: 2.2, peck: 0.12, peckRate: 1.5, eatElev: [-70, -90], eatY: 0.03,
        flyElev: [10, -6], flyPitch: 1.05, flyBob: 0.02,
        tail: 'tail', tailWag: 0.1, wing: W.wing, canFly: true, flyLegs: [-0.2, -0.9, 1.6], flyFlex: 1.0, jumpFlap: 0.6, flyTail: 0.1,
        lookPeriod: 4.2, lookRate: 4, lookAmp: 1.6, lookDist: [0.25, 0.75],
        sleepNeck: [[0.25, 0], [0.2, 0]], sitDrop: 0.25, sleepTail: 0.45,
        // round 19: slow, deep, buoyant beats with short glides; it lands with its body upright (the game doesn't tip an
        // owl's body by its sink rate: noVyPitch)
        fstyle: 'owl', noVyPitch: true, landPitch: -0.3,
      },
      baby: { head: 1.3, muzzle: 0.75, eye: 1.05, ear: 0.35, body: [1.15, 1.08, 1.05], leg: [0.8, 1.2], tail: 0.3, wing: 0.5, fluff: 0.012 },
      // owlet: white fluffy down with faint gray barring, pale facial disc
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0xE8E2D6)); return; }
        const bar = sstep(0.55, 0.85, Math.sin(P.y * 220 + noise(P.x * 60, P.z * 60, 2) * 3) * 0.5 + 0.5);
        downPaint(C, P, hex(0xEAE4D8), 0.1);
        cmix(C, hex(0x9C948A), bar * 0.3);
        if (P.part === 'head') { const dx = Math.abs(P.x) - 0.032, dy = P.y - 0.462; cmix(C, hex(0xD8C8B0), sstep(0.0, 0.55, P.nz) * sstep(0.05, 0.035, Math.sqrt(dx * dx + dy * dy)) * 0.8); }
        C.ro = 0.95;
      },
    };
  };

  // ===== PARROT (scarlet macaw) =====
  SPEC.parrot = () => {
    const xL = 0.038;
    const K = {
      red: hex(0xB80E24), redDk: hex(0x8C0A1C), yellow: hex(0xF2C12E), green: hex(0x4C8F3A), blue: hex(0x1F5BBE), blueDk: hex(0x173D86),
      face: hex(0xF2ECE6), line: hex(0xB42232), foot: hex(0x4A4440),
    };
    const W = stdWing({
      s: 0.98, sh: [0.058, 0.245, 0.05], prim: 1.2, wid: 1.3, tip: 0.3,
      folded: { roll: -52, yaw: 3, pitch: -10 }, foldedPos: [0.014, 0.0, -0.016],
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 58, rate: 6.5, upFold: 0.35, twist: 12, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 7, tert: 2, pcov: 1 },
    });
    // the sculpted macaw's wing (feather atlas blades, same bones): red lesser coverts along the leading edge
    const WA = stdWing({
      s: 0.98, sh: [0.058, 0.245, 0.05], prim: 1.2, wid: 1.3, tip: 0.3, atlas: true,
      folded: { roll: -58, yaw: 3, pitch: -10 }, foldedPos: [0.018, 0.0, -0.016],
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 58, rate: 6.5, upFold: 0.35, twist: 12, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 7, tert: 2, pcov: 1, mcov: 3 },
    });
    const toes = [{ a: -18, len: 0.035, r: 0.0055, claw: 0.01 }, { a: 18, len: 0.037, r: 0.0055, claw: 0.01 }, { a: 160, len: 0.03, r: 0.0052, lift: 0.003, claw: 0.009 }, { a: -165, len: 0.028, r: 0.0052, lift: 0.003, claw: 0.009 }];
    const foot = [xL, 0.006, 0.012];
    const upperBeak = (x, y, z) => mixc(hex(0xEDE3D2), hex(0x2A2522), sstep(0.355, 0.335, y) * 0.9 + sstep(0.16, 0.14, z) * 0.0);
    return {
      size: { length: 0.85, height: 0.44, radius: 0.12, eyeHeight: 0.4 },
      tex: [256, 256], rough: 0.75,
      detail: { kind: 'feather', tile: 0.03, amt: 0.08, bump: 0.2 },
      shell: { parts: ['body', 'head'], len: 0.005, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.17, 0.0],
        ['tail', 'hips', 0, 0.2, -0.12],
        ['neck', 'hips', 0, 0.26, 0.085],
        ['head', 'neck', 0, 0.355, 0.105],
        ['thighL', 'hips', xL - 0.005, 0.135, 0.0, 1],
        ['shinL', 'thighL', xL, 0.095, 0.03, 1],
        ['hmetaL', 'shinL', xL, 0.06, 0.0, 1],
        ['hpawL', 'hmetaL', xL, 0.006, 0.012, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'head'], blend: 0.025, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.215, -0.165, 0.022, 0.016, 0.016],
          [0, 0.208, -0.125, 0.048, 0.04, 0.042],
          [0, 0.19, -0.06, 0.068, 0.062, 0.068],
          [0, 0.186, 0.005, 0.074, 0.068, 0.078],
          [0, 0.207, 0.06, 0.07, 0.066, 0.074],
          [0, 0.25, 0.09, 0.06, 0.058, 0.062],
          [0, 0.3, 0.1, 0.052, 0.052, 0.054],
          [0, 0.345, 0.105, 0.048, 0.048, 0.046],
          [0, 0.385, 0.1, 0.042, 0.042, 0.04],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, dtile: 0.35, keys: [
          [0, 0.375, 0.068, 0.036, 0.036, 0.036],
          [0, 0.393, 0.1, 0.05, 0.051, 0.044],
          [0, 0.393, 0.126, 0.047, 0.048, 0.041],
          [0, 0.386, 0.143, 0.034, 0.034, 0.03],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.008, segs: 8, cap1: 2, keys: [
          [xL - 0.005, 0.13, 0.005, 0.02, 0.02, 0.02],
          [xL, 0.095, 0.028, 0.016, 0.016, 0.016],
          [xL, 0.06, 0.002, 0.009, 0.009, 0.009],
          [xL, 0.03, 0.006, 0.0075, 0.0075, 0.0075],
          [xL, 0.009, 0.012, 0.0085, 0.008, 0.0085],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.012, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.048, 0.24, 0.05, 0.014, 0.008, 0.008],
          [0.13, 0.24, 0.048, 0.015, 0.007, 0.007],
          [0.22, 0.24, 0.046, 0.011, 0.005, 0.005],
          [0.28, 0.24, 0.044, 0.006, 0.003, 0.003],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': case 'wcov': cset(C, K.red); cmix(C, K.redDk, sstep(-0.2, -0.8, P.ny) * 0.3); cmix(C, K.blue, sstep(-0.13, -0.16, P.z) * 0.8); break;
          case 'head': {
            cset(C, K.red);
            // bare pale face patch from the beak back past the eye, with thin red feather lines
            const fx = Math.abs(P.x), face = sstep(0.095, 0.11, P.z) * sstep(0.008, 0.02, fx) * sstep(0.412, 0.4, P.y) * sstep(0.355, 0.366, P.y);
            cmix(C, K.face, face);
            cmix(C, K.line, face * sstep(0.75, 0.95, Math.sin(P.y * 900) * 0.5 + 0.5) * sstep(0.12, 0.13, P.z) * 0.8);
            break;
          }
          case 'leg': cset(C, K.foot); cmix(C, K.red, sstep(0.08, 0.11, P.y)); break;
        }
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        cmul(C, 0.93 + 0.12 * fine);
        C.ro = 0.72;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.65,
        list: md ? [
          ...WA.feathers,
          // long tail: red central feathers tipped blue, blue outer ones, light blue coverts over the base
          ...tailFan('tail', [0, 0.205, -0.124], 8, 0.47, 0.04, 11, -10, (i, u) => (Math.abs(u) < 0.45 ? 4 : 5), { dx: 0.014, dz: 0.004, taper: 0.45, curl: 0.03, droop: 3 }),
          ...tailFan('tail', [0, 0.215, -0.108], 5, 0.12, 0.046, 22, 6, 6, { dx: 0.022, taper: 0.2, curl: 0.04 }),
        ] : [
          ...W.feathers,
          ...tailFan('tail', [0, 0.205, -0.125], 6, 0.46, 0.034, 9, -10, (i, u) => (Math.abs(u) < 0.5 ? 4 : 5), { dx: 0.012, dz: 0.004, taper: 0.45, curl: 0.03, tip: 0.6, droop: 3 }),
          ...tailFan('tail', [0, 0.214, -0.11], 4, 0.12, 0.04, 20, 6, 6, { dx: 0.02, taper: 0.2, curl: 0.04 }),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          switch (k) {
            case 0: vane(s, t, C, K.blue, K.blueDk, K.blueDk); cmix(C, K.blueDk, sstep(0.6, 1, t) * 0.4); break;
            case 1: vane(s, t, C, K.blue, K.blueDk); break;
            case 2: vane(s, t, C, K.yellow, hex(0xD9A21E)); cmix(C, K.green, sstep(0.5, 0.85, t)); cmix(C, K.blue, sstep(0.9, 1, t) * 0.6); break;
            case 7: vane(s, t, C, K.red, K.redDk); cmix(C, K.yellow, sstep(0.45, 0.8, t)); break;
            case 3: vane(s, t, C, K.red, K.redDk); break;
            case 4: vane(s, t, C, K.red, K.redDk, K.redDk); cmix(C, K.blue, sstep(0.7, 0.9, t)); break;
            case 5: vane(s, t, C, K.blue, K.blueDk); cmix(C, K.red, sstep(0.35, 0.0, t) * 0.7); break;
            case 6: vane(s, t, C, K.red, K.redDk); break;
            default: vane(s, t, C, K.red, K.redDk);
          }
        },
        babyPaint(u, t, C) {
          const k = Math.floor(u * FNC);
          downFeather(hex(0xD6C4C0), hex(0xE8DCD8))(u, t, C);
          if (k === 0 || k === 1 || k === 5) cmix(C, hex(0x3A62B0), sstep(0.5, 0.9, t) * 0.6);
          else cmix(C, hex(0xC8303A), sstep(0.5, 0.9, t) * 0.5);
        },
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, colFn: upperBeak, babyCol: 0xE2D8CA, keys: [
          [0, 0.395, 0.135, 0.02, 0.022, 0.018],
          [0, 0.393, 0.155, 0.018, 0.021, 0.016],
          [0, 0.383, 0.175, 0.014, 0.016, 0.012],
          [0, 0.364, 0.188, 0.01, 0.011, 0.009],
          [0, 0.343, 0.186, 0.006, 0.006, 0.006],
          [0, 0.33, 0.176, 0.002, 0.002, 0.002],
        ] },
        { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, capLen1: 0.5, col: 0x1E1B1A, babyCol: 0x8C8078, keys: [
          [0, 0.364, 0.13, 0.017, 0.014, 0.014],
          [0, 0.358, 0.15, 0.015, 0.012, 0.012],
          [0, 0.352, 0.165, 0.01, 0.008, 0.008],
          [0, 0.35, 0.172, 0.004, 0.004, 0.004],
        ] },
        ...birdToes(foot, toes, 0x4A4440, 'hpawL'),
      ],
      accentRough: 0.35,
      modelSpec: { anim: { wing: WA.wing }, baby: { muzzle: 0.55, fluff: 0, wing: 0.2, eye: 1.0 } },
      eyes: [{ bone: 'head', p: [0.043, 0.398, 0.118], r: 0.0065, dir: [0.92, 0.15, 0.3], iris: 0xE6D8A2, irisR: 0.85, pupilR: 0.35 }],
      mouth: [0, 0.345, 0.18],
      anim: {
        type: 'bird', walk: 0.6, run: 1.5, stride: 0.17, strideMax: 1.6, duty: [0.64, 0.5], lift: 0.02, flex: 1.2,
        bob: 0.005, waddle: 0.13, yawSway: 0.08,
        neck: ['neck', 'head'], neckDist: [0.6, 0.4], eatPitch: 1.0, eatDrop: 0.03, eatMax: 2.2, peck: 0.12, peckRate: 2, eatElev: [-60, -80], eatY: 0.03,
        flyElev: [20, -12], flyPitch: 0.05, standPitch: -0.42, standElev: [62, -8],
        tail: 'tail', tailWag: 0.2, wing: W.wing, canFly: true, flyLegs: [-0.15, -0.9, 1.6], flyFlex: 1.0, jumpFlap: 0.6, flyTail: -0.05, standTail: 0.08,
        lookPeriod: 2.6, lookRate: 5, lookAmp: 1.0,
        sleepNeck: [[0.9, 2.8], [0.5, 0.2]], sleepLevel: 0.5, sleepTail: 0.35, sitDrop: 0.8,
        fl: { bias: -12, sweep: 6 },   // (round 19: a parrot's quick beats are mostly below its body)
      },
      baby: { head: 1.5, muzzle: 0.72, eye: 1.1, neck: [0.7, 1.2], body: [1.12, 1.12, 0.88], leg: [0.8, 1.25], tail: 0.22, wing: 0.45, fluff: 0.006 },
      // macaw chick: pale pinkish-gray down with a few red pinfeathers on the head and back
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x8C8078)); return; }
        downPaint(C, P, hex(0xD9C7C2), 0.1);
        if (P.part === 'head') cmix(C, hex(0xE7B9B2), sstep(0.2, 0.8, P.ny) * 0.5);
        C.ro = 0.9;
      },
    };
  };

  // ---------- amphibian, reptiles ----------
  // toe tubes with round sticky pads at the tips
  function padToes(foot, toes, col, padCol, bone, padR) {
    const out = birdToes(foot, toes, col, bone);
    for (const t of toes) {
      const a = t.a * DEG;
      out.push({ kind: 'sphere', bone, c: [foot[0] + Math.sin(a) * t.len, foot[1] + (t.lift || 0) - 0.0005, foot[2] + Math.cos(a) * t.len], r: padR, s: [1, 0.6, 1], ws: 6, hs: 4, mirror: true, col: padCol });
    }
    return out;
  }

  // ===== FROG (green tree frog), modeled sitting =====
  SPEC.frog = () => {
    const K = { green: hex(0x3F9C2C), greenDk: hex(0x2E7A20), greenHi: hex(0x6DBA3C), cream: hex(0xF1EAD0), line: hex(0xF4F0DC), lineDk: hex(0x7A6A3A), toe: hex(0xD8D49A) };
    const hindToes = [{ a: -12, len: 0.022, r: 0.0022 }, { a: 8, len: 0.03, r: 0.0022 }, { a: 28, len: 0.036, r: 0.0022 }, { a: 50, len: 0.028, r: 0.0022 }, { a: 72, len: 0.018, r: 0.002 }];
    const frontToes = [{ a: -20, len: 0.012, r: 0.0018 }, { a: 5, len: 0.016, r: 0.0018 }, { a: 30, len: 0.018, r: 0.0018 }, { a: 58, len: 0.013, r: 0.0017 }];
    return {
      size: { length: 0.2, height: 0.1, radius: 0.07, eyeHeight: 0.09 },
      tex: [256, 256], rough: 0.5,
      detail: { kind: 'skin', tile: 0.012, amt: 0.1, bump: 0.6, sheen: 0.05 },
      bones: [
        ['hips', null, 0, 0.035, -0.035],
        ['chest', 'hips', 0, 0.052, 0.015],
        ['head', 'chest', 0, 0.066, 0.045],
        ['thighL', 'hips', 0.03, 0.033, -0.058, 1],
        ['shinL', 'thighL', 0.072, 0.028, -0.008, 1],
        ['hmetaL', 'shinL', 0.062, 0.017, -0.075, 1],
        ['hpawL', 'hmetaL', 0.078, 0.005, -0.02, 1],
        ['armL', 'chest', 0.032, 0.045, 0.032, 1],
        ['foreL', 'armL', 0.043, 0.026, 0.022, 1],
        ['fmetaL', 'foreL', 0.044, 0.006, 0.05, 1],
        ['fpawL', 'fmetaL', 0.046, 0.004, 0.062, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'head'], blend: 0.02, segs: 16, cap0: 3, cap1: 3, capLen0: 0.6, capLen1: 0.45, keys: [
          [0, 0.03, -0.085, 0.022, 0.016, 0.014, 2.2],
          [0, 0.034, -0.07, 0.04, 0.026, 0.022, 2.3],
          [0, 0.042, -0.04, 0.05, 0.032, 0.03, 2.4],
          [0, 0.052, -0.003, 0.051, 0.03, 0.03, 2.5],
          [0, 0.062, 0.03, 0.047, 0.026, 0.026, 2.5],
          [0, 0.068, 0.055, 0.04, 0.022, 0.02, 2.4],
          [0, 0.07, 0.075, 0.028, 0.016, 0.014, 2.2],
          [0, 0.069, 0.087, 0.016, 0.01, 0.009, 2.0],
        ] },
        { name: 'thigh', mirror: true, bones: ['hips', 'thighL', 'shinL'], blend: 0.008, segs: 10, cap1: 2, keys: [
          [0.022, 0.036, -0.062, 0.012, 0.014, 0.012],
          [0.04, 0.034, -0.043, 0.015, 0.016, 0.014],
          [0.06, 0.03, -0.02, 0.012, 0.012, 0.011],
          [0.072, 0.028, -0.008, 0.009, 0.009, 0.009],
        ] },
        { name: 'shin', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.006, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.074, 0.029, -0.004, 0.008, 0.008, 0.008],
          [0.07, 0.024, -0.04, 0.0085, 0.008, 0.008],
          [0.063, 0.018, -0.072, 0.006, 0.006, 0.006],
          [0.068, 0.012, -0.05, 0.0065, 0.0045, 0.004],
          [0.076, 0.006, -0.022, 0.006, 0.0035, 0.003],
        ] },
        { name: 'arm', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.005, segs: 8, cap1: 2, keys: [
          [0.026, 0.046, 0.032, 0.009, 0.01, 0.009],
          [0.037, 0.034, 0.025, 0.0075, 0.0075, 0.0075],
          [0.043, 0.024, 0.024, 0.0065, 0.0065, 0.0065],
          [0.044, 0.014, 0.038, 0.0055, 0.0055, 0.0055],
          [0.045, 0.006, 0.054, 0.005, 0.004, 0.004],
        ] },
      ],
      paint(P, C) {
        cset(C, K.green);
        cmix(C, K.greenHi, sstep(0.2, 0.9, P.ny) * 0.35);
        const n = fbm(P.x * 160, P.y * 160, P.z * 160, 3);
        cmix(C, K.greenDk, sstep(0.55, 0.75, n) * 0.35);
        if (P.part === 'body') {
          // cream belly, white side stripe bordered dark from the lip back along the flank
          cmix(C, K.cream, sstep(-0.15, -0.5, P.ny));
          const sy = P.ny + 0.02 - (P.z - 0.02) * 1.2;
          const st = sstep(0.09, 0.04, Math.abs(sy)) * sstep(-0.075, -0.05, P.z) * sstep(0.3, 0.6, Math.abs(P.nx));
          cmix(C, K.lineDk, sstep(0.14, 0.09, Math.abs(sy)) * sstep(-0.075, -0.05, P.z) * sstep(0.3, 0.6, Math.abs(P.nx)) * 0.5);
          cmix(C, K.line, st);
        } else {
          cmix(C, K.cream, sstep(-0.1, -0.6, P.ny) * 0.8);
          cmix(C, hex(0xD9A23A), sstep(0.0, 0.5, -P.nz) * sstep(0.2, 0.6, -P.ny) * 0.3);
        }
        const fine = noise(P.x * 700, P.y * 700, P.z * 700);
        cmul(C, 0.95 + 0.1 * fine);
        C.ro = 0.42 + 0.1 * fine;
      },
      accent: [
        ...padToes([0.078, 0.005, -0.02], hindToes, 0x5DAA36, 0xA9B86A, 'hpawL', 0.0034),
        ...padToes([0.046, 0.004, 0.062], frontToes, 0x5DAA36, 0xA9B86A, 'fpawL', 0.003),
        { kind: 'sphere', bone: 'head', c: [0.027, 0.081, 0.056], r: 0.0118, mirror: true, col: 0x3F9C2C },
        // nostrils near the tip of the snout
        { kind: 'sphere', bone: 'head', c: [0.0065, 0.0745, 0.0875], r: 0.0012, s: [1, 0.7, 1], ws: 6, hs: 4, mirror: true, col: 0x1E3A12 },
      ],
      accentRough: 0.45,
      eyes: [{ bone: 'head', p: [0.03, 0.084, 0.057], r: 0.0115, dir: [0.75, 0.35, 0.55], iris: 0xD9A021, irisR: 0.95, pupil: 'h', pupilR: 0.36, rim: 0x6A4A14, sclera: 0x8A6A1E }],
      mouth: [0, 0.064, 0.088],
      anim: {
        type: 'legged', walk: 0.6, trot: 1.2, run: 2.4, stride: 0.12, strideMax: 3.0,
        duty: [0.6, 0.5, 0.4], lift: [0.012, 0.02], flexF: 1.0, flexH: 0.6, gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.5, 0.5, 0.0] },
        bob: [0.003, 0.005, 0.008], pitchRun: 0.0, flexRun: 0.0, roll: 0.03,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0.4, 0, -1] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0.5, 0.2, 0.85] },
        ],
        hop: {
          gather: { f: [0, 0, 0], h: [0, 0, 0] }, gatherPitch: 0.0, gatherDrop: 0.0,
          up: { f: [0.5, -0.9, 1.5], h: [-0.2, -6.0, 2.7], pitch: -0.45 },
          mid: { f: [0.2, 0.2, 0.6], h: [0.3, -4.5, 2.2] },
          down: { f: [-0.5, 1.3, -0.4], h: [0.4, -1.5, 1.2], pitch: 0.25 },
        },
        kick: { f: [0.25, -0.6, 1.4], rate: 0.9 },
        breathe: 0.003, throat: true,
        neck: ['head'], neckDist: [1], nod: 0.0, chew: 0.04, chewRate: 9, eatY: 0.005, eatPitch: 0.2, eatMax: 1.2,
        floatDepth: 0.045, swimPitch: -0.04, swimHead: -0.05, lookAmp: 0.25,
        climb: { splay: 0.25, drop: 0.55, reach: 0.25, neck: -0.25, flex: 0.3, toe: 0.2 },
        sleep: { style: 'rest', neck: [0, 0.1], ears: 0 }, happyHop: 0.1, wiggle: 0.4,
      },
      // froglet: just out of the water, a big head and big eyes on a short body, legs not grown yet
      baby: { head: 1.22, eye: 1.12, muzzle: 0.8, body: [1.04, 1.06, 0.88], leg: [0.8, 1.0] },
    };
  };

  // ===== LIZARD (black with yellow spots) =====
  SPEC.lizard = () => {
    const K = { black: hex(0x161616), belly: hex(0x2C2A26), yellow: hex(0xF3C21B), yellowDk: hex(0xC98F0E) };
    const fToes = [{ a: -40, len: 0.01, r: 0.0019, claw: 0.002 }, { a: -10, len: 0.013, r: 0.0019, claw: 0.002 }, { a: 15, len: 0.015, r: 0.0019, claw: 0.002 }, { a: 40, len: 0.014, r: 0.0019, claw: 0.002 }, { a: 75, len: 0.008, r: 0.0018, claw: 0.002 }];
    const hToes = [{ a: -20, len: 0.01, r: 0.002, claw: 0.002 }, { a: 5, len: 0.015, r: 0.002, claw: 0.002 }, { a: 25, len: 0.019, r: 0.002, claw: 0.002 }, { a: 45, len: 0.021, r: 0.002, claw: 0.002 }, { a: 95, len: 0.013, r: 0.0019, claw: 0.002 }];
    return {
      size: { length: 0.4, height: 0.06, radius: 0.06, eyeHeight: 0.05 },
      tex: [256, 512], rough: 0.78,
      detail: { kind: 'scale', tile: 0.01, amt: 0.25, bump: 0.6, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 0.03, -0.035],
        ['chest', 'hips', 0, 0.031, 0.035],
        ['neck', 'chest', 0, 0.033, 0.075],
        ['head', 'neck', 0, 0.035, 0.092],
        ['tail1', 'hips', 0, 0.027, -0.075],
        ['tail2', 'tail1', 0, 0.022, -0.125],
        ['tail3', 'tail2', 0, 0.016, -0.18],
        ['tail4', 'tail3', 0, 0.011, -0.235],
        ['thighL', 'hips', 0.016, 0.026, -0.045, 1],
        ['shinL', 'thighL', 0.048, 0.034, -0.038, 1],
        ['hmetaL', 'shinL', 0.062, 0.006, -0.052, 1],
        ['hpawL', 'hmetaL', 0.066, 0.004, -0.04, 1],
        ['armL', 'chest', 0.017, 0.027, 0.048, 1],
        ['foreL', 'armL', 0.044, 0.034, 0.05, 1],
        ['fmetaL', 'foreL', 0.054, 0.005, 0.062, 1],
        ['fpawL', 'fmetaL', 0.057, 0.004, 0.072, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.02, segs: 14, cap1: 3, capLen1: 0.55, keys: [
          [0, 0.027, -0.068, 0.017, 0.012, 0.011, 2.2],
          [0, 0.029, -0.04, 0.025, 0.016, 0.014, 2.3],
          [0, 0.03, -0.005, 0.029, 0.017, 0.015, 2.4],
          [0, 0.03, 0.035, 0.025, 0.016, 0.014, 2.3],
          [0, 0.031, 0.062, 0.016, 0.0125, 0.012, 2.2],
          [0, 0.033, 0.077, 0.0145, 0.012, 0.011, 2.2],
          [0, 0.035, 0.092, 0.0175, 0.0125, 0.0105, 2.4],
          [0, 0.034, 0.108, 0.0145, 0.0105, 0.009, 2.4],
          [0, 0.0315, 0.122, 0.0098, 0.0075, 0.0068, 2.3],
          [0, 0.029, 0.133, 0.0058, 0.0048, 0.0042, 2.2],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3', 'tail4'], blend: 0.02, segs: 10, cap1: 2, keys: [
          [0, 0.029, -0.055, 0.017, 0.014, 0.012],
          [0, 0.027, -0.08, 0.013, 0.012, 0.01],
          [0, 0.022, -0.13, 0.009, 0.009, 0.008],
          [0, 0.016, -0.185, 0.006, 0.006, 0.006],
          [0, 0.011, -0.24, 0.0035, 0.0035, 0.0035],
          [0, 0.008, -0.285, 0.0012, 0.0012, 0.0012],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.005, segs: 8, cap1: 2, keys: [
          [0.012, 0.028, 0.048, 0.007, 0.008, 0.008],
          [0.03, 0.031, 0.049, 0.0055, 0.0055, 0.0055],
          [0.044, 0.034, 0.05, 0.005, 0.005, 0.005],
          [0.05, 0.018, 0.057, 0.004, 0.004, 0.004],
          [0.055, 0.005, 0.066, 0.0035, 0.003, 0.003],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.005, segs: 8, cap1: 2, keys: [
          [0.01, 0.027, -0.045, 0.008, 0.009, 0.009],
          [0.03, 0.03, -0.042, 0.0065, 0.0065, 0.0065],
          [0.048, 0.034, -0.038, 0.0055, 0.0055, 0.0055],
          [0.056, 0.019, -0.046, 0.0045, 0.0045, 0.0045],
          [0.063, 0.005, -0.048, 0.004, 0.003, 0.003],
        ] },
      ],
      paint(P, C) {
        cset(C, K.black);
        cmix(C, K.belly, sstep(-0.3, -0.8, P.ny) * 0.8);
        // bright round yellow spots, larger along the back
        const sc = P.part === 'tail' ? 130 : P.part === 'body' ? 95 : 170;
        const d = cells(P.x * sc + 3.3, P.y * sc * 0.9, P.z * sc);
        const rad = P.part === 'body' ? 0.36 : P.part === 'tail' ? 0.33 : 0.26;
        const sp = sstep(rad, rad - 0.06, d) * sstep(-0.75, -0.35, P.ny);
        cmix(C, K.yellow, sp);
        cmix(C, K.yellowDk, sp * sstep(rad - 0.12, rad - 0.04, d) * 0.4);
        const fine = noise(P.x * 900, P.y * 900, P.z * 900);
        cmul(C, 0.9 + 0.2 * fine);
        C.ro = 0.8 + 0.1 * fine;
      },
      accent: [
        ...birdToes([0.057, 0.004, 0.072], fToes, 0x1C1C1C, 'fpawL'),
        ...birdToes([0.066, 0.004, -0.04], hToes, 0x1C1C1C, 'hpawL'),
      ],
      accentRough: 0.7,
      eyes: [{ bone: 'head', p: [0.013, 0.04, 0.1], r: 0.0042, dir: [0.9, 0.3, 0.2], iris: 0x8A6A20, irisR: 0.7, pupilR: 0.6 }],
      mouth: [0, 0.03, 0.13],
      anim: {
        type: 'legged', walk: 0.9, trot: 1.8, run: 3.2, stride: 0.15, strideMax: 2.2,
        duty: [0.62, 0.5, 0.42], lift: [0.012, 0.012], flexF: 0.5, flexH: 0.5, splay: 1,
        gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.5, 0.5, 0.0] },
        bob: [0.0, 0.0, 0.002], pitchRun: 0.0, flexRun: 0.0, roll: 0.03,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [1, 0.9, -0.3] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [1, 0.9, 0.3] },
        ],
        spine: ['hips', 'chest', 'neck'], wave: 0.24, wavePh: 1.4,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.0, chew: 0.06, chewRate: 10, eatY: 0.004, eatMax: 1.2,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.08, tailWalk: 0.0,
        floatDepth: 0.02, swimHead: -0.25, swimPitch: -0.05, paddleR: 0.6, lookAmp: 0.5, pushups: 0.012,
        climb: { splay: 0.25, drop: 0.7, reach: 0.2, neck: -0.3, tail: [0.06, 0.03, 0, 0], flex: 0.2, toe: 0.5 },
        sleep: { style: 'flat', neck: [0.4, 0.15], tail: [1.2, -0.02] }, wag: 0.25,
      },
      baby: { head: 1.3, eye: 1.1, muzzle: 0.75, body: [1.05, 1.08, 0.88], leg: [0.85, 1.1], tail: 0.8 },
    };
  };

  // ===== TURTLE (painted turtle) =====
  SPEC.turtle = () => {
    const K = {
      shell: hex(0x263020), shellHi: hex(0x3E4A2E), seam: hex(0xA9A060), skin: hex(0x23271E), yellow: hex(0xE8C844), red: hex(0xC2361F),
      plastron: hex(0xE2B24A), plastronDk: hex(0x7A5420), claw: 0x403A30,
    };
    const fToes = [{ a: -10, len: 0.008, r: 0.003, claw: 0.009, clawCol: 0x4A443A }, { a: 15, len: 0.009, r: 0.003, claw: 0.01, clawCol: 0x4A443A }, { a: 40, len: 0.008, r: 0.003, claw: 0.009, clawCol: 0x4A443A }];
    const hToes = [{ a: -5, len: 0.008, r: 0.003, claw: 0.007, clawCol: 0x4A443A }, { a: 25, len: 0.009, r: 0.003, claw: 0.007, clawCol: 0x4A443A }, { a: 55, len: 0.008, r: 0.003, claw: 0.006, clawCol: 0x4A443A }];
    // scute pattern on the shell: vertebral row, costal rows, narrow marginal band with red bars
    const shellCol = (x, y, z) => {
      const ax = Math.abs(x);
      if (y < 0.042) {
        const c = mixc(K.plastron, K.plastronDk, sstep(0.6, 0.9, noise(x * 60, z * 60, 3)) * 0.45);
        return mixc(c, K.red, sstep(0.075, 0.092, ax) * 0.5);
      }
      const rim = sstep(0.06, 0.054, y);
      const n = noise(x * 50, y * 50, z * 50);
      let c = mixc(K.shell, K.shellHi, n * 0.45);
      // seams
      const vz = fract((z + 0.135) / 0.054), cz = fract((z + 0.112) / 0.056);
      let seam;
      if (ax < 0.03) seam = sstep(0.045, 0.0, Math.min(vz, 1 - vz)) * sstep(0.115, 0.1, Math.abs(z));
      else seam = sstep(0.045, 0.0, Math.min(cz, 1 - cz)) * sstep(0.064, 0.068, y);
      seam = Math.max(seam, sstep(0.0025, 0.0, Math.abs(ax - 0.03)) * sstep(0.12, 0.09, Math.abs(z)), sstep(0.003, 0.0, Math.abs(y - 0.066)) * sstep(0.03, 0.04, ax));
      c = mixc(c, K.seam, seam * 0.6 * (1 - rim));
      if (rim > 0.01) {
        const ang = Math.atan2(z, x), m = fract(ang * 13 / TAU + 0.5);
        let mc = mixc(K.shell, K.red, sstep(0.3, 0.38, m) * sstep(0.7, 0.62, m) * 0.85);
        mc = mixc(mc, K.yellow, sstep(0.05, 0.0, Math.min(m, 1 - m)) * 0.7);
        c = mixc(c, mc, rim);
      }
      return c;
    };
    return {
      size: { length: 0.35, height: 0.13, radius: 0.13, eyeHeight: 0.08 },
      tex: [256, 256], rough: 0.65, orm: true,
      detail: { kind: 'scale', tile: 0.012, amt: 0.2, bump: 0.5, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 0.045, 0.0],
        ['neck', 'hips', 0, 0.05, 0.1],
        ['head', 'neck', 0, 0.055, 0.155],
        ['tail1', 'hips', 0, 0.045, -0.11],
        ['thighL', 'hips', 0.06, 0.044, -0.08, 1],
        ['shinL', 'thighL', 0.098, 0.038, -0.09, 1],
        ['hmetaL', 'shinL', 0.108, 0.014, -0.096, 1],
        ['hpawL', 'hmetaL', 0.118, 0.005, -0.088, 1],
        ['armL', 'hips', 0.065, 0.046, 0.075, 1],
        ['foreL', 'armL', 0.1, 0.038, 0.094, 1],
        ['fmetaL', 'foreL', 0.11, 0.014, 0.1, 1],
        ['fpawL', 'fmetaL', 0.118, 0.005, 0.116, 1],
      ],
      fur: [
        { name: 'shell', bones: ['hips'], segs: 22, sub: 4, cap0: 3, cap1: 3, capLen0: 0.5, capLen1: 0.5, texScale: 1.6, dkind: 'skin', damt: 0.6, dtile: 2, keys: [
          [0, 0.045, -0.135, 0.055, 0.02, 0.006, 2.2],
          [0, 0.045, -0.105, 0.088, 0.048, 0.012, 2.4],
          [0, 0.045, -0.04, 0.102, 0.07, 0.014, 2.6],
          [0, 0.045, 0.03, 0.1, 0.07, 0.014, 2.6],
          [0, 0.045, 0.09, 0.085, 0.052, 0.012, 2.4],
          [0, 0.045, 0.125, 0.055, 0.025, 0.006, 2.2],
        ] },
        { name: 'neck', bones: ['hips', 'neck', 'head'], blend: 0.015, segs: 12, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.05, 0.04, 0.026, 0.022, 0.02],
          [0, 0.05, 0.09, 0.022, 0.019, 0.018],
          [0, 0.054, 0.135, 0.017, 0.016, 0.015],
          [0, 0.058, 0.16, 0.019, 0.016, 0.014],
          [0, 0.056, 0.185, 0.014, 0.012, 0.01],
          [0, 0.052, 0.2, 0.007, 0.006, 0.005],
        ] },
        { name: 'tail', bones: ['tail1'], segs: 8, cap1: 2, keys: [
          [0, 0.046, -0.09, 0.012, 0.01, 0.01],
          [0, 0.042, -0.13, 0.007, 0.006, 0.006],
          [0, 0.036, -0.155, 0.002, 0.002, 0.002],
        ] },
        { name: 'fleg', mirror: true, bones: ['hips', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.006, segs: 8, cap1: 2, keys: [
          [0.05, 0.046, 0.07, 0.02, 0.018, 0.018],
          [0.08, 0.043, 0.085, 0.019, 0.017, 0.017],
          [0.1, 0.038, 0.094, 0.017, 0.016, 0.016],
          [0.108, 0.022, 0.099, 0.015, 0.014, 0.015],
          [0.114, 0.008, 0.108, 0.015, 0.008, 0.011],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.006, segs: 8, cap1: 2, keys: [
          [0.045, 0.044, -0.075, 0.021, 0.019, 0.019],
          [0.075, 0.041, -0.085, 0.02, 0.018, 0.018],
          [0.098, 0.038, -0.09, 0.018, 0.016, 0.016],
          [0.106, 0.022, -0.096, 0.016, 0.015, 0.015],
          [0.114, 0.008, -0.092, 0.016, 0.009, 0.012],
        ] },
      ],
      paint(P, C) {
        if (P.part === 'shell') {
          const c = shellCol(P.x, P.y, P.z);
          cset(C, c);
          const fine = noise(P.x * 600, P.y * 600, P.z * 600);
          cmul(C, 0.92 + 0.14 * fine);
          C.ro = P.y < 0.042 ? 0.6 : 0.38 + 0.12 * fine;
          return;
        }
        cset(C, K.skin);
        // yellow head and neck stripes, red stripes on the neck and legs
        const ln = Math.sin((P.part === 'neck' ? P.cx : P.cx * 1.5) * 520 + noise(P.x * 80, P.y * 80, P.z * 80) * 1.5);
        const yl = sstep(0.75, 0.92, ln);
        cmix(C, K.yellow, yl * (P.part === 'neck' ? 0.95 : 0.6));
        if (P.part !== 'neck' || P.z < 0.14) cmix(C, K.red, sstep(0.75, 0.92, -ln) * 0.6);
        if (P.part === 'neck') {
          // yellow spot behind the eye
          const ex = Math.abs(P.x) - 0.016, ey = P.y - 0.064, ez = P.z - 0.163;
          cmix(C, K.yellow, sstep(0.007, 0.004, Math.sqrt(ex * ex * 2 + ey * ey + ez * ez)));
          cmix(C, K.yellow, sstep(-0.3, -0.8, P.ny) * 0.5);
        }
        const fine = noise(P.x * 800, P.y * 800, P.z * 800);
        cmul(C, 0.9 + 0.2 * fine);
        C.ro = 0.62;
      },
      accent: [
        ...birdToes([0.118, 0.005, 0.116], fToes, 0x23271E, 'fpawL'),
        ...birdToes([0.118, 0.005, -0.088], hToes, 0x23271E, 'hpawL'),
      ],
      accentRough: 0.55,
      eyes: [{ bone: 'head', p: [0.0125, 0.064, 0.175], r: 0.0045, dir: [0.85, 0.25, 0.4], iris: 0x9A7A2A, irisR: 0.7, pupilR: 0.55 }],
      mouth: [0, 0.05, 0.2],
      anim: {
        type: 'legged', walk: 0.35, trot: 0.7, run: 1.2, stride: 0.13, strideMax: 1.6, maxRate: 7,
        duty: [0.72, 0.62, 0.55], lift: [0.015, 0.012], flexF: 0.6, flexH: 0.5, splay: 1,
        gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.5, 0.5, 0.0] },
        bob: [0.002, 0.003, 0.004], pitchRun: 0.0, flexRun: 0.0, roll: 0.04,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [1, 0.6, -0.2] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [1, 0.6, 0.2] },
        ],
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.06, chew: 0.07, chewRate: 6, eatY: 0.004, eatMax: 1.4,
        extend: [0.045, 0.006], tail: ['tail1'], tailSway: 0.08,
        floatDepth: 0.085, swimHead: -0.4, swimPitch: -0.06, paddle: 1.2, paddleR: 0.6, lookAmp: 0.5,
        sleep: { style: 'shell', tuck: 0.6, neck: [0, 0.25], tail: [0.4, 0] }, wag: 0.2,
      },
      baby: { head: 1.25, eye: 1.1, muzzle: 0.8, body: [1.08, 1.12, 0.9], leg: [0.85, 1.1], tail: 0.6 },
    };
  };

  // ===== SNAKE (garter snake) =====
  const SNAKE_N = 16, SNAKE_L = 1.0, SNAKE_R = 0.019;
  SPEC.snake = () => {
    const K = { body: hex(0x2E3324), dark: hex(0x121410), stripe: hex(0xE8CF5A), stripeDk: hex(0xB89A2E), belly: hex(0xB8BC86), head: hex(0x262A1E), lip: hex(0xD8D29A) };
    const z0 = 0.42, dz = (SNAKE_L - 0.07) / SNAKE_N;
    const bones = [['head', null, 0, SNAKE_R, z0 + 0.012]];
    const names = [];
    for (let i = 0; i < SNAKE_N; i++) { bones.push(['s' + i, null, 0, SNAKE_R, z0 - i * dz]); names.push('s' + i); }
    const rad = (u) => SNAKE_R * (u < 0.08 ? lerp(0.6, 0.9, sstep(0, 1, u / 0.08)) : u < 0.55 ? lerp(0.9, 1, sstep(0.08, 0.35, u)) : lerp(1, 0.08, Math.pow((u - 0.55) / 0.45, 1.3)));
    // body path runs from the head back to the tail tip so each bone owns the stretch behind its pivot
    const keys = [];
    const tailZ = z0 - SNAKE_L + 0.07;
    for (let k = 0; k <= 20; k++) {
      const u = k / 20, z = lerp(z0 + 0.005, tailZ, u), r = rad(u);
      keys.push([0, Math.max(r, 0.002) * 0.95, z, r, r * 0.92, r * 0.85, 2.15]);
    }
    const tongue = () => {
      const g = new THREE.BufferGeometry();
      const L = 0.03, w = 0.0012;
      // two prongs from a shared stem: stem quad + two thin triangles
      const v = [
        -w, 0, 0, w, 0, 0, w, 0, L * 0.6, -w, 0, 0, w, 0, L * 0.6, -w, 0, L * 0.6,
        -w, 0, L * 0.6, 0, 0, L * 0.6, -0.004, 0, L,
        0, 0, L * 0.6, w, 0, L * 0.6, 0.004, 0, L,
      ];
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      return g;
    };
    return {
      size: { length: 1.0, height: 0.04, radius: 0.08, eyeHeight: 0.05 },
      tex: [128, 256], rough: 0.55,
      detail: { kind: 'feather', tile: 0.012, amt: 0.22, bump: 0.5, sheen: 0.03 },
      bones,
      fur: [
        { name: 'body', bones: names, blend: 0.03, segs: 10, sub: 2, cap1: 2, side: [-1, 0, 0], flow: 1, keys },
        // head a little wider than the neck: broad jaws, flat crown, rounded snout
        { name: 'head', bones: ['head'], segs: 12, cap0: 2, cap1: 3, capLen1: 0.6, dkind: 'scale', dtile: 2.2, keys: [
          [0, SNAKE_R * 0.92, z0 - 0.012, SNAKE_R * 0.68, SNAKE_R * 0.6, SNAKE_R * 0.6, 2.2],
          [0, SNAKE_R * 0.96, z0 + 0.008, SNAKE_R * 0.98, SNAKE_R * 0.66, SNAKE_R * 0.64, 2.4],
          [0, SNAKE_R * 0.94, z0 + 0.03, SNAKE_R * 0.86, SNAKE_R * 0.6, SNAKE_R * 0.56, 2.5],
          [0, SNAKE_R * 0.87, z0 + 0.046, SNAKE_R * 0.56, SNAKE_R * 0.42, SNAKE_R * 0.4, 2.2],
        ] },
      ],
      paint(P, C) {
        cset(C, P.part === 'head' ? K.head : K.body);
        if (P.part === 'body') {
          // three yellow longitudinal stripes: one on the spine, one low on each side; checkered dark spots between
          const a = Math.atan2(P.nx, P.ny) / PI; // 0 top, +-1 bottom
          const aa = Math.abs(a);
          const dors = sstep(0.075, 0.045, aa), lat = sstep(0.06, 0.035, Math.abs(aa - 0.6));
          const chk = sstep(0.55, 0.7, Math.sin(P.arc * 140 + (a > 0 ? 0 : 1.6)) * 0.5 + 0.5) * sstep(0.15, 0.22, aa) * sstep(0.5, 0.42, aa);
          cmix(C, K.dark, chk * 0.7);
          cmix(C, K.belly, sstep(0.66, 0.8, aa));
          cmix(C, K.stripe, Math.max(dors, lat) * sstep(P.len - 0.02, P.len - 0.12, P.arc));
          cmix(C, K.stripeDk, lat * 0.2);
        } else {
          // pale lip scales with dark bars along the jaw, pale chin, darker crown
          const lip = sstep(-0.05, -0.35, P.ny);
          cmix(C, K.lip, lip);
          cmix(C, K.dark, lip * sstep(0.55, 0.85, Math.sin(P.z * 900)) * sstep(-0.75, -0.45, P.ny) * 0.7);
          cmix(C, K.dark, sstep(0.4, 0.9, P.ny) * 0.3);
          cmix(C, hex(0x6A6A3A), sstep(0.015, 0.006, Math.abs(P.x)) * sstep(0.6, 0.9, P.ny) * sstep(z0 - 0.012, z0 - 0.002, P.z) * 0.6);
        }
        // scales: fine cell pattern
        const sc = cells(P.x * 420, P.y * 420, P.z * 260);
        cmul(C, 0.85 + 0.2 * sstep(0.2, 0.6, sc));
        C.ro = 0.45 + 0.15 * sc;
      },
      accent: [],
      extras: () => [{ bone: 'head', name: 'tongue', geo: tongue(), mat: new THREE.MeshStandardMaterial({ color: linColor(0xC4202A), roughness: 0.5, side: THREE.DoubleSide }), at: [0, SNAKE_R * 0.75, z0 + 0.04] }],
      eyes: [{ bone: 'head', p: [SNAKE_R * 0.74, SNAKE_R * 1.2, z0 + 0.026], r: 0.0036, dir: [0.85, 0.3, 0.35], iris: 0x3A2A14, irisR: 0.92, pupilR: 0.5, lid: [0.95, -0.95, 0], noBlink: true }],
      mouth: [0, SNAKE_R * 0.8, z0 + 0.05],
      anim: {
        type: 'snake', walk: 0.8, run: 2.2, stride: 0.6, floatDepth: 0.012,
        names, z0, dz,
      },
    };
  };

  // ===== round 17: bigger snakes on the garter snake's rig (king cobra, rattlesnake, green anaconda) =====
  // snakeKit(o): the garter snake's skeleton, lofts and animator for a snake o.L long (snout to tail tip, m) with a head
  // o.kH times the garter's (o.hw its width, o.hy its height off the ground) and a body o.R thick (its widest radius;
  // o.rad(u) the radius along it, 0 at the neck to 1 at the tail tip) on o.N bones. The sculpted models
  // (tools/blender/snakekit.py) are laid out the same way: the tip of the snout at 0.48 L, the first bone 0.052 kH behind
  // it, the last one 6% of the length before the tail tip.
  function snakeKit(o) {
    const N = o.N, L = o.L, kH = o.kH, R = o.R, kL = L / SNAKE_L, hw = o.hw || 1, hy = o.hy;
    const tip = 0.48 * L, z0 = tip - 0.052 * kH, dz = (0.94 * L - 0.052 * kH) / (N - 1), tailZ = tip - L;
    const bones = [['head', null, 0, R, z0 + 0.012 * kH]], names = [];
    for (let i = 0; i < N; i++) { bones.push(['s' + i, null, 0, R, z0 - i * dz]); names.push('s' + i); }
    // the cobra's hood flaps (o.anim.hood): a bone each side on each hood bone, in its place, that the sides of the neck
    // ride on (tools/blender/kingcobra.py), so they can curve forward as the hood spreads
    for (const [i] of (o.anim && o.anim.hood) || []) bones.push(['hood' + i + 'L', 's' + i, 0, R, z0 - i * dz, 1]);
    const keys = [];
    for (let k = 0; k <= 24; k++) {
      const u = k / 24, z = lerp(z0 + 0.005 * kH, tailZ, u), r = Math.max(R * o.rad(u), 0.002);
      keys.push([0, r * 0.95, z, r, r * 0.92, r * 0.85, 2.15]);
    }
    const H = SNAKE_R * kH, hk = (y, z, w, t, b, e) => [0, hy + (y - 0.95) * H, z0 + z * kH, w * H * hw, t * H, b * H, e];
    const tongue = () => {
      const g = new THREE.BufferGeometry(), Lt = 0.03 * kH, w = 0.0012 * kH, f = 0.004 * kH;
      const v = [-w, 0, 0, w, 0, 0, w, 0, Lt * 0.6, -w, 0, 0, w, 0, Lt * 0.6, -w, 0, Lt * 0.6, -w, 0, Lt * 0.6, 0, 0, Lt * 0.6, -f, 0, Lt, 0, 0, Lt * 0.6, w, 0, Lt * 0.6, f, 0, Lt];
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      return g;
    };
    return {
      size: { length: L, height: 2 * R, radius: o.radius, eyeHeight: hy + 0.006 * kH },
      tex: [128, 256], rough: 0.5,
      detail: { kind: 'feather', tile: 0.012 * kH, amt: 0.22, bump: 0.5, sheen: 0.03 },
      bones,
      fur: [
        { name: 'body', bones: names, blend: 0.03 * kL, segs: 10, sub: 2, cap1: 2, side: [-1, 0, 0], flow: 1, keys },
        { name: 'head', bones: ['head'], segs: 12, cap0: 2, cap1: 3, capLen1: 0.6, dkind: 'scale', dtile: 2.2, keys: [
          hk(0.92, -0.012, 0.68, 0.6, 0.6, 2.2), hk(0.96, 0.008, 0.98, 0.66, 0.64, 2.4), hk(0.94, 0.03, 0.86, 0.6, 0.56, 2.5), hk(0.87, 0.046, 0.56, 0.42, 0.4, 2.2),
        ] },
      ],
      paint: o.paint,
      babyPaint: o.babyPaint,
      accent: [],
      extras: () => [{ bone: 'head', name: 'tongue', geo: tongue(), mat: new THREE.MeshStandardMaterial({ color: linColor(o.tongue || 0x1E1A1C), roughness: 0.5, side: THREE.DoubleSide }), at: [0, hy - 0.2 * H, z0 + 0.04 * kH] }],
      eyes: [Object.assign({ bone: 'head', p: [0.74 * H * hw, hy + 0.25 * H, z0 + 0.026 * kH], r: 0.0036 * kH, dir: [0.85, 0.3, 0.35], irisR: 0.92, pupilR: 0.5, lid: [0.95, -0.95, 0], noBlink: true }, o.eye)],
      mouth: [0, hy - 0.15 * H, z0 + 0.05 * kH],
      anim: Object.assign({ type: 'snake', stride: 0.6 * kL, names, z0, dz, R, kL, kH, headOff: 0.012 * kH }, o.anim),
      // the menu picture: the snake in its pose (o.iconSt: reared, coiled to rattle, curled up) framed on its bones
      icon: (Rg) => {
        const st = Object.assign({ t: 0, speed: 0, mode: 'ground', vy: 0, eat: 0, turn: 0, idle: 0 }, o.iconSt);
        for (let i = 0; i < 90; i++) { st.t += 1 / 30; Rg.rig.update(1 / 30, st); }
        Rg.root.updateMatrixWorld(true);
        const box = new THREE.Box3(), v = new THREE.Vector3();
        for (const n of ['head', ...names.slice(0, o.iconN || N)]) box.expandByPoint(Rg.bones[n].getWorldPosition(v));
        const sz = box.getSize(new THREE.Vector3());
        return { size: Math.max(sz.x, sz.y, sz.z) * 1.1 + 4 * R, at: box.getCenter(v).toArray(), dir: o.iconDir || [0.72, 0.42, 0.75] };
      },
    };
  }
  ids.push('kingcobra', 'rattlesnake', 'anaconda');
  // The king cobra: 3.7 m, slender, a big head; olive brown with faint pale cross bands, darker toward the tail, a pale
  // yellow throat. It rears up the front third of its body and spreads its narrow hood (anim.rear, anim.hood: the bones
  // under the hood widen across). Hatchlings are black with bright yellow-white bands.
  SPEC.kingcobra = () => snakeKit({
    L: 3.7, kH: 2.4, R: 0.032, N: 24, hw: 1.05, hy: 0.03, radius: 0.13,
    rad: (u) => (u < 0.05 ? lerp(0.72, 0.85, u / 0.05) : u < 0.4 ? lerp(0.85, 1, sstep(0.05, 0.4, u)) : u < 0.78 ? lerp(1, 0.72, sstep(0.4, 0.78, u)) : lerp(0.72, 0.06, Math.pow((u - 0.78) / 0.22, 1.2))),
    paint(P, C) {
      const K = { olive: hex(0x4C4630), dark: hex(0x1E1C16), band: hex(0x8A8258), throat: hex(0xE0D49A) };
      cset(C, K.olive);
      if (P.part === 'body') {
        cmix(C, K.dark, sstep(0.45, 0.95, P.v) * 0.8);
        cmix(C, K.band, sstep(0.8, 0.95, Math.sin(P.arc * 20) * 0.5 + 0.5) * 0.45 * sstep(0.08, 0.2, P.v));
        cmix(C, K.throat, sstep(-0.3, -0.7, P.ny) * (1 - sstep(0.1, 0.5, P.v) * 0.5));
      } else cmix(C, K.throat, sstep(-0.1, -0.5, P.ny));
      C.ro = 0.45;
    },
    babyPaint(P, C) {
      cset(C, hex(0x16161A));
      if (P.part === 'body') cmix(C, hex(0xE8E2B0), sstep(0.82, 0.92, Math.sin(P.arc * 24) * 0.5 + 0.5) * 0.9);
      else cmix(C, hex(0xE8E2B0), sstep(-0.2, -0.6, P.ny) * 0.8);
    },
    eye: { iris: 0x4A3418, pupil: 'round', pupilR: 0.42 },
    // (the hood: a long flat oval from just behind the head down about 9 head lengths, about 2.4 times the body wide
    // at its widest; reared, the head is about 1.15 m up)
    anim: { walk: 1.0, run: 3.4, floatDepth: 0.03, rear: [0.38, 0.08], hood: [[0, 1.8], [1, 2.6], [2, 2.75], [3, 2.55], [4, 2.1], [5, 1.55], [6, 1.12]], hoodCup: 0.1 },
    iconSt: { happy: 1 }, iconDir: [0.8, 0.25, 0.55], iconN: 12,
  });
  // The western diamondback rattlesnake: 1.4 m and heavy, a broad triangular head on a thin neck, gray-brown with dark
  // diamonds edged in cream, a black and white banded tail and the rattle. It coils with its head raised and buzzes
  // its rattle (anim.rattle). Born live like the garter snake, the baby with a single button on its tail.
  SPEC.rattlesnake = () => snakeKit({
    L: 1.4, kH: 1.45, R: 0.032, N: 16, hw: 1.5, hy: 0.017, radius: 0.12,
    rad: (u) => (u < 0.06 ? lerp(0.5, 0.75, u / 0.06) : u < 0.45 ? lerp(0.75, 1, sstep(0.06, 0.45, u)) : u < 0.86 ? lerp(1, 0.6, sstep(0.45, 0.86, u)) : lerp(0.6, 0.3, (u - 0.86) / 0.14)),
    paint(P, C) {
      const K = { ground: hex(0x9A8E78), dia: hex(0x5A4A3A), edge: hex(0xE4DAC0), belly: hex(0xD8D0B8) };
      cset(C, K.ground);
      if (P.part === 'body') {
        const d = Math.abs(fract(P.arc * 9) - 0.5) * 2 + Math.abs(P.nx) * 2.2;
        cmix(C, K.edge, sstep(0.95, 0.85, d) * sstep(0.7, 0.8, d) * 0.8);
        cmix(C, K.dia, sstep(0.8, 0.7, d) * 0.85);
        const tail = sstep(0.8, 0.84, P.v);
        cmix(C, Math.sin(P.arc * 60) > 0 ? hex(0x161412) : hex(0xE8E4DA), tail);
        cmix(C, hex(0xC4A87A), sstep(0.96, 0.97, P.v));
        cmix(C, K.belly, sstep(-0.5, -0.8, P.ny) * (1 - tail));
      }
      C.ro = 0.55;
    },
    eye: { iris: 0x8A7A56, pupil: 'v', pupilR: 0.45 },
    anim: { walk: 0.5, run: 1.3, floatDepth: 0.025, amp: 0.8, rattle: [0.3, 0.17] },
    iconSt: { alert: 1 },
  });
  // The green anaconda: 5 m and very thick, olive green with big black spots, a narrow head with the eyes and nostrils
  // on top. It swims and dives, slow on land, and rests at the surface with only the top of its head out (swimLift: the
  // head comes up to the surface while the body floats low).
  SPEC.anaconda = () => snakeKit({
    L: 5.0, kH: 3.4, R: 0.11, N: 24, hw: 1.0, hy: 0.05, radius: 0.32,
    rad: (u) => (u < 0.07 ? lerp(0.42, 0.7, u / 0.07) : u < 0.45 ? lerp(0.7, 1, sstep(0.07, 0.45, u)) : u < 0.86 ? lerp(1, 0.6, sstep(0.45, 0.86, u)) : lerp(0.6, 0.1, (u - 0.86) / 0.14)),
    paint(P, C) {
      cset(C, hex(0x58603A));
      if (P.part === 'body') {
        cmix(C, hex(0x141410), sstep(0.62, 0.7, noise(P.arc * 9, P.nx * 3, 0.5)) * 0.9);
        cmix(C, hex(0xC8B868), sstep(-0.5, -0.8, P.ny));
      }
      C.ro = 0.4;
    },
    eye: { iris: 0x8A6A2A, pupil: 'v', pupilR: 0.4, dir: [0.55, 0.75, 0.35] },
    anim: { walk: 0.4, run: 1.0, floatDepth: 0.17, amp: 0.7, swimLift: 0.1 },
    iconSt: { mode: 'sleep' }, iconDir: [0.6, 0.6, 0.55],
  });

  // ---------- round 2 species: horse, pig, goat, otter, hedgehog, raccoon ----------
  ids.push('horse', 'pig', 'goat', 'otter', 'hedgehog', 'raccoon');

  // ===== HORSE (bay) =====
  SPEC.horse = () => {
    const xF = 0.18, xH = 0.19;
    const K = {
      bay: hex(0x7E4020), bayHi: hex(0xA0582A), bayDk: hex(0x4A2412), black: hex(0x171311), blackHi: hex(0x2E2622), white: hex(0xEDE8E0),
      muzzle: hex(0x2E2420), hoof: hex(0x34302C), earIn: hex(0x3A2A24),
    };
    return {
      size: { length: 2.3, height: 2.05, radius: 0.5, eyeHeight: 1.85 },
      tex: [256, 512], rough: 0.7,
      detail: { kind: 'fur', tile: 0.05, amt: 0.07, bump: 0.12, sheen: 0.14 },
      shell: { parts: ['mane', 'forelock', 'tail'], d1: ['tail'], n1: 2, len: 0.025, n: 4, lean: 0.6 },
      bones: [
        ['hips', null, 0, 1.4, -0.6],
        ['chest', 'hips', 0, 1.38, 0.4],
        ['neck', 'chest', 0, 1.459, 0.66],
        ['neck2', 'neck', 0, 1.635, 0.911],
        ['head', 'neck2', 0, 1.844, 1.107],
        ['mane1', 'neck', 0, 1.7, 0.57],
        ['mane2', 'neck2', 0, 1.86, 0.84],
        ['tail1', 'hips', 0, 1.5, -0.98],
        ['tail2', 'tail1', 0, 1.28, -1.09],
        ['tail3', 'tail2', 0, 0.96, -1.13],
        ['thighL', 'hips', xH, 1.38, -0.62, 1],
        ['shinL', 'thighL', xH + 0.01, 0.97, -0.46, 1],
        ['hmetaL', 'shinL', xH, 0.62, -0.75, 1],
        ['hpawL', 'hmetaL', xH, 0.25, -0.73, 1],
        ['armL', 'chest', xF, 1.25, 0.4, 1],
        ['foreL', 'armL', xF, 0.97, 0.27, 1],
        ['fmetaL', 'foreL', xF, 0.5, 0.29, 1],
        ['fpawL', 'fmetaL', xF, 0.24, 0.3, 1],
        ['earL', 'head', 0.06, 1.975, 1.07, 1],
      ],
      fur: [
        // barrel, high withers, deep chest; the neck rises steeply with a deep base and an arched crest
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.12, segs: 14, cap0: 3, capLen0: 0.6, keys: [
          [0, 1.43, -1.02, 0.1, 0.07, 0.13],
          [0, 1.41, -0.97, 0.23, 0.13, 0.33],
          [0, 1.38, -0.8, 0.305, 0.215, 0.43],
          [0, 1.32, -0.42, 0.315, 0.23, 0.42],
          [0, 1.3, -0.06, 0.335, 0.25, 0.41],
          [0, 1.31, 0.24, 0.315, 0.28, 0.42],
          [0, 1.37, 0.46, 0.255, 0.305, 0.38],
          [0, 1.5, 0.66, 0.19, 0.3, 0.27],
          [0, 1.65, 0.85, 0.15, 0.225, 0.2],
          [0, 1.79, 1.0, 0.112, 0.155, 0.11],
          [0, 1.87, 1.08, 0.098, 0.11, 0.075],
        ] },
        // long head: broad flat forehead, deep cheeks, slim face, soft rounded muzzle
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 3, capLen1: 0.45, keys: [
          [0, 1.955, 1.05, 0.08, 0.07, 0.08],
          [0, 1.89, 1.12, 0.105, 0.075, 0.19],
          [0, 1.8, 1.19, 0.097, 0.07, 0.18],
          [0, 1.69, 1.265, 0.08, 0.064, 0.14],
          [0, 1.58, 1.33, 0.07, 0.06, 0.09],
          [0, 1.49, 1.385, 0.077, 0.068, 0.084],
          [0, 1.425, 1.425, 0.072, 0.064, 0.074],
        ] },
        // round cheek over the big jaw muscle
        { name: 'jowl', mirror: true, bones: ['head'], segs: 8, cap0: 3, cap1: 3, capLen0: 0.9, capLen1: 0.9, keys: [
          [0.048, 1.84, 1.065, 0.028, 0.05, 0.05],
          [0.06, 1.765, 1.11, 0.04, 0.1, 0.1],
          [0.054, 1.685, 1.16, 0.032, 0.07, 0.07],
          [0.044, 1.635, 1.19, 0.02, 0.035, 0.035],
        ] },
        { name: 'mane', bones: ['mane1', 'mane2'], blend: 0.08, segs: 10, cap0: 2, cap1: 2, fuzz: 0.25, fuzzFreq: 14, damt: 3, dtile: 0.5, fl: 1, keys: [
          [0, 1.68, 0.46, 0.04, 0.05, 0.03, 1.8],
          [0, 1.79, 0.64, 0.05, 0.08, 0.04, 1.8],
          [0, 1.87, 0.8, 0.052, 0.085, 0.04, 1.8],
          [0, 1.94, 0.94, 0.048, 0.07, 0.04, 1.8],
          [0, 1.985, 1.04, 0.04, 0.05, 0.035, 1.8],
        ] },
        { name: 'forelock', bones: ['head'], segs: 8, cap1: 2, fuzz: 0.3, damt: 3, dtile: 0.5, keys: [
          [0, 2.0, 1.07, 0.035, 0.02, 0.02],
          [0, 1.965, 1.12, 0.04, 0.02, 0.02],
          [0, 1.9, 1.175, 0.032, 0.015, 0.015],
          [0, 1.85, 1.205, 0.018, 0.01, 0.01],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3'], blend: 0.06, segs: 12, cap1: 3, capLen1: 1.2, fuzz: 0.35, fuzzFreq: 12, damt: 3, dtile: 0.5, keys: [
          [0, 1.49, -0.93, 0.045, 0.05, 0.05],
          [0, 1.47, -1.0, 0.055, 0.065, 0.07],
          [0, 1.34, -1.08, 0.066, 0.08, 0.085],
          [0, 1.13, -1.12, 0.08, 0.085, 0.09],
          [0, 0.9, -1.135, 0.09, 0.075, 0.085],
          [0, 0.7, -1.12, 0.066, 0.055, 0.06],
        ] },
        // hind leg: big haunch and gaskin, pointed hock, flat cannon, round fetlock, sloped pastern, hoof
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.05, segs: 10, sub: 2, cap1: 2, capLen1: 0.3, keys: [
          [0.11, 1.38, -0.64, 0.17, 0.22, 0.28],
          [0.16, 1.16, -0.58, 0.15, 0.24, 0.25],
          [0.18, 0.98, -0.52, 0.1, 0.15, 0.14],
          [0.186, 0.82, -0.6, 0.068, 0.09, 0.095],
          [xH, 0.65, -0.73, 0.048, 0.05, 0.075],
          [xH, 0.55, -0.75, 0.04, 0.04, 0.045],
          [xH, 0.4, -0.745, 0.036, 0.038, 0.034],
          [xH, 0.25, -0.73, 0.047, 0.052, 0.05],
          [xH, 0.17, -0.705, 0.036, 0.038, 0.034],
          [xH, 0.1, -0.68, 0.044, 0.045, 0.044],
          [xH, 0.04, -0.668, 0.056, 0.064, 0.054],
          [xH, 0.008, -0.665, 0.06, 0.07, 0.056],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.05, segs: 10, sub: 2, cap1: 2, capLen1: 0.3, keys: [
          [0.12, 1.26, 0.4, 0.11, 0.15, 0.16],
          [0.16, 1.08, 0.33, 0.095, 0.125, 0.125],
          [xF, 0.95, 0.28, 0.078, 0.092, 0.088],
          [xF, 0.75, 0.275, 0.056, 0.065, 0.055],
          [xF, 0.58, 0.285, 0.045, 0.05, 0.045],
          [xF, 0.5, 0.29, 0.05, 0.053, 0.048],
          [xF, 0.42, 0.29, 0.04, 0.042, 0.036],
          [xF, 0.3, 0.293, 0.036, 0.038, 0.034],
          [xF, 0.24, 0.3, 0.047, 0.052, 0.05],
          [xF, 0.17, 0.322, 0.036, 0.038, 0.034],
          [xF, 0.1, 0.345, 0.044, 0.045, 0.044],
          [xF, 0.04, 0.357, 0.056, 0.064, 0.054],
          [xF, 0.008, 0.36, 0.06, 0.07, 0.056],
        ] },
        // cupped, pointed ears
        { name: 'ear', mirror: true, bones: ['earL'], segs: 10, sub: 3, keys: [
          [0.06, 1.965, 1.075, 0.032, 0.024, 0.016],
          [0.068, 2.02, 1.08, 0.035, 0.022, 0.012],
          [0.076, 2.075, 1.088, 0.026, 0.016, 0.009],
          [0.08, 2.12, 1.098, 0.004, 0.004, 0.003],
        ] },
      ],
      accent: [
        // nostrils
        { kind: 'sphere', bone: 'head', c: [0.05, 1.432, 1.452], r: 0.02, s: [0.55, 1.25, 0.55], mirror: true, col: 0x0C0908 },
      ],
      accentRough: 0.5,
      eyes: [{ bone: 'head', p: [0.098, 1.81, 1.19], r: 0.024, dir: [0.88, 0.1, 0.45], iris: 0x2A160C, irisR: 0.92, pupil: 'h', pupilR: 0.42, rim: 0x0E0806, lidCol: 0x3A2014 }],
      mouth: [0, 1.36, 1.46],
      paint(P, C) {
        const fine = noise(P.x * 300, P.y * 300, P.z * 300);
        switch (P.part) {
          case 'body': case 'head': case 'jowl': {
            cset(C, K.bay);
            cmix(C, K.bayDk, sstep(0.5, 0.95, P.ny) * 0.45);
            cmix(C, K.bayHi, sstep(0.1, 0.6, Math.abs(P.nx)) * sstep(-0.3, 0.4, P.ny) * 0.35);
            // dapple sheen on the hindquarters and shoulder, darker along the belly and in the elbow and flank creases
            cmix(C, K.bayHi, sstep(0.7, 0.9, noise(P.x * 8, P.y * 8, P.z * 8)) * 0.12);
            cmix(C, K.bayDk, sstep(-0.6, -0.95, P.ny) * 0.4);
            if (P.part === 'body') {
              // black mane line along the crest
              cmix(C, K.black, sstep(0.55, 0.85, P.ny * 0.7 - P.nz * 0.7) * sstep(0.5, 0.62, P.z) * sstep(1.55, 1.65, P.y) * 0.8);
            }
            if (P.part === 'head') {
              const fr = P.ny * 0.66 + P.nz * 0.75;
              // dark soft muzzle, darker around the eyes, small white blaze down the face
              cmix(C, K.muzzle, sstep(1.36, 1.41, P.z) * 0.9);
              cmix(C, K.bayDk, sstep(1.62, 1.52, P.y) * 0.4);
              const bl = sstep(0.75, 0.9, fr) * sstep(0.03, 0.012, Math.abs(P.x)) * sstep(1.52, 1.6, P.y) * sstep(1.93, 1.85, P.y);
              cmix(C, K.white, bl);
              if (P.z > 1.38) { C.fl = 0.2; C.ro = 0.5; }
            }
            if (P.part === 'jowl') cmix(C, K.bayHi, sstep(0.2, 0.8, Math.abs(P.nx)) * 0.2);
            C.ro = P.part === 'head' && P.z > 1.38 ? 0.5 : 0.62;
            C.fl = 0.3;
            break;
          }
          case 'mane': case 'forelock': case 'tail': cset(C, K.black); cmix(C, K.blackHi, grain(P, 40, 80) * 0.6); C.ro = 0.55; C.fl = 1; break;
          case 'hleg': case 'fleg': {
            cset(C, K.bay);
            cmix(C, K.bayHi, sstep(0.0, 0.8, P.nx) * 0.2);
            cmix(C, K.bayDk, sstep(0.0, -0.8, P.nx) * sstep(1.1, 0.9, P.y) * 0.3);
            // black points below the knees and hocks
            cmix(C, K.black, sstep(P.part === 'fleg' ? 0.68 : 0.76, P.part === 'fleg' ? 0.58 : 0.66, P.y));
            const hf = sstep(0.105, 0.092, P.y);
            cmix(C, K.hoof, hf);
            cmix(C, mixc(K.hoof, hex(0x5A524A), 0.6), hf * sstep(0.55, 0.85, noise(P.x * 40, P.y * 300, P.z * 40)) * 0.5);
            C.ro = P.y < 0.1 ? 0.42 : 0.62;
            C.fl = P.y < 0.1 ? 0 : 0.25;
            break;
          }
          case 'ear': cset(C, K.bayDk); cmix(C, K.earIn, sstep(0.0, 0.6, P.nz)); cmix(C, K.black, sstep(0.09, 0.14, P.arc)); break;
        }
        if (P.part !== 'mane' && P.part !== 'tail' && P.part !== 'forelock') cmul(C, 0.94 + 0.1 * fine);
      },
      // foal: big head, short shallow body, legs nearly as long as a grown horse's
      baby: { head: 1.35, muzzle: 0.7, eye: 1.12, ear: 0.8, neck: [0.72, 1.1], body: [0.95, 0.9, 0.78], leg: [0.98, 1.05], tail: 0.45 },
      anim: {
        type: 'legged', walk: 1.8, trot: 3.6, canter: 5.6, run: 8.5, stride: 1.75, strideMax: 2.6,
        duty: [0.65, 0.47, 0.32], dutyC: 0.4, lift: [0.16, 0.13], flexF: 1.8, flexH: 1.1,
        gaits: { w: [0.25, 0.75, 0.0, 0.5], t: [0.5, 1.0, 0.0, 0.5], c: [0.32, 0.62, 0.0, 0.32], g: [0.45, 0.55, 0.0, 0.1] },
        bob: [0.014, 0.035, 0.055], pitchRun: 0.07, flexRun: 0.04, roll: 0.025,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.5, 0.32, 0.18], nod: 0.06, runNeck: 0.22, trotNeck: 0.06,
        eatPitch: 0.1, eatDrop: 0.06, chestEat: 0.06, eatElev: [-58, -82, -95], eatSplay: [0.12, 0.18],
        tail: ['tail1', 'tail2', 'tail3'], tailRun: [0.45, 0.25, 0.15], tailIdle: [0, 0, 0], tailSway: 0.08, tailFlick: 0.35, tailWalk: 0.06,
        mane: ['mane1', 'mane2'], ears: ['earL', 'earR'], floatDepth: 1.7, swimHead: -0.5, paddleR: 0.2,
        sleep: { style: 'fold', neck: [0.15, 0.55], tail: [0.5, 0.55] },
        wag: 0.3, happyHop: 0,
      },
    };
  };

  // ===== PIG (pink farm pig) =====
  SPEC.pig = () => {
    const xF = 0.12, xH = 0.12;
    const K = { pink: hex(0xE9AE9E), pinkLt: hex(0xF4CBBD), pinkDk: hex(0xC98476), patch: hex(0x8E6A5E), snout: hex(0xDD9488), nostril: hex(0x5A2A26), hoof: hex(0x7A6058), hair: hex(0xF3E6DC) };
    const curl = () => {
      const pts = [], radii = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14, a = u * TAU * 1.6, r = 0.028 * (1 - u * 0.45);
        pts.push([Math.sin(a) * r, 0.53 + (1 - Math.cos(a)) * r * 0.6 + u * 0.03, -0.585 - u * 0.03 - Math.sin(a) * r * 0.2]);
        radii.push(lerp(0.011, 0.005, u));
      }
      return tubePart(pts, radii, 6, true);
    };
    return {
      size: { length: 1.2, height: 0.7, radius: 0.27, eyeHeight: 0.54 },
      tex: [256, 256], rough: 0.7,
      detail: { kind: 'skin', tile: 0.05, amt: 0.08, bump: 0.25, sheen: 0.18 },
      bones: [
        ['hips', null, 0, 0.44, -0.3],
        ['chest', 'hips', 0, 0.44, 0.2],
        ['neck', 'chest', 0, 0.46, 0.34],
        ['head', 'neck', 0, 0.48, 0.44],
        ['tail1', 'hips', 0, 0.52, -0.5],
        ['thighL', 'hips', xH, 0.38, -0.32, 1],
        ['shinL', 'thighL', xH, 0.2482, -0.25, 1],
        ['hmetaL', 'shinL', xH, 0.1561, -0.34, 1],
        ['hpawL', 'hmetaL', xH, 0.035, -0.32, 1],
        ['armL', 'chest', xF, 0.34, 0.26, 1],
        ['foreL', 'armL', xF, 0.23, 0.22, 1],
        ['fmetaL', 'foreL', xF, 0.1297, 0.25, 1],
        ['fpawL', 'fmetaL', xF, 0.035, 0.26, 1],
        ['earL', 'head', 0.08, 0.6, 0.48, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.06, segs: 16, cap0: 4, capLen0: 0.7, keys: [
          [0, 0.46, -0.52, 0.12, 0.12, 0.13],
          [0, 0.46, -0.45, 0.2, 0.2, 0.21],
          [0, 0.45, -0.3, 0.25, 0.24, 0.27],
          [0, 0.44, -0.05, 0.26, 0.245, 0.28],
          [0, 0.44, 0.18, 0.245, 0.235, 0.265],
          [0, 0.46, 0.33, 0.2, 0.2, 0.21],
          [0, 0.48, 0.44, 0.16, 0.16, 0.16],
        ] },
        // big wedge head with heavy jowls, ending in a straight snout cylinder
        { name: 'head', bones: ['head'], segs: 16, cap1: 1, keys: [
          [0, 0.49, 0.38, 0.15, 0.15, 0.16],
          [0, 0.5, 0.47, 0.135, 0.13, 0.175],
          [0, 0.485, 0.56, 0.105, 0.1, 0.13],
          [0, 0.46, 0.64, 0.076, 0.075, 0.085],
          [0, 0.445, 0.7, 0.062, 0.062, 0.064],
          [0, 0.44, 0.745, 0.06, 0.06, 0.06],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [0.08, 0.42, -0.33, 0.11, 0.15, 0.15],
          [0.105, 0.2883, -0.3, 0.09, 0.11, 0.11],
          [xH, 0.218, -0.31, 0.062, 0.068, 0.068],
          [xH, 0.1478, -0.33, 0.05, 0.052, 0.052],
          [xH, 0.07, -0.32, 0.043, 0.045, 0.045],
          [xH, 0.03, -0.3, 0.042, 0.04, 0.036],
          [xH, 0.01, -0.29, 0.04, 0.034, 0.024],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [0.08, 0.38, 0.25, 0.1, 0.14, 0.14],
          [0.105, 0.2673, 0.23, 0.08, 0.095, 0.095],
          [xF, 0.1993, 0.24, 0.058, 0.062, 0.062],
          [xF, 0.1297, 0.25, 0.048, 0.05, 0.05],
          [xF, 0.07, 0.26, 0.042, 0.044, 0.044],
          [xF, 0.03, 0.28, 0.042, 0.04, 0.036],
          [xF, 0.01, 0.29, 0.04, 0.034, 0.024],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.065, 0.6, 0.46, 0.052, 0.016, 0.012],
          [0.088, 0.652, 0.49, 0.066, 0.014, 0.01],
          [0.105, 0.698, 0.535, 0.055, 0.012, 0.009],
          [0.116, 0.728, 0.58, 0.028, 0.01, 0.007],
          [0.119, 0.736, 0.6, 0.004, 0.003, 0.003],
        ] },
      ],
      accent: [
        // snout disc with two nostrils
        { kind: 'loft', bone: 'head', segs: 16, col: 0xD98E84, cap1: 1, keys: [[0, 0.44, 0.742, 0.061, 0.061, 0.061], [0, 0.44, 0.762, 0.063, 0.062, 0.062]] },
        { kind: 'sphere', bone: 'head', c: [0.02, 0.437, 0.765], r: 0.011, s: [0.75, 1.15, 0.35], mirror: true, col: 0x4A2420 },
        { kind: 'raw', bone: 'tail1', make: curl, col: 0xE8A898 },
      ],
      accentRough: 0.55,
      eyes: [{ bone: 'head', p: [0.09, 0.53, 0.55], r: 0.0135, dir: [0.75, 0.25, 0.6], iris: 0x6A4A30, irisR: 0.8, pupilR: 0.42, lid: [0.55, -0.6, 0.25] }],
      mouth: [0, 0.385, 0.735],
      paint(P, C) {
        const fine = noise(P.x * 400, P.y * 400, P.z * 400);
        cset(C, K.pink);
        cmix(C, K.pinkLt, sstep(-0.2, -0.8, P.ny) * 0.5);
        cmix(C, K.pinkDk, sstep(0.6, 0.95, P.ny) * 0.2);
        if (P.part === 'body') {
          // a few soft darker patches on the back and flank
          const pt = fbm(P.x * 5 + 3, P.y * 5, P.z * 5, 3);
          cmix(C, K.patch, sstep(0.6, 0.72, pt) * sstep(-0.2, 0.3, P.ny) * 0.55);
        }
        if (P.part === 'head') {
          cmix(C, K.snout, sstep(0.64, 0.72, P.z) * 0.6);
          // pinker, rosier skin around the eyes and wrinkles over the snout
          const ex = Math.abs(P.x) - 0.091, ey = P.y - 0.53, ez = P.z - 0.55;
          cmix(C, K.pinkDk, sstep(0.03, 0.015, Math.sqrt(ex * ex + ey * ey + ez * ez)) * 0.35);
          cmix(C, K.pinkDk, sstep(0.6, 0.9, Math.sin(P.z * 380)) * sstep(0.62, 0.66, P.z) * sstep(0.72, 0.7, P.z) * sstep(0.2, 0.6, P.ny) * 0.4);
        }
        if (P.part === 'ear') { cmix(C, K.pinkDk, sstep(0.0, 0.6, -P.ny) * 0.4); cmix(C, hex(0xF0B8A8), sstep(0.0, 0.6, P.ny) * sstep(0.03, 0.08, P.arc) * 0.4); }
        if (P.part === 'hleg' || P.part === 'fleg') { cmix(C, K.hoof, sstep(0.05, 0.035, P.y)); cmix(C, K.pinkDk, sstep(0.12, 0.06, P.y) * sstep(0.05, 0.06, P.y) * 0.3); }
        // sparse pale bristles and a little mottling
        cmul(C, 0.95 + 0.07 * fine);
        cmix(C, K.hair, sstep(0.86, 0.95, noise(P.x * 900, P.y * 900, P.z * 900)) * 0.35);
        C.ro = P.part === 'head' && P.z > 0.7 ? 0.42 : 0.6;
      },
      baby: { head: 1.35, muzzle: 0.75, eye: 1.15, ear: 0.82, body: [1.05, 1.05, 0.85], leg: [0.85, 1.05], tail: 0.6 },
      // the sculpted piglet: a bigger head with a short snout and big ears on a short, round body
      modelSpec: { baby: { head: 1.52, muzzle: 0.58, eye: 1.12, ear: 1.0, body: [1.1, 1.12, 0.74], leg: [0.85, 0.95], tail: 0.6 } },
      anim: {
        type: 'legged', walk: 1.0, trot: 2.0, run: 4.0, stride: 0.55, strideMax: 2.2,
        duty: [0.64, 0.4, 0.38], lift: [0.05, 0.05], flexF: 1.2, flexH: 0.8,
        bob: [0.01, 0.022, 0.035], pitchRun: 0.06, flexRun: 0.05, roll: 0.05,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.05, runNeck: 0.1, eatPitch: 0.12, eatElev: [-35, -70], eatY: 0.03,
        chew: 0.05, chewRate: 9,
        tail: ['tail1'], tailSway: 0.15, tailWalk: 0.1, wag: 0.6, ears: ['earL', 'earR'], earBack: 0.4, earSick: 0.3, earDroop: 0.1,
        floatDepth: 0.58, swimHead: -0.35,
        sleep: { style: 'fold', neck: [0.25, 0.4], tail: [0, 0], roll: 0.35, front: [0.35, 0.0, 0.2], hind: [0.2, -1.3, 0.25] },
      },
    };
  };

  // ===== GOAT (white and tan dairy goat) =====
  SPEC.goat = () => {
    const xF = 0.085, xH = 0.085;
    // Toggenburg colors: light brown coat, white face stripes, muzzle, ear rims, socks and rump
    const K = { white: hex(0xEFEBE2), cream: hex(0xD8CBB4), tan: hex(0x8A6440), tanDk: hex(0x5A3F28), hoof: hex(0x34302C), nose: hex(0x5A4A44), earIn: hex(0xD2B2A0), horn: 0x8C8070 };
    const horn = (x, y) => mixc(hex(0x5E554A), hex(0xB4A890), sstep(0.95, 1.04, y));
    return {
      size: { length: 1.1, height: 0.97, radius: 0.22, eyeHeight: 0.88 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'fur', tile: 0.035, amt: 0.16, bump: 0.28, sheen: 0.28 },
      shell: { parts: ['body', 'head', 'beard', 'tail'], d1: ['beard'], n1: 2, len: 0.01, n: 3 },
      bones: [
        ['hips', null, 0, 0.6, -0.3],
        ['chest', 'hips', 0, 0.6, 0.2],
        ['neck', 'chest', 0, 0.66, 0.3],
        ['neck2', 'neck', 0, 0.75, 0.37],
        ['head', 'neck2', 0, 0.84, 0.41],
        ['horn', 'head', 0, 0.92, 0.42],
        ['tail1', 'hips', 0, 0.66, -0.46],
        ['thighL', 'hips', xH, 0.58, -0.31, 1],
        ['shinL', 'thighL', xH, 0.3983, -0.22, 1],
        ['hmetaL', 'shinL', xH, 0.3038, -0.36, 1],
        ['hpawL', 'hmetaL', xH, 0.06, -0.34, 1],
        ['armL', 'chest', xF, 0.54, 0.25, 1],
        ['foreL', 'armL', xF, 0.3911, 0.2, 1],
        ['fmetaL', 'foreL', xF, 0.24, 0.23, 1],
        ['fpawL', 'fmetaL', xF, 0.06, 0.23, 1],
        ['earL', 'head', 0.042, 0.912, 0.4, 1],
      ],
      fur: [
        // straight back, angular hips, deep barrel; slim neck
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.05, segs: 14, cap0: 3, capLen0: 0.7, keys: [
          [0, 0.625, -0.47, 0.05, 0.045, 0.05],
          [0, 0.625, -0.42, 0.12, 0.09, 0.14, 2.3],
          [0, 0.62, -0.3, 0.16, 0.12, 0.2, 2.3],
          [0, 0.6, -0.05, 0.17, 0.125, 0.235, 2.2],
          [0, 0.61, 0.15, 0.16, 0.135, 0.235, 2.2],
          [0, 0.645, 0.28, 0.12, 0.125, 0.16],
          [0, 0.72, 0.35, 0.074, 0.085, 0.095],
          [0, 0.8, 0.385, 0.058, 0.064, 0.066],
          [0, 0.87, 0.4, 0.05, 0.055, 0.052],
        ] },
        // wedge head, face sloping down, narrow muzzle
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.55, keys: [
          [0, 0.915, 0.385, 0.048, 0.045, 0.05],
          [0, 0.9, 0.43, 0.058, 0.045, 0.068],
          [0, 0.865, 0.48, 0.05, 0.038, 0.06],
          [0, 0.82, 0.525, 0.04, 0.032, 0.045],
          [0, 0.775, 0.565, 0.032, 0.028, 0.034],
          [0, 0.745, 0.59, 0.027, 0.025, 0.028],
        ] },
        { name: 'beard', bones: ['head'], segs: 8, cap1: 2, fuzz: 0.45, damt: 2.5, dtile: 0.5, keys: [
          [0, 0.762, 0.535, 0.016, 0.012, 0.012],
          [0, 0.715, 0.527, 0.014, 0.01, 0.011],
          [0, 0.67, 0.52, 0.006, 0.005, 0.005],
        ] },
        { name: 'tail', bones: ['tail1'], segs: 8, cap1: 2, keys: [
          [0, 0.65, -0.45, 0.02, 0.015, 0.015],
          [0, 0.69, -0.49, 0.024, 0.012, 0.016],
          [0, 0.745, -0.5, 0.012, 0.008, 0.01],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [0.055, 0.64, -0.32, 0.068, 0.115, 0.115],
          [0.075, 0.49, -0.28, 0.062, 0.088, 0.088],
          [xH, 0.3983, -0.24, 0.04, 0.046, 0.044],
          [xH, 0.3489, -0.3, 0.028, 0.033, 0.035],
          [xH, 0.3038, -0.36, 0.022, 0.025, 0.03],
          [xH, 0.18, -0.35, 0.018, 0.019, 0.019],
          [xH, 0.08, -0.34, 0.019, 0.021, 0.022],
          [xH, 0.03, -0.32, 0.018, 0.024, 0.017],
          [xH, 0.008, -0.305, 0.016, 0.02, 0.013],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [0.055, 0.58, 0.26, 0.05, 0.075, 0.075],
          [0.075, 0.4617, 0.22, 0.048, 0.06, 0.058],
          [xF, 0.384, 0.21, 0.034, 0.037, 0.035],
          [xF, 0.3195, 0.22, 0.025, 0.027, 0.025],
          [xF, 0.24, 0.23, 0.024, 0.026, 0.024],
          [xF, 0.14, 0.23, 0.018, 0.019, 0.019],
          [xF, 0.08, 0.232, 0.019, 0.021, 0.022],
          [xF, 0.03, 0.245, 0.018, 0.024, 0.017],
          [xF, 0.008, 0.258, 0.016, 0.02, 0.013],
        ] },
        // ears held out to the sides
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.04, 0.915, 0.4, 0.017, 0.012, 0.008],
          [0.075, 0.905, 0.402, 0.027, 0.011, 0.007],
          [0.11, 0.89, 0.398, 0.024, 0.009, 0.006],
          [0.135, 0.876, 0.392, 0.007, 0.005, 0.004],
        ] },
      ],
      accent: [
        { kind: 'tube', bone: 'horn', pts: [[0.024, 0.935, 0.43], [0.031, 0.98, 0.415], [0.038, 1.012, 0.385], [0.043, 1.027, 0.345], [0.043, 1.022, 0.31]], radii: [0.012, 0.0105, 0.0085, 0.006, 0.003], segs: 7, mirror: true, colFn: horn },
        // nostrils
        { kind: 'sphere', bone: 'head', c: [0.011, 0.752, 0.603], r: 0.0045, s: [0.6, 1.1, 0.4], mirror: true, col: 0x2A201C },
        // throat wattles
        { kind: 'tube', bone: 'neck2', mirror: true, pts: [[0.016, 0.7, 0.385], [0.019, 0.68, 0.392], [0.021, 0.66, 0.395]], radii: [0.006, 0.0075, 0.006], segs: 6, col: 0x96744E },
      ],
      accentRough: 0.5,
      eyes: [{ bone: 'head', p: [0.054, 0.9, 0.448], r: 0.0115, dir: [0.85, 0.15, 0.45], iris: 0xC79A3A, pupil: 'h', irisR: 0.9, pupilR: 0.44, lid: [0.6, -0.65, 0.2] }],
      mouth: [0, 0.73, 0.585],
      paint(P, C) {
        const fine = noise(P.x * 380, P.y * 380, P.z * 380);
        cset(C, K.tan);
        cmix(C, K.tanDk, sstep(0.5, 0.95, P.ny) * 0.35);
        cmix(C, K.cream, sstep(-0.3, -0.8, P.ny) * 0.35);
        switch (P.part) {
          case 'body': {
            // white rump around the tail, darker dorsal line
            cmix(C, K.white, sstep(-0.39, -0.45, P.z) * sstep(0.7, -0.1, P.ny) * 0.9);
            cmix(C, K.tanDk, sstep(0.9, 0.98, P.ny) * 0.4);
            break;
          }
          case 'head': {
            // two white stripes from above the eyes down the face, white muzzle, dark nose
            const fr = P.ny * 0.77 + P.nz * 0.64, sx = Math.abs(Math.abs(P.x) - 0.026);
            cmix(C, K.white, sstep(0.012, 0.006, sx) * sstep(-0.1, 0.35, fr) * sstep(0.42, 0.45, P.z) * sstep(0.56, 0.54, P.z));
            cmix(C, K.white, sstep(0.545, 0.565, P.z) * 0.9);
            cmix(C, K.nose, sstep(0.585, 0.6, P.z) * sstep(-0.3, 0.2, fr));
            if (P.z > 0.58) { C.ro = 0.45; C.fl = 0; }
            break;
          }
          case 'beard': cset(C, K.tanDk); cmix(C, K.tan, grain(P, 30, 60) * 0.4); C.fl = 1; break;
          case 'ear': cset(C, K.tan); cmix(C, K.earIn, sstep(0.0, 0.6, P.nz) * 0.6); cmix(C, K.white, sstep(0.07, 0.09, P.arc) * 0.8 + sstep(0.75, 0.95, Math.abs(P.sd)) * 0.7); C.fl = 0.2; break;
          case 'tail': cmix(C, K.white, sstep(0.0, -0.6, P.ny)); break;
          case 'hleg': case 'fleg': {
            cmix(C, K.white, sstep(P.part === 'fleg' ? 0.33 : 0.36, P.part === 'fleg' ? 0.27 : 0.3, P.y));
            cmix(C, K.white, sstep(0.1, -0.6, P.nx) * sstep(0.35, 0.45, P.y) * 0.6);
            cmix(C, K.hoof, sstep(0.045, 0.03, P.y));
            if (P.y < 0.04) { C.ro = 0.4; C.fl = 0; } else C.fl = 0.3;
            break;
          }
        }
        cmul(C, 0.92 + 0.12 * grain(P, 80, 30) + 0.04 * (fine - 0.5));
        if (C.ro > 0.5) C.ro = 0.86;
        if (P.part === 'body') C.fl = 0.6;
        if (P.part === 'head' && P.z <= 0.58) C.fl = 0.3;
      },
      baby: { head: 1.35, muzzle: 0.72, eye: 1.12, ear: 0.85, neck: [0.8, 1.1], body: [1.0, 1.05, 0.8], leg: [0.95, 1.05], tail: 0.7 },
      anim: {
        type: 'legged', walk: 1.2, trot: 2.4, run: 5.0, stride: 0.75, strideMax: 2.5,
        duty: [0.64, 0.413, 0.34], lift: [0.07, 0.06], flexF: 1.7, flexH: 1.0,
        gaits: { g: [0.06, 0.1, 0.0, 0.04] }, pronk: 0.09,
        bob: [0.008, 0.02, 0.03], pitchRun: 0.1, flexRun: 0.06, roll: 0.03,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.5, 0.3, 0.2], nod: 0.05, runNeck: 0.15,
        eatPitch: 0.12, eatDrop: 0.03, eatElev: [-60, -82, -95], eatSplay: [0.15, 0.1], chestEat: 0.05,
        chew: 0.06, chewRate: 7,
        tail: ['tail1'], tailIdle: [0.3], tailRun: [0.5], tailSway: 0.1, tailFlick: 0.6, wag: 0.8,
        ears: ['earL', 'earR'], earBack: 0.6, floatDepth: 0.7, swimHead: -0.45, happyHop: 0.12,
        sleep: { style: 'fold', neck: [1.2, 0.25], tail: [0, -0.2] },
      },
    };
  };

  // ===== OTTER (North American river otter) =====
  SPEC.otter = () => {
    const xF = 0.06, xH = 0.065;
    const K = { brown: hex(0x3E2B1E), brownHi: hex(0x60442F), dark: hex(0x221710), throat: hex(0xA8957C), belly: hex(0x52402F), nose: 0x1A1412 };
    return {
      size: { length: 1.1, height: 0.3, radius: 0.12, eyeHeight: 0.23 },
      tex: [256, 512], rough: 0.5, orm: true,
      detail: { kind: 'fur', tile: 0.02, amt: 0.12, bump: 0.22, sheen: 0.18 },
      bones: [
        ['hips', null, 0, 0.16, -0.12],
        ['chest', 'hips', 0, 0.13, 0.13],
        ['neck', 'chest', 0, 0.14, 0.25],
        ['head', 'neck', 0, 0.165, 0.32],
        ['tail1', 'hips', 0, 0.14, -0.27],
        ['tail2', 'tail1', 0, 0.11, -0.42],
        ['tail3', 'tail2', 0, 0.075, -0.56],
        ['thighL', 'hips', xH, 0.13, -0.13, 1],
        ['shinL', 'thighL', xH, 0.075, -0.09, 1],
        ['hmetaL', 'shinL', xH, 0.03, -0.14, 1],
        ['hpawL', 'hmetaL', xH, 0.01, -0.1, 1],
        ['armL', 'chest', xF, 0.105, 0.16, 1],
        ['foreL', 'armL', xF, 0.065, 0.145, 1],
        ['fmetaL', 'foreL', xF, 0.025, 0.16, 1],
        ['fpawL', 'fmetaL', xF, 0.01, 0.18, 1],
        ['earL', 'head', 0.052, 0.208, 0.3, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.04, segs: 14, keys: [
          [0, 0.145, -0.26, 0.066, 0.06, 0.06],
          [0, 0.158, -0.18, 0.084, 0.08, 0.078],
          [0, 0.162, -0.08, 0.09, 0.088, 0.084],
          [0, 0.148, 0.06, 0.086, 0.08, 0.078],
          [0, 0.138, 0.18, 0.076, 0.07, 0.068],
          [0, 0.152, 0.26, 0.068, 0.062, 0.064],
          [0, 0.166, 0.31, 0.064, 0.056, 0.056],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 3, capLen1: 0.7, keys: [
          [0, 0.168, 0.275, 0.062, 0.056, 0.054, 2.2],
          [0, 0.176, 0.318, 0.07, 0.054, 0.05, 2.4],
          [0, 0.172, 0.365, 0.06, 0.042, 0.044, 2.4],
          [0, 0.163, 0.405, 0.047, 0.032, 0.036, 2.3],
          [0, 0.158, 0.432, 0.037, 0.026, 0.029, 2.2],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3'], blend: 0.03, segs: 12, cap1: 2, keys: [
          [0, 0.152, -0.17, 0.08, 0.075, 0.072],
          [0, 0.147, -0.24, 0.072, 0.066, 0.064],
          [0, 0.138, -0.3, 0.06, 0.052, 0.053],
          [0, 0.115, -0.42, 0.042, 0.034, 0.036],
          [0, 0.085, -0.55, 0.026, 0.021, 0.022],
          [0, 0.065, -0.66, 0.012, 0.011, 0.011],
          [0, 0.058, -0.71, 0.003, 0.003, 0.003],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.02, segs: 10, cap1: 2, keys: [
          [0.045, 0.14, -0.13, 0.04, 0.05, 0.05],
          [0.06, 0.1, -0.11, 0.032, 0.036, 0.036],
          [xH, 0.072, -0.095, 0.024, 0.026, 0.026],
          [xH, 0.045, -0.12, 0.019, 0.019, 0.019],
          [xH, 0.022, -0.135, 0.024, 0.012, 0.01],
          [xH, 0.012, -0.105, 0.028, 0.008, 0.007],
          [xH, 0.01, -0.07, 0.024, 0.007, 0.006],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.02, segs: 10, cap1: 2, keys: [
          [0.045, 0.125, 0.16, 0.034, 0.042, 0.042],
          [0.058, 0.09, 0.15, 0.026, 0.028, 0.028],
          [xF, 0.06, 0.148, 0.02, 0.021, 0.021],
          [xF, 0.035, 0.155, 0.017, 0.017, 0.017],
          [xF, 0.015, 0.17, 0.019, 0.01, 0.009],
          [xF, 0.01, 0.195, 0.016, 0.007, 0.006],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 2, cap1: 2, keys: [
          [0.05, 0.206, 0.3, 0.012, 0.009, 0.006],
          [0.06, 0.214, 0.296, 0.011, 0.008, 0.005],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.172, 0.444], r: 0.014, s: [1.35, 0.85, 0.7], col: 0x1A1412 },
        { kind: 'sphere', bone: 'head', c: [0.022, 0.156, 0.42], r: 0.016, s: [1.0, 0.75, 0.8], mirror: true, col: 0x8C7660 },
        ...[[0.012, 0.0], [0.016, -0.004], [0.02, -0.008]].map((w) => ({ kind: 'tube', bone: 'head', mirror: true, pts: [[0.03, 0.158 + w[1], 0.42], [0.055 + w[0], 0.156 + w[1], 0.415], [0.08 + w[0], 0.151 + w[1], 0.405]], radii: [0.0011, 0.0008, 0.0004], segs: 3, col: 0xD8D0C0 })),
      ],
      accentRough: 0.35,
      eyes: [{ bone: 'head', p: [0.049, 0.191, 0.36], r: 0.0088, dir: [0.7, 0.4, 0.6], iris: 0x1A120C, irisR: 0.95, pupilR: 0.55, lid: [0.75, -0.75, 0.15] }],
      mouth: [0, 0.148, 0.435],
      paint(P, C) {
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        cset(C, K.brown);
        cmix(C, K.dark, sstep(0.5, 0.95, P.ny) * 0.35);
        cmix(C, K.brownHi, sstep(0.2, 0.7, Math.abs(P.nx)) * 0.25);
        cmix(C, K.belly, sstep(-0.3, -0.85, P.ny) * 0.6);
        if (P.part === 'head' || (P.part === 'body' && P.z > 0.16)) cmix(C, K.throat, sstep(-0.1, -0.6, P.ny) * sstep(0.16, 0.25, P.z));
        if (P.part === 'head') cmix(C, K.throat, sstep(0.38, 0.42, P.z) * sstep(0.1, -0.4, P.ny) * 0.8);
        if (P.part === 'hleg' || P.part === 'fleg') cmix(C, K.dark, sstep(0.05, 0.02, P.y) * 0.5);
        cmul(C, 0.93 + 0.1 * grain(P, 140, 40) + 0.04 * (fine - 0.5));
        // sleek wet-looking coat
        C.ro = 0.55 + 0.12 * fine; C.me = 0;
      },
      baby: { head: 1.4, muzzle: 0.75, eye: 1.12, ear: 1.0, body: [1.12, 1.12, 0.82], leg: [0.85, 1.15], tail: 0.6 },
      anim: {
        type: 'legged', walk: 0.8, trot: 1.6, run: 3.5, stride: 0.28, strideMax: 2.6,
        duty: [0.62, 0.45, 0.32], lift: [0.03, 0.03], flexF: 1.2, flexH: 0.7,
        gaits: { t: [0.5, 0.55, 0.0, 0.05], g: [0.42, 0.48, 0.0, 0.04] },
        bob: [0.004, 0.012, 0.02], pitchRun: 0.18, flexRun: 0.32, roll: 0.03,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.04, runNeck: 0.15, eatY: 0.02, eatElev: [-35, -60], chew: 0.06, chewRate: 11,
        tail: ['tail1', 'tail2', 'tail3'], tailSway: 0.12, tailWalk: 0.1, tailRun: [0.05, 0.05, 0], tailIdle: [-0.18, -0.1, 0.05], ears: ['earL', 'earR'], earBack: 0.2,
        floatDepth: 0.15, swimHead: -0.3, swimPitch: -0.04, swimWave: 0.16, paddle: 1.5, tailSwim: 0.05,
        swimTuck: { f: [0.75, -0.25, 1.6, 0.7], h: [1.1, -0.95, -1.4, 0.9] },
        backFloat: { neck: 0.55 },
        sleep: { style: 'curl', neck: [2.4, 0.4], tail: [2.0, -0.05] },
        wag: 0.3,
      },
    };
  };

  // ===== HEDGEHOG =====
  SPEC.hedgehog = () => {
    const xF = 0.038, xH = 0.04;
    const K = { fur: hex(0x8C7258), furLt: hex(0xC2AE92), face: hex(0x7A604A), mask: hex(0x4A382A), skin: hex(0x5A4636), nose: 0x141010 };
    // spine coat: a dense brush of short three-sided spines on the upper dome, lying back toward the rump.
    // Dark at the root, cream at the tip (vertex colors).
    const spines = () => {
      const pos = [], idx = [], col = [], wts = [];
      const N = 1500, cBase = hex(0x2E2118), cTip = hex(0xEADCC0);
      for (let i = 0; i < N; i++) {
        // golden-spiral points on a sphere, kept to the upper dome
        const u = (i + 0.5) / N, th = Math.acos(1 - 2 * u), ph = i * 2.39996 + 0.3;
        const ny = Math.cos(th), sx = Math.sin(th) * Math.cos(ph), sz = Math.sin(th) * Math.sin(ph);
        const zc = -0.022 + sz * 0.1;
        if (zc > 0.074 || ny < -0.26 || (zc > 0.058 && ny < 0.25)) continue;
        const ry = 0.064, rx = 0.072;
        const base = new THREE.Vector3(sx * rx, 0.066 + ny * ry * (ny > 0 ? 1 : 0.8), zc);
        const n = new THREE.Vector3(sx, ny * 1.2, sz * 0.7).normalize();
        const j1 = hash3(i, 5, 9), j2 = hash3(i, 3, 1);
        const d = n.clone().multiplyScalar(0.38 + 0.2 * j2).add(new THREE.Vector3((j1 - 0.5) * 0.3, 0.05, -0.9)).normalize();
        const len = 0.014 + 0.007 * j1, r = 0.0017;
        const a1 = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.9 ? AY : AX).normalize(), a2 = new THREE.Vector3().crossVectors(d, a1);
        const b0 = pos.length / 3, tw = hash3(i, 2, 7) * TAU;
        for (let k = 0; k < 3; k++) {
          const a = tw + (k / 3) * TAU, q = base.clone().addScaledVector(a1, Math.cos(a) * r).addScaledVector(a2, Math.sin(a) * r);
          pos.push(q.x, q.y, q.z); col.push(cBase);
        }
        const tip = base.clone().addScaledVector(d, len);
        pos.push(tip.x, tip.y, tip.z); col.push(mixc(cTip, hex(0xB89C78), j2 * 0.5));
        for (let k = 0; k < 3; k++) idx.push(b0 + k, b0 + ((k + 1) % 3), b0 + 3);
        const z = base.z, w = z > 0.03 ? [['chest', 1 - sstep(0.03, 0.07, z)], ['neck', sstep(0.03, 0.07, z)]] : z > -0.06 ? [['hips', sstep(0.03, -0.01, z)], ['chest', sstep(-0.01, 0.03, z)]] : [['rump', sstep(-0.06, -0.1, z)], ['hips', 1 - sstep(-0.06, -0.1, z)]];
        for (let q = 0; q < 4; q++) wts.push(w);
      }
      const nrm = computeNormals(pos, idx);
      return { pos, nrm, idx, col, wts };
    };
    const sp = spines();
    return {
      size: { length: 0.25, height: 0.14, radius: 0.08, eyeHeight: 0.08 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'fur', tile: 0.01, amt: 0.2, bump: 0.3, sheen: 0.25 },
      shell: { parts: ['body'], len: 0.008, n: 3, lean: 0.8 },
      bones: [
        ['hips', null, 0, 0.07, -0.025],
        ['rump', 'hips', 0, 0.07, -0.065],
        ['chest', 'hips', 0, 0.068, 0.025],
        ['neck', 'chest', 0, 0.062, 0.07],
        ['head', 'neck', 0, 0.06, 0.088],
        ['thighL', 'hips', xH, 0.045, -0.045, 1],
        ['shinL', 'thighL', xH + 0.002, 0.028, -0.035, 1],
        ['hmetaL', 'shinL', xH + 0.002, 0.012, -0.05, 1],
        ['hpawL', 'hmetaL', xH + 0.002, 0.004, -0.04, 1],
        ['armL', 'chest', xF, 0.045, 0.045, 1],
        ['foreL', 'armL', xF + 0.002, 0.028, 0.045, 1],
        ['fmetaL', 'foreL', xF + 0.002, 0.011, 0.05, 1],
        ['fpawL', 'fmetaL', xF + 0.002, 0.004, 0.056, 1],
        ['earL', 'head', 0.026, 0.084, 0.1, 1],
      ],
      fur: [
        { name: 'body', bones: ['rump', 'hips', 'chest', 'neck', 'head'], blend: 0.015, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.065, -0.115, 0.04, 0.035, 0.03],
          [0, 0.068, -0.09, 0.064, 0.058, 0.045],
          [0, 0.07, -0.03, 0.072, 0.064, 0.05],
          [0, 0.068, 0.03, 0.068, 0.06, 0.048],
          [0, 0.064, 0.07, 0.05, 0.045, 0.04],
          [0, 0.062, 0.09, 0.036, 0.034, 0.032],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.064, 0.075, 0.034, 0.032, 0.03],
          [0, 0.062, 0.1, 0.033, 0.03, 0.028],
          [0, 0.056, 0.12, 0.022, 0.02, 0.019],
          [0, 0.051, 0.136, 0.013, 0.012, 0.012],
          [0, 0.049, 0.145, 0.008, 0.008, 0.008],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.006, segs: 8, cap1: 2, keys: [
          [xH - 0.008, 0.05, -0.045, 0.014, 0.016, 0.016],
          [xH, 0.03, -0.037, 0.01, 0.011, 0.011],
          [xH + 0.002, 0.013, -0.045, 0.008, 0.008, 0.008],
          [xH + 0.002, 0.005, -0.03, 0.009, 0.005, 0.004],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.006, segs: 8, cap1: 2, keys: [
          [xF - 0.008, 0.05, 0.045, 0.013, 0.015, 0.015],
          [xF, 0.03, 0.045, 0.009, 0.01, 0.01],
          [xF + 0.002, 0.012, 0.05, 0.0075, 0.0075, 0.0075],
          [xF + 0.002, 0.005, 0.062, 0.009, 0.005, 0.004],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 2, cap1: 2, keys: [
          [0.025, 0.082, 0.1, 0.008, 0.006, 0.004],
          [0.03, 0.09, 0.098, 0.008, 0.006, 0.004],
        ] },
      ],
      accent: [
        { kind: 'raw', make: () => sp, vcol: (v) => sp.col[v], weights: (v) => sp.wts[v], babyCol: 0xEFE6D6 },
        { kind: 'sphere', bone: 'head', c: [0, 0.05, 0.149], r: 0.0062, s: [1.2, 0.9, 0.8], col: 0x141010 },
      ],
      accentRough: 0.6,
      eyes: [{ bone: 'head', p: [0.021, 0.07, 0.11], r: 0.0056, dir: [0.8, 0.3, 0.5], iris: 0x140C08, irisR: 0.95, pupilR: 0.6, lid: [0.8, -0.8, 0.15] }],
      mouth: [0, 0.043, 0.142],
      paint(P, C) {
        const fine = noise(P.x * 900, P.y * 900, P.z * 900);
        cset(C, K.fur);
        cmix(C, K.furLt, sstep(-0.2, -0.7, P.ny) * 0.5);
        if (P.part === 'body') {
          // under the spines: dark, streaky so the coat reads dense
          const top = sstep(-0.45, -0.1, P.ny) * sstep(0.08, 0.062, P.z);
          const st = sstep(0.5, 0.8, noise(P.u * 220, P.arc * 45, 2.5));
          cmix(C, mixc(hex(0x34261C), hex(0xD8C8A8), st * 0.6), top);
          C.fl = top;
        } else C.fl = 0;
        if (P.part === 'head') {
          // brown face, darker mask around the eyes and down the snout
          cmix(C, K.face, 0.6);
          const ex = Math.abs(P.x) - 0.021, ey = P.y - 0.07, ez = P.z - 0.11;
          cmix(C, K.mask, sstep(0.016, 0.008, Math.sqrt(ex * ex + ey * ey + ez * ez)) * 0.7 + sstep(0.12, 0.14, P.z) * 0.5);
          cmix(C, hex(0x3A2A1E), sstep(0.3, 0.7, P.ny) * sstep(0.1, 0.085, P.z));
        }
        if (P.part === 'ear') cset(C, K.face);
        if (P.part === 'hleg' || P.part === 'fleg') cmix(C, K.skin, 0.85);
        cmul(C, 0.9 + 0.15 * grain(P, 300, 120) + 0.05 * (fine - 0.5));
        C.ro = 0.88;
      },
      baby: { head: 1.3, muzzle: 0.72, eye: 1.12, ear: 0.95, body: [1.04, 1.04, 0.92], leg: [0.85, 1.1] },
      babyAccent: true,
      anim: {
        type: 'legged', walk: 0.6, trot: 1.1, run: 2.0, stride: 0.075, strideMax: 2.2, maxRate: 12,
        duty: [0.6, 0.5, 0.42], lift: [0.008, 0.008], flexF: 0.9, flexH: 0.6,
        bob: [0.0015, 0.003, 0.005], pitchRun: 0.02, flexRun: 0.02, roll: 0.05,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.05, eatY: 0.005, eatElev: [-35, -55], chew: 0.08, chewRate: 12,
        ears: ['earL', 'earR'], earBack: 0.2, floatDepth: 0.1, swimHead: -0.3, lookAmp: 0.6,
        sleep: { style: 'ball', spine: [0.05, 0.85, 0.7, 0.9, -1.35], tuck: 0.8, ballDrop: 0.0 },
      },
    };
  };

  // ===== RACCOON =====
  SPEC.raccoon = () => {
    const xF = 0.068, xH = 0.075;
    const K = { gray: hex(0x6E6862), grayLt: hex(0xA49C92), grayDk: hex(0x3A3632), black: hex(0x1A1817), white: hex(0xE6E2DA), buff: hex(0x9A8A74), leg: hex(0x34302C) };
    const fingers = (front) => {
      const out = [];
      const f0 = front ? [xF, 0.008, 0.155] : [xH, 0.008, -0.085];
      for (let i = 0; i < 5; i++) {
        const a = (-38 + i * 19) * DEG, L = front ? (i === 0 || i === 4 ? 0.022 : 0.03) : (i === 0 || i === 4 ? 0.016 : 0.022);
        out.push({ kind: 'tube', bone: front ? 'fpawL' : 'hpawL', mirror: true, pts: [[f0[0] + Math.sin(a) * 0.006, f0[1], f0[2] + 0.004], [f0[0] + Math.sin(a) * (L * 0.6), f0[1] - 0.002, f0[2] + Math.cos(a) * L * 0.6], [f0[0] + Math.sin(a) * L, f0[1] - 0.004, f0[2] + Math.cos(a) * L]], radii: [0.0045, 0.0038, 0.0028], segs: 4, col: 0x2A2624 });
      }
      return out;
    };
    return {
      size: { length: 0.8, height: 0.4, radius: 0.13, eyeHeight: 0.3 },
      tex: [256, 512], rough: 0.88,
      detail: { kind: 'fur', tile: 0.028, amt: 0.22, bump: 0.35, sheen: 0.3 },
      shell: { parts: ['body', 'head', 'tail'], d1: ['tail'], n1: 2, len: 0.014, n: 4 },
      bones: [
        ['hips', null, 0, 0.27, -0.12],
        ['chest', 'hips', 0, 0.23, 0.11],
        ['neck', 'chest', 0, 0.24, 0.19],
        ['head', 'neck', 0, 0.26, 0.25],
        ['tail1', 'hips', 0, 0.28, -0.26],
        ['tail2', 'tail1', 0, 0.24, -0.38],
        ['tail3', 'tail2', 0, 0.19, -0.49],
        ['thighL', 'hips', xH, 0.25, -0.13, 1],
        ['shinL', 'thighL', xH + 0.005, 0.14, -0.08, 1],
        ['hmetaL', 'shinL', xH + 0.005, 0.045, -0.16, 1],
        ['hpawL', 'hmetaL', xH, 0.008, -0.1, 1],
        ['armL', 'chest', xF, 0.19, 0.13, 1],
        ['foreL', 'armL', xF, 0.11, 0.11, 1],
        ['fmetaL', 'foreL', xF, 0.035, 0.135, 1],
        ['fpawL', 'fmetaL', xF, 0.008, 0.15, 1],
        ['earL', 'head', 0.045, 0.31, 0.24, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.04, segs: 14, cap0: 3, capLen0: 0.7, fuzz: 0.1, fuzzFreq: 10, keys: [
          [0, 0.27, -0.27, 0.06, 0.06, 0.06],
          [0, 0.27, -0.22, 0.1, 0.1, 0.1],
          [0, 0.265, -0.12, 0.115, 0.115, 0.115],
          [0, 0.25, 0.0, 0.11, 0.105, 0.11],
          [0, 0.235, 0.1, 0.095, 0.09, 0.095],
          [0, 0.24, 0.18, 0.072, 0.07, 0.072],
          [0, 0.255, 0.24, 0.06, 0.058, 0.058],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.27, 0.21, 0.058, 0.055, 0.052],
          [0, 0.275, 0.25, 0.068, 0.058, 0.052],
          [0, 0.265, 0.29, 0.052, 0.045, 0.042],
          [0, 0.25, 0.33, 0.03, 0.028, 0.028],
          [0, 0.243, 0.36, 0.016, 0.016, 0.016],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3'], blend: 0.03, segs: 12, cap1: 3, capLen1: 0.9, fuzz: 0.18, keys: [
          [0, 0.28, -0.22, 0.035, 0.035, 0.035],
          [0, 0.275, -0.28, 0.045, 0.045, 0.045],
          [0, 0.24, -0.38, 0.05, 0.05, 0.05],
          [0, 0.2, -0.48, 0.047, 0.047, 0.047],
          [0, 0.17, -0.57, 0.035, 0.035, 0.035],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.02, segs: 10, cap1: 2, keys: [
          [xH - 0.015, 0.28, -0.14, 0.045, 0.07, 0.07],
          [xH, 0.2, -0.11, 0.04, 0.05, 0.05],
          [xH + 0.005, 0.14, -0.085, 0.028, 0.03, 0.03],
          [xH + 0.005, 0.08, -0.13, 0.022, 0.022, 0.022],
          [xH + 0.005, 0.045, -0.165, 0.02, 0.016, 0.018],
          [xH, 0.018, -0.14, 0.024, 0.012, 0.012],
          [xH, 0.01, -0.09, 0.022, 0.009, 0.008],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.02, segs: 10, cap1: 2, keys: [
          [xF - 0.012, 0.22, 0.135, 0.04, 0.055, 0.055],
          [xF, 0.16, 0.125, 0.03, 0.035, 0.035],
          [xF, 0.11, 0.115, 0.022, 0.024, 0.024],
          [xF, 0.07, 0.125, 0.018, 0.018, 0.018],
          [xF, 0.035, 0.135, 0.017, 0.016, 0.016],
          [xF, 0.012, 0.148, 0.02, 0.009, 0.009],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.045, 0.305, 0.24, 0.02, 0.012, 0.008],
          [0.052, 0.33, 0.235, 0.019, 0.01, 0.007],
          [0.058, 0.35, 0.232, 0.01, 0.008, 0.005],
          [0.06, 0.356, 0.23, 0.002, 0.002, 0.002],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.244, 0.366], r: 0.009, s: [1.2, 0.8, 0.7], col: 0x101010 },
        ...fingers(true), ...fingers(false),
      ],
      accentRough: 0.45,
      eyes: [{ bone: 'head', p: [0.044, 0.283, 0.288], r: 0.0078, dir: [0.7, 0.25, 0.67], iris: 0x1A100A, irisR: 0.95, pupilR: 0.55, lidCol: 0x161412 }],
      mouth: [0, 0.232, 0.355],
      paint(P, C) {
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        cset(C, K.gray);
        // grizzled guard hairs
        cmix(C, K.grayDk, sstep(0.45, 0.8, noise(P.x * 420, P.y * 420, P.z * 420)) * 0.35 + sstep(0.3, 0.9, P.ny) * 0.35);
        cmix(C, K.grayLt, sstep(0.6, 0.9, noise(P.x * 900 + 7, P.y * 900, P.z * 900)) * 0.4);
        cmix(C, K.buff, sstep(-0.3, -0.8, P.ny) * 0.4);
        switch (P.part) {
          case 'head': {
            // black bandit mask around the eyes sweeping back over the cheeks, white brows, white muzzle sides and chin,
            // dark stripe down the nose bridge, black nose
            const ex = Math.abs(P.x) - 0.045, ey = P.y - 0.283, ez = P.z - 0.288;
            const md = Math.sqrt(ex * ex * 1.2 + ey * ey * 2.9 + ez * ez * 0.55);
            const mask = sstep(0.037, 0.028, md) * sstep(0.004, 0.012, Math.abs(P.x));
            const brow = sstep(0.007, 0.002, Math.abs(ey - 0.019 + ez * 0.15)) * sstep(0.045, 0.025, Math.abs(ez + 0.005)) * sstep(0.008, 0.016, Math.abs(P.x));
            cmix(C, K.white, sstep(0.3, 0.32, P.z) * sstep(0.35, -0.1, P.ny) * sstep(0.008, 0.016, Math.abs(P.x)) * 0.85);
            cmix(C, K.white, sstep(-0.2, -0.6, P.ny) * sstep(0.26, 0.29, P.z) * 0.8);
            cmix(C, K.white, brow * 0.95);
            cmix(C, K.black, mask);
            cmix(C, K.grayDk, sstep(0.012, 0.004, Math.abs(P.x)) * sstep(0.26, 0.29, P.z) * sstep(0.0, 0.5, P.ny) * 0.9);
            cmix(C, K.black, sstep(0.348, 0.358, P.z) * sstep(-0.3, 0.2, P.ny));
            break;
          }
          case 'tail': {
            // five black rings, black tip
            const rg = fract(P.arc / 0.075 + 0.2);
            cset(C, K.buff); cmix(C, K.gray, 0.4);
            cmix(C, K.black, sstep(0.45, 0.55, rg) * sstep(1.0, 0.92, rg) + sstep(P.len - 0.05, P.len - 0.03, P.arc));
            break;
          }
          case 'hleg': case 'fleg': cmix(C, K.leg, sstep(0.17, 0.11, P.y)); break;
          case 'ear': cset(C, K.grayDk); cmix(C, K.white, sstep(0.026, 0.036, P.arc) * 0.9); cmix(C, K.white, sstep(0.0, 0.6, P.nz) * 0.4); break;
        }
        cmul(C, 0.92 + 0.12 * grain(P, 140, 40) + 0.04 * (fine - 0.5));
        C.ro = 0.88;
        C.fl = P.part === 'tail' ? 1 : P.part === 'body' ? 0.75 : P.part === 'head' ? 0.4 : 0.3;
      },
      baby: { head: 1.4, muzzle: 0.68, eye: 1.12, ear: 0.82, body: [1.1, 1.1, 0.82], leg: [0.75, 1.15], tail: 0.6 },
      anim: {
        type: 'legged', walk: 0.9, trot: 1.8, run: 3.4, stride: 0.34, strideMax: 2.4,
        duty: [0.66, 0.48, 0.36], lift: [0.03, 0.03], flexF: 1.2, flexH: 0.7,
        gaits: { g: [0.48, 0.55, 0.0, 0.08] },
        bob: [0.006, 0.014, 0.022], pitchRun: 0.12, flexRun: 0.12, roll: 0.06,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.04, runNeck: 0.1, eatY: 0.02, eatElev: [-45, -70], chew: 0.07, chewRate: 11,
        tail: ['tail1', 'tail2', 'tail3'], tailIdle: [-0.15, -0.05, 0], tailRun: [0.1, 0, 0], tailSway: 0.1, ears: ['earL', 'earR'], earBack: 0.5,
        floatDepth: 0.27, swimHead: -0.35, sitUp: 0.0,
        climb: { splay: 0.55, drop: 0.55, reach: 0.25, neck: -0.35, tail: [-0.3, -0.05, 0], flex: 0.2, toe: 0.8 },
        sleep: { style: 'curl', neck: [2.4, 0.5], tail: [2.1, 0.1] },
      },
    };
  };

  // ===== WEASEL (long-tailed weasel) =====
  ids.push('weasel');
  SPEC.weasel = () => {
    const xF = 0.0125, xH = 0.0135;
    const K = {
      back: hex(0x40240F), brown: hex(0x593216), warm: hex(0x70411D), cream: hex(0xEEDCA6), throat: hex(0xF3E7C2),
      tip: hex(0x15110F), foot: hex(0x46280F), ear: hex(0x52301A), earRim: hex(0xB89A72),
    };
    // whiskers: three a side from the muzzle
    const wh = [[0.0, 0.0, 0.024], [0.002, -0.0015, 0.022], [0.004, -0.003, 0.018]].map((w) => ({
      kind: 'tube', bone: 'head', mirror: true, segs: 3, col: 0x2A2019,
      pts: [[0.0057, 0.0825 + w[1], 0.157], [0.0057 + w[2] * 0.5, 0.0835 + w[1] + w[0], 0.155 - w[2] * 0.15], [0.0057 + w[2], 0.0825 + w[1] + w[0] * 2, 0.151 - w[2] * 0.35]],
      radii: [0.0004, 0.0003, 0.00015],
    }));
    return {
      size: { length: 0.38, height: 0.13, radius: 0.06, eyeHeight: 0.11 },
      tex: [256, 256], rough: 0.8,
      detail: { kind: 'fur', tile: 0.008, amt: 0.14, bump: 0.25, sheen: 0.3 },
      shell: { parts: ['body', 'head', 'tail'], len: 0.0042, n: 3, lean: 0.45, babyLen: 1.9 },
      bones: [
        ['hips', null, 0, 0.0485, -0.018],
        ['rump', 'hips', 0, 0.045, -0.062],
        ['chest', 'hips', 0, 0.046, 0.03],
        ['neck', 'chest', 0, 0.05, 0.064],
        ['neck2', 'neck', 0, 0.064, 0.085],
        ['head', 'neck2', 0, 0.084, 0.104],
        ['tail1', 'rump', 0, 0.043, -0.092],
        ['tail2', 'tail1', 0, 0.044, -0.13],
        ['tail3', 'tail2', 0, 0.047, -0.168],
        ['thighL', 'rump', xH, 0.038, -0.066, 1],
        ['shinL', 'thighL', xH + 0.0015, 0.0225, -0.054, 1],
        ['hmetaL', 'shinL', xH + 0.0015, 0.009, -0.0725, 1],
        ['hpawL', 'hmetaL', xH + 0.001, 0.0033, -0.06, 1],
        ['armL', 'chest', xF, 0.036, 0.04, 1],
        ['foreL', 'armL', xF + 0.001, 0.021, 0.033, 1],
        ['fmetaL', 'foreL', xF + 0.001, 0.007, 0.041, 1],
        ['fpawL', 'fmetaL', xF + 0.001, 0.0032, 0.049, 1],
        ['earL', 'head', 0.0118, 0.0958, 0.106, 1],
      ],
      fur: [
        // long slim tube: rounded rump, a hump over the loins, long neck rising to the head
        { name: 'body', bones: ['rump', 'hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.022, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.042, -0.096, 0.0095, 0.009, 0.0095],
          [0, 0.0438, -0.085, 0.0155, 0.0155, 0.0155],
          [0, 0.047, -0.066, 0.0182, 0.0178, 0.0182],
          [0, 0.0515, -0.04, 0.0178, 0.0178, 0.0182],
          [0, 0.0525, -0.014, 0.0172, 0.0174, 0.0178],
          [0, 0.0505, 0.012, 0.0168, 0.0168, 0.0174],
          [0, 0.047, 0.036, 0.0166, 0.0164, 0.0178],
          [0, 0.0505, 0.057, 0.0154, 0.0152, 0.0164],
          [0, 0.0595, 0.074, 0.015, 0.0148, 0.0154],
          [0, 0.0715, 0.089, 0.0146, 0.0142, 0.0144],
          [0, 0.0835, 0.101, 0.0142, 0.0136, 0.0136],
        ] },
        // small flat head: broad cheeks, flat crown, short tapering muzzle held a little low
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 3, capLen1: 0.75, keys: [
          [0, 0.0875, 0.099, 0.0138, 0.0118, 0.012, 2.2],
          [0, 0.0898, 0.112, 0.0172, 0.013, 0.0122, 2.4],
          [0, 0.0893, 0.124, 0.0164, 0.0124, 0.0113, 2.5],
          [0, 0.0871, 0.137, 0.0132, 0.0101, 0.0095, 2.4],
          [0, 0.0846, 0.149, 0.009, 0.0077, 0.0073, 2.2],
          [0, 0.0824, 0.158, 0.0062, 0.0055, 0.0051, 2.1],
        ] },
        // tail about half the body length, carried low and straight, the black tip a little bushier
        { name: 'tail', bones: ['rump', 'tail1', 'tail2', 'tail3'], blend: 0.01, segs: 10, cap1: 3, capLen1: 1.1, fuzz: 0.06, keys: [
          [0, 0.0425, -0.084, 0.0085, 0.0085, 0.0085],
          [0, 0.043, -0.1, 0.0066, 0.0066, 0.0066],
          [0, 0.044, -0.128, 0.006, 0.006, 0.006],
          [0, 0.0455, -0.156, 0.0062, 0.0062, 0.0062],
          [0, 0.0475, -0.182, 0.0074, 0.0074, 0.0074],
          [0, 0.049, -0.203, 0.0068, 0.0068, 0.0068],
        ] },
        { name: 'hleg', mirror: true, bones: ['rump', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.004, segs: 10, cap1: 2, keys: [
          [xH - 0.004, 0.044, -0.069, 0.0105, 0.0125, 0.0125],
          [xH, 0.035, -0.064, 0.009, 0.0102, 0.0098],
          [xH + 0.0015, 0.0235, -0.0555, 0.0066, 0.007, 0.007],
          [xH + 0.0015, 0.0155, -0.064, 0.0053, 0.0053, 0.0053],
          [xH + 0.0015, 0.009, -0.072, 0.0047, 0.0045, 0.0045],
          [xH + 0.0015, 0.0042, -0.066, 0.0053, 0.0032, 0.003],
          [xH + 0.001, 0.0034, -0.055, 0.005, 0.003, 0.0028],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.004, segs: 10, cap1: 2, keys: [
          [xF - 0.003, 0.042, 0.042, 0.0088, 0.0105, 0.0105],
          [xF, 0.034, 0.039, 0.007, 0.0075, 0.0075],
          [xF + 0.001, 0.0215, 0.0335, 0.0055, 0.0057, 0.0057],
          [xF + 0.001, 0.0135, 0.0365, 0.0047, 0.0047, 0.0047],
          [xF + 0.001, 0.0068, 0.041, 0.0045, 0.0043, 0.0043],
          [xF + 0.001, 0.0035, 0.048, 0.0051, 0.0031, 0.0029],
          [xF + 0.001, 0.003, 0.0545, 0.0042, 0.0026, 0.0024],
        ] },
        // short broad rounded ears set low on the back corners of the head
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 2, cap1: 2, capLen1: 0.8, keys: [
          [0.0111, 0.0938, 0.1065, 0.0064, 0.0029, 0.0022],
          [0.0134, 0.0985, 0.1052, 0.0062, 0.0027, 0.002],
          [0.0152, 0.1021, 0.104, 0.0046, 0.0021, 0.0016],
        ] },
      ],
      accent: [
        // pink nose leather
        { kind: 'sphere', bone: 'head', c: [0, 0.0836, 0.1625], r: 0.0032, s: [1.3, 0.9, 0.75], col: 0xC98584 },
        ...wh,
      ],
      accentRough: 0.35,
      eyes: [{ bone: 'head', p: [0.0112, 0.0946, 0.1325], r: 0.0034, dir: [0.72, 0.36, 0.6], iris: 0x120B07, irisR: 0.95, pupilR: 0.55, lid: [0.78, -0.78, 0.15] }],
      mouth: [0, 0.0785, 0.157],
      paint(P, C) {
        const fine = noise(P.x * 900, P.y * 900, P.z * 900);
        // ragged but crisp edge between the brown back and the cream underside
        const wob = (noise(P.x * 260 + 3, P.y * 260, P.z * 260) - 0.5) * 0.12;
        cset(C, K.brown);
        cmix(C, K.back, sstep(0.35, 0.95, P.up) * 0.7);
        cmix(C, K.warm, sstep(0.55, 0.2, Math.abs(P.up - 0.05)) * 0.35);
        switch (P.part) {
          case 'body': {
            // the cream runs up the throat and the underside of the neck, then narrows to the belly
            const line = lerp(-0.5, -0.02, sstep(0.0, 0.07, P.z)) + wob;
            cmix(C, mixc(K.cream, K.throat, sstep(0.04, 0.09, P.z)), sstep(line + 0.035, line - 0.035, P.up));
            break;
          }
          case 'head': {
            // chin, lower jaw and upper lip cream; dark muzzle top and crown
            const line = lerp(-0.08, -0.32, sstep(0.119, 0.154, P.z)) + wob;
            cmix(C, K.throat, sstep(line + 0.04, line - 0.04, P.up));
            cmix(C, K.back, sstep(0.3, 0.8, P.up) * sstep(0.124, 0.149, P.z) * 0.5);
            break;
          }
          case 'tail':
            cmix(C, K.back, sstep(0.0, 0.8, P.up) * 0.4);
            cmix(C, K.tip, sstep(P.len - 0.05, P.len - 0.04, P.arc + wob * 0.05));
            break;
          case 'hleg': case 'fleg':
            cmix(C, K.foot, sstep(0.02, 0.008, P.y) * 0.7);
            if (P.part === 'fleg') cmix(C, K.cream, sstep(0.032, 0.042, P.y) * sstep(0.0, -0.6, P.nz) * 0.6);
            break;
          case 'ear':
            cset(C, K.ear);
            cmix(C, K.earRim, sstep(0.006, 0.01, P.arc) * 0.6);
            break;
        }
        cmul(C, 0.92 + 0.14 * grain(P, 300, 90) + 0.05 * (fine - 0.5));
        C.ro = 0.72 + 0.12 * fine;
        C.fl = P.part === 'tail' ? lerp(0.55, 1, sstep(P.len - 0.06, P.len - 0.03, P.arc)) : P.part === 'body' ? 0.7 : P.part === 'head' ? 0.35 : 0.25;
      },
      // kits: softer, grayer fuzz with a paler belly and a gray tail tip
      babyPaint(P, C) {
        const kit = hex(0x76604F), kitHi = hex(0x968070);
        const g = grain(P, 200, 60);
        const under = P.part === 'body' || P.part === 'head' ? sstep(-0.1, -0.5, P.up) : 0;
        cmix(C, mixc(kit, kitHi, g), 0.5 * (1 - under));
        cmix(C, hex(0xEDE3CC), under * 0.5);
        C.fl = Math.min(1, C.fl * 1.4 + 0.1);
      },
      baby: { head: 1.45, muzzle: 0.7, eye: 1.12, ear: 1.05, neck: [0.7, 1.15], body: [1.12, 1.12, 0.78], leg: [0.78, 1.18], tail: 0.6, fluff: 0.0012 },
      anim: {
        type: 'legged', walk: 1.1, trot: 2.0, run: 4.2, stride: 0.12, strideMax: 2.4, maxRate: 10,
        duty: [0.52, 0.42, 0.3], lift: [0.01, 0.012], flexF: 1.3, flexH: 0.8,
        // a low quick trot when walking; a bounding gallop with the front and hind feet in pairs
        gaits: { w: [0.5, 1.0, 0.0, 0.5], g: [0.5, 0.53, 0.0, 0.03] },
        bob: [0.0015, 0.0025, 0.013], pitchRun: 0.24, flexRun: 0.55, rumpFlex: 1.0, roll: 0.02, breathe: 0.0012,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], nod: 0.03, runNeck: 0.25, trotNeck: 0.12,
        eatY: 0.008, eatElev: [-35, -65, -80], chew: 0.06, chewRate: 14,
        tail: ['tail1', 'tail2', 'tail3'], tailRun: [0.05, 0.06, 0.06], tailFlex: 0.8, tailIdle: [-0.12, 0.06, 0.08], tailSway: 0.1, tailWalk: 0.1, tailFlick: 0.2,
        ears: ['earL', 'earR'], earBack: 0.4, lookAmp: 0.9,
        floatDepth: 0.06, swimHead: -0.5,
        // stands up on the hind legs now and then to look around
        sitUp: 1.15, sitDrop: 0.026, sitNeckD: [-0.8, 0.3, 0.42], sitPaws: [0.45, 0.3, 1.7], sitSome: 9, sitRump: 0.45,
        sleep: { style: 'curl', neck: [2.7, 0.45], tail: [2.6, -0.05], bend: 1.35, roll: 0.3, rumpBend: 0.55 }, wag: 0.2,
      },
    };
  };

  // ===== DOG (a friendly golden retriever and yellow Labrador mix) =====
  ids.push('dog', 'cat');
  SPEC.dog = () => {
    const xF = 0.075, xH = 0.08;
    const K = {
      gold: hex(0xD39A55), back: hex(0xB97D3E), light: hex(0xE6C089), cream: hex(0xF0DDB2), ear: hex(0xA96E33),
      muzzle: hex(0xE2B676), pad: hex(0x2C2420), lip: hex(0x2A1E1A),
    };
    return {
      size: { length: 1.3, height: 0.76, radius: 0.24, eyeHeight: 0.7 },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'fur', tile: 0.03, amt: 0.2, bump: 0.35, sheen: 0.35 },
      shell: { parts: ['body', 'head', 'tail', 'ear'], d1: ['tail'], n1: 2, len: 0.02, n: 4 },
      bones: [
        ['hips', null, 0, 0.5, -0.14],
        ['rump', 'hips', 0, 0.495, -0.26],
        ['chest', 'hips', 0, 0.48, 0.13],
        ['neck', 'chest', 0, 0.52, 0.25],
        ['neck2', 'neck', 0, 0.6, 0.31],
        ['head', 'neck2', 0, 0.68, 0.35],
        ['tail1', 'rump', 0, 0.5, -0.37],
        ['tail2', 'tail1', 0, 0.445, -0.47],
        ['tail3', 'tail2', 0, 0.38, -0.565],
        ['thighL', 'rump', xH, 0.46, -0.26, 1],
        ['shinL', 'thighL', xH, 0.3, -0.165, 1],
        ['hmetaL', 'shinL', xH, 0.15, -0.305, 1],
        ['hpawL', 'hmetaL', xH, 0.03, -0.278, 1],
        ['armL', 'chest', xF, 0.43, 0.212, 1],
        ['foreL', 'armL', xF, 0.29, 0.128, 1],
        ['fmetaL', 'foreL', xF, 0.09, 0.152, 1],
        ['fpawL', 'fmetaL', xF, 0.03, 0.17, 1],
        ['earL', 'head', 0.052, 0.735, 0.375, 1],
      ],
      fur: [
        // deep chest, level back, tuck-up at the loin, a strong neck carried at about 50 degrees
        { name: 'body', bones: ['rump', 'hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.05, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.505, -0.4, 0.045, 0.04, 0.045],
          [0, 0.505, -0.37, 0.085, 0.06, 0.085],
          [0, 0.5, -0.3, 0.105, 0.065, 0.105],
          [0, 0.495, -0.2, 0.098, 0.062, 0.095],
          [0, 0.485, -0.08, 0.118, 0.072, 0.138],
          [0, 0.475, 0.04, 0.13, 0.085, 0.172],
          [0, 0.475, 0.14, 0.125, 0.09, 0.175],
          [0, 0.49, 0.22, 0.108, 0.08, 0.155],
          [0, 0.53, 0.27, 0.075, 0.065, 0.1],
          [0, 0.59, 0.31, 0.062, 0.058, 0.068],
          [0, 0.65, 0.34, 0.055, 0.05, 0.055],
          [0, 0.69, 0.355, 0.048, 0.045, 0.045],
        ] },
        // broad skull, a clear stop, a long deep muzzle
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 2, capLen1: 0.6, keys: [
          [0, 0.7, 0.33, 0.042, 0.035, 0.04],
          [0, 0.708, 0.36, 0.06, 0.05, 0.058],
          [0, 0.705, 0.4, 0.064, 0.052, 0.062],
          [0, 0.698, 0.44, 0.054, 0.045, 0.058],
          [0, 0.682, 0.465, 0.044, 0.032, 0.054],
          [0, 0.668, 0.5, 0.04, 0.028, 0.048],
          [0, 0.66, 0.535, 0.037, 0.026, 0.042],
          [0, 0.656, 0.562, 0.029, 0.021, 0.032],
        ] },
        // feathered tail hanging in a gentle curve, the feathering on its underside
        { name: 'tail', bones: ['rump', 'tail1', 'tail2', 'tail3'], blend: 0.04, segs: 12, cap1: 3, capLen1: 1.0, fuzz: 0.12, keys: [
          [0, 0.505, -0.34, 0.03, 0.03, 0.03],
          [0, 0.497, -0.38, 0.032, 0.034, 0.03],
          [0, 0.465, -0.44, 0.032, 0.045, 0.026],
          [0, 0.425, -0.51, 0.03, 0.048, 0.024],
          [0, 0.38, -0.575, 0.026, 0.042, 0.02],
          [0, 0.335, -0.635, 0.018, 0.028, 0.015],
          [0, 0.31, -0.67, 0.008, 0.01, 0.008],
        ] },
        { name: 'hleg', mirror: true, bones: ['rump', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [xH - 0.014, 0.51, -0.27, 0.056, 0.0896, 0.0952],
          [xH, 0.45, -0.25, 0.06272, 0.1008, 0.0896],
          [xH, 0.37, -0.2, 0.05152, 0.0672, 0.084],
          [xH, 0.3, -0.17, 0.03808, 0.0392, 0.0616],
          [xH, 0.23, -0.225, 0.02912, 0.02912, 0.0448],
          [xH, 0.15, -0.3, 0.0224, 0.02016, 0.02912],
          [xH, 0.09, -0.295, 0.02016, 0.02016, 0.02016],
          [xH, 0.045, -0.285, 0.02128, 0.02128, 0.02128],
          [xH, 0.028, -0.27, 0.028, 0.02352, 0.02128],
          [xH, 0.022, -0.24, 0.02576, 0.01568, 0.01456],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.03, segs: 10, cap1: 2, keys: [
          [xF - 0.012, 0.47, 0.2, 0.0448, 0.0728, 0.0672],
          [xF, 0.43, 0.205, 0.04704, 0.0672, 0.0616],
          [xF, 0.36, 0.17, 0.04032, 0.0504, 0.0616],
          [xF, 0.29, 0.135, 0.03136, 0.0336, 0.0504],
          [xF, 0.22, 0.142, 0.028, 0.03024, 0.0336],
          [xF, 0.14, 0.15, 0.02352, 0.02352, 0.02688],
          [xF, 0.09, 0.155, 0.02128, 0.02128, 0.0224],
          [xF, 0.05, 0.163, 0.02128, 0.02128, 0.02128],
          [xF, 0.028, 0.175, 0.02912, 0.02464, 0.0224],
          [xF, 0.022, 0.205, 0.02688, 0.0168, 0.01568],
        ] },
        // soft drop ears hanging beside the cheeks (thin across x, wide front to back)
        { name: 'ear', mirror: true, bones: ['earL'], segs: 10, sub: 3, cap1: 2, capLen1: 0.7, keys: [
          [0.05, 0.738, 0.372, 0.01, 0.026, 0.022],
          [0.066, 0.715, 0.385, 0.009, 0.036, 0.03],
          [0.072, 0.68, 0.392, 0.008, 0.038, 0.032],
          [0.072, 0.645, 0.395, 0.007, 0.03, 0.026],
          [0.068, 0.618, 0.396, 0.005, 0.015, 0.014],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.67, 0.57], r: 0.0145, s: [1.2, 0.8, 0.72], col: 0x1C1614 },
      ],
      accentRough: 0.35,
      eyes: [{ bone: 'head', p: [0.042, 0.712, 0.448], r: 0.0105, dir: [0.45, 0.14, 0.88], iris: 0x4A2A14, irisR: 0.9, pupilR: 0.5 }],
      mouth: [0, 0.634, 0.552],
      paint(P, C) {
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        cset(C, K.gold);
        cmix(C, K.back, sstep(0.35, 0.9, P.ny) * 0.55);
        cmix(C, K.light, sstep(-0.1, -0.6, P.ny) * 0.6);
        switch (P.part) {
          case 'body':
            // pale chest and belly, the long feathering under the chest
            cmix(C, K.cream, sstep(-0.45, -0.85, P.ny) * 0.7 + sstep(0.15, 0.24, P.z) * sstep(0.1, -0.5, P.ny) * sstep(0.62, 0.5, P.y) * 0.5);
            break;
          case 'head':
            // a paler muzzle and brows, black lips and a darker crown
            cmix(C, K.muzzle, sstep(0.47, 0.52, P.z) * 0.6);
            cmix(C, K.light, sstep(-0.2, -0.6, P.ny) * sstep(0.38, 0.45, P.z) * 0.5);
            cmix(C, K.lip, sstep(0.008, 0.002, Math.abs(P.y - (0.638 - (P.z - 0.5) * 0.12))) * sstep(0.47, 0.5, P.z) * sstep(0.12, 0.4, Math.abs(P.nx)));
            break;
          case 'tail':
            cmix(C, K.cream, sstep(0.0, -0.6, P.ny) * 0.65);
            break;
          case 'hleg': case 'fleg':
            // feathering down the back of the legs; dark pads underneath
            cmix(C, K.cream, sstep(0.1, -0.7, P.nz) * sstep(0.08, 0.2, P.y) * 0.45);
            cmix(C, K.pad, sstep(-0.6, -0.9, P.ny) * sstep(0.03, 0.015, P.y));
            break;
          case 'ear':
            cset(C, K.ear); cmix(C, K.gold, sstep(0.0, 0.05, P.arc) * 0.3);
            break;
        }
        cmul(C, 0.93 + 0.12 * grain(P, 110, 35) + 0.04 * (fine - 0.5));
        C.ro = 0.86;
        C.fl = P.part === 'tail' ? 1 : P.part === 'body' ? 0.7 : P.part === 'ear' ? 0.75 : P.part === 'head' ? 0.3 : 0.35;
      },
      // puppies: a softer, paler cream coat
      babyPaint(P, C) {
        cmix(C, hex(0xE8C893), 0.45 * (P.part === 'ear' ? 0.5 : 1));
        C.fl = Math.min(1, C.fl * 1.3 + 0.1);
      },
      baby: { head: 1.36, muzzle: 0.55, muzzleDir: [0, -0.196, 0.981], eye: 1.18, ear: 1.0, neck: [0.55, 1.12], body: [1.12, 1.12, 0.64], leg: [0.7, 1.28], tail: 0.45 },
      // the sculpted eyes sit in sockets that already grow with the head
      modelSpec: { baby: { eye: 1.12, leg: [0.72, 1.12] } },
      anim: {
        type: 'legged', walk: 1.2, trot: 2.6, run: 6.0, stride: 0.72, strideMax: 2.4,
        duty: [0.62, 0.45, 0.32], lift: [0.06, 0.055], flexF: 1.5, flexH: 0.9,
        // a rotary gallop: the hind feet strike one after the other, then the front feet
        gaits: { g: [0.55, 0.45, 0.0, 0.1] },
        bob: [0.007, 0.018, 0.035], pitchRun: 0.1, flexRun: 0.2, rumpFlex: 0.8, roll: 0.03,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], nod: 0.04, runNeck: 0.22, trotNeck: 0.08,
        eatPitch: 0.2, eatDrop: 0.04, eatElev: [-55, -80, -100], eatSplay: [0.06, 0.08], chestEat: 0.1, chew: 0.07, chewRate: 8,
        tail: ['tail1', 'tail2', 'tail3'], tailIdle: [-0.1, 0.05, 0.1], tailRun: [0.35, 0.1, 0.05], tailWalkLift: [0.35, 0.05, 0.05],
        tailSway: 0.1, tailWalk: 0.12, tailHappy: 0.5, wag: 0.8,
        ears: ['earL', 'earR'], earBack: 0.35, earDroop: 0.08, earSick: 0.3,
        floatDepth: 0.47, swimHead: -0.45, paddleR: 0.25,
        sleep: { style: 'curl', neck: [2.3, 2.1], tail: [1.9, 0.1], front: [0.3, 0.3, 0.6], roll: 0.45 },
        // sits down after a while standing still (or when asked to with st.sit)
        sit: { idle: 6, pitch: 0.8, drop: 0.6, rump: 0.4, chest: 0.1, front: [0.08, 0.0], hind: [0.3, 0.05, 0.0], neck: [0.0, 0.05, 0.0], tail: [0.9, 0.2, 0.1], tailYaw: [0.3, 0.4, 0.3] },
      },
    };
  };

  // ===== CAT (brown mackerel tabby) =====
  SPEC.cat = () => {
    const xF = 0.038, xH = 0.04;
    const K = {
      ground: hex(0x8C7759), warm: hex(0xA78A62), stripe: hex(0x2E241B), belly: hex(0xCDBB98), white: hex(0xEDE6D6),
      ear: hex(0x5E4A38), earIn: hex(0xC9A493), nose: 0xB27066, pad: hex(0x3A2A26),
    };
    // whiskers: four a side from the whisker pads
    const wh = [[0.0, 0.0, 0.05], [0.003, -0.002, 0.047], [0.006, -0.004, 0.043], [0.009, -0.006, 0.038]].map((w) => ({
      kind: 'tube', bone: 'head', mirror: true, segs: 3, col: 0xE8E2D6,
      pts: [[0.011, 0.271 + w[1], 0.262], [0.011 + w[2] * 0.5, 0.272 + w[1] + w[0], 0.258 - w[2] * 0.2], [0.011 + w[2], 0.271 + w[1] + w[0] * 2 - w[2] * 0.15, 0.252 - w[2] * 0.45]],
      radii: [0.0005, 0.00035, 0.00015],
    }));
    // tabby stripes: mackerel bars down the flanks from a dark line along the spine
    const bars = (P, f, w) => sstep(w * 0.1, w * 0.6, Math.abs(fract(f + 0.08 * noise(P.x * 60, P.y * 60, P.z * 60)) - 0.5) - (0.5 - w));
    return {
      size: { length: 0.74, height: 0.35, radius: 0.1, eyeHeight: 0.29 },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'fur', tile: 0.012, amt: 0.16, bump: 0.3, sheen: 0.32 },
      shell: { parts: ['body', 'head', 'tail'], len: 0.008, n: 4, lean: 0.9, babyLen: 1.6 },
      bones: [
        ['hips', null, 0, 0.21, -0.07],
        ['rump', 'hips', 0, 0.205, -0.135],
        ['chest', 'hips', 0, 0.195, 0.085],
        ['neck', 'chest', 0, 0.215, 0.145],
        ['neck2', 'neck', 0, 0.245, 0.175],
        ['head', 'neck2', 0, 0.275, 0.195],
        ['tail1', 'rump', 0, 0.205, -0.19],
        ['tail2', 'tail1', 0, 0.185, -0.28],
        ['tail3', 'tail2', 0, 0.15, -0.36],
        ['thighL', 'rump', xH, 0.19, -0.14, 1],
        ['shinL', 'thighL', xH, 0.115, -0.088, 1],
        ['hmetaL', 'shinL', xH, 0.062, -0.178, 1],
        ['hpawL', 'hmetaL', xH, 0.012, -0.16, 1],
        ['armL', 'chest', xF, 0.18, 0.118, 1],
        ['foreL', 'armL', xF, 0.11, 0.072, 1],
        ['fmetaL', 'foreL', xF, 0.03, 0.09, 1],
        ['fpawL', 'fmetaL', xF, 0.012, 0.102, 1],
        ['earL', 'head', 0.022, 0.305, 0.198, 1],
      ],
      fur: [
        // supple body, the loin a little higher than the shoulders, a loose belly flap
        { name: 'body', bones: ['rump', 'hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.022, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.21, -0.215, 0.022, 0.02, 0.022],
          [0, 0.208, -0.195, 0.045, 0.036, 0.045],
          [0, 0.205, -0.15, 0.055, 0.04, 0.058],
          [0, 0.207, -0.09, 0.052, 0.042, 0.058],
          [0, 0.203, -0.02, 0.055, 0.042, 0.07],
          [0, 0.195, 0.05, 0.056, 0.045, 0.078],
          [0, 0.195, 0.1, 0.05, 0.045, 0.075],
          [0, 0.205, 0.135, 0.042, 0.04, 0.06],
          [0, 0.228, 0.16, 0.034, 0.032, 0.04],
          [0, 0.255, 0.18, 0.03, 0.03, 0.032],
          [0, 0.278, 0.195, 0.028, 0.028, 0.028],
        ] },
        // round head, wide cheeks and whisker pads, a short muzzle
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.285, 0.175, 0.026, 0.024, 0.024],
          [0, 0.288, 0.195, 0.038, 0.032, 0.033],
          [0, 0.284, 0.218, 0.04, 0.03, 0.036],
          [0, 0.278, 0.24, 0.033, 0.025, 0.033],
          [0, 0.27, 0.258, 0.022, 0.016, 0.026],
          [0, 0.266, 0.27, 0.014, 0.011, 0.016],
        ] },
        { name: 'tail', bones: ['rump', 'tail1', 'tail2', 'tail3'], blend: 0.02, segs: 10, cap1: 3, capLen1: 1.0, keys: [
          [0, 0.207, -0.18, 0.016, 0.016, 0.016],
          [0, 0.204, -0.2, 0.015, 0.015, 0.015],
          [0, 0.185, -0.275, 0.014, 0.014, 0.014],
          [0, 0.15, -0.355, 0.013, 0.013, 0.013],
          [0, 0.12, -0.415, 0.012, 0.012, 0.012],
          [0, 0.108, -0.44, 0.009, 0.009, 0.009],
        ] },
        { name: 'hleg', mirror: true, bones: ['rump', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.012, segs: 10, cap1: 2, keys: [
          [xH - 0.008, 0.21, -0.145, 0.03, 0.045, 0.045],
          [xH, 0.18, -0.13, 0.032, 0.05, 0.042],
          [xH, 0.145, -0.105, 0.025, 0.032, 0.035],
          [xH, 0.115, -0.088, 0.018, 0.018, 0.026],
          [xH, 0.085, -0.13, 0.013, 0.013, 0.02],
          [xH, 0.062, -0.178, 0.01, 0.009, 0.013],
          [xH, 0.035, -0.17, 0.009, 0.009, 0.009],
          [xH, 0.016, -0.162, 0.012, 0.011, 0.01],
          [xH, 0.01, -0.145, 0.012, 0.008, 0.007],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.012, segs: 10, cap1: 2, keys: [
          [xF - 0.008, 0.2, 0.115, 0.022, 0.03, 0.03],
          [xF, 0.18, 0.118, 0.022, 0.028, 0.026],
          [xF, 0.145, 0.095, 0.018, 0.022, 0.024],
          [xF, 0.11, 0.072, 0.014, 0.016, 0.02],
          [xF, 0.075, 0.08, 0.012, 0.012, 0.013],
          [xF, 0.04, 0.088, 0.01, 0.01, 0.01],
          [xF, 0.02, 0.096, 0.011, 0.011, 0.011],
          [xF, 0.012, 0.105, 0.014, 0.011, 0.01],
          [xF, 0.01, 0.118, 0.012, 0.008, 0.007],
        ] },
        // upright triangular ears, wide at the base
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, keys: [
          [0.02, 0.304, 0.203, 0.017, 0.005, 0.004],
          [0.026, 0.322, 0.2, 0.014, 0.004, 0.003],
          [0.031, 0.337, 0.198, 0.008, 0.003, 0.002],
          [0.034, 0.347, 0.197, 0.001, 0.001, 0.001],
        ] },
      ],
      accent: [
        // brick pink nose leather
        { kind: 'sphere', bone: 'head', c: [0, 0.281, 0.271], r: 0.0052, s: [1.2, 0.8, 0.75], col: K.nose },
        ...wh,
      ],
      accentRough: 0.35,
      eyes: [{ bone: 'head', p: [0.0175, 0.292, 0.243], r: 0.0088, dir: [0.36, 0.1, 0.93], iris: 0x9AA03C, irisR: 0.95, pupil: 'v', pupilR: 0.42, rim: 0x3A3010 }],
      mouth: [0, 0.262, 0.265],
      paint(P, C) {
        const fine = noise(P.x * 900, P.y * 900, P.z * 900);
        cset(C, K.ground);
        cmix(C, K.warm, sstep(0.0, -0.5, P.ny) * 0.4);
        switch (P.part) {
          case 'body': {
            // dark line along the spine, mackerel bars down the sides, a pale spotted belly, necklace bars on the chest
            cmix(C, K.stripe, sstep(0.8, 0.95, P.up) * 0.85);
            const side = sstep(0.9, 0.2, P.up) * sstep(-0.75, -0.3, P.up);
            cmix(C, K.stripe, bars(P, P.z / 0.028 + P.up * 0.6, 0.18) * side * 0.85 * sstep(0.16, 0.12, P.z));
            cmix(C, K.belly, sstep(-0.55, -0.85, P.up) * 0.8);
            cmix(C, K.stripe, sstep(0.55, 0.75, noise(P.x * 120, P.y * 120, P.z * 120)) * sstep(-0.6, -0.85, P.up) * 0.5);
            cmix(C, K.stripe, bars(P, P.y / 0.022, 0.18) * sstep(0.12, 0.15, P.z) * sstep(0.0, -0.5, P.up) * 0.6);
            break;
          }
          case 'head': {
            // the M on the forehead, a line back from the outer corner of each eye, a white chin and muzzle
            const ax = Math.abs(P.x);
            cmix(C, K.stripe, bars(P, ax / 0.007 + 0.25, 0.2) * sstep(0.45, 0.75, P.ny) * sstep(0.195, 0.21, P.z) * sstep(0.245, 0.23, P.z) * 0.85);
            cmix(C, K.stripe, sstep(0.004, 0.0015, Math.abs(P.y - 0.29 + (P.z - 0.235) * 0.6)) * sstep(0.235, 0.215, P.z) * sstep(0.02, 0.03, ax) * 0.9);
            cmix(C, K.warm, sstep(0.245, 0.26, P.z) * 0.4);
            cmix(C, K.white, sstep(0.25, 0.262, P.z) * sstep(0.1, -0.3, P.ny) * 0.8 + sstep(-0.3, -0.7, P.ny) * 0.75);
            break;
          }
          case 'tail':
            // rings and a dark tip
            cmix(C, K.stripe, bars(P, P.arc / 0.03, 0.22) * 0.85);
            cmix(C, K.stripe, sstep(P.len - 0.035, P.len - 0.02, P.arc));
            break;
          case 'hleg': case 'fleg':
            cmix(C, K.stripe, bars(P, P.y / 0.024, 0.2) * sstep(0.17, 0.12, P.y) * sstep(0.025, 0.04, P.y) * 0.7);
            cmix(C, K.belly, sstep(0.0, -0.6, P.nx * (P.x > 0 ? 1 : -1)) * 0.4);
            // dark brown backs of the hind feet, pads
            if (P.part === 'hleg') cmix(C, K.stripe, sstep(0.07, 0.04, P.y) * sstep(-0.2, -0.7, P.nz) * 0.85);
            cmix(C, K.pad, sstep(-0.6, -0.9, P.ny) * sstep(0.012, 0.006, P.y));
            break;
          case 'ear':
            cset(C, K.ear); cmix(C, K.earIn, sstep(0.0, 0.6, P.nz) * 0.85);
            break;
        }
        cmul(C, 0.92 + 0.14 * grain(P, 260, 80) + 0.05 * (fine - 0.5));
        C.ro = 0.84;
        C.fl = P.part === 'tail' ? 0.8 : P.part === 'body' ? 0.8 : P.part === 'head' ? 0.4 : 0.3;
      },
      // kittens: fluffy, grayer, the stripes softer
      babyPaint(P, C) {
        cmix(C, hex(0x8A8070), 0.3);
        C.fl = Math.min(1, C.fl * 1.4 + 0.15);
      },
      baby: { head: 1.65, muzzle: 0.6, eye: 1.25, ear: 1.3, neck: [0.68, 1.15], body: [1.1, 1.1, 0.78], leg: [0.72, 1.18], tail: 0.55, fluff: 0.002 },
      modelSpec: { baby: { eye: 1.06, fluff: 0, leg: [0.7, 1.02], body: [1.12, 1.12, 0.72] } },
      anim: {
        type: 'legged', walk: 0.75, trot: 1.6, run: 4.5, stride: 0.34, strideMax: 2.4, maxRate: 9,
        duty: [0.64, 0.46, 0.3], lift: [0.025, 0.03], flexF: 1.5, flexH: 0.9,
        gaits: { g: [0.48, 0.56, 0.0, 0.07] },
        // light, smooth steps
        bob: [0.002, 0.006, 0.02], pitchRun: 0.16, flexRun: 0.32, rumpFlex: 0.9, roll: 0.015,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], nod: 0.025, runNeck: 0.15, trotNeck: 0.05,
        eatPitch: 0.15, eatDrop: 0.02, eatY: 0.015, eatElev: [-50, -70, -90], chestEat: 0.08, chew: 0.05, chewRate: 9,
        // the tail goes up when it walks, hooked at the tip; hangs in a curve when it stands
        tail: ['tail1', 'tail2', 'tail3'], tailIdle: [-0.35, 0.25, 0.45], tailRun: [0.15, 0.0, 0.0], tailWalkLift: [1.7, -0.25, -0.55],
        tailSway: 0.1, tailWalk: 0.05, tailFlick: 0.25, wag: 0.15,
        ears: ['earL', 'earR'], earBack: 0.5, lookAmp: 0.8,
        // (round 17: cats swim now; a house cat floats low, only its head and the top of its back out of the water.
        // It was 0.17, which the big cats on bigCat still use)
        floatDepth: 0.2, swimHead: -0.4,
        climb: { splay: 0.55, drop: 0.55, reach: 0.25, neck: -0.35, tail: [-0.3, -0.05, 0], flex: 0.2, toe: 0.8 },
        sleep: { style: 'curl', neck: [2.6, 1.1], tail: [2.5, 0.0], bend: 1.3, roll: 0.3, rumpBend: 0.5 },
        sit: { idle: 3, pitch: 0.62, drop: 0.6, rump: 0.5, chest: 0.25, front: [0.06, 0.0], hind: [0.3, 0.05, 0.0], neck: [-0.15, 0.0, 0.0], tail: [1.0, 0.25, 0.15], tailYaw: [0.6, 1.0, 1.0],
          // round 7: the tail curls round to the front paws
          wrap: [1.35, 2.8, 3.35], wrapY: [0.1, 0.0, -0.02] },
      },
    };
  };

  // ===== round 7: cats and a hamster =====
  // Five more cats on the tabby's skeleton and animation: a black cat, an orange (ginger) tabby, a calico, a Siamese and
  // a fluffy white long-haired cat. Their sculpted models (tools/blender: blackcat.py and the others) share the tabby's
  // mesh or have their own; these specs give their colors to the procedural fallback and their eyes and settings.
  ids.push('blackcat', 'orangecat', 'calico', 'siamese', 'whitecat', 'hamster');
  const lum = (C) => C.r * 0.3 + C.g * 0.59 + C.b * 0.11;
  const CAT_TYPES = {
    // solid glossy black, yellow-gold eyes, a dark nose
    blackcat: { iris: 0xD9A520, nose: 0x2A2224, coat(P, C, l) { cset(C, mixc(hex(0x15110F), hex(0x2C2622), sstep(0.25, 0.8, l) * 0.7)); C.ro = 0.6; } },
    // ginger mackerel tabby: rust bars on orange, cream chin and chest, amber eyes
    orangecat: { iris: 0xD48A26, coat(P, C, l) { cset(C, l < 0.36 ? mixc(hex(0xA4521F), hex(0xD48A44), sstep(0.12, 0.36, l)) : mixc(hex(0xD48A44), hex(0xF3E0BE), sstep(0.5, 0.8, l))); } },
    // white with big patches of orange and black, green eyes
    calico: { iris: 0x86A63E, coat(P, C) {
      const white = Math.max(sstep(-0.1, -0.5, P.ny), P.part === 'hleg' || P.part === 'fleg' ? sstep(0.13, 0.08, P.y) : 0, P.part === 'head' ? sstep(0.25, 0.262, P.z) : 0);
      const o = sstep(0.52, 0.58, noise(P.x * 13 + 5, P.y * 13, P.z * 13)), k = sstep(0.55, 0.61, noise(P.x * 11 - 3, P.y * 11 + 9, P.z * 11));
      const c = mixc(mixc(hex(0xF2EEE6), hex(0xD9873E), o), hex(0x1E1A18), k * (1 - o * 0.5));
      cset(C, mixc(c, hex(0xF2EEE6), white));
    } },
    // cream with seal-brown points (mask, ears, legs, tail), blue eyes; kittens are nearly all cream
    siamese: { iris: 0x3E86DA, nose: 0x3A2A26, coat(P, C) {
      const pt = Math.max(P.part === 'ear' ? 1 : 0, P.part === 'head' ? sstep(0.225, 0.255, P.z) : 0, P.part === 'tail' ? sstep(0.02, 0.12, P.arc) : 0,
        P.part === 'hleg' || P.part === 'fleg' ? sstep(0.16, 0.08, P.y) : 0);
      cset(C, mixc(mixc(hex(0xEFE4CC), hex(0xD8C6A2), sstep(0.2, 0.8, P.ny) * 0.6), hex(0x3B2B21), pt));
    }, baby(P, C) { cmix(C, hex(0xF0E6D2), 0.75); },
      // big ears set lower and wider (the sculpted model's ears sit on this bone)
      spec(s) { for (const b of s.bones) if (b[0] === 'earL') { b[2] = 0.026; b[3] = 0.301; b[4] = 0.193; } } },
    // long-haired white (Persian-like), copper eyes
    whitecat: { iris: 0xD27A26, coat(P, C, l) { cset(C, mixc(hex(0xF5F2EC), hex(0xE2DCD0), sstep(0.6, 0.2, l) * 0.5)); },
      // small ears set wide and low (the sculpted model's ears sit on this bone)
      spec(s) { s.shell.len = 0.02; s.shell.lean = 0.6; for (const b of s.bones) if (b[0] === 'earL') { b[2] = 0.029; b[3] = 0.309; b[4] = 0.192; } } },
  };
  for (const id in CAT_TYPES) SPEC[id] = () => {
    const s = SPEC.cat(), T = CAT_TYPES[id], tabby = s.paint;
    s.paint = (P, C) => { tabby(P, C); T.coat(P, C, lum(C)); };
    if (T.baby) s.babyPaint = (P, C) => { T.baby(P, C); C.fl = Math.min(1, C.fl * 1.4 + 0.15); };
    else s.babyPaint = (P, C) => { C.fl = Math.min(1, C.fl * 1.4 + 0.15); };
    s.eyes[0].iris = T.iris;
    if (T.nose) s.accent[0].col = T.nose;
    if (T.spec) T.spec(s);
    return s;
  };

  // ===== round 17: Pallas's cat =====
  // A small wild cat of the cold steppe on the tabby's skeleton and animation (tools/blender/pallascat.py, on the fluffy
  // white cat's coat in the sculpt): about the size of a house cat but much bigger looking in its very long, thick,
  // frosted gray coat; a flat broad face, small round ears set low and wide on the sides of the head, round pupils,
  // yellow-green eyes, a thick ringed tail with a black tip. It walks low and slow, the tail carried low.
  ids.push('pallascat');
  SPEC.pallascat = () => {
    const s = SPEC.cat();
    for (const b of s.bones) if (b[0] === 'earL') { b[2] = 0.036; b[3] = 0.293; b[4] = 0.187; }
    for (const fp of s.fur) if (fp.name === 'body' || fp.name === 'tail') fp.keys = fp.keys.map((q) => [q[0], q[1], q[2], q[3] * 1.3, q[4] * 1.3, q[5] * 1.3]);
    const K = { gray: hex(0x9A9488), frost: hex(0xD8D4CA), dark: hex(0x2A2622), white: hex(0xECE8E0), rust: hex(0x8A7458) };
    s.paint = (P, C) => {
      cset(C, K.gray); cmix(C, K.frost, (noise(P.x * 300, P.y * 300, P.z * 300) - 0.3) * 0.6); cmix(C, K.rust, sstep(-0.3, -0.8, P.ny) * 0.3);
      if (P.part === 'tail') { cmix(C, K.dark, sstep(0.7, 0.85, Math.sin(P.arc * 120) * 0.5 + 0.5) * 0.8); cmix(C, K.dark, sstep(P.len - 0.05, P.len - 0.035, P.arc)); }
      if (P.part === 'head') cmix(C, K.white, sstep(-0.3, -0.7, P.ny) * 0.8);
      C.ro = 0.86; C.fl = P.part === 'head' ? 0.5 : 1;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0x6E6A64), 0.45); C.fl = 1; };
    Object.assign(s.eyes[0], { iris: 0xB8BC52, pupil: 'round', pupilR: 0.34, rim: 0x3A3A14 });
    s.accent[0].col = 0x8A625C;
    s.shell.len = 0.024; s.shell.lean = 0.6;
    s.baby = Object.assign({}, s.baby, { eye: 1.35 });
    Object.assign(s.anim, { walk: 0.6, trot: 1.4, run: 3.8, tailIdle: [-0.45, 0.1, 0.2], tailWalkLift: [0.4, 0.1, 0.0], tailFlick: 0.12, wag: 0.08 });
    return s;
  };

  // ===== HAMSTER (a Syrian, golden hamster) =====
  // Round and compact: golden orange back, white belly and cheeks, short legs on small pink paws, small round ears,
  // shiny black eyes, a pink nose with whiskers, almost no tail. It scurries, sits up on its hind legs now and then,
  // sits up to eat with the food in its front paws (eatUp), and its cheek pouches fill up as it eats (cheeks).
  SPEC.hamster = () => {
    const xF = 0.019, xH = 0.024;
    const K = { gold: hex(0xC98A48), back: hex(0xA8703C), white: hex(0xF1ECE2), pink: hex(0xE8A9A0), ear: hex(0x9A6A48), nose: 0xD98E8E };
    const wh = [[0.0, 0.0, 0.026], [0.0015, -0.0015, 0.024], [0.003, -0.003, 0.021]].map((w) => ({
      kind: 'tube', bone: 'head', mirror: true, segs: 3, col: 0xE8E2D6,
      pts: [[0.006, 0.041 + w[1], 0.07], [0.006 + w[2] * 0.5, 0.042 + w[1] + w[0], 0.068 - w[2] * 0.2], [0.006 + w[2], 0.041 + w[1] + w[0] * 2 - w[2] * 0.1, 0.064 - w[2] * 0.45]],
      radii: [0.0003, 0.0002, 0.0001],
    }));
    return {
      // about 15 cm of hamster plus its coat (17 cm nose to tail stub), 8.5 cm to the top of its back
      size: { length: 0.17, height: 0.085, radius: 0.042, eyeHeight: 0.055 },
      tex: [256, 256], rough: 0.9,
      detail: { kind: 'fur', tile: 0.008, amt: 0.16, bump: 0.3, sheen: 0.3 },
      shell: { parts: ['body', 'head'], len: 0.006, n: 4, lean: 0.8, babyLen: 1.5 },
      bones: [
        ['hips', null, 0, 0.04, -0.02],
        ['rump', 'hips', 0, 0.038, -0.045],
        ['chest', 'hips', 0, 0.04, 0.018],
        ['neck', 'chest', 0, 0.042, 0.034],
        ['head', 'neck', 0, 0.046, 0.044],
        ['tail1', 'rump', 0, 0.03, -0.07],
        ['thighL', 'rump', xH, 0.032, -0.04, 1],
        ['shinL', 'thighL', xH + 0.001, 0.018, -0.029, 1],
        ['hmetaL', 'shinL', xH + 0.001, 0.008, -0.044, 1],
        ['hpawL', 'hmetaL', xH + 0.001, 0.003, -0.034, 1],
        ['armL', 'chest', xF, 0.032, 0.03, 1],
        ['foreL', 'armL', xF + 0.001, 0.019, 0.026, 1],
        ['fmetaL', 'foreL', xF + 0.001, 0.008, 0.032, 1],
        ['fpawL', 'fmetaL', xF + 0.001, 0.003, 0.037, 1],
        ['earL', 'head', 0.0185, 0.069, 0.033, 1],
        // cheek pouches: they swell as it stuffs food in
        ['cheekL', 'head', 0.019, 0.036, 0.05, 1],
      ],
      fur: [
        { name: 'body', bones: ['rump', 'hips', 'chest', 'neck', 'head'], blend: 0.012, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.035, -0.076, 0.016, 0.014, 0.014],
          [0, 0.038, -0.066, 0.03, 0.03, 0.026],
          [0, 0.04, -0.048, 0.037, 0.036, 0.03],
          [0, 0.041, -0.022, 0.039, 0.037, 0.031],
          [0, 0.041, 0.002, 0.037, 0.035, 0.03],
          [0, 0.043, 0.022, 0.033, 0.031, 0.028],
          [0, 0.045, 0.036, 0.029, 0.028, 0.025],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.047, 0.03, 0.026, 0.026, 0.022],
          [0, 0.048, 0.045, 0.028, 0.025, 0.022],
          [0, 0.046, 0.058, 0.021, 0.02, 0.018],
          [0, 0.043, 0.068, 0.013, 0.013, 0.012],
          [0, 0.041, 0.075, 0.007, 0.007, 0.007],
        ] },
        { name: 'tail', bones: ['rump', 'tail1'], segs: 6, cap1: 2, keys: [
          [0, 0.031, -0.07, 0.004, 0.004, 0.004],
          [0, 0.028, -0.081, 0.003, 0.003, 0.003],
        ] },
        { name: 'hleg', mirror: true, bones: ['rump', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.006, segs: 8, cap1: 2, keys: [
          [xH - 0.006, 0.03, -0.04, 0.012, 0.014, 0.014],
          [xH, 0.018, -0.031, 0.007, 0.008, 0.008],
          [xH + 0.001, 0.008, -0.042, 0.0045, 0.0045, 0.0045],
          [xH + 0.001, 0.003, -0.03, 0.0055, 0.0025, 0.0025],
          [xH + 0.001, 0.003, -0.022, 0.0045, 0.002, 0.002],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.006, segs: 8, cap1: 2, keys: [
          [xF - 0.005, 0.03, 0.03, 0.01, 0.011, 0.011],
          [xF, 0.019, 0.027, 0.0055, 0.006, 0.006],
          [xF + 0.001, 0.008, 0.032, 0.004, 0.004, 0.004],
          [xF + 0.001, 0.003, 0.039, 0.0045, 0.0022, 0.0022],
        ] },
        // small round ears, thin, facing forward and out
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, cap1: 2, capLen1: 0.8, keys: [
          [0.016, 0.065, 0.04, 0.005, 0.0016, 0.0016],
          [0.02, 0.071, 0.039, 0.0065, 0.0012, 0.0012],
          [0.023, 0.075, 0.038, 0.004, 0.001, 0.001],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.042, 0.0755], r: 0.0032, s: [1.2, 0.85, 0.8], col: K.nose },
        ...wh,
      ],
      accentRough: 0.4,
      eyes: [{ bone: 'head', p: [0.0165, 0.055, 0.056], r: 0.0032, dir: [0.78, 0.3, 0.55], iris: 0x0A0606, irisR: 0.97, pupilR: 0.6, lid: [0.85, -0.85, 0.12] }],
      mouth: [0, 0.034, 0.072],
      paint(P, C) {
        cset(C, K.gold);
        cmix(C, K.back, sstep(0.3, 0.85, P.ny) * 0.5);
        // white belly, chest, cheeks and muzzle; pink paws and inner ears
        cmix(C, K.white, sstep(-0.05, -0.45, P.ny));
        if (P.part === 'head') cmix(C, K.white, sstep(0.0, -0.35, P.ny) * 0.9 + sstep(0.062, 0.07, P.z) * 0.5);
        if (P.part === 'hleg' || P.part === 'fleg') { cmix(C, K.white, 0.6); cmix(C, K.pink, sstep(0.012, 0.005, P.y)); }
        if (P.part === 'ear') { cset(C, K.ear); cmix(C, K.pink, 0.4); }
        if (P.part === 'tail') cmix(C, K.pink, 0.3);
        cmul(C, 0.93 + 0.12 * grain(P, 300, 120));
        C.ro = 0.86;
        C.fl = P.part === 'body' ? 1 : P.part === 'head' ? 0.6 : 0.2;
      },
      // pups: a fuzzy little golden hamster, a touch paler
      babyPaint(P, C) { cmix(C, hex(0xE0B07A), 0.25); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
      baby: { head: 1.3, muzzle: 0.8, eye: 1.05, ear: 0.95, neck: [0.9, 1.05], body: [1.02, 1.0, 0.92], leg: [0.85, 1.08], tail: 0.8 },
      anim: {
        type: 'legged', walk: 0.45, trot: 1.0, run: 2.2, stride: 0.05, strideMax: 2.4, maxRate: 13,
        duty: [0.6, 0.5, 0.4], lift: [0.007, 0.008], flexF: 1.0, flexH: 0.8,
        // quick little scurrying steps
        bob: [0.0012, 0.0025, 0.005], pitchRun: 0.05, flexRun: 0.08, roll: 0.035,
        neck: ['neck', 'head'], neckDist: [0.5, 0.5], nod: 0.04, eatY: 0.004, eatElev: [-30, -45], chew: 0.05, chewRate: 16,
        tail: ['tail1'], tailIdle: [0.0], tailSway: 0.05, tailWalk: 0.04,
        ears: ['earL', 'earR'], earBack: 0.3, lookAmp: 0.7,
        floatDepth: 0.04, swimHead: -0.3,
        // sits up on its hind legs now and then to look around, and to eat, with the food in its front paws
        sitUp: 1.05, sitDrop: 0.0, sitNeckD: [-0.45, 0.3], sitPaws: [0.25, 0.42, 1.6], sitSome: 7, sitRump: 0.35,
        eatUp: 1.05, cheeks: ['cheekL', 'cheekR'], cheekPuff: 0.45,
        // sleeps curled up in a ball, the head tucked down to its belly
        sleep: { style: 'curl', neck: [0.6, 1.5], tail: [0.3, 0.0], bend: 0.55, roll: 0.1 },
      },
    };
  };

  // ===== round 7: dog breeds (Black Lab, Dalmatian, Husky, Beagle, Chihuahua) =====
  // Every breed is the golden retriever (SPEC.dog) refitted. dogFit maps the golden's skeleton and body to the
  // breed's build: an overall scale s, the legs (kL) and the body above them (kB) taller or shorter, the body longer
  // (kz) or wider (kw), stouter or slimmer legs (kLW), the head carried higher or further forward (neck). The head goes
  // through a second map: the golden head frame moved with the neck, turned by pitch, scaled by k, and in it the skull
  // and the muzzle each with their own length (kS, kM), width (kSW, kMW, kTW at the nose) and depth (kDome over the
  // skull, kJaw under it, kMD for the muzzle). Each breed brings its own ears, tail, eyes, coat and gaits.
  // tools/blender/dogkit.py refits the sculpted bodies with the same numbers.
  ids.push('lab', 'dalmatian', 'husky', 'beagle', 'chihuahua');
  const DOGI = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return (b - a) * (x * x * x - 0.5 * x * x * x * x) + Math.max(0, t - b); };
  const DOG_HO = [0, 0.715, 0.335], DOG_HA = [0, -0.2 / Math.hypot(0.2, 1), 1 / Math.hypot(0.2, 1)], DOG_HU = [0, 1 / Math.hypot(0.2, 1), 0.2 / Math.hypot(0.2, 1)];
  function dogFit(B) {
    const s = B.s, kL = B.kL || 1, kB = B.kB || 1, kz = B.kz || 1, kw = B.kw || 1, kLW = B.kLW || 1, nk = B.neck || [0, 0];
    const H = Object.assign({ k: 1, pitch: 0, kS: 1, kM: 1, kSW: 1, kMW: 1, kDome: 1, kMD: 1, kJaw: 1 }, B.head || {});
    if (H.kTW == null) H.kTW = H.kMW;
    const Y = (y) => y + (kL - 1) * DOGI(0.05, 0.09, y) + (kB - kL) * DOGI(0.28, 0.34, y);
    // a golden body point -> the breed's (leg 'f' or 'h': the leg keeps its own thickness about its middle line)
    const body = (x, y, z, leg) => {
      const x0 = leg === 'f' ? 0.077 : leg === 'h' ? 0.081 : 0;
      const X = leg ? (x < 0 ? -1 : 1) * (x0 * kw + (Math.abs(x) - x0) * kLW) : x * kw;
      const w = sstep(0.52, 0.7, y) * sstep(0.18, 0.26, z);
      return [s * X, s * (Y(y) + w * nk[0]), s * (z * kz + w * nk[1])];
    };
    const ho = body(DOG_HO[0], DOG_HO[1], DOG_HO[2]), sh = s * H.k, c = Math.cos(H.pitch), sn = Math.sin(H.pitch);
    const rot = (v) => [v[0], v[1] * c + v[2] * sn, -v[1] * sn + v[2] * c];
    const ha = rot(DOG_HA), hu = rot(DOG_HU);
    const hs = (t) => H.kS * t + (H.kM - H.kS) * DOGI(0.105, 0.135, t);
    const kx = (t) => lerp(lerp(H.kSW, H.kMW, sstep(0.09, 0.16, t)), H.kTW, sstep(0.17, 0.24, t));
    const ku = (t, u) => lerp(u > 0 ? H.kDome : H.kJaw, H.kMD, sstep(0.095, 0.14, t));
    const hlocal = (x, u, t) => [sh * x, ho[1] + sh * (ha[1] * t + hu[1] * u), ho[2] + sh * (ha[2] * t + hu[2] * u)];
    // a golden head point -> the breed's (and its place along the golden head, t)
    const head = (x, y, z) => {
      const dy = y - DOG_HO[1], dz = z - DOG_HO[2], t = dy * DOG_HA[1] + dz * DOG_HA[2], u = dy * DOG_HU[1] + dz * DOG_HU[2];
      return hlocal(x * kx(t), u * ku(t, u), hs(t));
    };
    const along = (y, z) => (y - DOG_HO[1]) * DOG_HA[1] + (z - DOG_HO[2]) * DOG_HA[2];
    return { s, sh, kw, kB, kz, kLW, H, body, head, along, kx, ku, rot };
  }
  // the ears (golden head point B, direction A, L long, W half wide in golden units): loft keys for the procedural body
  function dogEar(E, F) {
    const B = F.head(E.B[0], E.B[1], E.B[2]), sh = F.sh, L = E.L * sh, W = E.W * sh;
    const n = Math.hypot(E.A[0], E.A[1], E.A[2]), A = E.A.map((v) => v / n), keys = [];
    for (let i = 0; i <= 4; i++) {
      const u = i / 4;
      let hw;
      if (E.type === 'drop') {
        const w0 = E.w0 || 0.78, um = E.um || 0.33, p = E.p || 2;
        hw = u < um ? w0 + (1 - w0) * Math.sqrt(u / um) : Math.pow(Math.max(0, 1 - Math.pow((u - um) / (1 - um), p)), 1 / p);
      } else hw = Math.pow(1 - u, 0.85) * (0.75 + 0.25 * Math.sqrt(Math.min(1, u * 4)));
      hw = Math.max(hw * W, 0.08 * W);
      const th = (0.0065 * (1 - u) + 0.0042 * u) * sh, P = [B[0] + A[0] * L * u, B[1] + A[1] * L * u, B[2] + A[2] * L * u];
      keys.push(E.type === 'drop' ? [P[0], P[1], P[2], th, hw, hw] : [P[0], P[1], P[2], hw, th, th]);
    }
    return { B, keys, tip: [B[0] + A[0] * L, B[1] + A[1] * L, B[2] + A[2] * L] };
  }
  // a breed spec from the golden's: B = fit numbers, head, ear, tail (keys [dy, dz, r] from the golden's tail root,
  // times s, and the keys its three bones sit on), eye, nose, paint, babyPaint, baby, modelSpec, anim, collar
  function dogBreed(B) {
    const g = SPEC.dog(), F = dogFit(B), s = F.s, sh = F.sh;
    const legOf = (n) => (/^(arm|fore|fmeta|fpaw)/.test(n) ? 'f' : /^(thigh|shin|hmeta|hpaw)/.test(n) ? 'h' : null);
    const root = F.body(0, 0.507, -0.36);
    const tail = B.tail.map((k) => [root[1] + k[0] * s, root[2] + k[1] * s, k[2] * s, (k[3] || 0) * s]);
    const ear = dogEar(B.ear, F);
    const bones = g.bones.map((b) => {
      const n = b[0], o = b.slice();
      let p;
      if (n === 'head') p = F.head(b[2], b[3], b[4]);
      else if (n === 'earL') p = ear.B;
      else if (/^tail\d$/.test(n)) { const k = tail[B.tailBones[+n[4] - 1]]; p = [0, k[0], k[1]]; }
      else p = F.body(b[2], b[3], b[4], legOf(n));
      o[2] = p[0]; o[3] = p[1]; o[4] = p[2];
      return o;
    });
    const fur = g.fur.map((fp) => {
      const o = Object.assign({}, fp);
      if (fp.name === 'tail') o.keys = tail.map((k) => [0, k[0], k[1], k[2], k[2] + k[3], k[2]]);
      else if (fp.name === 'ear') o.keys = ear.keys;
      else if (fp.name === 'head') o.keys = fp.keys.map((k) => { const p = F.head(k[0], k[1], k[2]), t = F.along(k[1], k[2]); return [p[0], p[1], p[2], k[3] * sh * F.kx(t), k[4] * sh * F.ku(t, 1), k[5] * sh * F.ku(t, -1)]; });
      else {
        const leg = fp.name === 'fleg' ? 'f' : fp.name === 'hleg' ? 'h' : null, kr = leg ? s * F.kLW : s;
        o.keys = fp.keys.map((k) => { const p = F.body(k[0], k[1], k[2], leg); return [p[0], p[1], p[2], k[3] * kr * (leg ? 1 : F.kw), k[4] * kr * (leg ? 1 : F.kB), k[5] * kr * (leg ? 1 : F.kB)]; });
      }
      return o;
    });
    const E = Object.assign({ k: 1, iris: 0x4A2A14 }, B.eye || {}), ge = g.eyes[0];
    const eyeP = F.head(ge.p[0], ge.p[1], ge.p[2]);
    const nose = F.head(0, 0.67, 0.57), top = F.head(0, 0.758, 0.4);
    const tailZ = Math.min(...tail.map((k) => k[1]), F.body(0, 0.5, -0.4)[2]), tailY = Math.max(...tail.map((k) => k[0] + k[2]));
    const A = Object.assign({}, g.anim);
    for (const k of ['stride', 'floatDepth']) A[k] = g.anim[k] * s;
    for (const k of ['lift', 'bob', 'eatSplay']) A[k] = g.anim[k].map((v) => v * s);
    A.eatDrop = g.anim.eatDrop * s;
    Object.assign(A, B.anim || {});
    return Object.assign({}, g, {
      size: { length: +((nose[2] + 0.015 * sh - tailZ) * 1.03).toFixed(3), height: +Math.max(top[1], ear.tip[1] + 0.01 * sh, tailY).toFixed(3), radius: +(0.24 * s * F.kw).toFixed(3), eyeHeight: +eyeP[1].toFixed(3) },
      bones, fur,
      accent: [{ kind: 'sphere', bone: 'head', c: nose, r: 0.0145 * sh * (B.nose || 1), s: [1.2, 0.8, 0.72], col: B.noseCol || 0x1C1614 }],
      eyes: [Object.assign({}, ge, { p: eyeP, r: ge.r * sh * E.k, dir: F.rot(ge.dir), iris: E.iris })],
      mouth: F.head(g.mouth[0], g.mouth[1], g.mouth[2]),
      paint: B.paint, babyPaint: B.babyPaint,
      baby: Object.assign({}, B.baby || g.baby, { muzzleDir: F.rot(DOG_HA) }), modelSpec: B.modelSpec || g.modelSpec,
      anim: A,
    });
  }
  // Black Lab: shorter coupled, broader and stouter than the golden, a broad skull and blunt muzzle, smaller ears,
  // the thick round otter tail; a short glossy black coat
  SPEC.lab = () => dogBreed({
    s: 1.0, kL: 1.0, kB: 1.02, kz: 0.98, kw: 1.08, kLW: 1.07, neck: [-0.004, -0.008],
    head: { k: 1.0, pitch: 0, kS: 1.0, kM: 0.9, kSW: 1.14, kMW: 1.15, kTW: 1.2, kDome: 1.0, kMD: 1.04, kJaw: 1.05 },
    ear: { type: 'drop', B: [0.066, 0.721, 0.386], A: [0.14, -1, 0.06], L: 0.095, W: 0.04, w0: 0.86, um: 0.24, p: 1.6 },
    tail: [[0, 0, 0.04], [-0.006, -0.03, 0.038], [-0.02, -0.074, 0.033], [-0.04, -0.118, 0.0275], [-0.066, -0.162, 0.0235],
      [-0.096, -0.202, 0.0195], [-0.128, -0.236, 0.0158], [-0.156, -0.262, 0.0118], [-0.172, -0.276, 0.0068]], tailBones: [1, 3, 5],
    eye: { iris: 0x5A3418 }, nose: 1.05, noseCol: 0x131212,
    paint(P, C) {
      cset(C, hex(0x1B1A1C));
      cmix(C, hex(0x2E2622), sstep(0.35, 0.9, P.ny) * 0.3);
      cmix(C, hex(0x0F0E10), sstep(-0.2, -0.7, P.ny) * 0.5);
      cmul(C, 0.92 + 0.14 * grain(P, 140, 40));
      C.ro = 0.55;
      C.fl = P.part === 'tail' ? 0.5 : P.part === 'body' ? 0.4 : 0.25;
    },
    babyPaint(P, C) { cmix(C, hex(0x221E1C), 0.4); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
    anim: { walk: 1.2, trot: 2.6, run: 6.0 },
  });
  // Dalmatian: lean and leggy, a long arched neck, a long lean head, thin ears set high, a long tapering tail with a
  // slight upward curve; white with round black spots (puppies are born white)
  SPEC.dalmatian = () => dogBreed({
    s: 1.0, kL: 1.12, kB: 0.92, kz: 0.96, kw: 0.86, kLW: 0.86, neck: [0.032, 0.026],
    head: { k: 0.97, pitch: 0.06, kS: 1.0, kM: 1.06, kSW: 0.9, kMW: 0.86, kTW: 0.84, kDome: 0.93, kMD: 0.9, kJaw: 0.92 },
    ear: { type: 'drop', B: [0.062, 0.738, 0.384], A: [0.16, -1, 0.1], L: 0.1, W: 0.042, w0: 0.95, um: 0.12, p: 1.35 },
    tail: [[0, 0, 0.025], [-0.004, -0.032, 0.024], [-0.018, -0.08, 0.021], [-0.042, -0.13, 0.018], [-0.075, -0.175, 0.0155], [-0.115, -0.212, 0.013],
      [-0.16, -0.235, 0.0105], [-0.205, -0.245, 0.0082], [-0.24, -0.24, 0.0062], [-0.262, -0.228, 0.0042]], tailBones: [1, 3, 6],
    eye: { iris: 0x4A2A16 }, noseCol: 0x141212,
    paint(P, C) {
      cset(C, hex(0xF1EFE8));
      cmix(C, hex(0xE6E0D3), sstep(-0.2, -0.7, P.ny) * 0.6);
      const k = P.part === 'body' ? 26 : 48;
      cmix(C, hex(0x181616), sstep(0.34, 0.27, cells(P.x * k + 3.1, P.y * k, P.z * k)) * (P.part === 'ear' ? 1.3 : 1));
      C.ro = 0.6;
      C.fl = P.part === 'tail' ? 0.4 : P.part === 'body' ? 0.35 : 0.2;
    },
    babyPaint(P, C) { cmix(C, hex(0xF1EFE8), 0.85); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
    anim: { walk: 1.3, trot: 3.0, run: 7.5 },
  });
  // Siberian husky: a little lighter than the golden, a thick ruff, erect triangular ears, ice blue eyes, the bushy
  // tail curled up over the back; gray over white with the mask
  SPEC.husky = () => dogBreed({
    s: 0.95, kL: 1.04, kB: 0.97, kz: 1.03, kw: 0.94, kLW: 0.92, neck: [0.012, 0.004],
    head: { k: 0.98, pitch: 0.05, kS: 1.0, kM: 0.9, kSW: 1.0, kMW: 0.92, kTW: 0.8, kDome: 1.02, kMD: 0.88, kJaw: 0.9 },
    ear: { type: 'erect', B: [0.03, 0.753, 0.373], A: [0.14, 1, 0.06], L: 0.072, W: 0.034 },
    tail: [[0, 0, 0.03, 0], [0.03, -0.025, 0.031, 0.006], [0.075, -0.035, 0.03, 0.012], [0.12, -0.02, 0.028, 0.016], [0.155, 0.015, 0.025, 0.018],
      [0.17, 0.06, 0.022, 0.017], [0.16, 0.105, 0.018, 0.014], [0.135, 0.14, 0.013, 0.01], [0.11, 0.155, 0.008, 0.005]], tailBones: [1, 3, 5],
    eye: { k: 0.96, iris: 0x9CC8E8 }, noseCol: 0x151414,
    paint(P, C) {
      cset(C, hex(0xF0EEE9));
      const dark = (P.part === 'body' ? sstep(0.0, 0.4, P.ny) * sstep(0.42, 0.5, P.y / 0.95) : P.part === 'head' ? sstep(0.2, 0.6, P.ny) * 0.9 : P.part === 'ear' ? 1 : P.part === 'tail' ? sstep(-0.2, 0.3, -P.ny) : 0);
      cmix(C, hex(0x6E6E72), dark);
      cmul(C, 0.94 + 0.1 * grain(P, 120, 35));
      C.ro = 0.8;
      C.fl = P.part === 'tail' ? 1 : P.part === 'body' ? 0.8 : 0.4;
    },
    babyPaint(P, C) { cmix(C, hex(0x55555A), 0.25); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
    baby: { head: 1.45, muzzle: 0.42, eye: 1.18, ear: 0.8, neck: [0.55, 1.12], body: [1.12, 1.12, 0.64], leg: [0.7, 1.28], tail: 0.45 },
    anim: { walk: 1.3, trot: 3.2, run: 7.0, tailIdle: [0, 0, 0], tailWalkLift: [0, 0, 0], tailRun: [-0.25, 0, 0], tailHappy: 0.3, wag: 0.5,
      sit: { idle: 6, pitch: 0.8, drop: 0.6, rump: 0.4, chest: 0.1, front: [0.08, 0.0], hind: [0.3, 0.05, 0.0], neck: [0.0, 0.05, 0.0], tail: [0.4, 0.1, 0.0], tailYaw: [0.3, 0.3, 0.2] } },
  });
  // Beagle: a small sturdy hound, a slightly domed skull, a square muzzle, big brown eyes, long low-set ears, the tail
  // carried up with a white tip; black, tan and white
  SPEC.beagle = () => dogBreed({
    s: 0.66, kL: 0.92, kB: 1.05, kz: 1.04, kw: 1.06, kLW: 1.05, neck: [-0.006, -0.004],
    head: { k: 1.14, pitch: 0.04, kS: 1.03, kM: 0.88, kSW: 1.02, kMW: 1.02, kTW: 1.05, kDome: 1.12, kMD: 1.02, kJaw: 1.0 },
    ear: { type: 'drop', B: [0.068, 0.714, 0.384], A: [0.1, -1, 0.12], L: 0.148, W: 0.043, w0: 0.68, um: 0.55, p: 2.2 },
    tail: [[0, 0, 0.026, 0], [0.022, -0.02, 0.025, 0.002], [0.062, -0.034, 0.022, 0.005], [0.11, -0.04, 0.019, 0.007], [0.16, -0.035, 0.0165, 0.008],
      [0.205, -0.02, 0.014, 0.007], [0.24, 0.0, 0.011, 0.005], [0.258, 0.016, 0.006, 0.002]], tailBones: [1, 3, 5],
    eye: { k: 1.18, iris: 0x4A2A12 }, noseCol: 0x151212,
    paint(P, C) {
      cset(C, hex(0xB97A3C));
      if (P.part === 'body') cmix(C, hex(0x1D1B1A), sstep(-0.1, 0.3, P.ny) * sstep(0.3, 0.34, P.y));
      if (P.part === 'tail') cmix(C, P.v > 0.85 ? hex(0xF2EEE6) : hex(0x1D1B1A), 1);
      cmix(C, hex(0xF2EEE6), sstep(-0.3, -0.7, P.ny) + (P.part === 'fleg' || P.part === 'hleg' ? sstep(0.2, 0.14, P.y) : 0));
      cmul(C, 0.94 + 0.1 * grain(P, 140, 40));
      C.ro = 0.7;
      C.fl = P.part === 'tail' ? 0.5 : P.part === 'body' ? 0.4 : 0.25;
    },
    babyPaint(P, C) { if (P.part === 'head' || P.part === 'ear') cmix(C, hex(0x2A2220), 0.4 * sstep(-0.2, 0.4, P.ny)); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
    anim: { walk: 0.95, trot: 2.1, run: 5.2, tailIdle: [0, 0, 0], tailWalkLift: [0.1, 0, 0], tailRun: [-0.1, 0, 0] },
  });
  // Chihuahua: tiny and fine boned, the apple dome head with a short muzzle, big round eyes and very large erect ears
  // flaring out, the tail up in a sickle; a smooth fawn coat
  SPEC.chihuahua = () => dogBreed({
    s: 0.36, kL: 0.95, kB: 0.95, kz: 1.0, kw: 1.0, kLW: 0.7, neck: [-0.02, -0.02],
    head: { k: 1.5, pitch: 0.12, kS: 0.95, kM: 0.5, kSW: 1.12, kMW: 0.85, kTW: 0.75, kDome: 1.55, kMD: 0.8, kJaw: 0.85 },
    ear: { type: 'erect', B: [0.036, 0.748, 0.36], A: [0.62, 0.78, -0.04], L: 0.108, W: 0.054 },
    tail: [[0, 0, 0.024], [0.03, -0.022, 0.022], [0.08, -0.032, 0.0195], [0.135, -0.022, 0.017], [0.18, 0.008, 0.0145],
      [0.208, 0.05, 0.012], [0.21, 0.092, 0.0095], [0.195, 0.122, 0.0065], [0.178, 0.135, 0.004]], tailBones: [1, 3, 5],
    eye: { k: 1.55, iris: 0x2E1A0E }, noseCol: 0x1A1514,
    paint(P, C) {
      cset(C, hex(0xCB9558));
      cmix(C, hex(0xAD7A43), sstep(0.35, 0.9, P.ny) * 0.45);
      cmix(C, hex(0xEAD3AC), sstep(-0.3, -0.8, P.ny) * 0.7);
      if (P.part === 'ear') cmix(C, hex(0xD8A28E), 0.4);
      cmul(C, 0.95 + 0.08 * grain(P, 140, 40));
      C.ro = 0.6;
      C.fl = P.part === 'tail' ? 0.3 : 0.2;
    },
    babyPaint(P, C) { cmix(C, hex(0xDDB27A), 0.3); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
    baby: { head: 1.22, muzzle: 0.7, eye: 1.05, ear: 0.85, neck: [0.6, 1.1], body: [1.12, 1.12, 0.72], leg: [0.72, 1.2], tail: 0.5 },
    modelSpec: { baby: { eye: 0.94, leg: [0.74, 1.1] } },
    anim: { walk: 0.6, trot: 1.3, run: 3.5, tailIdle: [0, 0, 0], tailWalkLift: [0, 0, 0], tailRun: [-0.2, 0, 0], tailHappy: 0.3, wag: 0.6,
      sit: { idle: 4, pitch: 0.8, drop: 0.6, rump: 0.4, chest: 0.1, front: [0.08, 0.0], hind: [0.3, 0.05, 0.0], neck: [0.0, 0.05, 0.0], tail: [0.3, 0.1, 0.0], tailYaw: [0.2, 0.2, 0.2] } },
  });

  // ---------- round 7: eagle, chickadee, rhino ----------
  ids.push('eagle', 'chickadee', 'rhino');

  // ===== EAGLE (bald eagle) =====
  // Built level like the macaw (the flight pose); standPitch tilts the body up to stand. A dark chocolate brown body
  // and wings, white head and tail, a big hooked yellow beak under a heavy brow, yellow feet with black talons.
  // Soaring: long glides with a few slow wingbeats (anim.soar), the primaries spread like fingers.
  SPEC.eagle = () => {
    const xL = 0.064;
    const K = {
      brown: hex(0x3E2C1C), brownDk: hex(0x24180E), brownLt: hex(0x5E4632), white: hex(0xF3F1EB), whiteSh: hex(0xD2CEC4),
      yellow: hex(0xF0BC24), foot: hex(0xEFC248), talon: hex(0x161210),
    };
    const wing = (atlas, fo) => stdWing({
      s: 2.0, sh: [0.075, 0.305, 0.07], prim: 1.0, wid: 1.3, tip: 0.3, secTip: 0.55, primTipWid: 0.85, atlas,
      folded: (fo || {}).folded || { roll: -54, yaw: 4, pitch: -9 }, foldedPos: (fo || {}).pos || [0.012, 0.0, -0.02],
      featherFold: { tert: [112, 104], sec: [106, 93], prim: [98, 91] },
      primSpread: [66, -6],
      flap: { amp: 46, rate: 2.4, upFold: 0.3, twist: 7, glide: 1.5 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 },
    });
    const W = wing(false);
    // the sculpted eagle's wing (feather atlas blades, same bones): one long fingered primary per hand bone, so the
    // spread wing ends in separate fingers; broad secondaries under three rows of coverts; flat layers so the folded
    // wing lies on the back
    const bl = (len, wid, cell, layer, o) => Object.assign({ len, wid, cell, layer, curl: 0.08 }, o || {});
    const WA = birdWing({
      sh: [0.075, 0.305, 0.07], arm: [0.16, 0.2, 0.15], fold: { hum: 86, elb: -170, wri: 172 }, spread: { roll: 2, yaw: 0, pitch: 0 },
      folded: { roll: -62, yaw: 9, pitch: -7 }, foldedPos: [0.006, 0.004, -0.02],
      flap: { amp: 46, rate: 2.4, upFold: 0.3, twist: 7, glide: 1.5 },
      sets: [
        { parent: 'wingL', n: 3, at: [0.2, 0.9], spread: [100, 94], fold: [112, 104], y: 0.008, blades: [bl([0.24, 0.23], [0.12, 0.12], 4, 0.0132, { curl: 0.1 }), bl([0.12, 0.11], [0.12, 0.114], 3, 0.0176, { back: -0.028 })] },
        { parent: 'wforeL', n: 6, at: [0.0, 0.97], spread: [92, 80], fold: [106, 93], layerStep: -0.0024, blades: [
          bl([0.23, 0.21], [0.102, 0.096], 1, 0, { curl: 0.1 }), bl([0.14, 0.13], [0.096, 0.09], 2, 0.0055, { back: -0.012 }),
          bl([0.09, 0.084], [0.09, 0.084], 3, 0.0099, { back: -0.02 }), bl([0.06, 0.056], [0.084, 0.078], 7, 0.0127, { back: -0.032, curl: 0.06 })] },
        { parent: 'whandL', n: 7, at: [0.0, 1.0], spread: [66, -6], fold: [98, 91], layerStep: -0.0024, blades: [
          bl([0.32, 0.43], [0.108, 0.078], 0, -0.0066, { curl: 0.05 }), bl([0.13, 0.11], [0.09, 0.072], 3, 0.0033, { back: -0.024, curl: 0.06 })] },
      ],
    });
    const toes = [{ a: -34, len: 0.044, r: 0.0074, claw: 0.03, clawCol: 0x161210 }, { a: 2, len: 0.054, r: 0.0078, claw: 0.032, clawCol: 0x161210 },
      { a: 36, len: 0.044, r: 0.0074, claw: 0.03, clawCol: 0x161210 }, { a: 180, len: 0.038, r: 0.008, lift: 0.004, claw: 0.036, clawCol: 0x161210 }];
    const foot = [xL, 0.012, 0.034];
    // the white hood: the head and the upper neck
    const hood = (P) => sstep(0.29, 0.33, P.y + 0.25 * (P.z - 0.12)) * sstep(0.09, 0.13, P.z);
    return {
      size: { length: 0.8, height: 0.6, radius: 0.16, eyeHeight: 0.5 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'feather', tile: 0.05, amt: 0.08, bump: 0.2 },
      shell: { parts: ['body', 'head'], len: 0.01, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.24, 0.0],
        ['tail', 'hips', 0, 0.262, -0.18],
        ['neck', 'hips', 0, 0.29, 0.14],
        ['head', 'neck', 0, 0.37, 0.2],
        ['thighL', 'hips', xL - 0.014, 0.215, 0.02, 1],
        ['shinL', 'thighL', xL - 0.002, 0.155, 0.065, 1],
        ['hmetaL', 'shinL', xL, 0.105, 0.015, 1],
        ['hpawL', 'hmetaL', xL, 0.012, 0.034, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'head'], blend: 0.05, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.27, -0.2, 0.03, 0.02, 0.018],
          [0, 0.265, -0.165, 0.065, 0.045, 0.05],
          [0, 0.252, -0.1, 0.098, 0.07, 0.085],
          [0, 0.245, -0.02, 0.112, 0.082, 0.1],
          [0, 0.255, 0.05, 0.108, 0.082, 0.1],
          [0, 0.272, 0.11, 0.09, 0.078, 0.085],
          [0, 0.305, 0.15, 0.066, 0.06, 0.06],
          [0, 0.34, 0.172, 0.056, 0.052, 0.052],
          [0, 0.37, 0.18, 0.05, 0.048, 0.046],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, keys: [
          [0, 0.385, 0.15, 0.04, 0.04, 0.04],
          [0, 0.392, 0.175, 0.05, 0.048, 0.046],
          [0, 0.395, 0.205, 0.05, 0.046, 0.044],
          [0, 0.394, 0.23, 0.042, 0.04, 0.038],
          [0, 0.392, 0.248, 0.028, 0.028, 0.026],
          [0, 0.392, 0.258, 0.016, 0.018, 0.014],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.012, segs: 8, cap1: 2, keys: [
          [xL - 0.014, 0.2, 0.02, 0.03, 0.03, 0.03],
          [xL - 0.002, 0.155, 0.055, 0.03, 0.03, 0.032],
          [xL, 0.11, 0.025, 0.022, 0.022, 0.024],
          [xL, 0.075, 0.025, 0.014, 0.014, 0.014],
          [xL, 0.045, 0.03, 0.0105, 0.0105, 0.0105],
          [xL, 0.018, 0.034, 0.012, 0.01, 0.012],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.02, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.08, 0.305, 0.07, 0.042, 0.02, 0.02],
          [0.235, 0.305, 0.068, 0.044, 0.018, 0.018],
          [0.435, 0.305, 0.066, 0.032, 0.013, 0.013],
          [0.56, 0.305, 0.064, 0.016, 0.007, 0.007],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': {
            cset(C, K.brown);
            cmix(C, K.brownDk, sstep(0.2, 0.9, P.ny) * 0.3);
            cmix(C, K.brownLt, sstep(-0.3, -0.9, P.ny) * 0.25);
            // pale edges on the body feathers, the white hood and white undertail coverts
            cmix(C, K.brownLt, sstep(0.62, 0.9, noise(P.x * 160, P.y * 60, P.z * 160)) * 0.35);
            cmix(C, K.white, hood(P));
            cmix(C, K.white, sstep(-0.15, -0.19, P.z) * sstep(0.0, -0.6, P.ny) * 0.9);
            break;
          }
          case 'head': cset(C, K.white); cmix(C, K.whiteSh, sstep(-0.2, -0.8, P.ny) * 0.4); break;
          case 'leg': cset(C, K.brown); cmix(C, K.foot, sstep(0.07, 0.06, P.y)); break;
          case 'wcov': cset(C, K.brown); cmix(C, K.brownLt, sstep(0.6, 0.9, noise(P.x * 120, P.y * 120, P.z * 120)) * 0.3); break;
        }
        const fine = noise(P.x * 500, P.y * 500, P.z * 500);
        cmul(C, 0.92 + 0.14 * fine);
        C.ro = 0.82;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.8,
        list: [
          ...(md ? WA : W).feathers,
          // the white tail: 12 broad feathers, a little wedge shaped, white coverts over the base
          ...tailFan('tail', [0, 0.262, -0.19], md ? 12 : 10, 0.32, md ? 0.088 : 0.07, 26, -4, 5, { dx: 0.055, dy: 0.012, dz: 0.012, roll: 14, taper: 0.12, curl: 0.03, tip: md ? undefined : 0.55 }),
          ...tailFan('tail', [0, 0.272, -0.17], 7, 0.14, 0.08, 28, 4, 6, { dx: 0.045, taper: 0.15, curl: 0.04, tip: md ? undefined : 0.8 }),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          switch (k) {
            case 0: vane(s, t, C, K.brownDk, hex(0x140D08), hex(0x120C08)); break;
            case 1: vane(s, t, C, K.brownDk, K.brown, hex(0x140D08)); break;
            case 5: case 6: vane(s, t, C, K.white, K.whiteSh, K.whiteSh); break;
            default: vane(s, t, C, K.brown, K.brownLt, K.brownDk);
          }
        },
        babyPaint: downFeather(hex(0x8A8076), hex(0xA49A90), null),
      }),
      accent: [
        // the big hooked upper bill over the cere, and the lower bill
        { kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, col: 0xF0BC24, babyCol: 0x3A3430, keys: [
          [0, 0.392, 0.252, 0.016, 0.017, 0.012],
          [0, 0.392, 0.268, 0.015, 0.016, 0.011],
          [0, 0.388, 0.284, 0.012, 0.013, 0.009],
          [0, 0.379, 0.298, 0.009, 0.01, 0.007],
          [0, 0.366, 0.306, 0.0065, 0.007, 0.005],
          [0, 0.352, 0.305, 0.004, 0.004, 0.003],
          [0, 0.343, 0.299, 0.0015, 0.0015, 0.0015],
        ] },
        { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, capLen1: 0.5, col: 0xE8B422, babyCol: 0x4A4440, keys: [
          [0, 0.371, 0.25, 0.013, 0.008, 0.008],
          [0, 0.369, 0.272, 0.01, 0.006, 0.006],
          [0, 0.368, 0.29, 0.005, 0.004, 0.004],
        ] },
        // the heavy white brow over each eye
        { kind: 'loft', bone: 'head', mirror: true, segs: 6, cap0: 2, cap1: 2, col: 0xF0EEE6, babyCol: 0x8A8076, keys: [
          [0.028, 0.416, 0.212, 0.008, 0.006, 0.004],
          [0.034, 0.417, 0.23, 0.008, 0.006, 0.004],
          [0.034, 0.413, 0.246, 0.005, 0.004, 0.003],
        ] },
        ...birdToes(foot, toes, 0xEFC248, 'hpawL'),
      ],
      accentRough: 0.42,
      modelSpec: { anim: { wing: WA.wing }, baby: { fluff: 0, wing: 0.2, eye: 1.0 } },
      eyes: [{ bone: 'head', p: [0.034, 0.404, 0.229], r: 0.0088, dir: [0.62, 0.06, 0.78], iris: 0xF2E8A8, irisR: 0.9, pupilR: 0.36, rim: 0x6A5A30, babyIris: 0x2A2018 }],
      mouth: [0, 0.37, 0.296],
      anim: {
        type: 'bird', walk: 0.7, run: 1.8, stride: 0.26, strideMax: 1.6, duty: [0.62, 0.5], lift: 0.035, flex: 1.0,
        bob: 0.008, waddle: 0.1, yawSway: 0.06,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], eatPitch: 0.75, eatDrop: 0.04, eatMax: 2.2, peck: 0.16, peckRate: 1.1, eatElev: [-55, -85], eatY: 0.03,
        flyElev: [6, -8], flyPitch: 0.0, standPitch: -0.6, standElev: [62, -8], runPitch: 0.1,
        tail: 'tail', tailWag: 0.06, wing: W.wing, canFly: true, flyLegs: [-0.05, -1.2, 1.6], flyFlex: 0.9, jumpFlap: 0.75, flyTail: 0.02, standTail: 0.22,
        lookPeriod: 3.4, lookRate: 3.5, lookAmp: 1.3, lookDist: [0.35, 0.65],
        sleepNeck: [[0.7, 2.6], [0.45, 0.25]], sleepLevel: 0.45, sleepTail: 0.2, sitDrop: 0.55,
        // soar: glides unless climbing (vy above climb), a few wingbeats every so often
        soar: { climb: 0.7, every: 6.5, beats: 3 },
        // grab: catching a fish at the water surface in flight: feet forward and down (leg heights from the hip),
        // toes open, the body flared up, the wings held up, the head down toward the feet
        grab: { legs: [-0.55, 0.9, -0.3], pitch: -0.5, wings: 28, neck: [0.35, 0.45] },
      },
      baby: { head: 1.45, muzzle: 0.72, eye: 1.08, neck: [0.8, 1.15], body: [1.15, 1.1, 0.95], leg: [0.85, 1.2], tail: 0.25, wing: 0.45, fluff: 0.012 },
      // eaglet: woolly gray-brown down all over, no white head yet
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, P.y < 0.06 ? hex(0xC8B898) : hex(0x7A7068)); return; }
        downPaint(C, P, hex(0x7E746A), 0.12);
        if (P.part === 'head') cmix(C, hex(0x968C82), 0.4);
        C.ro = 0.95;
      },
    };
  };

  // ===== CHICKADEE (black-capped chickadee) =====
  // A tiny round songbird, built level; it hops on the ground and flutters in quick bursts.
  SPEC.chickadee = () => {
    const xL = 0.0105;
    const K = {
      black: hex(0x141414), white: hex(0xF4F2EE), gray: hex(0x8C8E8C), grayDk: hex(0x6A6C6C), buff: hex(0xD9B086), belly: hex(0xECE6DA),
      edge: hex(0xE6E4DE), leg: hex(0x4E5258),
    };
    const W = stdWing({
      s: 0.25, sh: [0.013, 0.056, 0.016], prim: 0.95, wid: 1.2, tip: 0.35, atlas: false,
      folded: { roll: -50, yaw: 3, pitch: -8 }, foldedPos: [0.002, 0.0, -0.002],
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 70, rate: 13, upFold: 0.45, twist: 10, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3 },
    });
    const WA = stdWing({
      s: 0.25, sh: [0.013, 0.056, 0.016], prim: 0.95, wid: 1.2, tip: 0.35, atlas: true,
      folded: { roll: -54, yaw: 3, pitch: -8 }, foldedPos: [0.003, 0.0, -0.002],
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 70, rate: 13, upFold: 0.45, twist: 10, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 },
    });
    const toes = [{ a: -22, len: 0.0085, r: 0.0009, claw: 0.003 }, { a: 2, len: 0.0105, r: 0.00095, claw: 0.0034 }, { a: 25, len: 0.0085, r: 0.0009, claw: 0.003 }, { a: 178, len: 0.0085, r: 0.001, lift: 0.0006, claw: 0.0036 }];
    const foot = [xL, 0.0015, 0.005];
    // cap (crown to the nape, down to the eye line) and bib (chin and throat)
    const cap = (P) => sstep(0.0745, 0.0765, P.y + 0.12 * Math.max(0, 0.04 - P.z) + 0.15 * Math.abs(P.x));
    const bib = (P) => sstep(0.0685, 0.0665, P.y) * sstep(0.035, 0.042, P.z + 0.3 * (0.07 - P.y)) * sstep(0.008, 0.004, Math.abs(P.x) - 0.004 * sstep(0.065, 0.06, P.y));
    return {
      size: { length: 0.135, height: 0.095, radius: 0.03, eyeHeight: 0.078 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'feather', tile: 0.008, amt: 0.06, bump: 0.16 },
      shell: { parts: ['body', 'head'], len: 0.002, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.044, 0.0],
        ['tail', 'hips', 0, 0.05, -0.034],
        ['neck', 'hips', 0, 0.056, 0.026],
        ['head', 'neck', 0, 0.07, 0.036],
        ['thighL', 'hips', xL - 0.002, 0.04, 0.004, 1],
        ['shinL', 'thighL', xL, 0.03, 0.013, 1],
        ['hmetaL', 'shinL', xL, 0.0205, 0.001, 1],
        ['hpawL', 'hmetaL', xL, 0.0015, 0.005, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'head'], blend: 0.008, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.052, -0.04, 0.007, 0.006, 0.005],
          [0, 0.05, -0.03, 0.016, 0.013, 0.012],
          [0, 0.046, -0.015, 0.022, 0.018, 0.019],
          [0, 0.046, 0.0, 0.024, 0.02, 0.021],
          [0, 0.049, 0.014, 0.022, 0.02, 0.02],
          [0, 0.055, 0.025, 0.019, 0.018, 0.018],
          [0, 0.064, 0.032, 0.017, 0.017, 0.016],
          [0, 0.072, 0.036, 0.016, 0.016, 0.015],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, keys: [
          [0, 0.072, 0.022, 0.012, 0.012, 0.011],
          [0, 0.075, 0.034, 0.0165, 0.016, 0.015],
          [0, 0.075, 0.045, 0.015, 0.015, 0.013],
          [0, 0.073, 0.054, 0.01, 0.01, 0.009],
          [0, 0.072, 0.058, 0.005, 0.005, 0.004],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.002, segs: 6, cap1: 2, keys: [
          [xL - 0.002, 0.038, 0.004, 0.005, 0.005, 0.005],
          [xL, 0.03, 0.011, 0.004, 0.004, 0.004],
          [xL, 0.02, 0.002, 0.0011, 0.0011, 0.0011],
          [xL, 0.01, 0.003, 0.001, 0.001, 0.001],
          [xL, 0.002, 0.005, 0.0012, 0.001, 0.0012],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.003, segs: 6, cap0: 2, cap1: 2, keys: [
          [0.014, 0.056, 0.016, 0.006, 0.003, 0.003],
          [0.034, 0.056, 0.016, 0.006, 0.0028, 0.0028],
          [0.06, 0.056, 0.016, 0.0045, 0.002, 0.002],
          [0.078, 0.056, 0.016, 0.002, 0.001, 0.001],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': {
            // soft gray back, buffy peach flanks, a whitish belly, the black bib reaching down the throat
            cset(C, K.gray);
            cmix(C, K.buff, sstep(0.3, -0.2, P.ny) * sstep(0.04, 0.2, Math.abs(P.nx)) * 0.85);
            cmix(C, K.belly, sstep(-0.5, -0.9, P.ny) * 0.8 + sstep(0.3, 0.8, P.nz) * sstep(0.06, 0.05, P.y) * 0.6);
            cmix(C, K.black, cap(P));
            cmix(C, K.black, bib(P));
            cmix(C, K.white, sstep(0.0665, 0.0685, P.y) * sstep(0.0745, 0.0725, P.y) * sstep(0.3, 0.7, Math.abs(P.nx)) * (1 - bib(P)));
            break;
          }
          case 'head': {
            // black cap and bib, bright white cheeks between them back to the nape
            cset(C, K.white);
            cmix(C, K.black, cap(P));
            cmix(C, K.black, bib(P));
            cmix(C, K.gray, sstep(0.03, 0.022, P.z) * (1 - cap(P)) * 0.6);
            break;
          }
          case 'leg': cset(C, K.leg); if (P.y > 0.024) cset(C, K.belly); break;
          case 'wcov': cset(C, K.grayDk); break;
        }
        const fine = noise(P.x * 2500, P.y * 2500, P.z * 2500);
        cmul(C, 0.94 + 0.1 * fine);
        C.ro = 0.8;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.8,
        list: [
          ...(md ? WA : W).feathers,
          // a longish gray tail, square ended (12 feathers)
          ...tailFan('tail', [0, 0.051, -0.036], md ? 10 : 8, 0.062, 0.017, 16, -4, 5, { dx: 0.008, dy: 0.004, dz: 0.002, roll: 22, taper: 0.06, curl: 0.03, tip: md ? undefined : 0.8 }),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          switch (k) {
            case 0: vane(s, t, C, K.grayDk, hex(0x4E5050), hex(0x3A3C3C)); break;
            // secondaries and greater coverts: gray with bright white outer edges (the white wing panel)
            case 1: case 2: vane(s, t, C, K.grayDk, K.grayDk, hex(0x3A3C3C)); cmix(C, K.edge, sstep(0.72, 0.88, s) * 0.9); break;
            case 5: vane(s, t, C, K.grayDk, K.gray, hex(0x3A3C3C)); cmix(C, K.edge, sstep(0.8, 0.92, s) * 0.5); break;
            default: vane(s, t, C, K.gray, K.grayDk, hex(0x4E5050));
          }
        },
        babyPaint: downFeather(hex(0x7C7E7E), hex(0x9A9C9A), null),
      }),
      accent: [
        // a tiny black bill
        { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, capLen1: 0.4, col: 0x161616, babyCol: 0x3A3836, keys: [
          [0, 0.0715, 0.0555, 0.0026, 0.0024, 0.0024],
          [0, 0.0712, 0.0595, 0.0019, 0.0017, 0.0017],
          [0, 0.0707, 0.0635, 0.0009, 0.0008, 0.0008],
        ] },
        // the gape flanges: yellow on chicks only (the adult's are dark and tiny)
        { kind: 'sphere', bone: 'head', c: [0.0028, 0.0702, 0.0548], r: 0.0012, s: [1.0, 0.8, 1.4], mirror: true, col: 0x2A2826, babyCol: 0xF4D23A },
        ...birdToes(foot, toes, 0x4E5258, 'hpawL'),
      ],
      accentRough: 0.4,
      modelSpec: { anim: { wing: WA.wing }, baby: { fluff: 0, wing: 0.2, eye: 1.0 } },
      eyes: [{ bone: 'head', p: [0.0105, 0.0762, 0.047], r: 0.0028, dir: [0.9, 0.12, 0.38], iris: 0x1A1410, irisR: 0.95, pupilR: 0.5, rim: 0x0E0C0A }],
      mouth: [0, 0.0705, 0.0635],
      anim: {
        type: 'bird', walk: 0.35, run: 0.9, stride: 0.035, strideMax: 1.6, duty: [0.6, 0.48], lift: 0.006, flex: 1.1,
        bob: 0.0015, waddle: 0.05, yawSway: 0.06,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], eatPitch: 0.6, eatDrop: 0.004, eatMax: 2.2, peck: 0.16, peckRate: 3.2, eatElev: [-55, -85], eatY: 0.003,
        flyElev: [10, -6], flyPitch: 0.0, standPitch: -0.45, standElev: [62, -4], runPitch: 0.08,
        tail: 'tail', tailWag: 0.25, wing: W.wing, canFly: true, flyLegs: [-0.2, -0.9, 1.6], flyFlex: 1.0, jumpFlap: 0.0, flyTail: 0.05, standTail: 0.1,
        lookPeriod: 1.3, lookRate: 9, lookAmp: 1.2,
        sleepNeck: [[0.8, 2.7], [0.45, 0.2]], sleepLevel: 0.6, sleepTail: 0.25, sitDrop: 0.85,
        fstyle: 'bound',   // (round 19: a few quick beats, then a dip with the wings tucked in)
      },
      baby: { head: 1.4, muzzle: 0.75, eye: 1.08, neck: [0.8, 1.15], body: [1.15, 1.12, 0.92], leg: [0.85, 1.15], tail: 0.35, wing: 0.55, fluff: 0.002 },
      // chick: fluffier, a dull sooty cap and bib, grayer cheeks, a short tail and the yellow gape
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x8A8A8E)); return; }
        const c0 = { r: C.r, g: C.g, b: C.b };
        downPaint(C, P, hex(0x9A9C98), 0.12);
        cmix(C, [c0.r, c0.g, c0.b], 0.55);
        cmix(C, hex(0x3A3836), (cap(P) + bib(P)) * 0.5);
        C.ro = 0.95;
      },
    };
  };

  // ===== round 16: small and tree birds (the cardinal, the blue jay and the ruby-throated hummingbird) =====
  // These three are the chickadee's bird body made bigger or smaller: every chickadee number times k (the cardinal
  // 1.6, the blue jay 2.0, the hummingbird 0.62), and for the hummingbird its legs made short (drop: the body comes
  // down that far between the feet and the knees, in chickadee units). Their sculpts (tools/blender/<id>.py) are made
  // on chickadee.py with the same numbers (tools/blender/refit.py). songBird(o) builds the spec; o gives each bird its
  // own bill, crest, tail, wing shape, colors and moves.
  ids.push('cardinal', 'bluejay', 'hummingbird');
  function songBird(o) {
    const k = o.k, D = o.drop || 0;
    // a chickadee point (or loft key) to this bird's rig
    const Y = (y) => y - D * sstep(0.002, 0.022, y);
    const P3 = (p) => [p[0] * k, Y(p[1]) * k, p[2] * k];
    const SK = (a) => { const p = P3(a); return [p[0], p[1], p[2], a[3] * k, a[4] * k, a[5] * k]; };
    const sc = (a) => a.map((v) => v * k);
    const xL = 0.0105;
    const wo = Object.assign({ s: 0.25, prim: 0.95, wid: 1.2, tip: 0.35, flap: { amp: 70, rate: 13, upFold: 0.45, twist: 10, glide: 4 } }, o.wing);
    const wing = (atlas) => stdWing({
      s: wo.s * k, sh: P3([0.013, 0.056, 0.016]), prim: wo.prim, wid: wo.wid, tip: wo.tip, primTipWid: wo.primTipWid, secTip: wo.secTip, primSpread: wo.primSpread, atlas,
      folded: Object.assign({ roll: atlas ? -54 : -50, yaw: 3, pitch: -8 }, wo.folded), foldedPos: sc(wo.foldedPos || (atlas ? [0.003, 0.0, -0.002] : [0.002, 0.0, -0.002])),
      featherFold: wo.featherFold || { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: wo.flap, cells: Object.assign({ prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 }, wo.cells),
    });
    const W = wing(false), WA = wing(true);
    const toes = [{ a: -22, len: 0.0085, r: 0.0009, claw: 0.003 }, { a: 2, len: 0.0105, r: 0.00095, claw: 0.0034 }, { a: 25, len: 0.0085, r: 0.0009, claw: 0.003 }, { a: 178, len: 0.0085, r: 0.001, lift: 0.0006, claw: 0.0036 }]
      .map((t) => Object.assign({}, t, { len: t.len * k, r: t.r * k, claw: t.claw * k, lift: (t.lift || 0) * k, clawCol: o.claw }));
    // the crest (cardinal, blue jay): narrow feathers on their own bone from the forehead back over the crown, raised
    // when happy and laid back asleep
    const crest = [];
    if (o.crest) {
      const C = o.crest, n = C.n || 9;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), sd = i % 2 ? 1 : -1;
        const b = P3([sd * 0.0008, lerp(C.y[0], C.y[1], u), lerp(C.z[0], C.z[1], u)]);
        crest.push({ bone: 'crest', base: b, yaw: (90 + sd * lerp(3, 9, u)) * DEG, pitch: lerp(C.pitch[0], C.pitch[1], u) * DEG, roll: sd * 78 * DEG,
          len: lerp(C.len[0], C.len[1], Math.sin(PI * Math.min(1, u * 1.25)) * 0.6 + u * 0.4) * k, wid: lerp(C.wid[0], C.wid[1], u) * k, curl: C.curl || 0.12, tip: 0.3, cell: fcell(C.cell == null ? 6 : C.cell) });
      }
    }
    // chickadee-space point for the fallback paint
    const Q = (P) => ({ x: P.x / k, y: P.y / k + D * sstep(0.002, 0.012, P.y / k), z: P.z / k, nx: P.nx, ny: P.ny, nz: P.nz, part: P.part });
    const A0 = {
      type: 'bird', walk: 0.35 * Math.sqrt(k), run: 0.9 * Math.sqrt(k), stride: 0.035 * k, strideMax: 1.6, duty: [0.6, 0.48], lift: 0.006 * k, flex: 1.1,
      bob: 0.0015 * k, waddle: 0.05, yawSway: 0.06,
      neck: ['neck', 'head'], neckDist: [0.55, 0.45], eatPitch: 0.6, eatDrop: 0.004 * k, eatMax: 2.2, peck: 0.16, peckRate: 3.2, eatElev: [-55, -85], eatY: 0.003 * k,
      flyElev: [10, -6], flyPitch: 0.0, standPitch: -0.45, standElev: [62, -4], runPitch: 0.08,
      tail: 'tail', tailWag: 0.25, wing: W.wing, canFly: true, flyLegs: [-0.2, -0.9, 1.6], flyFlex: 1.0, jumpFlap: 0.0, flyTail: 0.05, standTail: 0.1,
      lookPeriod: 1.3, lookRate: 9, lookAmp: 1.2, fstyle: 'bound',   // (round 19)
      sleepNeck: [[0.8, 2.7], [0.45, 0.2]], sleepLevel: 0.6, sleepTail: 0.25, sitDrop: 0.85,
    };
    if (o.crest) Object.assign(A0, { crest: 'crest', crestHappy: 0.35, crestSleep: 0.7, crestFly: -0.25 });
    return {
      size: { length: 0.135 * k * (o.lenK || 1), height: Y(0.095) * k, radius: 0.03 * k, eyeHeight: Y(0.078) * k },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'feather', tile: 0.008 * k, amt: 0.06, bump: 0.16 },
      shell: { parts: ['body', 'head'], len: 0.002 * k, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, ...P3([0, 0.044, 0.0])],
        ['tail', 'hips', ...P3([0, 0.05, -0.034])],
        ['neck', 'hips', ...P3([0, 0.056, 0.026])],
        ['head', 'neck', ...P3([0, 0.07, 0.036])],
        ...(o.crest ? [['crest', 'head', ...P3(o.crest.bone)]] : []),
        ['thighL', 'hips', ...P3([xL - 0.002, 0.04, 0.004]), 1],
        ['shinL', 'thighL', ...P3([xL, 0.03, 0.013]), 1],
        ['hmetaL', 'shinL', ...P3([xL, 0.0205, 0.001]), 1],
        ['hpawL', 'hmetaL', ...P3([xL, 0.0015, 0.005]), 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'head'], blend: 0.008 * k, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.052, -0.04, 0.007, 0.006, 0.005], [0, 0.05, -0.03, 0.016, 0.013, 0.012], [0, 0.046, -0.015, 0.022, 0.018, 0.019], [0, 0.046, 0.0, 0.024, 0.02, 0.021],
          [0, 0.049, 0.014, 0.022, 0.02, 0.02], [0, 0.055, 0.025, 0.019, 0.018, 0.018], [0, 0.064, 0.032, 0.017, 0.017, 0.016], [0, 0.072, 0.036, 0.016, 0.016, 0.015],
        ].map(SK) },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, keys: [
          [0, 0.072, 0.022, 0.012, 0.012, 0.011], [0, 0.075, 0.034, 0.0165, 0.016, 0.015], [0, 0.075, 0.045, 0.015, 0.015, 0.013], [0, 0.073, 0.054, 0.01, 0.01, 0.009], [0, 0.072, 0.058, 0.005, 0.005, 0.004],
        ].map(SK) },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.002 * k, segs: 6, cap1: 2, keys: [
          [xL - 0.002, 0.038, 0.004, 0.005, 0.005, 0.005], [xL, 0.03, 0.011, 0.004, 0.004, 0.004], [xL, 0.02, 0.002, 0.0011, 0.0011, 0.0011], [xL, 0.01, 0.003, 0.001, 0.001, 0.001], [xL, 0.002, 0.005, 0.0012, 0.001, 0.0012],
        ].map(SK) },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.003 * k, segs: 6, cap0: 2, cap1: 2, keys: [
          [0.014, 0.056, 0.016, 0.006, 0.003, 0.003], [0.034, 0.056, 0.016, 0.006, 0.0028, 0.0028], [0.06, 0.056, 0.016, 0.0045, 0.002, 0.002], [0.078, 0.056, 0.016, 0.002, 0.001, 0.001],
        ].map(SK) },
      ],
      paint(P, C) {
        o.paint(Q(P), C);
        cmul(C, 0.94 + 0.1 * noise(P.x * 2500 / k, P.y * 2500 / k, P.z * 2500 / k));
        C.ro = 0.8;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.8,
        list: [...(md ? WA : W).feathers, ...o.tail(md, P3, k), ...crest],
        paint: o.featherPaint,
        babyPaint: downFeather(hex(o.down[0]), hex(o.down[1]), null),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, capLen1: 0.4, col: o.billCol, babyCol: o.babyBillCol, keys: o.bill.map(SK) },
        { kind: 'sphere', bone: 'head', c: P3(o.gape || [0.0028, 0.0702, 0.0548]), r: 0.0012 * k, s: [1.0, 0.8, 1.4], mirror: true, col: o.billCol, babyCol: 0xF4D23A },
        ...birdToes(P3([xL, 0.0015, 0.005]), toes, o.legCol, 'hpawL'),
      ],
      accentRough: 0.4,
      modelSpec: { anim: { wing: WA.wing }, baby: { fluff: 0, wing: 0.2, eye: 1.0 } },
      eyes: [Object.assign({ bone: 'head', p: P3([0.0105, 0.0762, 0.047]), r: 0.0028 * k, dir: [0.9, 0.12, 0.38], iris: 0x1A1410, irisR: 0.95, pupilR: 0.5, rim: 0x0E0C0A }, o.eye)],
      mouth: P3(o.mouth || [0, 0.0705, 0.0635]),
      anim: Object.assign(A0, o.anim),
      baby: Object.assign({ head: 1.4, muzzle: 0.75, eye: 1.08, neck: [0.8, 1.15], body: [1.15, 1.12, 0.92], leg: [0.85, 1.15], tail: 0.35, wing: 0.55, fluff: 0.002 * k }, o.baby, o.crest ? { ear: 0.3, roles: { crest: 'ear' } } : null),
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(o.babyLeg || 0x8A8A8E)); return; }
        const c0 = [C.r, C.g, C.b];
        downPaint(C, P, hex(o.down[0]), 0.12);
        cmix(C, c0, 0.35);
        C.ro = 0.95;
      },
    };
  }

  // ===== CARDINAL (northern cardinal) =====
  // About 22 cm: the boy bright red all over with a pointed crest and a black mask round a thick cone-shaped red-orange
  // bill; the girl (her own colors on the same sculpt, game/models/cardinalf.json) warm tan-brown with red on the crest,
  // wings and tail, a grayer mask and an orange bill. It hops on the ground. The fledgling is brownish with a dark bill.
  SPEC.cardinal = () => {
    const K = { red: hex(0xA8101C), redDk: hex(0x84161C), redLt: hex(0xBE1824), black: hex(0x141212), bill: hex(0xE8603A) };
    // the black mask round the bill and down the chin (chickadee units)
    const mask = (q) => sstep(0.006, 0.003, Math.hypot(q.x * 0.8, (q.y - 0.069) * 1.1, Math.max(0, 0.047 - q.z) * 0.6)) * sstep(0.04, 0.045, q.z);
    return songBird({
      k: 1.6, lenK: 1.05,
      bill: [[0, 0.0712, 0.0465, 0.0042, 0.0046, 0.0044], [0, 0.0708, 0.0505, 0.0034, 0.0036, 0.0035], [0, 0.0702, 0.0545, 0.0021, 0.0022, 0.0022], [0, 0.0696, 0.0578, 0.0008, 0.0008, 0.0008]],
      billCol: 0xE8603A, babyBillCol: 0x4A3A32, legCol: 0x9A7A70, claw: 0x3A2A26, babyLeg: 0x9A8A84,
      eye: { r: 0.0024 * 1.6, iris: 0x22140C },
      crest: { n: 6, bone: [0, 0.084, 0.036], y: [0.0872, 0.0878], z: [0.035, 0.025], pitch: [30, 14], len: [0.009, 0.012], wid: [0.0055, 0.0045], cell: 6 },
      wing: { s: 0.25, prim: 0.92, wid: 1.25, tip: 0.4 },
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.066 * k, 0.0165 * k, 14, -3, 5, { dx: 0.008 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 20, taper: 0.08, curl: 0.03, tip: md ? undefined : 0.85 }),
      down: [0x8E6E5E, 0xA88C7A],
      paint(q, C) {
        cset(C, K.red);
        cmix(C, K.redDk, sstep(0.3, 0.9, q.ny) * 0.35);
        cmix(C, K.redLt, sstep(-0.3, -0.9, q.ny) * 0.25);
        if (q.part === 'head' || q.part === 'body') cmix(C, K.black, mask(q));
        if (q.part === 'wcov') cmix(C, K.redDk, 0.4);
        if (q.part === 'leg') cset(C, hex(0x9A7A70));
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 0) vane(s, t, C, hex(0x8E1A1E), hex(0x6A1416), hex(0x4A1012));
        else vane(s, t, C, K.red, K.redDk, hex(0x6A1416));
      },
    });
  };

  // ===== BLUE JAY =====
  // About 28 cm: a blue crest and back, white face and underparts, a black necklace, blue wings with black bars and
  // white spots, a blue tail with black bars and white corners, a black bill and legs. Boys and girls look the same.
  SPEC.bluejay = () => {
    const K = { blue: hex(0x4F78C4), blueDk: hex(0x2E4E96), blueGr: hex(0x7088B0), white: hex(0xEEEFF0), gray: hex(0xC8CBD0), black: hex(0x141416) };
    const necklace = (q) => sstep(0.0018, 0.0006, Math.abs(Math.hypot(q.x * 1.0, (q.y - 0.066) * 1.3, (q.z - 0.036) * 0.9) - 0.0175)) * sstep(0.025, 0.035, q.z);
    return songBird({
      k: 2.0, lenK: 1.06,
      bill: [[0, 0.0714, 0.0462, 0.0032, 0.0034, 0.0033], [0, 0.0712, 0.0505, 0.0026, 0.0026, 0.0026], [0, 0.0708, 0.0555, 0.0017, 0.0017, 0.0017], [0, 0.07, 0.0605, 0.0006, 0.0006, 0.0006]],
      billCol: 0x1A1A1C, babyBillCol: 0x5A4A48, legCol: 0x1E1E22, claw: 0x141416, babyLeg: 0x8A8A90,
      eye: { r: 0.0024 * 2.0, iris: 0x18120E },
      crest: { n: 7, bone: [0, 0.084, 0.036], y: [0.0872, 0.0876], z: [0.036, 0.024], pitch: [34, 14], len: [0.01, 0.015], wid: [0.006, 0.005], cell: 6 },
      wing: { s: 0.25, prim: 0.95, wid: 1.25, tip: 0.4 },
      anim: { fstyle: 'flap' },   // (round 19: a blue jay flies with steady rowing beats, no bounds)
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.07 * k, 0.0165 * k, 16, -3, (i, u) => (Math.abs(u) > 0.8 ? 7 : 5), { dx: 0.008 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 20, taper: 0.16, curl: 0.03, tip: md ? undefined : 0.85 }),
      down: [0x6E7488, 0x8A90A2],
      paint(q, C) {
        cset(C, K.blueGr);
        cmix(C, K.white, sstep(0.1, -0.5, q.ny) + (q.part === 'head' ? sstep(0.078, 0.074, q.y) : 0));
        if (q.part === 'head') cmix(C, K.blue, sstep(0.08, 0.084, q.y));
        cmix(C, K.black, necklace(q));
        if (q.part === 'wcov') cset(C, K.blue);
        if (q.part === 'leg') cset(C, K.black);
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        vane(s, t, C, K.blue, K.blueDk, K.black);
        cmix(C, K.black, sstep(0.5, 0.8, Math.sin(t * 40) * 0.5 + 0.5) * 0.7);
        if (kk === 1 || kk === 7) cmix(C, K.white, sstep(0.85, 0.92, t));
      },
    });
  };

  // ===== HUMMINGBIRD (ruby-throated hummingbird) =====
  // About 8 cm, the smallest animal in the game: an emerald green back, pale gray-white underneath, a long thin straight
  // black bill and tiny legs. The boy (his own colors on the same sculpt, game/models/hummingbirdm.json) has a ruby-red
  // throat that looks black from some angles and a forked tail; the girl a white throat and a rounded tail with white
  // tips. It hovers (SPECIES hover): it hangs in the air in one place, flies backwards, and drinks nectar while hovering
  // at a flower; its wings beat so fast they blur (anim.hover).
  SPEC.hummingbird = () => {
    const K = { green: hex(0x3E8A48), greenDk: hex(0x24603A), white: hex(0xE8E8E2), gray: hex(0xB8BCB2), ruby: hex(0xB0122A), black: hex(0x101010) };
    return songBird({
      k: 0.62, drop: 0.0098, lenK: 1.0,
      bill: [[0, 0.0718, 0.0472, 0.0013, 0.0013, 0.0012], [0, 0.0712, 0.057, 0.0008, 0.0008, 0.0008], [0, 0.0706, 0.068, 0.0006, 0.0006, 0.0006], [0, 0.0701, 0.0775, 0.0003, 0.0003, 0.0003]],
      billCol: 0x141414, babyBillCol: 0x3A3634, legCol: 0x2A2A2A, claw: 0x141414, babyLeg: 0x4A4A4A,
      gape: [0.0016, 0.0708, 0.0478], mouth: [0, 0.0701, 0.0776],
      eye: { r: 0.0029 * 0.62, iris: 0x120C08 },
      // long narrow pointed wings, nearly all hand: the hover's wingbeat is anim.hover
      wing: { s: 0.2, prim: 1.25, wid: 1.05, tip: 0.3, primTipWid: 0.95, primSpread: [34, 4], flap: { amp: 62, rate: 22, upFold: 0.1, twist: 26, glide: 2 }, folded: { roll: -56, yaw: 2, pitch: -6 } },
      // the girl's rounded tail with white tips; the boy's (his own sculpt's json says look: 'm') forked
      tail: (md, P3, k) => (md && md.look === 'm'
        ? tailFan('tail', P3([0, 0.051, -0.036]), 10, 0.042 * k, 0.0115 * k, 26, -4, 5, { dx: 0.009 * k, dy: 0.002 * k, dz: 0, roll: 20, taper: -0.45, curl: 0.03 })
        : tailFan('tail', P3([0, 0.051, -0.036]), md ? 10 : 8, 0.04 * k, 0.0135 * k, 22, -4, (i, u) => (Math.abs(u) > 0.5 ? 7 : 5), { dx: 0.009 * k, dy: 0.002 * k, dz: 0.004 * k, roll: 20, taper: 0.12, curl: 0.03, tip: md ? undefined : 0.9 })),
      down: [0x7A7C74, 0x96988E],
      baby: { muzzle: 0.55 },
      paint(q, C) {
        cset(C, K.green);
        cmix(C, K.greenDk, sstep(0.4, 0.95, q.ny) * 0.3);
        cmix(C, K.white, sstep(-0.05, -0.6, q.ny) * sstep(0.0, 0.03, q.z + 0.03) + (q.part === 'head' ? sstep(0.072, 0.068, q.y) * sstep(0.03, 0.045, q.z) : 0));
        cmix(C, K.gray, sstep(0.0, -0.3, q.ny) * sstep(0.2, 0.6, Math.abs(q.nx)) * 0.5);
        if (q.part === 'wcov') cset(C, K.greenDk);
        if (q.part === 'leg') cset(C, K.black);
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 0 || kk === 1) vane(s, t, C, hex(0x3A3A3E), hex(0x2A2A2E), hex(0x202022));
        else if (kk === 7) { vane(s, t, C, K.greenDk, K.green, K.black); cmix(C, K.black, sstep(0.45, 0.6, t)); cmix(C, K.white, sstep(0.8, 0.88, t)); }
        else vane(s, t, C, K.green, K.greenDk, K.greenDk);
      },
      anim: {
        walk: 0.12, run: 0.3, flyLegs: [-0.1, -0.6, 1.6], standPitch: -0.55, flyPitch: -0.05, peckRate: 2.0,
        // hover (round 16, the hummingbird; off for every other bird): flying slowly or still, the body tips up and the
        // tail hangs down, the wings sweep forward and back in a flat figure of eight too fast to see (a soft blur over
        // the stroke), and it can fly backwards
        hover: { pitch: -0.95, tail: -0.35, blur: 0.22, slow: 1.6, blurCol: 0xa8b0a4, span: 0.05 },
      },
    });
  };

  // ===== round 16: the toco toucan and the snowy owl =====
  // Bigger birds made from the macaw (SPEC.parrot) and the great horned owl (SPEC.owl): scaleBird(s, k) sizes every
  // length in a bird spec by k (bones, lofts, accents, eyes, mouth, feather blades, the animator's lengths) and hands
  // the paint the base bird's units. Their sculpts (tools/blender/toucan.py, snowyowl.py) are made on parrot.py and
  // owl.py with the same k (refit.py).
  ids.push('toucan', 'snowyowl');
  function scaleBird(s, k) {
    const v3 = (p) => p.map((v) => v * k);
    const k6 = (a) => a.map((v, i) => (i < 6 ? v * k : v));
    for (const key of ['length', 'height', 'radius', 'eyeHeight']) s.size[key] *= k;
    if (s.detail) s.detail.tile *= k;
    if (s.shell) s.shell.len *= k;
    s.bones = s.bones.map((b) => [b[0], b[1], b[2] * k, b[3] * k, b[4] * k, ...b.slice(5)]);
    for (const f of s.fur) { f.keys = f.keys.map(k6); if (f.blend) f.blend *= k; }
    s.accent = (s.accent || []).map((a) => Object.assign({}, a, a.keys ? { keys: a.keys.map(k6) } : null, a.pts ? { pts: a.pts.map(v3), radii: a.radii.map((r) => r * k) } : null, a.c ? { c: v3(a.c), r: a.r * k } : null));
    s.eyes = s.eyes.map((e) => Object.assign({}, e, { p: v3(e.p), r: e.r * k }));
    s.mouth = v3(s.mouth);
    for (const key of ['stride', 'lift', 'bob', 'eatDrop', 'eatY', 'flyBob']) if (s.anim[key] != null) s.anim[key] *= k;
    for (const w of new Set([s.anim.wing, s.modelSpec && s.modelSpec.anim && s.modelSpec.anim.wing])) if (w && w.foldedPos) w.foldedPos = v3(w.foldedPos);
    if (s.baby && s.baby.fluff) s.baby.fluff *= k;
    const f0 = s.feathers;
    s.feathers = (rest, md) => { const f = f0(rest, md); f.list = f.list.map((b) => Object.assign({}, b, { base: v3(b.base), len: b.len * k, wid: b.wid * k })); return f; };
    const sp = (fn) => fn && ((P, C) => fn(Object.assign({}, P, { x: P.x / k, y: P.y / k, z: P.z / k }), C));
    s.paint = sp(s.paint); s.babyPaint = sp(s.babyPaint);
    return s;
  }
  const notWing = (b) => !/^(wing|wfore|whand|f\d+)L$/.test(b[0]);

  // ===== TOUCAN (toco toucan) =====
  // About 60 cm, of which the bill is about 19 cm: the macaw's body at 0.88 of its size with the toucan's own huge
  // orange bill (a red-orange ridge along the top, a black spot at the tip, a thin black band at the base), a black
  // body, a white throat and chest, a ring of bare blue skin round the eye inside a patch of orange skin, red under the
  // tail and white over it, short rounded wings and a square black tail. It hops along branches, flies in short swoops
  // (a few wingbeats, then a glide: anim.soar) and tosses its fruit up and catches it (anim.toss).
  SPEC.toucan = () => {
    const k = 0.88, s = scaleBird(SPEC.parrot(), k), S3 = (a) => a.map((v) => v * k);
    const K = { black: hex(0x141414), blackHi: hex(0x26242A), white: hex(0xF2EEDC), yellow: hex(0xF0D890), red: hex(0xC8202A), orange: hex(0xF08A1E), blue: hex(0x3A6CD8), leg: hex(0x5A6A8A) };
    const wing = (atlas) => stdWing({
      s: 0.862 * k, sh: S3([0.058, 0.245, 0.05]), prim: 0.95, wid: 1.25, tip: 0.55, secTip: 0.5, atlas,
      folded: { roll: atlas ? -58 : -52, yaw: 3, pitch: -10 }, foldedPos: S3(atlas ? [0.016, 0.0, -0.016] : [0.013, 0.0, -0.016]),
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 60, rate: 7, upFold: 0.35, twist: 12, glide: 5 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 },
    });
    const W = wing(false), WA = wing(true);
    s.bones = [...s.bones.filter(notWing), ...W.bones];
    s.anim.wing = W.wing; s.modelSpec.anim.wing = WA.wing;
    Object.assign(s.anim, { walk: 0.5, run: 1.2, soar: { climb: 0.6, every: 2.2, beats: 5 }, toss: 0.9, peckRate: 1.2, lookAmp: 1.2 });
    s.size.length = 0.6;
    s.baby.muzzle = 0.45; s.modelSpec.baby.muzzle = 0.42;
    s.eyes = [Object.assign(s.eyes[0], { iris: 0x2A1A10, irisR: 0.92, pupilR: 0.5 })];
    s.mouth = S3([0, 0.342, 0.336]);
    s.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.7,
      list: [
        ...(md ? WA : W).feathers,
        // a square black tail, white coverts over its base
        ...tailFan('tail', S3([0, 0.205, -0.124]), md ? 10 : 8, 0.18 * k, 0.044 * k, 20, 2, 5, { dx: 0.02 * k, dy: 0.004 * k, dz: 0.004 * k, roll: 24, taper: 0.05, curl: 0.03, tip: md ? undefined : 0.7 }),
        ...tailFan('tail', S3([0, 0.214, -0.108]), 5, 0.07 * k, 0.04 * k, 20, 8, 6, { dx: 0.02 * k, taper: 0.15, curl: 0.04 }),
      ],
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); if (kk === 6) vane(s2, t, C, K.white, hex(0xD8D4C4)); else vane(s2, t, C, K.black, K.blackHi, K.blackHi); },
      babyPaint: downFeather(hex(0x3A3836), hex(0x4E4C48), null),
    });
    // the fallback bill (macaw units): deep at the base, curving down to a point
    const bill = [[0, 0.38, 0.12, 0.02, 0.037, 0.036], [0, 0.381, 0.17, 0.018, 0.032, 0.03], [0, 0.375, 0.23, 0.0145, 0.025, 0.024], [0, 0.364, 0.28, 0.0105, 0.017, 0.016], [0, 0.35, 0.318, 0.0055, 0.008, 0.008], [0, 0.342, 0.336, 0.002, 0.002, 0.002]];
    const billCol = (x, y, z) => (z / k > 0.31 ? K.black : z / k < 0.128 ? K.black : y / k > 0.395 - (z / k - 0.12) * 0.25 ? K.red : K.orange);
    s.accent = [{ kind: 'loft', bone: 'head', segs: 12, cap0: 2, cap1: 2, capLen1: 0.4, colFn: billCol, babyCol: 0xD8C890, keys: bill.map((a) => a.map((v, i) => (i < 6 ? v * k : v))) },
      ...s.accent.filter((a) => a.bone !== 'head').map((a) => Object.assign(a, { col: 0x5A6A8A }))];
    s.paint = (P, C) => {
      const x = Math.abs(P.x) / k, y = P.y / k, z = P.z / k;
      cset(C, K.black);
      if (P.part === 'body' || P.part === 'head') {
        // the white throat and chest, red under the tail, white over it
        cmix(C, K.white, sstep(0.25, 0.6, P.nz) * sstep(0.26, 0.3, y) * sstep(0.39, 0.37, y));
        cmix(C, K.red, sstep(-0.11, -0.14, z) * sstep(0.0, -0.5, P.ny));
        cmix(C, K.white, sstep(-0.1, -0.12, z) * sstep(0.3, 0.8, P.ny) * 0.9);
      }
      if (P.part === 'head') {
        const d = Math.hypot(x - 0.032, y - 0.397, z - 0.117);
        cmix(C, K.orange, sstep(0.024, 0.02, d) * sstep(0.2, 0.5, Math.abs(P.nx)));
        cmix(C, K.blue, sstep(0.0115, 0.0095, d));
      }
      if (P.part === 'leg') cset(C, K.leg);
      cmul(C, 0.94 + 0.1 * noise(P.x * 500, P.y * 500, P.z * 500));
      C.ro = 0.7;
    };
    s.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0x8A8E9A) : hex(0x3A3836)); C.ro = 0.9; };
    return s;
  };

  // ===== SNOWY OWL =====
  // About 60 cm, the girl bigger: the great horned owl's body at 1.12 of its size, with no ear tufts, a rounder head
  // and thickly feathered feet. The girl (the species' own sculpt) is white heavily barred with dark brown; the boy
  // (game/models/snowyowlm.json, his own colors on the same sculpt) nearly pure white with a few small dark spots.
  // Yellow eyes, a black bill nearly hidden in the feathers. The owlet: sooty gray down with a white face. It hunts by
  // day as well as at night and flies low and silently.
  SPEC.snowyowl = () => {
    const k = 1.12, s = scaleBird(SPEC.owl(), k);
    const K = { white: hex(0xF2F0EA), whiteSh: hex(0xD8D6D0), bar: hex(0x5A4A3C), sooty: hex(0x5A5856), face: hex(0xECEAE4) };
    s.fur = s.fur.filter((f) => f.name !== 'tuft');
    s.eyes = [Object.assign(s.eyes[0], { iris: 0xF4D020, rim: 0x1A1408 })];
    s.accent = s.accent.map((a) => Object.assign(a, a.bone === 'head' ? { col: 0x1A1816 } : { col: 0xEAE6DE }));
    const bars = (P) => sstep(0.55, 0.8, Math.sin(P.y * 260 + noise(P.x * 40, P.z * 40, 3) * 4) * 0.5 + 0.5) * sstep(0.3, 0.6, noise(P.x * 90, P.y * 30, P.z * 90));
    s.paint = (P, C) => {
      cset(C, K.white);
      cmix(C, K.whiteSh, sstep(-0.2, -0.8, P.ny) * 0.4);
      if (P.part !== 'leg') cmix(C, K.bar, bars({ x: P.x / k, y: P.y / k, z: P.z / k }) * (P.part === 'head' ? 0.35 : 0.75) * sstep(0.62, 0.5, P.nz));
      C.ro = 0.92;
    };
    const f0 = s.feathers;
    s.feathers = (rest, md) => Object.assign(f0(rest, md), {
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); vane(s2, t, C, K.white, K.whiteSh, K.whiteSh); cmix(C, K.bar, sstep(0.5, 0.8, Math.sin(t * (kk === 5 ? 26 : 34)) * 0.5 + 0.5) * 0.7); },
      babyPaint: downFeather(hex(0x6A6866), hex(0x8A8886), null),
    });
    s.babyPaint = (P, C) => {
      cset(C, P.part === 'leg' ? hex(0xC8C4BC) : hex(0x5E5C5A));
      if (P.part === 'head') cmix(C, K.face, sstep(0.0, 0.55, P.nz) * sstep(0.06, 0.04, Math.hypot(Math.abs(P.x / k) - 0.03, P.y / k - 0.462)));
      C.ro = 0.95;
    };
    return s;
  };

  // ===== round 17: birds (an American robin, a barn owl, a common raven, a robot eagle, a brown kiwi and a dodo) =====
  // All made from existing birds, as in round 16: the robin from the chickadee (songBird), the barn owl from the great
  // horned owl, the raven and the robot eagle from the bald eagle, the kiwi and the dodo from the hen (scaleBird). Their
  // sculpts (tools/blender/<id>.py) are made on the same base files with the same numbers (tools/blender/refit.py).
  ids.push('robin', 'barnowl', 'raven', 'roboteagle', 'kiwi', 'dodo');
  // round 17: a bird spec's legs made shorter (D > 0) or longer (D < 0): every height y goes to y - D * sstep(ya, yb, y),
  // so the body moves down (or up) between the feet and the hips and the feet keep their shape (songBird's drop, with
  // the band given). The sculpt uses the same numbers (refit.api's DROP, YA, YB). In the base bird's units, before
  // scaleBird. Only the dodo and the barn owl use it.
  function dropBird(s, D, ya, yb) {
    const Y = (y) => y - D * sstep(ya, yb, y), p3 = (p) => [p[0], Y(p[1]), p[2]], k6 = (q) => [q[0], Y(q[1]), ...q.slice(2)];
    s.size.height = Y(s.size.height); s.size.eyeHeight = Y(s.size.eyeHeight);
    s.bones = s.bones.map((b) => [b[0], b[1], b[2], Y(b[3]), ...b.slice(4)]);
    for (const f of s.fur) f.keys = f.keys.map(k6);
    s.accent = (s.accent || []).map((a) => Object.assign({}, a, a.keys ? { keys: a.keys.map(k6) } : null, a.pts ? { pts: a.pts.map(p3) } : null, a.c ? { c: p3(a.c) } : null, a.outline ? { outline: a.outline.map(p3) } : null));
    s.eyes = s.eyes.map((e) => Object.assign({}, e, { p: p3(e.p) }));
    s.mouth = p3(s.mouth);
    const f0 = s.feathers;
    s.feathers = (rest, md) => { const f = f0(rest, md); f.list = f.list.map((b) => Object.assign({}, b, { base: p3(b.base) })); return f; };
    return s;
  }

  // ===== ROBIN (American robin) =====
  // About 25 cm: the chickadee's body at 1.85 of its size. A brick-orange breast, a dark gray-brown back, a blackish head
  // with a broken white eye ring, white streaks on the throat, white under the tail, a yellow bill with a dusky tip. The
  // girl (game/models/robinf.json, her own colors on the same sculpt) is paler: a grayer head and a duller breast. The
  // fledgling has a speckled breast. It runs in spurts and stops on lawns, and pulls up worms.
  SPEC.robin = () => {
    const K = { back: hex(0x5A5148), head: hex(0x2A2624), breast: hex(0xBC5426), breastLt: hex(0xD07038), white: hex(0xEEECE6), leg: hex(0x5A4E48) };
    return songBird({
      k: 1.85, lenK: 1.08,
      bill: [[0, 0.0712, 0.0465, 0.0027, 0.0029, 0.0028], [0, 0.0708, 0.051, 0.002, 0.0021, 0.0021], [0, 0.0702, 0.0556, 0.0012, 0.0012, 0.0012], [0, 0.0694, 0.0594, 0.0005, 0.0005, 0.0005]],
      billCol: 0xE2AE2A, babyBillCol: 0x5A4A36, legCol: 0x5A4E48, claw: 0x2A2420, babyLeg: 0x8A7E74,
      mouth: [0, 0.0696, 0.0594],
      eye: { r: 0.0026 * 1.85, iris: 0x1A120C },
      wing: { s: 0.25, prim: 0.95, wid: 1.2, tip: 0.38 },
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.056 * k, 0.019 * k, 16, -6, 5, { dx: 0.008 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 20, taper: 0.06, curl: 0.03, tip: md ? undefined : 0.85 }),
      down: [0x8A8276, 0xA49C90],
      paint(q, C) {
        cset(C, K.back);
        cmix(C, K.breast, sstep(0.15, -0.45, q.ny) * sstep(-0.03, 0.0, q.z));
        cmix(C, K.breastLt, sstep(-0.5, -0.9, q.ny) * 0.3);
        if (q.part === 'head') cmix(C, K.head, sstep(0.07, 0.074, q.y));
        if (q.part === 'leg') cset(C, K.leg);
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 5) { vane(s, t, C, hex(0x2E2A28), hex(0x3E3A36), hex(0x1E1A18)); cmix(C, K.white, sstep(0.88, 0.95, t) * 0.6); }
        else vane(s, t, C, hex(0x4A443E), hex(0x6A625A), hex(0x2E2A26));
      },
      anim: { walk: 0.5, run: 2.0, lookPeriod: 1.6, lookRate: 7 },
    });
  };

  // ===== BARN OWL =====
  // About 35 cm: the great horned owl's body at 0.64 of its size with its legs a little longer (dropBird), no ear tufts
  // and the barn owl's own head: a white heart-shaped face disc edged in buff, small dark eyes, a pale bill in the
  // feathers. Golden-buff and soft gray above with fine dark and white speckles, white to pale buff underneath with a
  // few dark dots. The girl is a little bigger and more buff below. The owlet: white fluffy down. It flies silently
  // (SPECIES silent: no wingbeat sound) and hunts at dusk and at night.
  SPEC.barnowl = () => {
    const k = 0.64, s = scaleBird(dropBird(SPEC.owl(), -0.03, 0.012, 0.13), k);
    const K = { gold: hex(0xC8964E), gray: hex(0xA8A29A), white: hex(0xF4F0E8), buff: hex(0xE6CFA6), dark: hex(0x3A2E24), rim: hex(0xB8885A) };
    s.fur = s.fur.filter((f) => f.name !== 'tuft');
    s.eyes = [Object.assign(s.eyes[0], { iris: 0x140C08, irisR: 0.95, pupilR: 0.6, rim: 0x080604 })];
    s.accent = s.accent.map((a) => Object.assign(a, a.bone === 'head' ? { col: 0xE8D8C4 } : { col: 0xC8BCB0 }));
    s.paint = (P, C) => {
      const x = Math.abs(P.x) / k, y = P.y / k, z = P.z / k;
      cset(C, K.white);
      if (P.part !== 'leg') {
        const back = sstep(-0.1, 0.4, P.ny - 0.6 * P.nz);
        cmix(C, K.gold, back);
        cmix(C, K.gray, back * sstep(0.45, 0.75, noise(x * 60, y * 60, z * 60)) * 0.6);
      }
      if (P.part === 'head') cmix(C, K.rim, sstep(0.03, 0.05, Math.hypot(x - 0.02, y - 0.46)) * sstep(0.0, 0.5, P.nz) * 0.8);
      C.ro = 0.9;
    };
    const f0 = s.feathers;
    s.feathers = (rest, md) => Object.assign(f0(rest, md), {
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); vane(s2, t, C, K.gold, K.buff, K.gold); cmix(C, K.gray, sstep(0.5, 0.8, Math.sin(t * (kk === 5 ? 18 : 24)) * 0.5 + 0.5) * 0.45); cmix(C, K.white, sstep(0.0, 0.3, 1 - Math.abs(s2 - 0.5) * 2) * 0.0); },
      babyPaint: downFeather(hex(0xF2EEE6), hex(0xFAF8F2), null),
    });
    s.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0xD8D0C4) : hex(0xF2EEE6)); C.ro = 0.95; };
    return s;
  };

  // ===== RAVEN (common raven) =====
  // About 60 cm: the bald eagle's body at 0.72 of its size, carried more level, with the raven's own heavy black bill
  // (a deep, gently arched culmen, bristles over the nostrils), shaggy throat feathers, a long wedge-shaped tail and
  // black scaly legs. Glossy black all over with a blue-purple sheen. It walks and hops, and soars on flat wings with
  // the primaries spread like fingers. The chick: dark gray down.
  SPEC.raven = () => {
    const k = 0.72, s = scaleBird(SPEC.eagle(), k), S3 = (a) => a.map((v) => v * k);
    const K = { black: hex(0x16161C), sheen: hex(0x2C2E48), dk: hex(0x0A0A0E) };
    delete s.anim.grab;
    Object.assign(s.anim, { standPitch: -0.32, walk: 0.6, run: 1.7, waddle: 0.06, soar: { climb: 0.7, every: 4.5, beats: 4 }, lookPeriod: 2.2, lookRate: 6, headBob: 0.5 });   // (round 19: headBob)
    s.eyes = [Object.assign(s.eyes[0], { iris: 0x1E140E, irisR: 0.92, pupilR: 0.45, rim: 0x0A0806, babyIris: 0x2A2420 })];
    const billKeys = [[0, 0.392, 0.24, 0.016, 0.018, 0.016], [0, 0.39, 0.262, 0.013, 0.015, 0.013], [0, 0.384, 0.284, 0.009, 0.011, 0.009], [0, 0.375, 0.302, 0.005, 0.006, 0.005], [0, 0.366, 0.313, 0.0015, 0.002, 0.0015]];
    s.accent = [{ kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, col: 0x141416, babyCol: 0x3A3632, keys: billKeys.map((a) => a.map((v) => v * k)) },
      ...s.accent.filter((a) => a.bone !== 'head').map((a) => Object.assign(a, { col: 0x1A1A1E, babyCol: 0x5A5652 }))];
    s.paint = (P, C) => {
      cset(C, K.black);
      cmix(C, K.sheen, sstep(0.2, 0.9, P.ny) * 0.5);
      cmul(C, 0.9 + 0.2 * noise(P.x * 400, P.y * 400, P.z * 400));
      C.ro = 0.55;
    };
    const f0 = s.feathers;
    s.feathers = (rest, md) => {
      const f = f0(rest, md);
      f.list = f.list.filter((b) => b.bone !== 'tail').concat(
        // a long wedge-shaped tail (the middle feathers longest) under black coverts
        tailFan('tail', S3([0, 0.262, -0.19]), md ? 12 : 10, 0.3 * k, (md ? 0.078 : 0.066) * k, 22, -4, 5, { dx: 0.05 * k, dy: 0.01 * k, dz: 0.012 * k, roll: 14, taper: 0.34, curl: 0.03, tip: md ? undefined : 0.55 }),
        tailFan('tail', S3([0, 0.272, -0.17]), 7, 0.13 * k, 0.075 * k, 26, 4, 6, { dx: 0.04 * k, taper: 0.15, curl: 0.04, tip: md ? undefined : 0.8 }));
      f.rough = 0.55;
      f.paint = (u, t, C) => { const s2 = fract(u * FNC); vane(s2, t, C, K.black, K.sheen, K.dk); };
      f.babyPaint = downFeather(hex(0x4A4846), hex(0x5E5C5A), null);
      return f;
    };
    s.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0x4A4642) : hex(0x46444A)); C.ro = 0.95; };
    return s;
  };

  // ===== ROBOT EAGLE =====
  // Rosemary: "make a realistic robot eagle as well. where the eyes are just make it green." A machine in the bald
  // eagle's real shape and size (its skeleton, animator and moves: it soars and snatches fish): overlapping brushed
  // steel and dark gunmetal plates shaped like feathers, a silver head, a polished dark bronze beak and talons, panel
  // lines and small rivets, and glowing green eyes (eyes[0].glow: lit at night too). The sculpt's json says metal (the
  // body and its feather plates are metal, 40_animals modelMaterial and featherModelMaterial), so it reflects the sky.
  // The baby: a small robot eaglet with rounder plates and the same green eyes. It never gets sick (SPECIES noSick), and
  // its wings whir like servos when it flaps (SPECIES servo, 65_audio).
  SPEC.roboteagle = () => {
    const s = SPEC.eagle();
    const K = { steel: hex(0xA4A8AE), gun: hex(0x4A4E56), silver: hex(0xD4D8DC), bronze: hex(0x5E4630), seam: hex(0x2A2C30) };
    s.paint = (P, C) => {
      cset(C, P.part === 'head' ? K.silver : K.steel);
      if (P.part === 'body' || P.part === 'wcov') cmix(C, K.gun, sstep(0.1, 0.8, P.ny) * 0.7);
      if (P.part === 'body') cmix(C, K.silver, sstep(0.29, 0.33, P.y + 0.25 * (P.z - 0.12)) * sstep(0.09, 0.13, P.z));
      if (P.part === 'leg') cset(C, P.y < 0.07 ? K.bronze : K.gun);
      cmix(C, K.seam, sstep(0.7, 0.85, cells(P.x * 40, P.y * 40, P.z * 40)) * 0.6);
      C.ro = 0.4;
    };
    s.eyes = [Object.assign(s.eyes[0], { iris: 0x48FF78, irisR: 0.92, pupilR: 0.3, rim: 0x0C3018, sclera: 0x101410, glow: 0x30FF60, babyIris: 0x48FF78 })];
    s.accent = s.accent.map((a) => Object.assign(a, { col: a.kind === 'tube' ? 0x5E4630 : a.mirror ? 0xC8CCD0 : 0x5E4630, babyCol: a.mirror ? 0xB0B4B8 : 0x5E4630 }));
    const f0 = s.feathers;
    s.feathers = (rest, md) => Object.assign(f0(rest, md), {
      rough: 0.4, metal: 1,
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); vane(s2, t, C, kk === 5 || kk === 6 ? K.silver : kk === 0 ? K.gun : K.steel, K.seam, K.seam); },
      babyPaint: (u, t, C) => { const s2 = fract(u * FNC); vane(s2, t, C, K.steel, K.silver, K.seam); },
    });
    s.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? K.bronze : K.steel); cmix(C, K.silver, sstep(0.0, 0.8, P.ny) * 0.4); C.ro = 0.4; };
    return s;
  };

  // ===== KIWI (North Island brown kiwi) =====
  // About 40 cm: the hen's legs at 0.9 of their size under the kiwi's own round, pear-shaped body (highest at the rump,
  // no visible wings and no tail), covered in shaggy, hair-like brown feathers streaked darker; a small head on a short
  // neck carried low and forward (the neck and head bones are moved down and forward from the hen's), small dark eyes,
  // bristles at the base of a very long, thin, gently curved pale bill with the nostrils at its tip; short thick legs
  // with four toes. The girl (the species' own sculpt) is bigger, with a longer bill (SEX_LOOK size: the boy is smaller).
  // It cannot fly; it probes the ground for worms with its bill. The chick: a small fluffy copy.
  SPEC.kiwi = () => {
    const k = 0.9, s0 = SPEC.chicken();
    const K = { brown: hex(0x6A4E34), dark: hex(0x3E2C1E), light: hex(0x8C6C4C), bill: hex(0xD8C4A4), leg: hex(0xB8A898) };
    const NB = { neck: [0, 0.272, 0.09], neck2: [0, 0.27, 0.128], head: [0, 0.264, 0.162], comb: [0, 0.284, 0.18] };
    s0.bones = s0.bones.map((b) => (NB[b[0]] ? [b[0], b[1], ...NB[b[0]], ...b.slice(5)] : b));
    s0.fur = [
      { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'head'], blend: 0.025, segs: 14, cap0: 3, capLen0: 0.8, keys: [
        [0, 0.255, -0.172, 0.03, 0.03, 0.02], [0, 0.25, -0.145, 0.075, 0.08, 0.06], [0, 0.238, -0.09, 0.1, 0.1, 0.09], [0, 0.228, -0.02, 0.102, 0.096, 0.1],
        [0, 0.226, 0.04, 0.088, 0.082, 0.09], [0, 0.24, 0.085, 0.06, 0.056, 0.06], [0, 0.256, 0.118, 0.04, 0.038, 0.04], [0, 0.262, 0.145, 0.03, 0.03, 0.03]] },
      { name: 'head', bones: ['head'], segs: 12, cap0: 3, cap1: 2, capLen1: 0.5, keys: [
        [0, 0.27, 0.14, 0.022, 0.022, 0.022], [0, 0.272, 0.162, 0.025, 0.024, 0.024], [0, 0.266, 0.184, 0.019, 0.019, 0.018], [0, 0.258, 0.198, 0.01, 0.01, 0.01]] },
      ...s0.fur.filter((f) => f.name === 'leg' || f.name === 'drum'),
    ];
    s0.accent = [{ kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, col: 0xD8C4A4, babyCol: 0xE0CCAC, keys: [
      [0, 0.258, 0.196, 0.0048, 0.0052, 0.005], [0, 0.248, 0.23, 0.0036, 0.0038, 0.0036], [0, 0.234, 0.264, 0.0028, 0.003, 0.0028], [0, 0.218, 0.296, 0.0022, 0.0024, 0.0022], [0, 0.205, 0.318, 0.0016, 0.0016, 0.0016]] },
    ...s0.accent.filter((a) => a.kind === 'tube')];
    s0.eyes = [Object.assign(s0.eyes[0], { p: [0.018, 0.274, 0.178], r: 0.0034, dir: [0.94, 0.12, 0.3], iris: 0x140E0A, irisR: 0.9, pupilR: 0.5, rim: 0x0A0806, babyIris: 0x140E0A })];
    s0.mouth = [0, 0.205, 0.318];
    s0.size = { length: 0.5, height: 0.34, radius: 0.1, eyeHeight: 0.274 };
    s0.feathers = (rest, md) => ({ tex: [256, 128], rough: 0.9, list: [], paint(u, t, C) { cset(C, K.brown); }, babyPaint: downFeather(hex(0x6A5038), hex(0x7E6448), null) });
    Object.assign(s0.anim, { scratch: false, walk: 0.8, run: 2.6, eatPitch: 0.6, eatElev: [-20, -40, -50], eatY: 0.02, peck: 0.3, peckRate: 1.8, jumpFlap: 0, runPitch: 0.05, headBob: 0.4, lookAmp: 0.6,
      sleepNeck: [[0.6, 1.8], [0.2, 0.3], [0.3, 0.2]] });
    s0.paint = (P, C) => {
      cset(C, P.part === 'leg' ? K.leg : K.brown);
      if (P.part !== 'leg') { cmix(C, K.dark, sstep(0.55, 0.85, noise(P.x * 120, P.y * 40, P.z * 120)) * 0.5); cmix(C, K.light, sstep(-0.3, -0.9, P.ny) * 0.3); }
      C.ro = 0.92;
    };
    s0.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? K.leg : hex(0x705440)); C.ro = 0.95; };
    s0.baby = Object.assign(s0.baby, { muzzle: 0.7, roles: { comb: 'horn' } });
    s0.modelSpec = (md) => ({ anim: { wing: s0.anim.wing }, baby: { muzzle: 0.6, fluff: 0, wing: 0.1, eye: 1.0 } });
    return scaleBird(s0, k);
  };

  // ===== DODO =====
  // About 70 cm tall: the hen's skeleton at 1.5 of her size with shorter legs (dropBird) under the dodo's own heavy,
  // round body: blue-gray plumage, paler gray below, a big head with bare grayish skin round the eye and the base of the
  // bill, a huge hooked bill (pale yellow-green with a dark hooked tip and a black-edged pale base), tiny useless wings
  // with pale feathers, a tuft of curly pale feathers for a tail, stout yellow legs. It cannot fly. Boys are a little
  // bigger. The chick: gray down.
  SPEC.dodo = () => {
    const k = 1.5, s0 = SPEC.chicken();
    const K = { gray: hex(0x7C828C), grayDk: hex(0x5E646E), pale: hex(0xB4B6B4), face: hex(0x9A9488), bill: hex(0xC8C890), tip: hex(0x3A3A30), leg: hex(0xD8B43A), tuft: hex(0xE4E0D4) };
    // tiny wings: the hen's wing at half the size, a few short pale feathers
    const W = stdWing({
      s: 0.46, sh: [0.075, 0.3, 0.045], prim: 0.9, wid: 1.2, tip: 0.6, atlas: true,
      folded: { roll: -70, yaw: 4, pitch: 8 }, foldedPos: [0.018, 0.0, -0.01],
      featherFold: { tert: [110, 102], sec: [104, 90], prim: [96, 88] },
      flap: { amp: 50, rate: 7, upFold: 0.3, twist: 10, glide: 3 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 2, pcov: 3 },
    });
    s0.bones = [...s0.bones.filter(notWing).map((b) => (b[0] === 'tail' ? ['tail', 'hips', 0, 0.31, -0.165] : b)), ...W.bones];
    s0.anim.wing = W.wing;
    s0.fur = [
      { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'head'], blend: 0.03, segs: 14, cap0: 3, capLen0: 0.8, keys: [
        [0, 0.31, -0.19, 0.03, 0.03, 0.02], [0, 0.29, -0.16, 0.08, 0.075, 0.07], [0, 0.26, -0.1, 0.12, 0.11, 0.11], [0, 0.25, -0.02, 0.13, 0.12, 0.13],
        [0, 0.255, 0.05, 0.12, 0.115, 0.12], [0, 0.29, 0.1, 0.08, 0.08, 0.08], [0, 0.34, 0.112, 0.055, 0.055, 0.055], [0, 0.385, 0.118, 0.042, 0.042, 0.04]] },
      { name: 'head', bones: ['head'], segs: 12, cap0: 3, cap1: 2, capLen1: 0.5, keys: [
        [0, 0.405, 0.095, 0.03, 0.03, 0.03], [0, 0.41, 0.125, 0.036, 0.036, 0.034], [0, 0.405, 0.15, 0.03, 0.03, 0.028], [0, 0.398, 0.165, 0.02, 0.02, 0.02]] },
      ...s0.fur.filter((f) => f.name === 'leg' || f.name === 'drum'),
    ];
    s0.accent = [
      { kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, colFn: (x, y, z) => (z / k > 0.235 ? K.tip : K.bill), babyCol: 0x4A4840, keys: [
        [0, 0.408, 0.158, 0.016, 0.02, 0.018], [0, 0.41, 0.19, 0.013, 0.017, 0.015], [0, 0.405, 0.22, 0.011, 0.014, 0.012], [0, 0.392, 0.245, 0.008, 0.01, 0.008], [0, 0.375, 0.256, 0.004, 0.005, 0.004]] },
      ...babyC(s0.accent.filter((a) => a.kind === 'tube').map((a) => Object.assign(a, { col: 0xD8B43A })), 0x8A8478)];
    s0.eyes = [Object.assign(s0.eyes[0], { p: [0.026, 0.418, 0.14], r: 0.0058, iris: 0xE8D8A0, irisR: 0.85, pupilR: 0.42, rim: 0x5A4A20, babyIris: 0x2A2018 })];
    s0.mouth = [0, 0.375, 0.256];
    s0.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.85,
      list: [
        // (the tiny wing's few feathers a little longer than the hen's wing at that size, so they show)
        ...W.feathers.map((f) => Object.assign({}, f, { len: f.len * 1.45, wid: f.wid * 1.15 })),
        // a tuft of curly pale feathers high on the rump
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => ({ bone: 'tail', mirror: true, base: [0.004 + i * 0.005, 0.33 - i * 0.004, -0.175 + i * 0.005], yaw: (76 + i * 8) * DEG, pitch: (62 - i * 6) * DEG, roll: -60 * DEG, len: 0.13 - i * 0.007, wid: 0.034, arc: md ? -1.1 + i * 0.1 : 0, curl: 0.1, cell: fcell(5) })),
      ],
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); if (kk === 5) vane(s2, t, C, K.tuft, hex(0xC8C4B8), hex(0xB0ACA0)); else vane(s2, t, C, kk === 0 ? K.pale : K.gray, K.pale, K.grayDk); },
      babyPaint: downFeather(hex(0x8A8A8A), hex(0xA0A0A0), null),
    });
    Object.assign(s0.anim, { scratch: false, walk: 0.55, run: 1.5, stride: 0.2, waddle: 0.12, bob: 0.01, headBob: 0.5, peckRate: 1.4, eatElev: [-30, -60, -70], jumpFlap: 0.5, lookPeriod: 2.4, lookRate: 4 });
    s0.paint = (P, C) => {
      cset(C, P.part === 'leg' ? K.leg : K.gray);
      if (P.part !== 'leg') { cmix(C, K.grayDk, sstep(0.3, 0.9, P.ny) * 0.4); cmix(C, K.pale, sstep(-0.2, -0.8, P.ny) * 0.5); }
      // (scaleBird hands this paint the hen's units, after dropBird: the head is 0.04 lower)
      if (P.part === 'head') cmix(C, K.face, sstep(0.02, 0.012, Math.hypot(Math.abs(P.x) - 0.024, P.y - 0.374, P.z - 0.145)));
      C.ro = 0.88;
    };
    s0.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0xB8A070) : hex(0x8A8A8C)); C.ro = 0.95; };
    s0.baby = Object.assign(s0.baby, { muzzle: 0.55, roles: { comb: 'horn' } });
    s0.modelSpec = (md) => ({ anim: { wing: W.wing }, baby: { muzzle: 0.5, fluff: 0, wing: 0.15, eye: 1.0 } });
    return scaleBird(dropBird(s0, 0.04, 0.02, 0.12), k);
  };

  // ===== RHINO (white rhinoceros, the square-lipped one) =====
  // A huge barrel body on short pillar legs with three toes, a shoulder hump, a long head carried low with a wide
  // square mouth, two horns (on their own bone: calves have only a bump), small eyes and tube-shaped ears; thick gray
  // skin in deep folds. Walks heavily, trots, gallops in short charges, grazes with its head down; wades, does not swim.
  SPEC.rhino = () => {
    const xF = 0.4, xH = 0.4;
    const K = {
      skin: hex(0x77726B), skinDk: hex(0x56524D), skinLt: hex(0x8E887F), fold: hex(0x46423D), dust: hex(0xB2A592),
      horn: hex(0x6A5E50), hornTip: hex(0x9A8E7C), nail: hex(0x4E463E), ear: hex(0x5A554F), hair: hex(0x2E2A26),
    };
    const nails = (c, bone) => [-38, 0, 38].map((a) => ({ kind: 'sphere', bone, c: [c[0] + Math.sin(a * DEG) * 0.13, 0.04, c[2] + Math.cos(a * DEG) * 0.135], r: a ? 0.05 : 0.06, s: [1.0, 0.75, 0.7], mirror: true, col: 0x4E463E }));
    const hornCol = (x, y, z) => mixc(hex(0x5C5246), hex(0x9A8E7C), sstep(1.2, 1.65, y) * 0.8);
    return {
      size: { length: 3.9, height: 1.8, radius: 0.62, eyeHeight: 1.08 },
      tex: [256, 256], rough: 0.88,
      detail: { kind: 'skin', tile: 0.12, amt: 0.14, bump: 0.4, sheen: 0.05 },
      bones: [
        ['hips', null, 0, 1.3, -0.77],
        ['chest', 'hips', 0, 1.3, 0.55],
        ['neck', 'chest', 0, 1.36, 1.1],
        ['neck2', 'neck', 0, 1.32, 1.38],
        ['head', 'neck2', 0, 1.15, 1.6],
        ['tail1', 'hips', 0, 1.46, -1.58],
        ['tail2', 'tail1', 0, 1.18, -1.65],
        ['thighL', 'hips', xH - 0.06, 1.2, -0.9, 1],
        ['shinL', 'thighL', xH, 0.82, -0.72, 1],
        ['hmetaL', 'shinL', xH, 0.5, -1.02, 1],
        ['hpawL', 'hmetaL', xH, 0.1, -0.96, 1],
        ['armL', 'chest', xF - 0.04, 1.15, 0.82, 1],
        ['foreL', 'armL', xF, 0.8, 0.68, 1],
        ['fmetaL', 'foreL', xF, 0.42, 0.76, 1],
        ['fpawL', 'fmetaL', xF, 0.1, 0.78, 1],
        ['earL', 'head', 0.15, 1.41, 1.63, 1],
        // the horns ride on their own bones, pivots at the top of each stub (a calf's horns shrink away there)
        ['horn', 'head', 0, 0.832, 2.064],
        ['horn2', 'head', 0, 1.114, 1.859],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.2, fuzz: 0.025, fuzzFreq: 4, segs: 16, cap0: 3, capLen0: 0.6, keys: [
          [0, 1.4, -1.58, 0.1, 0.1, 0.12],
          [0, 1.36, -1.5, 0.32, 0.3, 0.38],
          [0, 1.3, -1.36, 0.48, 0.38, 0.52],
          [0, 1.26, -1.1, 0.56, 0.42, 0.58],
          [0, 1.22, -0.76, 0.6, 0.44, 0.6],
          [0, 1.2, -0.34, 0.62, 0.45, 0.6],
          [0, 1.22, 0.1, 0.6, 0.47, 0.58],
          [0, 1.26, 0.5, 0.55, 0.5, 0.56],
          [0, 1.28, 0.9, 0.46, 0.49, 0.52],
          [0, 1.25, 1.2, 0.38, 0.42, 0.47],
          [0, 1.18, 1.42, 0.3, 0.34, 0.38],
          [0, 1.12, 1.6, 0.26, 0.3, 0.33],
        ] },
        { name: 'head', bones: ['head'], segs: 16, cap0: 3, cap1: 2, capLen1: 0.35, keys: [
          [0, 1.264, 1.462, 0.25, 0.26, 0.26],
          [0, 1.128, 1.548, 0.265, 0.268, 0.268],
          [0, 1.003, 1.664, 0.245, 0.235, 0.235],
          [0, 0.888, 1.778, 0.215, 0.198, 0.198],
          [0, 0.782, 1.87, 0.2, 0.172, 0.172],
          [0, 0.662, 1.96, 0.205, 0.163, 0.163],
          [0, 0.552, 2.03, 0.225, 0.153, 0.153, 2.6],
          [0, 0.463, 2.094, 0.235, 0.125, 0.125, 2.8],
          [0, 0.411, 2.133, 0.22, 0.095, 0.095, 2.6],
          [0, 0.375, 2.16, 0.18, 0.065, 0.065, 2.4],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2'], blend: 0.05, segs: 8, cap1: 2, keys: [
          [0, 1.48, -1.56, 0.05, 0.05, 0.05],
          [0, 1.3, -1.62, 0.035, 0.035, 0.035],
          [0, 1.1, -1.66, 0.025, 0.03, 0.025],
          [0, 0.98, -1.67, 0.02, 0.02, 0.02],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.12, segs: 12, cap1: 2, keys: [
          [0.26, 1.3, -0.92, 0.28, 0.38, 0.36],
          [0.36, 1.0, -0.82, 0.25, 0.33, 0.33],
          [0.4, 0.78, -0.8, 0.2, 0.23, 0.23],
          [xH, 0.55, -1.0, 0.17, 0.18, 0.19],
          [xH, 0.3, -0.97, 0.165, 0.165, 0.17],
          [xH, 0.1, -0.96, 0.17, 0.17, 0.175],
          [xH, 0.02, -0.95, 0.19, 0.19, 0.195],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.12, segs: 12, cap1: 2, keys: [
          [0.26, 1.25, 0.82, 0.25, 0.35, 0.33],
          [0.36, 0.98, 0.76, 0.23, 0.27, 0.27],
          [0.39, 0.72, 0.72, 0.19, 0.21, 0.21],
          [xF, 0.45, 0.76, 0.17, 0.18, 0.18],
          [xF, 0.25, 0.77, 0.165, 0.17, 0.17],
          [xF, 0.1, 0.78, 0.17, 0.17, 0.18],
          [xF, 0.02, 0.79, 0.19, 0.19, 0.195],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 2, keys: [
          [0.15, 1.41, 1.63, 0.055, 0.055, 0.055],
          [0.175, 1.48, 1.6, 0.06, 0.058, 0.058],
          [0.2, 1.56, 1.57, 0.058, 0.052, 0.052],
          [0.222, 1.63, 1.54, 0.045, 0.04, 0.04],
        ] },
      ],
      accent: [
        // the long front horn on the nose and the shorter one behind it
        { kind: 'tube', bone: 'horn', pts: [[0, 0.8, 2.046], [0, 0.922, 2.116], [0, 1.072, 2.166], [0, 1.212, 2.176], [0, 1.322, 2.146], [0, 1.402, 2.096]], radii: [0.11, 0.087, 0.06, 0.037, 0.019, 0.006], segs: 10, colFn: hornCol },
        { kind: 'tube', bone: 'horn2', pts: [[0, 1.08, 1.85], [0, 1.17, 1.875], [0, 1.25, 1.885], [0, 1.31, 1.875], [0, 1.35, 1.85]], radii: [0.088, 0.066, 0.04, 0.018, 0.005], segs: 10, colFn: hornCol },
        // the tail tuft
        { kind: 'tube', bone: 'tail2', pts: [[0, 1.0, -1.67], [0, 0.9, -1.675], [0, 0.82, -1.67]], radii: [0.03, 0.04, 0.015], segs: 7, col: 0x2E2A26 },
        ...nails([xF, 0, 0.79], 'fpawL'), ...nails([xH, 0, -0.95], 'hpawL'),
      ],
      accentRough: 0.7,
      eyes: [{ bone: 'head', p: [0.232, 1.081, 1.668], r: 0.019, dir: [0.93, 0.05, 0.36], iris: 0x2A1C12, irisR: 0.95, pupil: 'h', pupilR: 0.4, lid: [0.55, -0.6, 0.25] }],
      mouth: [0, 0.374, 2.117],
      paint(P, C) {
        cset(C, K.skin);
        cmix(C, K.skinLt, sstep(0.3, 0.9, P.ny) * 0.35);
        cmix(C, K.skinDk, sstep(-0.2, -0.8, P.ny) * 0.5);
        // dried mud and dust on the back, darker lower legs
        cmix(C, K.dust, sstep(0.55, 0.75, fbm(P.x * 3 + 5, P.y * 3, P.z * 3, 3)) * sstep(0.2, 0.7, P.ny) * 0.35);
        // the deep folds: across the neck, behind the shoulders and in front of the thighs, around the legs
        let fold = 0;
        if (P.part === 'body') {
          fold += sstep(0.03, 0.0, Math.abs(P.z - 1.3 - 0.15 * (P.y - 1.2))) * sstep(0.3, -0.2, P.ny);
          fold += sstep(0.04, 0.0, Math.abs(P.z - 0.45 + 0.25 * (P.y - 1.0))) * sstep(1.25, 1.0, P.y) * sstep(0.2, 0.4, Math.abs(P.x));
          fold += sstep(0.04, 0.0, Math.abs(P.z + 0.62 - 0.3 * (P.y - 1.0))) * sstep(1.2, 0.95, P.y) * sstep(0.2, 0.4, Math.abs(P.x));
          fold += sstep(0.03, 0.0, Math.abs(P.y - 0.82 + 0.05 * Math.sin(P.z * 3))) * sstep(0.0, -0.5, P.ny);
        }
        if (P.part === 'fleg' || P.part === 'hleg') {
          fold += sstep(0.025, 0.0, Math.abs(fract(P.y * 6 + noise(P.x * 9, P.y * 4, P.z * 9) * 0.6) - 0.5) - 0.42) * sstep(0.7, 0.2, P.y) * 0.6;
          cmix(C, K.skinDk, sstep(0.3, 0.05, P.y) * 0.4);
        }
        if (P.part === 'head') {
          fold += sstep(0.025, 0.0, Math.abs(P.z - 1.75 + 0.2 * (P.y - 1.0))) * sstep(0.05, -0.5, P.ny) * 0.7;
          cmix(C, K.skinDk, sstep(2.08, 2.15, P.z) * 0.5);
        }
        if (P.part === 'ear') { cmix(C, K.ear, 0.5); cmix(C, K.hair, sstep(1.58, 1.62, P.y) * 0.8); }
        if (P.part === 'tail') cmix(C, K.skinDk, 0.3);
        cmix(C, K.fold, clamp(fold, 0, 1) * 0.75);
        // rough hide: wrinkles and pits
        cmul(C, 0.9 + 0.12 * fbm(P.x * 14, P.y * 14, P.z * 14, 3) + 0.06 * (noise(P.x * 120, P.y * 120, P.z * 120) - 0.5));
        C.ro = 0.88;
      },
      anim: {
        type: 'legged', walk: 1.4, trot: 3.4, run: 7.5, stride: 1.5, strideMax: 2.6,
        duty: [0.68, 0.5, 0.4], lift: [0.12, 0.1], flexF: 1.3, flexH: 0.9,
        bob: [0.02, 0.05, 0.08], pitchRun: 0.06, flexRun: 0.04, roll: 0.045, breathe: 0.006,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.4, 0.35, 0.25], nod: 0.04, runNeck: 0.12,
        eatPitch: 0.1, eatDrop: 0.1, chestEat: 0.05, eatElev: [-25, -45, -70], eatY: 0.04, eatSplay: [0.12, 0.08], chew: 0.04, chewRate: 5,
        tail: ['tail1', 'tail2'], tailRun: [0.9, 0.4], tailIdle: [0.0, 0.05], tailSway: 0.12, tailWalk: 0.1, wag: 0.4,
        ears: ['earL', 'earR'], earBack: 0.5, lookAmp: 0.5,
        sleep: { style: 'fold', neck: [0.2, 0.45], tail: [0.4, -0.1], roll: 0.12, bend: 0.1, front: [0.25, 1.6, 1.0], hind: [0.25, 0, 0.3] },
      },
      baby: { head: 1.3, muzzle: 0.8, eye: 1.15, ear: 1.35, neck: [0.85, 1.1], body: [1.0, 1.02, 0.8], leg: [0.95, 1.02], tail: 0.8 },
      // the sculpted calf: a big head with short horn bumps, big ears, a short round body on longish legs
      // the model calf's horns are nubs from its baby offsets (they grow back with age), so the horn bones keep their size
      modelSpec: { baby: { head: 1.32, muzzle: 0.78, eye: 1.08, ear: 1.4, neck: [0.85, 1.1], body: [1.02, 1.04, 0.76], leg: [0.96, 1.0], tail: 0.8, hornMorph: true } },
      // calf: smoother, lighter, pinker gray skin
      babyPaint(P, C) { cmix(C, hex(0x8E8780), 0.45); },
    };
  };

  // ===== round 7: cockatiel and crocodile =====
  ids.push('cockatiel', 'crocodile');
  // COCKATIEL (the classic gray): the macaw's bird body at about 0.42 of its size, a small beak, long pointed wings and
  // tail, and the tall yellow crest (feather blades on a crest bone: raised higher when happy, laid back asleep)
  SPEC.cockatiel = () => {
    const k = 0.42, S = (a) => a.map((v) => v * k), SK = (a) => [a[0] * k, a[1] * k, a[2] * k, a[3] * k, a[4] * k, a[5] * k];
    const xL = 0.038 * k;
    const K = {
      gray: hex(0x8E8D8A), grayDk: hex(0x5F5E5C), grayLt: hex(0xB2B0AC), white: hex(0xF1EFE9), yellow: hex(0xF2D24E), yellowDk: hex(0xD8B232),
      orange: hex(0xE8732C), beak: hex(0x9A8E8A), foot: hex(0xA8928C),
    };
    const wing = (atlas) => stdWing({
      s: 0.98 * k, sh: S([0.058, 0.245, 0.05]), prim: 1.5, wid: 1.0, tip: 0.12, atlas,
      folded: { roll: atlas ? -58 : -52, yaw: 3, pitch: -10 }, foldedPos: S(atlas ? [0.018, 0.0, -0.016] : [0.014, 0.0, -0.016]),
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 62, rate: 9, upFold: 0.35, twist: 12, glide: 4 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 1, pcov: 3, mcov: 7 },
    });
    const W = wing(false), WA = wing(true);
    const toes = [{ a: -18, len: 0.035 * k, r: 0.0055 * k, claw: 0.01 * k }, { a: 18, len: 0.037 * k, r: 0.0055 * k, claw: 0.01 * k }, { a: 160, len: 0.03 * k, r: 0.0052 * k, lift: 0.003 * k, claw: 0.009 * k }, { a: -165, len: 0.028 * k, r: 0.0052 * k, lift: 0.003 * k, claw: 0.009 * k }];
    const foot = [xL, 0.006 * k, 0.012 * k];
    // the crest: a row of long narrow feathers from the forehead back over the crown, the front ones nearly upright
    const crest = [];
    for (let i = 0; i < 9; i++) {
      const u = i / 8, sd = i % 2 ? 1 : -1;
      crest.push({ bone: 'crest', base: [sd * 0.0016, 0.1748 - 0.0014 * u, 0.0505 - 0.013 * u], yaw: (90 + sd * lerp(4, 12, u)) * DEG, pitch: lerp(72, 46, u) * DEG,
        roll: sd * 78 * DEG, len: lerp(0.062, 0.026, u), wid: lerp(0.0112, 0.008, u), curl: 0.16, tip: 0.3, cell: fcell(6) });
    }
    // the small beak (the macaw's, scaled down about its base)
    const bk = (a) => { const b = [0, 0.385, 0.128], s = 0.55; return [0, (b[1] + (a[1] - b[1]) * s) * k, (b[2] + (a[2] - b[2]) * s) * k, a[3] * s * k, a[4] * s * k, a[5] * s * k]; };
    return {
      size: { length: 0.32, height: 0.21, radius: 0.06, eyeHeight: 0.165 },
      tex: [256, 256], rough: 0.8,
      detail: { kind: 'feather', tile: 0.012, amt: 0.08, bump: 0.2 },
      shell: { parts: ['body', 'head'], len: 0.003, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.17 * k, 0.0],
        ['tail', 'hips', 0, 0.2 * k, -0.12 * k],
        ['neck', 'hips', 0, 0.26 * k, 0.085 * k],
        ['head', 'neck', 0, 0.355 * k, 0.105 * k],
        ['crest', 'head', 0, 0.418 * k, 0.112 * k],
        ['thighL', 'hips', xL - 0.005 * k, 0.135 * k, 0.0, 1],
        ['shinL', 'thighL', xL, 0.095 * k, 0.03 * k, 1],
        ['hmetaL', 'shinL', xL, 0.06 * k, 0.0, 1],
        ['hpawL', 'hmetaL', xL, 0.006 * k, 0.012 * k, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'head'], blend: 0.025 * k, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          SK([0, 0.215, -0.165, 0.02, 0.014, 0.014]), SK([0, 0.208, -0.125, 0.044, 0.036, 0.038]), SK([0, 0.19, -0.06, 0.064, 0.058, 0.064]),
          SK([0, 0.186, 0.005, 0.07, 0.064, 0.074]), SK([0, 0.207, 0.06, 0.066, 0.062, 0.07]), SK([0, 0.25, 0.09, 0.054, 0.052, 0.056]),
          SK([0, 0.3, 0.1, 0.046, 0.046, 0.048]), SK([0, 0.345, 0.105, 0.044, 0.044, 0.042]), SK([0, 0.385, 0.1, 0.04, 0.04, 0.038]),
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, dtile: 0.35, keys: [
          SK([0, 0.375, 0.068, 0.034, 0.036, 0.034]), SK([0, 0.395, 0.1, 0.046, 0.05, 0.042]), SK([0, 0.395, 0.124, 0.042, 0.046, 0.038]), SK([0, 0.388, 0.138, 0.028, 0.03, 0.026]),
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.008 * k, segs: 8, cap1: 2, keys: [
          SK([0.033, 0.13, 0.005, 0.02, 0.02, 0.02]), SK([0.038, 0.095, 0.028, 0.016, 0.016, 0.016]), SK([0.038, 0.06, 0.002, 0.009, 0.009, 0.009]),
          SK([0.038, 0.03, 0.006, 0.0075, 0.0075, 0.0075]), SK([0.038, 0.009, 0.012, 0.0085, 0.008, 0.0085]),
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.012 * k, segs: 8, cap0: 2, cap1: 2, keys: [
          SK([0.048, 0.24, 0.05, 0.014, 0.008, 0.008]), SK([0.13, 0.24, 0.048, 0.015, 0.007, 0.007]), SK([0.22, 0.24, 0.046, 0.011, 0.005, 0.005]), SK([0.28, 0.24, 0.044, 0.006, 0.003, 0.003]),
        ] },
      ],
      paint(P, C) {
        const y = P.y / k, z = P.z / k, fx = Math.abs(P.x) / k;
        switch (P.part) {
          case 'body': case 'wcov':
            cset(C, K.gray); cmix(C, K.grayLt, sstep(-0.2, -0.8, P.ny) * 0.35); cmix(C, K.grayDk, sstep(-0.12, -0.16, z) * 0.6);
            if (P.part === 'body') cmix(C, K.yellow, sstep(0.33, 0.36, y) * sstep(0.08, 0.1, z) * 0.9);
            break;
          case 'head': {
            // a yellow face and crown, the gray nape, the round orange cheek patch
            cset(C, K.yellow);
            cmix(C, K.gray, sstep(0.09, 0.07, z) * sstep(0.385, 0.37, y + (0.09 - z) * 0.4));
            const dx = fx - 0.03, dy = y - 0.376, dz = z - 0.104;
            cmix(C, K.orange, sstep(0.016, 0.011, Math.sqrt(dx * dx * 1.5 + dy * dy + dz * dz)));
            break;
          }
          case 'leg': cset(C, K.foot); cmix(C, K.gray, sstep(0.08, 0.11, y)); break;
        }
        cmul(C, 0.94 + 0.1 * noise(P.x * 900, P.y * 900, P.z * 900));
        C.ro = 0.8;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.7,
        list: [
          ...(md ? WA : W).feathers,
          // long pointed graduated tail: the central pair longest, gray, darker underneath
          ...tailFan('tail', S([0, 0.205, -0.124]), 8, 0.155, 0.013, 6, -12, (i, u) => (Math.abs(u) < 0.3 ? 4 : 5), { dx: 0.004, dz: 0.002, taper: 0.55, curl: 0.02, tip: 0.2, droop: 2 }),
          ...tailFan('tail', S([0, 0.215, -0.108]), 5, 0.048, 0.016, 18, 6, 3, { dx: 0.008, taper: 0.2, curl: 0.04 }),
          ...crest,
        ],
        paint(u, t, C) {
          const kk = Math.floor(u * FNC), s = fract(u * FNC);
          switch (kk) {
            case 0: vane(s, t, C, K.grayDk, hex(0x46453F), hex(0x3A3936)); break;
            case 1: vane(s, t, C, K.gray, K.grayDk); break;
            case 2: case 7: vane(s, t, C, K.white, hex(0xD8D6D0)); break;
            case 3: vane(s, t, C, K.gray, K.grayDk); break;
            case 4: vane(s, t, C, K.grayDk, hex(0x4A4946), hex(0x3A3936)); break;
            case 5: vane(s, t, C, K.gray, K.grayDk); cmix(C, K.grayDk, sstep(0.5, 1, t) * 0.4); break;
            case 6: vane(s, t, C, K.yellow, K.yellowDk); cmix(C, K.gray, sstep(0.6, 0.95, t) * 0.6); break;
            default: vane(s, t, C, K.gray, K.grayDk);
          }
        },
        babyPaint(u, t, C) { downFeather(hex(0xF0DE9C), hex(0xF8EECA))(u, t, C); },
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, col: 0x9A8E8A, babyCol: 0xE2CCC0, keys: [
          bk([0, 0.395, 0.135, 0.02, 0.022, 0.018]), bk([0, 0.393, 0.155, 0.018, 0.021, 0.016]), bk([0, 0.383, 0.175, 0.014, 0.016, 0.012]),
          bk([0, 0.364, 0.188, 0.01, 0.011, 0.009]), bk([0, 0.343, 0.186, 0.006, 0.006, 0.006]), bk([0, 0.33, 0.176, 0.002, 0.002, 0.002]),
        ] },
        { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, capLen1: 0.5, col: 0x8A7E7A, babyCol: 0xD8C0B4, keys: [
          bk([0, 0.364, 0.13, 0.017, 0.014, 0.014]), bk([0, 0.358, 0.15, 0.015, 0.012, 0.012]), bk([0, 0.352, 0.165, 0.01, 0.008, 0.008]), bk([0, 0.35, 0.172, 0.004, 0.004, 0.004]),
        ] },
        ...birdToes(foot, toes, 0xA8928C, 'hpawL'),
      ],
      accentRough: 0.4,
      modelSpec: { anim: { wing: WA.wing }, baby: { muzzle: 0.8, fluff: 0, wing: 0.2, eye: 1.0 } },
      eyes: [{ bone: 'head', p: S([0.043, 0.398, 0.118]), r: 0.0062 * k, dir: [0.92, 0.15, 0.3], iris: 0x2A1A10, irisR: 0.92, pupilR: 0.55 }],
      mouth: [0, 0.37 * k, 0.15 * k],
      anim: {
        type: 'bird', walk: 0.3, run: 0.8, stride: 0.17 * k, strideMax: 1.6, duty: [0.64, 0.5], lift: 0.02 * k, flex: 1.2,
        bob: 0.005 * k, waddle: 0.12, yawSway: 0.08,
        neck: ['neck', 'head'], neckDist: [0.6, 0.4], eatPitch: 1.0, eatDrop: 0.03 * k, eatMax: 2.2, peck: 0.12, peckRate: 2.5, eatElev: [-60, -80], eatY: 0.03 * k,
        flyElev: [20, -12], flyPitch: 0.05, standPitch: -0.5, standElev: [56, -6],
        tail: 'tail', tailWag: 0.2, wing: W.wing, canFly: true, flyLegs: [-0.15, -0.9, 1.6], flyFlex: 1.0, jumpFlap: 0.6, flyTail: -0.05, standTail: 0.12,
        lookPeriod: 2.4, lookRate: 5, lookAmp: 1.1, fl: { bias: -6 },   // (round 19)
        sleepNeck: [[-0.35, 0], [0.35, 0]], sleepLevel: 0.5, sleepTail: 0.35, sitDrop: 0.8,
        crest: 'crest', crestHappy: 0.3, crestSleep: 1.35, crestFly: 0.45,
      },
      // a chick: scruffy pale yellow down over pink skin, a big beak, a short tuft for a crest
      baby: { head: 1.45, muzzle: 0.85, eye: 1.05, neck: [0.58, 1.25], body: [1.12, 1.12, 0.88], leg: [0.8, 1.25], tail: 0.22, wing: 0.45, ear: 0.36, fluff: 0.004, roles: { crest: 'ear' } },
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0xD8B4AC)); return; }
        downPaint(C, P, hex(0xF2E2A2), 0.16);
        cmix(C, hex(0xE8B8AC), sstep(0.55, 0.85, noise(P.x * 400, P.y * 400, P.z * 400)) * 0.5);
        C.ro = 0.9;
      },
    };
  };

  // CROCODILE: a real crocodile (long narrow pointed snout, the lower teeth showing along the closed jaw, rows of bony
  // scutes down the back and tail), 3 m long. It walks high with the belly off the ground, floats low with only the
  // eyes, nostrils and back above the water and swims by sweeping its tail with the legs tucked. The hatchling is a
  // separate size (size.baby): about 28 cm, big eyes, a short snout, banded yellow and black.
  SPEC.crocodile = () => {
    const K = { olive: hex(0x4C5536), oliveDk: hex(0x2E3424), oliveLt: hex(0x6E7448), belly: hex(0xD8CFA0), bellyDk: hex(0xB4A878), tooth: 0xE8E0C8 };
    const xF = 0.12, xH = 0.13;
    const fToes = [{ a: -30, len: 0.05, r: 0.012, claw: 0.025, clawCol: 0x2A2620 }, { a: -5, len: 0.06, r: 0.012, claw: 0.026, clawCol: 0x2A2620 }, { a: 20, len: 0.062, r: 0.012, claw: 0.026, clawCol: 0x2A2620 }, { a: 45, len: 0.055, r: 0.011 }, { a: 75, len: 0.04, r: 0.01 }];
    const hToes = [{ a: -15, len: 0.07, r: 0.013, claw: 0.026, clawCol: 0x2A2620 }, { a: 10, len: 0.085, r: 0.013, claw: 0.028, clawCol: 0x2A2620 }, { a: 32, len: 0.09, r: 0.013, claw: 0.028, clawCol: 0x2A2620 }, { a: 55, len: 0.075, r: 0.012 }];
    return {
      size: { length: 3.0, height: 0.46, radius: 0.36, eyeHeight: 0.42, baby: { length: 0.68, height: 0.11, radius: 0.09, eyeHeight: 0.095, float: 0.12 } },
      tex: [256, 512], rough: 0.7,
      detail: { kind: 'scale', tile: 0.06, amt: 0.3, bump: 0.6, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 0.3, -0.3],
        ['chest', 'hips', 0, 0.3, 0.3],
        ['neck', 'chest', 0, 0.31, 0.62],
        ['head', 'neck', 0, 0.32, 0.84],
        ['tail1', 'hips', 0, 0.29, -0.62],
        ['tail2', 'tail1', 0, 0.26, -0.98],
        ['tail3', 'tail2', 0, 0.22, -1.32],
        ['tail4', 'tail3', 0, 0.18, -1.6],
        ['thighL', 'hips', xH, 0.27, -0.34, 1],
        ['shinL', 'thighL', 0.29, 0.22, -0.3, 1],
        ['hmetaL', 'shinL', 0.31, 0.06, -0.37, 1],
        ['hpawL', 'hmetaL', 0.32, 0.012, -0.3, 1],
        ['armL', 'chest', xF, 0.26, 0.32, 1],
        ['foreL', 'armL', 0.26, 0.21, 0.3, 1],
        ['fmetaL', 'foreL', 0.27, 0.05, 0.36, 1],
        ['fpawL', 'fmetaL', 0.28, 0.012, 0.4, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.12, segs: 16, cap1: 3, capLen1: 0.5, keys: [
          [0, 0.29, -0.62, 0.16, 0.12, 0.11, 2.4],
          [0, 0.3, -0.35, 0.22, 0.14, 0.13, 2.6],
          [0, 0.3, 0.0, 0.25, 0.15, 0.14, 2.6],
          [0, 0.3, 0.3, 0.22, 0.14, 0.13, 2.5],
          [0, 0.31, 0.55, 0.15, 0.11, 0.1, 2.3],
          [0, 0.32, 0.76, 0.15, 0.085, 0.085, 2.4],
          [0, 0.325, 0.9, 0.12, 0.07, 0.07, 2.6],
          [0, 0.32, 1.01, 0.08, 0.05, 0.05, 2.6],
          [0, 0.315, 1.12, 0.06, 0.04, 0.042, 2.4],
          [0, 0.31, 1.2, 0.038, 0.03, 0.03, 2.2],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3', 'tail4'], blend: 0.1, segs: 12, cap1: 2, keys: [
          [0, 0.29, -0.5, 0.18, 0.13, 0.12, 2.4],
          [0, 0.28, -0.75, 0.13, 0.13, 0.1, 2.3],
          [0, 0.26, -1.0, 0.085, 0.12, 0.08, 2.2],
          [0, 0.22, -1.3, 0.05, 0.1, 0.06, 2.1],
          [0, 0.19, -1.55, 0.025, 0.065, 0.035, 2.0],
          [0, 0.17, -1.7, 0.006, 0.02, 0.01, 2.0],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.03, segs: 8, cap1: 2, keys: [
          [0.1, 0.27, 0.32, 0.07, 0.07, 0.07],
          [0.18, 0.24, 0.31, 0.055, 0.055, 0.055],
          [0.26, 0.21, 0.3, 0.05, 0.05, 0.05],
          [0.265, 0.12, 0.33, 0.04, 0.04, 0.04],
          [0.275, 0.04, 0.37, 0.035, 0.025, 0.03],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.03, segs: 8, cap1: 2, keys: [
          [0.1, 0.27, -0.34, 0.1, 0.1, 0.1],
          [0.2, 0.25, -0.32, 0.075, 0.075, 0.075],
          [0.29, 0.22, -0.3, 0.06, 0.06, 0.06],
          [0.3, 0.12, -0.34, 0.045, 0.045, 0.045],
          [0.31, 0.04, -0.33, 0.04, 0.028, 0.035],
        ] },
      ],
      paint(P, C) {
        cset(C, K.olive);
        cmix(C, K.oliveDk, sstep(0.4, 0.95, P.ny) * 0.4);
        // dark bands across the back and tail, pale belly
        cmix(C, K.oliveDk, sstep(0.55, 0.85, Math.sin(P.z * 14 + noise(P.x * 6, P.y * 6, P.z * 6) * 2) * 0.5 + 0.5) * sstep(-0.3, 0.3, P.ny) * 0.6);
        cmix(C, K.belly, sstep(-0.2, -0.65, P.ny));
        // scutes
        const d = cells(P.x * 26 + 3.1, P.y * 26, P.z * 18);
        cmul(C, 0.82 + 0.3 * sstep(0.15, 0.55, d));
        C.ro = 0.62 + 0.15 * d;
      },
      // the hatchling: bright yellow with black bands across the back and tail, pale belly
      babyPaint(P, C) {
        const band = sstep(0.5, 0.7, Math.sin(P.z * 25) * 0.5 + 0.5);
        cset(C, hex(0xC8B04A));
        cmix(C, hex(0x2A2A1E), band * sstep(-0.3, 0.2, P.ny) * 0.85);
        cmix(C, hex(0xE8DCA8), sstep(-0.25, -0.65, P.ny));
      },
      accent: [
        ...birdToes([0.28, 0.012, 0.4], fToes, 0x3A4030, 'fpawL'),
        ...birdToes([0.32, 0.012, -0.3], hToes, 0x3A4030, 'hpawL'),
        // nostrils on a bump at the tip of the snout
        { kind: 'sphere', bone: 'head', c: [0.014, 0.335, 1.18], r: 0.012, s: [1, 0.6, 1], ws: 6, hs: 4, mirror: true, col: 0x3A4030 },
      ],
      accentRough: 0.6,
      eyes: [{ bone: 'head', p: [0.062, 0.398, 0.87], r: 0.021, dir: [0.75, 0.55, 0.35], iris: 0xB8A23E, irisR: 0.95, pupil: 'v', pupilR: 0.3, rim: 0x5A4A18, sclera: 0x8A7A30 }],
      mouth: [0, 0.3, 1.19],
      anim: {
        type: 'legged', walk: 0.6, trot: 1.2, run: 3.5, stride: 0.5, strideMax: 2.0, maxRate: 4,
        duty: [0.72, 0.58, 0.45], lift: [0.06, 0.06], flexF: 0.6, flexH: 0.6, splay: 0.6,
        gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.08, 0.55, 0.62] },
        bob: [0.004, 0.006, 0.02], pitchRun: 0.05, flexRun: 0.08, roll: 0.02,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [1, 0.5, -0.2] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [1, 0.5, 0.3] },
        ],
        spine: ['hips', 'chest', 'neck'], wave: 0.05, wavePh: 1.4,
        neck: ['neck', 'head'], neckDist: [0.5, 0.5], nod: 0.0, chew: 0.03, chewRate: 4, eatY: 0.01, eatMax: 0.9, eatPitch: 0.04,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.05, tailWalk: 0.05,
        // floating low: the root sits floatDepth under the water, the legs tucked along the body, the tail sweeping
        floatDepth: 0.452, swimHead: -0.2, swimPitch: -0.05, paddle: 0.7, swimSweep: 0.32,
        swimTuck: { f: [0.45, -0.75, 0.9, 1.0], h: [0.6, -0.8, 0.3, 1.0] },
        lookAmp: 0.3, breathe: 0.003,
        sleep: { style: 'flat', neck: [0.12, 0.06], tail: [0.9, -0.02] }, wag: 0.1,
      },
      // the hatchling: a fifth of the size (then the game's 0.42), a big head with big eyes and a short snout
      baby: { head: 0.38, muzzle: 0.62, eye: 1.45, neck: [0.2, 0.24], body: [0.22, 0.22, 0.2], leg: [0.24, 0.28], tail: 0.2, rebind: true, tagK: 0.4 },
    };
  };

  // round 8: brachiosaurus
  ids.push('brachiosaurus');
  // BRACHIOSAURUS (Brachiosaurus altithorax as current reconstructions show it), at about 0.6 of its real size so it
  // stays playable: about 13 m long with the head about 7.5 m up. Front legs longer than the hind legs (the back slopes
  // down to the tail), the long neck carried high like a giraffe's, a small head with the arched crest over the nostrils
  // in front of the eyes, a fairly short thick tail held off the ground, pillar legs on elephant-like feet (a thumb claw
  // on each front foot, three claws on each hind foot). It ambles, lowers its neck to the ground to eat and lies down to
  // sleep with the neck curved round. The hatchling is its own size (size.baby): about 1 m in the game, big head and
  // eyes, short neck and tail, chunky legs.
  SPEC.brachiosaurus = () => {
    const K = { skin: hex(0x7A7262), skinDk: hex(0x5A5448), skinLt: hex(0x9A917E), belly: hex(0xA49C88), claw: hex(0x3E3830) };
    const xF = 0.76, xH = 0.8;
    return {
      size: { length: 13.1, height: 7.5, radius: 1.3, eyeHeight: 7.32, baby: { length: 2.3, height: 1.2, radius: 0.3, eyeHeight: 1.15 } },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'skin', tile: 0.5, amt: 0.2, bump: 0.5, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 2.65, -1.7],
        ['chest', 'hips', 0, 2.95, 1.2],
        ['neck', 'chest', 0, 3.35, 2.1],
        ['neck2', 'neck', 0, 4.4, 2.9],
        ['neck3', 'neck2', 0, 5.5, 3.6],
        ['neck4', 'neck3', 0, 6.55, 4.2],
        ['head', 'neck4', 0, 7.35, 4.62],
        ['tail1', 'hips', 0, 2.85, -2.7],
        ['tail2', 'tail1', 0, 2.45, -3.9],
        ['tail3', 'tail2', 0, 2.0, -5.1],
        ['tail4', 'tail3', 0, 1.55, -6.3],
        ['thighL', 'hips', xH - 0.18, 2.65, -1.7, 1],
        ['shinL', 'thighL', xH - 0.04, 1.5, -1.45, 1],
        ['hmetaL', 'shinL', xH - 0.02, 0.5, -1.72, 1],
        ['hpawL', 'hmetaL', xH, 0.03, -1.56, 1],
        ['armL', 'chest', xF - 0.1, 2.95, 1.35, 1],
        ['foreL', 'armL', xF - 0.01, 1.75, 1.15, 1],
        ['fmetaL', 'foreL', xF, 0.65, 1.3, 1],
        ['fpawL', 'fmetaL', xF, 0.03, 1.36, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck'], blend: 0.5, segs: 16, cap0: 2, capLen0: 0.5, keys: [
          [0, 2.95, -2.7, 0.55, 0.4, 0.45], [0, 2.75, -1.8, 0.8, 0.65, 0.7], [0, 2.65, -0.4, 0.93, 0.95, 0.92],
          [0, 2.75, 0.9, 0.85, 1.05, 0.9], [0, 3.05, 1.8, 0.7, 0.85, 0.7], [0, 3.35, 2.3, 0.55, 0.55, 0.6],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'neck3', 'neck4', 'head'], blend: 0.3, segs: 16, keys: [
          [0, 3.45, 2.1, 0.55, 0.6, 0.6], [0, 4.4, 2.9, 0.38, 0.46, 0.5], [0, 5.5, 3.6, 0.27, 0.32, 0.37], [0, 6.55, 4.2, 0.2, 0.23, 0.28],
          [0, 7.3, 4.6, 0.16, 0.17, 0.2],
        ] },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 7.4, 4.62, 0.15, 0.13, 0.15], [0, 7.32, 4.76, 0.16, 0.2, 0.16], [0, 7.3, 4.88, 0.14, 0.2, 0.15], [0, 7.14, 5.03, 0.135, 0.08, 0.12],
          [0, 7.06, 5.17, 0.12, 0.06, 0.1], [0, 7.05, 5.22, 0.07, 0.04, 0.06],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3', 'tail4'], blend: 0.3, segs: 12, cap1: 2, keys: [
          [0, 2.95, -2.5, 0.48, 0.5, 0.55], [0, 2.6, -3.6, 0.31, 0.37, 0.4], [0, 2.1, -5.0, 0.18, 0.2, 0.22], [0, 1.58, -6.1, 0.1, 0.12, 0.13],
          [0, 1.12, -7.85, 0.03, 0.035, 0.035],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.15, segs: 8, keys: [
          [0.62, 2.85, 1.33, 0.38, 0.4, 0.4], [0.73, 2.1, 1.2, 0.28, 0.31, 0.33], [0.75, 1.75, 1.15, 0.27, 0.3, 0.33], [0.76, 0.9, 1.26, 0.215, 0.23, 0.23],
          [0.76, 0.3, 1.34, 0.25, 0.25, 0.25], [0.76, 0.04, 1.36, 0.28, 0.04, 0.04],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.15, segs: 8, keys: [
          [0.6, 2.7, -1.7, 0.42, 0.55, 0.55], [0.74, 1.9, -1.52, 0.33, 0.4, 0.4], [0.76, 1.5, -1.45, 0.3, 0.34, 0.36], [0.78, 0.75, -1.64, 0.245, 0.26, 0.28],
          [0.79, 0.28, -1.6, 0.3, 0.3, 0.35], [0.8, 0.04, -1.52, 0.33, 0.04, 0.04],
        ] },
      ],
      paint(P, C) {
        cset(C, K.skin);
        cmix(C, K.skinDk, sstep(0.3, 0.9, P.ny) * 0.35);
        cmix(C, K.belly, sstep(-0.2, -0.7, P.ny) * 0.7);
        cmix(C, K.skinDk, sstep(0.55, 0.8, noise(P.x * 1.3, P.y * 1.3, P.z * 1.3)) * 0.35);
        cmul(C, 0.92 + 0.12 * noise(P.x * 9, P.y * 9, P.z * 9));
        C.ro = 0.85;
      },
      // the hatchling: paler, with darker blotches along the back
      babyPaint(P, C) {
        cset(C, hex(0x958B76));
        cmix(C, hex(0xB8AE98), sstep(-0.2, -0.7, P.ny) * 0.7);
        cmix(C, hex(0x6A6252), sstep(0.5, 0.75, noise(P.x * 3, P.y * 3, P.z * 3)) * sstep(0.0, 0.6, P.ny) * 0.5);
      },
      accent: [
        // the thumb claw on the inside of each front foot, three claws on each hind foot
        { kind: 'sphere', bone: 'fpawL', c: [xF - 0.25, 0.12, 1.61], r: 0.07, s: [0.6, 1.0, 1.4], ws: 6, hs: 4, mirror: true, col: 0x3E3830 },
        ...[-0.17, -0.06, 0.07].map((dx) => ({ kind: 'sphere', bone: 'hpawL', c: [xH + dx, 0.08, -1.11], r: 0.06, s: [0.7, 0.9, 1.4], ws: 6, hs: 4, mirror: true, col: 0x3E3830 })),
      ],
      accentRough: 0.6,
      eyes: [{ bone: 'head', p: [0.128, 7.324, 4.784], r: 0.03, dir: [0.86, 0.12, 0.5], iris: 0x5A4020, irisR: 0.92, pupilR: 0.42 }],
      mouth: [0, 7.008, 5.123],
      anim: {
        type: 'legged', walk: 1.3, trot: 2.2, run: 3.6, stride: 2.6, strideMax: 1.7, maxRate: 1.3,
        duty: [0.72, 0.64, 0.56], lift: [0.2, 0.22], flexF: 0.25, flexH: 0.35, splay: 0,
        // an amble: the lateral sequence walk of elephants at every speed
        gaits: { w: [0.25, 0.75, 0.0, 0.5], t: [0.25, 0.75, 0.0, 0.5], g: [0.25, 0.75, 0.0, 0.5] },
        bob: [0.03, 0.05, 0.08], pitchRun: 0.01, flexRun: 0.01, roll: 0.02,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0, 0, -1] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0, 0, 1] },
        ],
        spine: ['hips', 'chest'], wave: 0,
        // the neck sways a little with each step (neckSway) and swings down to the ground to eat
        neck: ['neck', 'neck2', 'neck3', 'neck4', 'head'], neckDist: [0.26, 0.24, 0.2, 0.16, 0.14], nod: 0.015, neckSway: 0.04, runNeck: 0.08, trotNeck: 0.03,
        chew: 0.03, chewRate: 3, eatY: 0.05, eatMax: 2.6, eatPitch: 0.04,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.06, tailWalk: 0.08,
        lookAmp: 0.5, breathe: 0.01,
        sleep: { style: 'fold', neck: [2.0, 2.05], tail: [1.0, 0.0], roll: 0, bend: 0.3 },
      },
      // the hatchling: a fifth of the size (then the game's 0.42), a big head and eyes, a short neck and tail, chunky legs
      baby: { head: 0.55, muzzle: 0.75, eye: 1.3, neck: [0.13, 0.21], body: [0.2, 0.2, 0.19], leg: [0.17, 0.24], tail: 0.13, rebind: true },
    };
  };

  // round 10: t. rex
  ids.push('trex');
  // T. REX (Tyrannosaurus rex as current science shows it): about 12 m long with the hips about 3.5 m up, the body held
  // level and balanced over the hips, a huge deep skull with forward-facing eyes under heavy brow bosses, lips over the
  // teeth (only the tips of the upper teeth show), tiny two-fingered arms, powerful legs on three big toes, a thick tail
  // held off the ground. It walks heavily with the head bobbing (two legs: anim.biped), eats with the head down by
  // tipping forward over the hips and sleeps lying down with the head on the ground. The hatchling is its own size
  // (size.baby): about 1 m long, long legs, big eyes, a short snout and downy fuzz (the model's fur shells, babies only).
  SPEC.trex = () => {
    const K = { skin: hex(0x75664C), top: hex(0x5C5440), belly: hex(0xB4A586), dk: hex(0x4A4232) };
    const xH = 0.6, xA = 0.45;
    return {
      size: { length: 11.9, height: 4.4, radius: 1.0, eyeHeight: 4.2, baby: { length: 2.1, height: 1.2, radius: 0.25, eyeHeight: 1.12 } },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'skin', tile: 0.4, amt: 0.2, bump: 0.5, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 3.45, 0.0],
        ['chest', 'hips', 0, 3.35, 1.5],
        ['neck', 'chest', 0, 3.6, 2.15],
        ['neck2', 'neck', 0, 3.85, 2.6],
        ['head', 'neck2', 0, 3.95, 3.05],
        ['tail1', 'hips', 0, 3.5, -1.0],
        ['tail2', 'tail1', 0, 3.3, -2.6],
        ['tail3', 'tail2', 0, 3.0, -4.2],
        ['tail4', 'tail3', 0, 2.7, -5.7],
        ['thighL', 'hips', xH - 0.05, 3.35, 0.05, 1],
        ['shinL', 'thighL', xH + 0.05, 2.05, 0.5, 1],
        ['hmetaL', 'shinL', xH + 0.02, 0.85, -0.12, 1],
        ['hpawL', 'hmetaL', xH, 0.06, 0.22, 1],
        ['armL', 'chest', xA, 2.75, 1.75, 1],
        ['foreL', 'armL', xA + 0.07, 2.42, 1.88, 1],
      ],
      fur: [
        { name: 'body', bones: ['tail2', 'tail1', 'hips', 'chest', 'neck'], blend: 0.4, segs: 16, keys: [
          [0, 3.3, -2.6, 0.3, 0.5, 0.45], [0, 3.35, -1.0, 0.55, 0.75, 0.6], [0, 3.15, 0.2, 0.75, 1.05, 0.72], [0, 3.0, 1.1, 0.72, 1.05, 0.74],
          [0, 3.25, 1.9, 0.55, 0.7, 0.6], [0, 3.6, 2.3, 0.42, 0.5, 0.48],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'head'], blend: 0.25, segs: 12, keys: [
          [0, 3.65, 2.2, 0.42, 0.48, 0.48], [0, 3.85, 2.65, 0.37, 0.42, 0.42], [0, 3.95, 3.0, 0.34, 0.4, 0.38],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap0: 2, cap1: 2, keys: [
          [0, 3.85, 3.05, 0.3, 0.4, 0.3], [0, 3.85, 3.35, 0.36, 0.48, 0.38], [0, 3.8, 3.7, 0.26, 0.4, 0.3], [0, 3.75, 4.1, 0.18, 0.34, 0.22],
          [0, 3.7, 4.45, 0.12, 0.28, 0.16],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2', 'tail3', 'tail4'], blend: 0.3, segs: 12, cap1: 2, keys: [
          [0, 3.3, -2.4, 0.32, 0.5, 0.46], [0, 3.0, -4.2, 0.2, 0.32, 0.3], [0, 2.7, -5.7, 0.12, 0.18, 0.17], [0, 2.42, -7.3, 0.02, 0.03, 0.03],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.2, segs: 8, keys: [
          [0.5, 3.1, 0.1, 0.4, 0.6, 0.6], [0.62, 2.3, 0.4, 0.35, 0.4, 0.4], [0.65, 1.6, 0.2, 0.22, 0.28, 0.25], [0.62, 0.85, -0.12, 0.15, 0.15, 0.15],
          [0.6, 0.12, 0.22, 0.13, 0.12, 0.14], [0.6, 0.1, 0.75, 0.08, 0.08, 0.08],
        ] },
        { name: 'arm', mirror: true, bones: ['chest', 'armL', 'foreL'], blend: 0.06, segs: 6, cap1: 2, keys: [
          [0.42, 2.8, 1.72, 0.12, 0.12, 0.12], [0.52, 2.42, 1.88, 0.08, 0.08, 0.08], [0.5, 2.3, 2.12, 0.05, 0.05, 0.05],
        ] },
      ],
      paint(P, C) {
        cset(C, K.skin);
        cmix(C, K.top, sstep(0.3, 0.9, P.ny) * 0.5);
        cmix(C, K.belly, sstep(-0.2, -0.7, P.ny) * 0.75);
        cmix(C, K.dk, sstep(0.55, 0.8, noise(P.x * 1.5, P.y * 1.5, P.z * 1.5)) * 0.3);
        cmul(C, 0.92 + 0.12 * noise(P.x * 9, P.y * 9, P.z * 9));
        C.ro = 0.85;
      },
      // the hatchling: gray-brown down with darker stripes over the back
      babyPaint(P, C) {
        cset(C, hex(0x8A7C66));
        cmix(C, hex(0xC2B49A), sstep(-0.2, -0.7, P.ny) * 0.7);
        cmix(C, hex(0x54493A), sstep(0.55, 0.8, Math.sin(P.z * 4) * 0.5 + 0.5) * sstep(0.1, 0.6, P.ny) * 0.5);
      },
      eyes: [{ bone: 'head', p: [0.3, 4.075, 3.398], r: 0.045, dir: [0.55, 0.15, 0.82], iris: 0xB8862A, irisR: 0.92, pupilR: 0.45 }],
      mouth: [0, 3.58, 4.38],
      anim: {
        type: 'legged', biped: true, walk: 1.6, trot: 3.0, run: 4.5, stride: 3.6, strideMax: 1.5, maxRate: 1.1,
        duty: [0.66, 0.58, 0.52], lift: [0.25, 0.3], flexF: 0.3, flexH: 0.5, splay: 0,
        // two legs, alternating at every speed (a walk, then a longer faster stride, never a leap)
        gaits: { w: [0, 0, 0.0, 0.5], t: [0, 0, 0.0, 0.5], g: [0, 0, 0.0, 0.5] },
        bob: [0.05, 0.07, 0.09], pitchRun: 0.02, flexRun: 0.01, roll: 0.03,
        legs: [{ n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0, 0, 1] }],
        spine: ['hips', 'chest'], wave: 0,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.35, 0.35, 0.3], nod: 0.06, runNeck: 0.05, trotNeck: 0.03,
        // eating: it tips forward over the hips and bends its knees to bring its head down
        chew: 0.04, chewRate: 3, eatY: 0.05, eatMax: 2.6, eatPitch: 0.4, eatDrop: 0.7,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.05, tailWalk: 0.06,
        lookAmp: 0.45, breathe: 0.01,
        sleep: { style: 'fold', neck: [0.3, 1.0], tail: [0.6, 0.06], roll: 0, bend: 0.2 },
      },
      // the hatchling: a fifth of the size (then the game's 0.42), long legs, a big head with big eyes and a short snout
      baby: { head: 0.32, muzzle: 0.55, eye: 1.7, neck: [0.18, 0.2], body: [0.17, 0.17, 0.16], leg: [0.27, 0.19], tail: 0.17, rebind: true, tagK: 0.3,
        // the tiny arms keep the body's scale (as legs they would also count in how far the baby skeleton drops)
        roles: { armL: 'arm', armR: 'arm', foreL: 'arm', foreR: 'arm' } },
    };
  };

  // round 10: giraffe
  ids.push('giraffe');
  // GIRAFFE (a reticulated giraffe): the head about 5 m up, high shoulders with the back sloping down to the rump, a long
  // neck with a short mane, two hair-tufted ossicones, very long legs on cloven hooves, a long tail with a black tuft;
  // crisp liver-red polygon patches parted by thin white lines. It paces (both legs on one side together) with the neck
  // bobbing and gallops with a rocking motion, splays its front legs and lowers its neck to eat from the ground and lies
  // down to sleep with the neck curled back. The calf (no egg) is about 1.8 m tall with long wobbly legs, a shorter
  // neck, a bigger head and eyes and paler patches.
  SPEC.giraffe = () => {
    const K = { patch: hex(0x7E3A1C), line: hex(0xF0E6D4), leg: hex(0xE8DCC4), face: hex(0xC4925E), dk: hex(0x1E1A16) };
    const xF = 0.3, xH = 0.3;
    return {
      size: { length: 3.9, height: 5.0, radius: 0.55, eyeHeight: 4.75 },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'fur', tile: 0.2, amt: 0.08, bump: 0.2, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 2.5, -0.85],
        ['chest', 'hips', 0, 2.75, 0.5],
        ['neck', 'chest', 0, 3.0, 0.9],
        ['neck2', 'neck', 0, 3.55, 1.25],
        ['neck3', 'neck2', 0, 4.05, 1.55],
        ['neck4', 'neck3', 0, 4.45, 1.8],
        ['head', 'neck4', 0, 4.72, 1.95],
        ['earL', 'head', 0.1, 4.86, 1.95, 1],
        ['tail1', 'hips', 0, 2.6, -1.3],
        ['tail2', 'tail1', 0, 2.1, -1.42],
        ['tail3', 'tail2', 0, 1.55, -1.47],
        ['thighL', 'hips', xH, 2.35, -0.85, 1],
        ['shinL', 'thighL', xH + 0.03, 1.8, -0.55, 1],
        ['hmetaL', 'shinL', xH, 1.05, -1.02, 1],
        ['hpawL', 'hmetaL', xH, 0.22, -0.92, 1],
        ['armL', 'chest', xF, 2.45, 0.7, 1],
        ['foreL', 'armL', xF, 1.85, 0.5, 1],
        ['fmetaL', 'foreL', xF, 1.0, 0.55, 1],
        ['fpawL', 'fmetaL', xF, 0.22, 0.6, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck'], blend: 0.3, segs: 14, cap0: 2, keys: [
          [0, 2.35, -1.3, 0.22, 0.26, 0.22], [0, 2.35, -0.85, 0.38, 0.42, 0.45], [0, 2.4, -0.1, 0.39, 0.5, 0.52], [0, 2.5, 0.55, 0.35, 0.6, 0.6],
          [0, 2.7, 0.9, 0.28, 0.45, 0.4],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'neck3', 'neck4', 'head'], blend: 0.2, segs: 14, keys: [
          [0, 2.85, 0.7, 0.33, 0.42, 0.4], [0, 3.55, 1.25, 0.22, 0.26, 0.3], [0, 4.05, 1.55, 0.17, 0.2, 0.24], [0, 4.45, 1.8, 0.135, 0.16, 0.19],
          [0, 4.75, 1.95, 0.11, 0.13, 0.15],
        ] },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 4.8, 1.95, 0.11, 0.12, 0.12], [0, 4.72, 2.1, 0.13, 0.15, 0.13], [0, 4.6, 2.3, 0.085, 0.1, 0.1], [0, 4.5, 2.47, 0.08, 0.08, 0.08],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2', 'tail3'], blend: 0.05, segs: 8, cap1: 2, keys: [
          [0, 2.6, -1.28, 0.05, 0.05, 0.05], [0, 2.1, -1.42, 0.035, 0.035, 0.035], [0, 1.4, -1.47, 0.025, 0.025, 0.025], [0, 0.95, -1.48, 0.06, 0.06, 0.06],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.08, segs: 8, keys: [
          [0.3, 2.4, 0.68, 0.17, 0.2, 0.2], [0.3, 1.85, 0.5, 0.1, 0.13, 0.13], [0.3, 1.4, 0.52, 0.075, 0.09, 0.09], [0.3, 1.0, 0.55, 0.065, 0.08, 0.08],
          [0.3, 0.6, 0.57, 0.045, 0.05, 0.05], [0.3, 0.12, 0.63, 0.05, 0.05, 0.05], [0.3, 0.03, 0.66, 0.08, 0.03, 0.03],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.08, segs: 8, keys: [
          [0.3, 2.3, -0.85, 0.2, 0.28, 0.3], [0.33, 1.8, -0.6, 0.12, 0.17, 0.17], [0.32, 1.45, -0.8, 0.09, 0.12, 0.12], [0.3, 1.07, -1.0, 0.065, 0.08, 0.08],
          [0.3, 0.65, -0.96, 0.045, 0.05, 0.05], [0.3, 0.12, -0.88, 0.05, 0.05, 0.05], [0.3, 0.03, -0.82, 0.08, 0.03, 0.03],
        ] },
      ],
      paint(P, C) {
        // patches parted by white lines (a cell pattern), plain cream legs below the knees, a tan face
        const d = cells(P.x * 5 + 2.1, P.y * 5, P.z * 5);
        cset(C, K.patch);
        cmix(C, K.line, sstep(0.12, 0.06, d));
        if (P.y < 1.1) cmix(C, K.leg, sstep(1.1, 0.8, P.y));
        if (P.part === 'head') cmix(C, K.face, 0.5);
        if (P.part === 'tail' && P.y < 1.2) cset(C, K.dk);
        C.ro = 0.85;
      },
      babyPaint(P, C) {
        const d = cells(P.x * 5 + 2.1, P.y * 5, P.z * 5);
        cset(C, hex(0xB06A3A));
        cmix(C, K.line, sstep(0.18, 0.1, d));
        if (P.y < 1.1) cmix(C, K.leg, sstep(1.1, 0.8, P.y));
      },
      accent: [
        // ossicones with black tufts
        ...[0.065].map((x) => ({ kind: 'tube', bone: 'head', pts: [[x, 4.86, 1.96], [x + 0.02, 5.0, 1.92]], radii: [0.035, 0.03], segs: 5, mirror: true, col: 0xA87A4E, capEnd: true })),
        { kind: 'sphere', bone: 'head', c: [0.087, 5.01, 1.92], r: 0.04, ws: 6, hs: 4, mirror: true, col: 0x1E1A16 },
      ],
      accentRough: 0.8,
      eyes: [{ bone: 'head', p: [0.12, 4.812, 2.055], r: 0.03, dir: [0.88, 0.05, 0.47], iris: 0x2A1A10, irisR: 0.95, pupil: 'h', pupilR: 0.45 }],
      mouth: [0, 4.38, 2.5],
      anim: {
        type: 'legged', walk: 1.4, trot: 2.8, run: 7.0, stride: 2.6, strideMax: 2.4, maxRate: 2.0,
        duty: [0.66, 0.6, 0.4], lift: [0.2, 0.18], flexF: 0.9, flexH: 0.8, splay: 0,
        // the walk is a pace (both legs on one side together); the gallop rocks, hind legs first
        gaits: { w: [0.0, 0.5, 0.06, 0.56], t: [0.0, 0.5, 0.06, 0.56], g: [0.55, 0.65, 0.0, 0.1] },
        bob: [0.02, 0.03, 0.08], pitchRun: 0.06, flexRun: 0.03, roll: 0.02,
        spine: ['hips', 'chest'], wave: 0,
        neck: ['neck', 'neck2', 'neck3', 'neck4', 'head'], neckDist: [0.28, 0.26, 0.2, 0.14, 0.12], nod: 0.06, runNeck: 0.3, trotNeck: 0.08,
        // eating from the ground: the front legs splay out and the neck swings down
        eatSplay: [0.3, 0.1], eatPitch: 0.12, eatMax: 2.6, eatY: 0.03, eatDrop: 0.15, chew: 0.03, chewRate: 3,
        ears: ['earL', 'earR'],
        tail: ['tail1', 'tail2', 'tail3'], tailSway: 0.15, tailWalk: 0.1,
        lookAmp: 0.5, breathe: 0.006,
        sleep: { style: 'fold', neck: [3.0, 1.5], tail: [0.4, 0.1], roll: 0, bend: 0.2 },
      },
      // the calf: long legs, a shorter neck, a bigger head with bigger eyes
      baby: { head: 1.35, muzzle: 0.85, eye: 1.25, ear: 1.1, neck: [0.6, 0.8], body: [0.72, 0.72, 0.66], leg: [0.95, 0.72], tail: 0.6 },
    };
  };

  // ===== round 10: polar bear =====
  ids.push('polarbear');
  SPEC.polarbear = () => {
    const xF = 0.26, xH = 0.26;
    const K = { coat: hex(0xEAE2CC), shade: hex(0xD6CBAE), belly: hex(0xDDD2B6), black: hex(0x141210), pad: hex(0x1E1A18) };
    return {
      size: { length: 2.45, height: 1.38, radius: 0.36, eyeHeight: 1.05 },
      tex: [256, 512], rough: 0.9,
      detail: { kind: 'fur', tile: 0.05, amt: 0.2, bump: 0.35, sheen: 0.3 },
      shell: { parts: ['body', 'head', 'hleg', 'fleg'], len: 0.06, n: 4, lean: 1.1, babyLen: 1.4 },
      bones: [
        ['hips', null, 0, 1.05, -0.45],
        ['rump', 'hips', 0, 1.08, -0.78],
        ['chest', 'hips', 0, 0.98, 0.3],
        ['neck', 'chest', 0, 1.0, 0.55],
        ['neck2', 'neck', 0, 0.98, 0.72],
        ['head', 'neck2', 0, 0.97, 0.84],
        ['tail1', 'rump', 0, 1.08, -1.13],
        ['tail2', 'tail1', 0, 1.02, -1.21],
        ['thighL', 'rump', xH, 1.0, -0.8, 1],
        ['shinL', 'thighL', xH, 0.56, -0.62, 1],
        ['hmetaL', 'shinL', xH, 0.12, -0.88, 1],
        ['hpawL', 'hmetaL', xH, 0.05, -0.62, 1],
        ['armL', 'chest', xF, 0.92, 0.45, 1],
        ['foreL', 'armL', xF, 0.56, 0.34, 1],
        ['fmetaL', 'foreL', xF, 0.15, 0.42, 1],
        ['fpawL', 'fmetaL', xF, 0.05, 0.5, 1],
        ['earL', 'head', 0.1, 1.1, 0.84, 1],
      ],
      fur: [
        // a long, deep body, the rump higher than the shoulders, a long neck carried low
        { name: 'body', bones: ['rump', 'hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.12, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 1.1, -1.15, 0.12, 0.1, 0.12],
          [0, 1.04, -1.02, 0.27, 0.3, 0.34],
          [0, 1.0, -0.78, 0.33, 0.38, 0.42],
          [0, 0.95, -0.45, 0.33, 0.39, 0.4],
          [0, 0.92, -0.1, 0.35, 0.39, 0.38],
          [0, 0.91, 0.25, 0.33, 0.39, 0.36],
          [0, 0.95, 0.48, 0.25, 0.3, 0.27],
          [0, 0.99, 0.63, 0.19, 0.22, 0.21],
          [0, 0.98, 0.76, 0.15, 0.17, 0.17],
        ] },
        // a long narrow head with a Roman nose and a long muzzle
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 3, capLen1: 0.5, keys: [
          [0, 0.98, 0.78, 0.11, 0.1, 0.13],
          [0, 0.98, 0.86, 0.13, 0.12, 0.15],
          [0, 0.95, 0.98, 0.11, 0.09, 0.13],
          [0, 0.91, 1.08, 0.075, 0.07, 0.1],
          [0, 0.88, 1.17, 0.06, 0.055, 0.075],
          [0, 0.86, 1.23, 0.045, 0.04, 0.05],
        ] },
        { name: 'tail', bones: ['rump', 'tail1', 'tail2'], blend: 0.05, segs: 8, cap1: 2, keys: [
          [0, 1.09, -1.12, 0.06, 0.06, 0.06],
          [0, 1.03, -1.21, 0.05, 0.05, 0.05],
          [0, 0.95, -1.27, 0.03, 0.03, 0.03],
        ] },
        { name: 'hleg', mirror: true, bones: ['rump', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.08, segs: 10, cap1: 2, keys: [
          [xH - 0.06, 1.05, -0.8, 0.2, 0.24, 0.26],
          [xH, 0.8, -0.68, 0.17, 0.2, 0.22],
          [xH, 0.57, -0.62, 0.13, 0.15, 0.16],
          [xH, 0.32, -0.78, 0.1, 0.1, 0.12],
          [xH, 0.12, -0.88, 0.09, 0.08, 0.1],
          [xH, 0.06, -0.72, 0.12, 0.06, 0.06],
          [xH, 0.05, -0.55, 0.12, 0.05, 0.05],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.08, segs: 10, cap1: 2, keys: [
          [xF - 0.05, 0.95, 0.45, 0.15, 0.17, 0.17],
          [xF, 0.72, 0.38, 0.13, 0.15, 0.15],
          [xF, 0.5, 0.36, 0.11, 0.11, 0.12],
          [xF, 0.3, 0.4, 0.095, 0.09, 0.1],
          [xF, 0.13, 0.43, 0.095, 0.085, 0.09],
          [xF, 0.06, 0.52, 0.13, 0.06, 0.06],
          [xF, 0.05, 0.62, 0.12, 0.05, 0.05],
        ] },
        // small round ears
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 3, cap1: 2, capLen1: 0.8, keys: [
          [0.095, 1.09, 0.84, 0.035, 0.02, 0.02],
          [0.115, 1.13, 0.83, 0.03, 0.015, 0.015],
        ] },
      ],
      accent: [{ kind: 'sphere', bone: 'head', c: [0, 0.875, 1.245], r: 0.032, s: [1.2, 0.85, 0.7], col: 0x141210 }],
      accentRough: 0.35,
      eyes: [{ bone: 'head', p: [0.068, 1.02, 1.0], r: 0.016, dir: [0.55, 0.1, 0.83], iris: 0x1C120C, irisR: 0.95, pupilR: 0.55, lidCol: 0x161210 }],
      mouth: [0, 0.83, 1.17],
      paint(P, C) {
        cset(C, K.coat);
        cmix(C, K.shade, sstep(-0.2, -0.8, P.ny) * 0.5);
        if (P.part === 'hleg' || P.part === 'fleg') cmix(C, K.pad, sstep(-0.6, -0.9, P.ny) * sstep(0.05, 0.03, P.y));
        if (P.part === 'head') cmix(C, K.black, sstep(1.21, 1.235, P.z) * 0.8);
        cmul(C, 0.95 + 0.08 * grain(P, 60, 20));
        C.ro = 0.9;
        C.fl = P.part === 'ear' ? 0.3 : P.part === 'head' ? 0.5 : 1;
      },
      // cubs: a whiter, fluffier coat
      babyPaint(P, C) { cmix(C, hex(0xF2EDE0), 0.5); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
      baby: { head: 1.55, muzzle: 0.45, eye: 1.15, ear: 1.2, neck: [0.55, 1.2], body: [1.18, 1.15, 0.72], leg: [0.6, 1.3], tail: 0.6 },
      modelSpec: { baby: { eye: 1.05 } },
      anim: {
        type: 'legged', walk: 1.3, trot: 3.2, run: 7.5, stride: 1.25, strideMax: 2.4, maxRate: 3.2,
        duty: [0.66, 0.5, 0.34], lift: [0.12, 0.1], flexF: 1.2, flexH: 0.8,
        // a rolling walk; a lope and a rotary gallop
        gaits: { w: [0.25, 0.75, 0.0, 0.5], t: [0.5, 1.0, 0.0, 0.5], g: [0.55, 0.45, 0.0, 0.1] },
        bob: [0.012, 0.03, 0.07], pitchRun: 0.08, flexRun: 0.16, rumpFlex: 0.7, roll: 0.06,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], nod: 0.05, runNeck: 0.16, trotNeck: 0.06, lookAmp: 0.6,
        eatPitch: 0.12, eatDrop: 0.05, eatElev: [-45, -70, -95], chestEat: 0.08, chew: 0.05, chewRate: 6,
        tail: ['tail1', 'tail2'], tailIdle: [-0.2, -0.1], tailSway: 0.04, tailWalk: 0.04, wag: 0.1,
        ears: ['earL', 'earR'], earBack: 0.3, breathe: 0.008,
        // swims low: the head and the back above the water, paddling with the front legs, the hind legs trailing
        floatDepth: 1.12, swimHead: -0.25, swimPitch: -0.04, paddleR: 0.3, paddle: 1.0, swimTrail: [0.62, -0.45, -0.2],
        // asleep sprawled flat on its belly, the head on its front paws
        sleep: { style: 'flat', neck: [0.25, 0.55], tail: [0.2, 0.0] },
        sit: { idle: 9, pitch: 0.6, drop: 0.5, rump: 0.45, chest: 0.12, front: [0.1, 0.0], hind: [0.25, 0.08, 0.0], neck: [0.05, 0.05, 0.0], tail: [0.4, 0.1], tailYaw: [0.0, 0.0] },
      },
    };
  };

  // ===== round 10: snow leopard =====
  // Big cats on the house cat (tools/blender/bigcat.py): the cat's spec scaled by k, every length in it (bones, lofts,
  // eyes, accents, sizes, strides, foot lift, bob); a breed then moves its own parts (the snow leopard's long tail)
  const bigCat = (k) => {
    const s = SPEC.cat(), sc3 = (a) => a.map((v) => v * k);
    for (const b of s.bones) for (let i = 2; i < 5; i++) b[i] *= k;
    for (const fp of s.fur) fp.keys = fp.keys.map((key) => key.map((v, i) => (i < 6 ? v * k : v)));
    for (const a of s.accent) { if (a.c) a.c = sc3(a.c); if (a.r) a.r *= k; if (a.pts) a.pts = a.pts.map(sc3); if (a.radii) a.radii = sc3(a.radii); }
    for (const e of s.eyes) { e.p = sc3(e.p); e.r *= k; }
    s.mouth = sc3(s.mouth);
    for (const n in s.size) s.size[n] *= k;
    s.shell.len *= k; s.detail.tile *= k;
    const A = s.anim;
    A.floatDepth = 0.17;   // (round 17: the house cat's float before it went lower; the ocelot keeps it)
    for (const n of ['stride', 'floatDepth', 'eatY', 'eatDrop']) if (A[n] != null) A[n] *= k;
    A.lift = sc3(A.lift); A.bob = sc3(A.bob);
    return s;
  };
  // round 17: the big cats that learned to swim swim like the tiger: low in the water with the head held up, paddling
  // with all four legs (the tiger's numbers, for a big cat scaled by k)
  const bigCatSwim = (k) => ({ floatDepth: 0.23 * k, swimHead: -0.3, swimPitch: -0.04, paddle: 1.0 });
  ids.push('snowleopard');
  SPEC.snowleopard = () => {
    const k = 2.5, s = bigCat(k);
    // the long thick tail, carried low and curling up at the tip (cat units, as in snowleopard.py)
    const TB = [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.16, -0.3], ['tail3', 'tail2', 0.1, -0.43], ['tail4', 'tail3', 0.077, -0.53]];
    s.bones = s.bones.filter((b) => b[0].indexOf('tail') !== 0).concat(TB.map((t) => [t[0], t[1], 0, t[2] * k, t[3] * k]));
    s.size.length = 0.9 * k;   // nose to tail tip
    const tl = s.fur.find((fp) => fp.name === 'tail');
    tl.bones = ['rump', 'tail1', 'tail2', 'tail3', 'tail4'];
    tl.keys = [[0.207, -0.18, 0.019], [0.19, -0.24, 0.022], [0.148, -0.325, 0.023], [0.1, -0.43, 0.022], [0.077, -0.53, 0.02], [0.103, -0.598, 0.012]]
      .map((q) => [0, q[0] * k, q[1] * k, q[2] * k, q[2] * k, q[2] * k]);
    const K = { side: hex(0xB4AC9A), back: hex(0x8E877A), white: hex(0xE2DED4), spot: hex(0x24201C) };
    s.paint = (P, C) => {
      cset(C, K.side); cmix(C, K.back, sstep(0.3, 0.9, P.ny) * 0.6); cmix(C, K.white, sstep(-0.2, -0.7, P.ny) * 0.85);
      cmix(C, K.spot, sstep(0.62, 0.7, noise(P.x * 40, P.y * 40, P.z * 40)) * 0.85);
      C.ro = 0.86; C.fl = 1;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0x9C9488), 0.3); C.fl = 1; };
    s.eyes[0].iris = 0xC8D0AE; s.eyes[0].pupil = 'round'; s.eyes[0].pupilR = 0.36;
    s.accent[0].col = 0xA88078;
    s.shell.len = 0.032 * k;
    // big paws and a cub's big head
    s.baby = Object.assign({}, s.baby, { head: 1.6, ear: 1.15, leg: [0.7, 1.28], tail: 0.6 });
    s.modelSpec = { baby: { eye: 1.04, fluff: 0, leg: [0.7, 1.04], body: [1.12, 1.12, 0.74] } };
    const A = s.anim;
    Object.assign(A, {
      walk: 1.0, trot: 2.4, run: 8.0, maxRate: 4.2,
      // a low prowl: the head carried low
      nod: 0.03, trotNeck: 0.1, runNeck: 0.2,
      ...bigCatSwim(k),   // round 17
      tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailIdle: [0.0, 0.05, 0.15, 0.3], tailRun: [0.35, 0.05, -0.1, -0.15],
      tailWalk: 0.05, tailSway: 0.08, tailFlick: 0.12, wag: 0.1,
      climb: Object.assign({}, A.climb, { tail: [-0.3, -0.05, 0, 0] }),
      // asleep curled up, the tail wrapped round over its nose
      sleep: Object.assign({}, A.sleep, { tail: [3.4, 0.05] }),
      sit: Object.assign({}, A.sit, { tail: [0.9, 0.2, 0.1, 0.05], tailYaw: [0.5, 0.8, 0.8, 0.8], wrap: [1.2, 2.3, 3.0, 3.5], wrapY: [0.1, 0.0, -0.02, -0.02] }),
    });
    delete A.tailWalkLift;
    return s;
  };

  // ===== round 10: saber-toothed cat =====
  // Smilodon fatalis on the big-cat scaler (tools/blender/smilodon.py, KS 3.8): the cat's skeleton with a bobtail
  ids.push('smilodon');
  SPEC.smilodon = () => {
    const k = 3.8, s = bigCat(k);
    // the bobtail (cat units, as in smilodon.py)
    const TB = [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.19, -0.235]];
    s.bones = s.bones.filter((b) => b[0].indexOf('tail') !== 0).concat(TB.map((t) => [t[0], t[1], 0, t[2] * k, t[3] * k]));
    s.size.length = 0.58 * k;   // nose to the tip of the bobtail
    const tl = s.fur.find((fp) => fp.name === 'tail');
    tl.bones = ['rump', 'tail1', 'tail2'];
    tl.keys = [[0.207, -0.18, 0.017], [0.2, -0.21, 0.016], [0.185, -0.25, 0.012], [0.172, -0.276, 0.007]]
      .map((q) => [0, q[0] * k, q[1] * k, q[2] * k, q[2] * k, q[2] * k]);
    // the fallback lofts: a heavier body and thick forelegs
    for (const fp of s.fur) if (fp.name === 'body' || fp.name === 'fleg') fp.keys = fp.keys.map((q) => [q[0], q[1], q[2], q[3] * 1.2, q[4] * 1.2, q[5] * 1.2]);
    const K = { ground: hex(0xB08A5A), back: hex(0x8C6A44), white: hex(0xE6DAC2), spot: hex(0x7C5A38) };
    s.paint = (P, C) => {
      cset(C, K.ground); cmix(C, K.back, sstep(0.3, 0.9, P.ny) * 0.5); cmix(C, K.white, sstep(-0.2, -0.7, P.ny) * 0.7);
      cmix(C, K.spot, sstep(0.6, 0.7, noise(P.x * 30, P.y * 30, P.z * 30)) * 0.3);
      C.ro = 0.86; C.fl = 0.5;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0xA48A68), 0.3); C.fl = 1; };
    Object.assign(s.eyes[0], { iris: 0xC69A40, pupil: 'round', pupilR: 0.36, r: s.eyes[0].r * 0.8 });
    // the nose and whiskers; the sabers as two ivory tubes
    s.accent[0].col = 0x6E4640;
    s.accent.push({ kind: 'tube', bone: 'head', mirror: true, segs: 4, col: 0xE8DEC4,
      pts: [[0.0158, 0.2675, 0.2648], [0.0164, 0.2417, 0.2607], [0.017, 0.2178, 0.2525]].map((q) => q.map((v) => v * k)), radii: [0.004 * k, 0.0032 * k, 0.001 * k] });
    s.shell.len = 0.009 * k;
    // a kitten: big paws, a big head
    s.baby = Object.assign({}, s.baby, { head: 1.55, ear: 1.15, leg: [0.72, 1.3], tail: 0.6 });
    // (round 16b: muzzle: a kitten's shorter than the new sculpt's long jaw)
    s.modelSpec = { baby: { eye: 1.04, fluff: 0, leg: [0.72, 1.04], body: [1.1, 1.1, 0.76], muzzle: 0.8 } };
    const A = s.anim;
    Object.assign(A, {
      // a heavy walk, a short charge
      walk: 1.1, trot: 2.6, run: 7.5, maxRate: 3.6, roll: 0.03, nod: 0.03, trotNeck: 0.08, runNeck: 0.18,
      ...bigCatSwim(k),   // round 17
      tail: ['tail1', 'tail2'], tailIdle: [-0.25, -0.1], tailRun: [0.15, 0.0], tailWalk: 0.04, tailSway: 0.05, tailFlick: 0.12, wag: 0.05,
      climb: Object.assign({}, A.climb, { tail: [-0.2, 0.0] }),
      // lies down like a big cat, the head up a little or laid on the paws
      sleep: { style: 'flat', neck: [0.3, 0.45], tail: [0.4, 0.0] },
      sit: Object.assign({}, A.sit, { tail: [0.6, 0.2], tailYaw: [0.3, 0.3], wrap: [0.5, 0.5], wrapY: [0.0, 0.0] }),
    });
    delete A.tailWalkLift;
    return s;
  };

  // ---------- round 10: fruit bat ----------
  ids.push('bat');

  // ===== BAT (fruit bat, a flying fox) =====
  // Built level in its flight pose (the bird animator flies it): a fox-like head with big dark eyes and small ears, a
  // golden ruff over the neck and shoulders, a dark body, short hind legs with hooked claws, and on each side the arm
  // (wing, wfore, whand) with four finger bones at the wrist (f0 to f3: the 2nd to 5th fingers), spread in flight and
  // folded back along the forearm at rest. The sculpted model's wing membranes are skinned to the arm, fingers, body
  // and legs, so they stretch and fold with them. It shuffles on its wrists and feet on the ground (anim.crawl) and
  // sleeps hanging upside down by its feet, wrapped in its wings (anim.hang).
  const BAT = {
    sh: [0.026, 0.112, 0.052], arm: [0.11, 0.17, 0.012],
    // fingers from the wrist: [yaw in flight (deg, 0 straight out, 90 straight back), yaw folded (deg), length]
    // (round 16b: folded they lie back along the forearm, toward the elbow, not fanned out below it)
    fingers: [[-8, 82, 0.12], [2, 86, 0.27], [36, 89, 0.22], [68, 92, 0.2]],
    // (round 16b: folded, the fingers shrink toward the wrist in the wing plane, as a real bat's finger joints fold the
    // long phalanges back, so the folded hand ends by the elbow and does not stick out past the rump as a blade;
    // hanging asleep they shrink less and fan out a little (hang: their folded yaws then), so the wings wrap the body)
    fscl: { fold: 0.56, hang: 0.85, hangYaw: [58, 64, 70, 76] },
    fold: { hum: 80, elb: -165, wri: 168 },
    // the arm wing's own bones (f4 to f9, like a bird's tertials and secondaries) along the humerus and the forearm:
    // pointing back in flight, they turn back along the arm as it folds, so the membrane folds flat with it
    plag: [{ parent: 'wingL', n: 2, at: [0.4, 0.9], spread: [95, 92], fold: [40, 40] }, { parent: 'wforeL', n: 4, at: [0.15, 0.9], spread: [90, 80], fold: [40, 50] }],
  };
  SPEC.bat = () => {
    const xL = 0.032;
    const K = {
      body: hex(0x2A1E18), bodyDk: hex(0x1A1210), ruff: hex(0xB07A3C), ruffLt: hex(0xC8964E), head: hex(0x3A2A20), muzzle: hex(0x241A16),
      wing: hex(0x221A16), wingLt: hex(0x3A2C24), foot: hex(0x2A2220), claw: hex(0x14100E),
    };
    const W = birdWing({
      sh: BAT.sh, arm: BAT.arm, fold: BAT.fold, spread: { roll: 3, yaw: 0, pitch: 0 },
      folded: { roll: -78, yaw: 0, pitch: 34 }, foldedPos: [0.03, -0.012, 0.0],
      flap: { amp: 52, rate: 2.3, upFold: 0.45, twist: 6, glide: 3 },
      sets: [...BAT.fingers.map((f) => ({ parent: 'whandL', n: 1, at: [0, 0], spread: [f[0], f[0]], fold: [f[1], f[1]], blades: [] })),
        ...BAT.plag.map((p) => Object.assign({ blades: [] }, p))],
    });
    // the arm wing's bones shrink across the wing as it folds (its membrane gathers in, as a real one pleats)
    W.wing.shrink = true;
    for (let i = BAT.fingers.length; i < W.wing.fb.length; i++) W.wing.fb[i].sc = 0.25;
    // round 16b: the fingers' turn when hanging, relative to the hand (as fb[i].d)
    W.wing.fscl = Object.assign({ n: BAT.fingers.length, hd: BAT.fingers.map((f, i) => (BAT.fscl.hangYaw[i] - (BAT.fold.hum + BAT.fold.elb + BAT.fold.wri) - f[0]) * DEG) }, BAT.fscl);
    const [sx, sy, sz] = BAT.sh, el = sx + BAT.arm[0], wr = el + BAT.arm[1];
    // the procedural body's membranes: flat lofts on the forearm and the hand (the sculpted model has real ones)
    const fT = (i, s) => { const f = BAT.fingers[i], a = f[0] * DEG; return [wr + Math.cos(a) * f[2] * s, sy, sz - Math.sin(a) * f[2] * s]; };
    return {
      size: { length: 0.3, height: 0.15, radius: 0.05, eyeHeight: 0.13 },
      tex: [256, 256], rough: 0.9,
      detail: { kind: 'fur', tile: 0.01, amt: 0.14, bump: 0.25, sheen: 0.2 },
      shell: { parts: ['body', 'head'], len: 0.008, n: 4, lean: 0.8, babyLen: 1.4 },
      bones: [
        ['hips', null, 0, 0.1, -0.02],
        ['neck', 'hips', 0, 0.108, 0.06],
        ['head', 'neck', 0, 0.118, 0.098],
        ['thighL', 'hips', xL, 0.09, -0.085, 1],
        ['shinL', 'thighL', xL + 0.016, 0.058, -0.1, 1],
        ['hmetaL', 'shinL', xL + 0.02, 0.022, -0.092, 1],
        ['hpawL', 'hmetaL', xL + 0.02, 0.006, -0.078, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['hips', 'neck', 'head'], blend: 0.02, segs: 12, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.098, -0.105, 0.012, 0.012, 0.012],
          [0, 0.1, -0.08, 0.034, 0.03, 0.028],
          [0, 0.102, -0.03, 0.044, 0.036, 0.034],
          [0, 0.106, 0.02, 0.046, 0.038, 0.036],
          [0, 0.11, 0.06, 0.036, 0.034, 0.032],
          [0, 0.116, 0.09, 0.026, 0.026, 0.024],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap1: 3, capLen1: 0.6, keys: [
          [0, 0.122, 0.085, 0.022, 0.022, 0.02],
          [0, 0.126, 0.105, 0.024, 0.024, 0.02],
          [0, 0.124, 0.125, 0.019, 0.018, 0.016],
          [0, 0.118, 0.145, 0.012, 0.011, 0.011],
          [0, 0.114, 0.165, 0.007, 0.007, 0.007],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.008, segs: 8, cap1: 2, keys: [
          [xL, 0.088, -0.085, 0.012, 0.012, 0.012],
          [xL + 0.016, 0.058, -0.1, 0.007, 0.007, 0.007],
          [xL + 0.02, 0.022, -0.092, 0.005, 0.005, 0.005],
          [xL + 0.02, 0.006, -0.075, 0.007, 0.003, 0.003],
        ] },
        { name: 'arm', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.01, segs: 8, cap1: 2, keys: [
          [sx, sy, sz, 0.014, 0.012, 0.012],
          [el, sy, sz, 0.009, 0.008, 0.008],
          [wr, sy, sz, 0.006, 0.005, 0.005],
        ] },
        { name: 'ear', mirror: true, bones: ['head'], segs: 6, cap1: 2, capLen1: 0.8, keys: [
          [0.017, 0.136, 0.1, 0.006, 0.002, 0.002],
          [0.021, 0.148, 0.098, 0.004, 0.0015, 0.0015],
          [0.023, 0.156, 0.096, 0.0015, 0.001, 0.001],
        ] },
      ],
      accent: [
        { kind: 'sphere', bone: 'head', c: [0, 0.116, 0.168], r: 0.005, s: [1.1, 0.8, 0.7], col: 0x1A1412 },
        // procedural membranes: the arm wing (forearm to the flank) and the hand wing (out to the fingertips)
        { kind: 'loft', bone: 'wforeL', mirror: true, segs: 6, cap0: 2, cap1: 2, col: 0x2A201A, keys: [
          [sx + 0.02, sy, -0.01, 0.03, 0.002, 0.002],
          [el, sy, -0.03, 0.065, 0.002, 0.002],
          [wr - 0.02, sy, -0.02, 0.06, 0.002, 0.002],
        ] },
        { kind: 'loft', bone: 'f1L', mirror: true, segs: 6, cap0: 2, cap1: 2, col: 0x2A201A, keys: [
          [wr + 0.02, sy, sz - 0.02, 0.05, 0.002, 0.002],
          [fT(1, 0.5)[0], sy, fT(1, 0.5)[2] - 0.06, 0.07, 0.002, 0.002],
          [fT(1, 0.95)[0], sy, fT(1, 0.95)[2] - 0.01, 0.012, 0.0015, 0.0015],
        ] },
      ],
      accentRough: 0.6,
      eyes: [{ bone: 'head', p: [0.0165, 0.129, 0.138], r: 0.006, dir: [0.7, 0.2, 0.68], iris: 0x1A0E08, irisR: 0.96, pupilR: 0.55, lid: [0.85, -0.85, 0.12] }],
      mouth: [0, 0.108, 0.166],
      paint(P, C) {
        cset(C, K.body);
        cmix(C, K.bodyDk, sstep(-0.2, -0.8, P.ny) * 0.5);
        if (P.part === 'body') cmix(C, K.ruff, sstep(0.0, 0.05, P.z) * sstep(0.11, 0.08, P.z));
        if (P.part === 'head') { cset(C, K.head); cmix(C, K.muzzle, sstep(0.135, 0.155, P.z)); }
        if (P.part === 'leg' || P.part === 'arm' || P.part === 'ear') cset(C, K.foot);
        cmul(C, 0.92 + 0.14 * grain(P, 300, 120));
        C.ro = 0.88;
        C.fl = P.part === 'body' ? 1 : P.part === 'head' ? 0.6 : 0.1;
      },
      // the pup: grayer and fuzzier, a bigger head and eyes, short wings
      babyPaint(P, C) { cmix(C, hex(0x6E6660), 0.45); C.fl = Math.min(1, C.fl * 1.3 + 0.1); },
      baby: { head: 1.35, muzzle: 0.8, eye: 1.15, ear: 1.1, neck: [0.9, 1.1], body: [1.1, 1.08, 0.95], leg: [0.85, 1.15], wing: 0.62, fluff: 0.006 },
      anim: {
        type: 'bird', walk: 0.25, run: 0.7, stride: 0.06, strideMax: 1.6, duty: [0.65, 0.55], lift: 0.012, flex: 0.8,
        bob: 0.004, waddle: 0.12, yawSway: 0.1,
        neck: ['neck', 'head'], neckDist: [0.5, 0.5], eatPitch: 0.25, eatElev: [-30, -50], eatY: 0.02,
        flyElev: [4, -6], flyPitch: 0.0, standPitch: 0.05, standElev: [18, -2], runPitch: 0.05,
        wing: W.wing, canFly: true, flyLegs: [-0.25, -1.1, 0.6], flyFlex: 0.4, jumpFlap: 0.8,
        lookPeriod: 3.0, lookRate: 3, lookAmp: 0.9, lookDist: [0.4, 0.6],
        // slow deep wingbeats with glides between them
        soar: { climb: 1.0, every: 3.2, beats: 5 },
        // on the ground: it shuffles on its wrists and feet, the folded arms stepping in turn (swing rad, lift m)
        crawl: { swing: 0.2, lift: 0.01 },
        // asleep: hanging upside down by its feet (the grip point, root space) with the body straight down under them,
        // wrapped in its folded wings (their folded pose while hanging), the head tucked down to its chest
        hang: { grip: [0, 0.4, -0.02], hips: [0, 0.27, -0.02], pitch: 1.5708, wrap: { roll: -150, yaw: 0, pitch: 10 }, feet: [0.02, 0.6, -1.2] },
        sleepNeck: [[0.45, 0], [0.55, 0]],
      },
      modelSpec: { baby: { fluff: 0, eye: 1.0 } },
    };
  };

  // ---------- round 10: monarch butterfly and its caterpillar ----------
  ids.push('butterfly', 'caterpillar');

  // ===== BUTTERFLY (monarch) =====
  // A little bigger than life (12 cm across the wings; a real monarch is about 10 cm) so it reads at the game camera.
  // A black body with white spots, big dark eyes, clubbed antennae, a coiled proboscis that uncoils to drink, four
  // slender legs (the front pair is tucked up under the head). The wings are cut-out blades on four wing bones (rigid
  // extras), painted once on a canvas: orange with black veins and a black border with two rows of white dots on top,
  // paler beneath (the hind wing's underside tawny with white edged veins), so a resting butterfly with its wings
  // closed upright shows its paler underside. Wing coordinates: u out from the hinge, v forward along the body (m).
  const BFLY = {
    fw: [0.0018, 0.0162, 0.0024], hw: [0.0018, 0.0158, -0.0012], U: [-0.001, 0.061], V: [-0.047, 0.015],
    fore: [[0.0012, 0.0036], [0.012, 0.0062], [0.026, 0.0088], [0.042, 0.0108], [0.0545, 0.0112], [0.0577, 0.0085], [0.0557, 0.002], [0.0507, -0.0058],
      [0.0447, -0.0128], [0.0382, -0.0182], [0.03, -0.0168], [0.02, -0.0118], [0.01, -0.0072], [0.0012, -0.0034]],
    hind: [[0.0012, 0.0002], [0.012, 0.0006], [0.026, -0.0006], [0.036, -0.0052], [0.041, -0.0136], [0.0405, -0.0222], [0.0355, -0.0312], [0.027, -0.0378],
      [0.0175, -0.0412], [0.0095, -0.0382], [0.0046, -0.0285], [0.0022, -0.016], [0.0012, -0.006]],
    // the outer margins (index ranges into the outlines) carry the black border and its white dots
    foreEdge: [3, 10], hindEdge: [2, 10],
    foreVeins: [[[0.002, 0.0012], [0.015, 0.003], [0.028, 0.0045]], [[0.002, -0.0016], [0.015, -0.004], [0.0275, -0.0058]], [[0.028, 0.0045], [0.0279, -0.0006], [0.0275, -0.0058]],
      [[0.002, 0.003], [0.02, 0.0072], [0.036, 0.0098]], [[0.022, 0.0042], [0.036, 0.0092], [0.044, 0.0108]], [[0.026, 0.0045], [0.04, 0.0092], [0.052, 0.0108]],
      [[0.028, 0.0045], [0.045, 0.0072], [0.057, 0.0075]], [[0.028, 0.0028], [0.042, 0.0035], [0.0565, 0.0035]], [[0.028, 0.0002], [0.042, -0.0015], [0.0545, -0.0025]],
      [[0.0278, -0.0035], [0.04, -0.0075], [0.0505, -0.0075]], [[0.0245, -0.0055], [0.036, -0.011], [0.0455, -0.0135]], [[0.016, -0.0045], [0.028, -0.011], [0.0395, -0.0175]],
      [[0.002, -0.0025], [0.02, -0.0095], [0.036, -0.0178]]],
    hindVeins: [[[0.002, -0.001], [0.012, -0.004], [0.02, -0.0095]], [[0.002, -0.003], [0.01, -0.012], [0.017, -0.017]], [[0.02, -0.0095], [0.019, -0.0135], [0.017, -0.017]],
      [[0.014, -0.006], [0.028, -0.004], [0.0385, -0.008]], [[0.02, -0.0095], [0.032, -0.0115], [0.0408, -0.0165]], [[0.0198, -0.012], [0.031, -0.018], [0.0395, -0.0245]],
      [[0.019, -0.0145], [0.028, -0.024], [0.0345, -0.0322]], [[0.0175, -0.0165], [0.023, -0.028], [0.0265, -0.0375]], [[0.013, -0.0145], [0.016, -0.03], [0.0175, -0.041]],
      [[0.004, -0.004], [0.007, -0.025], [0.0098, -0.0382]], [[0.002, -0.004], [0.003, -0.02], [0.0048, -0.0285]]],
  };
  let bflyMat = null;
  // the wing atlas: 512 x 512, four 256 cells: fore top | hind top / fore under | hind under
  function bflyAtlas() {
    const N = 512, C = N / 2, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const c = cv.getContext('2d');
    const [U0, U1] = BFLY.U, [V0, V1] = BFLY.V;
    const X = (u) => ((u - U0) / (U1 - U0)) * C, Y = (v) => ((V1 - v) / (V1 - V0)) * C, W = (m) => (m / (U1 - U0)) * C;
    const smoothPath = (pts, closed) => {
      c.beginPath();
      const P = pts.map(([u, v]) => [X(u), Y(v)]), n = P.length;
      if (closed) {
        const m0 = [(P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2];
        c.moveTo(m0[0], m0[1]);
        for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
        c.closePath();
      } else {
        c.moveTo(P[0][0], P[0][1]);
        for (let i = 1; i < n - 1; i++) { const a = P[i], b = P[i + 1]; c.quadraticCurveTo(a[0], a[1], i === n - 2 ? b[0] : (a[0] + b[0]) / 2, i === n - 2 ? b[1] : (a[1] + b[1]) / 2); }
        if (n === 2) c.lineTo(P[1][0], P[1][1]);
      }
    };
    // points spaced along the outer margin, moved in toward the wing's middle by d (m)
    const along = (pts, i0, i1, d, step) => {
      const out = [], cen = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
      for (let i = i0; i < i1; i++) {
        const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / step));
        for (let j = 0; j < k; j++) {
          const t = (j + 0.5) / k, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
          if (nx * (cen[0] - p[0]) + ny * (cen[1] - p[1]) < 0) { nx = -nx; ny = -ny; }
          out.push([p[0] + nx * d, p[1] + ny * d]);
        }
      }
      return out;
    };
    const dot = (p, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(X(p[0]), Y(p[1]), W(r), 0, TAU); c.fill(); };
    const wing = (ox, oy, pts, veins, edge, fore, under) => {
      c.save(); c.translate(ox, oy);
      smoothPath(pts, true); c.save(); c.clip();
      // ground color: deep orange, a little darker toward the body; beneath paler (the hind wing tawny)
      const g = c.createRadialGradient(X(0), Y(0), W(0.004), X(0), Y(0), W(0.06));
      if (!under) { g.addColorStop(0, '#9A4810'); g.addColorStop(0.18, '#D9661A'); g.addColorStop(1, '#F08A22'); }
      else if (fore) { g.addColorStop(0, '#B4601E'); g.addColorStop(0.2, '#E2802C'); g.addColorStop(1, '#EE9A3E'); }
      else { g.addColorStop(0, '#B07838'); g.addColorStop(0.25, '#D9A050'); g.addColorStop(1, '#E6B464'); }
      c.fillStyle = g; c.fillRect(0, 0, C, C);
      // the forewing's tip beneath: pale tawny yellow
      if (under && fore) { c.fillStyle = 'rgba(236,200,130,0.85)'; smoothPath([[0.04, 0.012], [0.06, 0.012], [0.058, -0.004], [0.046, 0.004]], true); c.fill(); }
      // veins: black; beneath on the hind wing edged in white
      c.lineCap = 'round'; c.lineJoin = 'round';
      if (under && !fore) { c.strokeStyle = 'rgba(245,240,226,0.9)'; c.lineWidth = W(0.0021); for (const v of veins) { smoothPath(v, false); c.stroke(); } }
      c.strokeStyle = '#120C08';
      for (let i = 0; i < veins.length; i++) { c.lineWidth = W(fore ? (i < 3 ? 0.0007 : 0.00062) : 0.00085); smoothPath(veins[i], false); c.stroke(); }
      // the black border along the outer margin (and the forewing's leading edge), wider at the forewing's tip
      c.strokeStyle = '#120C08';
      c.lineWidth = W(fore ? 0.0062 : 0.0068); smoothPath(pts.slice(edge[0], edge[1] + 1), false); c.stroke();
      if (fore) {
        c.lineWidth = W(0.0026); smoothPath(pts.slice(0, edge[0] + 2), false); c.stroke();
        if (!under) { c.fillStyle = '#120C08'; smoothPath([[0.036, 0.012], [0.062, 0.013], [0.059, -0.003], [0.047, 0.0035], [0.04, 0.0075]], true); c.fill(); }
      } else {
        // the hind wing's inner edge: dusky
        c.lineWidth = W(0.0035); c.strokeStyle = under ? 'rgba(70,40,20,0.55)' : 'rgba(18,12,8,0.75)'; smoothPath(pts.slice(edge[1], pts.length), false); c.stroke();
      }
      c.restore();
      // white dots: two rows in the border; at the forewing's tip a row of pale orange spots and white ones
      const wcol = '#F6F2E8';
      for (const p of along(pts, edge[0], edge[1], fore ? 0.0012 : 0.0013, 0.0034)) dot(p, 0.00052, wcol);
      for (const p of along(pts, edge[0], edge[1], fore ? 0.0031 : 0.0033, 0.0046)) dot(p, under ? 0.00078 : 0.0006, wcol);
      if (fore) {
        for (const [u, v, r] of [[0.0425, 0.0072, 0.0012], [0.0465, 0.0062, 0.0011], [0.05, 0.0052, 0.001]]) dot([u, v], r, under ? '#F4D9A0' : '#F2A040');
        for (const [u, v, r] of [[0.044, 0.0098, 0.0006], [0.0485, 0.0094, 0.0006], [0.0525, 0.0083, 0.00055], [0.0545, 0.0045, 0.0005], [0.0383, 0.0098, 0.0005]]) dot([u, v], r, wcol);
      }
      c.restore();
    };
    wing(0, 0, BFLY.fore, BFLY.foreVeins, BFLY.foreEdge, true, false);
    wing(C, 0, BFLY.hind, BFLY.hindVeins, BFLY.hindEdge, false, false);
    wing(0, C, BFLY.fore, BFLY.foreVeins, BFLY.foreEdge, true, true);
    wing(C, C, BFLY.hind, BFLY.hindVeins, BFLY.hindEdge, false, true);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    return tex;
  }
  // one wing blade: a gently curled grid over the wing's box, cut to the wing by the atlas alpha; up = the top side
  function bflyWingGeo(cell, up, mirror) {
    const [U0, U1] = BFLY.U, [V0, V1] = BFLY.V, nu = 6, nv = 6, pos = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = lerp(U0, U1, i / nu), v = lerp(V0, V1, j / nv), s = Math.max(0, u) / U1;
      pos.push((mirror ? -1 : 1) * u, 0.0016 * s * s - 0.0006 * sstep(0.0, -0.04, v) * s, v);
      uv.push((cell[0] + i / nu) * 0.5, 1 - (cell[1] + 1 - j / nv) * 0.5);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
      if (up !== mirror) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  SPEC.butterfly = () => {
    const K = { body: hex(0x14110F), spot: hex(0xF2EEE4), leg: hex(0x1A1614) };
    const [fx, fy, fz] = BFLY.fw, [hx, hy, hz] = BFLY.hw;
    const ant = [0.0006, 0.0162, 0.0072], antD = [0.22, 0.5, 0.84], antL = 0.023;
    const antP = (t) => [ant[0] + antD[0] * antL * t, ant[1] + antD[1] * antL * t - 0.002 * t * (1 - t), ant[2] + antD[2] * antL * t];
    return {
      size: { length: 0.06, height: 0.07, radius: 0.02, eyeHeight: 0.016 },
      tex: [128, 128], rough: 0.7,
      detail: { kind: 'fur', tile: 0.002, amt: 0.1, bump: 0.2, sheen: 0.1 },
      shell: { parts: ['body'], len: 0.0007, n: 3, lean: 0.6, babyLen: 1.0 },
      bones: [
        ['hips', null, 0, 0.0145, 0],
        ['head', 'hips', 0, 0.0146, 0.0056],
        ['abd1', 'hips', 0, 0.0138, -0.0036],
        ['abd2', 'abd1', 0, 0.0132, -0.0128],
        ['fwL', 'hips', fx, fy, fz, 1],
        ['hwL', 'hips', hx, hy, hz, 1],
        ['antL', 'head', ant[0], ant[1], ant[2], 1],
        ['pb1', 'head', 0, 0.0128, 0.0074],
        ['pb2', 'pb1', 0, 0.0104, 0.0084],
        ['pb3', 'pb2', 0, 0.008, 0.0094],
        ['pb4', 'pb3', 0, 0.0057, 0.0103],
        ['lmL', 'hips', 0.0012, 0.0126, 0.001, 1],
        ['lhL', 'hips', 0.0012, 0.0125, -0.0022, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 0.0142, -0.0042, 0.0015, 0.0015, 0.0014],
          [0, 0.0145, -0.0012, 0.0024, 0.0024, 0.0021],
          [0, 0.0146, 0.0022, 0.0026, 0.0026, 0.0022],
          [0, 0.0145, 0.0044, 0.0019, 0.002, 0.0018],
        ] },
        { name: 'abd', bones: ['abd1', 'abd2'], blend: 0.003, segs: 8, cap1: 2, keys: [
          [0, 0.0139, -0.003, 0.0017, 0.0017, 0.0016],
          [0, 0.0136, -0.009, 0.0018, 0.0018, 0.0017],
          [0, 0.0132, -0.016, 0.0014, 0.0014, 0.0013],
          [0, 0.0129, -0.0205, 0.0011, 0.0011, 0.0011],
          [0, 0.0127, -0.0228, 0.0007, 0.0007, 0.0007],
        ] },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 0.0146, 0.0045, 0.0017, 0.0017, 0.0016],
          [0, 0.0148, 0.0062, 0.0021, 0.0019, 0.0018],
          [0, 0.0145, 0.0078, 0.0013, 0.0014, 0.0013],
        ] },
        { name: 'prob', bones: ['pb1', 'pb2', 'pb3', 'pb4'], blend: 0.001, segs: 5, keys: [
          [0, 0.0128, 0.0074, 0.00028, 0.00028, 0.00028],
          [0, 0.0104, 0.0084, 0.00026, 0.00026, 0.00026],
          [0, 0.008, 0.0094, 0.00024, 0.00024, 0.00024],
          [0, 0.0057, 0.0103, 0.0002, 0.0002, 0.0002],
          [0, 0.0036, 0.0111, 0.00016, 0.00016, 0.00016],
        ] },
        { name: 'legm', mirror: true, bones: ['lmL'], segs: 5, cap1: 2, keys: [
          [0.0012, 0.0126, 0.001, 0.00034, 0.00034, 0.00034],
          [0.0072, 0.0119, 0.0034, 0.0003, 0.0003, 0.0003],
          [0.0084, 0.006, 0.0048, 0.00022, 0.00022, 0.00022],
          [0.0094, 0.0004, 0.0062, 0.00016, 0.00016, 0.00016],
        ] },
        { name: 'legh', mirror: true, bones: ['lhL'], segs: 5, cap1: 2, keys: [
          [0.0012, 0.0125, -0.0022, 0.00034, 0.00034, 0.00034],
          [0.0075, 0.0116, -0.0058, 0.0003, 0.0003, 0.0003],
          [0.0086, 0.006, -0.0085, 0.00022, 0.00022, 0.00022],
          [0.0094, 0.0004, -0.0108, 0.00016, 0.00016, 0.00016],
        ] },
      ],
      accent: [
        // the antennae, each ending in a black club; the little front legs tucked up under the head
        { kind: 'tube', bone: 'antL', mirror: true, segs: 4, col: 0x1A1614, pts: [antP(0), antP(0.35), antP(0.7), antP(0.94)], radii: [0.00022, 0.00018, 0.00017, 0.00022] },
        { kind: 'sphere', bone: 'antL', mirror: true, c: antP(0.97), r: 0.0006, s: [0.9, 0.9, 1.7], col: 0x141110 },
        { kind: 'tube', bone: 'hips', mirror: true, segs: 3, col: 0x1A1614, pts: [[0.0008, 0.0128, 0.0038], [0.0028, 0.0116, 0.0052], [0.0022, 0.0112, 0.007]], radii: [0.00032, 0.00028, 0.0002] },
      ],
      accentRough: 0.55,
      eyes: [{ bone: 'head', p: [0.0015, 0.0153, 0.0064], r: 0.0012, dir: [0.9, 0.2, 0.4], iris: 0x17120E, irisR: 0.99, pupilR: 0.05, lid: [0.95, -0.95, 0], noBlink: true }],
      mouth: [0, 0.0036, 0.0111], mouthBone: 'pb4',
      paint(P, C) {
        cset(C, K.body);
        // white spots on the head and the thorax, a few along the sides of the abdomen
        const sp = cells(P.x * 2600, P.y * 2600, P.z * 2600);
        if (P.part === 'body' || P.part === 'head') cmix(C, K.spot, sstep(0.7, 0.78, sp) * 0.95);
        if (P.part === 'abd') cmix(C, K.spot, sstep(0.84, 0.9, sp) * sstep(0.2, -0.3, P.ny) * 0.8);
        if (P.part === 'legm' || P.part === 'legh' || P.part === 'prob') cset(C, K.leg);
        cmul(C, 0.9 + 0.15 * grain(P, 900, 300));
        C.ro = 0.75; C.fl = P.part === 'body' ? 1 : P.part === 'head' ? 0.5 : 0;
      },
      extras: () => {
        if (!bflyMat) bflyMat = new THREE.MeshStandardMaterial({ map: bflyAtlas(), alphaTest: 0.5, roughness: 0.72, metalness: 0, side: THREE.FrontSide });
        const out = [];
        for (const [b, at, cell] of [['fw', BFLY.fw, 0], ['hw', BFLY.hw, 1]]) for (const m of [false, true]) for (const up of [true, false]) {
          out.push({ bone: b + (m ? 'R' : 'L'), name: b + (m ? 'R' : 'L') + (up ? 'T' : 'B'), geo: bflyWingGeo([cell, up ? 0 : 1], up, m), mat: bflyMat, at: [m ? -at[0] : at[0], at[1], at[2]] });
        }
        return out;
      },
      anim: {
        type: 'butterfly', walk: 0.04, run: 0.1, canFly: true,
        // wings (deg, + up): flapping about flapMid by flapAmp at rate (Hz) in bursts [flap s, glide s], gliding held at
        // glideA, at rest closed upright at closedA; basking: opened slowly to baskA now and then
        rate: 8.5, flapMid: 18, flapAmp: 60, glideA: 26, closedA: 86, baskA: 10, baskEvery: 8, burst: [0.75, 0.45],
        bob: 0.003, bobPath: 0.009, pitch: 0.28,
        prob: ['pb1', 'pb2', 'pb3', 'pb4'], coil: -1.4, abd: ['abd1', 'abd2'], ants: ['antL', 'antR'], legs: ['lmL', 'lmR', 'lhL', 'lhR'],
      },
      baby: { head: 1.0, muzzle: 1.0, eye: 1.0, ear: 1.0, neck: [1, 1], body: [1, 1, 1], leg: [1, 1], tail: 1, wing: 1 },
    };
  };

  // ===== CATERPILLAR (the monarch's) =====
  // The butterfly's baby, as its own hidden species: about 1.5 times life size (7 cm; a grown monarch caterpillar is 4.5
  // to 5 cm). A plump smooth body in bands of yellow, black and white, a striped yellow and black head, a pair of long
  // black tentacles behind the head and a shorter pair near the rear, three pairs of small black true legs in front and
  // fleshy prolegs under the middle and the rear. It crawls with a wave running along its body from the rear forward.
  const CATP = { n: 8, z0: 0.03, dz: 0.0082, r: 0.0048 };
  SPEC.caterpillar = () => {
    const { n, z0, dz, r } = CATP;
    const K = { yel: hex(0xF0C21A), blk: hex(0x141210), wht: hex(0xF2F0E6), belly: hex(0xC4CDB2), head: hex(0xE8B818) };
    const names = [], bones = [['head', null, 0, r * 0.95, z0 + 0.003]];
    for (let i = 0; i < n; i++) { names.push('c' + i); bones.push(['c' + i, null, 0, r, z0 - i * dz]); }
    bones.push(['tfL', 'c0', 0.0024, r * 1.75, z0 - 0.004, 1], ['trL', 'c6', 0.002, r * 1.7, z0 - 6.4 * dz, 1]);
    const zt = z0 - n * dz + 0.003;
    const keys = [];
    for (let k = 0; k <= 16; k++) {
      const u = k / 16, z = lerp(z0 + 0.002, zt, u);
      const rr = r * (u < 0.1 ? lerp(0.78, 1, sstep(0, 0.1, u)) : u > 0.82 ? lerp(1, 0.55, sstep(0.82, 1, u)) : 1);
      keys.push([0, rr * 0.98, z, rr, rr * 0.98, rr * 0.82, 2.1]);
    }
    const legs = [];
    // true legs: small black hooks under the first three segments; prolegs: stubby, black tipped
    for (const [k, z] of [[0, z0 - 0.0015], [0, z0 - 0.0055], [1, z0 - 0.0098]]) legs.push({ kind: 'tube', bone: 'c' + k, mirror: true, segs: 3, col: 0x16120F, pts: [[0.0024, 0.0016, z], [0.0028, 0.0005, z + 0.0006], [0.0026, 0.0001, z + 0.0011]], radii: [0.0006, 0.0004, 0.0002] });
    for (const k of [3, 4, 5, 6, 7]) { const z = z0 - (k + 0.15) * dz; legs.push({ kind: 'tube', bone: 'c' + k, mirror: true, segs: 3, col: k === 7 ? 0x2A2620 : 0x3A3A30, pts: [[0.0027, 0.0016, z], [0.003, 0.0006, z], [0.003, 0.00012, z]], radii: [0.0011, 0.0009, 0.0007] }); }
    const tent = (b, p0, d, L) => ({ kind: 'tube', bone: b, mirror: true, segs: 5, col: 0x121010, pts: [0, 0.3, 0.6, 0.85, 1].map((t) => [p0[0] + d[0] * L * t, p0[1] + d[1] * L * t - 0.003 * L * t * t * 40, p0[2] + d[2] * L * t]), radii: [0.00045, 0.0004, 0.00032, 0.00026, 0.0002] });
    return {
      size: { length: 0.07, height: 0.011, radius: 0.006, eyeHeight: 0.007 },
      tex: [128, 256], rough: 0.4,
      detail: { kind: 'feather', tile: 0.004, amt: 0.08, bump: 0.15, sheen: 0.05 },
      bones,
      fur: [
        { name: 'body', bones: names, blend: 0.004, segs: 12, sub: 2, cap0: 2, cap1: 2, keys },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 3, capLen1: 0.6, keys: [
          [0, r * 0.95, z0 + 0.0005, r * 0.72, r * 0.72, r * 0.62, 2.0],
          [0, r * 0.92, z0 + 0.0042, r * 0.7, r * 0.66, r * 0.6, 2.0],
          [0, r * 0.82, z0 + 0.0072, r * 0.46, r * 0.42, r * 0.38, 2.0],
        ] },
      ],
      accent: [
        tent('tfL', [0.0024, r * 1.75, z0 - 0.004], [0.32, 0.55, 0.77], 0.012),
        tent('trL', [0.002, r * 1.7, z0 - 6.4 * dz], [0.3, 0.6, -0.74], 0.0075),
        ...legs,
      ],
      accentRough: 0.5,
      eyes: [{ bone: 'head', p: [0.0024, r * 0.82, z0 + 0.0062], r: 0.00045, dir: [0.8, 0.1, 0.6], iris: 0x0C0A08, irisR: 0.99, pupilR: 0.05, lid: [0.95, -0.95, 0], noBlink: true }],
      mouth: [0, r * 0.45, z0 + 0.0078],
      paint(P, C) {
        if (P.part === 'head') {
          // the striped face: yellow with black bands curving round it
          cset(C, K.head);
          cmix(C, K.blk, sstep(0.25, 0.4, Math.abs(Math.sin((P.ny * 0.9 + (P.z - z0) * 260) * 3.2))) * 0.95);
          C.ro = 0.35; return;
        }
        // bands along the body, one set per segment: yellow, black, white, black, white, black
        const q = fract((z0 + 0.002 - P.z) / dz + 0.35);
        cset(C, K.yel);
        cmix(C, K.blk, sstep(0.3, 0.33, q) * (1 - sstep(0.45, 0.48, q)) + sstep(0.53, 0.56, q) * (1 - sstep(0.68, 0.71, q)) + sstep(0.76, 0.79, q) * (1 - sstep(0.95, 0.98, q)));
        cmix(C, K.wht, sstep(0.45, 0.48, q) * (1 - sstep(0.53, 0.56, q)) + sstep(0.68, 0.71, q) * (1 - sstep(0.76, 0.79, q)));
        // pale underneath, where the bands fade
        cmix(C, K.belly, sstep(-0.35, -0.75, P.ny) * 0.85);
        cmul(C, 0.95 + 0.08 * grain(P, 600, 200));
        C.ro = 0.32;
      },
      anim: { type: 'crawl', walk: 0.25, run: 0.6, names, z0, dz, r, lift: 0.0016, span: 1.1, tents: ['tfL', 'tfR', 'trL', 'trR'] },
      baby: { head: 1.15, muzzle: 1.0, eye: 1.0, ear: 1.0, neck: [1, 1], body: [1, 1, 1], leg: [1, 1], tail: 1 },
    };
  };

  // ===== round 11: cow =====
  ids.push('cow');
  // COW (a Holstein dairy cow): a deep, angular dairy body with a straight back and the hip bones showing, a modest
  // udder between the hind legs, a long face with a wide pink-gray muzzle, ears held out sideways, no horns, thin legs
  // with knobby knees and hocks on cloven hooves, a long tail with a white switch. Crisp black patches on white, white
  // legs, belly and switch. It walks with its head nodding, trots, lopes in a heavy gallop, grazes with its nose on the
  // ground and lies down with its legs folded under it. The calf: long legs, big ears and eyes, the same patches.
  SPEC.cow = () => {
    const xF = 0.19, xH = 0.2;
    const K = { white: hex(0xF0ECE4), black: hex(0x1C1A19), nose: hex(0xC49C98), hoof: hex(0x3A3532), pink: hex(0xD8B0A8) };
    return {
      size: { length: 2.45, height: 1.5, radius: 0.42, eyeHeight: 1.33 },
      tex: [256, 256], rough: 0.8,
      detail: { kind: 'fur', tile: 0.06, amt: 0.1, bump: 0.25, sheen: 0.12 },
      bones: [
        ['hips', null, 0, 1.3, -0.62],
        ['chest', 'hips', 0, 1.25, 0.45],
        ['neck', 'chest', 0, 1.27, 0.72],
        ['neck2', 'neck', 0, 1.33, 0.95],
        ['head', 'neck2', 0, 1.41, 1.1],
        ['earL', 'head', 0.1, 1.37, 1.06, 1],
        ['tail1', 'hips', 0, 1.42, -0.98],
        ['tail2', 'tail1', 0, 1.05, -1.04],
        ['tail3', 'tail2', 0, 0.7, -1.05],
        ['thighL', 'hips', xH, 1.2, -0.66, 1],
        ['shinL', 'thighL', xH + 0.03, 0.88, -0.45, 1],
        ['hmetaL', 'shinL', xH, 0.5, -0.8, 1],
        ['hpawL', 'hmetaL', xH, 0.12, -0.73, 1],
        ['armL', 'chest', xF, 1.05, 0.66, 1],
        ['foreL', 'armL', xF, 0.78, 0.47, 1],
        ['fmetaL', 'foreL', xF, 0.42, 0.5, 1],
        ['fpawL', 'fmetaL', xF, 0.12, 0.52, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'neck2', 'head'], blend: 0.15, segs: 16, cap0: 3, capLen0: 0.5, keys: [
          [0, 1.36, -1.0, 0.12, 0.08, 0.16],
          [0, 1.3, -0.9, 0.26, 0.14, 0.32],
          [0, 1.2, -0.65, 0.33, 0.24, 0.48],
          [0, 1.08, -0.3, 0.39, 0.36, 0.48],
          [0, 1.06, 0.05, 0.4, 0.38, 0.46],
          [0, 1.08, 0.4, 0.34, 0.36, 0.42],
          [0, 1.12, 0.68, 0.24, 0.26, 0.34],
          [0, 1.22, 0.88, 0.15, 0.17, 0.26],
          [0, 1.33, 1.04, 0.12, 0.12, 0.15],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 2, cap1: 2, capLen1: 0.4, keys: [
          [0, 1.42, 1.08, 0.105, 0.06, 0.1],
          [0, 1.34, 1.19, 0.115, 0.07, 0.1],
          [0, 1.23, 1.29, 0.085, 0.06, 0.08],
          [0, 1.11, 1.37, 0.078, 0.055, 0.075],
          [0, 1.01, 1.43, 0.095, 0.06, 0.06, 2.4],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2', 'tail3'], blend: 0.04, segs: 8, cap1: 2, keys: [
          [0, 1.42, -0.97, 0.04, 0.04, 0.04], [0, 1.05, -1.04, 0.025, 0.025, 0.025], [0, 0.7, -1.05, 0.02, 0.02, 0.02], [0, 0.45, -1.05, 0.05, 0.05, 0.05],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.08, segs: 10, cap1: 2, keys: [
          [0.17, 1.2, -0.7, 0.17, 0.26, 0.26], [0.2, 0.9, -0.55, 0.12, 0.19, 0.19], [0.21, 0.66, -0.72, 0.07, 0.1, 0.1], [xH, 0.5, -0.82, 0.055, 0.075, 0.075],
          [xH, 0.3, -0.77, 0.04, 0.045, 0.045], [xH, 0.12, -0.73, 0.045, 0.05, 0.05], [xH, 0.03, -0.7, 0.06, 0.04, 0.04],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.08, segs: 10, cap1: 2, keys: [
          [0.17, 1.05, 0.62, 0.15, 0.22, 0.22], [0.19, 0.78, 0.5, 0.1, 0.13, 0.13], [xF, 0.6, 0.49, 0.07, 0.08, 0.08], [xF, 0.42, 0.5, 0.06, 0.065, 0.065],
          [xF, 0.26, 0.51, 0.04, 0.045, 0.045], [xF, 0.12, 0.52, 0.045, 0.05, 0.05], [xF, 0.03, 0.55, 0.06, 0.04, 0.04],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 2, keys: [
          [0.1, 1.37, 1.06, 0.03, 0.02, 0.02], [0.17, 1.36, 1.04, 0.05, 0.015, 0.015], [0.24, 1.345, 1.02, 0.045, 0.012, 0.012], [0.3, 1.335, 1.0, 0.012, 0.008, 0.008],
        ] },
      ],
      accent: [
        // the udder and its four teats
        { kind: 'sphere', bone: 'hips', c: [0, 0.68, -0.55], r: 0.15, s: [1.0, 0.8, 1.25], col: 0xE2C4BC },
        ...[[0.06, -0.47], [0.06, -0.63]].map(([x, z]) => ({ kind: 'tube', bone: 'hips', pts: [[x, 0.6, z], [x, 0.52, z]], radii: [0.016, 0.012], segs: 6, mirror: true, col: 0xD8AFA6 })),
      ],
      accentRough: 0.7,
      eyes: [{ bone: 'head', p: [0.109, 1.313, 1.134], r: 0.023, dir: [0.9, 0.15, 0.4], iris: 0x2A1A12, irisR: 0.96, pupil: 'h', pupilR: 0.45, lid: [0.6, -0.6, 0.25] }],
      mouth: [0, 1.007, 1.325],
      paint(P, C) {
        // crisp black patches on white (a low noise field), white legs, belly and switch, pink-gray muzzle
        const n = fbm(noise, P.x * 2.2 + 3.1, P.z * 2.2 + P.y * 1.4, 3);
        cset(C, K.white);
        let blk = sstep(0.52, 0.54, n);
        if (P.part === 'head') blk = Math.max(blk, sstep(1.3, 1.36, P.y)) * (1 - sstep(0.025, 0.015, Math.abs(P.x)) * sstep(1.15, 1.25, P.y));
        if (P.part === 'fleg' || P.part === 'hleg') blk *= sstep(0.5, 0.62, P.y);
        if (P.part === 'body') blk *= 1 - sstep(-0.3, -0.75, P.ny);
        if (P.part === 'tail') blk *= sstep(0.8, 0.95, P.y);
        cmix(C, K.black, blk);
        if (P.part === 'head') cmix(C, K.nose, sstep(1.38, 1.42, P.z));
        if (P.part === 'ear') cmix(C, K.pink, sstep(0.0, 0.6, P.nz) * 0.4);
        if ((P.part === 'fleg' || P.part === 'hleg') && P.y < 0.08) cset(C, K.hoof);
        cmul(C, 0.94 + 0.08 * noise(P.x * 300, P.y * 300, P.z * 300));
        C.ro = 0.8;
      },
      anim: {
        type: 'legged', walk: 1.1, trot: 2.6, run: 6.0, stride: 1.25, strideMax: 2.4,
        duty: [0.66, 0.5, 0.4], lift: [0.1, 0.09], flexF: 1.3, flexH: 0.9,
        bob: [0.015, 0.04, 0.07], pitchRun: 0.07, flexRun: 0.04, roll: 0.035, breathe: 0.006,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.38, 0.34, 0.28], nod: 0.06, runNeck: 0.15,
        eatPitch: 0.08, eatDrop: 0.05, chestEat: 0.04, eatY: 0.03, eatMax: 2.4, eatSplay: [0.08, 0.05], chew: 0.05, chewRate: 4,
        tail: ['tail1', 'tail2', 'tail3'], tailSway: 0.16, tailWalk: 0.1, tailIdle: [0.0, 0.05, 0.05], wag: 0.5,
        ears: ['earL', 'earR'], earBack: 0.4, lookAmp: 0.5,
        sleep: { style: 'fold', neck: [1.3, 0.3], tail: [0.35, 0.1], roll: 0.1, bend: 0.12 },
      },
      // the calf: long legs, a big head with big ears and eyes, a short body
      baby: { head: 1.4, muzzle: 0.68, eye: 1.2, ear: 1.2, neck: [0.8, 1.0], body: [0.88, 0.9, 0.74], leg: [1.05, 0.82], tail: 0.7 },
    };
  };

  // ===== round 11: camel =====
  ids.push('camel');
  // CAMEL (a dromedary, one hump): a sandy tan coat, a long neck that dips down from the shoulders and curves up to the
  // head, a narrow head with heavy-lidded eyes and long lashes, small round ears, droopy lips, a single round hump, a
  // deep chest with its pad, long legs with knobby knees and wide padded two-toed feet, a short tail with a tuft. It
  // paces (both legs on one side together), gallops, stretches its neck down to eat and kneels to sleep, folding its
  // legs under it with its neck up. The calf: woolly and paler, a tiny hump, very long legs.
  SPEC.camel = () => {
    const xF = 0.22, xH = 0.22;
    const K = { coat: hex(0xC49A62), coatDk: hex(0xA27A48), belly: hex(0xD8BC8A), pad: hex(0x4A4038), lip: hex(0x6E5A48) };
    return {
      size: { length: 3.0, height: 2.2, radius: 0.42, eyeHeight: 2.0 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'fur', tile: 0.08, amt: 0.12, bump: 0.25, sheen: 0.08 },
      bones: [
        ['hips', null, 0, 1.75, -0.72],
        ['chest', 'hips', 0, 1.72, 0.4],
        ['neck', 'chest', 0, 1.62, 0.7],
        ['neck2', 'neck', 0, 1.47, 1.0],
        ['neck3', 'neck2', 0, 1.6, 1.3],
        ['head', 'neck3', 0, 1.97, 1.43],
        ['earL', 'head', 0.075, 2.05, 1.42, 1],
        ['tail1', 'hips', 0, 1.76, -1.07],
        ['tail2', 'tail1', 0, 1.46, -1.15],
        ['thighL', 'hips', xH, 1.66, -0.78, 1],
        ['shinL', 'thighL', xH + 0.04, 1.24, -0.58, 1],
        ['hmetaL', 'shinL', xH, 0.7, -1.02, 1],
        ['hpawL', 'hmetaL', xH, 0.17, -0.99, 1],
        ['armL', 'chest', xF, 1.52, 0.55, 1],
        ['foreL', 'armL', xF, 1.14, 0.36, 1],
        ['fmetaL', 'foreL', xF, 0.62, 0.43, 1],
        ['fpawL', 'fmetaL', xF, 0.16, 0.46, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck'], blend: 0.2, segs: 14, cap0: 2, keys: [
          [0, 1.7, -1.09, 0.12, 0.08, 0.14], [0, 1.66, -0.9, 0.27, 0.2, 0.32], [0, 1.6, -0.5, 0.33, 0.45, 0.4], [0, 1.6, -0.05, 0.36, 0.6, 0.45],
          [0, 1.58, 0.35, 0.32, 0.38, 0.45], [0, 1.55, 0.62, 0.22, 0.22, 0.3],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'neck3', 'head'], blend: 0.12, segs: 12, keys: [
          [0, 1.62, 0.62, 0.17, 0.22, 0.25], [0, 1.48, 0.98, 0.11, 0.13, 0.15], [0, 1.62, 1.3, 0.09, 0.1, 0.12], [0, 1.95, 1.42, 0.085, 0.09, 0.09],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap0: 2, cap1: 2, keys: [
          [0, 2.0, 1.4, 0.08, 0.07, 0.08], [0, 2.0, 1.55, 0.095, 0.08, 0.1], [0, 1.94, 1.72, 0.06, 0.06, 0.07], [0, 1.88, 1.88, 0.055, 0.05, 0.065],
          [0, 1.85, 1.96, 0.05, 0.04, 0.05],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2'], blend: 0.04, segs: 8, cap1: 2, keys: [
          [0, 1.76, -1.06, 0.04, 0.04, 0.04], [0, 1.46, -1.15, 0.025, 0.025, 0.025], [0, 1.26, -1.17, 0.045, 0.05, 0.05],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.08, segs: 10, cap1: 2, keys: [
          [0.18, 1.6, -0.78, 0.16, 0.25, 0.25], [0.24, 1.24, -0.64, 0.1, 0.16, 0.16], [0.23, 0.98, -0.82, 0.065, 0.08, 0.08], [xH, 0.7, -1.02, 0.055, 0.065, 0.065],
          [xH, 0.42, -1.0, 0.04, 0.045, 0.045], [xH, 0.17, -0.99, 0.05, 0.05, 0.05], [xH, 0.04, -0.94, 0.09, 0.04, 0.04],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.08, segs: 10, cap1: 2, keys: [
          [0.18, 1.5, 0.52, 0.14, 0.22, 0.22], [0.22, 1.14, 0.38, 0.09, 0.12, 0.12], [xF, 0.88, 0.4, 0.06, 0.07, 0.07], [xF, 0.62, 0.43, 0.06, 0.065, 0.065],
          [xF, 0.4, 0.45, 0.04, 0.045, 0.045], [xF, 0.16, 0.46, 0.05, 0.05, 0.05], [xF, 0.04, 0.52, 0.09, 0.04, 0.04],
        ] },
        { name: 'ear', mirror: true, bones: ['earL'], segs: 8, sub: 2, keys: [
          [0.07, 2.04, 1.42, 0.025, 0.02, 0.02], [0.09, 2.09, 1.41, 0.03, 0.012, 0.012], [0.1, 2.13, 1.4, 0.012, 0.008, 0.008],
        ] },
      ],
      accent: [],
      accentRough: 0.8,
      eyes: [{ bone: 'head', p: [0.075, 2.02, 1.56], r: 0.022, dir: [0.88, 0.15, 0.45], iris: 0x2A1A10, irisR: 0.96, pupil: 'h', pupilR: 0.45, lid: [0.45, -0.6, 0.25] }],
      mouth: [0, 1.82, 1.94],
      paint(P, C) {
        cset(C, K.coat);
        cmix(C, K.coatDk, sstep(0.6, 0.95, P.ny) * 0.4);
        cmix(C, K.belly, sstep(-0.3, -0.8, P.ny) * 0.6);
        if ((P.part === 'fleg' || P.part === 'hleg') && P.y < 0.07) cset(C, K.pad);
        if (P.part === 'head' && P.z > 1.88) cmix(C, K.lip, 0.6);
        cmul(C, 0.94 + 0.1 * noise(P.x * 200, P.y * 200, P.z * 200));
        C.ro = 0.85;
      },
      anim: {
        type: 'legged', walk: 1.3, trot: 3.2, run: 7.5, stride: 1.9, strideMax: 2.4, maxRate: 2.0,
        duty: [0.64, 0.55, 0.4], lift: [0.16, 0.14], flexF: 1.1, flexH: 0.85, splay: 0,
        // the walk and the trot are paces (both legs on one side together); the gallop rocks
        gaits: { w: [0.0, 0.5, 0.04, 0.54], t: [0.0, 0.5, 0.02, 0.52], g: [0.55, 0.65, 0.0, 0.1] },
        bob: [0.02, 0.05, 0.08], pitchRun: 0.05, flexRun: 0.03, roll: 0.05, breathe: 0.006,
        neck: ['neck', 'neck2', 'neck3', 'head'], neckDist: [0.3, 0.28, 0.24, 0.18], nod: 0.07, runNeck: 0.25, trotNeck: 0.1,
        eatSplay: [0.16, 0.0], eatPitch: 0.06, eatMax: 2.6, eatY: 0.03, eatDrop: 0.0, chew: 0.05, chewRate: 3.5,
        ears: ['earL', 'earR'], earBack: 0.5,
        tail: ['tail1', 'tail2'], tailSway: 0.15, tailWalk: 0.12, wag: 0.4,
        lookAmp: 0.5,
        // kneeling: the legs folded under the body, the chest pad on the ground, the neck held up
        sleep: { style: 'fold', neck: [0.2, -0.2], tail: [0.2, 0.0], roll: 0, bend: 0.03, front: [0.1, 1.6, 1.4], hind: [0.19, 0, 0.12] },
      },
      // the sculpted calf: its eye sockets grow with the head, so the eyes need not
      modelSpec: { baby: { head: 1.35, muzzle: 0.75, eye: 1.0, ear: 1.2, neck: [0.7, 0.95], body: [0.75, 0.72, 0.68], leg: [1.0, 0.8], tail: 0.7 } },
      // the calf: very long legs, a short body with a tiny hump, a bigger head with big eyes, a shorter neck
      baby: { head: 1.35, muzzle: 0.75, eye: 1.2, ear: 1.2, neck: [0.7, 0.95], body: [0.75, 0.72, 0.68], leg: [1.0, 0.8], tail: 0.7 },
    };
  };

  // ===== round 11: gecko =====
  ids.push('gecko');
  // GECKO (a leopard gecko): a yellow body with black spots, a wide head with big eyes (vertical pupils, real eyelids),
  // bumpy skin, slender toes without sticky pads, a thick banded tail. It walks with its body held up off the ground,
  // waves its tail, does not climb, and sleeps flat with its tail curled round. The hatchling (from a white egg) is
  // banded black and yellow instead of spotted.
  SPEC.gecko = () => {
    const K = { yellow: hex(0xE8C24A), black: hex(0x1E1C1A), belly: hex(0xF0E6D6), band: hex(0xD8D0C8) };
    const fToes = [{ a: -40, len: 0.005, r: 0.0009, claw: 0.0012 }, { a: -12, len: 0.0065, r: 0.0009, claw: 0.0012 }, { a: 12, len: 0.007, r: 0.0009, claw: 0.0012 }, { a: 36, len: 0.0065, r: 0.0009, claw: 0.0012 }, { a: 70, len: 0.0045, r: 0.0008, claw: 0.0012 }];
    const hToes = [{ a: -25, len: 0.005, r: 0.001, claw: 0.0012 }, { a: 0, len: 0.007, r: 0.001, claw: 0.0012 }, { a: 20, len: 0.0085, r: 0.001, claw: 0.0012 }, { a: 42, len: 0.009, r: 0.001, claw: 0.0012 }, { a: 85, len: 0.006, r: 0.0009, claw: 0.0012 }];
    return {
      size: { length: 0.21, height: 0.035, radius: 0.035, eyeHeight: 0.028 },
      tex: [256, 512], rough: 0.7,
      detail: { kind: 'scale', tile: 0.006, amt: 0.25, bump: 0.6, sheen: 0.04 },
      bones: [
        ['hips', null, 0, 0.018, -0.018],
        ['chest', 'hips', 0, 0.019, 0.022],
        ['neck', 'chest', 0, 0.021, 0.042],
        ['head', 'neck', 0, 0.023, 0.052],
        ['tail1', 'hips', 0, 0.017, -0.038],
        ['tail2', 'tail1', 0, 0.015, -0.063],
        ['tail3', 'tail2', 0, 0.012, -0.088],
        ['tail4', 'tail3', 0, 0.009, -0.112],
        ['thighL', 'hips', 0.009, 0.016, -0.022, 1],
        ['shinL', 'thighL', 0.025, 0.022, -0.019, 1],
        ['hmetaL', 'shinL', 0.032, 0.004, -0.027, 1],
        ['hpawL', 'hmetaL', 0.035, 0.002, -0.021, 1],
        ['armL', 'chest', 0.009, 0.017, 0.03, 1],
        ['foreL', 'armL', 0.022, 0.022, 0.03, 1],
        ['fmetaL', 'foreL', 0.027, 0.004, 0.036, 1],
        ['fpawL', 'fmetaL', 0.029, 0.002, 0.042, 1],
      ],
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.01, segs: 14, cap1: 3, capLen1: 0.55, keys: [
          [0, 0.017, -0.035, 0.011, 0.008, 0.007],
          [0, 0.019, -0.02, 0.014, 0.009, 0.009],
          [0, 0.02, 0.0, 0.015, 0.01, 0.009, 2.3],
          [0, 0.02, 0.022, 0.013, 0.009, 0.009],
          [0, 0.021, 0.04, 0.0095, 0.0075, 0.007],
          [0, 0.024, 0.055, 0.012, 0.008, 0.007, 2.3],
          [0, 0.024, 0.065, 0.011, 0.0075, 0.0065],
          [0, 0.022, 0.074, 0.008, 0.0055, 0.005],
          [0, 0.02, 0.08, 0.004, 0.003, 0.003],
        ] },
        { name: 'tail', bones: ['hips', 'tail1', 'tail2', 'tail3', 'tail4'], blend: 0.01, segs: 10, cap1: 2, keys: [
          [0, 0.017, -0.03, 0.01, 0.008, 0.008],
          [0, 0.016, -0.05, 0.011, 0.008, 0.008],
          [0, 0.014, -0.075, 0.009, 0.007, 0.007],
          [0, 0.011, -0.1, 0.006, 0.005, 0.005],
          [0, 0.008, -0.125, 0.003, 0.003, 0.003],
          [0, 0.006, -0.14, 0.001, 0.001, 0.001],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.003, segs: 8, cap1: 2, keys: [
          [0.008, 0.017, 0.03, 0.004, 0.0045, 0.0045],
          [0.016, 0.02, 0.03, 0.003, 0.003, 0.003],
          [0.022, 0.022, 0.03, 0.0028, 0.0028, 0.0028],
          [0.025, 0.012, 0.033, 0.0024, 0.0024, 0.0024],
          [0.028, 0.003, 0.039, 0.002, 0.0015, 0.0015],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.003, segs: 8, cap1: 2, keys: [
          [0.007, 0.016, -0.022, 0.0055, 0.006, 0.006],
          [0.017, 0.02, -0.02, 0.004, 0.004, 0.004],
          [0.025, 0.022, -0.019, 0.0035, 0.0035, 0.0035],
          [0.029, 0.012, -0.024, 0.003, 0.003, 0.003],
          [0.033, 0.003, -0.025, 0.0025, 0.0015, 0.0015],
        ] },
      ],
      paint(P, C) {
        cset(C, K.yellow);
        cmix(C, K.belly, sstep(-0.3, -0.8, P.ny) * 0.9);
        // black spots on the body and the head; the tail ringed with pale bands
        const d = cells(P.x * 260 + 3.3, P.y * 240, P.z * 260);
        cmix(C, K.black, sstep(0.3, 0.24, d) * sstep(-0.6, -0.2, P.ny));
        if (P.part === 'tail') cmix(C, K.band, sstep(0.55, 0.75, Math.sin((P.z + 0.03) * 260)) * 0.7);
        cmul(C, 0.92 + 0.14 * noise(P.x * 1500, P.y * 1500, P.z * 1500));
        C.ro = 0.7;
      },
      // the hatchling: black and yellow bands
      babyPaint(P, C) {
        cset(C, K.yellow);
        cmix(C, K.black, sstep(0.0, 0.3, Math.sin((P.z - 0.005) * 190)));
        cmix(C, K.belly, sstep(-0.3, -0.8, P.ny) * 0.9);
      },
      accent: [
        ...birdToes([0.029, 0.002, 0.042], fToes, 0xD8B860, 'fpawL'),
        ...birdToes([0.035, 0.002, -0.021], hToes, 0xD8B860, 'hpawL'),
      ],
      accentRough: 0.7,
      eyes: [{ bone: 'head', p: [0.0102, 0.0272, 0.0612], r: 0.0041, dir: [0.9, 0.34, 0.26], iris: 0x9A9488, irisR: 0.95, pupil: 'v', pupilR: 0.32 }],
      mouth: [0, 0.0186, 0.0785],
      anim: {
        type: 'legged', walk: 0.35, trot: 0.8, run: 1.5, stride: 0.07, strideMax: 2.2,
        duty: [0.65, 0.52, 0.44], lift: [0.007, 0.007], flexF: 0.5, flexH: 0.5, splay: 1,
        gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.5, 0.5, 0.0] },
        bob: [0.0, 0.0, 0.001], pitchRun: 0.0, flexRun: 0.0, roll: 0.025,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [1, 0.9, -0.3] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [1, 0.9, 0.3] },
        ],
        spine: ['hips', 'chest', 'neck'], wave: 0.16, wavePh: 1.4,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.0, chew: 0.06, chewRate: 9, eatY: 0.003, eatMax: 1.2,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.1, tailWalk: 0.05, wag: 0.35,
        lookAmp: 0.6,
        sleep: { style: 'flat', neck: [0.35, 0.1], tail: [1.3, -0.02] },
      },
      baby: { head: 1.3, eye: 1.18, muzzle: 0.8, body: [1.04, 1.06, 0.9], leg: [0.9, 1.1], tail: 0.85 },
      // the sculpted hatchling: its eye sockets grow with the head, so the eyes need not
      modelSpec: { baby: { eye: 1.0 } },
    };
  };

  // ===== round 11: winged cat (round 17: the Flying lava) =====
  // A house cat with a pair of feathered wings growing from its shoulders. Round 17: Rosemary named it the Flying lava
  // and made it orange: a bright orange tabby with fiery orange wings, red-orange at the feather tips (it was a silver
  // tabby with soft gray barn owl wings; the id is still wingcat). The wings are bird wings (the birds' wing bones and feather blades, stdWing) on the cat's
  // chest; the legged animator folds them along the back on the ground and beats them in flight (anim.wings). The
  // sculpted model (tools/blender/wingcat.py) brings the feathered wing arm and the feather atlas.
  ids.push('wingcat');
  const wingcatWing = (atlas) => stdWing({
    s: 1.35, sh: [0.026, 0.24, 0.086], parent: 'chest', prim: 1.0, wid: 1.25, tip: 0.5, secTip: 0.6, atlas,
    folded: { roll: -30, yaw: 2, pitch: 2 }, foldedPos: [0.01, 0.01, -0.005],
    featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
    primSpread: [70, 8],
    flap: { amp: 50, rate: 3.6, upFold: 0.35, twist: 10, glide: 3 },
    cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 },
  });
  SPEC.wingcat = () => {
    const s = SPEC.cat(), W = wingcatWing(false), WA = wingcatWing(true), tabby = s.paint;
    s.bones.push(...W.bones);
    // round 17: the Flying lava (Rosemary's name for it; it was a silver tabby): for the procedural body a bright orange
    // tabby with deep red-orange stripes and a golden chin (tools/blender/wingcat.py paints the sculpted one)
    s.paint = (P, C) => {
      tabby(P, C);
      const l = lum(C);
      cset(C, l < 0.3 ? mixc(hex(0x701404), hex(0xB0360A), sstep(0.06, 0.3, l)) : mixc(hex(0xD8601A), hex(0xF4BE62), sstep(0.34, 0.75, l)));
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0xE88A3A), 0.3); C.fl = Math.min(1, C.fl * 1.4 + 0.15); };
    s.eyes[0].iris = 0x8CAE48; s.eyes[0].lid = [0.7, -0.72, 0.2];
    // a mammal: it blinks with the upper lid (spec.feathers alone would make it blink like a bird)
    s.lowerBlink = false;
    // round 17: fiery orange feathers, red-orange toward the tips, golden at the base (they were barn owl grays)
    const K = { gray: hex(0xE4641A), grayDk: hex(0xA82A08), pale: hex(0xF09838), white: hex(0xF6BC56) };
    s.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.8,
      // round 17: the model's blades are light golden orange underneath (seen from below in flight)
      under: [0xFFA634, 0.8],
      list: (md ? WA : W).feathers,
      paint(u, t, C) {
        const k = Math.floor(u * FNC), sx = fract(u * FNC);
        if (k === 0 || k === 1) { vane(sx, t, C, K.gray, K.grayDk, K.white); cmix(C, K.white, (1 - t) * 0.5); cmix(C, K.grayDk, sstep(0.6, 1.0, t) * 0.6); }
        else { vane(sx, t, C, K.gray, K.pale, K.grayDk); cmix(C, K.grayDk, sstep(0.7, 1.0, t) * 0.4); }
      },
      babyPaint: downFeather(hex(0xF0A448), hex(0xF8C870), null),
    });
    // kittens: small fluffy wings
    s.baby.wing = 0.5;
    s.modelSpec.baby.wing = 0.5;
    // flying: wingbeats with glides between, the front paws tucked under the chest and the hind legs stretched back
    // ([up, forward] in leg heights, flex, toe curl), the tail streaming out behind, the body bobbing with each beat
    s.anim.wings = { wing: W.wing, every: 4.5, beats: 5, climb: 0.6, bob: 0.008, legs: { f: [0.36, 0.12, 1.9, 1.0], h: [0.3, -0.42, 0.25, 0.9] } };
    s.anim.tailAir = [0.32, 0.14, 0.06];
    return s;
  };

  // ===== round 11: unicorn =====
  // A white horse (light dapples, a pale gray muzzle, dark eyes) with a long spiral horn, a long flowing mane and
  // tail with a soft pastel sheen at the tips, feathered hooves and big white swan's wings that fold along its sides
  // and beat slowly in flight. The horse's skeleton and gaits, plus the horn bone (the game scales it away on a foal,
  // which keeps the horn's stub as a nub) and the birds' wing bones on the chest, as the winged cat's (anim.wings).
  ids.push('unicorn');
  // the horn: its base on the forehead between the eyes, pointing up and forward; the bone sits on top of the stub
  const UNI_HORN = { base: [0, 1.881, 1.17], dir: [0, 0.82, 0.57], len: 0.5, stub: 0.045 };
  const unicornWing = (atlas) => stdWing({
    s: 6.0, sh: [0.1, 1.6, 0.3], parent: 'chest', prim: 0.9, wid: 1.3, tip: 0.45, secTip: 0.6, atlas,
    folded: { roll: -40, yaw: 2, pitch: 2 }, foldedPos: [0.06, 0.02, -0.02],
    featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
    primSpread: [68, 2],
    flap: { amp: 40, rate: 1.5, upFold: 0.3, twist: 7, glide: 3 },
    cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 },
  });
  SPEC.unicorn = () => {
    const s = SPEC.horse(), W = unicornWing(false), WA = unicornWing(true), H = UNI_HORN;
    const hp = (t) => [H.base[0] + H.dir[0] * t, H.base[1] + H.dir[1] * t, H.base[2] + H.dir[2] * t];
    s.bones.push(['horn', 'head', ...hp(H.stub)], ...W.bones);
    // taller than the horse by its horn
    s.size = Object.assign({}, s.size, { height: 2.3 });
    s.lowerBlink = false;
    const K = { white: hex(0xE8E6E2), shade: hex(0xC9C7C4), dapple: hex(0xD2D1CE), muzzle: hex(0x9C9696), hoof: hex(0xBDB3A2), hair: hex(0xF2F0EC) };
    // a white coat with light dapples, a pale gray muzzle, pale hooves (the procedural body; the model paints its own)
    s.paint = (P, C) => {
      cset(C, K.white);
      cmix(C, K.shade, sstep(-0.3, -0.9, P.ny) * 0.5);
      cmix(C, K.dapple, sstep(0.55, 0.75, noise(P.x * 9, P.y * 9, P.z * 9)) * 0.5);
      if (P.part === 'head') cmix(C, K.muzzle, sstep(1.36, 1.42, P.z) * 0.9);
      if (P.part === 'hleg' || P.part === 'fleg') cmix(C, K.hoof, sstep(0.105, 0.092, P.y));
      if (P.part === 'mane' || P.part === 'forelock' || P.part === 'tail') { cset(C, K.hair); cmix(C, hex(0xE8D2EC), sstep(0.6, 0.9, grain(P, 30, 60)) * 0.4); }
      if (P.part === 'ear') cmix(C, hex(0x8A7E7A), sstep(0.0, 0.6, P.nz) * 0.6);
      C.ro = P.part === 'mane' || P.part === 'tail' ? 0.5 : 0.62; C.fl = 0.3;
    };
    s.eyes[0].lidCol = 0x9A9490;
    // the horn for the procedural body: a tapering tube on the horn bone
    const hpts = [], hrad = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; hpts.push(hp(H.stub * 0.5 + (H.len - H.stub * 0.5) * t)); hrad.push(lerp(0.036, 0.004, t)); }
    s.accent.push({ kind: 'tube', bone: 'horn', pts: hpts, radii: hrad, segs: 8, col: 0xEDE2C8 });
    const KF = { white: hex(0xF4F3F0), shade: hex(0xD6D6D4), edge: hex(0xFFFFFF) };
    s.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.75,
      list: (md ? WA : W).feathers,
      paint(u, t, C) { const sx = fract(u * FNC); vane(sx, t, C, KF.white, KF.shade, KF.edge); },
      babyPaint: downFeather(hex(0xEDEBE6), hex(0xF8F7F4), null),
    });
    // foal: small wings (and the horn bone scaled away: only the stub shows)
    s.baby.wing = 0.45;
    s.anim.wings = { wing: W.wing, every: 6, beats: 3, climb: 0.6, bob: 0.03, legs: { f: [0.42, 0.06, 2.1, 1.0], h: [0.26, -0.32, 0.5, 0.8] } };
    s.anim.tailAir = [0.55, 0.2, 0.1];
    return s;
  };

  // ===== round 15: zebra =====
  // A plains zebra (Burchell's): the horse refitted smaller and stockier, about 1.33 m at the shoulder and 2.3 m from
  // the nose to the rump. zebraFit maps a horse rig point to the zebra's: an overall scale s, the legs shorter (kL)
  // between the pasterns and the body (the hooves and the body keep their shape), a little wider (kx) and longer (kz).
  // On the horse's skeleton and gaits: a short upright striped mane, big round ears, a thin tail with a black tassel,
  // and the stripes. The sculpted model is tools/blender/zebra.py (the same numbers).
  ids.push('zebra');
  const ZEB = { s: 0.87, kL: 0.86, kx: 1.04, kz: 1.03 };
  const zebY = (y) => y + (ZEB.kL - 1) * DOGI(0.24, 0.34, y) + (1 - ZEB.kL) * DOGI(0.98, 1.18, y);
  const zebP = (p) => [ZEB.s * ZEB.kx * p[0], ZEB.s * zebY(p[1]), ZEB.s * ZEB.kz * p[2]];
  // a zebra rig point back to the horse's (for the fallback paint)
  const zebH = (x, y, z) => {
    let h = y / ZEB.s;
    for (let i = 0; i < 4; i++) h -= (zebY(h) - y / ZEB.s) / (1 + (ZEB.kL - 1) * sstep(0.24, 0.34, h) + (1 - ZEB.kL) * sstep(0.98, 1.18, h));
    return [x / (ZEB.s * ZEB.kx), h, z / (ZEB.s * ZEB.kz)];
  };
  // the stripes of the fallback body (horse units): 1 on a black stripe. Vertical on the barrel, bands round the neck,
  // nearly level over the haunch and rings down the legs
  const zebStripe = (P) => {
    const [x, y, z] = zebH(P.x, P.y, P.z), ax = Math.abs(x);
    const leg = sstep(1.02, 0.88, y);
    let ph = (0.25 - z) / 0.14;
    const nk = sstep(0.3, 0.65, z) * sstep(1.2, 1.45, y);
    ph = lerp(ph, (z * 0.75 + (y - 1.3) * 0.66) / 0.15 - 4.73, nk);
    ph = lerp(ph, y / 0.1, leg);
    if (P.part === 'head') ph = Math.atan2(ax, (y - 1.68) * 0.6 + (z - 1.2) * 0.8) * 0.1 / 0.04;
    ph += (noise(x * 9, y * 9, z * 9) - 0.5) * 0.3;
    const u = fract(ph), b = leg > 0.5 ? 0.42 : 0.52;
    let k = sstep(0.05, 0, Math.abs(u - b * 0.5) - b * 0.5);
    // the dark line along the spine and under the belly
    k = Math.max(k, sstep(0.03, 0.015, ax) * sstep(0.6, 0.8, P.ny) * sstep(0.45, 0.35, z), sstep(0.05, 0.03, ax) * sstep(-0.6, -0.8, P.ny) * sstep(1.1, 1.0, y));
    return k;
  };
  SPEC.zebra = () => {
    const s = SPEC.horse(), k = ZEB.s;
    s.bones = s.bones.map((b) => { const o = b.slice(), p = zebP(b.slice(2, 5)); o[2] = p[0]; o[3] = p[1]; o[4] = p[2]; return o; });
    // the fallback lofts: an upright mane, big round ears, a thin tail ending in a tassel (horse units), then refitted
    const fur = s.fur.filter((fp) => fp.name !== 'forelock');
    for (const fp of fur) {
      if (fp.name === 'mane') fp.keys = [[0, 1.66, 0.44, 0.02, 0.07, 0.03], [0, 1.8, 0.64, 0.022, 0.11, 0.03], [0, 1.9, 0.82, 0.022, 0.11, 0.03], [0, 1.97, 0.95, 0.02, 0.09, 0.03], [0, 2.0, 1.03, 0.018, 0.06, 0.03]];
      if (fp.name === 'tail') fp.keys = [[0, 1.5, -0.94, 0.04, 0.045, 0.045], [0, 1.44, -1.01, 0.034, 0.036, 0.036], [0, 1.3, -1.08, 0.028, 0.03, 0.03], [0, 1.12, -1.12, 0.024, 0.026, 0.026], [0, 0.98, -1.13, 0.04, 0.045, 0.045], [0, 0.84, -1.13, 0.055, 0.06, 0.06], [0, 0.72, -1.125, 0.03, 0.032, 0.032]];
      if (fp.name === 'ear') { const B = fp.keys[0]; fp.keys = fp.keys.map((q, i) => [B[0] + (q[0] - B[0]) * 1.3, B[1] + (q[1] - B[1]) * 1.3, B[2] + (q[2] - B[2]) * 1.3, q[3] * (i === 3 ? 4 : 1.45), q[4] * 1.2, q[5] * 1.2]); }
      fp.keys = fp.keys.map((q) => { const p = zebP(q); return [p[0], p[1], p[2], q[3] * k * ZEB.kx, q[4] * k, q[5] * k].concat(q.slice(6)); });
    }
    s.fur = fur;
    s.shell = Object.assign({}, s.shell, { parts: ['mane', 'tail'], len: 0.02 });
    s.accent = s.accent.map((a) => Object.assign({}, a, { c: zebP(a.c), r: a.r * k }));
    s.eyes = s.eyes.map((e) => Object.assign({}, e, { p: zebP(e.p), r: e.r * k, iris: 0x24140C, lidCol: 0x1C1816 }));
    s.mouth = zebP(s.mouth);
    s.size = { length: +(2.3 * k * ZEB.kz).toFixed(3), height: +zebP([0, 2.17, 0])[1].toFixed(3), radius: +(0.5 * k * ZEB.kx).toFixed(3), eyeHeight: +s.eyes[0].p[1].toFixed(3) };
    const K = { white: hex(0xE8E4DA), black: hex(0x1A1716), muzzle: hex(0x221E1C), hoof: hex(0x2A2624), brown: hex(0x5A3E2A), cream: hex(0xEDE2CC) };
    s.paint = (P, C) => {
      cset(C, K.white);
      if (P.part === 'tail') cmix(C, K.black, P.y < zebP([0, 1.0, 0])[1] ? 1 : zebStripe(P));
      else if (P.part === 'ear') { const u = P.arc / 0.175; cmix(C, K.black, sstep(0.55, 0.65, u) * sstep(0.85, 0.75, u) + sstep(0.88, 0.95, u)); }
      else cmix(C, K.black, zebStripe(P));
      if (P.part === 'head') cmix(C, K.muzzle, sstep(zebP([0, 0, 1.36])[2], zebP([0, 0, 1.41])[2], P.z));
      if (P.part === 'hleg' || P.part === 'fleg') cmix(C, K.hoof, sstep(0.105 * k, 0.092 * k, P.y));
      C.ro = 0.66; C.fl = P.part === 'mane' || P.part === 'tail' ? 1 : 0.3;
    };
    // a foal's stripes are brown and its white is creamy
    s.babyPaint = (P, C) => { const d = 1 - (C.r + C.g + C.b) / 3; cmix(C, K.cream, (1 - d) * 0.6); cmix(C, K.brown, sstep(0.5, 0.8, d) * 0.85); C.fl = 1; };
    // the foal: long legs for its size, a big head, a short body
    s.baby = { head: 1.35, muzzle: 0.72, eye: 1.12, ear: 0.82, neck: [0.74, 1.12], body: [0.95, 0.9, 0.78], leg: [1.08, 1.02], tail: 0.5 };
    const A = s.anim;
    for (const n of ['stride', 'strideMax', 'floatDepth', 'eatDrop']) A[n] *= 0.82;
    A.lift = A.lift.map((v) => v * 0.82); A.bob = A.bob.map((v) => v * 0.82); A.eatSplay = A.eatSplay.map((v) => v * 0.82);
    Object.assign(A, { walk: 1.6, trot: 3.3, canter: 5.3, run: 8.2 });
    return s;
  };

  // ===== round 11: lion =====
  // The lion, the tiger and the leopard on the big-cat scaler (bigCat above; tools/blender/panthera.py with lion.py,
  // tiger.py and leopard.py): the cat's skeleton scaled by k with the species' own tail (bones and the fallback's tail
  // in cat units, as in its .py file), round pupils, a big cat's unhurried walk and short charge, asleep flat out.
  // bigPanthera() is shared by the three; o: tb (tail bones: name, parent, y, z), tail (fallback loft: y, z, r),
  // length (nose to tail tip), iris, nose, shell (fur length), baby, modelBaby, anim(A) (overrides)
  const bigPanthera = (k, o) => {
    const s = bigCat(k);
    s.bones = s.bones.filter((b) => b[0].indexOf('tail') !== 0).concat(o.tb.map((t) => [t[0], t[1], 0, t[2] * k, t[3] * k]));
    s.size.length = o.length * k;
    const tl = s.fur.find((fp) => fp.name === 'tail');
    tl.bones = ['rump'].concat(o.tb.map((t) => t[0]));
    tl.keys = o.tail.map((q) => [0, q[0] * k, q[1] * k, q[2] * k, q[2] * k, q[2] * k]);
    // the fallback lofts: a heavier body and forelegs
    for (const fp of s.fur) if (fp.name === 'body' || fp.name === 'fleg') fp.keys = fp.keys.map((q) => [q[0], q[1], q[2], q[3] * 1.15, q[4] * 1.15, q[5] * 1.15]);
    Object.assign(s.eyes[0], { iris: o.iris, pupil: 'round', pupilR: 0.36, r: s.eyes[0].r * 0.82 });
    s.accent[0].col = o.nose;
    s.shell.len = o.shell * k;
    s.baby = Object.assign({}, s.baby, { head: 1.75, ear: 1.2, leg: [0.7, 1.28], tail: 0.6 }, o.baby);
    s.modelSpec = { baby: Object.assign({ eye: 1.04, fluff: 0, leg: [0.7, 1.04], body: [1.12, 1.12, 0.74] }, o.modelBaby) };
    const A = s.anim;
    Object.assign(A, {
      walk: 1.2, trot: 2.8, run: 9.0, maxRate: 3.5, roll: 0.025, nod: 0.03, trotNeck: 0.08, runNeck: 0.18,
      tail: o.tb.map((t) => t[0]), tailWalk: 0.04, tailSway: 0.06, tailFlick: 0.15, wag: 0.06,
      sleep: { style: 'flat', neck: [0.3, 0.5], tail: [0.4, 0.0] },
    }, o.anim ? o.anim(A) : {});
    delete A.tailWalkLift;
    return s;
  };
  ids.push('lion');
  SPEC.lion = () => {
    const k = 4.2;
    const s = bigPanthera(k, {
      // the tail hangs back and down, the tuft at its end (tools/blender/lion.py)
      tb: [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.175, -0.251], ['tail3', 'tail2', 0.118, -0.311]],
      tail: [[0.207, -0.18, 0.013], [0.188, -0.232, 0.0115], [0.149, -0.282, 0.0102], [0.106, -0.321, 0.0093], [0.074, -0.349, 0.0124], [0.057, -0.37, 0.0114]],
      length: 0.665, iris: 0xB8822E, nose: 0x9C6252, shell: 0.03,
      // round 16b: the sculpt's muzzle is longer now; a cub's is shorter (the winged lion's cub too)
      modelBaby: { muzzle: 0.78 },
      anim: (A) => ({
        ...bigCatSwim(k),   // round 17 (the winged lion too)
        tailIdle: [-0.5, -0.15, 0.3], tailRun: [0.2, 0.1, 0.1], tailFlick: 0.2,
        sit: Object.assign({}, A.sit, { tail: [0.6, 0.3, 0.2], tailYaw: [0.3, 0.4, 0.4], wrap: [0.6, 1.0, 1.4], wrapY: [0.0, 0.0, 0.0] }),
      }),
    });
    // the mane: the fallback's, and the sculpted mane takes its skin weights from it
    s.fur.push({ name: 'mane', bones: ['chest', 'neck', 'neck2', 'head'], blend: 0.03 * k, segs: 14, cap0: 2, cap1: 2, keys: [
      [0, 0.215, 0.06, 0.058, 0.04, 0.06], [0, 0.226, 0.11, 0.07, 0.06, 0.08], [0, 0.245, 0.15, 0.076, 0.07, 0.085], [0, 0.262, 0.172, 0.078, 0.065, 0.075], [0, 0.272, 0.188, 0.062, 0.05, 0.055],
    ].map((q) => q.map((v) => v * k)) });
    s.shell.parts = s.shell.parts.concat(['mane']);
    const K = { ground: hex(0xB4884E), back: hex(0x9A7444), white: hex(0xE2D6BE), mane: hex(0x80592F), dark: hex(0x2A1E16) };
    s.paint = (P, C) => {
      cset(C, K.ground); cmix(C, K.back, sstep(0.3, 0.9, P.ny) * 0.5); cmix(C, K.white, sstep(-0.2, -0.7, P.ny) * 0.75);
      if (P.part === 'mane') { cset(C, K.mane); cmix(C, K.dark, sstep(0.45, 0.65, noise(P.x * 30, P.y * 12, P.z * 30)) * 0.6); }
      if (P.part === 'tail') cmix(C, K.dark, sstep(P.len - 0.14 * k, P.len - 0.1 * k, P.arc));
      if (P.part === 'ear') cset(C, K.dark);
      C.ro = 0.86; C.fl = P.part === 'mane' ? 1 : 0.5;
    };
    s.babyPaint = (P, C) => { if (P.part === 'mane') cset(C, hex(0xAC8E66)); cmix(C, hex(0xA08866), 0.3); C.fl = 1; };
    return s;
  };

  // ===== round 11: tiger =====
  ids.push('tiger');
  SPEC.tiger = () => {
    const k = 4.0;
    const s = bigPanthera(k, {
      // the house cat's tail, thicker (tools/blender/tiger.py)
      tb: [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.185, -0.28], ['tail3', 'tail2', 0.15, -0.36]],
      tail: [[0.207, -0.18, 0.0145], [0.193, -0.245, 0.0128], [0.167, -0.32, 0.0116], [0.13, -0.395, 0.0104], [0.106, -0.443, 0.0082]],
      length: 0.74, iris: 0xD49A30, nose: 0xC08474, shell: 0.012,
      // round 16b: a cub's muzzle shorter than the new sculpt's
      modelBaby: { muzzle: 0.8 },
      anim: (A) => ({
        tailIdle: [-0.45, 0.05, 0.45], tailRun: [0.15, 0.0, 0.1],
        // swimming low in the water, the head held up, paddling with all four legs
        floatDepth: 0.23 * k, swimHead: -0.3, swimPitch: -0.04, paddle: 1.0,
        sit: Object.assign({}, A.sit, { tail: [0.7, 0.3, 0.2], tailYaw: [0.3, 0.5, 0.5], wrap: [0.8, 1.6, 2.2], wrapY: [0.05, 0.0, -0.02] }),
      }),
    });
    const K = { ground: hex(0xB8622A), white: hex(0xECE6DA), stripe: hex(0x141010) };
    s.paint = (P, C) => {
      cset(C, K.ground); cmix(C, K.white, sstep(-0.2, -0.6, P.ny) * 0.85);
      cmix(C, K.stripe, sstep(0.75, 0.9, Math.sin((P.z / k) * 300 + 3 * noise(P.x * 8, P.y * 8, P.z * 8))) * 0.9);
      if (P.part === 'ear') cset(C, K.stripe);
      C.ro = 0.86; C.fl = 0.5;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0xC07E48), 0.25); C.fl = 1; };
    return s;
  };

  // ===== round 11: leopard =====
  ids.push('leopard');
  SPEC.leopard = () => {
    const k = 2.7;
    const s = bigPanthera(k, {
      // the long tail on four bones, hanging low, the tip curled up (tools/blender/leopard.py)
      tb: [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.168, -0.278], ['tail3', 'tail2', 0.118, -0.36], ['tail4', 'tail3', 0.083, -0.44]],
      tail: [[0.207, -0.18, 0.0125], [0.18, -0.255, 0.0118], [0.128, -0.343, 0.011], [0.087, -0.42, 0.0102], [0.084, -0.478, 0.0092], [0.105, -0.505, 0.005]],
      length: 0.8, iris: 0xB8B03C, nose: 0xB0786A, shell: 0.012,
      anim: (A) => ({
        walk: 1.0, trot: 2.5, run: 9.0, maxRate: 4.2,
        ...bigCatSwim(k),   // round 17
        tailIdle: [0.0, 0.05, 0.15, 0.3], tailRun: [0.35, 0.05, -0.1, -0.15],
        climb: Object.assign({}, A.climb, { tail: [-0.3, -0.05, 0, 0] }),
        sit: Object.assign({}, A.sit, { tail: [0.9, 0.2, 0.1, 0.05], tailYaw: [0.5, 0.8, 0.8, 0.8], wrap: [1.2, 2.3, 3.0, 3.5], wrapY: [0.1, 0.0, -0.02, -0.02] }),
      }),
    });
    const K = { ground: hex(0xB88C48), white: hex(0xE8E0CC), spot: hex(0x1C1612) };
    s.paint = (P, C) => {
      cset(C, K.ground); cmix(C, K.white, sstep(-0.2, -0.7, P.ny) * 0.85);
      cmix(C, K.spot, sstep(0.62, 0.7, noise(P.x * 60, P.y * 60, P.z * 60)) * 0.85);
      if (P.part === 'ear') cset(C, K.spot);
      C.ro = 0.86; C.fl = 0.5;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0x9A8C76), 0.4); C.fl = 1; };
    return s;
  };

  // ===== round 11: bearded dragon =====
  // The round 11 lizards (bearded dragon, green iguana, chameleon, Komodo dragon) share lizardKin(o): a lizard laid out
  // in base units (an animal about half a meter long, as tools/blender/lizkit.py lays out its sculpt) and scaled by
  // o.k. o.bones: the lizard's bones in base units (any number of tail bones, extra bones of the species' own);
  // o.body: the loft rows of the species' Blender file (z, top, height of the widest line, bottom, half width,
  // exponents), which make the procedural body (the body without the model, and the rig the sculpt is fitted to);
  // o.tailKeys: the tail's own loft keys (x, y, z, half width, up, down: a curled tail); o.legR: radii of the
  // procedural legs [front, hind]; o.col: { base, dark, belly } paint colors; o.eye, o.mouth (base
  // units); o.size, o.anim (game meters, over the lizard's walk); o.baby. Every other field is copied over the result.
  const lizardKin = (o) => {
    const k = o.k, s3 = (p) => p.map((v) => v * k);
    const P = {};
    for (const b of o.bones) P[b[0]] = b.slice(2, 5);
    const tails = o.bones.map((b) => b[0]).filter((n) => /^tail\d+$/.test(n));
    const row = (r) => [0, r[2] * k, r[0] * k, r[4] * k, (r[1] - r[2]) * k, (r[2] - r[3]) * k, Math.max(2, Math.min(r[5], 2.4))];
    const legKeys = (names, r, front) => {
      const p = names.map((n) => s3(P[n])), mid = [0, 1, 2].map((i) => lerp(p[1][i], p[2][i], 0.5));
      const root = [p[0][0] * 0.6, p[0][1], p[0][2]];
      return [[...root, r * 1.25, r * 1.25, r * 1.25], [...p[0], r * 1.1, r * 1.1, r * 1.1], [...p[1], r, r, r], [...mid, r * 0.8, r * 0.8, r * 0.8], [...p[2], r * 0.7, r * 0.6, r * 0.6], [...p[3], r * 0.62, r * 0.45, r * 0.5]];
    };
    const C = o.col;
    const spec = {
      size: o.size,
      tex: [256, 512], rough: 0.75,
      detail: { kind: 'scale', tile: 0.01 * k, amt: 0.25, bump: 0.6, sheen: 0.03 },
      bones: o.bones.map((b) => [b[0], b[1], b[2] * k, b[3] * k, b[4] * k, b[5]]),
      fur: [
        { name: 'body', bones: ['hips', 'chest', 'neck', 'head'], blend: 0.02 * k, segs: 14, cap1: 3, capLen1: 0.55, keys: o.body.filter((r) => r[0] >= o.zTail - 0.015).map(row) },
        { name: 'tail', bones: ['hips', ...tails], blend: 0.02 * k, segs: 10, cap1: 2, keys: o.tailKeys ? o.tailKeys.map((r) => [r[0] * k, r[1] * k, r[2] * k, r[3] * k, r[4] * k, r[5] * k, 2]) : o.body.filter((r) => r[0] <= o.zTail + 0.015).map(row).reverse() },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.005 * k, segs: 8, cap1: 2, keys: legKeys(['armL', 'foreL', 'fmetaL', 'fpawL'], o.legR[0] * k, true) },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.005 * k, segs: 8, cap1: 2, keys: legKeys(['thighL', 'shinL', 'hmetaL', 'hpawL'], o.legR[1] * k, false) },
      ],
      paint(Pp, Cc) {
        cset(Cc, C.base);
        cmix(Cc, C.belly, sstep(-0.3, -0.8, Pp.ny) * 0.85);
        const d = cells(Pp.x * 60 / k + 3.3, Pp.y * 60 / k, Pp.z * 40 / k);
        cmix(Cc, C.dark, sstep(0.3, 0.12, d) * sstep(-0.2, 0.4, Pp.ny) * 0.7);
        const fine = noise(Pp.x * 900 / k, Pp.y * 900 / k, Pp.z * 900 / k);
        cmul(Cc, 0.9 + 0.2 * fine);
        Cc.ro = 0.75 + 0.1 * fine;
      },
      accent: [
        ...birdToes(s3(P.fpawL), o.toes[0].map((t) => Object.assign({}, t, { len: t.len * k, r: t.r * k, claw: t.claw * k })), o.toeCol, 'fpawL'),
        ...birdToes(s3(P.hpawL), o.toes[1].map((t) => Object.assign({}, t, { len: t.len * k, r: t.r * k, claw: t.claw * k })), o.toeCol, 'hpawL'),
      ],
      accentRough: 0.7,
      eyes: [Object.assign({ bone: 'head' }, o.eye, { p: s3(o.eye.p), r: o.eye.r * k })],
      mouth: s3(o.mouth),
      anim: Object.assign({
        type: 'legged', walk: 0.9, trot: 1.8, run: 3.2, stride: 0.15 * k, strideMax: 2.2,
        duty: [0.62, 0.5, 0.42], lift: [0.012 * k, 0.012 * k], flexF: 0.5, flexH: 0.5, splay: 1,
        gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.5, 0.5, 0.0] },
        bob: [0.0, 0.0, 0.002 * k], pitchRun: 0.0, flexRun: 0.0, roll: 0.03,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [1, 0.9, -0.3] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [1, 0.9, 0.3] },
        ],
        spine: ['hips', 'chest', 'neck'], wave: 0.24, wavePh: 1.4,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], nod: 0.0, chew: 0.06, chewRate: 10, eatY: 0.004 * k, eatMax: 1.2,
        tail: tails, tailSway: 0.08, tailWalk: 0.0,
        floatDepth: 0.02 * k, swimHead: -0.25, swimPitch: -0.05, paddleR: 0.6, lookAmp: 0.5, pushups: 0.012 * k,
        sleep: { style: 'flat', neck: [0.4, 0.15], tail: [1.2, -0.02] }, wag: 0.25,
      }, o.anim),
      baby: o.baby,
    };
    for (const key in o) if (!['k', 'bones', 'body', 'tailKeys', 'zTail', 'legR', 'col', 'eye', 'mouth', 'size', 'anim', 'baby', 'toes', 'toeCol'].includes(key)) spec[key] = o[key];
    return spec;
  };
  ids.push('beardeddragon');
  // BEARDED DRAGON (a central bearded dragon, 50 cm): a wide flat body, a broad triangular head with spiky jaw angles,
  // the spiny beard under the throat, a fringe of soft spikes along each flank, stout legs. Sandy tan to orange with two
  // rows of darker blotches down the back and a banded tail. It bobs its head and does push-ups while it stands.
  SPEC.beardeddragon = () => lizardKin({
    k: 1,
    size: { length: 0.5, height: 0.054, radius: 0.07, eyeHeight: 0.046 },
    bones: [
      ['hips', null, 0, 0.034, -0.05],
      ['chest', 'hips', 0, 0.036, 0.062],
      ['neck', 'chest', 0, 0.038, 0.088],
      ['head', 'neck', 0, 0.04, 0.108],
      ['tail1', 'hips', 0, 0.031, -0.095],
      ['tail2', 'tail1', 0, 0.025, -0.155],
      ['tail3', 'tail2', 0, 0.019, -0.215],
      ['tail4', 'tail3', 0, 0.0135, -0.27],
      ['thighL', 'hips', 0.022, 0.03, -0.058, 1],
      ['shinL', 'thighL', 0.06, 0.037, -0.054, 1],
      ['hmetaL', 'shinL', 0.073, 0.0085, -0.07, 1],
      ['hpawL', 'hmetaL', 0.077, 0.005, -0.058, 1],
      ['armL', 'chest', 0.024, 0.031, 0.064, 1],
      ['foreL', 'armL', 0.05, 0.037, 0.064, 1],
      ['fmetaL', 'foreL', 0.059, 0.0085, 0.074, 1],
      ['fpawL', 'fmetaL', 0.062, 0.005, 0.082, 1],
    ],
    // the loft rows of tools/blender/beardeddragon.py
    body: [
      [-0.331, 0.0094, 0.0082, 0.007, 0.0009, 2.2], [-0.29, 0.014, 0.0106, 0.0068, 0.0034, 2.3], [-0.25, 0.0184, 0.0136, 0.008, 0.0052, 2.3],
      [-0.2, 0.024, 0.0176, 0.0102, 0.0078, 2.3], [-0.15, 0.0298, 0.0218, 0.0128, 0.011, 2.3], [-0.112, 0.035, 0.025, 0.0144, 0.0152, 2.3],
      [-0.087, 0.0398, 0.0272, 0.015, 0.0215, 2.3], [-0.066, 0.0446, 0.0286, 0.0148, 0.0305, 2.4], [-0.042, 0.049, 0.0296, 0.014, 0.0385, 2.5],
      [-0.012, 0.0526, 0.0302, 0.013, 0.0445, 2.6], [0.018, 0.0534, 0.0306, 0.0132, 0.044, 2.6], [0.043, 0.0526, 0.0312, 0.0144, 0.0385, 2.5],
      [0.063, 0.0512, 0.0318, 0.016, 0.0318, 2.4], [0.08, 0.049, 0.0324, 0.0178, 0.0228, 2.3], [0.096, 0.05, 0.0332, 0.019, 0.0262, 2.4],
      [0.11, 0.0512, 0.034, 0.0204, 0.029, 2.5], [0.124, 0.0506, 0.035, 0.0222, 0.0262, 2.5], [0.139, 0.0478, 0.0356, 0.0244, 0.022, 2.4],
      [0.146, 0.0462, 0.0354, 0.0254, 0.0198, 2.4], [0.152, 0.0442, 0.0348, 0.0266, 0.0168, 2.4], [0.157, 0.042, 0.034, 0.0278, 0.0132, 2.3], [0.1605, 0.0398, 0.0334, 0.029, 0.0084, 2.1],
    ],
    zTail: -0.082, legR: [0.0068, 0.0085],
    col: { base: hex(0xC49A62), dark: hex(0x7A5838), belly: hex(0xE4D3A8) },
    toes: [
      [{ a: -38, len: 0.0105, r: 0.0019, claw: 0.0022 }, { a: -12, len: 0.014, r: 0.0019, claw: 0.0022 }, { a: 12, len: 0.0155, r: 0.0019, claw: 0.0022 }, { a: 36, len: 0.0145, r: 0.0019, claw: 0.0022 }, { a: 70, len: 0.0095, r: 0.0018, claw: 0.002 }],
      [{ a: -22, len: 0.011, r: 0.002, claw: 0.0022 }, { a: 2, len: 0.0165, r: 0.002, claw: 0.0022 }, { a: 22, len: 0.021, r: 0.002, claw: 0.0022 }, { a: 42, len: 0.023, r: 0.002, claw: 0.0022 }, { a: 98, len: 0.0145, r: 0.0019, claw: 0.002 }],
    ],
    toeCol: 0x9A7A52,
    eye: { p: [0.015, 0.0416, 0.1415], r: 0.0037, dir: [0.92, 0.28, 0.22], iris: 0xA8742E, irisR: 0.92, pupilR: 0.46, rim: 0x2A1A0E },
    mouth: [0, 0.0312, 0.159],
    anim: { walk: 0.8, trot: 1.6, run: 3.0, stride: 0.17, lift: [0.01, 0.009], flexH: 0.32, wave: 0.16, tailSway: 0.06, pushups: 0.01, eatY: 0.004 },
    // hatchling: a big head and eyes, a short snout, a slimmer body
    baby: { head: 1.35, eye: 1.12, muzzle: 0.8, body: [0.96, 1.04, 0.9], leg: [0.88, 1.06], tail: 0.92 },
  });

  // ===== round 11: green iguana =====
  ids.push('iguana');
  // GREEN IGUANA (1.5 m, two thirds of it the whip tail): a deep head with full jowls and the big round shield below
  // the ear, a dewlap, a crest of spines down the back, long toes. Climbs and swims (legs tucked, the tail sweeping).
  // The hatchling is a separate size (size.baby): about 32 cm in the game, a big head and eyes, bright green.
  SPEC.iguana = () => lizardKin({
    k: 3,
    size: { length: 1.5, height: 0.15, radius: 0.13, eyeHeight: 0.125, baby: { length: 0.75, height: 0.075, radius: 0.065, eyeHeight: 0.064, float: 0.055 } },
    bones: [
      ['hips', null, 0, 0.031, -0.028],
      ['chest', 'hips', 0, 0.033, 0.046],
      ['neck', 'chest', 0, 0.036, 0.066],
      ['head', 'neck', 0, 0.04, 0.082],
      ['tail1', 'hips', 0, 0.029, -0.058],
      ['tail2', 'tail1', 0, 0.025, -0.105],
      ['tail3', 'tail2', 0, 0.0205, -0.16],
      ['tail4', 'tail3', 0, 0.016, -0.22],
      ['tail5', 'tail4', 0, 0.012, -0.285],
      ['tail6', 'tail5', 0, 0.009, -0.34],
      ['thighL', 'hips', 0.011, 0.028, -0.032, 1],
      ['shinL', 'thighL', 0.037, 0.033, -0.03, 1],
      ['hmetaL', 'shinL', 0.046, 0.0055, -0.042, 1],
      ['hpawL', 'hmetaL', 0.049, 0.003, -0.032, 1],
      ['armL', 'chest', 0.012, 0.029, 0.047, 1],
      ['foreL', 'armL', 0.031, 0.032, 0.046, 1],
      ['fmetaL', 'foreL', 0.037, 0.0055, 0.054, 1],
      ['fpawL', 'fmetaL', 0.039, 0.003, 0.0605, 1],
    ],
    // the loft rows of tools/blender/iguana.py (base units)
    body: [
      [-0.385, 0.0068, 0.0064, 0.006, 0.0005, 2], [-0.33, 0.0094, 0.0078, 0.0062, 0.0017, 2.1], [-0.28, 0.012, 0.0094, 0.0068, 0.0026, 2.1],
      [-0.23, 0.0152, 0.0115, 0.0078, 0.0037, 2.1], [-0.18, 0.019, 0.0142, 0.0094, 0.0051, 2.1], [-0.13, 0.0232, 0.0172, 0.0112, 0.0068, 2.1],
      [-0.09, 0.0272, 0.02, 0.0128, 0.0088, 2.1], [-0.06, 0.031, 0.0222, 0.0138, 0.011, 2.2], [-0.04, 0.035, 0.0238, 0.0142, 0.0134, 2.2],
      [-0.02, 0.0398, 0.0254, 0.014, 0.0164, 2.2], [0.005, 0.0438, 0.0266, 0.0136, 0.0184, 2.2], [0.028, 0.045, 0.0276, 0.0142, 0.018, 2.2],
      [0.045, 0.0448, 0.0288, 0.016, 0.0156, 2.2], [0.06, 0.045, 0.0302, 0.018, 0.013, 2.2], [0.072, 0.046, 0.0316, 0.0194, 0.013, 2.3],
      [0.082, 0.0474, 0.0328, 0.0204, 0.0134, 2.3], [0.091, 0.048, 0.0338, 0.0222, 0.0118, 2.4], [0.099, 0.0472, 0.0346, 0.024, 0.01, 2.4],
      [0.106, 0.0458, 0.0348, 0.0256, 0.0084, 2.3], [0.111, 0.0442, 0.0348, 0.027, 0.007, 2.3], [0.1145, 0.0424, 0.0346, 0.0282, 0.0054, 2.2],
      [0.117, 0.0404, 0.0342, 0.0292, 0.0032, 2],
    ],
    zTail: -0.05, legR: [0.0046, 0.0055],
    col: { base: hex(0x4E7A28), dark: hex(0x262A18), belly: hex(0x9EB46A) },
    toes: [
      [{ a: -36, len: 0.0085, r: 0.0011, claw: 0.0016 }, { a: -10, len: 0.0115, r: 0.0011, claw: 0.0016 }, { a: 12, len: 0.0135, r: 0.0011, claw: 0.0016 }, { a: 34, len: 0.0125, r: 0.0011, claw: 0.0016 }, { a: 68, len: 0.008, r: 0.001, claw: 0.0014 }],
      [{ a: -20, len: 0.009, r: 0.0012, claw: 0.0016 }, { a: 2, len: 0.0135, r: 0.0012, claw: 0.0016 }, { a: 20, len: 0.018, r: 0.0012, claw: 0.0016 }, { a: 38, len: 0.0235, r: 0.0012, claw: 0.0016 }, { a: 95, len: 0.012, r: 0.0011, claw: 0.0014 }],
    ],
    toeCol: 0x4A6A2A,
    eye: { p: [0.007, 0.0408, 0.1005], r: 0.0027, dir: [0.92, 0.26, 0.26], iris: 0xB07A2A, irisR: 0.9, pupilR: 0.38, rim: 0x3A2410 },
    mouth: [0, 0.031, 0.1155],
    anim: {
      walk: 1.0, trot: 2.0, run: 4.0, stride: 0.42, lift: [0.03, 0.03], wave: 0.2, tailSway: 0.05, pushups: 0.02, eatY: 0.012,
      // swimming: legs tucked back along the body, the long tail sweeping
      floatDepth: 0.125, swimHead: -0.12, swimPitch: -0.04, paddle: 0.9, swimSweep: 0.3,
      swimTuck: { f: [0.45, -0.75, 0.9, 1.0], h: [0.6, -0.8, 0.3, 1.0] },
      climb: { splay: 0.25, drop: 0.7, reach: 0.2, neck: -0.3, tail: [0.05, 0.03, 0.02, 0, 0, 0], flex: 0.2, toe: 0.5 },
      sleep: { style: 'flat', neck: [0.3, 0.12], tail: [0.9, -0.02] },
    },
    // the hatchling: half the size (then the game's 0.42), a big head and eyes, a short snout
    baby: { head: 0.7, eye: 1.18, muzzle: 0.8, neck: [0.5, 0.55], body: [0.48, 0.5, 0.48], leg: [0.5, 0.56], tail: 0.48, rebind: true, tagK: 0.6 },
  });

  // ===== round 11: chameleon =====
  ids.push('chameleon');
  // The chameleon's own steps (spec.extend, run after the legged animator): each eye turret turns by itself and darts
  // about (both swing forward and down onto the food while it eats), the tongue shoots out and back as it starts to
  // eat, and the color change: rig.setTint(color, amount, now) blends the skin toward a color (an sRGB hex number, or a
  // THREE.Color taken as linear like material colors; amount 0..1, 0 = its own colors) over about three seconds, or at
  // once with now. Its own green, blue and red banded pattern keeps showing through by brightness. Every chameleon gets
  // its own copies of the skin materials (the species' are shared), so each one has its own color.
  function chameleonCompile(sh) {
    aaModelCompile.call(this, sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 aaChroma;\nuniform float aaChromaL;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float aaL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 aaT = aaChroma.rgb * clamp(aaL / aaChromaL, 0.25, 2.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, aaT, aaChroma.a * 0.8);
}`);
  }
  const chameleonExtend = (R, A, rig) => {
    const B = R.bones, eyes = [B.eyeL, B.eyeR], tongue = R.extras.tongue, tip = R.extras.tongueTip;
    let seed = (R.rnd * 1e6) | 0;
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const E = [{ y: 0, p: 0, ty: 0, tp: 0, t: 0.4 }, { y: 0, p: 0, ty: 0, tp: 0, t: 1.3 }];
    const md = A.M ? A.M.md : null;
    const uni = { value: new THREE.Vector4(1, 1, 1, 0) }, uL = { value: md && md.chroma ? md.chroma.lum : 0.1 };
    const cur = new THREE.Color(1, 1, 1), tgt = new THREE.Color(1, 1, 1);
    let amt = 0, tAmt = 0;
    const own = new Map(), mine = new Set();
    // this rig's copy of a model skin material (the procedural body without a model cannot change color)
    const skin = (m) => {
      if (!m || mine.has(m) || m.onBeforeCompile !== aaModelCompile) return m;
      let c = own.get(m);
      if (!c) {
        c = new THREE.MeshStandardMaterial({ roughness: m.roughness, metalness: m.metalness });
        if (m.defines) c.defines = Object.assign({}, m.defines);   // (round 16: keeps the realism lift)
        c.userData.aa = Object.assign({}, m.userData.aa, { aaChroma: uni, aaChromaL: uL });
        c.userData.src = m;
        c.onBeforeCompile = chameleonCompile;
        own.set(m, c); mine.add(c);
      }
      return c;
    };
    rig.setTint = (col, a, now) => {
      if (col != null) tgt.copy(col.isColor ? col : linColor(col));
      tAmt = clamp(a == null ? 1 : +a || 0, 0, 1);
      if (now) { cur.copy(tgt); amt = tAmt; }
    };
    if (tongue) tongue.visible = tip.visible = false;
    return (dt, st) => {
      const eat = st.eat || 0, sleeping = st.mode === 'sleep';
      // eyes: each picks a new place to look every half second to three seconds
      for (let i = 0; i < 2; i++) {
        const e = E[i], sg = i ? -1 : 1;
        e.t -= dt;
        if (e.t <= 0) { e.t = 0.5 + rand() * 2.4; e.ty = (rand() * 2 - 1) * 0.6; e.tp = (rand() * 2 - 1) * 0.35; }
        let ty = e.ty, tp = e.tp;
        if (eat > 0) { ty = -0.5; tp = 0.35; }
        if (sleeping) { ty = 0; tp = 0; }
        const k = 1 - Math.exp(-dt * 14);
        e.y += (ty - e.y) * k; e.p += (tp - e.p) * k;
        if (eyes[i]) eyes[i].rotation.set(e.p, sg * e.y, 0);
      }
      // the tongue strike: out to the food in a tenth of a second, a moment there, back in
      if (tongue) {
        let f = 0;
        if (eat > 0.03 && eat < 0.34) f = eat < 0.1 ? sstep(0.03, 0.1, eat) : eat < 0.17 ? 1 : 1 - sstep(0.17, 0.33, eat);
        const s0 = tongue.userData.s || 1, L = Math.max(0.0005, f * 0.11) * s0;
        tongue.visible = tip.visible = f > 0.01;
        tongue.rotation.set(0.5, 0, 0);
        tongue.scale.set(s0, s0, L);
        tip.position.copy(tongue.position).add(_v1.set(0, -Math.sin(0.5), Math.cos(0.5)).multiplyScalar(L));
        tip.scale.setScalar(s0);
      }
      // the color: ease toward the target (about three seconds)
      const kc = 1 - Math.exp(-dt / 1.0);
      cur.lerp(tgt, kc); amt += (tAmt - amt) * kc;
      uni.value.set(cur.r, cur.g, cur.b, amt);
      for (const mesh of R.meshes) {
        const c = skin(mesh.material);
        if (c !== mesh.material) mesh.material = c;
        if (mine.has(c)) { const m = c.userData.src; if (c.map !== m.map || c.normalMap !== m.normalMap) { c.map = m.map; c.normalMap = m.normalMap; c.color.copy(m.color); c.needsUpdate = true; } }
      }
    };
  };
  // CHAMELEON (a male panther chameleon, 45 cm with its tail): a deep body flattened from side to side on long legs
  // (elbows back, knees forward), zygodactyl feet, a low casque, turret eyes on their own bones, the tail curled down
  // into a spiral. A slow walk that sways back and forth (anim.rock). Climbs.
  SPEC.chameleon = () => lizardKin({
    k: 1,
    size: { length: 0.34, height: 0.115, radius: 0.06, eyeHeight: 0.091 },
    bones: [
      ['hips', null, 0, 0.07, -0.045],
      ['chest', 'hips', 0, 0.076, 0.04],
      ['neck', 'chest', 0, 0.082, 0.058],
      ['head', 'neck', 0, 0.086, 0.07],
      // the tail's bones along its curl (tools/blender/chameleon.py tail_pivots())
      ['tail1', 'hips', 0, 0.075, -0.0524],
      ['tail2', 'tail1', 0, 0.0734, -0.0811],
      ['tail3', 'tail2', 0, 0.0704, -0.1098],
      ['tail4', 'tail3', 0, 0.0666, -0.1353],
      ['tail5', 'tail4', 0, 0.0532, -0.1579],
      ['tail6', 'tail5', 0, 0.0267, -0.1556],
      ['tail7', 'tail6', 0, 0.0233, -0.1306],
      ['tail8', 'tail7', 0, 0.0472, -0.128],
      ['eyeL', 'head', 0.0112, 0.0912, 0.093, 1],
      ['thighL', 'hips', 0.0075, 0.066, -0.048, 1],
      ['shinL', 'thighL', 0.022, 0.044, -0.024, 1],
      ['hmetaL', 'shinL', 0.0255, 0.007, -0.054, 1],
      ['hpawL', 'hmetaL', 0.0262, 0.004, -0.0485, 1],
      ['armL', 'chest', 0.0075, 0.07, 0.044, 1],
      ['foreL', 'armL', 0.021, 0.044, 0.022, 1],
      ['fmetaL', 'foreL', 0.0255, 0.007, 0.05, 1],
      ['fpawL', 'fmetaL', 0.0262, 0.004, 0.0545, 1],
    ],
    // the loft rows of tools/blender/chameleon.py; the tail's own keys along its curl
    body: [
      [-0.078, 0.082, 0.073, 0.064, 0.0058, 1.8], [-0.065, 0.0905, 0.074, 0.0585, 0.0094, 1.8], [-0.045, 0.1005, 0.0765, 0.0525, 0.0117, 1.8],
      [-0.02, 0.1095, 0.0785, 0.0465, 0.0128, 1.8], [0.005, 0.1145, 0.08, 0.0442, 0.0132, 1.8], [0.028, 0.113, 0.081, 0.0458, 0.013, 1.8],
      [0.045, 0.1065, 0.0818, 0.0515, 0.0122, 1.8], [0.058, 0.0975, 0.0828, 0.061, 0.0106, 1.8], [0.066, 0.104, 0.0838, 0.065, 0.011, 1.5],
      [0.074, 0.1075, 0.0848, 0.067, 0.012, 1.5], [0.084, 0.104, 0.0862, 0.0688, 0.0128, 1.7], [0.094, 0.0995, 0.0874, 0.0702, 0.0126, 2],
      [0.103, 0.0975, 0.0882, 0.073, 0.011, 2.1], [0.112, 0.0945, 0.0886, 0.0765, 0.009, 2.1], [0.119, 0.0918, 0.088, 0.08, 0.007, 2.1],
      [0.1245, 0.09, 0.0872, 0.0832, 0.0046, 2],
    ],
    tailKeys: [
      [0, 0.0752, -0.046, 0.0093, 0.0113, 0.0113], [0, 0.0734, -0.0811, 0.0081, 0.0099, 0.0099], [0, 0.0695, -0.1162, 0.007, 0.0086, 0.0086],
      [0, 0.0642, -0.1454, 0.0061, 0.0075, 0.0075], [0, 0.0518, -0.1587, 0.0056, 0.0068, 0.0068], [0, 0.0354, -0.1603, 0.0051, 0.0062, 0.0062],
      [0, 0.0232, -0.1515, 0.0046, 0.0057, 0.0057], [0, 0.0203, -0.1381, 0.0042, 0.0052, 0.0052], [0, 0.0263, -0.1273, 0.0039, 0.0047, 0.0047],
      [0, 0.037, -0.1235, 0.0036, 0.0043, 0.0043], [0, 0.0465, -0.1273, 0.0033, 0.004, 0.004], [0, 0.0507, -0.1357, 0.003, 0.0037, 0.0037],
      [0, 0.0485, -0.144, 0.0028, 0.0034, 0.0034], [0, 0.042, -0.1482, 0.0026, 0.0031, 0.0031], [0, 0.035, -0.1473, 0.0024, 0.0029, 0.0029],
      [0, 0.0308, -0.1424, 0.0022, 0.0027, 0.0027], [0, 0.0309, -0.1365, 0.0021, 0.0025, 0.0025], [0, 0.035, -0.1324, 0.0019, 0.0023, 0.0023],
    ],
    zTail: -0.07, legR: [0.0036, 0.004],
    col: { base: hex(0x3E8C3A), dark: hex(0x2C7C8E), belly: hex(0xB8CC94) },
    toes: [
      [{ a: -48, len: 0.0092, r: 0.0018, claw: 0.0014 }, { a: 52, len: 0.0082, r: 0.0016, claw: 0.0014 }],
      [{ a: -46, len: 0.0086, r: 0.0016, claw: 0.0014 }, { a: 50, len: 0.0094, r: 0.0018, claw: 0.0014 }],
    ],
    toeCol: 0x4A8A3E,
    eye: { bone: 'eyeL', p: [0.0112, 0.0912, 0.093], r: 0.0054, dir: [0.78, 0.22, 0.58], iris: 0xC89A3A, irisR: 0.26, pupilR: 0.5, rim: 0x2A1A0E, lid: [1, -1, 0] },
    mouth: [0, 0.0838, 0.1225],
    anim: {
      walk: 0.22, trot: 0.42, run: 0.8, stride: 0.075, strideMax: 1.8, maxRate: 4,
      duty: [0.75, 0.62, 0.5], lift: [0.014, 0.014], flexF: 0.6, flexH: 0.6, splay: 0.25,
      legs: [
        { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0.45, 0.2, -1] },
        { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0.45, 0.2, 1] },
      ],
      wave: 0.0, roll: 0.0, bob: [0.0, 0.0, 0.002], rock: 0.006, rockRate: 2.0,
      neckDist: [0.5, 0.5], chew: 0.04, chewRate: 6, eatY: 0.01, eatMax: 0.7, eatPitch: 0.12,
      tailSway: 0.02, lookAmp: 0.25, pushups: 0,
      climb: { splay: 0.15, drop: 0.5, reach: 0.25, neck: -0.2, tail: [0, 0, 0, 0, 0, 0, 0, 0], flex: 0.3, toe: 0.8 },
      sleep: { style: 'flat', neck: [0.0, 0.12], tail: [0, 0] }, wag: 0,
    },
    // hatchling: a big head and eyes, a short snout (the eye balls ride on the eye bones, which do not take the
    // head's scale, so eye is the head's 1.35 for the balls to fill their turrets)
    baby: { head: 1.35, eye: 1.35, muzzle: 0.85, body: [1.0, 1.0, 0.92], leg: [0.86, 1.04], tail: 0.95 },
    extras: () => {
      const mat = new THREE.MeshStandardMaterial({ color: linColor(0xD8707E), roughness: 0.35, metalness: 0 });
      const shaft = new THREE.CylinderGeometry(0.0016, 0.0021, 1, 6, 1, true);
      shaft.rotateX(PI / 2); shaft.translate(0, 0, 0.5);
      return [{ bone: 'head', name: 'tongue', geo: shaft, mat, at: [0, 0.0836, 0.118] }, { bone: 'head', name: 'tongueTip', geo: new THREE.SphereGeometry(0.0038, 8, 6), mat, at: [0, 0.0836, 0.118] }];
    },
    extend: (R, A, rig) => chameleonExtend(R, A, rig),
  });

  // ===== round 11: komodo dragon =====
  ids.push('komodo');
  // its forked yellow tongue flicks out every couple of seconds (spec.extend)
  const komodoExtend = (R) => {
    const tg = R.extras.tongue;
    let seed = (R.rnd * 1e6) | 0, next = 1 + R.rnd * 2, t0 = -9, clock = 0;
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    if (tg) tg.visible = false;
    return (dt, st) => {
      if (!tg) return;
      clock += dt;
      if (clock > next) { next = clock + 1.6 + rand() * 3; if (st.mode !== 'sleep' && !(st.eat > 0)) t0 = clock; }
      const u = (clock - t0) / 0.6, f = u < 1 ? Math.sin(Math.PI * u) : 0, s0 = tg.userData.s || 1;
      tg.visible = f > 0.05;
      tg.scale.set(s0, s0, s0 * Math.max(0.01, f));
      tg.rotation.set(0.1 + Math.sin(clock * 50) * 0.2 * f, 0, 0);
    };
  };
  // KOMODO DRAGON (2.8 m): a heavy deep body on thick upright legs with big claws, a long thick neck with loose folds,
  // a long flat head, a long muscular tail; dull gray-brown. Swims (legs tucked, the tail sweeping), hunts. The
  // hatchling is a separate size (size.baby, about half a meter in the game), slim, banded bright yellow and black.
  SPEC.komodo = () => lizardKin({
    k: 5.6,
    size: { length: 2.8, height: 0.49, radius: 0.34, eyeHeight: 0.4, baby: { length: 1.15, height: 0.17, radius: 0.12, eyeHeight: 0.15, float: 0.15 } },
    bones: [
      ['hips', null, 0, 0.059, -0.04],
      ['chest', 'hips', 0, 0.061, 0.092],
      ['neck', 'chest', 0, 0.063, 0.128],
      ['head', 'neck', 0, 0.064, 0.168],
      ['tail1', 'hips', 0, 0.052, -0.078],
      ['tail2', 'tail1', 0, 0.044, -0.122],
      ['tail3', 'tail2', 0, 0.037, -0.165],
      ['tail4', 'tail3', 0, 0.031, -0.21],
      ['tail5', 'tail4', 0, 0.026, -0.25],
      ['thighL', 'hips', 0.026, 0.056, -0.04, 1],
      ['shinL', 'thighL', 0.06, 0.06, -0.036, 1],
      ['hmetaL', 'shinL', 0.069, 0.011, -0.055, 1],
      ['hpawL', 'hmetaL', 0.071, 0.006, -0.044, 1],
      ['armL', 'chest', 0.026, 0.058, 0.094, 1],
      ['foreL', 'armL', 0.056, 0.058, 0.09, 1],
      ['fmetaL', 'foreL', 0.062, 0.011, 0.106, 1],
      ['fpawL', 'fmetaL', 0.064, 0.006, 0.116, 1],
    ],
    // the loft rows of tools/blender/komodo.py (base units)
    body: [
      [-0.285, 0.024, 0.0225, 0.021, 0.0009, 2], [-0.24, 0.033, 0.0275, 0.021, 0.0045, 2.1], [-0.2, 0.041, 0.032, 0.0225, 0.007, 2.1],
      [-0.16, 0.049, 0.0365, 0.024, 0.0094, 2.1], [-0.12, 0.057, 0.041, 0.0258, 0.0122, 2.2], [-0.085, 0.065, 0.0455, 0.027, 0.016, 2.2],
      [-0.06, 0.072, 0.049, 0.028, 0.0215, 2.3], [-0.035, 0.079, 0.053, 0.0285, 0.0285, 2.4], [0, 0.085, 0.056, 0.0285, 0.0335, 2.5],
      [0.035, 0.087, 0.058, 0.0295, 0.034, 2.5], [0.07, 0.085, 0.06, 0.032, 0.031, 2.4], [0.095, 0.082, 0.0615, 0.0355, 0.026, 2.3],
      [0.115, 0.0785, 0.062, 0.041, 0.021, 2.2], [0.135, 0.0775, 0.0625, 0.045, 0.0192, 2.2], [0.155, 0.078, 0.063, 0.048, 0.0196, 2.3],
      [0.17, 0.0782, 0.0635, 0.0496, 0.0186, 2.4], [0.185, 0.0768, 0.0636, 0.051, 0.016, 2.5], [0.197, 0.0738, 0.0632, 0.0526, 0.014, 2.5],
      [0.207, 0.0708, 0.0626, 0.054, 0.0122, 2.4], [0.213, 0.0682, 0.062, 0.0552, 0.0098, 2.3], [0.2175, 0.0652, 0.0614, 0.0566, 0.006, 2.1],
    ],
    zTail: -0.062, legR: [0.0105, 0.0125],
    col: { base: hex(0x5A5040), dark: hex(0x3A3329), belly: hex(0x7C7462) },
    toes: [
      [{ a: -34, len: 0.012, r: 0.0024, claw: 0.0045 }, { a: -10, len: 0.016, r: 0.0024, claw: 0.0045 }, { a: 12, len: 0.018, r: 0.0024, claw: 0.0045 }, { a: 34, len: 0.017, r: 0.0024, claw: 0.0045 }, { a: 64, len: 0.011, r: 0.0022, claw: 0.004 }],
      [{ a: -18, len: 0.013, r: 0.0026, claw: 0.0045 }, { a: 4, len: 0.019, r: 0.0026, claw: 0.0045 }, { a: 22, len: 0.024, r: 0.0026, claw: 0.0045 }, { a: 40, len: 0.026, r: 0.0026, claw: 0.0045 }, { a: 95, len: 0.016, r: 0.0024, claw: 0.004 }],
    ],
    toeCol: 0x4A4236,
    eye: { p: [0.0118, 0.0712, 0.1885], r: 0.0021, dir: [0.94, 0.22, 0.26], iris: 0x8A6A30, irisR: 0.92, pupilR: 0.4, rim: 0x2A1E10 },
    mouth: [0, 0.06, 0.215],
    anim: {
      walk: 1.0, trot: 2.0, run: 5.0, stride: 0.8, strideMax: 2.0, maxRate: 4,
      duty: [0.68, 0.55, 0.45], lift: [0.06, 0.06], flexF: 0.55, flexH: 0.5, splay: 0.8,
      bob: [0.004, 0.006, 0.02], roll: 0.025, wave: 0.12, tailSway: 0.05, tailWalk: 0.04,
      neckDist: [0.55, 0.45], chew: 0.03, chewRate: 5, eatY: 0.02, eatMax: 1.0, eatPitch: 0.1, pushups: 0, lookAmp: 0.35,
      // floating low with the head and back out, the legs tucked along the body, the tail sweeping
      floatDepth: 0.44, swimHead: -0.15, swimPitch: -0.04, paddle: 0.7, swimSweep: 0.3,
      swimTuck: { f: [0.45, -0.75, 0.9, 1.0], h: [0.6, -0.8, 0.3, 1.0] },
      climb: { splay: 0.25, drop: 0.7, reach: 0.2, neck: -0.3, tail: [0.05, 0.03, 0, 0, 0], flex: 0.2, toe: 0.5 },
      sleep: { style: 'flat', neck: [0.25, 0.1], tail: [0.9, -0.02] }, wag: 0.1,
    },
    // the hatchling: about 0.41 of the adult (then the game's 0.42), slim, a big head and eyes, long legs for climbing
    baby: { head: 0.5, eye: 1.3, muzzle: 0.85, neck: [0.42, 0.4], body: [0.35, 0.37, 0.42], leg: [0.4, 0.42], tail: 0.44, rebind: true, tagK: 0.45 },
    extras: () => {
      // the forked tongue: a stem and two prongs (flat), yellow
      const g = new THREE.BufferGeometry(), L = 0.2, w = 0.007;
      const v = [-w, 0, 0, w, 0, 0, w, 0, L * 0.6, -w, 0, 0, w, 0, L * 0.6, -w, 0, L * 0.6,
        -w, 0, L * 0.6, 0, 0, L * 0.6, -0.022, 0, L, 0, 0, L * 0.6, w, 0, L * 0.6, 0.022, 0, L];
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      return [{ bone: 'head', name: 'tongue', geo: g, mat: new THREE.MeshStandardMaterial({ color: linColor(0xE2BE3A), roughness: 0.45, side: THREE.DoubleSide }), at: [0, 0.336, 1.2] }];
    },
    extend: (R) => komodoExtend(R),
  });

  // ===== round 11: cheetah =====
  // A cheetah on the big-cat scaler (tools/blender/cheetah.py, KS 2.6) with longer legs and a smaller head. legWarp(...)
  // is the same map as bigcat.LegWarp in the Blender scripts (cat units in, the species' height out): the body lifted
  // by dy, the legs between ya and yb stretched to make up for it, only lifted behind the rump (z below z1, fading out
  // by z0). Keep its numbers the same in both places.
  const legWarp = (ya, yb, dy, w, z0, z1) => {
    const s = 1 + dy / (yb - ya);
    const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const J = (y, a, b) => { const u = clamp((y - a) / (b - a), 0, 1); return (b - a) * (u * u * u - 0.5 * u * u * u * u) + Math.max(y - b, 0); };
    const D = (y) => (s - 1) * (J(y, ya - w, ya + w) - J(y, yb - w, yb + w));
    return (y, z) => { const Z = ss(z0, z1, z); return y + Z * D(y) + dy * (1 - Z); };
  };
  ids.push('cheetah');
  SPEC.cheetah = () => {
    const k = 2.6, s = bigCat(k), wy = legWarp(0.035, 0.12, 0.055, 0.016, -0.228, -0.198);
    // the tail hanging low with the tip turned up, on four bones, and the ears on the small head (cat units, as in cheetah.py)
    const TB = [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.148, -0.252], ['tail3', 'tail2', 0.067, -0.288], ['tail4', 'tail3', 0.019, -0.345]];
    s.bones = s.bones.filter((b) => b[0].indexOf('tail') !== 0).concat(TB.map((t) => [t[0], t[1], 0, t[2] * k, t[3] * k]));
    const ear = s.bones.find((b) => b[0] === 'earL');
    ear[2] = 0.02 * k; ear[3] = 0.3063 * k; ear[4] = 0.1903 * k;
    const tl = s.fur.find((fp) => fp.name === 'tail');
    tl.bones = ['rump', 'tail1', 'tail2', 'tail3', 'tail4'];
    tl.keys = [[0.207, -0.18, 0.013], [0.183, -0.24, 0.0128], [0.107, -0.27, 0.012], [0.033, -0.31, 0.0114], [0.021, -0.36, 0.0118], [0.046, -0.386, 0.009]]
      .map((q) => [0, q[0] * k, q[1] * k, q[2] * k, q[2] * k, q[2] * k]);
    // the small head: the fallback's head, ears, eyes, nose and whiskers scaled by HS about the head frame's origin
    const HS = 0.8, HO = [0, 0.292 * k, 0.178 * k];
    const hs = (p) => p.map((v, i) => HO[i] + (v - HO[i]) * HS);
    for (const fp of s.fur) if (fp.name === 'head' || fp.name === 'ear') fp.keys = fp.keys.map((q) => hs(q.slice(0, 3)).concat(q.slice(3, 6).map((v) => v * HS), q.slice(6)));
    for (const e of s.eyes) { e.p = hs(e.p); e.r *= HS; }
    for (const a of s.accent) { if (a.c) a.c = hs(a.c); if (a.r) a.r *= HS; if (a.pts) a.pts = a.pts.map(hs); if (a.radii) a.radii = a.radii.map((v) => v * HS); }
    s.mouth = hs(s.mouth);
    // then the long legs: every point lifted and stretched by the warp (in cat units)
    const wp = (p) => [p[0], wy(p[1] / k, p[2] / k) * k, p[2]];
    for (const b of s.bones) b[3] = wy(b[3] / k, b[4] / k) * k;
    for (const fp of s.fur) fp.keys = fp.keys.map((q) => wp(q).concat(q.slice(3)));
    for (const e of s.eyes) e.p = wp(e.p);
    for (const a of s.accent) { if (a.c) a.c = wp(a.c); if (a.pts) a.pts = a.pts.map(wp); }
    s.mouth = wp(s.mouth);
    Object.assign(s.size, { length: 0.66 * k, height: (0.35 + 0.055) * k, radius: 0.085 * k, eyeHeight: s.eyes[0].p[1] });
    // the fallback's coat: golden with round black spots, a white belly
    const K = { gold: hex(0xB48A4E), back: hex(0xA67A3C), white: hex(0xDCD4C0), spot: hex(0x1A1410) };
    s.paint = (P, C) => {
      cset(C, K.gold); cmix(C, K.back, sstep(0.3, 0.9, P.ny) * 0.5); cmix(C, K.white, sstep(-0.2, -0.7, P.ny) * 0.85);
      cmix(C, K.spot, sstep(0.66, 0.72, noise(P.x * 55, P.y * 55, P.z * 55)) * 0.85);
      C.ro = 0.86; C.fl = 0.6;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0x3A3530), 0.75); cmix(C, hex(0xA8A49C), sstep(0.5, 0.9, P.ny) * 0.6); C.fl = 1; };
    Object.assign(s.eyes[0], { iris: 0xB27A2E, pupil: 'round', pupilR: 0.34 });
    s.accent[0].col = 0x2C2422;
    s.shell.len = 0.0088 * k;
    // a cub: a big head, big paws, still long legs
    s.baby = Object.assign({}, s.baby, { head: 1.6, ear: 1.2, leg: [0.74, 1.25], tail: 0.55 });
    s.modelSpec = { baby: { eye: 1.04, fluff: 0, leg: [0.72, 1.04], body: [1.12, 1.12, 0.74] } };
    const A = s.anim;
    Object.assign(A, {
      // the fastest runner in the game: a long, stretched-out double suspension gallop, the back flexing hard with
      // every stride (stride: m per cycle at the walk; it grows with the speed up to strideMax times that)
      walk: 1.25, trot: 3.2, run: 15.0, stride: 1.3, strideMax: 4.6, maxRate: 3.4,
      // round 17: swims as the tiger, a little deeper (its long legs carry its body higher, so at the tiger's float its
      // whole back stood out of the water)
      ...bigCatSwim(k), floatDepth: 0.285 * k,
      duty: [0.62, 0.42, 0.26], lift: [0.1, 0.12], flexF: 1.6, flexH: 1.1,
      gaits: { g: [0.42, 0.56, 0.0, 0.12] },
      bob: [0.006, 0.018, 0.07], pitchRun: 0.12, flexRun: 0.42, rumpFlex: 0.8, roll: 0.012,
      nod: 0.03, trotNeck: 0.08, runNeck: 0.24,
      // the tail hangs low; at a run it streams out behind as a rudder
      tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailIdle: [0.0, 0.0, 0.05, 0.1], tailRun: [0.55, 0.05, -0.1, -0.15],
      tailWalk: 0.05, tailSway: 0.06, tailFlick: 0.15, wag: 0.08,
      climb: Object.assign({}, A.climb, { tail: [-0.3, -0.05, 0, 0] }),
      // asleep lying with the long legs folded under, the head turned round onto the flank
      sleep: { style: 'fold', neck: [1.4, 0.35], tail: [1.2, 0.1], bend: 0.4, roll: 0.15 },
      sit: Object.assign({}, A.sit, { tail: [0.4, 0.3, 0.2, 0.1], tailYaw: [0.4, 0.6, 0.7, 0.7], wrap: [1.0, 1.9, 2.6, 3.1], wrapY: [0.1, 0.0, -0.02, -0.02] }),
    });
    delete A.tailWalkLift;
    return s;
  };

  // ===== round 11: ocelot =====
  // An ocelot on the big-cat scaler (tools/blender/ocelot.py, KS 1.6): the house cat's skeleton and animation at about
  // twice its size, sturdier, with a shorter tail; it climbs and swims
  ids.push('ocelot');
  SPEC.ocelot = () => {
    const k = 1.6, s = bigCat(k);
    s.size.length = 0.69 * k;   // nose to tail tip
    const tl = s.fur.find((fp) => fp.name === 'tail');
    tl.keys = [[0.207, -0.18, 0.016], [0.193, -0.245, 0.015], [0.163, -0.322, 0.014], [0.133, -0.38, 0.012], [0.122, -0.4, 0.008]]
      .map((q) => [0, q[0] * k, q[1] * k, q[2] * k, q[2] * k, q[2] * k]);
    for (const fp of s.fur) if (fp.name === 'body' || fp.name === 'fleg') fp.keys = fp.keys.map((q) => [q[0], q[1], q[2], q[3] * 1.1, q[4] * 1.1, q[5] * 1.1]);
    // the fallback's coat: tawny gold with dark blotches, a white belly
    const K = { gold: hex(0xAE8654), back: hex(0x9C7444), white: hex(0xDCD6C8), spot: hex(0x17120E) };
    s.paint = (P, C) => {
      cset(C, K.gold); cmix(C, K.back, sstep(0.3, 0.9, P.ny) * 0.5); cmix(C, K.white, sstep(-0.2, -0.7, P.ny) * 0.85);
      cmix(C, K.spot, sstep(0.6, 0.7, noise(P.x * 40, P.y * 60, P.z * 25)) * 0.8);
      C.ro = 0.84; C.fl = 0.6;
    };
    s.babyPaint = (P, C) => { cmix(C, hex(0x8A7A66), 0.35); C.fl = 1; };
    Object.assign(s.eyes[0], { iris: 0xA8782E });
    s.accent[0].col = 0xA86A5E;
    s.shell.len = 0.01 * k;
    s.baby = Object.assign({}, s.baby, { head: 1.6, ear: 1.15, leg: [0.72, 1.2], tail: 0.55 });
    s.modelSpec = { baby: { eye: 1.05, fluff: 0, leg: [0.7, 1.03], body: [1.12, 1.12, 0.72] } };
    const A = s.anim;
    Object.assign(A, {
      walk: 0.9, trot: 2.0, run: 6.0, maxRate: 6.5,
      // a low, careful prowl; the tail carried low with the tip lifted
      nod: 0.03, trotNeck: 0.06, runNeck: 0.16,
      tailIdle: [-0.3, 0.15, 0.3], tailRun: [0.2, 0.0, 0.0], tailWalk: 0.05, tailSway: 0.08, tailFlick: 0.2, wag: 0.12,
      // swims well, the head held up
      swimHead: -0.3,
    });
    delete A.tailWalkLift;
    return s;
  };

  // ===== round 11: giant panda =====
  // The polar bear's skeleton with a short neck and a big round head close to the shoulders, laid out in the polar
  // bear's units and scaled by KP = 0.6 (tools/blender/panda.py does the same with polarbear.py). It climbs, and it sits
  // back on its haunches to eat with its front paws at its mouth (eatSit, a round 11 option of the legged animator).
  ids.push('panda');
  SPEC.panda = () => {
    const k = 0.6, s = SPEC.polarbear();
    const bone = (n) => s.bones.find((b) => b[0] === n);
    const setB = (n, x, y, z) => { const b = bone(n); b[2] = x; b[3] = y; b[4] = z; };
    setB('neck', 0, 1.0, 0.5); setB('neck2', 0, 1.02, 0.6); setB('head', 0, 1.04, 0.7); setB('earL', 0.147, 1.212, 0.723);
    // the fallback's lofts: the neck and head (the polar bear's long neck and narrow head replaced)
    const body = s.fur.find((fp) => fp.name === 'body');
    body.keys = body.keys.slice(0, 6).concat([[0, 0.97, 0.46, 0.26, 0.3, 0.28], [0, 1.0, 0.56, 0.22, 0.25, 0.23], [0, 1.03, 0.65, 0.19, 0.21, 0.2]]);
    s.fur.find((fp) => fp.name === 'head').keys = [
      [0, 1.08, 0.6, 0.15, 0.14, 0.16], [0, 1.08, 0.7, 0.2, 0.2, 0.23], [0, 1.06, 0.82, 0.19, 0.19, 0.22],
      [0, 1.0, 0.94, 0.12, 0.11, 0.13], [0, 0.98, 1.02, 0.07, 0.06, 0.08], [0, 0.97, 1.06, 0.05, 0.04, 0.05]];
    s.fur.find((fp) => fp.name === 'ear').keys = [[0.13, 1.2, 0.72, 0.055, 0.03, 0.03], [0.16, 1.3, 0.71, 0.05, 0.025, 0.025]];
    s.eyes[0].p = [0.092, 1.072, 0.888]; s.eyes[0].r = 0.0145;
    s.mouth = [0, 0.904, 0.999];
    s.accent[0].c = [0, 0.99, 1.06]; s.accent[0].r = 0.022;
    // everything to the panda's size
    const sc3 = (a) => a.map((v) => v * k);
    for (const b of s.bones) for (let i = 2; i < 5; i++) b[i] *= k;
    for (const fp of s.fur) fp.keys = fp.keys.map((q) => q.map((v, i) => (i < 6 ? v * k : v)));
    for (const a of s.accent) { if (a.c) a.c = sc3(a.c); if (a.r) a.r *= k; }
    for (const e of s.eyes) { e.p = sc3(e.p); e.r *= k; }
    s.mouth = sc3(s.mouth);
    Object.assign(s.size, { length: 2.4 * k, height: 1.33 * k, radius: 0.34 * k, eyeHeight: 1.07 * k });
    s.shell.len *= k; s.detail.tile *= k;
    // the fallback's coat: white with black ears, eye patches, legs and the band over the shoulders
    const K = { white: hex(0xDCD6C6), black: hex(0x1C1916) };
    s.paint = (P, C) => {
      cset(C, K.white);
      const blackP = P.part === 'hleg' || P.part === 'fleg' || P.part === 'ear' ||
        (P.part === 'body' && Math.abs(P.z / k - (0.24 + 0.4 * sstep(1.3, 0.62, P.y / k))) < 0.17);
      if (blackP) cset(C, K.black);
      cmul(C, 0.95 + 0.08 * grain(P, 60, 20));
      C.ro = 0.9; C.fl = P.part === 'ear' ? 0.3 : P.part === 'head' ? 0.5 : 1;
    };
    s.babyPaint = (P, C) => { C.fl = Math.min(1, C.fl * 1.3 + 0.1); };
    Object.assign(s.eyes[0], { iris: 0x2A1C12, pupil: 'v', pupilR: 0.4 });
    s.baby = { head: 1.45, muzzle: 0.6, eye: 1.1, ear: 1.15, neck: [0.6, 1.15], body: [1.15, 1.12, 0.75], leg: [0.65, 1.25], tail: 0.7 };
    s.modelSpec = { baby: { eye: 1.03 } };
    const A = s.anim;
    Object.assign(A, {
      // an ambling, rolling walk; a clumsy lope and gallop when it hurries
      walk: 0.85, trot: 1.9, run: 4.2, stride: 1.25 * k, strideMax: 2.2, maxRate: 3.4,
      lift: sc3(A.lift), bob: sc3(A.bob), roll: 0.07, floatDepth: A.floatDepth * k, eatDrop: A.eatDrop * k,
      // it picks its food up, sits back on its haunches and eats it from its front paws, chewing
      eatUp: 1, eatSit: { paws: [-0.1, 0.6, 1.2], neck: [-0.05, -0.05, 0.0] }, chew: 0.07, chewRate: 5,
      sit: { idle: 8, pitch: 0.85, drop: 0.62, rump: 0.5, chest: 0.15, front: [0.25, 0.0], hind: [0.75, 0.3, 0.2], neck: [-0.3, -0.25, -0.1], tail: [0.2, 0.1], tailYaw: [0.0, 0.0] },
      climb: { splay: 0.5, drop: 0.5, reach: 0.25, neck: -0.25, tail: [0, 0], flex: 0.2, toe: 0.6 },
      // asleep lying on its front, the head on its paws
      sleep: { style: 'flat', neck: [0.3, 0.45], tail: [0.2, 0.0] },
    });
    delete A.swimTrail;
    return s;
  };

  // ===== round 13: griffin =====
  // The front half of a golden eagle and the back half of a lion: an eagle's head (dark golden-brown with a golden nape
  // and crown, a big hooked beak, fierce eyes under a heavy brow, short pointed feather tufts like ears), a feathered
  // neck and chest that end in a ruff over the shoulders, eagle legs in front (feathered trousers, then scaly yellow,
  // big feet with black talons) that it walks on as a big cat walks on its front paws, big golden-brown eagle wings
  // from the shoulders, and a lion's hindquarters and tufted tail. The lion's big-cat skeleton (bigPanthera, k = 3.8)
  // with the neck raised and the head carried high, the ear bones holding the feather tufts, and the birds' wing bones
  // on the chest (anim.wings, as the winged cat's and the unicorn's). The sculpted model is tools/blender/griffin.py,
  // which keeps the same numbers (GRIF): the bones in cat units and the eagle's head (SPEC.eagle) scaled by se.
  ids.push('griffin');
  const GRIF = {
    k: 3.8, se: 2.8, wing: 2.33,
    // cat units: the raised neck and the head, the feather tufts (ear bones), the wing's shoulder pivot
    neck: [0, 0.225, 0.15], neck2: [0, 0.272, 0.178], head: [0, 0.318, 0.2], ear: [0.0164, 0.351, 0.184], sh: [0.03, 0.25, 0.09],
  };
  // a point of the eagle's head (SPEC.eagle, its head bone at [0, 0.37, 0.2]) on the griffin's head, in meters
  const grifEg = (p) => [p[0] * GRIF.se, GRIF.head[1] * GRIF.k + (p[1] - 0.37) * GRIF.se, GRIF.head[2] * GRIF.k + (p[2] - 0.2) * GRIF.se];
  // the wing: the eagle's (SPEC.eagle) times GRIF.wing, about 4.6 m across. stdWing gives the bones and the fallback's
  // blades; the sculpted model's atlas blades are the eagle's own layout (one long fingered primary per hand bone,
  // broad secondaries under three rows of coverts), on the same bones
  const griffinWing = (atlas) => {
    const g = GRIF.wing, sh = GRIF.sh.map((v) => v * GRIF.k);
    const folded = { roll: -45, yaw: 2, pitch: -4 }, foldedPos = [0.05, -0.01, -0.03];
    const flap = { amp: 42, rate: 1.4, upFold: 0.3, twist: 7, glide: 2.5 };
    if (!atlas) {
      return stdWing({
        s: 2.0 * g, sh, parent: 'chest', prim: 1.0, wid: 1.3, tip: 0.3, secTip: 0.55, primTipWid: 0.85, folded, foldedPos,
        featherFold: { tert: [112, 104], sec: [106, 93], prim: [98, 91] }, primSpread: [54, -4], flap,
        cells: { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 },
      });
    }
    const bl = (len, wid, cell, layer, o) => Object.assign({ len: len.map((v) => v * g), wid: wid.map((v) => v * g), cell, layer: layer * g, curl: 0.08 }, o || {});
    return birdWing({
      sh, parent: 'chest', arm: [0.16 * g, 0.2 * g, 0.15 * g], fold: { hum: 86, elb: -170, wri: 172 }, spread: { roll: 2, yaw: 0, pitch: 0 },
      folded, foldedPos, flap,
      sets: [
        { parent: 'wingL', n: 3, at: [0.2, 0.9], spread: [100, 94], fold: [112, 104], y: 0.008 * g, blades: [bl([0.3, 0.28], [0.14, 0.14], 4, 0.0132, { curl: 0.1 }), bl([0.15, 0.14], [0.105, 0.1], 3, 0.0176, { back: -0.028 * g })] },
        { parent: 'wforeL', n: 6, at: [0.0, 0.97], spread: [92, 80], fold: [106, 93], layerStep: -0.0024 * g, blades: [
          bl([0.3, 0.28], [0.125, 0.12], 1, 0, { curl: 0.1 }), bl([0.17, 0.16], [0.115, 0.11], 2, 0.0055, { back: -0.012 * g }),
          bl([0.1, 0.094], [0.1, 0.094], 3, 0.0099, { back: -0.02 * g }), bl([0.065, 0.06], [0.09, 0.084], 5, 0.0127, { back: -0.032 * g, curl: 0.06 })] },
        { parent: 'whandL', n: 7, at: [0.0, 1.0], spread: [54, -4], fold: [98, 91], layerStep: -0.0024 * g, blades: [
          bl([0.34, 0.44], [0.13, 0.098], 0, -0.0066, { curl: 0.05 }), bl([0.15, 0.13], [0.105, 0.085], 3, 0.0033, { back: -0.024 * g, curl: 0.06 })] },
      ],
    });
  };
  SPEC.griffin = () => {
    const k = GRIF.k, W = griffinWing(false), WA = griffinWing(true);
    const s = bigPanthera(k, {
      // the lion's tail, hanging back and down with the tuft at its end (tools/blender/lion.py)
      tb: [['tail1', 'rump', 0.205, -0.19], ['tail2', 'tail1', 0.175, -0.251], ['tail3', 'tail2', 0.118, -0.311]],
      tail: [[0.207, -0.18, 0.013], [0.188, -0.232, 0.0115], [0.149, -0.282, 0.0102], [0.106, -0.321, 0.0093], [0.074, -0.349, 0.0124], [0.057, -0.37, 0.0114]],
      length: 0.64, iris: 0xC4842A, nose: 0x2A2420, shell: 0.03,
      // a chick-cub: a big downy head, big feet, a short tail, small downy wing buds
      baby: { head: 1.7, muzzle: 0.9, ear: 0.45, neck: [0.62, 1.2], wing: 0.3, tail: 0.5 },
      modelBaby: { muzzle: 0.9, wing: 0.3 },
      anim: (A) => ({
        tailIdle: [-0.5, -0.15, 0.3], tailRun: [0.2, 0.1, 0.1], tailFlick: 0.2,
        sit: Object.assign({}, A.sit, { tail: [0.6, 0.3, 0.2], tailYaw: [0.3, 0.4, 0.4], wrap: [0.6, 1.0, 1.4], wrapY: [0.0, 0.0, 0.0] }),
      }),
    });
    const bone = (n) => s.bones.find((b) => b[0] === n);
    const setB = (n, p) => { const b = bone(n); b[2] = p[0] * k; b[3] = p[1] * k; b[4] = p[2] * k; };
    setB('neck', GRIF.neck); setB('neck2', GRIF.neck2); setB('head', GRIF.head); setB('earL', GRIF.ear);
    s.bones.push(...W.bones);
    // the fallback's lofts: the raised feathered neck (cat units), the eagle's head
    const ck = (q) => [q[0] * k, q[1] * k, q[2] * k, q[3] * k, q[4] * k, q[5] * k];
    const body = s.fur.find((fp) => fp.name === 'body');
    body.keys = body.keys.slice(0, 7).concat([
      [0, 0.212, 0.135, 0.05, 0.05, 0.06], [0, 0.245, 0.16, 0.036, 0.036, 0.04], [0, 0.285, 0.18, 0.032, 0.032, 0.034], [0, 0.32, 0.195, 0.03, 0.03, 0.03],
    ].map(ck));
    const eg = grifEg, se = GRIF.se;
    const egK = (keys) => keys.map((q) => eg(q).concat([q[3] * se, q[4] * se, q[5] * se]));
    s.fur.find((fp) => fp.name === 'head').keys = egK([
      [0, 0.385, 0.15, 0.04, 0.04, 0.04], [0, 0.392, 0.175, 0.05, 0.048, 0.046], [0, 0.395, 0.205, 0.05, 0.046, 0.044],
      [0, 0.394, 0.23, 0.042, 0.04, 0.038], [0, 0.392, 0.248, 0.028, 0.028, 0.026], [0, 0.392, 0.258, 0.016, 0.018, 0.014],
    ]);
    // the feather tufts: narrow, pointed, swept up and back from the back of the crown
    s.fur.find((fp) => fp.name === 'ear').keys = [
      [0.0164, 0.349, 0.186, 0.0085, 0.003, 0.003], [0.019, 0.362, 0.18, 0.0065, 0.0024, 0.0024],
      [0.0215, 0.374, 0.173, 0.0035, 0.0016, 0.0016], [0.0235, 0.383, 0.167, 0.0008, 0.0008, 0.0008],
    ].map(ck);
    // the eagle's eye, beak, cere and brow (no nose leather or whiskers), its feet on the front legs
    Object.assign(s.eyes[0], { p: eg([0.0343, 0.4031, 0.2285]), r: 0.0099 * se, dir: [0.62, 0.06, 0.78], irisR: 0.9, pupilR: 0.36, rim: 0x6A4A20, babyIris: 0x2A2018 });
    s.mouth = eg([0, 0.37, 0.296]);
    const toes = [{ a: -32, len: 0.044, r: 0.0074, claw: 0.032 }, { a: 2, len: 0.054, r: 0.0078, claw: 0.034 },
      { a: 34, len: 0.044, r: 0.0074, claw: 0.032 }, { a: 180, len: 0.038, r: 0.008, lift: 0.004, claw: 0.038 }]
      .map((t) => Object.assign(t, { len: t.len * 3.3, r: t.r * 3.3, lift: (t.lift || 0) * 3.3, claw: t.claw * 3.3, clawCol: 0x161210 }));
    const KY = 0xE8B424;
    s.accent = [
      // the beak: horn-yellow at the base, the hook dark
      { kind: 'loft', bone: 'head', segs: 10, cap0: 2, cap1: 2, capLen1: 0.4, col: 0x9A8C70, babyCol: 0x3A3430, keys: egK([
        [0, 0.392, 0.252, 0.016, 0.017, 0.012], [0, 0.392, 0.268, 0.015, 0.016, 0.011], [0, 0.388, 0.284, 0.0122, 0.0132, 0.0092],
      ]) },
      { kind: 'loft', bone: 'head', segs: 10, cap0: 0, cap1: 2, capLen1: 0.4, col: 0x2A2624, babyCol: 0x3A3430, keys: egK([
        [0, 0.388, 0.284, 0.012, 0.013, 0.009], [0, 0.379, 0.298, 0.009, 0.01, 0.007], [0, 0.366, 0.306, 0.0065, 0.007, 0.005], [0, 0.352, 0.305, 0.004, 0.004, 0.003], [0, 0.343, 0.299, 0.0015, 0.0015, 0.0015],
      ]) },
      { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, capLen1: 0.5, col: 0x4A4440, babyCol: 0x4A4440, keys: egK([
        [0, 0.371, 0.25, 0.013, 0.008, 0.008], [0, 0.369, 0.272, 0.01, 0.006, 0.006], [0, 0.368, 0.29, 0.005, 0.004, 0.004],
      ]) },
      { kind: 'loft', bone: 'head', segs: 8, cap0: 2, cap1: 2, col: KY, babyCol: 0xC8B070, keys: egK([[0, 0.394, 0.247, 0.0165, 0.0175, 0.0125], [0, 0.394, 0.258, 0.016, 0.017, 0.012]]) },
      { kind: 'loft', bone: 'head', mirror: true, segs: 6, cap0: 2, cap1: 2, col: 0x4A3420, babyCol: 0xD8D0C2, keys: egK([
        [0.028, 0.416, 0.212, 0.008, 0.006, 0.004], [0.034, 0.417, 0.23, 0.008, 0.006, 0.004], [0.034, 0.413, 0.246, 0.005, 0.004, 0.003],
      ]) },
      ...birdToes([0.038 * k, 0.012 * k, 0.095 * k], toes, KY, 'fpawL'),
    ];
    s.lowerBlink = false;
    // the coat: the lion's tawny hind half, the eagle's front (dark golden-brown, a golden nape and crown), feathered
    // trousers and yellow scaly lower legs in front
    const K = { tawny: hex(0xB4884E), back: hex(0x9A7444), pale: hex(0xE2D6BE), tuft: hex(0x2A1E16), brown: hex(0x4A3220), brownDk: hex(0x2C1E12),
      gold: hex(0xB88A40), yellow: hex(KY) };
    const feath = (P) => (P.part === 'head' || P.part === 'ear' ? 1 : P.part === 'body' ? sstep(0.12 * k, 0.15 * k, P.z + 0.35 * (P.y - 0.2 * k)) : P.part === 'fleg' ? sstep(0.068 * k, 0.076 * k, P.y) : 0);
    s.paint = (P, C) => {
      cset(C, K.tawny); cmix(C, K.back, sstep(0.3, 0.9, P.ny) * 0.5); cmix(C, K.pale, sstep(-0.2, -0.7, P.ny) * 0.75);
      const fe = feath(P);
      const gold = Math.min(1, sstep(0.345 * k, 0.355 * k, P.y) + sstep(-0.2, -0.6, P.nz) * sstep(0.26 * k, 0.29 * k, P.y));
      const f = mixc(mixc(K.brown, K.brownDk, sstep(0.55, 0.75, noise(P.x * 40, P.y * 40, P.z * 40)) * 0.6), K.gold, gold * 0.8);
      cmix(C, f, fe);
      if (P.part === 'fleg') cmix(C, K.yellow, sstep(0.068 * k, 0.062 * k, P.y));
      if (P.part === 'tail') cmix(C, K.tuft, sstep(P.len - 0.14 * k, P.len - 0.1 * k, P.arc));
      cmul(C, 0.94 + 0.1 * grain(P, 60, 20));
      C.ro = 0.86; C.fl = 0.5 * (1 - fe);
    };
    // the chick-cub: pale down on the eagle half, a woolly pale tawny coat behind
    s.babyPaint = (P, C) => { cmix(C, hex(0xA89070), 0.3); cmix(C, hex(0xE4DCCC), feath(P) * 0.85); C.fl = 1; };
    const KF = { brown: hex(0x4A3220), brownDk: hex(0x2A1C10), brownLt: hex(0x6E5434), pale: hex(0xB8A890) };
    s.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.8,
      list: (md ? WA : W).feathers,
      paint(u, t, C) {
        const kk = Math.floor(u * FNC), sx = fract(u * FNC);
        if (kk === 0 || kk === 1) { vane(sx, t, C, KF.brownDk, KF.brown, KF.brownDk); cmix(C, KF.pale, (1 - t) * 0.25); }
        else vane(sx, t, C, KF.brown, KF.brownLt, KF.brownDk);
      },
      babyPaint: downFeather(hex(0xD8D0C2), hex(0xECE6DA), null),
    });
    Object.assign(s.size, { length: 0.64 * k, height: 0.36 * k, radius: 0.1 * k, eyeHeight: 0.34 * k });
    // flying: slow deep wingbeats and long glides, the front feet tucked up under the chest, the hind legs stretched back
    const wl = { every: 6, beats: 3, climb: 0.6, bob: 0.03, legs: { f: [0.4, 0.1, 2.0, 1.0], h: [0.26, -0.34, 0.45, 0.8] } };
    s.anim.wings = Object.assign({ wing: W.wing }, wl);
    s.modelSpec.anim = { wings: Object.assign({ wing: WA.wing }, wl) };
    s.anim.tailAir = [0.55, 0.2, 0.1];
    // asleep lying flat like a lion, the head down on the ground beside its front feet
    s.anim.sleep = { style: 'flat', neck: [0.45, 1.5], tail: [0.4, 0.0] };
    return s;
  };

  // ===== round 13: winged lion =====
  // A whole lion (SPEC.lion: the mane, the coat, the tufted tail, the big cat's walk) with a pair of golden eagle wings
  // growing from its shoulder blades: the birds' wing bones on the chest, posed by the legged animator's anim.wings as
  // the winged cat's and the unicorn's are (on the ground folded over the upper flanks, the coverts in rows over the
  // shoulders and the long primaries crossing over the rump as an eagle's cross over its tail; slow deep beats and long
  // glides in flight, the legs tucked like a leaping cat's). The wing is the bald eagle's sculpted layout (one long
  // fingered primary per hand bone, broad secondaries under three rows of coverts, tertials) made 2.4 times as big,
  // about 4.9 m across. The folded pose was fitted so the folded feathers lie just outside the sculpted body. The model
  // (tools/blender/wingedlion.py, the girl's wingedlionf.py on the lioness) brings the feathered wing arm grown out of
  // the shoulders and the feather atlas; the cub has small downy wing buds and flies once grown.
  ids.push('wingedlion');
  // (o: the folded pose, o.folded, o.foldedPos and o.fold { tert, sec, prim }, for trying poses)
  const wlionWing = (o = {}) => {
    const E = 2.4, bl = (len, wid, cell, layer, x) => Object.assign({ len: [len[0] * E, len[1] * E], wid: [wid[0] * E, wid[1] * E], cell, layer: layer * E, curl: 0.08 }, x || {});
    const bk = (x) => Object.assign({}, x, { back: x.back * E });
    const fo = Object.assign({ tert: [107, 103], sec: [108, 84], prim: [122, 121] }, o.fold);
    return birdWing({
      sh: [0.2, 0.965, 0.168], arm: [0.16 * E, 0.2 * E, 0.15 * E], parent: 'chest',
      fold: { hum: 86, elb: -170, wri: 172 }, spread: { roll: 2, yaw: 0, pitch: 0 },
      folded: o.folded || { roll: -37, yaw: 2.6, pitch: 3 }, foldedPos: o.foldedPos || [0.041, 0.07, -0.02],
      flap: { amp: 48, rate: 1.35, upFold: 0.3, twist: 7, glide: 4 },
      sets: [
        { parent: 'wingL', n: 3, at: [0.2, 0.9], spread: [100, 94], fold: fo.tert, y: 0.008 * E, blades: [
          bl([0.21, 0.19], [0.1, 0.095], 4, 0.0132, { curl: 0.1 }), bl([0.1, 0.09], [0.1, 0.095], 3, 0.0176, bk({ back: -0.028 }))] },
        { parent: 'wforeL', n: 6, at: [0.0, 0.97], spread: [92, 80], fold: fo.sec, layerStep: -0.0024 * E, blades: [
          bl([0.23, 0.21], [0.102, 0.096], 1, 0, { curl: 0.1 }), bl([0.14, 0.13], [0.096, 0.09], 2, 0.0055, bk({ back: -0.012 })),
          bl([0.09, 0.084], [0.09, 0.084], 3, 0.0099, bk({ back: -0.02 })), bl([0.06, 0.056], [0.084, 0.078], 7, 0.0127, bk({ back: -0.032, curl: 0.06 }))] },
        { parent: 'whandL', n: 7, at: [0.0, 1.0], spread: [66, -6], fold: fo.prim, layerStep: -0.0024 * E, blades: [
          bl([0.32, 0.43], [0.108, 0.078], 0, -0.0066, { curl: 0.08 }), bl([0.13, 0.11], [0.09, 0.072], 3, 0.0033, bk({ back: -0.024, curl: 0.06 }))] },
      ],
    });
  };
  SPEC.wingedlion = () => {
    const s = SPEC.lion(), W = wlionWing();
    s.bones.push(...W.bones);
    // a mammal: it blinks with the upper lid (spec.feathers alone would make it blink like a bird)
    s.lowerBlink = false;
    // the fallback's feathers: golden brown coverts, darker barred flight feathers, near black finger tips
    const K = { gold: hex(0x8A6438), goldHi: hex(0xB08850), brown: hex(0x4E3420), dark: hex(0x24180E), pale: hex(0xA08A6C) };
    s.feathers = () => ({
      tex: [256, 128], rough: 0.82,
      // (the model's blades: pale gray-buff undersides with the flight feathers' bars, seen from below in flight)
      under: [0xB4A690, 0.8],
      list: W.feathers,
      paint(u, t, C) {
        const k = Math.floor(u * FNC), sx = fract(u * FNC);
        if (k === 0) { vane(sx, t, C, K.brown, K.dark, K.dark); cmix(C, K.dark, sstep(0.55, 0.9, t) * 0.7); }
        else if (k === 1 || k === 4) { vane(sx, t, C, K.brown, K.gold, K.dark); cmix(C, K.dark, sstep(0.55, 0.85, Math.sin(t * 28) * 0.5 + 0.5) * 0.3); }
        else vane(sx, t, C, k === 7 ? K.goldHi : K.gold, K.pale, K.brown);
      },
      babyPaint: downFeather(hex(0xB8A486), hex(0xD6C8AE), null),
    });
    // the cub: small downy wing buds
    s.baby.wing = 0.34;
    s.modelSpec.baby.wing = 0.34;
    // flying: a few slow deep wingbeats, then a long glide on wings held a little up; the front paws tucked up under the
    // chest and the hind legs stretched out behind like a leaping cat's ([up, forward] in leg heights, flex, toe curl),
    // the tail streaming out behind, the body rising a little with each downstroke
    s.anim.wings = { wing: W.wing, every: 7, beats: 3, climb: 0.6, bob: 0.035, legs: { f: [0.36, 0.16, 1.7, 0.9], h: [0.28, -0.45, 0.3, 0.9] } };
    s.anim.tailAir = [0.55, 0.15, 0.05];
    return s;
  };

  // ===== round 14: narwhal =====
  // A narwhal (Monodon monoceros). The grown-up is a male, 4.5 m from the melon to the tips of the flukes: a spindle
  // shaped body, thickest just behind the flippers and tapering to a narrow, keeled tail stock; a small round head with a
  // bulging melon and no beak, a short mouth line, small eyes low on the head behind the corner of the mouth, one
  // blowhole on top; no dorsal fin, only a low bumpy ridge from the middle of the back to the tail stock; short round
  // flippers whose tips curl up; flukes that look put on backward (the trailing edge bulges back, with a deep notch in
  // the middle, and the tips sweep forward). Mottled skin: dark spots and blotches on gray-white, darkest and densest on
  // the back and the head, a pale belly. The tusk, about 2.2 m, grows straight forward from the left side of the upper
  // jaw with a left-handed spiral of grooves; it is a rigid piece of its own on the tusk bone (narwhalTusk below), since
  // the sculpted model is one mirrored half. A girl has no tusk (SEX_LOOK: the tusk bone is the species' horn bone) and
  // is a little smaller. The calf is about 1.6 m, rounder, with a bigger head and a blunter melon, a plain slate blue-gray
  // and no tusk. It swims by beating its flukes up and down (animWhale), hovers with small beats when still, rolls over
  // when happy and lies still at the surface asleep. The sculpted model is tools/blender/narwhal.py.
  ids.push('narwhal');
  // the tusk: a tube twisted along a left-handed helix (looking from the base toward the tip the grooves turn
  // counterclockwise), NW_TUSK.n grooves round it, a full turn every NW_TUSK.p meters along it, the grooves fading out
  // toward the smoother, paler blunt tip; a ring of skin round its base where it comes out of the lip. Local frame: the
  // origin is where it leaves the lip, +z along it (x left, y up as in the rig). Vertex colors, one shared material.
  const NW_TUSK = { len: 2.2, r0: 0.044, r1: 0.012, n: 5, p: 0.6, depth: 0.055, dir: [0.035, -0.045, 1] };
  let nwTuskC = null;
  function narwhalTusk() {
    if (nwTuskC) return nwTuskC;
    const T = NW_TUSK, AR = T.n * 4, IN = 0.06, NR = 28, pos = [], nrm = [], col = [], idx = [];
    const ivory = hex(0xF3EEDF), base = hex(0xE0D5B4), tipC = hex(0xFAF8F1), groove = hex(0xC2AE8A), skin = hex(0x3E4246);
    // the tube's axis: bent a little left and down, as real tusks are
    const ax = new THREE.Vector3().fromArray(T.dir).normalize(), up0 = new THREE.Vector3(0, 1, 0).addScaledVector(ax, -ax.y).normalize(), sd0 = new THREE.Vector3().crossVectors(up0, ax);
    const rad = (s) => { const u = clamp(s / T.len, 0, 1); return lerp(T.r0, T.r1, Math.pow(u, 1.1)); };
    const gdep = (s) => T.depth * (1 - sstep(0.55 * T.len, 0.92 * T.len, s)) * sstep(-0.02, 0.06, s);
    const ring = (s, r, colFn, twist, gk) => {
      const b = pos.length / 3;
      for (let j = 0; j <= AR; j++) {
        const th0 = (j / AR) * TAU, th = th0 + (twist ? (TAU * s) / T.p : 0), ph = (T.n * j) / AR;
        const g = 0.5 - 0.5 * Math.cos(TAU * ph), gd = gk ? gdep(s) : 0, re = r * (1 - gd * g);
        const cs = Math.cos(th), sn = Math.sin(th);
        // radial and tangential directions, the point
        const rx = sd0.x * sn + up0.x * cs, ry = sd0.y * sn + up0.y * cs, rz = sd0.z * sn + up0.z * cs;
        const tx = sd0.x * cs - up0.x * sn, ty = sd0.y * cs - up0.y * sn, tz = sd0.z * cs - up0.z * sn;
        pos.push(ax.x * s + rx * re, ax.y * s + ry * re, ax.z * s + rz * re);
        // normal: the radial direction tipped by the groove's slope across (dr/dth) and along (the taper and the twist)
        const drth = -r * gd * (T.n / 2) * Math.sin(TAU * ph), drs = (rad(s + 0.01) - rad(s - 0.01)) / 0.02 - (twist ? drth * (TAU / T.p) : 0);
        let nx = rx - (drth / re) * tx - drs * ax.x, ny = ry - (drth / re) * ty - drs * ax.y, nz = rz - (drth / re) * tz - drs * ax.z;
        const l = Math.hypot(nx, ny, nz) || 1; nrm.push(nx / l, ny / l, nz / l);
        const c = colFn(s, g * (gd / T.depth), j);
        col.push(s2l(c[0]), s2l(c[1]), s2l(c[2]));
      }
      return b;
    };
    const quads = (a, b) => { for (let j = 0; j < AR; j++) idx.push(a + j, a + j + 1, b + j, b + j, a + j + 1, b + j + 1); };
    // the tusk: ivory, yellower and a little stained near the lip, paler and polished toward the tip, the grooves darker
    const tuskCol = (s, g, j) => {
      const u = s / T.len, n = noise(j * 0.7, s * 9, 2.3);
      let c = mixc(base, ivory, sstep(0.0, 0.35, u));
      c = mixc(c, tipC, sstep(0.6, 0.97, u));
      c = mixc(c, groove, g * 0.55);
      const k = 0.94 + 0.1 * n;
      return [c[0] * k, c[1] * k, c[2] * k];
    };
    let prev = -1;
    for (let i = 0; i <= NR; i++) {
      const s = lerp(-IN, T.len - 0.016, i / NR), r = rad(Math.max(s, 0));
      const b = ring(s, r, tuskCol, true, true);
      if (prev >= 0) quads(prev, b);
      prev = b;
    }
    // the blunt rounded point
    for (const [ds, k] of [[0.008, 0.82], [0.014, 0.5]]) { const s = T.len - 0.016 + ds, b = ring(s, rad(s) * k, tuskCol, true, false); quads(prev, b); prev = b; }
    const tip = pos.length / 3;
    pos.push(ax.x * T.len, ax.y * T.len, ax.z * T.len); nrm.push(ax.x, ax.y, ax.z);
    const tc = tuskCol(T.len, 0, 0); col.push(s2l(tc[0]), s2l(tc[1]), s2l(tc[2]));
    for (let j = 0; j < AR; j++) idx.push(prev + j, prev + j + 1, tip);
    // the ring of skin round the base: in from the lip, bulging a little, closing onto the tusk
    const skinCol = () => skin;
    let pr = -1;
    for (const [s, r] of [[-0.07, 0.048], [-0.02, 0.058], [0.008, 0.056], [0.022, T.r0 * 1.02]]) { const b = ring(s, r, skinCol, false, false); if (pr >= 0) quads(pr, b); pr = b; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    nwTuskC = { geo: g, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0 }) };
    return nwTuskC;
  }
  // the rig: the chest at the thickest part is the root bone; the spine runs back from it to the flukes (each bone bends
  // the body behind its pivot) and forward through the short neck to the head; the tusk (the horn role: scaled away on
  // calves and girls) on the head, the flippers on the chest
  const NW = {
    chest: [0, 0.5, 0.45], hips: [0, 0.52, -0.35], tail1: [0, 0.54, -0.95], tail2: [0, 0.56, -1.55], fluke: [0, 0.56, -2.1],
    neck: [0, 0.48, 1.12], head: [0, 0.46, 1.45], tusk: [0.066, 0.405, 1.985], flipper: [0.39, 0.29, 1.0],
    eye: [0.262, 0.335, 1.72], mouth: [0, 0.305, 1.985],
  };
  SPEC.narwhal = () => {
    const K = { pale: hex(0xBDBEBB), cream: hex(0xDAD8D0), mid: hex(0x6E7276), dark: hex(0x2B3035), belly: hex(0xE2E0D8), calf: hex(0x56616C), calfLt: hex(0x7C8792) };
    const B = (n) => NW[n];
    // the body as two lofts meeting at the chest: the front one runs forward (chest, neck, head each own the stretch in
    // front of their pivots), the back one runs back to the tail stock (each bone owns the stretch behind its pivot)
    const st = (z, top, yw, bot, w, e) => [0, yw, z, w, top - yw, yw - bot, e || 2.1];
    const front = [st(0.4, 1.0, 0.49, 0.0, 0.48), st(0.8, 0.98, 0.48, 0.01, 0.47), st(1.1, 0.93, 0.475, 0.04, 0.43), st(1.35, 0.875, 0.47, 0.08, 0.385),
      st(1.55, 0.84, 0.46, 0.11, 0.36), st(1.75, 0.78, 0.45, 0.16, 0.31), st(1.9, 0.68, 0.44, 0.24, 0.235), st(1.99, 0.56, 0.43, 0.32, 0.12)];
    const back = [st(0.4, 1.0, 0.49, 0.0, 0.48), st(0.0, 1.0, 0.5, 0.01, 0.47), st(-0.4, 0.97, 0.51, 0.06, 0.43), st(-0.9, 0.9, 0.53, 0.15, 0.34, 2.0),
      st(-1.4, 0.8, 0.55, 0.29, 0.22, 1.85), st(-1.8, 0.71, 0.56, 0.4, 0.12, 1.7), st(-2.08, 0.645, 0.56, 0.475, 0.06, 1.7), st(-2.18, 0.61, 0.56, 0.51, 0.04, 1.8)];
    // the flukes: a thin plate along x, its chord between the leading edge zl and the trailing edge zt (convex, notched)
    const fk = [[0.0, -2.07, -2.38, 0.032], [0.07, -2.09, -2.49, 0.03], [0.18, -2.1, -2.55, 0.026], [0.3, -2.08, -2.55, 0.021], [0.4, -2.04, -2.48, 0.016], [0.48, -1.99, -2.36, 0.012], [0.54, -1.96, -2.22, 0.009], [0.565, -1.97, -2.1, 0.007]];
    const fluke = fk.map(([x, zl, zt, th]) => [x, 0.56, (zl + zt) / 2, (zl - zt) / 2, th, th, 2.0]);
    // a flipper: short, round, out to the side, back and down, the tip curling up
    const flip = [[0.38, 0.3, 1.0, 0.085, 0.032], [0.47, 0.24, 0.93, 0.085, 0.028], [0.55, 0.19, 0.85, 0.075, 0.022], [0.61, 0.17, 0.77, 0.055, 0.016], [0.645, 0.19, 0.71, 0.03, 0.011]].map(([x, y, z, w, th]) => [x, y, z, w, th, th, 2.0]);
    return {
      size: { length: 4.5, height: 1.0, radius: 0.5, eyeHeight: 0.34, baby: { length: 3.75, height: 1.0, radius: 0.5, eyeHeight: 0.36 } },
      tex: [256, 512], rough: 0.4,
      detail: { kind: 'skin', tile: 0.08, amt: 0.08, bump: 0.15, sheen: 0.04 },
      bones: [
        ['chest', null, ...B('chest')], ['hips', 'chest', ...B('hips')], ['tail1', 'hips', ...B('tail1')], ['tail2', 'tail1', ...B('tail2')], ['fluke', 'tail2', ...B('fluke')],
        ['neck', 'chest', ...B('neck')], ['head', 'neck', ...B('head')], ['tusk', 'head', ...B('tusk')], ['flipperL', 'chest', ...B('flipper'), 1],
      ],
      fur: [
        { name: 'body', bones: ['chest', 'hips', 'tail1', 'tail2', 'fluke'], blend: 0.12, segs: 18, sub: 3, cap1: 2, keys: back },
        { name: 'head', bones: ['chest', 'neck', 'head'], blend: 0.1, segs: 18, sub: 3, cap1: 3, capLen1: 0.7, keys: front },
        { name: 'fluke', bones: ['fluke'], mirror: true, segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: fluke, texScale: 0.6 },
        { name: 'flipper', bones: ['flipperL'], mirror: true, segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: flip, texScale: 0.5 },
      ],
      // (the sculpted model's look in short: dark gray marbling over a gray back, breaking up into spots down the flanks,
      // a pale belly, the flukes and flippers darker with dark edges)
      paint(P, C) {
        const up = P.ny, fin = P.part === 'fluke' || P.part === 'flipper';
        cset(C, K.pale);
        cmix(C, K.cream, sstep(0.1, -0.55, up) * 0.85);
        cmix(C, K.mid, sstep(-0.2, 0.75, up) * 0.85);
        // how thick the marbling is: dense on the back and the head, few spots on the belly
        const D = clamp(0.06 + 0.94 * sstep(-0.6, 0.7, up) + (P.part === 'head' ? 0.3 * sstep(-0.75, 0, up) : 0) + (fin ? 0.4 : 0), 0, 1.1);
        const n = fbm(P.x * 14 + 0.4 * noise(P.x * 2.3, P.y * 2.3, P.z * 2.3), P.y * 14, P.z * 9.8, 3), t = 0.66 - 0.32 * D;
        const sp = cells(P.x * 16 + 3.1, P.y * 16, P.z * 11) < 0.24 + 0.1 * noise(P.x * 40, P.y * 40, P.z * 40) ? sstep(0.0, 0.25, D) * sstep(0.95, 0.6, D) : 0;
        cmix(C, mixc(K.mid, K.dark, 0.4 + 0.6 * noise(P.x * 3.5, P.y * 3.5, P.z * 2.5)), D > 0.05 ? Math.max(sstep(t - 0.025, t + 0.025, n), sp * 0.9) : 0);
        cmix(C, K.belly, sstep(-0.35, -0.75, up) * (fin ? 0.3 : 0.8));
        // the flukes and flippers dark at their edges
        if (fin) cmix(C, K.dark, Math.max(sstep(0.6, 0.95, Math.abs(P.sd)), sstep(0.75, 1.0, P.v)) * 0.8);
        cmul(C, 0.95 + 0.08 * noise(P.x * 30, P.y * 30, P.z * 30));
        C.ro = 0.36;
      },
      // the calf: a plain slate blue-gray, a little paler underneath
      babyPaint(P, C) {
        cset(C, K.calf);
        cmix(C, K.calfLt, sstep(-0.2, -0.75, P.ny) * 0.8);
        cmul(C, 0.96 + 0.06 * noise(P.x * 20, P.y * 20, P.z * 20));
      },
      accent: [],
      extras: () => { const T = narwhalTusk(); return [{ bone: 'tusk', name: 'tusk', geo: T.geo, mat: T.mat, at: B('tusk') }]; },
      // the menu picture of a grown-up with its tusk: framed on the whole length from the tusk's tip to the flukes, seen
      // more from the side (a girl or a calf has no tusk and is framed as every other animal)
      icon: (R) => (R.hornK === 0 || R.age < 0.6 ? null : { size: 6.6, at: [0, 0.48, 0.8], dir: [0.9, 0.45, 0.45] }),
      eyes: [{ bone: 'head', p: B('eye'), r: 0.022, dir: [0.93, 0.08, 0.36], iris: 0x2A2220, irisR: 0.95, pupilR: 0.5, rim: 0x101010, lid: [0.75, -0.72, 0.2] }],
      mouth: B('mouth'),
      anim: {
        type: 'whale', walk: 0.5, run: 1.0, stride: 1.0, floatDepth: 0.82,
        spine: ['chest', 'hips', 'tail1', 'tail2', 'fluke'], front: ['neck', 'head'],
        // the stroke: per spine bone the share of the beat (up and down, radians) and its lag (a wave running back to the
        // flukes, which lead the tail stock a quarter beat so they bite the water)
        wave: [0.02, 0.05, 0.13, 0.24, 0.44], lag: [0.0, 0.55, 1.15, 1.75, 3.3],
        rate: 0.33, hover: 0.32, bend: [0.05, 0.08, 0.1, 0.1, 0.06], neckBend: [0.06, 0.08], bank: 0.16,
        swimHead: [0.035, 0.07, 0.05],
      },
      // the calf: rounder and shorter, flippers and flukes a little smaller
      // (round 16b: its head small and round, as a real calf's: it was bigger with a blunter melon, on a body shortened
      // more, and read as a sperm whale calf's square head; the sculpted model's baby offsets lower its forehead too)
      baby: { head: 1.02, muzzle: 1.0, eye: 1.12, neck: [0.9, 1.0], body: [1.03, 1.03, 0.88], tail: 0.9, roles: { tusk: 'horn' }, noDrop: true },
    };
  };

  // ===== round 15: manatee =====
  // An Amazonian manatee (Trichechus inunguis), 2.6 m from the lip to the edge of the tail and 0.9 m deep: a long round
  // body with no neck to speak of, a small head ending in a big bristly upper lip pad that faces down and forward, the
  // nostrils on top of the snout, tiny eyes, no ears to see; long flippers with no nails; a round paddle of a tail.
  // Smooth dark gray skin with fine wrinkles, and the white to pink patch on the chest and belly this kind has. Boys
  // and girls look the same. The calf, about 1.1 m, is the same shape, paler and smoother. It swims by slow up and
  // down strokes of the paddle (the narwhal's whale animator, with the manatee's own steps on top: animManatee). The
  // sculpted model is tools/blender/manatee.py; without it this is the loft body below.
  ids.push('manatee');
  const MN = {
    chest: [0, 0.45, 0.15], hips: [0, 0.45, -0.3], tail1: [0, 0.46, -0.65], tail2: [0, 0.47, -0.9], fluke: [0, 0.47, -1.0],
    neck: [0, 0.44, 0.6], head: [0, 0.42, 0.8], snout: [0, 0.33, 1.02], flipper: [0.32, 0.29, 0.52],
    eye: [0.237, 0.505, 0.862], mouth: [0, 0.165, 1.115],
  };
  // the bristles on the lip pads: short stiff pale bristles standing out of the two pads of the upper lip (the pads as
  // in tools/blender/manatee.py: PAD_C, PAD_R, where they stand out of the muzzle, MUZ_C, MUZ_R), pointing out and a
  // little down, both sides in one rigid piece on the snout bone (its origin at the snout's pivot). Vertex colors.
  let mnBristleC = null;
  function manateeBristles() {
    if (mnBristleC) return mnBristleC;
    const pos = [], col = [], idx = [], r = rng(1507), root = MN.snout;
    const PC = [0.055, 0.25, 1.1], PR = [0.09, 0.09, 0.1], MC = [0, 0.31, 1.08], MR = [0.17, 0.155, 0.15];
    const ell = (p, c, rr) => { const q = [(p[0] - c[0]) / rr[0], (p[1] - c[1]) / rr[1], (p[2] - c[2]) / rr[2]]; return (Math.hypot(q[0], q[1], q[2]) - 1) * Math.min(rr[0], rr[1], rr[2]); };
    const pale = hex(0xC9BFAE), dark = hex(0x6A6258);
    let n = 0;
    for (let k = 0; k < 4000 && n < 95; k++) {
      // a point on the pad's ellipsoid, front and lower half; kept where the pad stands out of the muzzle
      const u = r() * TAU, v = Math.acos(1 - 2 * r());
      const e = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
      const p = [PC[0] + e[0] * PR[0], PC[1] + e[1] * PR[1], PC[2] + e[2] * PR[2]];
      if (p[2] < 1.08 || p[1] > 0.33 || p[1] < 0.185 || p[0] < 0.012 || ell(p, MC, MR) < 0.006) continue;
      const nr = [e[0] / PR[0], e[1] / PR[1], e[2] / PR[2]], nl = Math.hypot(...nr);
      let d = [nr[0] / nl, nr[1] / nl - 0.45, nr[2] / nl + 0.15]; const dl = Math.hypot(...d); d = d.map((a) => a / dl);
      const len = 0.012 + 0.01 * r(), rad = 0.0011 + 0.0005 * r(), sh = 0.85 + 0.3 * r();
      for (const sx of [1, -1]) {
        const b = pos.length / 3, P0 = [p[0] * sx - d[0] * sx * 0.003, p[1] - d[1] * 0.003, p[2] - d[2] * 0.003], D = [d[0] * sx, d[1], d[2]];
        // two sides across the bristle, then the tip
        const a0 = Math.abs(D[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let s1 = [D[1] * a0[2] - D[2] * a0[1], D[2] * a0[0] - D[0] * a0[2], D[0] * a0[1] - D[1] * a0[0]]; const sl = Math.hypot(...s1); s1 = s1.map((a) => a / sl);
        const s2 = [D[1] * s1[2] - D[2] * s1[1], D[2] * s1[0] - D[0] * s1[2], D[0] * s1[1] - D[1] * s1[0]];
        for (let j = 0; j < 3; j++) { const a = (j / 3) * TAU, c = Math.cos(a) * rad, s = Math.sin(a) * rad; pos.push(P0[0] + s1[0] * c + s2[0] * s - root[0], P0[1] + s1[1] * c + s2[1] * s - root[1], P0[2] + s1[2] * c + s2[2] * s - root[2]); col.push(...dark.map((q) => s2l(q * sh))); }
        pos.push(P0[0] + D[0] * len - root[0], P0[1] + D[1] * len - root[1], P0[2] + D[2] * len - root[2]); col.push(...pale.map((q) => s2l(Math.min(1, q * sh))));
        for (let j = 0; j < 3; j++) idx.push(b + j, b + ((j + 1) % 3), b + 3);
      }
      n++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals(); g.computeBoundingSphere();
    mnBristleC = { geo: g, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }) };
    return mnBristleC;
  }
  SPEC.manatee = () => {
    const K = { skin: hex(0x4C5053), back: hex(0x3E4245), belly: hex(0x5E6264), patch: hex(0xE6CBC2), patchPk: hex(0xD9A9A0), lip: hex(0x5A5650), calf: hex(0x75797C), calfLt: hex(0x878B8D) };
    const B = (n) => MN[n];
    const st = (z, top, yw, bot, w, e) => [0, yw, z, w, top - yw, yw - bot, e || 2.1];
    const front = [st(0.15, 0.9, 0.45, 0.0, 0.42), st(0.4, 0.86, 0.45, 0.03, 0.39), st(0.6, 0.77, 0.45, 0.09, 0.32), st(0.75, 0.72, 0.44, 0.12, 0.275),
      st(0.9, 0.66, 0.42, 0.13, 0.235), st(1.02, 0.6, 0.38, 0.13, 0.2), st(1.12, 0.52, 0.33, 0.14, 0.17), st(1.2, 0.43, 0.3, 0.17, 0.12)];
    const back = [st(0.15, 0.9, 0.45, 0.0, 0.42), st(-0.15, 0.88, 0.46, 0.02, 0.41), st(-0.45, 0.82, 0.47, 0.1, 0.36), st(-0.7, 0.72, 0.47, 0.22, 0.27, 2.0),
      st(-0.9, 0.62, 0.47, 0.33, 0.17, 1.9), st(-1.0, 0.56, 0.47, 0.39, 0.1, 1.9)];
    // the paddle: a round flat spoon along x, its chord between the leading edge zl and the trailing edge zt
    const pd = [[0.0, -0.95, -1.38, 0.032], [0.1, -0.96, -1.37, 0.029], [0.18, -0.98, -1.34, 0.025], [0.24, -1.0, -1.3, 0.021], [0.28, -1.04, -1.25, 0.017], [0.31, -1.1, -1.18, 0.013], [0.32, -1.13, -1.15, 0.01]];
    const paddle = pd.map(([x, zl, zt, th]) => [x, 0.47, (zl + zt) / 2, (zl - zt) / 2, th, th, 2.0]);
    // a flipper: long, out to the side and down, a little forward, round at the tip, no nails
    const flip = [[0.32, 0.29, 0.52, 0.08, 0.035], [0.42, 0.22, 0.5, 0.075, 0.03], [0.5, 0.15, 0.47, 0.07, 0.025], [0.57, 0.09, 0.43, 0.06, 0.02], [0.62, 0.05, 0.4, 0.035, 0.014]].map(([x, y, z, w, th]) => [x, y, z, w, th, th, 2.0]);
    return {
      size: { length: 2.6, height: 0.9, radius: 0.42, eyeHeight: 0.5, baby: { length: 2.5, height: 0.9, radius: 0.42, eyeHeight: 0.5 } },
      tex: [256, 512], rough: 0.5,
      detail: { kind: 'skin', tile: 0.06, amt: 0.1, bump: 0.2, sheen: 0.03 },
      bones: [
        ['chest', null, ...B('chest')], ['hips', 'chest', ...B('hips')], ['tail1', 'hips', ...B('tail1')], ['tail2', 'tail1', ...B('tail2')], ['fluke', 'tail2', ...B('fluke')],
        ['neck', 'chest', ...B('neck')], ['head', 'neck', ...B('head')], ['snout', 'head', ...B('snout')], ['flipperL', 'chest', ...B('flipper'), 1],
      ],
      fur: [
        { name: 'body', bones: ['chest', 'hips', 'tail1', 'tail2', 'fluke'], blend: 0.12, segs: 18, sub: 3, cap1: 2, keys: back },
        { name: 'head', bones: ['chest', 'neck', 'head', 'snout'], blend: 0.1, segs: 18, sub: 3, cap1: 3, capLen1: 0.5, keys: front },
        { name: 'fluke', bones: ['fluke'], mirror: true, segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: paddle, texScale: 0.6 },
        { name: 'flipper', bones: ['flipperL'], mirror: true, segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: flip, texScale: 0.5 },
      ],
      // (the sculpted model's look in short: dark gray, darker on the back, the pale pink patch on the chest and belly)
      paint(P, C) {
        const up = P.ny;
        cset(C, K.skin);
        cmix(C, K.back, sstep(0.1, 0.8, up) * 0.8);
        cmix(C, K.belly, sstep(-0.2, -0.8, up) * 0.6);
        if (P.part === 'body' || P.part === 'head') cmix(C, mixc(K.patch, K.patchPk, 0.5 + 0.5 * noise(P.x * 6, P.y * 6, P.z * 6)), sstep(-0.35, -0.75, up) * sstep(-0.55, -0.2, P.z) * sstep(0.62, 0.35, P.z) * sstep(0.1, 0.6, noise(P.x * 3.2, P.y * 3.2, P.z * 2.4) + 0.45));
        if (P.part === 'head') cmix(C, K.lip, sstep(1.0, 1.12, P.z) * 0.6);
        cmul(C, 0.95 + 0.08 * noise(P.x * 30, P.y * 30, P.z * 30));
        C.ro = 0.48;
      },
      // the calf: paler and smoother, the same patch faintly
      babyPaint(P, C) {
        cset(C, K.calf);
        cmix(C, K.calfLt, sstep(-0.2, -0.75, P.ny) * 0.8);
        cmul(C, 0.96 + 0.06 * noise(P.x * 20, P.y * 20, P.z * 20));
      },
      accent: [],
      extras: () => { const T = manateeBristles(); return [{ bone: 'snout', name: 'bristles', geo: T.geo, mat: T.mat, at: B('snout') }]; },
      eyes: [{ bone: 'head', p: B('eye'), r: 0.009, dir: [0.93, 0.12, 0.34], iris: 0x2A2018, irisR: 0.97, pupilR: 0.45, rim: 0x0E0C0A, lid: [0.7, -0.7, 0.2] }],
      mouth: B('mouth'), mouthBone: 'snout',
      anim: {
        type: 'manatee', walk: 0.4, run: 0.8, stride: 1.0, floatDepth: 0.76,
        spine: ['chest', 'hips', 'tail1', 'tail2', 'fluke'], front: ['neck', 'head'],
        // slow strokes, most of the beat in the paddle, which leads the tail stock a little
        wave: [0.015, 0.04, 0.11, 0.2, 0.34], lag: [0.0, 0.5, 1.0, 1.5, 2.5],
        rate: 0.3, hover: 0.24, bend: [0.05, 0.09, 0.12, 0.12, 0.08], neckBend: [0.08, 0.1], bank: 0.18,
        swimHead: [0.04, 0.09, 0.07],
      },
      // the calf: the same shape, the head a little bigger, the body a little shorter
      baby: { head: 1.12, muzzle: 0.92, eye: 1.12, neck: [0.95, 1.02], body: [1.02, 1.02, 0.94], tail: 0.95, noDrop: true },
    };
  };
  // round 15: manatee (end of the spec)

  // ===== round 18: the bottlenose dolphin =====
  // A common bottlenose dolphin (Tursiops truncatus). The grown-up is 2.7 m from the tip of the beak to the tips of the
  // flukes, 0.6 m deep: a streamlined spindle, thickest just behind the flippers, the tail stock narrow and keeled; a
  // rounded melon over a short thick beak with a crease between them, the curved mouth line turning up at its corner
  // (the "smile"), small eyes just behind and above it, one crescent blowhole on top; a tall curved dorsal fin in the
  // middle of the back, pointed flippers low on the sides, broad pointed flukes with a notch in the middle. Gray with a
  // darker cape over the back, a pale belly. A boy is a little bigger than a girl (SEX_LOOK); otherwise they look the
  // same. The calf (about 1.1 m) is paler, with faint pale fetal fold stripes down its sides. It swims like the narwhal
  // (animWhale) but quicker, and leaps (animDolphin below, 60_actors Leap). The sculpted model is tools/blender/dolphin.py;
  // without it this is the loft body below.
  ids.push('dolphin');
  const DL = {
    chest: [0, 0.3, 0.12], hips: [0, 0.31, -0.3], tail1: [0, 0.33, -0.72], tail2: [0, 0.35, -1.06], fluke: [0, 0.36, -1.33],
    neck: [0, 0.3, 0.5], head: [0, 0.3, 0.7], flipper: [0.2, 0.16, 0.42],
    eye: [0.1345, 0.27, 0.852], mouth: [0, 0.2, 1.13],
  };
  SPEC.dolphin = () => {
    const K = { side: hex(0x6B7178), cape: hex(0x41474E), belly: hex(0xDCDAD4), fin: hex(0x50565D), calf: hex(0x8A9096), calfCape: hex(0x6A7077), calfBelly: hex(0xE2E0DA) };
    const B = (n) => DL[n];
    const st = (z, top, yw, bot, w, e) => [0, yw, z, w, top - yw, yw - bot, e || 2.1];
    const front = [st(0.12, 0.595, 0.305, 0.002, 0.25), st(0.35, 0.575, 0.3, 0.012, 0.24), st(0.55, 0.53, 0.295, 0.035, 0.215), st(0.7, 0.48, 0.29, 0.065, 0.18),
      st(0.82, 0.42, 0.28, 0.1, 0.145), st(0.92, 0.35, 0.265, 0.13, 0.105), st(1.0, 0.27, 0.235, 0.15, 0.065), st(1.08, 0.235, 0.21, 0.17, 0.042), st(1.13, 0.215, 0.2, 0.185, 0.025)];
    const back = [st(0.12, 0.595, 0.305, 0.002, 0.25), st(-0.1, 0.593, 0.31, 0.01, 0.245), st(-0.35, 0.58, 0.32, 0.04, 0.2), st(-0.6, 0.555, 0.33, 0.09, 0.155, 2.0),
      st(-0.85, 0.515, 0.34, 0.16, 0.105, 1.85), st(-1.1, 0.465, 0.35, 0.235, 0.06, 1.7), st(-1.3, 0.415, 0.36, 0.3, 0.035, 1.7), st(-1.4, 0.39, 0.36, 0.33, 0.026, 1.8)];
    // the flukes: a thin plate along x, its chord between the leading edge zl and the trailing edge zt, pointed tips
    const fk = [[0.0, -1.33, -1.5, 0.03], [0.06, -1.36, -1.53, 0.027], [0.12, -1.4, -1.55, 0.022], [0.18, -1.46, -1.57, 0.016], [0.24, -1.52, -1.6, 0.011], [0.28, -1.57, -1.625, 0.008], [0.31, -1.62, -1.645, 0.006]];
    const fluke = fk.map(([x, zl, zt, th]) => [x, 0.36, (zl + zt) / 2, (zl - zt) / 2, th, th, 2.0]);
    // a flipper: low on the side, out, back and down to a point
    const flip = [[0.2, 0.17, 0.44, 0.07, 0.028], [0.27, 0.13, 0.38, 0.065, 0.022], [0.33, 0.1, 0.31, 0.05, 0.016], [0.37, 0.085, 0.25, 0.032, 0.011], [0.39, 0.08, 0.21, 0.012, 0.007]].map(([x, y, z, w, th]) => [x, y, z, w, th, th, 2.0]);
    // the dorsal fin: up from the back, its chord along z, swept back and curving to a point
    const fin = [[0.56, -0.1, 0.22, 0.03], [0.66, -0.15, 0.15, 0.022], [0.73, -0.21, 0.1, 0.015], [0.79, -0.28, 0.055, 0.01], [0.82, -0.35, 0.02, 0.006]].map(([y, z, w, th]) => [0, y, z, w, th, th, 2.0]);
    return {
      size: { length: 2.7, height: 0.6, radius: 0.27, eyeHeight: 0.27, baby: { length: 2.5, height: 0.62, radius: 0.28, eyeHeight: 0.28 } },
      tex: [256, 512], rough: 0.32,
      detail: { kind: 'skin', tile: 0.06, amt: 0.05, bump: 0.1, sheen: 0.05 },
      bones: [
        ['chest', null, ...B('chest')], ['hips', 'chest', ...B('hips')], ['tail1', 'hips', ...B('tail1')], ['tail2', 'tail1', ...B('tail2')], ['fluke', 'tail2', ...B('fluke')],
        ['neck', 'chest', ...B('neck')], ['head', 'neck', ...B('head')], ['flipperL', 'chest', ...B('flipper'), 1],
      ],
      fur: [
        { name: 'body', bones: ['chest', 'hips', 'tail1', 'tail2', 'fluke'], blend: 0.1, segs: 18, sub: 3, cap1: 2, keys: back },
        { name: 'head', bones: ['chest', 'neck', 'head'], blend: 0.08, segs: 18, sub: 3, cap1: 3, capLen1: 0.5, keys: front },
        { name: 'fluke', bones: ['fluke'], mirror: true, segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: fluke, texScale: 0.5 },
        { name: 'flipper', bones: ['flipperL'], mirror: true, segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: flip, texScale: 0.4 },
        { name: 'fin', bones: ['chest'], segs: 8, sub: 2, cap1: 2, side: [0, 0, 1], keys: fin, texScale: 0.4 },
      ],
      // (the sculpted model's look in short: gray, a darker cape over the back, a pale belly, darker fins)
      paint(P, C) {
        const up = P.ny, fins = P.part === 'fluke' || P.part === 'flipper' || P.part === 'fin';
        cset(C, K.side);
        cmix(C, K.cape, sstep(0.25, 0.75, up) * (P.part === 'head' ? 0.7 : 1));
        cmix(C, K.belly, sstep(-0.25, -0.7, up) * (fins ? 0.15 : 0.95));
        if (fins) cmix(C, K.fin, 0.6);
        cmul(C, 0.96 + 0.06 * noise(P.x * 25, P.y * 25, P.z * 25));
        C.ro = 0.3;
      },
      // the calf: paler, with faint pale fetal fold stripes across its sides
      babyPaint(P, C) {
        const up = P.ny;
        cset(C, K.calf);
        cmix(C, K.calfCape, sstep(0.3, 0.8, up) * 0.8);
        cmix(C, K.calfBelly, sstep(-0.2, -0.7, up) * 0.9);
        if (P.part === 'body') cmix(C, K.calfBelly, 0.3 * sstep(0.6, 0.9, Math.cos(P.z * 42)) * sstep(-0.3, 0.1, P.z) * sstep(0.12, -0.25, P.z) * sstep(0.7, 0.2, Math.abs(up)));
        cmul(C, 0.97 + 0.05 * noise(P.x * 20, P.y * 20, P.z * 20));
      },
      accent: [],
      eyes: [{ bone: 'head', p: B('eye'), r: 0.013, dir: [0.92, 0.1, 0.38], iris: 0x3A2A1E, irisR: 0.95, pupilR: 0.5, rim: 0x101010, lid: [0.75, -0.72, 0.2] }],
      mouth: B('mouth'),
      anim: {
        type: 'dolphin', walk: 0.5, run: 1.0, stride: 1.0, floatDepth: 0.47,
        spine: ['chest', 'hips', 'tail1', 'tail2', 'fluke'], front: ['neck', 'head'],
        // quick strokes, most of the beat in the tail stock and the flukes (which lead it a quarter beat)
        wave: [0.02, 0.05, 0.14, 0.26, 0.46], lag: [0.0, 0.55, 1.15, 1.75, 3.3],
        rate: 0.36, hover: 0.4, bend: [0.05, 0.08, 0.11, 0.11, 0.07], neckBend: [0.05, 0.07], bank: 0.2,
        swimHead: [0.03, 0.06, 0.05],
      },
      // the calf: the same shape, the head and the flippers a little bigger, the body a little shorter and rounder
      baby: { head: 1.1, muzzle: 0.9, eye: 1.12, neck: [0.95, 1.02], body: [1.04, 1.04, 0.92], tail: 0.95, noDrop: true },
    };
  };
  // round 18: the bottlenose dolphin (end of the spec)

  // ---------- age: baby proportions ----------
  // Every bone gets a baby map g(p) = c1 + M (p - c0): c0 is the adult pivot, c1 the baby pivot, M a 3x3 linear map
  // (row-major array). Child pivots ride on their parent's map so joints stay connected; the whole skeleton drops so the
  // shorter legs still reach the ground. The head map also shortens the muzzle (compresses along eye -> mouth).
  // Vertices get sum(w * g(p)) as a morph target, written relative to the bone offsets, so at runtime setAge only
  // lerps bone rest positions and sets one morph influence per mesh.
  const BABY_DEF = {
    head: 1.45, muzzle: 0.65, eye: 1.12, ear: 0.95, neck: [0.75, 1.12], body: [1.1, 1.1, 0.82], leg: [0.7, 1.18],
    tail: 0.55, wing: 0.45, fluff: 0, legAxis: true,
  };
  const ROLE_RX = [
    [/^(hips|chest|spine|rump|s\d+)$/, 'body'], [/^neck/, 'neck'], [/^head$/, 'head'], [/^ear[LR]$/, 'ear'],
    [/^(antler|horn)/, 'horn'], [/^tail/, 'tail'], [/^(thigh|shin|hmeta|hpaw|arm|fore|fmeta|fpaw)[LR]$/, 'leg'],
    [/^(wing|wfore|whand)[LR]$/, 'wing'], [/^f\d+[LR]$/, 'feather'],
  ];
  function boneRole(nm) { for (const r of ROLE_RX) if (r[0].test(nm)) return r[1]; return 'inherit'; }
  const m3 = {
    diag: (x, y, z) => [x, 0, 0, 0, y, 0, 0, 0, z],
    scale: (s) => [s, 0, 0, 0, s, 0, 0, 0, s],
    // scale by a along unit d and by b across it
    axis: (d, a, b) => [b + (a - b) * d.x * d.x, (a - b) * d.x * d.y, (a - b) * d.x * d.z, (a - b) * d.y * d.x, b + (a - b) * d.y * d.y, (a - b) * d.y * d.z, (a - b) * d.z * d.x, (a - b) * d.z * d.y, b + (a - b) * d.z * d.z],
    mul: (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; },
  };
  // apply a bone map to p (Vector3), writing into out
  function babyApply(mp, p, out) {
    let x = p.x - mp.c0.x, y = p.y - mp.c0.y, z = p.z - mp.c0.z;
    if (mp.muz) {
      const u = mp.muz, k = (p.x - u.e.x) * u.d.x + (p.y - u.e.y) * u.d.y + (p.z - u.e.z) * u.d.z;
      if (k > 0) { const s = (1 - u.f) * k; x -= u.d.x * s; y -= u.d.y * s; z -= u.d.z * s; }
    }
    const M = mp.M;
    return out.set(mp.c1.x + M[0] * x + M[1] * y + M[2] * z, mp.c1.y + M[3] * x + M[4] * y + M[5] * z, mp.c1.z + M[6] * x + M[7] * y + M[8] * z);
  }
  function babyMaps(spec, defs, rest, boneIndex) {
    const B = Object.assign({}, BABY_DEF, spec.baby || {});
    const byName = {}, kids = {};
    for (const d of defs) { kids[d.name] = []; }
    for (const d of defs) if (d.parent) kids[d.parent].push(d.name);
    const eye = spec.eyes && spec.eyes[0] ? new THREE.Vector3(0, spec.eyes[0].p[1], spec.eyes[0].p[2]) : null;
    const mouth = new THREE.Vector3().fromArray(spec.mouth);
    const roleOf = (nm) => (B.roles && B.roles[nm]) || boneRole(nm);
    // segment direction of a chain bone: toward its first child of the same role (or away from its parent at a leaf)
    const segDir = (d) => {
      const r = roleOf(d.name), k = kids[d.name].find((c) => roleOf(c) === r) || (r === 'neck' ? kids[d.name].find((c) => roleOf(c) === 'head') : null);
      if (k) return rest[k].clone().sub(rest[d.name]).normalize();
      if (d.parent && roleOf(d.parent) === r) return rest[d.name].clone().sub(rest[d.parent]).normalize();
      return new THREE.Vector3(0, -1, 0);
    };
    const build = (drop) => {
      const maps = [];
      for (const d of defs) {
        const role = roleOf(d.name), par = d.parent ? byName[d.parent] : null, prole = d.parent ? roleOf(d.parent) : null;
        let L = null, inherit = false;
        switch (role) {
          case 'body': L = m3.diag(B.body[0], B.body[1], B.body[2]); break;
          case 'neck': L = m3.axis(segDir(d), B.neck[0], B.neck[1]); break;
          case 'head': L = m3.scale(B.head); break;
          case 'ear': L = m3.scale(B.ear); inherit = true; break;
          case 'horn': L = m3.scale(1 / B.head); inherit = true; break;
          case 'tail': if (prole === 'tail') inherit = true; else L = m3.scale(B.tail); break;
          case 'leg': L = B.legAxis ? m3.axis(segDir(d), B.leg[0], B.leg[1]) : m3.scale(B.leg[0]); break;
          case 'wing': if (prole === 'wing') inherit = true; else L = m3.scale(B.wing); break;
          default: inherit = true;
        }
        let M = L || m3.scale(1);
        if (inherit && par) M = L ? m3.mul(par.M, L) : par.M.slice();
        const c0 = rest[d.name].clone(), c1 = new THREE.Vector3();
        if (par) babyApply(par, c0, c1); else c1.copy(c0).add(_v1.set(0, -drop, 0));
        const mp = { name: d.name, role, c0, c1, M, muz: null };
        if (role === 'head' && eye && B.muzzle < 1) {
          // (muzzleDir: shorten the muzzle along this direction instead of toward the mouth, so a long muzzle with a
          // low mouth does not lose its depth: the dogs)
          const dir = B.muzzleDir ? new THREE.Vector3().fromArray(B.muzzleDir) : mouth.clone().sub(eye); dir.x = 0;
          if (dir.lengthSq() > 1e-8) mp.muz = { e: eye.clone().addScaledVector(dir.clone().normalize(), -0.004), d: dir.normalize(), f: B.muzzle };
        }
        byName[d.name] = mp;
        maps.push(mp);
      }
      return maps;
    };
    let maps = build(0);
    // drop the skeleton so the (shorter) legs still reach the ground
    if (!B.noDrop) {
      let s = 0, n = 0;
      for (const mp of maps) if (mp.role === 'leg' && !kids[mp.name].some((c) => roleOf(c) === 'leg')) { s += mp.c1.y - mp.c0.y; n++; }
      const drop = n ? s / n : 0;
      if (Math.abs(drop) > 1e-5) { for (const k in byName) delete byName[k]; maps = build(drop); }
    }
    return { B, maps, byName };
  }
  // per-vertex baby offset for a skinned vertex: g(p) blended by weights, minus the bone offsets (morph is relative)
  const _bp = new THREE.Vector3(), _bs = new THREE.Vector3();
  function babyDelta(ag, p, n, four, out) {
    _bs.set(0, 0, 0); out.set(0, 0, 0);
    let wb = 0, role = '';
    for (let k = 0; k < 4; k++) {
      const w = four[k][1];
      if (w <= 0) continue;
      const mp = ag.maps[four[k][0]];
      babyApply(mp, p, _bp);
      out.addScaledVector(_bp, w);
      _bs.addScaledVector(mp.c1, w).addScaledVector(mp.c0, -w);
      if (w > wb) { wb = w; role = mp.role; }
    }
    out.sub(p);
    // round 8: a baby skinned about its own rest pose (baby.rebind, see applyAge) takes the whole offset
    if (!ag.B.rebind) out.sub(_bs);
    // downy fluff for baby birds: puff the body out a little, unevenly
    if (ag.fluff && n && (role === 'body' || role === 'neck' || role === 'tail')) {
      const f = ag.fluff * (0.55 + 0.9 * noise(p.x * 90, p.y * 90, p.z * 90));
      out.x += n.x * f; out.y += n.y * f; out.z += n.z * f;
    }
    return out;
  }

  // ---------- shared behavior helpers ----------
  function blinkScale(t, rnd) {
    const period = 3.2 + rnd * 2.5, ph = fract(t / period + rnd * 7.1);
    const k = ph * period; // seconds into cycle
    if (k < 0.16) { const x = k / 0.16; return Math.max(0.12, Math.abs(1 - 2 * x)); }
    return 1;
  }
  // smooth pseudo-random look target that changes every few seconds
  function lookTarget(t, rnd, period, amp) {
    const k = Math.floor(t / period + rnd * 13), f = fract(t / period + rnd * 13);
    const a = (hash3(k, 7, (rnd * 1000) | 0) - 0.5) * 2, b = (hash3(k + 1, 7, (rnd * 1000) | 0) - 0.5) * 2;
    const s = sstep(0.0, 0.25, f);
    return lerp(a, b, s) * amp;
  }
  // critically damped spring toward target (exact solution, stable for any dt); S[k + 'V'] keeps the velocity.
  // r is comparable to the rate of damp(); the move starts and ends with zero velocity so blends never jerk.
  function spring(S, k, target, r, dt) {
    const w = r * 1.6, x = S[k], v = S[k + 'V'] || 0, c1 = x - target, c2 = v + w * c1, e = Math.exp(-w * dt);
    S[k] = target + (c1 + c2 * dt) * e;
    S[k + 'V'] = (c2 - w * (c1 + c2 * dt)) * e;
    return S[k];
  }
  function eatEnvelope(e) { return e > 0 ? sstep(0.0, 0.32, e) * (1 - sstep(0.8, 1.0, e)) : 0; }

  // ---------- shared leg IK ----------
  // names: [upper, lower, meta, paw?] bones, pole: knee direction hint in root space
  const _lk = new THREE.Vector3(), _la = new THREE.Vector3(), _lh = new THREE.Vector3(), _lm = new THREE.Vector3();
  const _lqp = new THREE.Quaternion(), _lqa = new THREE.Quaternion(), _lqb = new THREE.Quaternion(), _lqc = new THREE.Quaternion();
  // leg constants come from the rig's current rest skeleton (refreshed by setAge)
  function makeLeg(R, A, names, front, idx, pole) {
    const lg = {
      names, bs: names.map((n) => R.bones[n]), front, idx, hasPaw: names.length > 3,
      Pp: new THREE.Vector3(), m: new THREE.Vector3(), d0: new THREE.Vector3(), d1: new THREE.Vector3(), d2: new THREE.Vector3(),
      base: new THREE.Vector3(), L1: 0, L2: 0, hipH: 0,
      poleR: new THREE.Vector3().fromArray(pole).normalize(), pole: new THREE.Vector3().fromArray(pole).normalize(),
      side: names[0].endsWith('R') ? -1 : 1,
    };
    refreshLeg(lg, R.rest);
    return lg;
  }
  function refreshLeg(lg, rest) {
    const r = lg.names.map((n) => rest[n]), last = r.length - 1;
    lg.Pp.copy(r[last]); lg.L1 = r[0].distanceTo(r[1]); lg.L2 = r[1].distanceTo(r[2]);
    lg.m.copy(r[last]).sub(r[2]);
    lg.d0.copy(r[1]).sub(r[0]).normalize(); lg.d1.copy(r[2]).sub(r[1]).normalize(); lg.d2.copy(r[last]).sub(r[2]).normalize();
    lg.base.copy(r[0]); lg.hipH = r[0].y;
    lg.a0 = Math.atan2(lg.m.y, lg.m.z);
  }
  // ---------- moods: sick, happy, sneezes, sleep (shared by all animators) ----------
  function moodInit(S, rnd) {
    S.sick = 0; S.happy = 0; S.sleep = 0; S.snT = 9; S.snK = 0; S.snNext = 3 + rnd * 5; S.it = rnd * 40;
  }
  function moodUpdate(R, S, st, dt) {
    spring(S, 'sick', sat(+st.sick || 0), 1.6, dt);
    spring(S, 'happy', sat(+st.happy || 0), 4, dt);
    spring(S, 'sleep', st.mode === 'sleep' ? 1 : 0, 1.3, dt);
    if (R.sneezeReq) { R.sneezeReq = false; S.snT = 0; }
    else if (R.autoSneeze && (+st.sick || 0) > 0.5 && st.mode !== 'sleep') {
      S.snNext -= dt;
      if (S.snNext <= 0) { S.snT = 0; S.snK++; S.snNext = 5 + 6 * hash3(S.snK, 3, (R.rnd * 1000) | 0); if (R.onSneeze) R.onSneeze(R.rig); }
    }
    S.snT += dt;
    // idle clock: slower when sick, much slower asleep (breathing, looking around, ear and tail flicks)
    S.it += dt * (1 - 0.45 * S.sick) * (1 - 0.55 * S.sleep);
  }
  // head pitch offset over a sneeze: wind up (head lifts), a quick snap down, then recover
  function sneezeCurve(t) {
    if (t >= 0.95) return 0;
    if (t < 0.38) return -0.3 * sstep(0, 0.38, t);
    if (t < 0.46) return lerp(-0.3, 0.55, sstep(0.38, 0.46, t));
    return 0.55 * (1 - sstep(0.46, 0.95, t));
  }
  function eyeOpen(S, t, rnd) {
    const sn = S.snT < 0.6 ? 1 - 0.85 * sstep(0.3, 0.42, S.snT) * (1 - sstep(0.46, 0.6, S.snT)) : 1;
    return Math.max(0.07, blinkScale(t, rnd) * (1 - 0.42 * S.sick) * (1 - 0.94 * S.sleep) * sn);
  }
  // place the foot pivot at (tx, ty, tz) in root space; flx bends the metatarsus (about X), tq curls the paw/toes
  function solveLeg(lg, root, tx, ty, tz, flx, tq) {
    rootPos(lg.bs[0], root, _lh);
    rootQuat(lg.bs[0].parent, root, _lqp);
    _lm.copy(lg.m); rotX(_lm, flx);
    _la.set(tx - _lm.x, ty - _lm.y, tz - _lm.z);
    ik2(_lh, _la, lg.L1, lg.L2, lg.pole, _lk);
    aimBone(lg.bs[0], _lqp, _lh, _lk, lg.d0, _lqa);
    aimBone(lg.bs[1], _lqa, _lk, _la, lg.d1, _lqb);
    _v3.subVectors(_la, _lk).normalize().multiplyScalar(lg.L2).add(_lk);
    aimBone(lg.bs[2], _lqb, _v3, _v1.copy(_v3).add(_lm), lg.d2, _lqc);
    if (lg.hasPaw) orientX(lg.bs[3], _lqc, tq);
  }
  // mirror a left-side local quaternion to the right side (reflection across the YZ plane)
  function mirrorQ(src, dst) { dst.set(src.x, -src.y, -src.z, src.w); return dst; }

  // ---------- legged animator (quadrupeds, hoppers, sprawlers, turtle, otter, hedgehog) ----------
  // anim spec fields:
  //   walk, trot, run (m/s), canter (optional, m/s), stride (m per cycle at walk), strideMax, duty [walk, trot, run] (+ dutyC)
  //   gaits: { w, t, c, g: [LF, RF, LH, RH] phase offsets }
  //   lift [front, hind] swing height (m), flexF / flexH (swing flex rad), bob [walk, trot, run], pitchRun, flexRun, roll
  //   legs: optional custom [{ n: [upper, lower, meta, paw?], front, pole }] (L side; R mirrored automatically)
  //   hop: hopper poses in leg-height units; spine + wave: lateral body wave; neck, neckDist, tail..., ears
  //   climb: { splay, drop, reach, neck, tail: [x per tail bone], flex, toe } for climbers (mode 'climb')
  //   sleep: { style: curl | fold | loaf | ball | flat | shell | hunker, neck: [yaw, pitch], tail: [yaw, x], ... }
  //   swimWave (vertical body wave when swimming), backFloat (roll belly up when idle in water), mane (bones), pronk
  const SLEEP_DEF = {
    curl: { neck: [1.5, 0.35], tail: [1.9, 0.05], roll: 0.3, bend: 1.0, front: [0.45, 0.0, 0.3], hind: [0.3, 0, 0.3], ears: -0.5 },
    fold: { neck: [1.4, 0.35], tail: [0.15, 0.3], roll: 0.1, bend: 0.12, front: [0.02, 1.6, 1.5], hind: [0.32, 0, 0.28], ears: -0.4 },
    loaf: { neck: [0, 0.2], tail: [0, -0.1], roll: 0, bend: 0, front: [0.12, 1.3, 0.6], hind: [0.12, -1.3, 0.05], ears: -1.25 },
    ball: { neck: [0, 0], tail: [0, 0], roll: 0, bend: 0, front: [0, 0, 0], hind: [0, 0, 0], ears: -0.5 },
    flat: { neck: [0.35, 0.1], tail: [1.0, -0.05], roll: 0, bend: 0.15, front: [0, 0, 0], hind: [0, 0, 0], ears: 0 },
    shell: { neck: [0, 0.2], tail: [0.6, 0], roll: 0, bend: 0, front: [0, 0, 0], hind: [0, 0, 0], ears: 0 },
    hunker: { neck: [0, 0.15], tail: [0, 0], roll: 0, bend: 0, front: [0, 0, 0], hind: [0, 0, 0], ears: 0 },
    rest: { neck: [0, 0.1], tail: [0, 0], roll: 0, bend: 0, front: [0, 0, 0], hind: [0, 0, 0], ears: 0 },
  };
  function animLegged(R, A) {
    const P = A.spec.anim, B = R.bones, root = R.root;
    const S = { ph: R.rnd, sph: R.rnd * 3, spd: 0, move: 0, tw: 0, cw: 0, gw: 0, air: 0, swim: 0, eat: 0, lean: 0, up: 0, look: 0, lookP: 0, gt: 9, hopW: 0, wave: 0, ext: 0, climb: 0, back: 0, cph: R.rnd };
    moodInit(S, R.rnd);
    const legs = [];
    const LD = P.legs || [
      { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0, 0, -1] },
      { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0, 0, 1] },
    ];
    for (const d of LD) {
      const base = d.front ? 0 : 2;
      legs.push(makeLeg(R, A, d.n, d.front, base, d.pole));
      legs.push(makeLeg(R, A, d.n.map((n) => mirrorBoneName(n, A.boneIndex)), d.front, base + 1, [-d.pole[0], d.pole[1], d.pole[2]]));
    }
    const G = P.gaits || {};
    const offW = G.w || [0.25, 0.75, 0.0, 0.5], offT = G.t || [0.5, 1.0, 0.0, 0.5], offC = G.c || [0.32, 0.62, 0.0, 0.32], offG = G.g || [0.52, 0.64, 0.0, 0.1];
    const neck = (P.neck || []).map((n) => B[n]), tail = (P.tail || []).map((n) => B[n]), ears = (P.ears || []).map((n) => B[n]);
    const spine = (P.spine || []).map((n) => B[n]), mane = (P.mane || []).map((n) => B[n]);
    for (const b of neck) b.rotation.order = 'YXZ';
    for (const b of tail) b.rotation.order = 'YXZ';
    const hips = B.hips, chest = B.chest, rump = B.rump, hip0 = hips.userData.p0;
    const neck0 = neck.length ? neck[0].userData.p0 : null;
    const nose = B.nose;
    const hop = P.hop, CL = P.climb || null, BF = P.backFloat || null;
    // sit (cats and dogs): see the sit block in update()
    const SI = P.sit || null;
    if (SI) S.sit = 0;
    // round 7: eatUp (the hamster grabs its food head down, then sits up and nibbles it from its front paws) and
    // cheek pouches that fill up as it eats and slowly empty again (cheeks: bones scaled up by cheekPuff)
    const EU = P.eatUp || 0, cheeks = (P.cheeks || []).map((n) => B[n]).filter(Boolean);
    // round 11: eatSit (the panda; off for every other species): it picks the food up head down as eatUp does, then sits
    // back on its haunches (the sit pose) with its front paws up at its mouth and chews: { paws: [up, forward, flex] (leg
    // heights from the shoulder, root space), neck: [x per neck bone] }. Needs P.sit and P.eatUp.
    const ES = P.eatSit && SI && EU ? P.eatSit : null;
    if (EU) { S.eat0 = 0; S.eu = 0; }
    S.ck = 0;
    // round 7: sit.wrap (cats): sitting, the tail lies on the ground and curls around to the front paws (see the tail)
    const WR = SI && SI.wrap ? { q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), d: new THREE.Vector3(), r: new THREE.Vector3() } : null;
    const SL = Object.assign({}, SLEEP_DEF[(P.sleep && P.sleep.style) || 'curl'], P.sleep || {});
    const sleepSide = R.rnd < 0.5 ? 1 : -1;
    const K = { legH: 0.3 };
    // (round 10: a biped, the t. rex, has its hind legs first in the list)
    const refresh = () => { for (const lg of legs) refreshLeg(lg, R.rest); K.legH = legs[2] ? legs[2].hipH : P.biped && legs[0] ? legs[0].hipH : 0.3; };
    refresh();
    R.hooks.push(refresh);
    const nN = neck.length, nT = tail.length;
    const Hp = new THREE.Vector3(), qSl = new THREE.Quaternion(), vSl = new THREE.Vector3();
    // round 11 (winged cat, unicorn): anim.wings: a pair of bird wings on the chest (the birds' wing bones and feather
    // blades, birdWing), folded along the back on the ground, beating and gliding in flight with the legs tucked. The
    // wing pose is the bird animator's (spread and folded orientations slerped by the fold amount). Off (null) for
    // every other species, which then run exactly as before.
    const WG = P.wings || null, WW = WG ? WG.wing : null;
    const wside = (s) => ({ sh: B['wing' + s], el: B['wfore' + s], wr: B['whand' + s], fs: WW.fb.map((f) => B[f.name.slice(0, -1) + s]) });
    const wl = WG ? wside('L') : null, wr = WG ? wside('R') : null;
    if (WG) { S.wfold = 1; S.wfly = 0; S.wgl = 0; S.wflap = 0; S.wph = R.rnd * TAU; }
    const wE1 = new THREE.Euler(0, 0, 0, 'YZX'), wE2 = new THREE.Euler(0, 0, 0, 'YXZ'), wE3 = new THREE.Euler(0, 0, 0, 'YXZ');
    const wq1 = new THREE.Quaternion(), wq2 = new THREE.Quaternion(), wq3 = new THREE.Quaternion();
    // round 17 (the Chinese dragon, anim.serpent; null for every other species, which then run exactly as before): a
    // long body on a chain of bones, forward from the hips (serpent.fwd: the trunk bones, the chest, the neck and the
    // head) and back along the tail. On the ground the trunk bends in an S between the legs with each step and a wave
    // runs back along the tail; in the water a sideways wave runs down the whole body; in the air it swims through the
    // sky with no wings, a slow up and down wave running from its head to its tail tip, the legs tucked along the belly
    // and paddling a little; happy, a ripple runs down its body; asleep it curls round on itself. Each wave is a curve
    // along the body (s: meters back from the head's pivot) turned into each bone's bend, the change of the curve's
    // slope from its parent's stretch to its own. serpentBody() bends the trunk before the legs are placed;
    // serpentEnds() adds the neck's and the tail's share after the neck and tail have their usual pose.
    const SV = P.serpent || null;
    const svB = SV ? [hips, ...SV.fwd.map((n) => B[n])] : null, svNF = SV ? svB.length : 0;
    const svX = SV ? new Float32Array(svNF) : null, svY = SV ? new Float32Array(svNF) : null;
    const svTX = SV ? new Float32Array(nT) : null, svTY = SV ? new Float32Array(nT) : null;
    const svO = [0, 0];
    if (SV) Object.assign(S, { svf: 0, fph: R.rnd * TAU, sph2: R.rnd * TAU, tph: R.rnd * TAU, rph: 0 });
    // the curve's slopes at s: o[0] up (dy/ds), o[1] sideways (dx/ds, toward +x)
    function svSlope(s, o, K) {
      let vy = 0, vx = 0;
      const u = sat(s / K.Lb);
      if (K.wF > 1e-3) {
        const F = SV.fly, a0 = F.a[0] * K.kL, a1 = F.a[1] * K.kL, a = lerp(a0, a1, u), k = TAU / (F.lam * K.kL), p = k * s - S.fph;
        vy += K.wF * (a * k * Math.cos(p) + ((a1 - a0) / K.Lb) * Math.sin(p));
        const k2 = k * 0.6, p2 = k2 * s - S.fph * 0.55 + 1.3;
        vx += K.wF * F.side * a * k2 * Math.cos(p2);
      }
      if (K.wS > 1e-3) {
        const W = SV.swim, a = lerp(W.a[0], W.a[1], u) * K.kL, k = TAU / (W.lam * K.kL);
        vx += K.wS * a * k * Math.cos(k * s - S.sph2);
      }
      if (K.wG > 1e-3) {
        // the trunk: an S between the chest and the hips, swinging with the steps; the neck straightens toward the
        // head; the tail: the trunk's bend dying away and a wave running back along it
        const span = Math.max(0.1, K.sH - K.sC), T = K.aw * K.kL * (PI / span) * K.cw;
        let g;
        if (s < K.sC) g = T * sstep(K.sC - 0.45 * K.kL, K.sC, s);
        else if (s <= K.sH) g = T * Math.cos((PI * (s - K.sC)) / span);
        else {
          const d = s - K.sH, kt = TAU / (SV.tailLam * K.kL), at = SV.tail * K.kL * sat(d / (K.Lb - K.sH)) * K.at;
          g = -T * Math.exp(-d / (0.7 * K.kL)) + at * kt * Math.cos(kt * d - S.tph);
        }
        vx += K.wG * g;
      }
      if (K.hp > 1e-3) { const k = TAU / (2.2 * K.kL); vx += K.hp * 0.05 * K.kL * k * Math.cos(k * s - S.rph); }
      o[0] = vy; o[1] = vx;
    }
    // segment angles along both chains (Φ: pitch down, about x; Ψ: yaw, about y) from the curve, plus the curl asleep
    const svK = { Lb: 6, kL: 1, sC: 1.6, sH: 2.1, wF: 0, wS: 0, wG: 0, aw: 0, cw: 0, at: 0, hp: 0, curl: 0 };
    function serpentAngles() {
      // (the rest skeleton follows the baby's proportions: kL, the body's size against the grown-up's)
      const K = svK, r = R.rest, a = A.rest, zh = r.head.z, tl = tail[nT - 1].name;
      K.kL = (zh - r.tail1.z) / (a.head.z - a.tail1.z);
      K.Lb = zh - r[tl].z + (a[tl].z - SV.tip) * K.kL;
      K.sC = zh - r.chest.z; K.sH = zh - r.hips.z;
      const sOf = (b) => zh - r[b.name].z;
      for (let i = 0; i < svNF; i++) {
        const last = i === svNF - 1, s0 = sOf(svB[i]), s1 = last ? -SV.head * K.kL * 0.5 : 0.5 * (s0 + sOf(svB[i + 1]));
        svSlope(s1, svO, K);
        let ax = Math.atan(svO[0]), ay = -Math.atan(svO[1]) + K.curl * (s1 / K.Lb);
        if (i >= svNF - 3) { const st = SV.steady * (i === svNF - 1 ? 1 : 0.5); ax *= 1 - st; }
        svX[i] = ax; svY[i] = ay;
      }
      for (let j = 0; j < nT; j++) {
        const s0 = sOf(tail[j]), s1 = j < nT - 1 ? 0.5 * (s0 + sOf(tail[j + 1])) : s0 + 0.5 * (K.Lb - s0);
        svSlope(s1, svO, K);
        svTX[j] = Math.atan(svO[0]); svTY[j] = -Math.atan(svO[1]) + K.curl * (s1 / K.Lb);
      }
    }
    // (ch: the chest's own rotation, taken back out of the folded wings so they keep lying along the back while the
    // chest bends to eat, sit or curl up asleep)
    function wingPose(f, flapRoll, twist, g, bodyPitch, ch) {
      const F = WW.fold, sp = WW.spread, fo = WW.folded, sh0 = wl.sh.userData.p0, fpo = WW.foldedPos || [0, 0, 0];
      wE1.set(sp.pitch * DEG + twist, sp.yaw * DEG, sp.roll * DEG + flapRoll);
      wE2.set(fo.pitch * DEG, fo.yaw * DEG, fo.roll * DEG + flapRoll * 0.3);
      wq1.setFromEuler(wE1); wq2.setFromEuler(wE2);
      wq1.slerp(wq2, f);
      wq3.setFromAxisAngle(AX, -bodyPitch * (1 - f));
      wq1.premultiply(wq3);
      const k2 = Math.min(1, f + (1 - f) * g);
      wq3.setFromAxisAngle(AY, F.hum * DEG * Math.min(1, f + (1 - f) * g * 0.3));
      wl.sh.quaternion.multiplyQuaternions(wq1, wq3);
      wl.el.quaternion.setFromAxisAngle(AY, F.elb * DEG * k2);
      wl.wr.quaternion.setFromAxisAngle(AY, F.wri * DEG * k2);
      for (let i = 0; i < wl.fs.length; i++) wl.fs[i].quaternion.setFromAxisAngle(AY, WW.fb[i].d * k2);
      wl.sh.position.set(sh0.x + fpo[0] * f, sh0.y + fpo[1] * f, sh0.z + fpo[2] * f);
      wr.sh.position.set(-wl.sh.position.x, wl.sh.position.y, wl.sh.position.z);
      mirrorQ(wl.sh.quaternion, wr.sh.quaternion); mirrorQ(wl.el.quaternion, wr.el.quaternion); mirrorQ(wl.wr.quaternion, wr.wr.quaternion);
      for (let i = 0; i < wl.fs.length; i++) mirrorQ(wl.fs[i].quaternion, wr.fs[i].quaternion);
      if (ch) {
        wq3.setFromEuler(wE3.set(-ch.rotation.x * f, -ch.rotation.y * f, 0));
        wl.sh.quaternion.premultiply(wq3); wr.sh.quaternion.premultiply(wq3);
      }
    }

    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const t = st.t || 0;
      let mode = st.mode || 'ground';
      if (mode === 'climb' && !CL) mode = 'ground';
      const climbing = mode === 'climb', sleeping = mode === 'sleep', floatSleep = sleeping && BF && st.swimSleep;
      const spdSigned = climbing ? +st.speed || 0 : Math.max(0, +st.speed || 0), spdIn = Math.abs(spdSigned);
      const inAir = mode === 'air' || mode === 'fly';
      moodUpdate(R, S, st, dt);
      S.spd = damp(S.spd, sleeping ? 0 : spdIn, 5, dt);
      const spd = S.spd, it = S.it;
      spring(S, 'air', inAir ? 1 : 0, hop ? 14 : 9, dt);
      if (WG) spring(S, 'wfly', mode === 'fly' ? 1 : 0, 5, dt);
      spring(S, 'swim', mode === 'swim' || floatSleep || (sleeping && st.swimSleep) ? 1 : 0, 4, dt);
      spring(S, 'climb', climbing ? 1 : 0, 5, dt);
      spring(S, 'move', spdIn > 0.04 && !sleeping ? 1 : 0, 4, dt);
      S.tw = damp(S.tw, sstep(P.walk * 1.1, P.trot, spd), 3, dt);
      S.cw = P.canter ? damp(S.cw, sstep(P.trot * 1.1, P.canter, spd), 3, dt) : 0;
      S.gw = damp(S.gw, sstep((P.canter || P.trot) * 1.15, P.run, spd), 3, dt);
      spring(S, EU ? 'eat0' : 'eat', eatEnvelope(st.eat || 0), 8, dt);
      // round 7: eatUp: the head-down part of eating gives way to sitting up (sitUp below) once it has the food
      if (EU) { const e = st.eat || 0; spring(S, 'eu', e > 0 ? sstep(0.34, 0.48, e) * (1 - sstep(0.9, 1.0, e)) : 0, 9, dt); S.eat = S.eat0 * (1 - sat(S.eu)); }
      S.lean = damp(S.lean, clamp((st.turn || 0) * Math.max(spd, 0.5), -4, 4), 4, dt);
      spring(S, 'up', inAir ? clamp((st.vy || 0) / 1.2, -1, 1) : 0, 8, dt);
      S.gt = inAir ? 0 : S.gt + dt;
      // hoppers: right after landing (and before the next hop) keep the gathered crouch instead of running a gait
      spring(S, 'hopW', hop && S.gt < 0.6 && spdIn > 0.04 && !climbing ? 1 : 0, 10, dt);
      // otter: roll onto its back when resting in the water
      spring(S, 'back', BF && S.swim > 0.5 && ((st.idle || 0) > 1.5 || floatSleep) ? 1 : 0, 1.2, dt);
      const legH = K.legH, still = 1 - S.move, sl = S.sleep, sick = S.sick, hap = S.happy;
      const tw = S.tw, cw = S.cw, gw = S.gw, swim = S.swim, air = S.air * (1 - swim), clb = S.climb * (1 - sl);
      const back = S.back;
      const ground = (1 - S.air) * (1 - swim) * (1 - clb);
      const L = P.stride * (R.strideK || 1) * clamp(Math.pow(Math.max(spd, 0.2) / P.walk, 0.5), 0.6, P.strideMax || 2);
      const dirn = climbing && spdSigned < 0 ? -1 : 1;
      S.ph += dirn * Math.min(spd / L, P.maxRate || 12) * dt;
      S.sph += (P.paddle || 1.4) * (0.6 + Math.min(spd, 2) * 0.4) * (1 - 0.7 * back) * dt;
      let duty = lerp(lerp(P.duty[0], P.duty[1], tw), P.duty[2], gw);
      if (P.canter) duty = lerp(lerp(lerp(P.duty[0], P.duty[1], tw), P.dutyC || 0.4, cw), P.duty[2], gw);
      duty = lerp(duty, 0.62, clb);
      const ph = S.ph, w2 = TAU * ph;
      const gaitOn = S.move * (ground + clb) * (1 - S.hopW) * (1 - sl);
      const sn = sneezeCurve(S.snT);

      // ----- body -----
      const walkW = (1 - tw) * (1 - gw), trotW = tw * (1 - gw) * (1 - cw);
      const runW = Math.max(gw, cw * 0.7);
      let bob = -P.bob[0] * walkW * Math.cos(2 * w2) - P.bob[1] * trotW * Math.cos(2 * TAU * (ph - duty * 0.5)) + P.bob[2] * runW * Math.sin(w2 + 0.6);
      if (P.pronk) bob += P.pronk * gw * Math.max(0, Math.sin(w2)) * (1 - clb);
      bob *= gaitOn * (1 - clb * 0.7);
      let pitch = runW * (P.pitchRun || 0) * Math.sin(w2 - 0.4) * gaitOn * (1 - clb);
      const flex = runW * (P.flexRun || 0) * Math.cos(w2 - 0.4) * gaitOn * (1 - clb);
      let roll = (P.roll || 0) * Math.sin(w2) * gaitOn * (1 - gw) + S.lean * -0.03 * (1 - swim) * (1 - clb);
      const br = Math.sin(it * (1.5 + R.rnd * 0.5) * (1 - 0.6 * sl) + R.rnd * 9);
      const breathe = br * (P.breathe || 0.004) * (1 - S.move * 0.7) * (1 + 1.5 * sl);
      // hop pitch, sit-up, eat pitch, swim pitch
      let hp = 0;
      if (hop) hp = (S.up > 0 ? lerp(0, hop.up.pitch, S.up) : lerp(0, hop.down.pitch, -S.up)) * air + S.hopW * (hop.gatherPitch || 0);
      let sitUp = (P.sitUp || 0) * still * ground * (1 - S.eat) * (1 - sl) * (1 - sick) * (0.7 + 0.3 * sstep(-0.3, 0.6, Math.sin(it * 0.21 + R.rnd * 40)));
      // sitSome (s): only stands up now and then while idle, once every s seconds or so
      if (P.sitSome) { const f = fract(it / P.sitSome + R.rnd * 5); sitUp *= sstep(1.0, 2.0, st.idle || 0) * sstep(0.0, 0.07, f) * (1 - sstep(0.38, 0.46, f)); }
      // round 7: eatUp: sits up to eat
      if (EU && !ES) sitUp = Math.max(sitUp, EU * sat(S.eu) * ground * (1 - sl));
      // sit (P.sit): haunches on the ground, front legs straight, the tail around the paws. It sits by itself after
      // P.sit.idle seconds standing still; st.sit (0..1) asks for it, and st.sit = 0 keeps it standing
      let sit = 0;
      if (SI) {
        const want = st.sit != null ? sat(+st.sit || 0) : sstep(SI.idle, SI.idle + 1, st.idle || 0);
        sit = spring(S, 'sit', (ES ? Math.max(want, sat(S.eu)) : want) * still * ground * (1 - S.eat) * (1 - sl), SI.rate || 2.5, dt);
        sit = sat(sit);
      }
      const eatP = S.eat * (P.eatPitch || 0) * ground;
      pitch += hp - sitUp + eatP + swim * (P.swimPitch == null ? -0.08 : P.swimPitch) * (1 - back);
      if (SI) pitch -= sit * SI.pitch;
      // swimming otter: vertical undulation travels down the body
      const sw = P.swimWave ? P.swimWave * swim * (1 - back) * (0.35 + 0.65 * S.move) : 0;
      // sleeping: belly on the ground
      const lieDrop = Math.max(0, R.belly.y - 0.006 - 0.04 * legH) * (1 + (SL.lift || 0));
      const hap2 = hap * (1 - sl);
      const happyBounce = (P.happyHop || 0) * hap2 * Math.abs(Math.sin(it * 6.5)) * legH;
      // (round 10: the eating crouch shrinks with a much smaller baby, R.strideK, as the stride does)
      let drop = S.eat * (P.eatDrop || 0) * (R.strideK || 1) * ground + S.hopW * (hop ? hop.gatherDrop || 0 : 0) - sitUp * (P.sitDrop || 0);
      drop += sick * 0.06 * legH * (1 - sl) - happyBounce;
      drop += clb * R.belly.y * (CL ? CL.drop : 0.6);
      if (P.pushups) drop -= P.pushups * ground * still * (1 - sl) * sstep(0.6, 0.9, Math.sin(it * 0.5 + R.rnd * 20)) * Math.max(0, Math.sin(it * 9));
      if (SI) drop += sit * SI.drop * legH;
      drop = lerp(drop, lieDrop, sl * (1 - swim));
      if (SL.style === 'ball') drop = lerp(drop, (SL.ballDrop || 0) * legH, sl);
      // (round 11, P.rock: the body sways slowly back and forth over its planted feet, like a leaf in the wind: a
      // chameleon; off for every other species)
      const rock = P.rock ? P.rock * Math.sin(it * (P.rockRate || 2.2) + R.rnd * 7) * (0.4 + 0.6 * S.move) * (1 - sl) * ground : 0;
      // round 16 (the realism lift): standing still, the body now and then shifts its weight a little from side to
      // side over its planted feet (a slow sway that settles for a few seconds at a time)
      const wsh = still * ground * (1 - sl) * (1 - S.eat) * (1 - sit) * (1 - 0.6 * sick) * lookTarget(it + 23, R.rnd, 6.5, 1);
      hips.position.set(hip0.x + wsh * 0.007 * A.spec.size.length, hip0.y + bob + breathe * 0.5 - drop, hip0.z + rock);
      roll += wsh * 0.025;
      // ball curl rolls the whole body forward
      const sp1 = SL.spine || null;
      const sleepRoll = (SL.roll || 0) * sleepSide * sl * (1 - swim);
      hips.rotation.set(
        lerp(pitch + sn * 0.12, sp1 ? sp1[0] : 0, sl) + sw * Math.sin(S.sph * TAU),
        S.lean * 0.04 * S.move - (SL.bend || 0) * sleepSide * sl * 0.35 + Math.sin(it * 15) * 0.05 * hap2 * (P.wiggle == null ? 1 : P.wiggle),
        roll * (1 - sl) + sleepRoll + PI * sstep(0, 1, back));
      if (chest) chest.rotation.set(
        lerp(flex + breathe * 0.6 + (P.chestEat || 0) * S.eat, sp1 ? sp1[1] : 0, sl) + sw * Math.sin(S.sph * TAU - 1.2) * 0.8 + breathe * 2 * sl,
        S.lean * 0.06 + (SL.bend || 0) * sleepSide * sl, -roll * 0.6 * (1 - sl));
      if (rump) rump.rotation.set(lerp(-flex * (P.rumpFlex == null ? 0.5 : P.rumpFlex) + sitUp * (P.sitRump || 0), sp1 ? sp1[4] || 0 : 0, sl), -(SL.rumpBend || 0) * sleepSide * sl * (1 - swim), 0);
      if (rump && SI) rump.rotation.x -= sit * (SI.rump || 0);
      if (chest && SI) chest.rotation.x -= sit * (SI.chest || 0);
      // lateral body wave (sprawlers): spine bones yaw with a traveling wave
      S.wave = damp(S.wave, (P.wave || 0) * (S.move * (1 - air) + swim * 0.8) * (1 - sl), 4, dt);
      for (let i = 0; i < spine.length; i++) {
        const ry = Math.sin(w2 - i * 0.9 + (P.wavePh || 0)) * S.wave * (i === 0 ? 1 : 1.2);
        if (spine[i] === hips) hips.rotation.y += ry; else spine[i].rotation.y = ry;
      }
      // round 17: anim.serpent (the Chinese dragon): the body's waves, the trunk's share now (before the legs are placed)
      if (SV) {
        spring(S, 'svf', mode === 'fly' ? 1 : 0, 3, dt);
        const K = svK, flyK = sat(S.svf) * (1 - sl);
        K.wF = flyK; K.wS = swim * (1 - flyK) * (1 - sl); K.wG = (1 - swim) * (1 - sl) * (1 - flyK);
        S.fph += dt * lerp(SV.fly.rate[0], SV.fly.rate[1], sat(spd / 8));
        S.sph2 += dt * lerp(SV.swim.rate[0], SV.swim.rate[1], sat(spd / 2.5));
        S.tph += dt * (0.6 + 1.8 * S.move) * (1 - 0.5 * sick);
        S.rph += dt * 5;
        // walking, the S swings with the steps (more as it goes faster); standing, a slow lazy sway
        K.aw = SV.walk * (gaitOn * (0.6 + 0.4 * gw) + 0.45 * still * (1 - S.eat));
        K.cw = lerp(Math.sin(it * 0.45 + R.rnd * 7), Math.cos(w2), sat(gaitOn * 1.5));
        K.at = (0.3 + 0.7 * S.move) * (1 - 0.5 * sick);
        K.hp = hap2 * (1 - flyK);
        K.curl = SV.curl * sleepSide * sl * (1 - swim);
        serpentAngles();
        hips.rotation.x += svX[0]; hips.rotation.y += svY[0];
        for (let i = 1; i < svNF; i++) {
          const b = svB[i];
          if (neck.includes(b)) continue;   // (the neck's share comes after its own pose, at the end)
          if (b === chest) { chest.rotation.x += svX[i] - svX[i - 1]; chest.rotation.y += svY[i] - svY[i - 1]; } else b.rotation.set(svX[i] - svX[i - 1], svY[i] - svY[i - 1], 0);
        }
      }

      // ----- legs -----
      for (const lg of legs) {
        let off = lerp(lerp(offW[lg.idx], offT[lg.idx], tw), offG[lg.idx], gw);
        if (P.canter) off = lerp(lerp(lerp(offW[lg.idx], offT[lg.idx], tw), offC[lg.idx], cw), offG[lg.idx], gw);
        off = lerp(off, offT[lg.idx], clb);
        const p = fract(ph - off);
        let dz, dy, fl, toe;
        const lift = (lg.front ? P.lift[0] : P.lift[1]) * (1 + gw * 0.5) * (R.strideK || 1);
        const flexA = lg.front ? P.flexF : P.flexH;
        if (p < duty) {
          const s = p / duty;
          dz = (0.5 - s) * duty * L; dy = 0;
          fl = lg.front ? lerp(-0.1, 0.2, s * s) : lerp(-0.15, 0.2, s);
          toe = sstep(0.65, 1, s) * (lg.front ? 0.5 : 0.6);
        } else {
          const s = (p - duty) / (1 - duty), e = sstep(0, 1, s);
          dz = (e - 0.5) * duty * L;
          dy = Math.sin(PI * Math.min(1, s * 1.15)) * lift;
          fl = Math.sin(PI * Math.min(1, s * 1.25)) * flexA + lerp(0.2, -0.1, e);
          toe = Math.sin(PI * Math.min(1, s * 1.2)) * (lg.front ? 1.1 : 0.8);
        }
        const side = lg.side;
        const sideOut = (P.splay || 0) * side;
        // grazers spread and push the front feet forward while eating
        const es = lg.front && P.eatSplay ? S.eat * ground : 0;
        let tx = lg.Pp.x + sideOut * dy * 0.5, ty = lg.Pp.y + dy * gaitOn, tz = lg.Pp.z + dz * gaitOn;
        if (es) { tx += side * P.eatSplay[0] * legH * es; tz += P.eatSplay[1] * legH * es; }
        let flx = fl * gaitOn, tq = toe * gaitOn;
        // hopper gathered crouch between hops
        if (hop && S.hopW > 0.001) {
          const gth = lg.front ? hop.gather.f : hop.gather.h;
          ty = lerp(ty, lg.Pp.y + gth[0] * legH, S.hopW); tz = lerp(tz, lg.Pp.z + gth[1] * legH, S.hopW); flx = lerp(flx, gth[2], S.hopW);
        }
        lg.pole.copy(lg.poleR);
        if (swim > 0.001) {
          let swx, swy, swz, swFl, swq;
          if (P.kick && !lg.front) {
            // frog: both hind legs kick together (fast extension back, slow recovery)
            const kp = fract(S.sph * P.kick.rate), ext = kp < 0.25 ? sstep(0, 0.25, kp) : 1 - sstep(0.25, 1, kp);
            const hp2 = hop.up.h, hm = hop.mid.h;
            swx = lg.Pp.x * lerp(1, 0.55, ext); swy = lg.Pp.y + lerp(0.25, hp2[0] * 0.3 + 0.2, ext) * legH; swz = lg.Pp.z + lerp(hm[1] * 0.2, hp2[1], ext) * legH;
            swFl = lerp(0.6, hp2[2], ext); swq = lerp(0.5, 1.4, ext);
          } else if (P.kick) {
            const kf = P.kick.f;
            swx = lg.Pp.x * 0.9; swy = lg.Pp.y + kf[0] * legH; swz = lg.Pp.z + kf[1] * legH; swFl = kf[2]; swq = 0.5;
          } else if (P.swimTuck) {
            // otter: front paws tucked to the chest, webbed hind feet trailing and sculling
            const tk = lg.front ? P.swimTuck.f : P.swimTuck.h, sc = lg.front ? 0 : Math.sin(S.sph * TAU + lg.idx * PI) * 0.25 * legH;
            swx = lg.Pp.x * tk[3]; swy = lg.Pp.y + tk[0] * legH + sc * 0.4; swz = lg.Pp.z + tk[1] * legH + sc; swFl = tk[2]; swq = lg.front ? 0.9 : 0.2;
          } else if (P.swimTrail && !lg.front) {
            // round 10: swimTrail [up, back, flex] (leg heights): the hind legs trail behind, kicking a little (a polar bear)
            const tr = P.swimTrail, kk = Math.sin(S.sph * TAU + lg.idx * PI) * 0.05 * legH;
            swx = lg.Pp.x; swy = lg.Pp.y + tr[0] * legH + kk * 0.5; swz = lg.Pp.z + tr[1] * legH + kk; swFl = tr[2]; swq = 0.15;
          } else {
            // paddling: alternate diagonal pairs in a circle under the body
            const sp = fract(S.sph + (lg.idx === 0 || lg.idx === 3 ? 0 : 0.5));
            const sa = sp * TAU, rr = legH * (P.paddleR || 0.22);
            swz = lg.Pp.z + Math.cos(sa) * rr * (lg.front ? 1.1 : 0.9) + (lg.front ? 0.05 : -0.08) * legH;
            swy = lg.Pp.y + (Math.sin(sa) * 0.6 + 0.9) * rr;
            swx = lg.Pp.x + sideOut * legH * 0.3;
            swFl = (lg.front ? 0.6 : 0.4) + Math.sin(sa) * 0.45; swq = 0.7;
          }
          if (back > 0.001) {
            // floating on its back: front paws folded on the chest, hind feet up and out (root space, body rolled over)
            const by = hip0.y + (hip0.y - R.belly.y);
            const bx = lg.front ? -side * 0.022 : -side * legH * 0.45, bz = lg.front ? lg.base.z + legH * 0.55 : lg.base.z - legH * 0.15;
            const byy = lg.front ? by + legH * 0.12 : by - legH * 0.05;
            swx = lerp(swx, bx, back); swy = lerp(swy, byy, back); swz = lerp(swz, bz, back);
            swFl = lerp(swFl, lg.front ? 1.6 : -0.6, back); swq = lerp(swq, lg.front ? 1.2 : 0.1, back);
            _v2.set(-side * 0.6, -1, lg.front ? -0.4 : 0.4).normalize();
            lg.pole.lerp(_v2, back).normalize();
          }
          tx = lerp(tx, swx, swim); ty = lerp(ty, swy, swim); tz = lerp(tz, swz, swim); flx = lerp(flx, swFl, swim); tq = lerp(tq, swq, swim);
        }
        // air: hoppers take off / land poses, others tuck
        if (air > 0.001) {
          let ay, az, af, aq;
          if (hop) {
            const u = sat(S.up), d = sat(-S.up), m0 = 1 - u - d;
            const pu = lg.front ? hop.up.f : hop.up.h, pd = lg.front ? hop.down.f : hop.down.h, pm = lg.front ? hop.mid.f : hop.mid.h;
            ay = (pu[0] * u + pd[0] * d + pm[0] * m0) * legH; az = (pu[1] * u + pd[1] * d + pm[1] * m0) * legH;
            af = pu[2] * u + pd[2] * d + pm[2] * m0; aq = (lg.front ? 0.2 : 0.9) * u;
          } else {
            ay = legH * (lg.front ? 0.38 : 0.28); az = lg.front ? legH * 0.08 : -legH * 0.1; af = lg.front ? 1.7 : 0.8; aq = 1.0;
            // round 11 (anim.wings): flying, the legs tuck in their own pose [up, forward (leg heights), flex, toe]
            if (WG && WG.legs && S.wfly > 0.001) {
              const wg = lg.front ? WG.legs.f : WG.legs.h, k = sat(S.wfly);
              ay = lerp(ay, wg[0] * legH, k); az = lerp(az, wg[1] * legH, k); af = lerp(af, wg[2], k); aq = lerp(aq, wg[3], k);
            }
          }
          ty = lerp(ty, lg.Pp.y + ay, air); tz = lerp(tz, lg.Pp.z + az, air); flx = lerp(flx, af, air); tq = lerp(tq, aq, air);
        }
        // round 17: anim.serpent: flying and swimming, the legs tuck along the belly (along the body, as the shoulders
        // and hips ride up and down on the waves) and paddle a little
        if (SV && (S.svf > 0.001 || swim > 0.001) && sl < 0.999) {
          const tk = lg.front ? SV.tuck.f : SV.tuck.h, k = Math.max(sat(S.svf), swim) * (1 - sl);
          const pd = Math.sin(S.fph * 0.5 + lg.idx * 1.7) * 0.12 * legH;
          rootPos(lg.bs[0], root, Hp); rootQuat(lg.bs[0].parent, root, qSl);
          vSl.set(lg.Pp.x - lg.base.x, lg.Pp.y - lg.base.y + tk[0] * legH, lg.Pp.z - lg.base.z + tk[1] * legH + pd).applyQuaternion(qSl).add(Hp);
          tx = lerp(tx, vSl.x, k); ty = lerp(ty, vSl.y, k); tz = lerp(tz, vSl.z, k); flx = lerp(flx, tk[2], k); tq = lerp(tq, tk[3], k);
          _v2.set(side * 0.3, 1, lg.front ? -0.6 : 0.6).normalize();
          lg.pole.lerp(_v2, k).normalize();
        }
        // climbing: the trunk is the local ground plane; legs splay wide and reach, claws curled in
        if (clb > 0.001) {
          const reach = (CL.reach || 0.2) * legH * (lg.front ? 1 : -0.6);
          tx = lerp(tx, lg.Pp.x + side * CL.splay * legH, clb);
          tz = lerp(tz, lg.Pp.z + reach + dz * gaitOn * 1.15, clb);
          // paws wrap a little around the curve of the trunk (below the local ground plane)
          ty = lerp(ty, lg.Pp.y + dy * gaitOn * 0.8 - (CL.wrap == null ? 0.25 : CL.wrap) * legH, clb);
          flx = lerp(flx, (CL.flex || 0.3) + fl * gaitOn * 0.5, clb); tq = lerp(tq, CL.toe == null ? 0.7 : CL.toe, clb);
          _v2.set(side * 0.85, 0.55, lg.front ? -0.35 : 0.35).normalize();
          lg.pole.lerp(_v2, clb).normalize();
        }
        // sleeping: legs folded under the body
        if (sl > 0.001 && swim < 0.999) {
          let sx, sy, sz, sf, sq;
          if (SL.style === 'ball' || SL.style === 'shell' || SL.style === 'hunker') {
            const k = SL.tuck == null ? 0.45 : SL.tuck;
            sx = lerp(lg.Pp.x, lg.base.x, k); sy = lerp(lg.Pp.y, hip0.y - drop, k * 0.8); sz = lerp(lg.Pp.z, lg.base.z, k * 0.6) + (lg.front ? 1 : -1) * k * 0.05 * legH;
            sf = lerp(0.3, lg.front ? 1.4 : 0.9, k); sq = 0.8;
          } else if (SL.style === 'rest') {
            sx = lg.Pp.x; sy = lg.Pp.y; sz = lg.Pp.z; sf = 0; sq = 0;
          } else if (SL.style === 'flat') {
            sx = lg.Pp.x + side * 0.12 * legH; sy = lg.Pp.y; sz = lg.Pp.z + (lg.front ? 0.1 : -0.1) * legH; sf = 0; sq = 0.2;
          } else {
            // folded: hind metatarsus flat on the ground (hock behind, paw forward); front cannon tucked back or paws forward
            const fd = lg.front ? SL.front : SL.hind;
            sx = lg.Pp.x * (lg.front ? 0.92 : 1) + (lg.front ? 0 : side * fd[2] * legH);
            sy = lg.front && fd[1] > 1 ? lg.Pp.y * 0.45 : lg.Pp.y + 0.004;
            sz = lg.base.z + fd[0] * legH;
            sf = lg.front ? fd[1] : lg.a0 - 0.05;
            sq = lg.front ? fd[2] : 0.1;
          }
          // the sleeping targets ride on the (bent, rolled) body: offset from the leg root in its parent's frame
          rootPos(lg.bs[0], root, Hp); rootQuat(lg.bs[0].parent, root, qSl);
          vSl.set(sx - lg.base.x, sy - lg.base.y, sz - lg.base.z).applyQuaternion(qSl).add(Hp);
          if (sy < lg.base.y - legH * 0.5) vSl.y = Math.max(vSl.y, sy);
          if (lg.front && SL.style !== 'ball') { _v2.set(0, 0.75, -0.65); lg.pole.lerp(_v2, sl * (1 - swim)).normalize(); }
          const k = sl * (1 - swim);
          tx = lerp(tx, vSl.x, k); ty = lerp(ty, vSl.y, k); tz = lerp(tz, vSl.z, k); flx = lerp(flx, sf, k); tq = lerp(tq, sq, k);
        }
        // sitting up: front paws held up under the chin
        if (lg.front && P.sitPaws && sitUp > 0.001) {
          rootPos(lg.bs[0], root, Hp);
          const k = sitUp / P.sitUp, sp2 = P.sitPaws;
          tx = lerp(tx, lg.Pp.x * 0.8, k); ty = lerp(ty, Hp.y - legH * sp2[0], k); tz = lerp(tz, Hp.z + legH * sp2[1], k); flx = lerp(flx, sp2[2], k);
        }
        // sitting: front paws on the ground under the shoulders, hind feet flat (hock on the ground) under the haunches
        if (sit > 0.001) {
          rootPos(lg.bs[0], root, Hp);
          if (lg.front) { tx = lerp(tx, lg.Pp.x, sit); ty = lerp(ty, lg.Pp.y, sit); tz = lerp(tz, Hp.z + SI.front[0] * legH, sit); flx = lerp(flx, SI.front[1], sit); tq = lerp(tq, 0, sit); }
          else { tx = lerp(tx, lg.Pp.x + side * SI.hind[1] * legH, sit); ty = lerp(ty, lg.Pp.y + 0.002, sit); tz = lerp(tz, Hp.z + SI.hind[0] * legH, sit); flx = lerp(flx, lg.a0 + SI.hind[2], sit); tq = lerp(tq, 0.1, sit); }
        }
        // round 11: eatSit: the front paws come up to the mouth while it sits and eats
        if (ES && lg.front && sit > 0.001 && S.eu > 0.001) {
          rootPos(lg.bs[0], root, Hp);
          const k = sat(S.eu) * sit;
          tx = lerp(tx, lg.Pp.x * 0.6, k); ty = lerp(ty, Hp.y + ES.paws[0] * legH, k); tz = lerp(tz, Hp.z + ES.paws[1] * legH, k); flx = lerp(flx, ES.paws[2], k); tq = lerp(tq, 0.8, k);
        }
        solveLeg(lg, root, tx, ty, tz, flx, tq);
      }

      // ----- wings (round 11, anim.wings) -----
      if (WG) {
        const flying = mode === 'fly', vy = st.vy || 0;
        // glides on still wings while sinking, and between a few wingbeats every so often
        const f = fract(it / WG.every + R.rnd * 3), bt = WG.beats / (WW.flap.rate * WG.every);
        S.wgl = damp(S.wgl, flying && vy < WG.climb ? 1 - sstep(0.0, 0.02, f) * (1 - sstep(bt, bt + 0.03, f)) : 0, 3, dt);
        // happy on the ground: now and then it half opens its wings and shakes them
        const flutter = hap2 * 0.3 * sstep(0.2, 0.8, Math.sin(it * 3.1)) * still * ground;
        spring(S, 'wfold', flying ? 0 : 1 - flutter, flying ? 6 : 4, dt);
        const wf = sat(S.wfold);
        S.wph += TAU * WW.flap.rate * (1 + sat(vy / 2) * 0.25 - S.wgl * 0.3 + hap2 * (1 - S.wfly) * 1.2) * dt;
        S.wflap = damp(S.wflap, (1 - S.wgl * 0.92) * (1 - wf), 6, dt);
        const amp = WW.flap.amp * DEG, droop = sick * 0.12 * (1 - S.wfly);
        const roll = amp * Math.cos(S.wph) * S.wflap + S.wgl * (1 - wf) * (WW.flap.glide || 6) * DEG - droop;
        const g = Math.max(0, -Math.sin(S.wph)) * WW.flap.upFold * S.wflap;
        const twist = Math.sin(S.wph) * (WW.flap.twist || 12) * DEG * S.wflap;
        wingPose(wf, roll, twist, g, hips.rotation.x + (chest ? chest.rotation.x : 0), chest);
        // the body rises a little with each downstroke
        hips.position.y -= Math.sin(S.wph) * (WG.bob || 0) * S.wflap * S.wfly;
      }

      // ----- neck and head -----
      const lookOn = sstep(1.0, 2.5, st.idle || 0) * (1 - S.eat) * (1 - air) * (1 - sl) * (1 - back * 0.5);
      S.look = damp(S.look, lookTarget(it, R.rnd, 3.7, P.lookAmp || 0.7) * lookOn * (1 - 0.5 * sick), 2.5, dt);
      S.lookP = damp(S.lookP, lookTarget(it + 11, R.rnd, 5.3, 0.16) * lookOn, 2, dt);
      const nod = (P.nod || 0.04) * Math.sin(2 * w2 + 0.5) * gaitOn * (1 - gw) + gw * 0.07 * Math.sin(w2 + 1.2) * gaitOn;
      const E = R.eat, eatA = lerp(E.eatA || 0, E.drinkA || 0, swim);
      const chew = Math.sin(t * (P.chewRate || 12)) * (P.chew || 0.06) * (ES ? Math.max(sstep(0.75, 0.95, S.eat), sat(S.eu) * sit) : sstep(0.75, 0.95, S.eat));
      const runLow = gw * (P.runNeck || 0.25) * gaitOn + tw * (P.trotNeck || 0.06) * gaitOn;
      const hopNeck = hop ? (S.up * -0.25 * air) : 0;
      const tilt = Math.sin(it * 2.2) * 0.22 * hap2;
      for (let i = 0; i < nN; i++) {
        const d = P.neckDist[i], last = i === nN - 1;
        const eatRot = E.eatPose ? lerp(E.eatPose[i], E.drinkPose ? E.drinkPose[i] : d * eatA, swim) : d * eatA;
        let px = eatRot * S.eat + (runLow + nod + hopNeck) * d - (pitch + flex) * (i === 0 ? 1 : 0) * (1 - S.eat);
        px += swim * (P.swimHead == null ? -0.3 : P.swimHead) * d * (1 - S.eat) * (1 - back);
        px += S.lookP * d + sitUp * (P.sitNeckD ? P.sitNeckD[i] : (P.sitNeck || 0.5) * d);
        if (SI) px -= sit * SI.neck[i];
        px += (sick * 0.38 + sn * (last ? 0.7 : 0.3) / Math.max(d, 0.2)) * d;
        px += clb * (CL && CL.neck != null ? CL.neck : -0.3) * d;
        px += back * (BF ? BF.neck : 0.5) * d;
        px -= sw * Math.sin(S.sph * TAU - 2.2) * (i === 0 ? 0.8 : 0);
        if (ES) px += ES.neck[i] * sat(S.eu) * sit;
        if (last) px += chew;
        let py = (S.look + S.lean * 0.05) * d;
        // round 8: a long neck swaying side to side with each step (brachiosaurus)
        if (P.neckSway) py += P.neckSway * Math.sin(w2) * gaitOn * d;
        const sp = sl * (1 - swim * (BF ? 1 : 0));
        if (sp > 0.001) {
          const sx = (sp1 && sp1[2 + Math.min(i, 1)] != null && SL.style === 'ball') ? sp1[2 + Math.min(i, 1)] : SL.neck[1] * d;
          px = lerp(px, sx, sp); py = lerp(py, SL.neck[0] * sleepSide * d, sp);
        }
        neck[i].rotation.set(px, py, tilt * d);
      }
      // turtle style head extension (pulled in when asleep or sick)
      if (P.extend && neck0) {
        const tgtE = clamp(0.45 + S.move * 0.5 + S.eat + swim * 0.4 + lookOn * 0.4 * Math.sin(it * 0.3 + R.rnd * 9) - sick * 0.3, 0, 1) * (1 - sl);
        S.ext = damp(S.ext, tgtE, 2.5, dt);
        neck[0].position.set(neck0.x, neck0.y + P.extend[1] * S.ext, neck0.z + P.extend[0] * (S.ext - 1));
      }
      // round 7: eatUp: quick nibbling while it sits up with its food; cheeks: the pouches fill as it eats and empty slowly
      if (EU && nN) neck[nN - 1].rotation.x += Math.sin(t * (P.chewRate || 12)) * (P.chew || 0.05) * sat(S.eu);
      if (cheeks.length) {
        S.ck = (st.eat || 0) > 0.45 ? Math.min(1, S.ck + dt * 1.6) : Math.max(0, S.ck - dt * 0.07);
        const ck = 1 + (P.cheekPuff || 0.4) * smooth(S.ck);
        for (const c of cheeks) c.scale.set(ck, ck, ck);
      }
      // ----- tail -----
      const wag = hap2 * (P.wag == null ? 0.45 : P.wag);
      for (let i = 0; i < nT; i++) {
        const k = i / Math.max(1, nT - 1);
        let sway = Math.sin(it * 1.3 + R.rnd * 20 + i * 0.6) * (P.tailSway || 0.1) * (0.4 + still * 0.6) + Math.sin(w2 + i * 0.7) * (P.tailWalk || 0.08) * gaitOn;
        if (P.wave) sway += Math.sin(w2 - (spine.length + i) * 0.9 + (P.wavePh || 0)) * S.wave * 1.3;
        if (P.tailFlick) sway += Math.sin(it * 9 + i) * P.tailFlick * sstep(0.93, 0.97, fract(it * 0.13 + R.rnd * 3)) * (1 - sstep(0.97, 1, fract(it * 0.13 + R.rnd * 3)));
        sway += Math.sin(t * 15 - i * 0.6) * wag * (0.6 + 0.6 * k);
        let lift = (P.tailRun ? P.tailRun[i] : 0) * (tw * 0.5 + gw) * gaitOn + (P.tailIdle ? P.tailIdle[i] : 0) * still + (P.tailAir ? P.tailAir[i] * air : 0);
        lift += swim * (P.tailSwim || 0.25) * (i === 0 ? 1 : 0) + sw * Math.sin(S.sph * TAU - 2 - i * 0.9) * 1.6;
        // swimSweep (crocodile): the tail sweeps from side to side, a wave running back along it
        if (P.swimSweep) sway += Math.sin(S.sph * TAU - i * 0.9) * P.swimSweep * swim * (1 - sl) * (0.35 + 0.65 * S.move) * (0.5 + k);
        lift -= sick * (P.tailSick == null ? 0.25 : P.tailSick) * (i === 0 ? 1 : 0.3);
        lift += (P.tailHappy || 0) * hap2 * (i === 0 ? 1 : 0);
        // tailFlex: the tail base keeps level while the rump arches (bounding gait)
        if (P.tailFlex && i === 0) lift += P.tailFlex * flex;
        // tailWalkLift: carried up while walking and trotting (a cat's tail), not at a gallop
        if (P.tailWalkLift) lift += P.tailWalkLift[i] * gaitOn * (1 - gw);
        let tx2 = lift + bob * 2 * (1 + k), ty2 = sway - S.lean * 0.05;
        // sitting: the tail lies back along the ground and curls around to one side
        if (sit > 0.001) { tx2 += sit * (SI.tail[i] - (P.tailIdle ? P.tailIdle[i] * still : 0)); ty2 += sit * SI.tailYaw[i] * sleepSide; }
        if (clb > 0.001) { tx2 = lerp(tx2, CL.tail ? CL.tail[i] || 0 : 0.1, clb); ty2 *= 1 - clb * 0.7; }
        if (sl > 0.001) { const ss = sl * (1 - swim); tx2 = lerp(tx2, SL.tail[1], ss); ty2 = lerp(ty2, -SL.tail[0] * sleepSide / nT + Math.sin(it * 0.7) * 0.02, ss); }
        tail[i].rotation.set(tx2, ty2, 0);
        // round 7: sit.wrap: each tail bone turns its segment toward a direction on the ground, wrap[i] radians around
        // from straight back toward the side it sits on (lifted by wrapY[i]), so the tail curls round to the front paws
        if (WR && sit > 0.001) {
          const nb = tail[Math.min(i + 1, nT - 1)], a = i + 1 < nT ? tail[i] : tail[i - 1];
          WR.r.subVectors(R.rest[nb.name], R.rest[a.name]).normalize();
          const th = SI.wrap[i];
          WR.d.set(Math.sin(th) * sleepSide, SI.wrapY ? SI.wrapY[i] : 0, -Math.cos(th)).normalize();
          rootQuat(tail[i].parent, root, WR.q0).invert().multiply(WR.q1.setFromUnitVectors(WR.r, WR.d));
          tail[i].quaternion.slerp(WR.q0, sit);
        }
      }
      // round 17: anim.serpent: the neck's and the tail's share of the dragon's body waves, over their usual pose
      if (SV) {
        for (let i = 1; i < svNF; i++) { const b = svB[i]; if (neck.includes(b)) { b.rotation.x += svX[i] - svX[i - 1]; b.rotation.y += svY[i] - svY[i - 1]; } }
        for (let j = 0; j < nT; j++) { tail[j].rotation.x += svTX[j] - (j ? svTX[j - 1] : svX[0]); tail[j].rotation.y += svTY[j] - (j ? svTY[j - 1] : svY[0]); }
      }
      // ----- mane (horse): flops with the stride, streams back at speed -----
      for (let i = 0; i < mane.length; i++) {
        mane[i].rotation.set(-(gw * 0.12 + cw * 0.08 + tw * 0.04) * gaitOn + 0.04 * Math.sin(w2 * 2 - i) * gaitOn, 0, 0.12 * Math.sin(w2 + i * 0.8) * gaitOn + 0.05 * Math.sin(it * 0.9 + i));
      }
      // ----- ears -----
      for (let i = 0; i < ears.length; i++) {
        const sg = i === 0 ? 1 : -1, fp = fract(it * 0.23 + R.rnd * 5 + i * 0.37);
        const flick = fp < 0.04 ? Math.sin(fp * 25 * PI) : 0;
        let backE = (gw * 0.3 * gaitOn + air * (hop ? 0.5 : 0.2) + swim * 0.3) * (P.earBack || 1);
        backE += sick * (P.earSick == null ? 0.55 : P.earSick) - hap2 * 0.25 - S.eat * (P.earEat || 0);
        backE = lerp(backE, -SL.ears, sl);
        ears[i].rotation.set(-backE + flick * 0.4 + sn * 0.3, sg * S.look * 0.3, sg * (flick * 0.5 - backE * 0.4 + sick * (P.earDroop || 0.25)));
      }
      if (nose) nose.position.y = nose.userData.p0.y + Math.max(0, Math.sin(t * 14 + R.rnd * 5)) * 0.0025 * (sstep(0.3, 0.6, Math.sin(it * 0.8 + R.rnd * 3))) * (1 - sl);
      const eo = eyeOpen(S, it, R.rnd);
      setEyes(R, eo);
    };
  }

  // ---------- bird animator (duck, swan, chicken, owl, parrot) ----------
  function animBird(R, A) {
    const P = A.spec.anim, B = R.bones, root = R.root, W = P.wing;
    const S = { ph: R.rnd, fph: R.rnd * TAU, spd: 0, move: 0, rw: 0, air: 0, fly: 0, swim: 0, eat: 0, lean: 0, fold: 1, glide: 0, flap: 0, look: 0, lookP: 0, sph: R.rnd, climb: 0, hop: 0, gt: 9 };
    moodInit(S, R.rnd);
    const legs = [
      makeLeg(R, A, ['thighL', 'shinL', 'hmetaL', 'hpawL'], false, 0, [0, 0, 1]),
      makeLeg(R, A, ['thighR', 'shinR', 'hmetaR', 'hpawR'], false, 1, [0, 0, 1]),
    ];
    const neck = P.neck.map((n) => B[n]);
    for (const b of neck) b.rotation.order = 'YXZ';
    const hips = B.hips, hip0 = hips.userData.p0, tail = P.tail ? B[P.tail] : null;
    if (tail) tail.rotation.order = 'YXZ';
    const head = neck[neck.length - 1], head0 = head.userData.p0;
    const flyLegs = P.flyLegs || [-0.45, -0.6, 1.0];
    // soar (glides between a few wingbeats) and grab (eating in flight: a fish snatched at the water surface), see the eagle
    const SO = P.soar || null, GR = P.grab || null;
    // a crest (cockatiel): raised higher when happy and in flight, laid back flat asleep
    const crest = P.crest ? B[P.crest] : null;
    // round 20 (the cockatoo; no other bird has it): crestFan [[bone, turn (rad)], ...], a crest on several bones that
    // opens like a fan as it rises (happy, calling, coming in to land) and otherwise lies flat on the head
    const CF = P.crestFan ? P.crestFan.map(([n, a]) => [B[n], a]) : null;
    // round 20 (the woodpecker; no other bird has it): trunk, its pose clinging to a tree trunk (SPEC.woodpecker)
    const TK = P.trunk || null, tkV = TK ? new THREE.Vector3() : null;
    if (TK) Object.assign(S, { cling: 0, hopK: 0, drum: 0, hph: 0 });
    if (CF) S.cfan = 0;
    // round 16: hover (the hummingbird; no other bird has it): flying slowly, still or backwards, the body tips up, the
    // head stays level and the wings beat too fast to see: each frame they are drawn somewhere in the stroke, under a
    // soft see-through blur over the whole stroke (blurL/blurR, on the hips at the shoulders)
    const HV = P.hover || null;
    let blurL = null, blurR = null, hovN = null;
    if (HV) S.hov = 0;
    // round 16: toss (the toucan; no other bird has it): near the end of a bite the head flicks up, tossing the food
    // up to catch it
    const TS = P.toss || 0;
    if (HV && W) {
      // (a ring sector over the outer two thirds of the wing: its root hardly moves)
      const sh = B.wingL.userData.p0, ln = HV.span || A.spec.size.length * 0.6, r0 = ln * 0.3, a = (W.flap.amp + 6) * DEG, n = 14, pos = [], idx = [];
      for (let i = 0; i <= n; i++) { const t = -a + (2 * a * i) / n; pos.push(Math.cos(t) * r0, Math.sin(t) * r0, 0, Math.cos(t) * ln, Math.sin(t) * ln, 0); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const mt = new THREE.MeshBasicMaterial({ color: new THREE.Color(HV.blurCol || 0x8a9a88).convertSRGBToLinear(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      blurL = new THREE.Mesh(g, mt); blurR = new THREE.Mesh(g, mt);
      blurL.position.set(sh.x, sh.y, sh.z); blurR.position.set(-sh.x, sh.y, sh.z); blurR.scale.x = -1;
      blurL.visible = blurR.visible = false;
      B.hips.add(blurL); B.hips.add(blurR);
    }
    // round 10 (fruit bat): hang (asleep hanging upside down by the feet, wrapped in the wings) and crawl (on the
    // ground the folded arms step in turn, the bat walks on its wrists and feet)
    const HG = P.hang || null, CR = P.crawl || null, qCr = new THREE.Quaternion(), qS0 = new THREE.Quaternion(), qE0 = new THREE.Quaternion(), crS = [0, 0, 0, 0];
    let hangK = 0;
    // round 16 (flamingo): oneLeg { rest, foot, flex }: asleep, and resting after standing still rest seconds, it
    // stands on one leg with the other folded up under the belly (foot: [height, forward] in leg heights; flex: the
    // folded tarsus); eatSweep [amp, rate]: the neck sweeps the upside-down bill from side to side while it feeds.
    // Both off for every other bird.
    const OL = P.oneLeg || null, ES = P.eatSweep || null;
    const olSide = R.rnd < 0.5 ? 0 : 1;
    S.rest = 0;
    // round 16 (penguin, puffin): dive { pitch, elev, legs, rate, amp, fold, flat }: under the water (mode 'dive') the
    // body lies level (pitch: how far it tips forward from its standing pose), the wings beat (rate, amp: times the
    // wing's own flap), the neck reaches forward (elev: segment elevations) and the legs trail behind (legs: [dy, dz in
    // leg heights from the hip joint, toe curl, kick]); flat: it floats lying level at the surface too (a penguin), its
    // neck then held as surf (elevations; default elev).
    // slide { pitch, drop, fold, rate, legs }: a penguin's belly slide on snow and ice (st.slide), lying on its belly
    // (drop: a share of the hip height), flippers out, pushing with its feet. runWings (ostrich): the wings held half
    // out, not beating, when it runs. All off for every other bird.
    const DV = P.dive || null, SL = P.slide || null, RWG = P.runWings || 0;
    S.dive = 0; S.slide = 0;
    let diveN = null, surfN = null;
    // round 20 (Canada goose; no other bird has it): hiss { elev, pitch }: on the alert (st.alert, something big near
    // it) the neck stretched out low and forward (segment elevations, as flyElev)
    const HS = P.hiss || null;
    let hissN = null;
    S.hiss = 0;
    let legH = 0.1;
    const side = (s) => (W ? { sh: B['wing' + s], el: B['wfore' + s], wr: B['whand' + s], fs: W.fb.map((f) => B[f.name.slice(0, -1) + s]) } : null);
    const shP0 = W ? B.wingL.userData.p0 : null, fpo = W && W.foldedPos ? W.foldedPos : [0, 0, 0];
    const wl = side('L'), wr = side('R');
    // round 17 (pterodactyl; no other bird has it): gfold, the wing's own pose folded on the ground (the arm a bent front
    // leg): joint angles hum, elb, wri and the folded plane's roll, pitch, yaw (deg), each wing bone's turn d (rad), and
    // a hatchling's own (baby), blended by age (gfC). It is blended in by the fold amount, so a spread wing (flight) is
    // posed exactly as before.
    const GF = W && W.gfold ? W.gfold : null, GK = ['hum', 'elb', 'wri', 'roll', 'pitch', 'yaw'];
    const gfC = GF ? { d: GF.d.slice() } : null;
    // ----- round 19: how real birds move. Everything new here is for the birds only (RB): the fruit bat and the
    // pterodactyl crawl on their folded arms (CR) and move exactly as before.
    // Flight styles (anim.fstyle): 'flap' steady beats (ducks, the swan, parrots, the flamingo, the puffin), 'bound'
    // (small songbirds: a few quick beats, then the wings tucked in for a moment while the body dips, then again),
    // 'soar' (anim.soar: the eagles, the raven and the toucan flap a few times and glide, the hand's primaries spread
    // like fingers), 'owl' (slow, deep, buoyant beats with short glides) and 'hover' (the hummingbird, as before).
    // anim.fl: { D: share of the beat that is the downstroke, bob: body rise and fall per beat (body heights), sweep:
    // the wing's forward sweep on the downstroke (deg), bias: the stroke's middle (deg, + up), splay: primaries spread
    // apart when gliding (deg), bound: [beats, seconds tucked] }.
    const RB = !!W && !CR;
    const SPc = RB && typeof SPECIES !== 'undefined' ? SPECIES[A.id] : null;
    const HOPS = !!(SPc && SPc.hop), FS = !RB ? null : HV ? 'hover' : P.fstyle || (SO ? 'soar' : 'flap');
    const FL = Object.assign({ D: 0.56, bob: 0.035, sweep: 9, bias: 0, splay: 0, bound: [3, 0.2], dip: 0.3 },   // (round 20: dip, the bound's dip in body heights)
      FS === 'owl' ? { D: 0.5, bob: 0.07, sweep: 6, splay: 8 } : FS === 'soar' ? { D: 0.58, bob: 0.025, splay: 12 } : FS === 'bound' ? { bob: 0.05 } : null, P.fl);
    const BH = A.spec.size.height;
    // the hand's flight feathers (the primaries, on whandL), spread apart in a glide: outer ones forward, inner ones back
    const priW = RB ? W.fb.map((f) => (B[f.name] && B[f.name].parent === B.whandL ? 1 : 0)) : null;
    if (priW) { const n = priW.filter(Boolean).length; let j = 0; for (let i = 0; i < priW.length; i++) if (priW[i]) { priW[i] = 0.35 - 1.35 * (n > 1 ? j / (n - 1) : 1); j++; } }
    // takeoff (tkT: seconds since flight started), landing (lnd: the flare before touchdown), settling after touchdown
    // (setT), the bound cycle (bt), banking (bank), idle moves (act: which, actT: seconds into it, actN: seconds to the
    // next), hops (hopT: seconds since a hop landed)
    Object.assign(S, { pm: 'ground', tkT: 9, setT: 9, lnd: 0, bt: 0, bndK: 0, bank: 0, act: 0, actL: 0, actT: 0, actD: 1, actN: 4 + R.rnd * 6, actS: 1, actK: 0, hopT: 9, wasFly: 0, tilt: 0 });
    const ACT_D = [2.6, 2.0, 1.1, 2.2, 1.5, 0.7, 2.2, 3.0, 1.6, 1.6];   // (the idle moves' lengths, s)
    // (a look target that steps: held, then a quick jump to the next, every per seconds; -amp..amp)
    const birdLook = (tt, sd, per, amp) => {
      const x = tt / per + sd * 13, k = Math.floor(x), q = (sd * 1000) | 0;
      return lerp(hash3(k, 7, q) - 0.5, hash3(k + 1, 7, q) - 0.5, sstep(0, 0.05, x - k)) * 2 * amp;
    };
    // neck poses come from the rig's current rest skeleton (recomputed when the age changes):
    // eating on the ground (body pitched forward) and on the water (body dropped); flight, swim, stand from segment elevations
    // (round 12: grownStance { pitch, elev, tail }, the grown-up's own stance over the species' (the rooster stands
    // taller than the hen: body raised in front, neck upright, tail up), faded in as it grows up so the chick stands as
    // any chick; no other animal has one)
    const GS = P.grownStance || null, nN = neck.length;
    let sp0 = P.standPitch || 0, gk = 0;
    let eatG = 0, eatW = 0, eatPG = null, eatPW = null, flyN = null, swimN = null, standN = null, clN = null;
    const refresh = () => {
      if (GS) { gk = sstep(0.6, 1.0, R.age); sp0 = (P.standPitch || 0) + (GS.pitch || 0) * gk; }
      if (GF) {
        const G0 = GF.baby || GF;
        for (const k of GK) gfC[k] = lerp(G0[k], GF[k], R.age);
        for (let i = 0; i < GF.d.length; i++) gfC.d[i] = lerp(G0.d[i], GF.d[i], R.age);
      }
      for (const lg of legs) refreshLeg(lg, R.rest);
      legH = legs[0].hipH;
      const piv = P.neck.map((n) => R.rest[n].toArray()), mb = A.spec.mouthBone || 'head';
      const mouth = [R.rest[mb].x + R.mouth.position.x, R.rest[mb].y + R.mouth.position.y, R.rest[mb].z + R.mouth.position.z];
      const hp = R.rest.hips.toArray();
      eatG = solveDown(piv, mouth, P.neckDist, P.eatY == null ? 0.02 : P.eatY, P.eatMax || 2.2, [hp, (P.eatPitch || 0) + sp0, 0]);
      eatW = solveDown(piv, mouth, P.neckDist, 0.0, P.eatMax || 2.2, [hp, (P.swimEatPitch || 0.1) + sp0, (P.swimDrop || 0) - R.ageDrop]);
      eatPG = P.eatElev ? solveElev(piv, mouth, P.eatElev, P.eatY == null ? 0.02 : P.eatY, [hp, (P.eatPitch || 0) + sp0, P.eatDrop || 0]) : null;
      eatPW = P.drinkElev ? solveElev(piv, mouth, P.drinkElev, 0.0, [hp, (P.swimEatPitch || 0.1) + sp0, (P.swimDrop || 0) - R.ageDrop]) : null;
      const segs = piv.map((p0, i) => { const q = i + 1 < piv.length ? piv[i + 1] : mouth; return Math.atan2(q[1] - p0[1], q[2] - p0[2]); });
      const poseFromElev = (elev, bodyPitch) => {
        if (!elev) return piv.map(() => 0);
        const out = []; let prev = 0;
        for (let i = 0; i < segs.length; i++) { const c = segs[i] - bodyPitch - elev[i] * DEG; out.push(c - prev); prev = c; }
        return out;
      };
      flyN = poseFromElev(P.flyElev, P.flyPitch || 0); swimN = poseFromElev(P.swimElev, sp0 + (P.swimPitch || 0)); standN = poseFromElev(P.standElev, sp0);
      if (HV) hovN = poseFromElev(HV.elev || P.standElev, HV.pitch);   // (round 16: the hover's level head)
      if (GS && GS.elev) { const g = poseFromElev(GS.elev, sp0); standN = standN.map((v, i) => lerp(v, g[i], gk)); }
      if (DV) { diveN = poseFromElev(DV.elev, sp0 + DV.pitch); surfN = DV.surf ? poseFromElev(DV.surf, sp0 + DV.pitch) : diveN; }   // round 16
      if (HS) hissN = poseFromElev(HS.elev, sp0 + (HS.pitch || 0));   // round 20
      if (TK) clN = poseFromElev(TK.elev, TK.pitch);   // (round 20: the woodpecker's neck along the trunk)
    };
    refresh();
    R.hooks.push(refresh);
    // sleeping: head turned back and tucked onto the back ([pitch, yaw] per neck bone)
    const tuck = P.sleepNeck || neck.map((b, i) => (i === 0 ? [-0.5, 2.6] : [0.4, 0.15]));
    const sleepSide = R.rnd < 0.5 ? 1 : -1;
    const eS = new THREE.Euler(0, 0, 0, 'YZX'), eF = new THREE.Euler(0, 0, 0, 'YXZ');
    const qW = new THREE.Quaternion(), qF = new THREE.Quaternion(), qY = new THREE.Quaternion(), qC = new THREE.Quaternion();
    // spread orientation: twist about the span, then flap roll, then yaw. folded orientation: drape about the folded length, then pitch, then yaw.
    // the two are slerped by the fold amount. bodyPitch keeps the spread wing level in root space.
    // (round 19, the birds: swp sweeps the spread wing forward (rad, + back), spl spreads the primaries apart (rad))
    function wingPose(w, mir, f, flapRoll, twist, g, bodyPitch, spl, swp) {
      const F = W.fold, sp = W.spread, fo = GF ? gfC : W.folded;
      eS.set(sp.pitch * DEG + twist, sp.yaw * DEG + (swp || 0), sp.roll * DEG + flapRoll);
      if (HG && hangK > 0) eF.set(lerp(fo.pitch, HG.wrap.pitch, hangK) * DEG, lerp(fo.yaw, HG.wrap.yaw, hangK) * DEG, lerp(fo.roll, HG.wrap.roll, hangK) * DEG + flapRoll * 0.3);
      else eF.set(fo.pitch * DEG, fo.yaw * DEG, fo.roll * DEG + flapRoll * 0.3);
      qW.setFromEuler(eS); qF.setFromEuler(eF);
      qW.slerp(qF, f);
      qC.setFromAxisAngle(AX, -bodyPitch * (1 - f));
      qW.premultiply(qC);
      const k2 = Math.min(1, f + (1 - f) * g);
      if (GF) {
        // (round 17: the pterodactyl's own ground fold, gfold)
        qY.setFromAxisAngle(AY, lerp(F.hum * Math.min(1, f + (1 - f) * g * 0.3), gfC.hum, f) * DEG);
        w.sh.quaternion.multiplyQuaternions(qW, qY);
        w.el.quaternion.setFromAxisAngle(AY, lerp(F.elb * k2, gfC.elb, f) * DEG);
        w.wr.quaternion.setFromAxisAngle(AY, lerp(F.wri * k2, gfC.wri, f) * DEG);
        for (let i = 0; i < w.fs.length; i++) w.fs[i].quaternion.setFromAxisAngle(AY, lerp(W.fb[i].d * k2, gfC.d[i], f));
      } else {
        qY.setFromAxisAngle(AY, F.hum * DEG * Math.min(1, f + (1 - f) * g * 0.3));
        w.sh.quaternion.multiplyQuaternions(qW, qY);
        w.el.quaternion.setFromAxisAngle(AY, F.elb * DEG * k2);
        w.wr.quaternion.setFromAxisAngle(AY, F.wri * DEG * k2);
        if (spl) for (let i = 0; i < w.fs.length; i++) w.fs[i].quaternion.setFromAxisAngle(AY, W.fb[i].d * k2 + spl * priW[i] * (1 - f));
        else for (let i = 0; i < w.fs.length; i++) w.fs[i].quaternion.setFromAxisAngle(AY, W.fb[i].d * k2);
      }
      // (round 10, the bat: a folding membrane's bones shrink across the wing as it folds, fb[i].sc)
      if (W.shrink) for (let i = 0; i < w.fs.length; i++) if (W.fb[i].sc != null) { w.fs[i].scale.z = lerp(1, W.fb[i].sc, k2); if (mir) mir.fs[i].scale.z = w.fs[i].scale.z; }
      // (round 17, the pterodactyl: folded on the ground, the membrane bones' skin out past their own spot along the arm,
      // the outer wing too, gathers in to them (gfold.sx))
      if (GF && GF.sx != null) for (let i = 1; i < w.fs.length; i++) { w.fs[i].scale.x = lerp(1, GF.sx, f); if (mir) mir.fs[i].scale.x = w.fs[i].scale.x; }
      // (round 16b, the bat only: fscl, the first n finger bones shrink in the wing plane as the wing folds)
      if (W.fscl) {
        const fs = lerp(1, HG && hangK > 0 ? lerp(W.fscl.fold, W.fscl.hang, hangK) : W.fscl.fold, f);
        for (let i = 0; i < W.fscl.n; i++) { w.fs[i].scale.x = w.fs[i].scale.z = fs; if (mir) mir.fs[i].scale.x = mir.fs[i].scale.z = fs; }
        // (round 17, the pterodactyl: z, folded its wing finger's skin gathers in to the finger more than it shortens)
        if (W.fscl.z != null) { const fz = lerp(1, W.fscl.z, f); for (let i = 0; i < W.fscl.n; i++) { w.fs[i].scale.z = fz; if (mir) mir.fs[i].scale.z = fz; } }
        if (HG && hangK > 0) for (let i = 0; i < W.fscl.n; i++) w.fs[i].quaternion.setFromAxisAngle(AY, lerp(W.fb[i].d, W.fscl.hd[i], hangK) * k2);
      }
      w.sh.position.set(shP0.x + fpo[0] * f, shP0.y + fpo[1] * f, shP0.z + fpo[2] * f);
      if (mir) {
        mir.sh.position.set(-w.sh.position.x, w.sh.position.y, w.sh.position.z);
        mirrorQ(w.sh.quaternion, mir.sh.quaternion); mirrorQ(w.el.quaternion, mir.el.quaternion); mirrorQ(w.wr.quaternion, mir.wr.quaternion);
        for (let i = 0; i < w.fs.length; i++) mirrorQ(w.fs[i].quaternion, mir.fs[i].quaternion);
      }
    }

    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const t = st.t || 0;
      let mode = st.mode || 'ground';
      if (mode === 'fly' && (!W || !P.canFly)) mode = 'air';
      // round 20: a woodpecker on a trunk (TK) is stood on end by its climb mode; under it the bird keeps its standing
      // pose with the speed taken out (it hitches up the bark in jumps instead of walking)
      const clingIn = TK && mode === 'climb' ? 1 : 0, climbV = clingIn ? st.speed || 0 : 0;
      if (mode === 'climb') mode = 'ground';
      const sleeping = mode === 'sleep', spdIn = sleeping || clingIn ? 0 : Math.max(0, st.speed || 0);
      moodUpdate(R, S, st, dt);
      if (TK) {
        spring(S, 'cling', clingIn, 6, dt);
        // drumming: still on the trunk, now and then a burst of fast blows with the bill (S.drum, the eat pose's reach)
        S.drT = (S.drT == null ? TK.drum[2] * R.rnd : S.drT) - dt;
        if (!clingIn || Math.abs(climbV) > 0.02 || st.eat) S.drT = Math.max(S.drT, 1.2);
        if (S.drT < -1.3) S.drT = TK.drum[2] * (0.6 + 0.8 * hash3(Math.floor(S.it || 0), 3, (R.rnd * 997) | 0));
        S.drum = clingIn && S.drT < 0 ? 1 : 0;
      }
      S.spd = damp(S.spd, spdIn, 5, dt);
      const spd = S.spd, it = S.it, sl = S.sleep, sick = S.sick, hap = S.happy * (1 - S.sleep);
      spring(S, 'fly', mode === 'fly' ? 1 : 0, 5, dt);
      spring(S, 'air', mode === 'air' ? 1 : 0, 9, dt);
      spring(S, 'swim', mode === 'swim' || (sleeping && st.swimSleep) ? 1 : 0, 4, dt);
      spring(S, 'move', spdIn > 0.04 ? 1 : 0, 5, dt);
      if (DV) spring(S, 'dive', mode === 'dive' ? 1 : 0, 4, dt);   // round 16
      if (SL) spring(S, 'slide', st.slide && mode === 'ground' ? 1 : 0, 5, dt);
      S.rw = damp(S.rw, sstep(P.walk, P.run, spd), 3, dt);
      spring(S, 'eat', TK ? Math.max(eatEnvelope(st.eat || 0), S.drum) : eatEnvelope(st.eat || 0), 8, dt);   // (round 20: drumming)
      S.lean = damp(S.lean, clamp((st.turn || 0) * Math.max(spd, 0.5), -4, 4), 4, dt);
      const vy = st.vy || 0;
      // round 19 (the birds): takeoff (tko, strong for half a second, gone after 1.3 s), the landing flare (S.lnd: coming
      // down, within about 0.7 s of the ground or the water; st.agl is the height over it) and settling after touchdown
      // (stl). A drop from a jump into flight starts after the push off the ground. Hops (HOPS) are timed from st.vy.
      let tko = 0, stl = 0, agl = 9;
      if (RB) {
        agl = st.agl == null ? 9 : st.agl;
        const pm = S.pm;
        if (mode === 'fly') { if (pm !== 'fly') S.tkT = pm === 'air' ? 0.14 : 0; S.wasFly = 1; }
        else if (mode === 'ground' || mode === 'swim') {
          if (pm === 'fly' || (pm === 'air' && S.wasFly)) S.setT = 0;
          else if (pm === 'air') S.hopT = 0;
          S.wasFly = 0;
        }
        S.pm = mode;
        S.tkT += dt; S.setT += dt; S.hopT += dt;
        if (mode === 'fly') tko = 1 - sstep(0.35, 1.3, S.tkT);
        const tt = vy < -0.6 ? agl / -vy : 9;
        spring(S, 'lnd', mode === 'fly' && tko < 0.5 ? 1 - sstep(0.3, 0.75, tt) : 0, mode === 'fly' ? 9 : 5, dt);
        if (mode === 'ground' || mode === 'swim') stl = 1 - sstep(0.0, 1.3, S.setT);
      }
      const lnd = RB ? S.lnd : 0, noGl = RB ? (1 - sstep(0.1, 0.3, tko)) * (1 - sstep(0.05, 0.2, lnd)) : 1;
      if (SO) {
        // soaring (eagle): glides on flat wings unless it is climbing, with a few slow wingbeats every so often
        const f = fract(S.it / SO.every + R.rnd * 3), bt = SO.beats / ((W ? W.flap.rate : 3) * SO.every);
        S.glide = damp(S.glide, mode === 'fly' && vy < SO.climb ? (1 - sstep(0.0, 0.02, f) * (1 - sstep(bt, bt + 0.03, f))) * noGl : 0, 4, dt);
      } else if (FS === 'owl') {
        // round 19: an owl glides a moment after every few slow deep beats
        const f = fract(S.it / 2.6 + R.rnd * 3);
        S.glide = damp(S.glide, mode === 'fly' && vy < 0.8 ? sstep(0.6, 0.66, f) * (1 - sstep(0.88, 0.94, f)) * noGl : 0, 5, dt);
      } else S.glide = damp(S.glide, mode === 'fly' && vy < -0.5 ? noGl : 0, 3, dt);
      S.climb = damp(S.climb, mode === 'fly' ? sat(vy / 2) : 0, 3, dt);
      // wings: spread when flying, half open and flapping during a jump for flightless use
      const flutter = hap * (P.canFly ? 0.22 : 0.3) * sstep(0.2, 0.8, Math.sin(it * 3.1)) * (1 - S.move);
      let wantFold = mode === 'fly' ? 0 : mode === 'air' ? 1 - (P.jumpFlap || 0) : 1 - flutter;
      if (DV) wantFold = lerp(wantFold, DV.fold || 0, S.dive);   // round 16
      if (SL) wantFold = lerp(wantFold, SL.fold, S.slide);
      if (RWG) wantFold = lerp(wantFold, 1 - RWG, S.rw * S.move * (1 - S.air));
      // round 19: just landed, the wings stay out a moment for balance, then fold in two steps
      if (stl > 0) wantFold = Math.min(wantFold, lerp(lerp(0.08, 0.6, sstep(0.16, 0.36, S.setT)), 1, sstep(0.6, 0.85, S.setT)));
      spring(S, 'fold', wantFold, mode === 'fly' ? (tko > 0.5 ? 14 : 6) : stl > 0 ? 14 : 4, dt);
      const fly = S.fly, swim = S.swim * (1 - fly), air = Math.max(S.air, fly);
      // (round 16: a diver under the water is not on the ground; lay: lying level, under the water or floating flat)
      const ground = (1 - air) * (1 - swim) * (DV ? 1 - S.dive : 1), lay = DV ? Math.max(S.dive, DV.flat ? swim : 0) : 0, sld = SL ? S.slide : 0;
      const idle = st.idle || 0, still = 1 - S.move, sn = sneezeCurve(S.snT);
      const grab = GR ? S.eat * fly : 0;
      // (round 16: hov, how much it is hovering: flying, slower than HV.slow (backwards too))
      if (HV) spring(S, 'hov', mode === 'fly' && Math.abs(st.speed || 0) < HV.slow ? 1 : 0, 4, dt);
      const hov = HV ? S.hov * fly : 0;
      const eatN = GR ? S.eat * (1 - grab) : S.eat * (1 - hov);
      if (OL) S.rest = damp(S.rest, idle > OL.rest && ground > 0.5 && S.eat < 0.1 && S.move < 0.1 ? 1 : 0, 1.5, dt);   // round 16

      // ----- gait phase -----
      const L = P.stride * clamp(Math.pow(Math.max(spd, 0.2) / P.walk, 0.5), 0.6, P.strideMax || 1.8);
      S.ph += Math.min(spd / L, P.maxRate || 12) * dt * (1 - air);
      S.sph += (1.3 + Math.min(spd, 2) * 0.6) * dt;
      const duty = lerp(P.duty[0], P.duty[1], S.rw), ph = S.ph, w2 = TAU * ph;
      const gaitOn = S.move * ground * (1 - sld);

      // ----- flapping -----
      let flapAmt = (1 - S.glide * (SO ? 1 : 0.92)) * (1 - S.fold);
      if (GR) flapAmt *= 1 - grab;
      if (RWG) flapAmt *= 1 - S.rw * S.move * (1 - S.air);   // round 16: held out, not beating
      let rate = (P.wing && W.flap.rate) || 5;
      if (DV) rate *= lerp(1, DV.rate || 1, S.dive);   // round 16
      if (SL) rate *= lerp(1, SL.rate || 1, sld);
      // round 19: deep fast strokes taking off, quick ones braking to land
      if (RB) rate *= 1 + 0.5 * tko + (FS === 'soar' ? -0.15 : 0.3) * lnd;   // (a soarer comes in on a few slow strong beats)
      // round 19 (a 'bound' flier, the small songbirds): cruising it beats a few times (bound[0]), then tucks its wings
      // in to its sides for a moment (bound[1] s) while the body dips, and again; the beats are timed from the bound
      let btuck = 0, dip = 0;   // (round 19 helper 2: was tuck, which hid the sleeping neck tuck below and crashed every bird asleep)
      if (FS === 'bound') {
        const r0 = W.flap.rate, nb = FL.bound[0], Tf = nb / r0, Tc = Tf + FL.bound[1];
        const on = mode === 'fly' && tko < 0.3 && lnd < 0.1 && spdIn > 2.5 && vy > -2 && S.climb < 0.5 ? 1 : 0;
        if (on && S.bndK < 0.02) S.bt = fract(S.fph / TAU) / r0;
        spring(S, 'bndK', on, 4, dt);
        if (S.bndK > 0.001) {
          S.bt += dt; if (S.bt >= Tc) S.bt -= Tc;
          btuck = S.bndK * sstep(Tf - 0.01, Tf + 0.04, S.bt) * (1 - sstep(Tc - 0.04, Tc, S.bt));
          dip = S.bndK * Math.cos(TAU * (S.bt - Tf - 0.3 * FL.bound[1]) / Tc) * BH * FL.dip;
          flapAmt *= 1 - btuck;
        }
      }
      if (FS === 'bound' && S.bndK > 0.5) S.fph = TAU * Math.min(S.bt * W.flap.rate, FL.bound[0]);
      else S.fph += TAU * rate * (1 + S.climb * 0.25 - S.glide * 0.3) * (1 + hap * (1 - fly) * 1.2) * dt;
      // (round 16: a hoverer's wings beat faster than the screen can show: each frame somewhere in the stroke)
      const fphase = HV && fly > 0.5 ? (S.fph = TAU * hash3(Math.floor(t * 120), 7, R.rnd * 99)) : S.fph;
      // round 19: a real wingbeat: the downstroke (the wing from the top of the stroke to the bottom) takes a little
      // longer than the upstroke (FL.D of the beat); fe is the beat's phase on that timing
      let fe = fphase;
      if (RB && !(HV && fly > 0.5)) { const u = fract(fphase / TAU); fe = u < FL.D ? PI * u / FL.D : PI + PI * (u - FL.D) / (1 - FL.D); }
      S.flap = damp(S.flap, flapAmt, 6, dt);
      const sfl = RB ? S.flap * (1 - btuck) : S.flap, wf = Math.max(S.fold, btuck);   // (round 19: tucked in a bound)
      let amp = W ? W.flap.amp * DEG * (1 + S.climb * 0.15) : 0;
      if (DV) amp *= lerp(1, DV.amp || 1, S.dive);   // round 16
      if (RB) amp *= 1 + 0.25 * tko + 0.15 * lnd;
      const droop = (sick * 0.16 + sl * 0.04) * (1 - fly);
      let flapRoll = W ? amp * Math.cos(fe) * sfl + S.glide * (1 - S.fold) * (W.flap.glide || 6) * DEG - droop : 0;
      if (GR && W) flapRoll += grab * GR.wings * DEG;
      // round 19: the stroke's middle (bias), small corrections in a glide, the wings swept forward on the downstroke
      // and forward and cupped braking to land, the primaries spread in a glide and slow flight
      let swp = 0, spl = 0;
      if (RB) {
        flapRoll += FL.bias * DEG * sfl + S.glide * fly * Math.sin(it * 2.3 + R.rnd * 5) * 0.03;
        swp = (-FL.sweep * DEG * Math.sin(fe) * sfl - 0.38 * lnd - 0.1 * tko) * (1 - wf);
        spl = (FL.splay * S.glide + 8 * lnd + 5 * tko) * DEG * fly;
      }
      const g = W ? Math.max(0, -Math.sin(fe)) * W.flap.upFold * sfl : 0;
      const twist = W ? Math.sin(fe) * (W.flap.twist || 12) * DEG * sfl - (RB ? 0.25 * lnd : 0) : 0;

      // ----- round 19: idle moves (the birds), now and then while it stands or floats still -----
      // 1 preening the back and wing (the beak along the folded wing), 2 preening the breast, 3 a shake (the feathers
      // fluffed up, then a quick shake from the tail to the head), 4 a stretch (one wing stretched down and back with
      // the leg on that side), 5 both wings raised over the back, 6 a tail wag (or a flick, small birds), 7 scratching
      // (anim.scratch: the chicken and its kin: a foot rakes back twice, then the other, then a peck), 8 dabbling
      // (anim.dabble, on the water: tipped up, tail in the air, head under), 9 rising up on the water to flap (anim.dabble
      // too), 10 a look with one eye (the head cocked to one side and held). Each has its own length (ACT_D).
      let iaK = 0, iaA = 0, iaU = 0;
      if (RB) {
        const can = still > 0.85 && S.eat < 0.05 && sl < 0.05 && stl <= 0 && (ground > 0.9 || swim > 0.9) && idle > 1.2 && sick < 0.5 && !(OL && S.rest > 0.05) && !(TK && S.cling > 0.05);
        if (S.act) { S.actT += dt; if (S.actT >= S.actD || !can) S.act = 0; }
        else if (can) {
          S.actN -= dt;
          if (S.actN <= 0) {
            S.actC = (S.actC || 0) + 1;
            const h = (j) => hash3(S.actC, j, (R.rnd * 997) | 0), wet = swim > 0.5;
            const w = wet ? [3, 1, 1, 0, 0, 2, 0, P.dabble ? 4 : 0, P.dabble ? 1.2 : 0, 2] : [3, 2, 1.5, 1.5, FS === 'owl' ? 0.5 : 1, FS === 'owl' ? 0 : 1.5, P.scratch ? 5 : 0, 0, 0, 3];
            let x = h(1) * w.reduce((s, v) => s + v, 0), k = 0;
            while (k < w.length - 1 && x > w[k]) { x -= w[k]; k++; }
            S.act = S.actL = k + 1; S.actT = 0; S.actD = ACT_D[k]; S.actS = h(2) < 0.5 ? 1 : -1;
            S.actN = 3 + 7 * h(3);
          }
        }
        // (the pose of the last move, faded out over a fifth of a second however it ended)
        spring(S, 'actK', S.act ? sstep(0, 0.22, S.actT) * (1 - sstep(S.actD - 0.25, S.actD, S.actT)) : 0, 9, dt);
        iaK = S.actK; iaA = S.actL; iaU = S.actT;
      }
      const ia = (n) => (iaA === n ? iaK : 0);
      // shake: fluffed up from 0.1 s, then shaking at 9 Hz from 0.3 s, the shake running from the tail up to the head
      const shk = ia(3) * sstep(0.28, 0.4, iaU) * (1 - sstep(0.75, 0.95, iaU)), fluff = ia(3) * (1 - sstep(0.7, 1.0, iaU));
      // dabbling: tipped up (and back); rising up on the water to flap its wings
      const dab = ia(8) * sstep(0.1, 0.5, iaU) * (1 - sstep(2.5, 2.9, iaU)), rise = ia(9) * sstep(0.0, 0.25, iaU) * (1 - sstep(1.35, 1.6, iaU));

      // ----- body -----
      const sw = Math.sin(w2), cw = Math.cos(TAU * (ph - duty * 0.5));
      const bob = (-P.bob * Math.cos(2 * TAU * (ph - duty * 0.5)) * (1 + S.rw)) * gaitOn;
      // round 19: banking into turns in flight (from the speed and the turn rate, as a real bird or plane must)
      if (RB) spring(S, 'bank', mode === 'fly' ? clamp(Math.atan2(spdIn * (st.turn || 0), 9.8) * 0.85, -0.95, 0.95) : 0, 4, dt);
      let roll = -P.waddle * cw * gaitOn * (1 - S.rw * 0.4) - S.lean * 0.04 * (1 - swim) * (1 - fly) - (RB ? S.bank : S.lean * 0.12) * fly;
      const yaw = P.yawSway * sw * gaitOn;
      const br = Math.sin(it * (1.7 + R.rnd * 0.4) * (1 - 0.6 * sl) + R.rnd * 9) * 0.004 * still * (1 + 1.5 * sl);
      // (round 19: the birds rise and fall a little with each beat, more when slow and deep (an owl))
      const flyBob = W ? -Math.sin(fe) * (RB && P.flyBob == null ? FL.bob * BH : P.flyBob || 0.01) * sfl * fly : 0;
      // happy: little bounces on the spot; sleeping: sit down on the belly (on land)
      const bounce = hap * still * ground * Math.abs(Math.sin(it * 7.5)) * legH * 0.22;
      let drop = swim * ((P.swimDrop || 0) - R.ageDrop) + S.eat * ground * (P.eatDrop || 0) + sick * legH * 0.08 * ground + bounce;
      if (SL) drop += SL.drop * hip0.y * sld;   // round 16: on its belly
      drop = lerp(drop, Math.max(0, R.belly.y - 0.004) * (P.sitDrop == null ? 1 : P.sitDrop), sl * (1 - swim));
      let pitch = lerp(lerp(sp0, P.flyPitch == null ? 0 : P.flyPitch, fly), HV ? HV.pitch : 0, hov) + S.eat * ((P.eatPitch || 0) * ground + (P.swimEatPitch || 0.1) * swim) + gaitOn * S.rw * (P.runPitch || 0.08) + swim * (P.swimPitch || 0) + sick * 0.12 * (1 - fly) - sl * sp0 * (P.sleepLevel || 0) + sn * 0.1 + (GR ? grab * GR.pitch : 0) + (DV ? DV.pitch * lay : 0) + (SL ? SL.pitch * sld : 0);
      let hopP = 0, hopR = 0;
      if (RB) {
        // takeoff: nose up, climbing steeply; each beat tips the body a little; the flare: pitched far up (anim.landPitch,
        // in the world: the root is tipped by its sink rate, except an owl's, anim.noVyPitch), the body rising a little
        // on the last beats; after touchdown it tips forward and back, and dips on its legs
        pitch += (-0.45 * tko - 0.03 * Math.cos(fe) * sfl) * fly;
        if (lnd > 0.001) {
          const re = P.noVyPitch ? 0 : -clamp(vy * 0.08, -0.3, 0.3);
          pitch = lerp(pitch, (P.landPitch != null ? P.landPitch : Math.min(sp0 - 0.3, -0.55)) - re, lnd);
        }
        if (stl > 0) {
          const s = S.setT;
          pitch += 0.16 * Math.sin(PI * sstep(0.04, 0.45, s)) * (1 - sstep(0.45, 0.9, s)) * (1 - swim);
          drop += legH * 0.2 * Math.sin(PI * sstep(0.0, 0.34, s)) * ground;
        }
        drop -= dip;   // (the bound: rising on the beats, dipping with the wings tucked)
        // a hopper's hop (st.vy: pushing off, tucked, reaching for the ground; a crouch to land and to push again)
        if (HOPS && !S.wasFly) {
          const hk = mode === 'air' ? 1 : 0, up = hk * sat(vy / 1.6), dn = hk * sat(-vy / 1.4);
          hopP = up; hopR = dn;
          pitch += (0.16 * up - 0.1 * dn) * (1 - fly);
          drop += legH * (0.16 * (1 - sstep(0.0, 0.12, S.hopT)) * ground + 0.1 * gaitOn);
        }
        // idle moves: leaning to preen and stretch, the shake, tipping up to dabble, rising up on the water
        pitch += (0.12 * ia(1) + 0.18 * ia(2) + 0.12 * ia(4) + 0.08 * ia(5) + 0.22 * ia(7)) * (1 - swim) + 1.75 * dab - 0.9 * rise;
        roll += (0.06 * ia(1) - 0.1 * ia(4)) * S.actS + shk * 0.16 * Math.sin(TAU * 9 * iaU) * (1 - sstep(0.5, 0.95, iaU) * 0.5);
        drop += -rise * BH * 0.2 + dab * BH * 0.05 + ia(5) * legH * 0.08 * (1 - swim);
      }
      if (TK && S.cling > 0.001) {
        // round 20: on the trunk the body lies close along the bark (TK.pitch, leaning out a little at the head), tipping
        // in to drum; it hitches up (or down) in quick jumps: the whole bird (the rig's root, which the game puts on
        // the bark each frame) waits, then jumps a step and a little away from the bark and back
        pitch = lerp(pitch, TK.pitch + S.eat * 0.25, S.cling);
        drop = lerp(drop, legH * TK.low, S.cling);   // (close in to the bark on bent legs)
        if (clingIn) {
          const L = A.spec.size.length * TK.hop;
          S.hph = fract((S.hph || 0) + Math.abs(climbV) * dt / L);
          const jk = Math.abs(climbV) > 0.01 ? 1 : 0, j = sstep(0.0, 0.3, S.hph);
          spring(S, 'hopK', jk, 8, dt);
          if (jk) S.hsg = Math.sign(climbV);
          tkV.set(0, Math.sin(PI * j) * L * 0.25, (j - S.hph) * L * (S.hsg || 1)).multiplyScalar(S.hopK).applyQuaternion(R.root.quaternion).multiplyScalar(R.root.scale.x);
          R.root.position.add(tkV);
        }
      }
      hips.position.set(hip0.x, hip0.y + bob + br + flyBob - drop, hip0.z);
      hips.rotation.set(pitch, yaw, roll);
      // round 19: fluffed up for a shake (the legs keep their size)
      if (RB) {
        const fs = 1 + 0.07 * fluff * sstep(0.0, 0.2, iaU);
        if (fs !== 1 || hips.scale.x !== 1) { hips.scale.setScalar(fs); legs[0].bs[0].scale.setScalar(1 / fs); legs[1].bs[0].scale.setScalar(1 / fs); }
      }
      if (HG) {
        // hanging: the body turns head down under the grip point
        hangK = sstep(0.05, 0.95, sl) * (1 - air);
        if (hangK > 0) {
          hips.position.set(lerp(hips.position.x, HG.hips[0], hangK), lerp(hips.position.y, HG.hips[1], hangK), lerp(hips.position.z, HG.hips[2], hangK));
          hips.rotation.set(lerp(pitch, HG.pitch, hangK), yaw * (1 - hangK), roll * (1 - hangK) + Math.sin(it * 0.7) * 0.03 * hangK);
        }
      }
      // (round 16: hovering, the wings beat in the tipped-up body's own frame, a nearly level figure of eight)
      if (W && RB) {
        // round 19: braking to land the wings beat in the pitched-up body's frame (forward, against the air). Idle:
        // both wings raised over the back (5), loosened for a shake (3), flapping risen up on the water (9); one wing
        // (actS: which) lifted a little to preen under it (1) or stretched down and back (4)
        let f = wf, fr = flapRoll, sw2 = swp;
        const pb = pitch * (1 - hov) * (1 - 0.85 * lnd);
        const up2 = ia(5) * sstep(0.15, 0.5, iaU) * (1 - sstep(1.1, 1.4, iaU)), rf = rise * sstep(0.2, 0.35, iaU) * (1 - sstep(1.2, 1.4, iaU));
        if (up2 + rf + shk > 0.001) {
          f = lerp(lerp(f, 0.42, up2), 0.1, rf); fr += up2 * 62 * DEG + rf * (W.flap.amp * DEG * Math.cos(TAU * W.flap.rate * 0.8 * iaU) + 12 * DEG); sw2 += up2 * 0.25;
          f = Math.min(f, 1 - 0.12 * shk);
        }
        wingPose(wl, wr, f, fr, twist, g, pb, spl, sw2);
        const s4 = ia(4) * sstep(0.2, 0.6, iaU) * (1 - sstep(1.6, 2.0, iaU)), s1 = ia(1) * 0.6;
        if (s4 + s1 > 0.001) {
          const fS = lerp(lerp(f, 0.78, s1), 0.3, s4), frS = fr + 10 * DEG * s1 - 48 * DEG * s4, swS = sw2 + 0.8 * s4;
          if (S.actS > 0) wingPose(wl, null, fS, frS, twist, g, pb, 0, swS);
          else { wingPose(wl, wr, fS, frS, twist, g, pb, 0, swS); wingPose(wl, null, f, fr, twist, g, pb, spl, sw2); }
        }
      } else if (W) wingPose(wl, wr, S.fold, flapRoll, twist, g, pitch * (1 - hov));
      if (blurL) {
        const op = HV.blur * fly * S.flap * (1 - S.fold);
        blurL.visible = blurR.visible = op > 0.02;
        blurL.material.opacity = op;
      }
      if (CR && W && CR.plant) {
        // round 17 (pterodactyl): on all fours: the body sits as low as the folded arms (long front legs) let it, the
        // knuckles at plant m over the ground (the hips kept between low hip heights and their rest height), the hind
        // legs bending to match; walking, each hand steps like a foot, in step with the opposite hind leg (planted, it
        // goes back at the walking speed; then lifted, lift m, it swings forward again), the arm swinging about the
        // shoulder and bending at the elbow to put it there (a few Newton steps on the two angles)
        const kp = ground * S.fold * (1 - sl);
        if (kp > 0.001) {
          const y0 = (rootPos(wl.fs[0], root, _v2).y + rootPos(wr.fs[0], root, _v3).y) * 0.5;
          hips.position.y = clamp(hips.position.y - (y0 - CR.plant) * kp, legH * CR.low, hip0.y);
        }
        // (asleep the body sinks onto its belly and the arms fold more, the hands kept on the ground)
        const k = gaitOn * S.fold, kA = ground * S.fold, dt2 = lerp(P.duty[0], P.duty[1], S.rw);
        if (kA <= 0.001) crS.fill(0);
        else {
          for (let s = 0; s < 2; s++) {
            const w = s ? wr : wl, p = fract(ph - (s ? 0 : 0.5));
            let dz, dy = 0;
            if (p < dt2) dz = (0.5 - p / dt2) * dt2 * L;
            else { const u = (p - dt2) / (1 - dt2); dz = (sstep(0, 1, u) - 0.5) * dt2 * L; dy = Math.sin(PI * u) * CR.lift; }
            qS0.copy(w.sh.quaternion); qE0.copy(w.el.quaternion);
            rootPos(w.fs[0], root, _v2);
            const ty = lerp(_v2.y, CR.plant + dy * k, kA), tz = _v2.z + dz * k;
            let al = crS[s * 2], be = crS[s * 2 + 1];   // (from the last frame's answer)
            const at = (x, y) => {
              qCr.setFromAxisAngle(AX, x); w.sh.quaternion.multiplyQuaternions(qCr, qS0);
              qCr.setFromAxisAngle(AY, y); w.el.quaternion.multiplyQuaternions(qE0, qCr);
              return rootPos(w.fs[0], root, _v3);
            };
            for (let it2 = 0; it2 < 4; it2++) {
              const y0 = at(al, be).y, z0 = _v3.z, ey = ty - y0, ez = tz - z0;
              if (ey * ey + ez * ez < 1e-6) break;
              const ya = at(al + 0.05, be).y, za = _v3.z, yb = at(al, be + 0.05).y, zb = _v3.z;
              const j11 = (ya - y0) / 0.05, j12 = (yb - y0) / 0.05, j21 = (za - z0) / 0.05, j22 = (zb - z0) / 0.05, det = j11 * j22 - j12 * j21;
              if (Math.abs(det) < 1e-6) break;
              let da = (j22 * ey - j12 * ez) / det, db = (j11 * ez - j21 * ey) / det;
              const m = Math.max(Math.abs(da), Math.abs(db)) / 0.3;
              if (m > 1) { da /= m; db /= m; }
              al = clamp(al + da, -1, 1); be = clamp(be + db, -1.2, 1.2);
            }
            at(al, be); crS[s * 2] = al; crS[s * 2 + 1] = be;
          }
        }
      } else if (CR && W) {
        // crawling: each folded arm swings forward and back about the shoulder, in step with the opposite hind leg
        const k = gaitOn * S.fold * (1 - hangK);
        if (k > 0.001) {
          qCr.setFromAxisAngle(AX, -CR.swing * Math.sin(w2) * k); wl.sh.quaternion.premultiply(qCr);
          qCr.setFromAxisAngle(AX, CR.swing * Math.sin(w2) * k); wr.sh.quaternion.premultiply(qCr);
          wl.sh.position.y += Math.max(0, Math.sin(w2)) * CR.lift * k; wr.sh.position.y += Math.max(0, -Math.sin(w2)) * CR.lift * k;
        }
      }

      // ----- legs -----
      for (const lg of legs) {
        const p = fract(ph - lg.idx * 0.5);
        let dz, dy, fl, tq;
        if (p < duty) { const s = p / duty; dz = (0.5 - s) * duty * L; dy = 0; fl = lerp(-0.05, 0.25, s); tq = sstep(0.75, 1, s) * 0.5; }
        else { const s = (p - duty) / (1 - duty), e = sstep(0, 1, s); dz = (e - 0.5) * duty * L; dy = Math.sin(PI * s) * P.lift * (1 + S.rw * 0.5); fl = Math.sin(PI * s) * P.flex; tq = Math.sin(PI * s) * 1.2; }
        if (HOPS && spd > 0.28) { dz = 0; dy = 0; fl = 0; tq = 0; }   // (round 19: a hopper doesn't step: both feet together, crouching between hops)
        const sd = lg.idx === 0 ? 1 : -1;
        let tx = lg.Pp.x, ty = lg.Pp.y + dy * gaitOn, tz = lg.Pp.z + dz * gaitOn;
        let flx = fl * gaitOn, tqq = tq * gaitOn;
        // swimming: feet paddle under the body (power stroke back with toes flat, recovery forward with toes folded)
        const sp = fract(S.sph + lg.idx * 0.5), sa = sp * TAU;
        const pw = sp < 0.5 ? 1 : 0;
        const swY = -drop + legH * (P.paddleY || 0.35) + Math.sin(sa) * legH * 0.08, swZ = lg.Pp.z + Math.cos(sa) * legH * (P.paddleZ || 0.3);
        tx = lerp(tx, lg.Pp.x + sd * legH * 0.08, swim); ty = lerp(ty, swY, swim); tz = lerp(tz, swZ, swim);
        flx = lerp(flx, 0.5 + Math.sin(sa) * 0.3, swim); tqq = lerp(tqq, pw ? 0.3 : 1.6, swim);
        // round 16 (flamingo): on one leg, the other folded up under the belly
        if (OL) {
          const k = Math.max(sl, S.rest) * (1 - swim) * (1 - air);
          if (k > 0.001) {
            if (lg.idx === olSide) { tx = lerp(tx, lg.Pp.x * 0.25, k); }
            else { ty = lerp(ty, lg.Pp.y + legH * OL.foot[0], k); tz = lerp(tz, lg.Pp.z + legH * OL.foot[1], k); tx = lerp(tx, lg.Pp.x * 0.7, k); flx = lerp(flx, OL.flex, k); tqq = lerp(tqq, 1.4, k); }
          }
        }
        // sitting asleep: tarsus folded flat under the body
        if (sl > 0.001 && swim < 0.999 && !OL) {
          const k = sl * (1 - swim);
          ty = lerp(ty, lg.Pp.y, k); tz = lerp(tz, lg.Pp.z + legH * 0.22, k); tx = lerp(tx, lg.Pp.x * 1.05, k);
          flx = lerp(flx, -1.35, k); tqq = lerp(tqq, -0.05, k);
        }
        // hanging: both feet up at the grip point, the toes curled round the branch
        if (HG && hangK > 0.001) {
          tx = lerp(tx, HG.grip[0] + sd * HG.feet[0], hangK); ty = lerp(ty, HG.grip[1], hangK); tz = lerp(tz, HG.grip[2], hangK);
          flx = lerp(flx, HG.feet[1], hangK); tqq = lerp(tqq, HG.feet[2], hangK);
        }
        // air: legs tucked (jump) or trailing (flight)
        // flight: feet tucked relative to the hip joint [dy, dz in leg heights, toe curl]; jump: feet pulled up off the ground
        if (air > 0.001) {
          const fl2 = flyLegs, fk = fly / Math.max(air, 1e-3);
          rootPos(lg.bs[0], root, _v2);
          const jy = lg.Pp.y + legH * 0.3, jz = lg.Pp.z + legH * 0.05;
          let fy = _v2.y + legH * fl2[0], fz = _v2.z + legH * fl2[1], fq = fl2[2];
          // grab: the feet swing forward and down, toes open, to snatch a fish
          if (GR && grab > 0.001) { fy = lerp(fy, _v2.y + legH * GR.legs[0], grab); fz = lerp(fz, _v2.z + legH * GR.legs[1], grab); fq = lerp(fq, GR.legs[2], grab); }
          let ffx = P.flyFlex || 1.5;
          if (RB) {
            // round 19: taking off the legs push straight down off the ground, then tuck up under the body before they
            // trail; landing they reach down and forward, toes open
            if (tko > 0 && S.tkT < 0.6) {
              const pk = 1 - sstep(0.05, 0.15, S.tkT), uk = (1 - pk) * (1 - sstep(0.3, 0.6, S.tkT));
              fy = lerp(lerp(fy, jy, uk), _v2.y - legH * 1.05, pk); fz = lerp(lerp(fz, lg.Pp.z + legH * 0.15, uk), _v2.z - legH * 0.3, pk); fq = lerp(lerp(fq, 1.3, uk), 0.1, pk);
            }
            if (lnd > 0.001) { fy = lerp(fy, _v2.y - legH * 0.95, lnd); fz = lerp(fz, _v2.z + legH * 0.4, lnd); fq = lerp(fq, -0.3, lnd); ffx = lerp(ffx, 0.35, lnd); }
          }
          tx = lerp(tx, lg.Pp.x * 0.8, air); ty = lerp(ty, lerp(jy, fy, fk), air); tz = lerp(tz, lerp(jz, fz, fk), air);
          flx = lerp(flx, lerp(1.2, ffx, fk), air); tqq = lerp(tqq, lerp(1.0, fq, fk), air);
        }
        if (RB) {
          // round 19: a hop: both feet push off together (st.vy up), tuck up, then reach for the ground (st.vy down)
          if (HOPS && !S.wasFly && mode === 'air') {
            const mid = 1 - hopP - hopR;
            tx = lg.Pp.x; ty = lg.Pp.y + legH * (0.32 * mid - 0.06 * (hopP + hopR)); tz = lg.Pp.z + legH * (0.05 * mid - 0.24 * hopP + 0.12 * hopR);
            flx = 0.9 * mid + 0.15 * hopR; tqq = 1.1 * mid - 0.1 * hopR;
          }
          // just landed: a little shuffle, one foot and then the other lifted and set down again
          if (stl > 0 && mode === 'ground') {
            const s0 = lg.idx === 0 ? 0.32 : 0.5, sh = Math.sin(PI * sstep(s0, s0 + 0.2, S.setT)) * ground;
            if (sh > 0.001) { ty += legH * 0.12 * sh; tz += legH * 0.08 * sh; flx += 0.4 * sh; }
          }
          // idle: the stretch's leg reaches back with the wing; scratching: a foot rakes forward, down and back, twice
          const s4 = ia(4) * sstep(0.2, 0.6, iaU) * (1 - sstep(1.6, 2.0, iaU)) * (sd === S.actS ? 1 : 0);
          if (s4 > 0.001) { ty = lerp(ty, lg.Pp.y + legH * 0.32, s4); tz = lerp(tz, lg.Pp.z - legH * 0.8, s4); tx = lerp(tx, lg.Pp.x * 1.25, s4); flx = lerp(flx, -0.1, s4); tqq = lerp(tqq, -0.35, s4); }
          const k7 = ia(7) * (1 - swim);
          if (k7 > 0.001) {
            const u = (iaU - 0.2) / 0.32, n = Math.floor(u), mine = n >= 0 && n < 4 && (n < 2 ? 1 : -1) * S.actS === sd;
            if (mine) {
              const r = u - n, fwd = sstep(0.0, 0.3, r) * (1 - sstep(0.3, 0.85, r));
              ty = lerp(ty, lg.Pp.y + legH * 0.3 * Math.sin(PI * sstep(0.0, 0.35, r)) * (r < 0.35 ? 1 : 0), k7);
              tz = lerp(tz, lg.Pp.z + legH * (0.32 * fwd - 0.4 * sstep(0.35, 0.85, r) * (1 - sstep(0.85, 1, r))), k7);
              flx = lerp(flx, 0.5 * fwd, k7); tqq = lerp(tqq, 0.6 * fwd - 0.3 * (1 - fwd), k7);
            }
          }
        }
        // round 16: lying level under the water or on its belly in a slide: the legs trail behind and kick
        if (DV || SL) {
          const lk = Math.max(lay, sld) * (1 - air);
          if (lk > 0.001) {
            const LG = sld > lay ? SL.legs : DV.legs, kick = Math.sin(S.sph * PI + lg.idx * PI) * (LG[3] || 0) * sat(spd);
            rootPos(lg.bs[0], root, _v2);
            tx = lerp(tx, lg.Pp.x * 0.9, lk); ty = lerp(ty, _v2.y + legH * (LG[0] + kick), lk); tz = lerp(tz, _v2.z + legH * LG[1], lk);
            flx = lerp(flx, 0.2, lk); tqq = lerp(tqq, LG[2], lk);
          }
        }
        solveLeg(lg, root, tx, ty, tz, flx, tqq);
      }

      // ----- neck and head -----
      const lookOn = sstep(1.0, 2.5, idle) * (1 - S.eat) * (1 - fly) * (1 - sl) * (1 - iaK);
      if (RB) {
        // round 19: a bird's gaze moves in quick small jumps and holds (it doesn't pan smoothly), the head now and then
        // cocked to look with one eye (tilt)
        const per = (P.lookPeriod || 3.1) * 0.5, rt = Math.max(12, (P.lookRate || 3) * 1.6);
        S.look = damp(S.look, birdLook(it, R.rnd, per, P.lookAmp || 0.8) * lookOn * (1 - 0.6 * sick), rt, dt);
        S.lookP = damp(S.lookP, birdLook(it + 11, R.rnd, per * 1.4, 0.2) * lookOn, rt * 0.7, dt);
        S.tilt = damp(S.tilt, (birdLook(it + 5, R.rnd + 0.37, per * 1.7, 0.6) * sstep(0.15, 0.3, Math.abs(S.look)) * lookOn + 0.5 * ia(10) * S.actS) * (1 - sick), rt * 0.8, dt);
      } else {
        S.look = damp(S.look, lookTarget(it, R.rnd, P.lookPeriod || 3.1, P.lookAmp || 0.8) * lookOn * (1 - 0.6 * sick), P.lookRate || 3, dt);
        S.lookP = damp(S.lookP, lookTarget(it + 11, R.rnd, 4.3, 0.2) * lookOn, 2, dt);
      }
      let peck = P.peck ? P.peck * Math.max(0, Math.sin(t * P.peckRate * TAU)) * sstep(0.7, 0.95, S.eat) : 0;
      if (TK && S.drum) peck = TK.drum[1] * Math.max(0, Math.sin(t * TK.drum[0] * TAU)) * sstep(0.5, 0.9, S.eat);   // (round 20: drumming)
      const eatA = lerp(eatG, eatW, swim);
      let sum = 0;
      const gaitPitch = gaitOn * S.rw * (P.runPitch || 0.08);
      const poseW = 1 - eatN * (1 - swim);
      if (HS) S.hiss = damp(S.hiss, (st.alert || 0) > 0 ? (1 - fly) * (1 - swim) * (1 - sl) : 0, 5, dt);   // round 20
      for (let i = 0; i < neck.length; i++) {
        const d = P.neckDist[i], last = i === neck.length - 1;
        const dyn = d * S.lookP + d * (P.walkNeck || 0.04) * gaitOn * Math.sin(2 * w2) + (P.peck ? peck * (last ? 0.6 : 0.2) : 0);
        const eg = eatPG ? eatPG[i] : d * eatG, ew = eatPW ? eatPW[i] : d * eatW;
        let fN = HV ? lerp(flyN[i], hovN[i], hov) + (HV.eatNeck || 0.35) * S.eat * hov * d : flyN[i];   // (round 16: hovering, drinking)
        if (RB) fN = lerp(fN, standN[i] + 0.25 * d, lnd * 0.75);   // (round 19: landing, the head up and looking down at the spot)
        let px = lerp(eg, ew, swim) * eatN + (fN * fly + swimN[i] * swim) * poseW + standN[i] * (1 - fly) * (1 - swim) * (1 - S.eat) + dyn;
        if (TS) { const e = st.eat || 0; px -= TS * d * sstep(0.55, 0.66, e) * (1 - sstep(0.78, 0.92, e)) * (1 - fly); }
        // round 16: level under the water (or floating flat, or on its belly in a slide): the neck reaches forward
        if (DV) px += (diveN[i] - standN[i] * (1 - fly) * (1 - swim) * (1 - S.eat) - lerp(eg, ew, swim) * eatN * 0.7) * S.dive + (DV.flat ? surfN[i] * swim : 0) + (SL ? (diveN[i] - standN[i] * (1 - S.eat)) * sld : 0);
        if (GR) px += grab * GR.neck[i];
        if (TK && S.cling > 0.001) px += (clN[i] - standN[i]) * (1 - S.eat) * S.cling;   // (round 20: clinging to a trunk)
        if (!last) sum += dyn;
        else px -= (sum + gaitPitch) * (1 - S.eat) * (1 - fly);
        px += sick * 0.3 * d + sn * (last ? 0.7 : 0.3) + (last ? Math.sin(it * 9) * 0.06 * hap : 0);
        let py = (S.look + S.lean * 0.05) * (P.lookDist ? P.lookDist[i] : d);
        if (ES) py += ES[0] * Math.sin(t * ES[1] * TAU) * eatN * (1 - swim) * (i === 0 ? 1 : 0.2);   // round 16
        if (sl > 0.001) { px = lerp(px, tuck[i][0], sl); py = lerp(py, tuck[i][1] * sleepSide, sl); }
        let pz = last ? Math.sin(it * 2.6) * 0.25 * hap : 0;
        if (RB) {
          // round 19: calling or singing (st.call: seconds since it called): the head lifted, beak up, trembling a little
          const cl = st.call < 1.4 ? sstep(0, 0.12, st.call) * (1 - sstep(0.95, 1.4, st.call)) * (1 - fly) * (1 - sl) * (1 - S.eat) : 0;
          if (cl > 0.001) px -= cl * (0.3 * d + (last ? 0.3 + 0.05 * Math.sin(it * 38) : 0));
          // round 19: in a banked turn the head stays level; idle moves: preening the back and wing (the head turned
          // back, nibbling along the feathers) or the breast, the head shaken in a shake, reaching forward in a stretch,
          // down to peck after scratching, straight down tipped up dabbling, up rising on the water, cocked to one side
          pz += S.bank * fly * d * 0.9 + (last ? S.tilt : 0);
          if (iaK > 0.001) {
            const nib = last ? 0.1 * Math.sin(it * 17) * sstep(0.4, 0.6, iaU) : 0, s = S.actS;
            const k1 = ia(1), k2 = ia(2);
            if (k1 > 0.001) { px = lerp(px, (i === 0 ? 0.35 : 0.2) + nib, k1); py = lerp(py, (2.45 * d + (last ? 0.25 * Math.sin(it * 1.4) : 0)) * s, k1); }
            if (k2 > 0.001) { px = lerp(px, 1.5 * d + (last ? 0.35 : 0) + nib, k2); py = lerp(py, 0.3 * d * s, k2); }
            py += 0.35 * Math.sin(TAU * 9 * iaU + 1.2) * shk * (last ? 1 : 0.3);
            px += -0.12 * d * (ia(4) + ia(9)) + 0.15 * d * ia(5) + ia(7) * (eg - standN[i] * 0.6) * sstep(1.45, 1.6, iaU) * (1 - sstep(2.0, 2.15, iaU)) + 0.25 * d * ia(7);
            px = lerp(px, flyN[i], dab);
            py = lerp(py, 0.75 * s * (P.lookDist ? P.lookDist[i] : d), ia(10));
            if (last) px -= 0.2 * ia(10);
          }
        }
        if (HS && S.hiss > 0.001) { px = lerp(px, hissN[i] + (last ? 0.04 * Math.sin(it * 31) : 0), S.hiss); py *= 1 - S.hiss; }   // round 20: hissing
        neck[i].rotation.set(px, py, pz);
      }
      // chicken style head bob: head holds still in space then thrusts forward
      if (P.headBob) {
        const q = fract(2 * ph), A2 = 0.175 * L * P.headBob;
        const off = q < 0.7 ? A2 * (1 - (2 * q) / 0.7) : -A2 + 2 * A2 * sstep(0.7, 1, q);
        head.position.set(head0.x, head0.y, head0.z + off * gaitOn * (1 - S.eat) * (1 - sl));
      }
      // ----- tail -----
      if (tail) {
        const wag = Math.max(sstep(0.0, 0.05, fract(it * 0.11 + R.rnd * 3)) * (1 - sstep(0.05, 0.1, fract(it * 0.11 + R.rnd * 3))), hap);
        tail.rotation.set(fly * (P.flyTail || 0) + (HV ? HV.tail * hov : 0) + (1 - fly) * (1 - swim) * ((P.standTail || 0) + (GS ? (GS.tail || 0) * gk : 0)) - S.eat * 0.2 + swim * (P.swimTail || 0.1) + bob * 3 - sick * 0.25 + sl * (P.sleepTail || 0),
          Math.sin(t * 22) * (P.tailWag || 0.15) * wag + yaw * -1.5 + S.lean * 0.1 * fly, 0);
        if (RB) {
          // round 19: the tail steers and brakes: pressed down and fanned out landing, fanned taking off, slow and in
          // turns (twisted into the bank), closed and narrow in a bound; pumped up and down settling after touchdown,
          // flicked up as a hop lands; idle: wagged (or flicked, small birds), shaken, fanned to the side in a stretch
          const sp2 = 0.42 * lnd + 0.25 * tko + 0.3 * Math.abs(S.bank) * fly + (SO ? 0.18 : 0.08) * S.glide * fly - 0.12 * btuck + 0.3 * ia(4) + 0.15 * rise;
          const wg = ia(6) * sstep(0.0, 0.1, iaU) * (1 - sstep(0.55, 0.7, iaU)), flick = FS === 'bound' || FS === 'hover';
          tail.rotation.x += (-0.45 * lnd - 0.2 * tko) * fly + 0.4 * Math.sin(TAU * 2.2 * S.setT) * stl * stl + (HOPS ? 0.35 * (1 - sstep(0.0, 0.3, S.hopT)) * (1 - air) - 0.15 * hopP : 0)
            + (flick ? 0.5 * wg * Math.max(0, Math.sin(TAU * 4 * iaU)) : 0) + 0.3 * dab + 0.1 * ia(4);
          tail.rotation.y += (flick ? 0 : 0.4 * wg * Math.sin(TAU * 7 * iaU)) + 0.3 * shk * Math.sin(TAU * 11 * iaU) + (0.35 * ia(4) + 0.15 * ia(1)) * S.actS;
          tail.rotation.z = -0.4 * S.bank * fly;
          tail.scale.x = 1 + Math.max(-0.1, sp2);
        }
      }
      if (crest) crest.rotation.x = (P.crestHappy || 0.3) * hap + (P.crestFly || 0) * fly - (P.crestSleep || 0.9) * sl - sick * 0.4 + sn * 0.3;
      if (CF) {
        // round 20: the cockatoo's crest rises in a fan when it is happy or excited, when it calls, and coming in to land
        spring(S, 'cfan', Math.max(hap, (st.call != null && st.call < 2.2) ? 1 : 0, lnd, sn * 0.5) * (1 - sl) * (1 - sick * 0.7), 5, dt);
        for (const [b, a] of CF) if (b) b.rotation.x = a * S.cfan;
      }
      if (TK && tail) tail.rotation.x -= S.cling * TK.tail;   // (round 20: the woodpecker's stiff tail propped on the bark)
      const eo = eyeOpen(S, it, R.rnd);
      setEyes(R, eo);
    };
  }

  // ---------- round 17: the king cobra's and the rattlesnake's displays (in the snake animator) ----------
  // Rearing (P.rear = [part of the bones lifted, curl radius in garter lengths]): from a base on the ground the body
  // curls up to stand straight, the front third off the ground as a king cobra does, the top bent forward under the head
  // and swaying a little, while the rest keeps its S on the ground. Blended with the slither by rr; returns the head's
  // extra pitch.
  function snakeRear(P, S, rr, xs, ys, zs, N, dz, y0) {
    const iB = Math.round(N * P.rear[0]), rc = P.rear[1] * P.kL, sR = iB * dz, arc = rc * PI * 0.5;
    const bx = xs[iB], bz = zs[iB];
    // the way the body runs at the base (forward), so it curls up in line with it
    let fx = xs[iB - 1] - xs[Math.min(N, iB + 1)], fz = zs[iB - 1] - zs[Math.min(N, iB + 1)];
    // (mostly straight ahead, the way the snake faces, so the hood faces what is in front of it and the camera behind it)
    let fl = Math.hypot(fx, fz) || 1; fx = 0.3 * fx / fl; fz = 0.3 * fz / fl + 0.7; fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    for (let i = 0; i < iB; i++) {
      const u = sR - i * dz;   // distance up from the base along the body
      let up, fwd;
      if (u < arc) { const a = u / rc; up = rc * (1 - Math.cos(a)); fwd = rc * Math.sin(a); }
      else { up = rc + (u - arc); fwd = rc; }
      const top = Math.max(0, u - sR * 0.8);
      fwd += top * 0.5; up -= top * 0.12;
      const sw = Math.sin(S.sway) * 0.05 * P.kL * (u / sR) * (u / sR);
      xs[i] = lerp(xs[i], bx + fx * fwd + fz * sw, rr); zs[i] = lerp(zs[i], bz + fz * fwd - fx * sw, rr); ys[i] = lerp(ys[i], y0 + up, rr);
    }
    return -0.1 * rr;
  }
  // Coiling to rattle (P.rattle = [part of the bones in the raised neck, height of the head as a part of the length]):
  // the body lies in the resting coil with the neck rising in an S over its front and the head held up facing forward;
  // the tail end stands up in the middle of the coil and its tip buzzes (the rattle)
  const _rq = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _rp = [];
  function snakeRattle(P, S, rr, xs, ys, zs, cx, cz, N, dz, y0, t) {
    const iF = Math.round(N * P.rattle[0]), Lb = N * dz, hh = P.rattle[1] * Lb;
    for (let i = iF; i <= N; i++) {
      const tl = sstep(N - 2.5, N, i);
      xs[i] = lerp(xs[i], cx[i] * (1 - 0.7 * tl), rr); zs[i] = lerp(zs[i], cz[i] * (1 - 0.7 * tl), rr);
      ys[i] = lerp(ys[i], y0 * 0.95 + tl * y0 * 3.5, rr);
    }
    xs[N] += Math.sin(t * 95) * y0 * 0.4 * rr; ys[N] += Math.sin(t * 95 + 1.3) * y0 * 0.15 * rr;
    // the neck: a curve from where it leaves the coil up to the head, held over the front of the coil
    const J = _rq[0].set(cx[iF], y0 * 0.95, cz[iF]), Hd = _rq[3].set(Math.sin(S.sway) * 0.025 * Lb, y0 + hh, Lb * 0.05);
    const P1 = _rq[1].set(J.x * 0.4, y0 + hh * 0.2, J.z * 0.4 - Lb * 0.05), P2 = _rq[2].set(Hd.x * 0.5, y0 + hh * 1.1, Hd.z - Lb * 0.12), q = _rq[4];
    let len = 0;
    for (let k = 0; k <= 24; k++) {
      const u = k / 24, a = (1 - u) * (1 - u) * (1 - u), b = 3 * (1 - u) * (1 - u) * u, c = 3 * (1 - u) * u * u, d = u * u * u;
      const x = a * J.x + b * P1.x + c * P2.x + d * Hd.x, y = a * J.y + b * P1.y + c * P2.y + d * Hd.y, z = a * J.z + b * P1.z + c * P2.z + d * Hd.z;
      if (k) len += Math.hypot(x - q.x, y - q.y, z - q.z);
      q.set(x, y, z);
      _rp[k] = [x, y, z, len];
    }
    for (let i = 0; i < iF; i++) {
      const want = len * (1 - i / iF);
      let k = 1; while (k < 24 && _rp[k][3] < want) k++;
      const a = _rp[k - 1], b = _rp[k], f = clamp((want - a[3]) / Math.max(1e-6, b[3] - a[3]), 0, 1);
      xs[i] = lerp(xs[i], lerp(a[0], b[0], f), rr); ys[i] = lerp(ys[i], lerp(a[1], b[1], f), rr); zs[i] = lerp(zs[i], lerp(a[2], b[2], f), rr);
    }
    return -0.08 * rr;
  }

  // ---------- snake animator ----------
  // Each body bone is a root-level bone placed on a curve x(s) = A * sin(k * s - phase) (s = distance back from the head).
  // When moving, the phase advances with the distance traveled so the wave stays fixed relative to the ground (no sliding):
  // every point of the body follows the same track. Amplitude grows with speed; idle keeps a gentle S-curve.
  function animSnake(R, A) {
    const P = A.spec.anim, B = R.bones, names = P.names, N = names.length;
    const segs = names.map((n) => B[n]), head = B.head, tongue = R.extras.tongue;
    const z0 = P.z0, dz = P.dz, y0 = P.R || SNAKE_R;
    // round 17: bigger snakes (snakeKit): kL scales the body wave, the coil and the steadier neck with the length, kH the
    // head's lift and its place in front of the first bone with the head's size, amp the wave's width (a heavy snake
    // swings less); all 1 for the garter snake
    const kL = P.kL || 1, kH = P.kH || 1, ampK = P.amp || 1, hOff = P.headOff == null ? 0.012 : P.headOff;
    const hoodMax = P.hood ? Math.max(...P.hood.map((h) => h[1])) : 1;
    const S = { ph: R.rnd * TAU, amp: 0.05 * kL * ampK, spd: 0, swim: 0, eat: 0, air: 0, lean: 0, look: 0, k: 0, lift: 0, rear: 0, rearT: 0, sway: R.rnd * TAU };
    moodInit(S, R.rnd);
    const xs = new Float32Array(N + 1), zs = new Float32Array(N + 1), ys = new Float32Array(N + 1);
    const NZ = new THREE.Vector3(0, 0, -1);
    // resting coil: a flat spiral from the tail at the center outward, with the head brought back on top of the coils
    const cx = new Float32Array(N + 1), cz = new Float32Array(N + 1), cy = new Float32Array(N + 1);
    {
      const Ls = N * dz, b = (2.15 * y0) / TAU, r0 = 0.018 * kL, side = R.rnd < 0.5 ? 1 : -1;
      for (let i = 0; i <= N; i++) {
        const s = i * dz, u = Ls - s, th = (-r0 + Math.sqrt(r0 * r0 + 2 * b * u)) / b;
        let r = r0 + b * th;
        const hk = 1 - sstep(0.0, 0.24 * kL, s);
        r *= 1 - 0.5 * hk;
        cx[i] = side * r * Math.cos(th + 0.6 * hk); cz[i] = r * Math.sin(th + 0.6 * hk);
        cy[i] = y0 * 0.95 + y0 * 1.7 * hk;
      }
    }
    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const t = st.t || 0, mode = st.mode || 'ground', sleeping = mode === 'sleep', spdIn = sleeping ? 0 : Math.abs(st.speed || 0);
      moodUpdate(R, S, st, dt);
      S.spd = damp(S.spd, spdIn, 4, dt);
      const spd = S.spd, it = S.it, sl = sstep(0, 1, S.sleep), sick = S.sick, hap = S.happy * (1 - S.sleep), sn = sneezeCurve(S.snT);
      spring(S, 'swim', mode === 'swim' || mode === 'dive' ? 1 : 0, 3, dt);   // (round 17: the anaconda dives)
      S.air = damp(S.air, mode === 'air' || mode === 'fly' ? 1 : 0, 8, dt);
      spring(S, 'eat', eatEnvelope(st.eat || 0), 7, dt);
      S.lean = damp(S.lean, clamp(st.turn || 0, -3, 3), 3, dt);
      const moving = sstep(0.02, 0.3, spd);
      // wavelength shrinks a little and amplitude grows with speed
      const lam = lerp(0.62, 0.5, sstep(0.3, 2.2, spd)) * (1 + S.swim * 0.2) * kL;
      const k = TAU / lam;
      const ampT = lerp(0.045, lerp(0.05, 0.068, sstep(0.3, 2.2, spd)), moving) * (1 + S.swim * 0.2) * (1 - 0.3 * sick) * kL * ampK;
      S.amp = damp(S.amp, ampT, 2, dt);
      // phase: travel speed along the track, plus a slow idle drift
      S.ph += (spd * k * 1.02 + (1 - moving) * 0.25 * (1 - 0.6 * sick) * (1 - sl)) * dt;
      // head lifts when idle and looking around, lowers to eat
      const idle = st.idle || 0;
      const lookOn = sstep(1.0, 2.5, idle) * (1 - S.eat) * (1 - sl);
      S.look = damp(S.look, lookTarget(it, R.rnd, 3.3, 0.5) * lookOn + Math.sin(it * 3) * 0.35 * hap, 2, dt);
      S.lift = damp(S.lift, ((lookOn * 0.03 + (1 - moving) * 0.012 + hap * 0.03) * (1 - S.swim) * (1 - 0.8 * sick) - S.eat * 0.01) * kH + (P.swimLift ? P.swimLift * S.swim * (mode === 'dive' ? 0 : 1) : 0), 2, dt);
      // build positions along the curve, measured by arc length (approximate with fixed dz spacing in s)
      let px = 0, pz = z0;
      for (let i = 0; i <= N; i++) {
        const s = i * dz;
        // envelope: neck region steadier, tail swings fully
        const env = sstep(-0.02 * kL, 0.18 * kL, s) * (1 + 0.25 * sstep(0.6 * kL, 0.95 * kL, s));
        let x = S.amp * env * Math.sin(k * s - S.ph);
        x += S.lean * 0.04 * s * s; // turning: body curves toward the turn
        if (i === 0) { px = x; pz = z0; }
        else {
          // keep segment length dz while following x
          const dx = x - xs[i - 1];
          const zz = Math.sqrt(Math.max(1e-6, dz * dz - dx * dx));
          px = x; pz = zs[i - 1] - zz;
        }
        xs[i] = px; zs[i] = pz;
        ys[i] = y0 * (i === 0 ? 1 : 0.95) + (i < 3 ? S.lift * (1 - i / 3) : 0) - (S.swim * 0.002 * kH);
        if (sl > 0.001) { xs[i] = lerp(xs[i], cx[i], sl); zs[i] = lerp(zs[i], cz[i], sl); ys[i] = lerp(ys[i], cy[i] + Math.sin(it * 1.2 - i * 0.3) * 0.0015, sl); }
      }
      // round 17: a king cobra rears up (P.rear) and a rattlesnake coils up to rattle (P.rattle): when it is happy (a
      // call, being petted) and when something big comes near (st.alert), standing still on the ground
      let pitchUp = 0;
      if (P.rear || P.rattle) {
        const al = (st.alert || 0) > 0, want = ((st.happy || 0) > 0.6 || hap > 0.45 || al) && !sleeping && mode === 'ground' && spd < 0.3;
        S.rearT = want ? Math.max(S.rearT, al ? 1.5 : 3.5) : Math.max(0, S.rearT - dt);
        if (mode !== 'ground' || spd > 0.6) S.rearT = 0;
        spring(S, 'rear', S.rearT > 0 ? 1 : 0, S.rearT > 0 ? 2.4 : 1.8, dt);
        S.sway += dt * (1.3 + 0.3 * Math.sin(it * 0.37));
        const rr = sstep(0, 1, S.rear);
        if (rr > 0.001) pitchUp = P.rear ? snakeRear(P, S, rr, xs, ys, zs, N, dz, y0) : snakeRattle(P, S, rr, xs, ys, zs, cx, cz, N, dz, y0, t);
        // how far the head is up off the ground (rig units): the game's camera looks up at it (70_game followCamera)
        if (R.rig) R.rig.raise = Math.max(0, ys[0] - y0) * rr;
      }
      // the body origin should stay near root origin: shift so the middle sits on z ~ 0 (rest layout is already centered)
      for (let i = 0; i < N; i++) {
        const b = segs[i];
        b.position.set(xs[i], ys[i], zs[i]);
        // orientation: rest direction is -Z (pointing to the tail); aim along the curve to the next point
        _v1.set(xs[i + 1] - xs[i], ys[i + 1] - ys[i], zs[i + 1] - zs[i]).normalize();
        b.quaternion.setFromUnitVectors(NZ, _v1);
      }
      // round 17: the cobra's hood (P.hood: [bone index, width]): the bones under it widen across and flatten a little
      // as it rears
      if (P.hood) {
        const hr = sstep(0.35, 0.9, S.rear);
        for (const [i, kx] of P.hood) {
          const f = (kx - 1) / (hoodMax - 1);
          segs[i].scale.set(1 + (kx - 1) * hr, 1 - 0.35 * hr * f, 1);
          // the flaps curve forward (toward the throat), so the hood is cupped and shows from the side too
          for (const sd of 'LR') { const hb = B['hood' + i + sd]; if (hb) hb.position.set(0, -(P.hoodCup || 0) * hr * f, 0); }
        }
      }
      // head follows the first segment, with look and eat pitch
      _v1.set(xs[0] - xs[1], 0, zs[0] - zs[1]).normalize();
      const yaw = Math.atan2(_v1.x, _v1.z) * lerp(0.6, 1, sl) + S.look * (1 - S.rear * 0.6);
      const pitch = -S.lift * 4 / kH + S.eat * 0.35 + Math.sin(t * 13) * 0.03 * sstep(0.8, 0.95, S.eat) + sn + sick * 0.15 + sl * 0.12 + pitchUp;
      head.position.set(xs[0], ys[0], zs[0] + hOff);
      head.rotation.set(pitch, yaw, 0, 'YXZ');
      // tongue flicks every few seconds
      if (tongue) {
        const ft = fract(t / ((2.4 + R.rnd * 1.5) * (1 - 0.6 * hap)) + R.rnd);
        const flick = ft < 0.14 && sl < 0.5 ? Math.sin((ft / 0.14) * PI) : 0;
        const wig = Math.sin(t * 60) * 0.25 * flick, ts = tongue.userData.s || 1;
        tongue.visible = flick > 0.05;
        tongue.scale.set(ts, ts, ts * Math.max(0.01, flick));
        tongue.rotation.set(0.15 + wig, 0, 0);
      }
      const eo = eyeOpen(S, it, R.rnd);
      setEyes(R, eo);
    };
  }

  // ---------- asset builder (cached per species) ----------
  const cache = {};
  function featherTexture(fs, baby) {
    const [FW, FH] = fs.tex || [128, 256];
    const fcv = document.createElement('canvas'); fcv.width = FW; fcv.height = FH;
    const fctx = fcv.getContext('2d'), fimg = fctx.createImageData(FW, FH);
    const FC = { r: 0, g: 0, b: 0 };
    for (let yy = 0; yy < FH; yy++) for (let xx = 0; xx < FW; xx++) {
      FC.r = FC.g = FC.b = 0.5;
      (baby && fs.babyPaint ? fs.babyPaint : fs.paint)((xx + 0.5) / FW, (yy + 0.5) / FH, FC);
      const o = (yy * FW + xx) * 4;
      fimg.data[o] = clamp(FC.r * 255, 0, 255); fimg.data[o + 1] = clamp(FC.g * 255, 0, 255); fimg.data[o + 2] = clamp(FC.b * 255, 0, 255); fimg.data[o + 3] = 255;
    }
    fctx.putImageData(fimg, 0, 0);
    const ft = new THREE.CanvasTexture(fcv); ft.encoding = THREE.sRGBEncoding;
    return ft;
  }
  // detail uv for a loft: x around (whole number of tiles so the seam matches), y along the arc;
  // z = pattern kind + 4 * (8 * amount multiplier), so each part can have stronger or weaker detail
  function loftDuv(L, tile, flow, kind) {
    let cs = 0, n = 0;
    for (const r of L.rings) { if (Math.max(r.w, r.t, r.b) < 1e-4) continue; const h = (r.t + r.b) / 2; cs += TAU * Math.sqrt((r.w * r.w + h * h) / 2); n++; }
    const rep = Math.max(1, Math.round((n ? cs / n : tile) / tile)), out = new Array(L.uvu.length * 3);
    for (let v = 0; v < L.uvu.length; v++) { out[v * 3] = L.uvu[v] * rep; out[v * 3 + 1] = (L.arcs[v] / tile) * flow; out[v * 3 + 2] = kind; }
    return out;
  }
  // painted color at a point on the body (for eyelids): nearest loft vertex, same inputs as the atlas painter
  function paintAt(spec, lofts, p, baby) {
    let best = null, bd = 1e9;
    for (const o of lofts) {
      const L = o.L;
      for (let v = 0; v < L.pos.length / 3; v++) {
        const dx = L.pos[v * 3] - p.x, dy = L.pos[v * 3 + 1] - p.y, dz = L.pos[v * 3 + 2] - p.z, d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = [o, v]; }
      }
    }
    const C = { r: 0.5, g: 0.5, b: 0.5, ro: 0.8, me: 0, fl: 1 };
    if (!best) return new THREE.Color(0.3, 0.25, 0.2);
    const [o, v] = best, L = o.L, th = L.uvu[v] * TAU, r = L.rings[L.ringOf[v]];
    const P = { part: o.fp.name, x: L.pos[v * 3], y: L.pos[v * 3 + 1], z: L.pos[v * 3 + 2], nx: L.nrm[v * 3], ny: L.nrm[v * 3 + 1], nz: L.nrm[v * 3 + 2],
      u: L.uvu[v], v: L.arcs[v] / L.len, up: Math.cos(th), sd: Math.sin(th), arc: L.arcs[v], len: L.len, cx: Math.cos(th) * (r.w + r.t) * 0.5, cy: Math.sin(th) * (r.w + r.t) * 0.5, baby: !!baby };
    spec.paint(P, C);
    if (baby && spec.babyPaint) spec.babyPaint(P, C);
    const c = new THREE.Color(); c.r = s2l(clamp(C.r, 0, 1)); c.g = s2l(clamp(C.g, 0, 1)); c.b = s2l(clamp(C.b, 0, 1));
    return c;
  }
  // ---------- sculpted models ----------
  // A species can have a body sculpted in Blender (tools/blender) instead of its lofts: build.mjs embeds
  // game/models/<id>.json as window.AA_MODELS[id], with the mesh (quantized, skinned to the species' skeleton by
  // bone name) in base64 and color and normal maps as WebP data URIs. Everything else stays the same: the spec's
  // bones, animator, baby proportions (the per-vertex morph from the skin weights), eyes (placed by the model) and
  // the collar (a slice of the sculpted neck). Species without a model keep their procedural body.
  // round 11: the models load from files beside the page (build.mjs) and arrive through useModels() before the game
  // starts; with INLINE_MODELS they are in the page (window.AA_MODELS)
  let MODELS = {};
  const modelCache = {};
  const modelMaps = {}, mapLoads = [];
  let readyNow;
  // resolves once every model's maps are decoded (tools that render pictures of the animals wait for it)
  const allReady = new Promise((res) => { readyNow = res; });
  // round 14: on a phone or tablet the big color and normal maps (768 to 2048 across) are drawn down to 512, which
  // shows the same on a small screen and keeps memory low enough that iPhone Safari does not throw the page out
  // (it reloads a page that uses too much memory, which lands you back on the title screen). Only those two kinds:
  // they have no alpha, so a canvas copy keeps them exactly (a canvas would spoil maps that carry data in alpha).
  const SMALL_MAPS = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const MAP_MAX = 512;
  function shrink(img, k) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, s = MAP_MAX / Math.max(w, h);
    if (!SMALL_MAPS || s >= 1 || (k !== 'color' && k !== 'normal')) return img;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  function useModels(M) {
    MODELS = M || {};
    // round 14: a model's maps decode the first time that model is used (modelData), not all 70 at the start;
    // materials made before they arrive show a flat skin color and swap them in
    for (const id in MODELS) {
      const md = MODELS[id], mm = modelMaps[id] = { ready: 0, need: 0, waiters: [], tex: {}, started: false };
      mm.need = Object.keys(md.maps || {}).length;
      mm.start = () => {
        if (mm.started) return; mm.started = true;
        for (const k in md.maps || {}) {
          const img = new Image();
          mapLoads.push(new Promise((res) => {
            img.onload = () => {
              const t = new THREE.Texture(shrink(img, k));
              if (k === 'color' || k === 'hair' || k === 'babyColor' || (md.srgb && md.srgb.indexOf(k) >= 0)) t.encoding = THREE.sRGBEncoding;
              t.anisotropy = 4; t.needsUpdate = true;
              mm.tex[k] = t;
              if (++mm.ready === mm.need) for (const f of mm.waiters.splice(0)) f();
              res();
            };
            img.onerror = res;
          }));
          img.src = md.maps[k];
        }
      };
    }
    // round 7: a coat variant (md.base) borrows the maps it does not bring from the model it shares (normal, fur, hair)
    for (const id in MODELS) {
      const md = MODELS[id], bm = md.base ? modelMaps[md.base] : null, mm = modelMaps[id];
      if (!bm) continue;
      for (const k in MODELS[md.base].maps || {}) {
        if (md.maps && md.maps[k]) continue;
        mm.need++;
        const take = () => { mm.tex[k] = bm.tex[k]; if (++mm.ready === mm.need) for (const f of mm.waiters.splice(0)) f(); };
        if (bm.ready === bm.need) take(); else bm.waiters.push(take);
      }
      const own = mm.start;
      mm.start = () => { own(); bm.start(); };   // (round 14: a variant's maps need its base's too)
    }
  }
  // round 14: tools that render pictures of every animal (tools/assets.py) still get them all decoded, on asking
  let allStarted = false;
  function loadAll() {
    if (!allStarted) {
      allStarted = true;
      for (const id in modelMaps) modelMaps[id].start();
      Promise.all(mapLoads).then(() => readyNow());
    }
    return allReady;
  }
  // raw deflate (RFC 1951) decoder for format 2 model data, small and synchronous
  const INF = {
    lb: [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258],
    le: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0],
    db: [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577],
    de: [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13],
  };
  function inflateRaw(src, size) {
    const out = new Uint8Array(size);
    let ip = 0, bb = 0, bc = 0, op = 0, last = 0, fl = null, fd = null;
    const bits = (n) => { while (bc < n) { bb |= (src[ip++] | 0) << bc; bc += 8; } const v = bb & ((1 << n) - 1); bb >>>= n; bc -= n; return v; };
    const huff = (lens, n) => {
      const cnt = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
      for (let i = 0; i < n; i++) cnt[lens[i]]++;
      cnt[0] = 0;
      for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + cnt[i - 1];
      for (let i = 0; i < n; i++) if (lens[i]) sym[offs[lens[i]]++] = i;
      return { cnt, sym };
    };
    const dec = (h) => {
      let code = 0, first = 0, index = 0;
      for (let len = 1; len < 16; len++) { code |= bits(1); const c = h.cnt[len]; if (code - c < first) return h.sym[index + code - first]; index += c; first = (first + c) << 1; code <<= 1; }
      return 0;
    };
    while (!last) {
      last = bits(1);
      const type = bits(2);
      if (type === 0) {
        bb = 0; bc = 0;
        const len = src[ip] | (src[ip + 1] << 8); ip += 4;
        out.set(src.subarray(ip, ip + len), op); ip += len; op += len;
        continue;
      }
      let lh, dh;
      if (type === 1) {
        if (!fl) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288); fl = huff(l, 288); fd = huff(new Uint8Array(30).fill(5), 30); }
        lh = fl; dh = fd;
      } else {
        const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, ord = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15], cl = new Uint8Array(19);
        for (let i = 0; i < nc; i++) cl[ord[i]] = bits(3);
        const ch = huff(cl, 19), ll = new Uint8Array(nl + nd);
        for (let i = 0; i < nl + nd;) {
          const s = dec(ch);
          if (s < 16) ll[i++] = s;
          else { const v = s === 16 ? ll[i - 1] : 0; let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); while (r--) ll[i++] = v; }
        }
        lh = huff(ll.subarray(0, nl), nl); dh = huff(ll.subarray(nl), nd);
      }
      for (;;) {
        let s = dec(lh);
        if (s < 256) out[op++] = s;
        else if (s === 256) break;
        else { s -= 257; const len = INF.lb[s] + bits(INF.le[s]), ds = dec(dh), dist = INF.db[ds] + bits(INF.de[ds]); for (let k = 0; k < len; k++, op++) out[op] = out[op - dist]; }
      }
    }
    return out;
  }
  const octDec = (x, y, out, o) => {
    x /= 127; y /= 127;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
    const l = Math.hypot(x, y, z) || 1;
    out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
  };
  // format 2 (see tools/blender/modelpack.py): the stored +x half gets its mirror twins here (x negated, left and
  // right bones swapped, mirrored triangles with reversed winding); optional fur (comb direction and length per
  // vertex) and hair cards (never mirrored, with a baby offset per vertex)
  function unpackModel2(md, u8) {
    const raw = inflateRaw(u8, md.raw);
    let o = 0;
    const plane = (n) => { const a = raw.subarray(o, o + n); o += n; return a; };
    const unz = (v) => (v & 1 ? -((v + 1) >> 1) : v >> 1);
    // delta sums wrap around: 16 bit values (unsigned), bytes (signed)
    const d16 = (n) => { const lo = plane(n), hi = plane(n), out = new Int32Array(n); let acc = 0; for (let i = 0; i < n; i++) { acc = (acc + unz(lo[i] | (hi[i] << 8))) & 0xffff; out[i] = acc; } return out; };
    const d8 = (n) => { const a = plane(n), out = new Int32Array(n); let acc = 0; for (let i = 0; i < n; i++) { acc = (acc + unz(a[i])) & 0xff; out[i] = acc >= 128 ? acc - 256 : acc; } return out; };
    const tris = (n) => { const lo = plane(n), hi = plane(n), out = new Uint32Array(n); let hw = -1; for (let i = 0; i < n; i++) { const v = hw + 1 - unz(lo[i] | (hi[i] << 8)); out[i] = v; if (v > hw) hw = v; } return out; };
    const mb = md.bones.map((n, i) => { const m = n.endsWith('L') ? n.slice(0, -1) + 'R' : n.endsWith('R') ? n.slice(0, -1) + 'L' : n, k = md.bones.indexOf(m); return k >= 0 ? k : i; });
    const mesh = (n, nt, b, mirror) => {
      const qx = d16(n), qy = d16(n), qz = d16(n), qu = d16(n), qv = d16(n), ox = d8(n), oy = d8(n);
      const si = [plane(n), plane(n), plane(n), plane(n)], sw = [plane(n), plane(n), plane(n), plane(n)];
      return { n, nt, b, qx, qy, qz, qu, qv, ox, oy, si, sw, mirror };
    };
    const build = (m, twin, N) => {
      const pos = new Float64Array(N * 3), nrm = new Float64Array(N * 3), uv = new Float64Array(N * 2), si = new Uint8Array(N * 4), sw = new Uint8Array(N * 4), b = m.b;
      for (let i = 0; i < m.n; i++) {
        const x = ((m.qx[i] - 32768) / 32767) * b[3], y = b[1] + ((b[4] - b[1]) * m.qy[i]) / 65535, z = b[2] + ((b[5] - b[2]) * m.qz[i]) / 65535;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        uv[i * 2] = m.qu[i] / 65535; uv[i * 2 + 1] = m.qv[i] / 65535;
        octDec(m.ox[i], m.oy[i], nrm, i * 3);
        for (let k = 0; k < 4; k++) { si[i * 4 + k] = m.si[k][i]; sw[i * 4 + k] = m.sw[k][i]; }
        const j = twin ? twin[i] : i;
        if (j !== i) {
          pos[j * 3] = -x; pos[j * 3 + 1] = y; pos[j * 3 + 2] = z;
          uv[j * 2] = uv[i * 2]; uv[j * 2 + 1] = uv[i * 2 + 1];
          nrm[j * 3] = -nrm[i * 3]; nrm[j * 3 + 1] = nrm[i * 3 + 1]; nrm[j * 3 + 2] = nrm[i * 3 + 2];
          for (let k = 0; k < 4; k++) { si[j * 4 + k] = mb[m.si[k][i]]; sw[j * 4 + k] = m.sw[k][i]; }
        }
      }
      const weights = (v) => { const w = []; for (let k = 0; k < 4; k++) if (sw[v * 4 + k]) w.push([md.bones[si[v * 4 + k]], sw[v * 4 + k] / 255]); return w; };
      return { pos, nrm, uv, weights };
    };
    // body: mirror twins for the body vertices off the middle plane
    const m = mesh(md.nv, md.ntri, md.bbox, true), rg = plane(md.nv), t0 = tris(md.ntri * 3);
    const twin = new Int32Array(md.nv);
    let nt2 = 0;
    for (let i = 0; i < md.nv; i++) twin[i] = i < md.nbv && m.qx[i] !== 32768 ? md.nv + nt2++ : i;
    const N = md.nv + nt2, out = build(m, twin, N), nb = md.nbt * 3;
    const idx = new Uint32Array(md.ntri * 3 + nb);
    idx.set(t0.subarray(0, nb), 0);
    for (let i = 0; i < nb; i += 3) { idx[nb + i] = twin[t0[i]]; idx[nb + i + 1] = twin[t0[i + 2]]; idx[nb + i + 2] = twin[t0[i + 1]]; }
    idx.set(t0.subarray(nb), 2 * nb);
    const rgh = new Uint8Array(N);
    for (let i = 0; i < md.nv; i++) { rgh[i] = rg[i]; rgh[twin[i]] = rg[i]; }
    Object.assign(out, { idx, rgh });
    if (md.fur) {
      const fx = d8(md.nv), fy = d8(md.nv), fl = plane(md.nv), flow = new Float32Array(N * 3), flen = new Float32Array(N), tmp = [0, 0, 0];
      for (let i = 0; i < md.nv; i++) {
        octDec(fx[i], fy[i], tmp, 0);
        const j = twin[i];
        flow[i * 3] = tmp[0]; flow[i * 3 + 1] = tmp[1]; flow[i * 3 + 2] = tmp[2]; flen[i] = fl[i] / 255;
        flow[j * 3] = -tmp[0]; flow[j * 3 + 1] = tmp[1]; flow[j * 3 + 2] = tmp[2]; flen[j] = fl[i] / 255;
      }
      out.fur = { flow, flen };
    }
    if (md.cards) {
      const c = md.cards, cm = mesh(c.nv, c.ntri, c.bbox, false), by = [d16(c.nv), d16(c.nv), d16(c.nv)].map((a) => a.map((v) => (v >= 32768 ? v - 65536 : v)));
      const ct = tris(c.ntri * 3), co = build(cm, null, c.nv), bs = c.bscale;
      co.idx = ct;
      co.baby = (v) => [by[0][v] * bs, by[1][v] * bs, by[2][v] * bs];
      out.cards = co;
    }
    // optional: the baby's own shape change per vertex (as in format 1, square law), x negated on the mirror twins
    if (md.bdelta) {
      const q = [d8(md.nv), d8(md.nv), d8(md.nv)], bd = new Float64Array(N * 3), k = md.bdelta / 16129;
      for (let i = 0; i < md.nv; i++) {
        const j = twin[i], x = q[0][i] * Math.abs(q[0][i]) * k, y = q[1][i] * Math.abs(q[1][i]) * k, z = q[2][i] * Math.abs(q[2][i]) * k;
        bd[i * 3] = x; bd[i * 3 + 1] = y; bd[i * 3 + 2] = z;
        if (j !== i) { bd[j * 3] = -x; bd[j * 3 + 1] = y; bd[j * 3 + 2] = z; }
      }
      out.bdelta = bd;
    }
    return out;
  }
  function modelData(id) {
    if (modelCache[id] !== undefined) return modelCache[id];
    const md = MODELS[id];
    if (modelMaps[id]) modelMaps[id].start();   // round 14: its maps start decoding now
    let out = null;
    // round 7: a coat variant (md.base) shares that model's mesh, skin weights, fur and cards, and has its own maps,
    // eyes and settings (a black cat on the tabby's body)
    if (md && md.base) {
      const B = MODELS[md.base] ? modelData(md.base) : null;
      return (modelCache[id] = B ? Object.assign({}, B, { md: Object.assign({}, B.md, md), maps: modelMaps[id] }) : null);
    }
    if (md && md.v >= 2) {
      try {
        const bin = atob(md.data), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        out = Object.assign(unpackModel2(md, u8), { md, maps: modelMaps[id] });
      } catch (e) { out = null; }
    } else if (md) {
      try {
        const bin = atob(md.data), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const nv = md.nv, nt = md.ntri, b = md.bbox;
        let o = 0;
        const take = (T, n) => { const a = new T(u8.buffer, o, n); o += n * T.BYTES_PER_ELEMENT; return a; };
        const q = take(Uint16Array, nv * 3), quv = take(Uint16Array, nv * 2), idx = take(Uint16Array, nt * 3), oct = take(Int8Array, nv * 2);
        const si = take(Uint8Array, nv * 4), sw = take(Uint8Array, nv * 4), rgh = take(Uint8Array, nv);
        // optional: the baby's own shape change per vertex (adult space, i8 x3, square-law: d = s |s| md.bdelta meters with
        // s = q / 127, fine for the small offsets and still reaching the big ones), so a chick can be a round ball of
        // down rather than a shrunken hen; the bones' baby maps carry it like the rest of the morph
        const bdq = md.bdelta ? take(Int8Array, nv * 3) : null;
        const bdelta = bdq ? Array.from(bdq, (q) => (q * Math.abs(q) / 16129) * md.bdelta) : null;
        const pos = new Array(nv * 3), nrm = new Array(nv * 3), uv = new Array(nv * 2);
        for (let i = 0; i < nv; i++) {
          for (let k = 0; k < 3; k++) pos[i * 3 + k] = b[k] + ((b[k + 3] - b[k]) * q[i * 3 + k]) / 65535;
          uv[i * 2] = quv[i * 2] / 65535; uv[i * 2 + 1] = quv[i * 2 + 1] / 65535;
          // octahedral normal
          let x = oct[i * 2] / 127, y = oct[i * 2 + 1] / 127;
          const z = 1 - Math.abs(x) - Math.abs(y);
          if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
          const l = Math.hypot(x, y, z) || 1;
          nrm[i * 3] = x / l; nrm[i * 3 + 1] = y / l; nrm[i * 3 + 2] = z / l;
        }
        const weights = (v) => { const w = []; for (let k = 0; k < 4; k++) if (sw[v * 4 + k]) w.push([md.bones[si[v * 4 + k]], sw[v * 4 + k] / 255]); return w; };
        out = { md, pos, nrm, uv, idx: Array.from(idx), weights, rgh, bdelta, maps: modelMaps[id] };
      } catch (e) { out = null; }
    }
    return (modelCache[id] = out);
  }
  // model skin: color and normal maps, roughness per vertex, a soft warm rim like light through skin
  function aaModelCompile(sh) {
    Object.assign(sh.uniforms, this.userData.aa);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rgh;\nvarying float vRgh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRgh = rgh;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRgh;\nuniform vec3 aaRimC;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vRgh;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float aaRim = pow(1.0 - saturate(dot(normal, geometry.viewDir)), 3.0);
  reflectedLight.directDiffuse *= vec3(1.0) + aaRimC * aaRim; reflectedLight.indirectDiffuse *= vec3(1.0) + aaRimC * aaRim;
}`);
    // round 7: md.sides (see modelMaterial): the color map holds both sides of the body; the half by the side of the
    // vertex in the rest pose, sampled with the derivatives of the whole layout so the middle line shows no seam
    if (this.defines && this.defines.AA_SIDES !== undefined) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSideX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSideX = position.x;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSideX;\nuniform sampler2D aaSideMap;')
        .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_UV
  {
    vec2 aaSu = vec2(vUv.x * 0.5 + (vSideX < 0.0 ? 0.5 : 0.0), vUv.y);
  #if __VERSION__ >= 300
    diffuseColor *= textureGrad(aaSideMap, aaSu, dFdx(vUv) * vec2(0.5, 1.0), dFdy(vUv) * vec2(0.5, 1.0));
  #else
    diffuseColor *= texture2D(aaSideMap, aaSu);
  #endif
  }
#endif`);
    }
    liftPatch(sh);   // (round 16: the realism lift, on with the AA_LIFT define)
  }
  function modelMaterial(M, baby) {
    const md = M.md, tint = (baby ? md.babyTint : md.tint) || [1, 1, 1], rim = md.rim || [0.25, 0.1, 0.08];
    // (md.roughK: round 7, a glossier coat on a shared body, such as a black cat's sheen)
    // (round 17: md.metal, a metal body: the robot eagle's; 0 for every other sculpt)
    const m = new THREE.MeshStandardMaterial({ roughness: md.roughK || 1, metalness: md.metal || 0 });
    m.userData.aa = { aaRimC: { value: new THREE.Vector3().fromArray(rim) } };
    m.onBeforeCompile = aaModelCompile;
    const mm = M.maps, flat = linColor(md.flat || 0xe0b0a0);
    // babies can have their own maps (birds: down instead of feathers; a fox kit's gray-brown fuzz)
    let apply = () => { m.map = (baby && mm.tex.babyColor) || mm.tex.color || null; m.normalMap = (baby && mm.tex.babyNormal) || mm.tex.normal || null; m.color.setRGB(tint[0], tint[1], tint[2]); m.needsUpdate = true; };
    // round 7: md.sides: the color map holds the +x side in its left half and the -x side in its right half (a coat
    // that differs from side to side, such as a calico's patches; the mesh shares one layout for both sides)
    if (md.sides) { const a0 = apply; apply = () => { a0(); m.userData.aa.aaSideMap = { value: m.map }; m.map = null; m.defines = Object.assign(m.defines || {}, { AA_SIDES: '' }); }; }
    if (mm && mm.ready === mm.need) apply();
    else { m.color.copy(flat); if (mm) mm.waiters.push(apply); }
    return m;
  }
  // hair cards: the strand texture with alpha (tested, and turned into coverage where the canvas has MSAA), both sides
  function cardMaterial(M, baby) {
    const md = M.md, c = md.cards, tint = (baby ? md.babyTint : md.tint) || [1, 1, 1];
    const m = new THREE.MeshStandardMaterial({ roughness: c.rough || 0.55, metalness: 0, side: THREE.DoubleSide, alphaTest: c.alpha || 0.3 });
    m.alphaToCoverage = true;
    // babies can have their own strand texture (a hoglet's soft pale spines)
    const mm = M.maps, apply = () => { m.map = (baby && mm.tex.babyHair) || mm.tex.hair || null; m.color.setRGB(tint[0], tint[1], tint[2]); m.visible = !!m.map; m.needsUpdate = true; };
    if (mm && mm.ready === mm.need) apply();
    else { m.visible = false; if (mm) mm.waiters.push(apply); }
    return m;
  }
  // eyelashes along the upper lid, in the eye's frame (x side, y gaze, z up; meters). The lid line follows the eye
  // shader's lid (lid: [upper, lower, curve] on the unit eye ball); the lashes sit a little in front of the ball.
  function lashGeo(e) {
    const L = e.lash, r = e.r, n = L.n, pos = [], nrm = [], idx = [], col = [], lk = e.lid, c = hex(L.col || 0xf2ebe0);
    for (let i = 0; i < n; i++) {
      const xu = lerp(-0.62, 0.7, (i + 0.5) / n + (hash3(i, 3, 9) - 0.5) * 0.06), zu = lk[0] - lk[2] * xu * xu + 0.03;
      const R = r * 1.12, x = xu * r, z = zu * r, y = Math.sqrt(Math.max(0, R * R - x * x - z * z));
      const len = L.len * (0.55 + 0.45 * Math.cos(xu * 1.6)) * (0.85 + 0.3 * hash3(i, 5, 9));
      const b = pos.length / 3;
      // three segments: out along the gaze from the lid edge, then curling up, each a little different
      const tw = (hash3(i, 7, 9) - 0.5) * 0.5, up = 0.35 + 0.3 * hash3(i, 8, 9);
      for (let s = 0; s <= 3; s++) {
        const t = s / 3, w = 0.00032 * (1 - 0.8 * t);
        const px = x + (xu * 0.35 + tw) * len * t, py = y + len * (0.85 * t - 0.25 * t * t), pz = z + len * (0.1 * t + up * t * t);
        pos.push(px - w, py, pz, px + w, py, pz);
        nrm.push(0, 0.3, 0.95, 0, 0.3, 0.95);
        for (let k = 0; k < 2; k++) col.push(s2l(c[0]), s2l(c[1]), s2l(c[2]));
        if (s < 3) { const a = b + s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }
  let lashMat = null;

  // (round 12: mid is the sculpt to use, the species' own or a boy's or girl's own sculpt of it, game/models/<id><m|f>.json;
  // each gets its own cached assets on the species' skeleton)
  function getAssets(id, mid = id) {
    if (cache[mid]) return cache[mid];
    const spec = SPEC[id]();
    const M = modelData(mid);
    if (M) {
      // the sculpt places the eyes and the mouth; no loft parts, accents or fur shells
      const e = M.md.eye;
      spec.eyes = [Object.assign({ bone: 'head' }, e)];
      if (M.md.mouth) spec.mouth = M.md.mouth;
      spec.accent = null; spec.shell = null;
      // (round 17: a sculpted species can keep parts its sculpt cannot have, modelAccent: the stegosaurus's plates, which
      // alternate left and right, while a sculpt is one mirrored half; no other species has one)
      if (spec.modelAccent) spec.accent = spec.modelAccent(M.md);
      // a sculpted coat (FUR in the species' Blender file): fur shells over the model, set up by the model
      if (M.fur && M.md.fur) spec.shell = Object.assign({ model: true, n: 4, n1: 0, lean: 1, babyLen: 1.5 }, M.md.fur);
      // settings that differ for the sculpted body (a bird's folded wing resting on the sculpted back, baby proportions);
      // (round 12: modelSpec can also be a function of the model's json, for a boy's or girl's own sculpt: the rooster)
      const ms = typeof spec.modelSpec === 'function' ? spec.modelSpec(M.md) : spec.modelSpec;
      if (ms) for (const k in ms) Object.assign(spec[k] || (spec[k] = {}), ms[k]);
    }
    // bones (expand mirrored)
    const defs = [];
    for (const b of spec.bones) {
      defs.push({ name: b[0], parent: b[1], p: new THREE.Vector3(b[2], b[3], b[4]) });
      if (b[5]) defs.push({ name: b[0].slice(0, -1) + 'R', parent: b[1] && b[1].endsWith('L') ? b[1].slice(0, -1) + 'R' : b[1], p: new THREE.Vector3(-b[2], b[3], b[4]) });
    }
    if (spec.extraBones) for (const b of spec.extraBones(defs)) defs.push(b);
    // collar tag bone (always there, so any rig can wear a collar later)
    const cplan = M ? collarPlanMesh(spec, id, defs, M) : collarPlan(spec, id, defs);
    if (cplan) defs.push({ name: 'ctag', parent: cplan.parent, p: cplan.hang.clone() });
    const boneIndex = {}, rest = {};
    defs.forEach((d, i) => { boneIndex[d.name] = i; rest[d.name] = d.p; });
    const ag = babyMaps(spec, defs, rest, boneIndex);
    ag.fluff = ag.B.fluff || 0;
    if (cplan && !cplan.mesh) collarBaby(ag, cplan);
    // fur parts
    const furBatch = newBatch(ag), lofts = [];
    for (const fp of M ? [] : spec.fur || []) {
      const L = buildLoft(fp);
      const ringW = fp.bones.length > 1 ? skinLoft(L, fp.bones, rest, fp.blend || 0.03) : null;
      L.weights = (v) => (ringW ? ringW[L.ringOf[v]] : [[fp.bones[0], 1]]);
      lofts.push({ fp, L });
    }
    // atlas bands
    const TW = spec.texW || (spec.tex || [256])[0], TH = (spec.tex || [256, 256])[1];
    const tot = lofts.reduce((s, o) => s + o.L.len * (o.fp.texScale || 1), 0);
    let y = 0;
    const bands = lofts.map((o, i) => {
      let h = Math.max(10, Math.floor(((o.L.len * (o.fp.texScale || 1)) / tot) * TH));
      if (i === lofts.length - 1) h = TH - y;
      const bd = { name: o.fp.name, loft: o.L, y0: y, y1: Math.min(TH, y + h), fl: o.fp.fl };
      y += h;
      return bd;
    });
    const det = detailOf(spec), orm = !!(spec.orm || spec.shell);
    lofts.forEach((o, i) => {
      const bd = bands[i], inner = bd.y1 - bd.y0 - 2 * PAD;
      const uvFn = (v) => [o.L.uvu[v], 1 - (bd.y0 + PAD + (o.L.arcs[v] / o.L.len) * inner) / TH];
      const kind = o.fp.dkind || det.kind;
      const duv = loftDuv(o.L, det.tile * (o.fp.dtile || 1), o.fp.flow || (kind === 'feather' ? -1 : 1), DETAIL_KIND[kind] + 4 * Math.round(8 * clamp(o.fp.damt == null ? 1 : o.fp.damt, 0, 3)));
      const part = { name: o.fp.name, pos: o.L.pos, nrm: o.L.nrm, idx: o.L.idx, duv, weights: o.L.weights, fluff: o.fp.fluff === false ? false : undefined };
      pushPart(furBatch, part, boneIndex, uvFn, null, false);
      if (o.fp.mirror) pushPart(furBatch, part, boneIndex, uvFn, null, true);
    });
    if (M) {
      pushPart(furBatch, { name: 'model', pos: M.pos, nrm: M.nrm, idx: M.idx, weights: M.weights, bdelta: M.bdelta }, boneIndex, (v) => [M.uv[v * 2], M.uv[v * 2 + 1]], null, false);
      if (cplan) collarBabyMesh(ag, cplan, furBatch);
    }
    const makeFurMat = (baby) => {
      const pf = baby && spec.babyPaint ? (P, C) => { spec.paint(P, C); spec.babyPaint(P, C); } : spec.paint;
      const atlas = paintAtlas(TW, TH, bands, pf, orm, spec.rough || 0.85, baby);
      const m = furMaterial(atlas.tex, atlas.orm, spec.rough || 0.85, det, false);
      // chicks and ducklings are covered in down, not feathers
      if (baby && spec.feathers) { m.userData.aa.aaKO.value = 0; m.userData.aa.aaK.value.set(0.22, det.tile * 0.012, 0.35); }
      return m;
    };
    let geos;
    if (M) {
      const g = batchGeometry(furBatch, false);
      g.deleteAttribute('duv');
      g.setAttribute('rgh', new THREE.BufferAttribute(new Uint8Array(M.rgh), 1, true));
      geos = [{ geo: g, mat: modelMaterial(M, false), babyMat: () => modelMaterial(M, true), fur: true, model: true }];
      // hair cards (manes, tails): their own mesh and strand texture, skinned like the body
      if (M.cards) {
        const cb = newBatch(ag), C = M.cards;
        pushPart(cb, { name: 'cards', pos: C.pos, nrm: C.nrm, idx: C.idx, weights: C.weights, fluff: false, babyAdd: C.baby }, boneIndex, (v) => [C.uv[v * 2], C.uv[v * 2 + 1]], null, false);
        const cg = batchGeometry(cb, false);
        cg.deleteAttribute('duv');
        geos.push({ geo: cg, mat: cardMaterial(M, false), babyMat: () => cardMaterial(M, true), cards: true });
      }
    } else geos = [{ geo: batchGeometry(furBatch, false), mat: makeFurMat(false), babyMat: spec.babyPaint ? () => makeFurMat(true) : null, fur: true }];
    // accent parts (vertex colored)
    if (spec.accent && spec.accent.length) {
      const ab = newBatch(ag), abBaby = spec.accent.some((a) => a.babyCol != null) ? [] : null;
      for (const a of spec.accent) {
        let part;
        if (a.kind === 'sphere') part = spherePart(a.c, a.r, a.ws || 10, a.hs || 8, ...(a.s || [1, 1, 1]));
        else if (a.kind === 'tube') part = tubePart(a.pts, a.radii, a.segs || 6, a.capEnd !== false);
        else if (a.kind === 'fan') part = fanPart(a.c, a.outline, a.thick || 0.003, a.n);
        else if (a.kind === 'loft') { const L = buildLoft(a); part = { pos: L.pos, nrm: L.nrm, idx: L.idx }; }
        else if (a.kind === 'raw') part = a.make();
        const col = a.colFn ? (v, x, yy, z) => a.colFn(x, yy, z) : a.vcol ? (v) => a.vcol(v) : () => hex(a.col);
        part.weights = a.weights || (() => [[a.bone, 1]]);
        part.fluff = false;
        const n0 = ab.col.length;
        pushPart(ab, part, boneIndex, null, col, false);
        if (a.mirror) pushPart(ab, part, boneIndex, null, col, true);
        if (abBaby) { const bc = a.babyCol != null ? hex(a.babyCol) : null; for (let i = n0; i < ab.col.length; i += 3) abBaby.push(bc ? s2l(bc[0]) : ab.col[i], bc ? s2l(bc[1]) : ab.col[i + 1], bc ? s2l(bc[2]) : ab.col[i + 2]); }
      }
      const geo = batchGeometry(ab, true);
      // baby accent colors (beaks, legs) live in a second color set swapped in with the baby material
      if (abBaby) geo.userData.babyColor = new THREE.Float32BufferAttribute(abBaby, 3);
      geos.push({ geo, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: spec.accentRough || 0.5, metalness: 0 }), accent: true });
    }
    // feathers (birds)
    if (spec.feathers) {
      const fb = newBatch(ag);
      // a sculpted bird brings a feather atlas (real outlines in its alpha, vanes, shafts, a normal map): its blades
      // are plain rectangles cut to the feather by the atlas. The spec gets the model's json to pick its blade set.
      const fa = M && M.md.feathers ? M : null;
      const fs = spec.feathers(rest, fa ? M.md : null);
      for (const f of fs.list) {
        const bl = fa ? featherBladeCut(f.len, f.wid, f.curl || 0, f.camber, f.arc) : featherBlade(f.len, f.wid, f.curl || 0, f.tip == null ? 0.35 : f.tip, f.rootW);
        // transform blade: rotate about Y by yaw, X by roll (twist), then translate to base (rest root space)
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.roll || 0, f.yaw, f.pitch || 0, 'YZX'));
        const pos = [], nrm = [];
        for (let i = 0; i < bl.pos.length; i += 3) {
          _v1.set(bl.pos[i], bl.pos[i + 1], bl.pos[i + 2]).applyQuaternion(q).add(_v2.fromArray(f.base));
          pos.push(_v1.x, _v1.y, _v1.z);
          _v1.set(bl.nrm[i], bl.nrm[i + 1], bl.nrm[i + 2]).applyQuaternion(q);
          nrm.push(_v1.x, _v1.y, _v1.z);
        }
        const uvFn = (v) => [f.cell[0] + bl.uv[v * 2] * f.cell[2], 1 - (f.cell[1] + bl.uv[v * 2 + 1] * f.cell[3])];
        const part = { pos, nrm, idx: bl.idx, weights: () => [[f.bone, 1]], fluff: false };
        pushPart(fb, part, boneIndex, uvFn, null, false);
        if (f.mirror) pushPart(fb, part, boneIndex, uvFn, null, true);
      }
      const fmat = fa ? (baby) => featherModelMaterial(fa, fs, baby) : (baby) => new THREE.MeshStandardMaterial({ map: featherTexture(fs, baby), roughness: fs.rough || 0.8, metalness: 0, side: THREE.DoubleSide });
      // (round 17: a bird with no feather blades at all, the kiwi, gets no feather mesh and no feather texture)
      if (fs.list.length) geos.push({ geo: batchGeometry(fb, false), mat: fmat(false), babyMat: fs.babyPaint || fa ? () => fmat(true) : null });
    }
    // eyes
    const eyeDefs = [];
    for (const e of spec.eyes || []) {
      eyeDefs.push(e);
      eyeDefs.push(Object.assign({}, e, { p: [-e.p[0], e.p[1], e.p[2]], dir: [-e.dir[0], e.dir[1], e.dir[2]], bone: mirrorBoneName(e.bone, boneIndex) }));
    }
    const A = { id, spec, defs, boneIndex, rest, geos, eyeDefs, det, furParts: furBatch.parts, extras: spec.extras ? spec.extras(rest) : [], cplan, ag, M };
    // round 16: the realism lift on every material of the animal (but the monarch's): the coat by its detail kind, hair
    // cards as fur, feather blades as feathers, beaks, horns, tusks and tongues as skin; baby materials when made
    A.lift = !LIFT_SKIP[id];
    if (A.lift) {
      for (const g of geos) {
        // (round 17: a metal sculpt, the robot eagle, lights its body and feather plates as metal)
        const k = g.cards ? 'fur' : g.accent ? 'skin' : M && M.md.metal && !g.accent ? 'metal' : g.fur ? det.kind : 'feather';
        liftMat(g.mat, k);
        if (g.babyMat) { const bm = g.babyMat; g.babyMat = () => liftMat(bm(), k); }
      }
      for (const x of A.extras) liftMat(x.mat, 'skin');
    }
    // eyelid colors (adult, baby): the painted coat right at the eye, unless the spec names one
    if (spec.eyes && spec.eyes[0]) {
      const e = spec.eyes[0], ep = new THREE.Vector3().fromArray(e.p).addScaledVector(new THREE.Vector3().fromArray(e.dir).normalize(), e.r * 1.2);
      A.lidCol = e.lidCol != null ? [linColor(e.lidCol), linColor(e.babyLidCol != null ? e.babyLidCol : e.lidCol)] : [paintAt(spec, lofts, ep, false), paintAt(spec, lofts, ep, true)];
    }
    // belly contact point under the hips (for lying down and climbing), from the body loft
    if (M && M.md.belly) A.belly = new THREE.Vector3().fromArray(M.md.belly);
    else if (lofts.length && rest.hips) {
      const L = lofts[0].L, hp = rest.hips;
      let best = null, bd = 1e9;
      for (const r of L.rings) { const d = Math.abs(r.C.z - hp.z); if (d < bd && r.b > 1e-4) { bd = d; best = r; } }
      A.belly = best ? best.C.clone().addScaledVector(best.N, -best.b) : new THREE.Vector3(0, 0, 0);
    } else A.belly = new THREE.Vector3(0, 0, 0);
    // age data: adult and baby local bone positions, eye and mouth placement
    const mp = ag.byName, B = ag.B;
    const local = (nm, which) => { const d = defs[boneIndex[nm]], m = mp[nm]; const p = which ? m.c1.clone() : m.c0.clone(); if (d.parent) p.sub(which ? mp[d.parent].c1 : mp[d.parent].c0); return p; };
    const mapPt = (bone, p) => babyApply(mp[bone], new THREE.Vector3().fromArray(p), new THREE.Vector3());
    A.age = {
      B,
      local0: defs.map((d) => local(d.name, 0)), local1: defs.map((d) => local(d.name, 1)),
      rest1: Object.fromEntries(defs.map((d) => [d.name, mp[d.name].c1.clone()])),
      eyes: eyeDefs.map((e) => ({ p0: new THREE.Vector3().fromArray(e.p).sub(rest[e.bone]), p1: mapPt(e.bone, e.p).sub(mp[e.bone].c1), s1: (mp[e.bone].role === 'head' ? B.head : 1) * B.eye })),
      mouth0: new THREE.Vector3().fromArray(spec.mouth).sub(rest[spec.mouthBone || 'head']),
      mouth1: mapPt(spec.mouthBone || 'head', spec.mouth).sub(mp[spec.mouthBone || 'head'].c1),
      extras: A.extras.map((x) => (x.at ? { p0: new THREE.Vector3().fromArray(x.at).sub(rest[x.bone]), p1: mapPt(x.bone, x.at).sub(mp[x.bone].c1), s1: mp[x.bone].role === 'head' ? B.head : 1 } : null)),
      // (round 7: a model can grow its horns with its own baby offsets instead, the rhino's nubs: baby.hornMorph)
      horns: B.hornMorph ? [] : defs.filter((d) => mp[d.name].role === 'horn').map((d) => d.name),
      belly1: rest.hips ? babyApply(mp.hips, A.belly, new THREE.Vector3()) : A.belly.clone(),
      drop: rest.hips ? Math.max(0, rest.hips.y - mp.hips.c1.y) : 0,
      babyMats: null,
    };
    A.eat0 = computeEat(A, rest, 0);
    A.mid = mid;
    cache[mid] = A;
    return A;
  }
  // eat / drink neck poses for a given rest skeleton (adult once per species, babies when their age is set)
  function computeEat(A, rest, ageDrop) {
    const spec = A.spec, an = spec.anim, o = {}, fd = (an.floatDepth || 0) - (an.floatDepth ? ageDrop : 0);
    if (!an || !an.neck) return o;
    const piv = an.neck.map((n) => rest[n].toArray());
    const m = A.age ? babyApplyAge(A, rest, spec.mouthBone || 'head', spec.mouth) : spec.mouth;
    const pre = an.eatPitch ? [rest[an.bodyBone || 'hips'].toArray(), an.eatPitch, an.eatDrop || 0] : null;
    o.eatA = solveDown(piv, m, an.neckDist, an.eatY == null ? 0.03 : an.eatY, an.eatMax || 2.4, pre);
    o.drinkA = solveDown(piv, m, an.neckDist, fd + 0.01, an.eatMax || 2.4, null);
    if (an.eatElev) o.eatPose = solveElev(piv, m, an.eatElev, an.eatY == null ? 0.03 : an.eatY, [rest.hips.toArray(), an.eatPitch || 0, an.eatDrop || 0, rest.chest ? rest.chest.toArray() : null, an.chestEat || 0]);
    if (an.drinkElev) o.drinkPose = solveElev(piv, m, an.drinkElev, fd + 0.01, null);
    return o;
  }
  // mouth position (root space) for a rig whose rest skeleton is 'rest' (lerped between adult and baby)
  function babyApplyAge(A, rest, bone, p) {
    const r0 = A.rest[bone], r1 = A.age.rest1[bone], d = r1.distanceTo(r0), t = d > 1e-9 ? clamp(rest[bone].distanceTo(r0) / d, 0, 1) : 0;
    const m0 = A.age.mouth0, m1 = A.age.mouth1;
    return [rest[bone].x + lerp(m0.x, m1.x, t), rest[bone].y + lerp(m0.y, m1.y, t), rest[bone].z + lerp(m0.z, m1.z, t)];
  }
  function mirrorBoneName(nm, boneIndex) { if (nm.endsWith('L')) { const r = nm.slice(0, -1) + 'R'; if (boneIndex[r] !== undefined) return r; } return nm; }

  // ---------- eyes ----------
  const eyeGeo = new THREE.SphereGeometry(1, 16, 12);
  const eyeTexs = {};
  // iris texture on the eye sphere (the iris is centered on the sphere's +Y pole, which eyeBasis turns to the gaze).
  // Every species gets an iris now: dark-eyed mammals get a deep brown one with a pupil, so the eye reads wet and alive.
  function eyeTexture(e) {
    const iris = e.iris || e.col || 0x2a1a10;
    const key = [iris, e.pupil || '', e.irisR || 0, e.pupilR || 0, e.sclera || 0, e.rim || 0].join(',') + (e.irisNet ? ',net' + e.irisNet : '');
    if (eyeTexs[key]) return eyeTexs[key];
    // irisNet (frogs): a fine dark network over the iris instead of radial fibers, on a finer texture
    const net = e.irisNet || 0, W = net ? 256 : 128, H = net ? 128 : 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const ir = hex(iris), dark = hex(0x050403), rim = hex(e.rim || 0x140d08), scl = e.sclera ? hex(e.sclera) : mixc(rim, ir, 0.25);
    const irisA = (e.irisR || 0.8) * 0.5 * PI, pa = irisA * (e.pupilR || 0.45);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const th = ((y + 0.5) / H) * PI, ph = ((x + 0.5) / W) * TAU;
      const px = th * Math.cos(ph), py = th * Math.sin(ph);
      let inP;
      if (e.pupil === 'v') inP = Math.pow(px / (pa * 0.32), 2) + Math.pow(py / (pa * 1.15), 2);
      else if (e.pupil === 'h') inP = Math.pow(Math.abs(px) / (pa * 1.35), 4) + Math.pow(Math.abs(py) / (pa * 0.5), 4);
      else inP = (th / pa) * (th / pa);
      let c;
      if (th < irisA) {
        const f = th / irisA;
        // radial fibers, a darker collar near the pupil and a dark limbal ring
        const fib = noise(Math.cos(ph) * 9 + 3, Math.sin(ph) * 9, f * 2.5) * 0.6 + noise(Math.cos(ph) * 22, Math.sin(ph) * 22, f * 6) * 0.4;
        let k = (0.62 + 0.55 * fib) * (1 - 0.3 * sstep(0.55, 1, f)) * (1 + 0.25 * sstep(0.2, 0.0, Math.abs(f - 0.62)));
        if (net) {
          const n1 = noise(px * 11 + 3.1, py * 11 + 1.7, 5.5), n2 = noise(px * 26 + 8.3, py * 26 + 2.9, 7.5), n3 = noise(px * 4 + 1.3, py * 4 + 6.1, 2.5);
          const r1 = 1 - Math.abs(2 * n1 - 1), r2 = 1 - Math.abs(2 * n2 - 1);
          k = (0.8 + 0.35 * n3) * (1 - net * (0.5 * sstep(0.86, 0.975, r1) + 0.32 * sstep(0.87, 0.975, r2))) * (1 - 0.35 * sstep(0.6, 1, f)) * (1 + 0.2 * sstep(0.25, 0.0, Math.abs(f - 0.45)));
        }
        c = [ir[0] * k, ir[1] * k, ir[2] * k];
        c = mixc(c, rim, sstep(0.82, 1.0, f) * 0.85);
        c = mixc(c, dark, sstep(1.25, 1.0, Math.sqrt(inP)) * 0.35);
        if (inP < 1) c = dark;
      } else c = mixc(scl, rim, sstep(irisA + 0.25, irisA, th) * 0.6);
      const o = (y * W + x) * 4; d[o] = c[0] * 255; d[o + 1] = c[1] * 255; d[o + 2] = c[2] * 255; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
    eyeTexs[key] = t;
    return t;
  }
  // eye shader: a sky catchlight fixed in view space (wet look), and eyelids drawn on the eye ball itself:
  // above the upper lid edge and below the lower one the ball takes the lid (skin) color, with a dark lid margin.
  // round 16 (the realism lift, AA_LIFT; every eye but the monarch's): the iris lies a little under a clear dome, so
  // seen from the side it shifts as it does under a real cornea (sampled again through the dome, aaIris: depth and the
  // iris edge); the ball darkens just under the upper lid (the lid's shadow), and the cornea reflects the sky and the
  // horizon (setSky), except where the lids cover it
  function aaEyeCompile(sh) {
    Object.assign(sh.uniforms, this.userData.aa);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEyeP;\n#ifdef AA_LIFT\nvarying vec3 vEyeV;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeP = position;')
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef AA_LIFT
  { vec3 aaVd = -mvPosition.xyz; vEyeV = vec3(dot(normalMatrix[0], aaVd), dot(normalMatrix[1], aaVd), dot(normalMatrix[2], aaVd)); }
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEyeP;\nuniform vec3 aaLid;\nuniform vec2 aaOpen;\nuniform vec3 aaLidK;\n#ifdef AA_LIFT\nvarying vec3 vEyeV;\nuniform vec2 aaIris;\n#endif')
      .replace('#include <map_fragment>', `#if defined(AA_LIFT) && defined(USE_MAP) && __VERSION__ >= 300
  {
    vec3 aaP = normalize(vEyeP), aaV = normalize(vEyeV);
    vec3 aaQ = normalize(aaP - aaV * aaIris.x * smoothstep(aaIris.y - 0.15, aaIris.y + 0.25, aaP.y) / max(dot(aaP, aaV), 0.4));
    vec2 aaUv = vec2(fract(atan(aaQ.z, -aaQ.x) / 6.2831853), 1.0 - acos(clamp(aaQ.y, -1.0, 1.0)) / 3.1415927);
    diffuseColor *= textureGrad(map, aaUv, dFdx(vUv), dFdy(vUv));
  }
#else
#include <map_fragment>
#endif
  float aaSd = vEyeP.x, aaUp = vEyeP.z;
  float aaEU = mix(aaLidK.y + 0.04, aaLidK.x, aaOpen.x) - aaLidK.z * aaSd * aaSd;
  float aaEL = mix(aaLidK.x - 0.04, aaLidK.y, aaOpen.y) + aaLidK.z * 0.6 * aaSd * aaSd;
  float aaLidF = max(smoothstep(aaEU - 0.015, aaEU + 0.015, aaUp), smoothstep(aaEL + 0.015, aaEL - 0.015, aaUp));
  float aaM = max(1.0 - smoothstep(0.0, 0.06, abs(aaUp - aaEU)), 1.0 - smoothstep(0.0, 0.045, abs(aaUp - aaEL)));
  diffuseColor.rgb = mix(diffuseColor.rgb, aaLid, aaLidF) * (1.0 - 0.55 * aaM);
#ifdef AA_LIFT
  float aaSh = 1.0 - 0.4 * smoothstep(0.26, 0.0, aaEU - aaUp) * (1.0 - aaLidF);
  diffuseColor.rgb *= aaSh;
#endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.75, aaLidF);')
      // (round 17: AA_GLOW, a glowing eye: the lids cover its light)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef AA_GLOW\n  totalEmissiveRadiance *= 1.0 - aaLidF;\n#endif')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float aaC = pow(saturate(dot(normal, normalize(vec3(-0.42, 0.55, 0.72)))), 160.0) + 0.5 * pow(saturate(dot(normal, normalize(vec3(0.38, 0.12, 0.92)))), 700.0);
  reflectedLight.indirectSpecular += aaC * (1.0 - aaLidF) * (irradiance * RECIPROCAL_PI * 2.4 + 0.04);
#ifdef AA_LIFT
  {
    vec3 aaR = inverseTransformDirection(reflect(-geometry.viewDir, normal), viewMatrix);
    float aaF = 0.04 + 0.96 * pow(1.0 - saturate(dot(normal, geometry.viewDir)), 5.0);
    reflectedLight.indirectSpecular += aaSkyRad(aaR, 0.06) * aaF * aaSh * (1.0 - aaLidF);
  }
#endif
}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + LIFT_PARS);
  }
  function eyeMaterial(A) {
    const e = A.spec.eyes[0];
    const m = new THREE.MeshStandardMaterial({ map: eyeTexture(e), roughness: 0.06, metalness: 0 });
    // round 17: e.glow (the robot eagle's green eyes; no other eye has it): the iris lights itself, day and night, except
    // where the lids cover it (AA_GLOW in aaEyeCompile)
    if (e.glow) { m.emissive = new THREE.Color(e.glow).convertSRGBToLinear(); m.emissiveMap = m.map; m.emissiveIntensity = 1.6; m.defines = Object.assign(m.defines || {}, { AA_GLOW: '' }); }
    const lk = e.lid || (A.spec.feathers ? [0.62, -0.62, 0.15] : [0.7, -0.72, 0.2]);
    m.userData.aa = { aaLid: { value: A.lidCol[0].clone() }, aaOpen: { value: new THREE.Vector2(1, 1) }, aaLidK: { value: new THREE.Vector3().fromArray(lk) } };
    m.onBeforeCompile = aaEyeCompile;
    // (round 16: the lift; the eye's own sky reflection and the lid shadow come with it; sun shine and wrap as they were)
    if (A.lift) {
      liftMat(m, 'skin');
      m.userData.aa.aaLiftK.value.set(0, 1, 0);
      m.userData.aa.aaIris = { value: new THREE.Vector2(e.irisDepth == null ? 0.09 : e.irisDepth, Math.cos((e.irisR || 0.8) * 0.5 * PI)) };
    }
    return m;
  }
  // open: 0 closed .. 1 open. Birds blink with the lower lid, mammals and reptiles with the upper.
  function setEyes(R, open) {
    if (!R.eyeMat) return;
    // snakes have no eyelids (a clear scale covers the eye)
    if (R.noBlink) open = 1;
    const o = R.eyeMat.userData.aa.aaOpen.value;
    if (R.lowerBlink) o.set(lerp(0.55, 1, open), open); else o.set(open, lerp(0.75, 1, open));
    // lashes ride on the upper lid edge: turn them down about the eye's side axis as far as the lid moved
    if (R.lashes.length) {
      const lk = R.eyeMat.userData.aa.aaLidK.value, z0 = clamp(lk.x, -1, 1), z1 = clamp(lerp(lk.y + 0.04, lk.x, o.x), -1, 1);
      const a = Math.asin(z1) - Math.asin(z0);
      for (const l of R.lashes) l.rotation.x = a;
    }
  }

  const _m4 = new THREE.Matrix4();
  function eyeBasis(dir, q) {
    const Y = _v1.fromArray(dir).normalize(), Z = _v2.set(0, 1, 0).addScaledVector(Y, -Y.y);
    if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1);
    Z.normalize();
    const X = _v3.crossVectors(Y, Z);
    _m4.makeBasis(X, Y, Z);
    return q.setFromRotationMatrix(_m4);
  }

  // ---------- rig instantiation ----------
  let rigCount = 0;
  function instantiate(A) {
    const root = new THREE.Group();
    root.name = 'animal-' + A.id;
    const bones = {}, list = [];
    for (const d of A.defs) {
      const b = new THREE.Bone();
      b.name = d.name;
      b.position.copy(d.p);
      if (d.parent) { b.position.sub(A.rest[d.parent]); bones[d.parent].add(b); } else root.add(b);
      bones[d.name] = b; list.push(b);
    }
    root.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(list);
    const meshes = [];
    for (const g of A.geos) {
      const m = new THREE.SkinnedMesh(g.geo, g.mat);
      // (round 16: with the lift the animal also takes shadows, its own and the world's: the body shades its legs and
      // belly, and an animal under a tree is in the tree's shade)
      m.castShadow = true; m.receiveShadow = !!A.lift;
      root.add(m);
      m.bind(skel);
      if (m.morphTargetInfluences) m.morphTargetInfluences[0] = 0;
      meshes.push(m);
    }
    // eyes
    const eyes = [], lashes = [], eyeMat = A.eyeDefs.length ? eyeMaterial(A) : null;
    for (const e of A.eyeDefs) {
      const piv = new THREE.Group();
      piv.position.fromArray(e.p).sub(A.rest[e.bone]);
      const m = new THREE.Mesh(eyeGeo, eyeMat);
      m.scale.setScalar(e.r);
      eyeBasis(e.dir, m.quaternion);
      m.castShadow = true; m.receiveShadow = !!A.lift;
      piv.add(m);
      piv.userData.r = e.r;
      // eyelashes (sculpted models): a group in the eye's frame, its inner mesh turns down with the upper lid
      if (e.lash) {
        const lg = new THREE.Group(), lm = new THREE.Mesh(A.lashGeo || (A.lashGeo = lashGeo(e)), lashMat || (lashMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 })));
        eyeBasis(e.dir, lg.quaternion);
        lg.add(lm);
        piv.add(lg);
        lashes.push(lm);
      }
      bones[e.bone].add(piv);
      eyes.push(piv);
    }
    // rigid extras: geometry in local space placed at 'at' (rest root space), or in rest root space when 'at' is missing
    const extras = {}, extraList = [];
    for (const x of A.extras) {
      const m = new THREE.Mesh(x.geo, x.mat);
      if (x.at) m.position.fromArray(x.at).sub(A.rest[x.bone]); else m.position.copy(A.rest[x.bone]).negate();
      m.castShadow = true; m.receiveShadow = !!A.lift;
      bones[x.bone].add(m);
      if (x.name) extras[x.name] = m;
      extraList.push(m);
    }
    const mouth = new THREE.Object3D();
    mouth.position.fromArray(A.spec.mouth).sub(A.rest[A.spec.mouthBone || 'head']);
    bones[A.spec.mouthBone || 'head'].add(mouth);
    rigCount++;
    const rnd = fract(rigCount * 0.61803398875 + 0.137);
    // remember rest local transforms (animators read userData.p0 live, setAge rewrites it in place)
    for (const nm in bones) { const b = bones[nm]; b.userData.p0 = b.position.clone(); }
    const rest = {};
    for (const nm in A.rest) rest[nm] = A.rest[nm].clone();
    return { root, bones, list, skel, meshes, eyes, lashes, eyeMat, lowerBlink: A.spec.lowerBlink != null ? !!A.spec.lowerBlink : !!A.spec.feathers, noBlink: !!(A.spec.eyes && A.spec.eyes[0] && A.spec.eyes[0].noBlink), mouth, rnd, extras, extraList, rest, belly: A.belly.clone(), eat: A.eat0, age: 1, ageDrop: 0, hooks: [], sneezeReq: false, autoSneeze: true, onSneeze: null, detail: 1, shellM: {} };
  }

  // set proportions for an age (0 newborn .. 1 adult). Not per frame: lerps rest bones, eyes and mouth, sets the
  // baby morph influence, swaps to baby colors below age 0.4 and asks the animator to refresh its leg and neck constants.
  function applyAge(R, A, a) {
    const t = 1 - a, AG = A.age, defs = A.defs;
    for (let i = 0; i < defs.length; i++) {
      const b = R.list[i], nm = defs[i].name;
      b.userData.p0.lerpVectors(AG.local0[i], AG.local1[i], t);
      b.position.copy(b.userData.p0);
      R.rest[nm].lerpVectors(A.rest[nm], AG.rest1[nm], t);
    }
    // round 8: a baby far smaller than the adult (baby.rebind: the brachiosaurus) is skinned about its own rest pose:
    // the bind matrices follow the rest pose, so a vertex shared by two bones no longer swings about the adult's
    // far-off pivots when the bones turn (that folded a hatchling's neck into a zigzag)
    if (AG.B.rebind) for (let i = 0; i < defs.length; i++) { const r = R.rest[defs[i].name]; R.skel.boneInverses[i].makeTranslation(-r.x, -r.y, -r.z); }
    for (let i = 0; i < R.eyes.length; i++) {
      const e = R.eyes[i], ea = AG.eyes[i];
      e.position.lerpVectors(ea.p0, ea.p1, t);
      e.children[0].scale.setScalar(e.userData.r * lerp(1, ea.s1, t));
      if (e.children[1]) e.children[1].scale.setScalar(lerp(1, ea.s1, t));
    }
    R.mouth.position.lerpVectors(AG.mouth0, AG.mouth1, t);
    for (let i = 0; i < R.extraList.length; i++) {
      const x = AG.extras[i];
      if (x) { R.extraList[i].position.lerpVectors(x.p0, x.p1, t); R.extraList[i].userData.s = lerp(1, x.s1, t); R.extraList[i].scale.setScalar(R.extraList[i].userData.s); }
    }
    R.belly.lerpVectors(A.belly, AG.belly1, t);
    for (const m of R.meshes) if (m.morphTargetInfluences) m.morphTargetInfluences[0] = t;
    // (round 12: R.hornK, a girl deer's or moose's antlers (0) or a nanny goat's smaller horns)
    const hs = Math.max(0.001, sstep(0.6, 1.0, a) * (R.hornK == null ? 1 : R.hornK));
    for (const nm of AG.horns) R.bones[nm].scale.setScalar(hs);
    // baby colors (cached per species, built the first time a baby of that species appears)
    const baby = a < 0.4;
    if (baby && !AG.babyMats) {
      AG.babyMats = A.geos.map((g) => {
        if (g.babyMat) return g.babyMat();
        if (g.accent && g.geo.userData.babyColor) return g.mat;
        return null;
      });
    }
    for (let i = 0; i < R.meshes.length; i++) {
      const g = A.geos[i], m = R.meshes[i];
      if (g.babyMat) m.material = baby ? AG.babyMats[i] : g.mat;
      if (g.accent && g.geo.userData.babyColor) {
        // accent colors are per vertex; babies of a species share a second geometry with the baby color set
        if (!g.babyGeo) { g.babyGeo = g.geo.clone(); g.babyGeo.setAttribute('color', g.geo.userData.babyColor); g.babyGeo.morphAttributes = g.geo.morphAttributes; g.babyGeo.boundingSphere = g.geo.boundingSphere; }
        m.geometry = baby ? g.babyGeo : g.geo;
      }
    }
    if (R.eyeMat && A.lidCol) R.eyeMat.userData.aa.aaLid.value.copy(A.lidCol[baby ? 1 : 0]);
    // some babies have different eye colors (chicks: dark eyes)
    const e0 = A.spec.eyes && A.spec.eyes[0];
    if (R.eyeMat && e0 && e0.babyIris != null) R.eyeMat.map = baby ? eyeTexture(Object.assign({}, e0, { iris: e0.babyIris })) : eyeTexture(e0);
    R.ageDrop = AG.drop * t;
    R.eat = a >= 1 ? A.eat0 : computeEat(A, R.rest, R.ageDrop);
    R.age = a;
    syncShells(R, A);
    // baby down only shows on babies: decide after the new age is set
    if (A.spec.shell && A.spec.shell.babyOnly) setDetail(R, A, R.detail);
    syncCollar(R, A);
    for (const f of R.hooks) f();
  }

  // ---------- fur shells ----------
  // Offset layers of the coat that keep only strand tips: a soft, fuzzy outline. All layers of a rig live in one
  // geometry (vertex attribute 'shl' = layer 0..1), so they are one draw call. Detail 2 shells spec.shell.parts with
  // spec.shell.n layers; detail 1 shells only spec.shell.d1 (bushy tails, manes) with n1 layers.
  function shellGeo(A, lv) {
    A.shellGeo = A.shellGeo || {};
    if (A.shellGeo[lv] !== undefined) return A.shellGeo[lv];
    if (A.spec.shell && A.spec.shell.model) return (A.shellGeo[lv] = modelShellGeo(A, lv === 2 ? A.spec.shell.n : A.spec.shell.n1));
    const sp = A.spec.shell, parts = sp && (lv === 2 ? sp.parts : sp.d1);
    if (!parts || !parts.length) return (A.shellGeo[lv] = null);
    const n = lv === 2 ? sp.n || 4 : sp.n1 || 2;
    const g0 = A.geos[0].geo, idx = g0.index.array, map = new Map(), verts = [], tri = [];
    for (const p of A.furParts) {
      if (!parts.includes(p.name)) continue;
      for (let i = p.i0; i < p.i1; i++) {
        const v = idx[i];
        let k = map.get(v);
        if (k === undefined) { k = verts.length; map.set(v, k); verts.push(v); }
        tri.push(k);
      }
    }
    const nv = verts.length, g = new THREE.BufferGeometry();
    const copy = (src) => {
      const sz = src.itemSize, a = new src.array.constructor(nv * n * sz);
      for (let l = 0; l < n; l++) for (let i = 0; i < nv; i++) for (let c = 0; c < sz; c++) a[(l * nv + i) * sz + c] = src.array[verts[i] * sz + c];
      return new THREE.BufferAttribute(a, sz, src.normalized);
    };
    for (const k in g0.attributes) g.setAttribute(k, copy(g0.attributes[k]));
    if (g0.morphAttributes.position) { g.morphAttributes.position = g0.morphAttributes.position.map(copy); g.morphTargetsRelative = true; }
    const shl = new Float32Array(nv * n);
    for (let l = 0; l < n; l++) shl.fill((l + 1) / n, l * nv, (l + 1) * nv);
    g.setAttribute('shl', new THREE.BufferAttribute(shl, 1));
    const ix = new (nv * n > 65535 ? Uint32Array : Uint16Array)(tri.length * n);
    for (let l = 0; l < n; l++) for (let i = 0; i < tri.length; i++) ix[l * tri.length + i] = tri[i] + l * nv;
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.boundingSphere = g0.boundingSphere;
    return (A.shellGeo[lv] = g);
  }
  function shellMat(A, baby) {
    A.shellMat = A.shellMat || [null, null];
    const k = baby ? 1 : 0;
    if (A.shellMat[k]) return A.shellMat[k];
    if (A.spec.shell.model) return (A.shellMat[k] = A.lift ? liftMat(modelShellMat(A, baby), A.det.kind) : modelShellMat(A, baby));
    const sp = A.spec.shell, base = baby && A.age.babyMats && A.age.babyMats[0] ? A.age.babyMats[0] : A.geos[0].mat;
    const m = furMaterial(base.map, base.roughnessMap, 1, A.det, true);
    m.userData.aa.aaShell.value = sp.len * (baby ? sp.babyLen || 1.5 : 1);
    m.userData.aa.aaShellK.value.set(0.06, 0.48, sp.lean == null ? 0.35 : sp.lean);
    return (A.shellMat[k] = m);
  }
  // ----- fur shells on sculpted models -----
  // The model's furry triangles copied n times (attribute shl = layer 0..1, ffl = comb direction and fur length per
  // vertex, both from Blender). Each layer is pushed out along the normal by its share of the fur length and combed
  // along the flow (more toward the tips), and keeps only the strands of a dot pattern that reach that high: strands
  // that lean from the nose to the tail and down the legs, on any UV layout.
  function modelShellGeo(A, n) {
    const F = A.M && A.M.fur;
    if (!n || !F) return null;
    const g0 = A.geos[0].geo, idx = g0.index.array, fl = F.flen, map = new Map(), verts = [], tri = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      if (Math.max(fl[a], fl[b], fl[c]) < 0.02) continue;
      for (const v of [a, b, c]) {
        let k = map.get(v);
        if (k === undefined) { k = verts.length; map.set(v, k); verts.push(v); }
        tri.push(k);
      }
    }
    const nv = verts.length, g = new THREE.BufferGeometry();
    const copy = (src) => {
      const sz = src.itemSize, a = new src.array.constructor(nv * n * sz);
      for (let l = 0; l < n; l++) for (let i = 0; i < nv; i++) for (let c = 0; c < sz; c++) a[(l * nv + i) * sz + c] = src.array[verts[i] * sz + c];
      return new THREE.BufferAttribute(a, sz, src.normalized);
    };
    for (const k in g0.attributes) g.setAttribute(k, copy(g0.attributes[k]));
    if (g0.morphAttributes.position) { g.morphAttributes.position = g0.morphAttributes.position.map(copy); g.morphTargetsRelative = true; }
    const shl = new Float32Array(nv * n), ffl = new Float32Array(nv * n * 4);
    for (let l = 0; l < n; l++) {
      shl.fill((l + 1) / n, l * nv, (l + 1) * nv);
      for (let i = 0; i < nv; i++) { const v = verts[i], o = (l * nv + i) * 4; ffl[o] = F.flow[v * 3]; ffl[o + 1] = F.flow[v * 3 + 1]; ffl[o + 2] = F.flow[v * 3 + 2]; ffl[o + 3] = fl[v]; }
    }
    g.setAttribute('shl', new THREE.BufferAttribute(shl, 1));
    g.setAttribute('ffl', new THREE.BufferAttribute(ffl, 4));
    const ix = new (nv * n > 65535 ? Uint32Array : Uint16Array)(tri.length * n);
    for (let l = 0; l < n; l++) for (let i = 0; i < tri.length; i++) ix[l * tri.length + i] = tri[i] + l * nv;
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.boundingSphere = g0.boundingSphere;
    return g;
  }
  // strand dots, made once: R strand height (tapering to the tip), G strand id (for density); 32 x 32 strands a tile
  let furDotsC = null;
  function furDots() {
    if (furDotsC) return furDotsC;
    const N = 128, C = 32, cs = N / C, d = new Uint8Array(N * N * 4);
    for (let cy = 0; cy < C; cy++) for (let cx = 0; cx < C; cx++) {
      const px = (cx + 0.2 + 0.6 * hash3(cx, cy, 31)) * cs, py = (cy + 0.2 + 0.6 * hash3(cx, cy, 32)) * cs;
      const h = 0.4 + 0.6 * hash3(cx, cy, 33), id = hash3(cx, cy, 34), r = cs * (0.42 + 0.16 * hash3(cx, cy, 35));
      for (let y = Math.floor(py - r - 1); y <= Math.ceil(py + r + 1); y++) for (let x = Math.floor(px - r - 1); x <= Math.ceil(px + r + 1); x++) {
        const dd = Math.hypot(x + 0.5 - px, y + 0.5 - py) / r;
        if (dd >= 1) continue;
        const o = ((((y % N) + N) % N) * N + (((x % N) + N) % N)) * 4, v = h * (1 - dd * dd) * 255;
        if (v > d[o]) { d[o] = v; d[o + 1] = id * 255; }
      }
    }
    for (let i = 0; i < N * N; i++) d[i * 4 + 3] = 255;
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return (furDotsC = t);
  }
  function aaMShellCompile(sh) {
    aaModelCompile.call(this, sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shl;\nattribute vec4 ffl;\nuniform vec3 aaFur;\nvarying float vShl;\nvarying float vFl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShl = shl; vFl = ffl.w;\ntransformed += (normal * shl + ffl.xyz * (aaFur.y * shl * shl)) * (ffl.w * aaFur.x);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShl;\nvarying float vFl;\nuniform sampler2D aaDots;\nuniform sampler2D aaFurMap;\nuniform vec3 aaFurK;')
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_UV
  vec2 aaD = texture2D(aaDots, vUv * aaFurK.x).rg;
  vec2 aaFm = texture2D(aaFurMap, vUv).rg;
  if (aaD.x * min(aaFm.x / max(vFl, 0.002), 1.0) < vShl || aaD.y > aaFm.y) discard;
  diffuseColor.rgb *= mix(aaFurK.y, 1.05, vShl);
#else
  discard;
#endif`);
  }
  // round 13 (the griffin, fur.babyMask in its model json; off for every other species): the fur map's third channel
  // marks fur that only the baby draws (the chick-cub's down where the grown-up has feathers), so the grown-up's shells
  // leave it out. Its own shader program, so every other species' shells are as before.
  function aaMShellCompileB(sh) {
    aaMShellCompile.call(this, sh);
    sh.fragmentShader = sh.fragmentShader.replace('diffuseColor.rgb *= mix(aaFurK.y, 1.05, vShl);', 'if (texture2D(aaFurMap, vUv).b > 0.5) discard;\n  diffuseColor.rgb *= mix(aaFurK.y, 1.05, vShl);');
  }
  function modelShellMat(A, baby) {
    const sp = A.spec.shell, M = A.M, base = modelMaterial(M, baby);
    base.userData.aa.aaFur = { value: new THREE.Vector3(sp.len * (baby ? sp.babyLen : 1), baby && sp.babyLean != null ? sp.babyLean : sp.lean, 0) };
    base.userData.aa.aaDots = { value: furDots() };
    base.userData.aa.aaFurMap = { value: M.maps.tex.fur || furDots() };
    base.userData.aa.aaFurK = { value: new THREE.Vector3((sp.uvm || 1) / ((sp.tile || 0.002) * 32), sp.shade == null ? 0.7 : sp.shade, 0) };
    const bm = sp.babyMask && !baby;
    base.onBeforeCompile = bm ? aaMShellCompileB : aaMShellCompile;
    base.customProgramCacheKey = () => (bm ? 'aaMShellB' : 'aaMShell');
    // the fur map arrives with the other maps
    if (!M.maps.tex.fur && M.maps.ready !== M.maps.need) M.maps.waiters.push(() => { base.userData.aa.aaFurMap.value = M.maps.tex.fur || furDots(); });
    return base;
  }
  function syncShells(R, A) {
    for (const lv of [1, 2]) {
      const m = R.shellM[lv];
      if (!m) continue;
      m.material = shellMat(A, R.age < 0.4);
      if (m.morphTargetInfluences) m.morphTargetInfluences[0] = 1 - R.age;
    }
  }
  function setDetail(R, A, l) {
    R.detail = l;
    // far away the eyes are a pixel or two: skip their draw calls; eyelashes only show up close
    for (const e of R.eyes) e.visible = l > 0;
    for (const m of R.lashes) m.visible = l === 2;
    const sp = A.spec.shell;
    for (const lv of [1, 2]) {
      const want = l === lv && !!shellGeo(A, lv) && !(sp && sp.babyOnly && R.age >= 0.4);
      if (want && !R.shellM[lv]) {
        const m = new THREE.SkinnedMesh(shellGeo(A, lv), shellMat(A, R.age < 0.4));
        m.castShadow = false; m.receiveShadow = !!A.lift;   // (round 16)
        R.root.add(m);
        m.bind(R.skel, R.meshes[0].bindMatrix);
        if (m.morphTargetInfluences) m.morphTargetInfluences[0] = 1 - R.age;
        R.shellM[lv] = m;
      }
      if (R.shellM[lv]) R.shellM[lv].visible = want;
    }
    syncCollar(R, A);
  }

  // ---------- collars for pets ----------
  // A smooth band around the neck plus a round metal ID tag on a little split ring. The band is a slice of the neck
  // loft pushed out to its surface and skinned with the same bone weights as the coat under it, so it follows every
  // pose and the baby proportions (morph 0). Morph 1 lifts it onto the fur shells at detail 2. The tag rides on its own
  // bone ('ctag', added to every skeleton) that hangs it under gravity with a little swing.
  // Per species: part (loft), at [boneA, boneB, f] (a point near the loft path), tag (angle around the neck seen from
  // behind: 0 top, PI throat, PI / 2 side), w (band width), r (tag size), fit (extra gap) relative to the neck radius.
  const COLLAR = {
    fox: { at: ['neck2', 'head', 0.0] }, deer: { at: ['neck2', 'head', 0.5] }, moose: { at: ['neck2', 'head', -0.15], r: 0.8 },
    bunny: { at: ['neck', 'head', 0.5] }, squirrel: { at: ['neck', 'head', 0.45] },
    horse: { at: ['neck2', 'head', 0.4], r: 0.8 }, pig: { at: ['neck', 'head', 0.5], r: 0.7 }, goat: { at: ['neck2', 'head', 0.4] },
    otter: { at: ['neck', 'head', 0.3] }, hedgehog: { part: 'head', at: ['neck', 'head', 1.0], r: 0.8, w: 0.75 }, raccoon: { at: ['neck', 'head', 0.3] },
    weasel: { at: ['neck2', 'head', 0.55] }, dog: { at: ['neck', 'neck2', 0.75] }, cat: { at: ['neck', 'neck2', 0.8], r: 0.9 },
    duck: { at: ['neck', 'neck2', 0.6] }, swan: { at: ['neck', 'neck2', 0.5] }, chicken: { at: ['neck', 'neck2', 0.5] },
    owl: { at: ['hips', 'neck', 0.97], w: 0.6, r: 0.55 }, parrot: { at: ['neck', 'head', 0.4] },
    frog: { at: ['chest', 'head', 0.7], tag: PI * 0.62, w: 0.6, r: 0.75 }, lizard: { at: ['neck', 'head', 0.3], tag: PI * 0.6 },
    turtle: { part: 'neck', at: ['neck', 'head', 0.95] }, snake: { at: ['s0', 's1', 0.5], tag: PI * 0.55 },
  };
  // round 7: dog breeds (the golden's collar place)
  for (const id of ['lab', 'dalmatian', 'husky', 'beagle', 'chihuahua']) COLLAR[id] = COLLAR.dog;
  // round 7: eagle, chickadee, rhino
  Object.assign(COLLAR, { eagle: { at: ['neck', 'head', 0.3], w: 0.8 }, chickadee: { at: ['neck', 'head', 0.35], w: 0.8 }, rhino: { at: ['neck', 'neck2', 0.4], r: 0.75 } });
  // round 16: small and tree birds
  Object.assign(COLLAR, { cardinal: COLLAR.chickadee, bluejay: COLLAR.chickadee, hummingbird: COLLAR.chickadee, toucan: COLLAR.parrot, snowyowl: COLLAR.owl });
  // round 17: birds (on the bodies they are made from)
  Object.assign(COLLAR, { robin: COLLAR.chickadee, barnowl: COLLAR.owl, raven: COLLAR.eagle, roboteagle: COLLAR.eagle, kiwi: COLLAR.chicken, dodo: COLLAR.chicken });
  // round 7: cats and a hamster
  Object.assign(COLLAR, {
    blackcat: COLLAR.cat, orangecat: COLLAR.cat, calico: COLLAR.cat, siamese: COLLAR.cat, whitecat: COLLAR.cat,
    hamster: { at: ['neck', 'head', 0.6], r: 0.5, w: 0.4 },
  });
  // round 17: the snakes wear it just behind the head like the garter snake (the cobra's in front of its hood), the
  // Pallas's cat like the cats
  Object.assign(COLLAR, { kingcobra: { at: ['s0', 's1', 0.2], tag: PI * 0.55 }, rattlesnake: COLLAR.snake, anaconda: COLLAR.snake, pallascat: COLLAR.cat });
  // round 7: cockatiel and crocodile
  COLLAR.cockatiel = { at: ['neck', 'head', 0.4] };
  COLLAR.crocodile = { at: ['chest', 'neck', 0.85], r: 1.6, w: 1.2 };
  // round 8: brachiosaurus
  COLLAR.brachiosaurus = { at: ['neck4', 'head', 0.3], r: 1.2 };
  // round 10: t. rex
  COLLAR.trex = { at: ['neck', 'neck2', 0.5], r: 1.2 };
  // round 10: giraffe
  COLLAR.giraffe = { at: ['neck3', 'neck4', 0.5], r: 0.9 };
  // round 10: polar bear
  COLLAR.polarbear = { at: ['neck2', 'head', 0.3], r: 0.8, maxR: 0.3 };
  // round 10: snow leopard
  COLLAR.snowleopard = COLLAR.cat;
  // round 10: saber-toothed cat
  COLLAR.smilodon = COLLAR.cat;
  // ===== round 11: cow
  COLLAR.cow = { at: ['neck', 'neck2', 0.6], r: 0.8 };
  // ===== round 11: camel
  COLLAR.camel = { at: ['neck2', 'neck3', 0.6], r: 0.8 };
  // ===== round 11: gecko
  COLLAR.gecko = { at: ['neck', 'head', 0.3], tag: PI * 0.6 };
  // ===== round 11: winged cat =====
  COLLAR.wingcat = COLLAR.cat;
  // ===== round 11: unicorn =====
  COLLAR.unicorn = COLLAR.horse;
  // ===== round 15: zebra =====
  COLLAR.zebra = COLLAR.horse;
  // ===== round 11: lion =====
  COLLAR.lion = COLLAR.cat;
  // ===== round 11: tiger =====
  COLLAR.tiger = COLLAR.cat;
  // ===== round 11: leopard =====
  COLLAR.leopard = COLLAR.cat;
  // ===== round 11: bearded dragon
  COLLAR.beardeddragon = { at: ['neck', 'head', 0.25], tag: PI * 0.6, r: 1.1 };
  // ===== round 11: green iguana
  COLLAR.iguana = { at: ['neck', 'head', 0.3], tag: PI * 0.6 };
  // ===== round 11: chameleon
  COLLAR.chameleon = { at: ['chest', 'neck', 0.7], tag: PI * 0.6, r: 0.9 };
  // ===== round 11: komodo dragon
  COLLAR.komodo = { at: ['neck', 'head', 0.3], tag: PI * 0.6, maxR: 0.3 };
  // ===== round 11: cheetah
  COLLAR.cheetah = COLLAR.cat;
  // ===== round 11: ocelot
  COLLAR.ocelot = COLLAR.cat;
  // ===== round 11: giant panda
  COLLAR.panda = { at: ['neck2', 'head', 0.3], r: 0.8, maxR: 0.18 };
  // ===== round 13: griffin =====
  // (high on the feathered neck, above the ruff)
  COLLAR.griffin = { at: ['neck2', 'head', 0.3], r: 0.9 };
  // ===== round 13: winged lion =====
  COLLAR.wingedlion = COLLAR.cat;
  // ===== round 16: big and water birds =====
  COLLAR.flamingo = { at: ['neck', 'neck2', 0.35] };
  COLLAR.penguin = { at: ['neck', 'neck2', 0.4], r: 0.9 };
  COLLAR.puffin = { at: ['neck', 'head', 0.4], w: 0.8 };
  COLLAR.ostrich = { at: ['neck', 'neck2', 0.3] };
  COLLAR.peafowl = { at: ['neck', 'neck2', 0.5] };
  // ===== round 17: Chinese dragon (on the neck under the mane; maxR leaves the mane's locks out of the band's fit)
  COLLAR.chinesedragon = { at: ['neck1', 'neck2', 0.5], r: 0.9, maxR: 0.2 };
  // ===== round 17: prehistoric animals =====
  COLLAR.triceratops = { at: ['neck', 'head', 0.3], r: 1.2 };
  COLLAR.stegosaurus = { part: 'neck', at: ['neck', 'neck2', 0.4], r: 1.2 };
  COLLAR.velociraptor = { part: 'neck', at: ['neck', 'neck2', 0.5] };
  COLLAR.pterodactyl = { part: 'neck', at: ['neck', 'neck2', 0.3] };
  // ===== round 20: farm, field and big birds (on the bodies they are made from)
  Object.assign(COLLAR, { turkey: COLLAR.chicken, pheasant: COLLAR.chicken, quail: COLLAR.chicken, pigeon: COLLAR.chickadee, emu: COLLAR.ostrich });
  // segments around the neck; how far up the fur shells the band rides (fraction of the visible fur length)
  const COLLAR_N = 20, COLLAR_LIFT = 0.8;
  // fuzz factor of a loft surface at arc s, angle th (same noise as buildLoft)
  function loftFuzz(fp, L, s, th) {
    const fz = fp.fuzz || 0;
    if (!fz) return 1;
    const rs = L.rings, segs = L.segs, fzf = fp.fuzzFreq || 9, len = Math.max(L.len, 1e-6);
    let i = 0;
    while (i < rs.length - 2 && rs[i + 1].arc < s) i++;
    const f = clamp((s - rs[i].arc) / Math.max(1e-9, rs[i + 1].arc - rs[i].arc), 0, 1);
    const jf = (fract(th / TAU) * segs), j0 = Math.floor(jf), jt = jf - j0;
    const k = (ii, jj) => { const r = rs[ii], ends = sstep(0, 0.12, r.arc / len) * sstep(1, 0.88, r.arc / len); return 1 + fz * ends * (noise(ii * 0.9 + 0.5, ((jj % segs) / segs) * fzf, 3.7) - 0.45) * 2; };
    return lerp(lerp(k(i, j0), k(i, j0 + 1), jt), lerp(k(i + 1, j0), k(i + 1, j0 + 1), jt), f);
  }
  // surface point and outward normal of a loft at arc s, angle th (rest root space)
  const _cr = { C: new THREE.Vector3(), S: new THREE.Vector3(), N: new THREE.Vector3(), w: 0, t: 0, b: 0, e: 2 }, _cs = [0, 0], _cs2 = [0, 0];
  function loftSurf(fp, L, s, th, P, Nrm) {
    ringAt(L, s, _cr);
    const k = loftFuzz(fp, L, s, th);
    sectionPoint(_cr.w, _cr.t, _cr.b, _cr.e, th, _cs);
    P.copy(_cr.C).addScaledVector(_cr.S, _cs[0] * k).addScaledVector(_cr.N, _cs[1] * k);
    sectionPoint(_cr.w, _cr.t, _cr.b, _cr.e, th + 0.01, _cs);
    sectionPoint(_cr.w, _cr.t, _cr.b, _cr.e, th - 0.01, _cs2);
    const tx = _cs[0] - _cs2[0], ty = _cs[1] - _cs2[1];
    Nrm.copy(_cr.S).multiplyScalar(-ty).addScaledVector(_cr.N, tx).normalize();
    return P;
  }
  function loftArcNear(L, p) {
    let best = 1e9, s = 0;
    const rs = L.rings;
    for (let i = 0; i < rs.length - 1; i++) {
      const a = rs[i].C, b = rs[i + 1].C;
      _v1.subVectors(b, a);
      const l2 = _v1.lengthSq(), t = l2 > 1e-12 ? clamp(_v2.subVectors(p, a).dot(_v1) / l2, 0, 1) : 0;
      const d = _v3.copy(a).addScaledVector(_v1, t).distanceToSquared(p);
      if (d < best) { best = d; s = lerp(rs[i].arc, rs[i + 1].arc, t); }
    }
    return s;
  }
  // How far other parts (the back of the head, jowls) bulge past the band surface in the plane at arc s, for each
  // angle in ths. With ag it measures the baby shape: every point goes through its bones' baby maps, and the band
  // surface is the adult one (pushed out by adultClear) carried along by the neck.
  const COLLAR_CLEAR = ['head', 'jowl', 'body', 'neck'];
  const _cb = new THREE.Vector3();
  function collarClear(pl, others, s, ths, ag, adultClear) {
    const out = ths.map(() => 0);
    if (!others.length) return out;
    const map = (p, w, mir, o) => {
      if (!ag) return o.copy(p);
      o.set(0, 0, 0);
      for (const [nm, ww] of w) {
        const n2 = mir && nm.endsWith('L') && ag.byName[nm.slice(0, -1) + 'R'] ? nm.slice(0, -1) + 'R' : nm;
        babyApply(ag.byName[n2], p, _cb);
        o.addScaledVector(_cb, ww);
      }
      return o;
    };
    const RG = { C: new THREE.Vector3(), S: new THREE.Vector3(), N: new THREE.Vector3(), w: 0, t: 0, b: 0, e: 2 };
    ringAt(pl.L, s, RG);
    const w0 = pl.wAt(s), C = map(RG.C, w0, false, new THREE.Vector3());
    const S = map(_v1.copy(RG.C).addScaledVector(RG.S, 0.01), w0, false, new THREE.Vector3()).sub(C).normalize();
    let Nv = map(_v1.copy(RG.C).addScaledVector(RG.N, 0.01), w0, false, new THREE.Vector3()).sub(C);
    const T = new THREE.Vector3().crossVectors(S, Nv).normalize();
    Nv = new THREE.Vector3().crossVectors(T, S);
    const P = new THREE.Vector3(), Nn = new THREE.Vector3(), q = new THREE.Vector3(), Q = new THREE.Vector3(), Qm = new THREE.Vector3(), tmp = [0, 0];
    const base = [], ang = [];
    for (let j = 0; j < ths.length; j++) {
      loftSurf(pl.fp, pl.L, s, ths[j], P, Nn);
      if (adultClear) P.addScaledVector(Nn, adultClear[j]);
      q.subVectors(map(P, w0, false, Qm), C);
      base.push(Math.hypot(q.dot(S), q.dot(Nv))); ang.push(Math.atan2(q.dot(S), q.dot(Nv)));
    }
    const bin = (TAU / COLLAR_N) * 0.75;
    for (const o of others) {
      const rs = o.L.rings, wo = (a) => (o.starts ? skinAt(o.starts, o.fp.bones, a, o.fp.blend || 0.03) : [[o.fp.bones[0], 1]]);
      for (let m = 0; m < (o.fp.mirror ? 2 : 1); m++) {
        const side = (v) => { if (m) v.x = -v.x; return v; };
        for (let i = 0; i < rs.length - 1; i++) {
          const d0 = map(side(Q.copy(rs[i].C)), wo(rs[i].arc), m, Qm).sub(C).dot(T);
          const d1 = map(side(Q.copy(rs[i + 1].C)), wo(rs[i + 1].arc), m, Qm).sub(C).dot(T);
          if ((d0 > 0) === (d1 > 0)) continue;
          const sa = lerp(rs[i].arc, rs[i + 1].arc, d0 / (d0 - d1)), wa = wo(sa);
          ringAt(o.L, sa, RG);
          for (let k = 0; k < 48; k++) {
            const ph = (k / 48) * TAU, fz = loftFuzz(o.fp, o.L, sa, ph);
            sectionPoint(RG.w, RG.t, RG.b, RG.e, ph, tmp);
            side(Q.copy(RG.C).addScaledVector(RG.S, tmp[0] * fz).addScaledVector(RG.N, tmp[1] * fz));
            q.subVectors(map(Q, wa, m, Qm), C);
            const x = q.dot(S), y = q.dot(Nv), rho = Math.hypot(x, y), a = Math.atan2(x, y);
            for (let j = 0; j < ths.length; j++) {
              let da = Math.abs(a - ang[j]) % TAU; if (da > PI) da = TAU - da;
              if (da < bin && rho < base[j] * 1.8) out[j] = Math.max(out[j], rho - base[j]);
            }
          }
        }
      }
    }
    return out;
  }
  // collar layout for a species (before the skeleton is final: it decides where the tag bone goes)
  function collarPlan(spec, id, defs) {
    const cfg = Object.assign({ part: 'body', tag: PI, w: 1, r: 1, fit: 0 }, COLLAR[id] || spec.collar || {});
    const fp = (spec.fur || []).find((f) => f.name === cfg.part);
    if (!fp || !cfg.at) return null;
    const rest = {};
    for (const d of defs) rest[d.name] = d.p;
    const L = buildLoft(fp);
    const at = rest[cfg.at[0]].clone().lerp(rest[cfg.at[1]], cfg.at[2]);
    const s = loftArcNear(L, at);
    ringAt(L, s, _cr);
    const rN = (_cr.w + (_cr.t + _cr.b) * 0.5) * 0.5;
    const starts = fp.bones.length > 1 ? skinStarts(L, fp.bones, rest) : null;
    const wAt = (ss) => (starts ? skinAt(starts, fp.bones, ss, fp.blend || 0.03) : [[fp.bones[0], 1]]);
    const pl = {
      cfg, fp, L, s, rN, wAt,
      hw: Math.min(0.2 * rN * cfg.w, L.len * 0.1), thick: Math.max(0.055 * rN, 0.0005), gap: (0.025 + cfg.fit) * rN,
      tagR: 0.3 * rN * cfg.r, hang: new THREE.Vector3(), nOut: new THREE.Vector3(),
    };
    // pivot to the bottom of the tag (split ring plus the disc)
    pl.tagLen = pl.tagR * 0.34 * 1.45 + pl.tagR * 2;
    // clear other parts that bulge past the neck there (the back of the head, jowls)
    const others = (spec.fur || []).filter((f) => f !== fp && COLLAR_CLEAR.includes(f.name)).map((f) => {
      const Lo = buildLoft(f);
      return { fp: f, L: Lo, starts: f.bones.length > 1 ? skinStarts(Lo, f.bones, rest) : null };
    });
    const ths = [];
    for (let j = 0; j <= COLLAR_N; j++) ths.push((j / COLLAR_N) * TAU);
    pl.others = others; pl.ths = ths;
    pl.clear = [collarClear(pl, others, s - pl.hw, ths), collarClear(pl, others, s + pl.hw, ths)];
    pl.tagClear = [collarClear(pl, others, s - pl.hw, [cfg.tag]), collarClear(pl, others, s + pl.hw, [cfg.tag])];
    const ct = (pl.tagClear[0][0] + pl.tagClear[1][0]) * 0.5;
    loftSurf(fp, L, s, cfg.tag, pl.hang, pl.nOut);
    pl.hang.addScaledVector(pl.nOut, pl.gap + pl.thick + ct);
    // the tag bone hangs from the bone that carries most of the neck there
    const w = wAt(s);
    let bi = 0;
    for (let k = 1; k < w.length; k++) if (w[k][1] > w[bi][1]) bi = k;
    pl.parent = w[bi][0];
    return pl;
  }
  // baby pivot of the tag: where the neck surface under it goes; the tag itself stays round (a little larger)
  function collarBaby(ag, pl) {
    const mp = ag.byName.ctag, out = new THREE.Vector3(), tmp = new THREE.Vector3();
    for (const [nm, w] of pl.wAt(pl.s)) { babyApply(ag.byName[nm], pl.hang, tmp); out.addScaledVector(tmp, w); }
    if (ag.fluff) out.addScaledVector(pl.nOut, ag.fluff * 1.3);
    // a baby's bigger head can reach back over the neck: push the band (and the tag) out of it
    const e0 = pl.s - pl.hw, e1 = pl.s + pl.hw;
    pl.clearB = [collarClear(pl, pl.others, e0, pl.ths, ag, pl.clear[0]), collarClear(pl, pl.others, e1, pl.ths, ag, pl.clear[1])];
    const tb = (collarClear(pl, pl.others, e0, [pl.cfg.tag], ag, pl.tagClear[0])[0] + collarClear(pl, pl.others, e1, [pl.cfg.tag], ag, pl.tagClear[1])[0]) * 0.5;
    out.addScaledVector(pl.nOut, tb);
    mp.M = m3.scale(1.25 * (ag.B.tagK || 1));
    mp.c1.copy(out);
  }
  // fur length (paint C.fl) at a loft point, for sitting the band on the shells
  function collarFl(spec, pl, th) {
    const L = pl.L, P = { part: pl.fp.name, baby: false, len: L.len, arc: pl.s, v: pl.s / L.len, u: fract(th / TAU), up: Math.cos(th), sd: Math.sin(th) };
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    loftSurf(pl.fp, L, pl.s, th, p, n);
    P.x = p.x; P.y = p.y; P.z = p.z; P.nx = n.x; P.ny = n.y; P.nz = n.z;
    const rr = (_cr.w + _cr.t) * 0.5 + 0.004;
    P.cx = Math.cos(th) * rr; P.cy = Math.sin(th) * rr;
    const C = { r: 0.5, g: 0.5, b: 0.5, ro: 0.8, me: 0, fl: pl.fp.fl == null ? 1 : pl.fp.fl };
    spec.paint(P, C);
    return clamp(C.fl, 0, 1.5);
  }
  // small parts in the tag's frame (pivot at the origin, hanging along -Y, face toward +Z)
  function discPart(c, r, th, n) {
    const pos = [], nrm = [], idx = [];
    for (const sg of [1, -1]) {
      const b = pos.length / 3;
      pos.push(c[0], c[1], c[2] + sg * th * 0.5); nrm.push(0, 0, sg);
      // faces shaded a little domed, like a stamped coin, so the metal catches the light
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pos.push(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + sg * th * 0.5); nrm.push(Math.cos(a) * 0.45, Math.sin(a) * 0.45, sg * 0.89); }
      for (let i = 0; i < n; i++) { const a = b + 1 + i, d = b + 1 + ((i + 1) % n); if (sg > 0) idx.push(b, a, d); else idx.push(b, d, a); }
    }
    const b = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, x = Math.cos(a), y = Math.sin(a);
      pos.push(c[0] + x * r, c[1] + y * r, c[2] + th * 0.5, c[0] + x * r, c[1] + y * r, c[2] - th * 0.5); nrm.push(x, y, 0, x, y, 0);
    }
    for (let i = 0; i < n; i++) { const a = b + i * 2, d = b + ((i + 1) % n) * 2; idx.push(a, a + 1, d, d, a + 1, d + 1); }
    return { pos, nrm, idx };
  }
  // ring in the Y-Z plane (axis X)
  function torusPart(c, R0, r0, n1, n2) {
    const pos = [], nrm = [], idx = [];
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
      const u = (i / n1) * TAU, v = (j / n2) * TAU, dy = Math.cos(u), dz = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      pos.push(c[0] + r0 * sv, c[1] + dy * (R0 + r0 * cv), c[2] + dz * (R0 + r0 * cv)); nrm.push(sv, dy * cv, dz * cv);
    }
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
      const a = i * n2 + j, b = ((i + 1) % n1) * n2 + j, c2 = i * n2 + ((j + 1) % n2), d = ((i + 1) % n1) * n2 + ((j + 1) % n2);
      idx.push(a, b, c2, b, d, c2);
    }
    return { pos, nrm, idx };
  }
  // ----- collars on sculpted models: the band is a slice of the model's neck -----
  // Slice the mesh (flat positions, triangle list) with the plane through C normal to T and cast rays in it from C
  // (angle th from the top N toward the side S, like the lofts). Per angle: the farthest surface crossing (the outer
  // skin, jowls included) and, with wf, the skin weights there. sf (optional) is a per-vertex value read at the crossing
  // (fur length); maxR (optional) ignores crossings farther out (limbs).
  function meshSlice(pos, idx, wf, C, T, S, Nv, ths, sf, maxR = Infinity) {
    const out = ths.map(() => ({ r: 0, w: null, s: 0 })), d = [0, 0, 0], segs = [];
    const P2 = (v) => { const x = pos[v * 3] - C.x, y = pos[v * 3 + 1] - C.y, z = pos[v * 3 + 2] - C.z; return [x * S.x + y * S.y + z * S.z, x * Nv.x + y * Nv.y + z * Nv.z]; };
    for (let i = 0; i < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]];
      for (let k = 0; k < 3; k++) { const v = t[k]; d[k] = (pos[v * 3] - C.x) * T.x + (pos[v * 3 + 1] - C.y) * T.y + (pos[v * 3 + 2] - C.z) * T.z; }
      if ((d[0] > 0 && d[1] > 0 && d[2] > 0) || (d[0] <= 0 && d[1] <= 0 && d[2] <= 0)) continue;
      const pts = [];
      for (let k = 0; k < 3; k++) {
        const a = k, b = (k + 1) % 3;
        if ((d[a] > 0) === (d[b] > 0)) continue;
        const f = d[a] / (d[a] - d[b]), pa = P2(t[a]), pb = P2(t[b]);
        pts.push({ p: [lerp(pa[0], pb[0], f), lerp(pa[1], pb[1], f)], va: t[a], vb: t[b], f });
      }
      if (pts.length === 2) segs.push(pts);
    }
    for (let j = 0; j < ths.length; j++) {
      const dx = Math.sin(ths[j]), dy = Math.cos(ths[j]);
      let best = -1, bs = null, bu = 0;
      for (const sg of segs) {
        const a = sg[0].p, b = sg[1].p, ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const tt = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
        if (u < -1e-6 || u > 1 + 1e-6 || tt <= 0 || tt > maxR) continue;
        if (tt > best) { best = tt; bs = sg; bu = clamp(u, 0, 1); }
      }
      out[j].r = Math.max(best, 0);
      // a per-vertex value at the crossing (fur length under the band)
      if (sf && bs) out[j].s = (sf[bs[0].va] * (1 - bs[0].f) + sf[bs[0].vb] * bs[0].f) * (1 - bu) + (sf[bs[1].va] * (1 - bs[1].f) + sf[bs[1].vb] * bs[1].f) * bu;
      if (wf && bs) {
        const m = new Map(), add = (v, k) => { for (const [n, w] of wf(v)) m.set(n, (m.get(n) || 0) + w * k); };
        add(bs[0].va, (1 - bs[0].f) * (1 - bu)); add(bs[0].vb, bs[0].f * (1 - bu)); add(bs[1].va, (1 - bs[1].f) * bu); add(bs[1].vb, bs[1].f * bu);
        out[j].w = Array.from(m.entries()).sort((p, q) => q[1] - p[1]).slice(0, 4);
      }
    }
    return out;
  }
  function collarPlanMesh(spec, id, defs, M) {
    const cfg = Object.assign({ tag: PI, w: 1, r: 1, fit: 0 }, COLLAR[id] || spec.collar || {}, M.md.collar || {});
    if (!cfg.at) return null;
    const rest = {};
    for (const d of defs) rest[d.name] = d.p;
    const a = rest[cfg.at[0]], b = rest[cfg.at[1]];
    // tilt (rad, optional): pitch the band's plane about the side axis (a frog's band slants to pass behind its arms)
    const T = b.clone().sub(a).normalize(), S = new THREE.Vector3(1, 0, 0).addScaledVector(T, -T.x).normalize();
    if (cfg.tilt) T.applyAxisAngle(S, cfg.tilt);
    const Nv = new THREE.Vector3().crossVectors(T, S);
    const ths = [];
    for (let j = 0; j <= COLLAR_N; j++) ths.push((j / COLLAR_N) * TAU);
    // center the slice on the neck outline
    const C = a.clone().lerp(b, cfg.at[2]);
    for (let it = 0; it < 2; it++) {
      const sl = meshSlice(M.pos, M.idx, null, C, T, S, Nv, ths, null, cfg.maxR);
      const c = new THREE.Vector3();
      for (let j = 0; j < COLLAR_N; j++) c.addScaledVector(S, Math.sin(ths[j]) * sl[j].r / COLLAR_N).addScaledVector(Nv, Math.cos(ths[j]) * sl[j].r / COLLAR_N);
      C.add(c);
    }
    const s0 = meshSlice(M.pos, M.idx, null, C, T, S, Nv, ths, null, cfg.maxR);
    let rN = 0;
    for (let j = 0; j < COLLAR_N; j++) rN += s0[j].r / COLLAR_N;
    const hw = 0.2 * rN * cfg.w;
    // both band edges, the widest skin across the band at each angle so nothing pokes through
    const fl = M.fur ? M.fur.flen : null;
    const ed = [-hw, hw].map((s) => meshSlice(M.pos, M.idx, M.weights, C.clone().addScaledVector(T, s), T, S, Nv, ths, fl, cfg.maxR));
    const r = ths.map((_, j) => Math.max(ed[0][j].r, ed[1][j].r, s0[j].r));
    // taper (optional): each edge rests on the skin under it (and the middle), so a band on a neck that widens into
    // the shoulders does not stand off at its narrow edge; without it the band is as wide as the widest skin
    const re = cfg.taper ? ed.map((q) => ths.map((_, j) => Math.max(q[j].r, s0[j].r))) : [r, r];
    // wb (optional): the band follows only these bones (share wbk, default 1, of its weights), so a band that sits
    // where the neck blends into the head does not lift off with the head when it goes down to eat
    const bw = (w0) => {
      if (!cfg.wb) return w0;
      const w = w0.filter((p) => cfg.wb.includes(p[0])), t = w.reduce((a, p) => a + p[1], 0), k = cfg.wbk == null ? 1 : cfg.wbk, m = new Map();
      if (!(t > 0)) return w0;
      for (const p of w0) m.set(p[0], (1 - k) * p[1]);
      for (const p of w) m.set(p[0], m.get(p[0]) + (k * p[1]) / t);
      return Array.from(m.entries()).filter((p) => p[1] > 0).sort((p, q) => q[1] - p[1]).slice(0, 4);
    };
    const pl = {
      mesh: true, cfg, C, T, S, N: Nv, ths, rN, hw, r, re, w: ed.map((e) => e.map((q) => bw(q.w || [['head', 1]]))),
      thick: Math.max(0.055 * rN, 0.0005), gap: (0.025 + cfg.fit) * rN, tagR: 0.3 * rN * cfg.r, hang: new THREE.Vector3(), nOut: new THREE.Vector3(),
    };
    pl.tagLen = pl.tagR * 0.34 * 1.45 + pl.tagR * 2;
    const dir = (th, o) => o.copy(S).multiplyScalar(Math.sin(th)).addScaledVector(Nv, Math.cos(th));
    const st = meshSlice(M.pos, M.idx, M.weights, C, T, S, Nv, [cfg.tag], fl, cfg.maxR)[0];
    // fur under the band (sculpted coats): the band rides on top of the fur shells
    pl.fl = ed[0].map((q, j) => Math.max(q.s, ed[1][j].s));
    pl.flTag = st.s;
    dir(cfg.tag, pl.nOut);
    pl.hang.copy(C).addScaledVector(pl.nOut, st.r + pl.gap + pl.thick);
    pl.dir = dir;
    pl.parent = (st.w && st.w[0] && st.w[0][0]) || cfg.at[0];
    return pl;
  }
  // baby fit: slice the baby-shaped mesh (morph applied, bones at their baby rest) and push the band out where the
  // bigger baby head would come through it; the tag pivot goes to the baby band
  function collarBabyMesh(ag, pl, bt) {
    const nv = bt.pos.length / 3, P = new Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      let ox = 0, oy = 0, oz = 0;
      for (let k = 0; k < 4; k++) {
        const w = bt.sw[v * 4 + k]; if (!w) continue;
        const mp = ag.maps[bt.si[v * 4 + k]];
        // (round 10: a baby.rebind morph already carries the whole offset, the bone offsets are not added again)
        if (!ag.B.rebind) { ox += w * (mp.c1.x - mp.c0.x); oy += w * (mp.c1.y - mp.c0.y); oz += w * (mp.c1.z - mp.c0.z); }
      }
      P[v * 3] = bt.pos[v * 3] + bt.mor[v * 3] + ox; P[v * 3 + 1] = bt.pos[v * 3 + 1] + bt.mor[v * 3 + 1] + oy; P[v * 3 + 2] = bt.pos[v * 3 + 2] + bt.mor[v * 3 + 2] + oz;
    }
    const a1 = ag.byName[pl.cfg.at[0]].c1, b1 = ag.byName[pl.cfg.at[1]].c1;
    const T = b1.clone().sub(a1).normalize(), S = new THREE.Vector3(1, 0, 0).addScaledVector(T, -T.x).normalize();
    if (pl.cfg.tilt) T.applyAxisAngle(S, pl.cfg.tilt);
    const Nv = new THREE.Vector3().crossVectors(T, S);
    // where the skin under the band goes in the baby (each outline point through its own bone maps)
    const map = (p, w, o) => { o.set(0, 0, 0); for (const [n, ww] of w) o.addScaledVector(babyApply(ag.byName[n], p, _v1), ww); return o; };
    const q = new THREE.Vector3(), Pb = [[], []], C = new THREE.Vector3();
    for (let e = 0; e < 2; e++) for (let j = 0; j <= COLLAR_N; j++) {
      q.copy(pl.C).addScaledVector(pl.T, e ? pl.hw : -pl.hw).add(pl.dir(pl.ths[j], _v2).multiplyScalar(pl.re[e][j]));
      Pb[e].push(map(q, pl.w[e][j], new THREE.Vector3()));
      if (j < COLLAR_N) C.addScaledVector(Pb[e][j], 0.5 / COLLAR_N);
    }
    const k = a1.distanceTo(b1) / Math.max(1e-6, ag.byName[pl.cfg.at[0]].c0.distanceTo(ag.byName[pl.cfg.at[1]].c0));
    // optional (sculpted birds, whose baby has its own shape): babyAt moves the baby's band along the neck (same
    // 0..1 between the two bones as at[2]) and hug lets it come in as well as go out, so it sits on the baby's neck
    if (pl.cfg.babyAt != null) {
      pl.shiftB = T.clone().multiplyScalar((pl.cfg.babyAt - pl.cfg.at[2]) * a1.distanceTo(b1));
      C.add(pl.shiftB);
    }
    const mr = pl.cfg.babyMaxR != null ? pl.cfg.babyMaxR : pl.cfg.maxR;
    const sl = [-1, 0, 1].map((s) => meshSlice(P, bt.idx, null, C.clone().addScaledVector(T, s * pl.hw * k), T, S, Nv, pl.ths, null, mr));
    pl.push = [[], []];
    const rsl = pl.ths.map((_, j) => Math.max(sl[0][j].r, sl[1][j].r, sl[2][j].r));
    // a hugging band follows the neck's outline smoothed around the ring (no zigzag over small bumps)
    const sm = (a) => (pl.cfg.hug ? a.map((_, j) => { let t = 0; for (let d = -2; d <= 2; d++) t += a[(((j + d) % COLLAR_N) + COLLAR_N) % COLLAR_N]; return t / 5; }) : a);
    const rsm = sm(rsl);
    // a tapered band: each edge on its own slice (and the middle one)
    const rse = pl.cfg.taper ? [0, 2].map((s) => sm(pl.ths.map((_, j) => Math.max(sl[s][j].r, sl[1][j].r)))) : null;
    for (let e = 0; e < 2; e++) for (let j = 0; j <= COLLAR_N; j++) {
      const rs = rse ? rse[e][j] : rsm[j];
      _v3.subVectors(Pb[e][j], C);
      if (pl.shiftB) _v3.add(pl.shiftB);
      _v3.addScaledVector(T, -_v3.dot(T));
      pl.push[e].push(pl.cfg.hug ? rs - _v3.length() : Math.max(0, rs - _v3.length()));
    }
    const tj = Math.round(fract(pl.cfg.tag / TAU) * COLLAR_N), mp = ag.byName.ctag;
    mp.c1.copy(C).add(_v4.copy(S).multiplyScalar(Math.sin(pl.cfg.tag)).addScaledVector(Nv, Math.cos(pl.cfg.tag)).multiplyScalar(Math.max(sl[0][tj].r, sl[1][tj].r, sl[2][tj].r) + (pl.gap + pl.thick) * Math.max(1.25, pl.cfg.babyK || 0)));
    // (round 10: baby.tagK shrinks the tag for a baby far smaller than the adult)
    mp.M = m3.scale(Math.max(1.25, pl.cfg.babyK || 0) * (ag.B.tagK || 1));
  }
  function collarGeoMesh(A) {
    const pl = A.cplan, N = COLLAR_N, bt = newBatch(A.ag), dep = pl.thick * 0.8, sp = A.spec.shell;
    const pos = [], nrm = [], col = [], wts = [], idx = [], outN = [], push = [], lift = [], ex = [];
    const furOn = !!(sp && sp.model && pl.fl && Math.max(...pl.fl) > 0.02);
    const P = new THREE.Vector3(), D = new THREE.Vector3();
    // babyK (optional): the baby's band is this much thicker and wider than the adult's, before the body scale
    const bk = pl.cfg.babyK ? pl.cfg.babyK - 1 : 0;
    const exAdd = (D, ro, e) => ex.push(bk * (D.x * ro + pl.T.x * (e ? pl.hw : -pl.hw)), bk * (D.y * ro + pl.T.y * (e ? pl.hw : -pl.hw)), bk * (D.z * ro + pl.T.z * (e ? pl.hw : -pl.hw)));
    for (let j = 0; j <= N; j++) {
      pl.dir(pl.ths[j], D);
      for (let e = 0; e < 2; e++) {
        P.copy(pl.C).addScaledVector(pl.T, e ? pl.hw : -pl.hw).addScaledVector(D, pl.re[e][j]);
        const w = pl.w[e][j], inner = P.clone().addScaledVector(D, pl.gap - dep), outer = P.clone().addScaledVector(D, pl.gap + pl.thick);
        const tn = pl.T.clone().multiplyScalar(e ? 1 : -1);
        // lift (optional): how far up the fur the band rides, instead of COLLAR_LIFT (a chick's long down: the band sinks in)
        const v = e ? [[outer, tn, 0.72, 1], [inner, tn, 0.72, 0.4]] : [[inner, tn, 0.72, 0.4], [outer, tn, 0.72, 1]], up = furOn ? sp.len * pl.fl[j] * (pl.cfg.lift == null ? COLLAR_LIFT : pl.cfg.lift) : 0;
        for (const qq of v) { pos.push(qq[0].x, qq[0].y, qq[0].z); nrm.push(qq[1].x, qq[1].y, qq[1].z); col.push(qq[2]); wts.push(w); outN.push(D.x, D.y, D.z); push.push(pl.push ? pl.push[e][j] : 0); lift.push(D.x * up * qq[3], D.y * up * qq[3], D.z * up * qq[3]); exAdd(D, qq[0] === outer ? pl.gap + pl.thick : pl.gap - dep, e); }
        pos.push(outer.x, outer.y, outer.z); nrm.push(D.x, D.y, D.z); col.push(1); wts.push(w); outN.push(D.x, D.y, D.z); push.push(pl.push ? pl.push[e][j] : 0); lift.push(D.x * up, D.y * up, D.z * up); exAdd(D, pl.gap + pl.thick, e);
      }
    }
    for (let j = 0; j < N; j++) {
      const a = j * 6, b = a + 6;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
      idx.push(a + 2, a + 5, b + 2, a + 5, b + 5, b + 2);
      idx.push(a + 3, a + 4, b + 3, a + 4, b + 4, b + 3);
    }
    const nb = pos.length / 3;
    pushPart(bt, { pos, nrm, idx, weights: (v) => wts[v], fluff: false }, A.boneIndex, () => [0, 0], (v) => [col[v], col[v], col[v]], false);
    const r = pl.tagR, rr = r * 0.34, H = pl.hang;
    for (const qq of [torusPart([H.x, H.y - rr * 0.6, H.z], rr, rr * 0.24, 7, 3), discPart([H.x, H.y - rr * 1.45 - r, H.z], r, r * 0.16, 14)]) {
      qq.weights = () => [['ctag', 1]]; qq.fluff = false; pushPart(bt, qq, A.boneIndex, () => [1, 0], () => [1, 1, 1], false);
    }
    const g = batchGeometry(bt, true), m = g.morphAttributes.position[0];
    const sb = pl.shiftB || new THREE.Vector3();
    for (let v = 0; v < nb; v++) m.setXYZ(v, m.getX(v) + outN[v * 3] * push[v] + sb.x + ex[v * 3], m.getY(v) + outN[v * 3 + 1] * push[v] + sb.y + ex[v * 3 + 1], m.getZ(v) + outN[v * 3 + 2] * push[v] + sb.z + ex[v * 3 + 2]);
    const lf = new Float32Array(g.attributes.position.count * 3);
    lf.set(lift);
    g.morphAttributes.position.push(new THREE.Float32BufferAttribute(lf, 3));
    g.boundingSphere = A.geos[0].geo.boundingSphere;
    A.collarShellOn = furOn;
    return (A.collarGeo = g);
  }
  // shared per species: band slice + tag, uv.x = 1 on metal; morph 0 baby, morph 1 lift onto the fur shells
  function collarGeo(A) {
    if (A.collarGeo) return A.collarGeo;
    if (A.cplan.mesh) return collarGeoMesh(A);
    const pl = A.cplan, spec = A.spec, sp = spec.shell, N = COLLAR_N, bt = newBatch(A.ag);
    const shellOn = !!(sp && sp.parts && sp.parts.includes(pl.fp.name));
    const P = new THREE.Vector3(), Nn = new THREE.Vector3(), lift = [], outN = [];
    const pos = [], nrm = [], col = [], wts = [], idx = [];
    const edges = [pl.s - pl.hw, pl.s + pl.hw], dep = pl.thick * 0.8;
    const T = [];
    for (const s of edges) { ringAt(pl.L, s, _cr); _v4.subVectors(ringAt(pl.L, Math.min(pl.L.len, s + 0.002), { C: new THREE.Vector3(), S: new THREE.Vector3(), N: new THREE.Vector3() }).C, _cr.C); T.push(_v4.lengthSq() > 1e-14 ? _v4.clone().normalize() : new THREE.Vector3(0, 0, 1)); }
    for (let j = 0; j <= N; j++) {
      const th = (j / N) * TAU, fl = shellOn ? collarFl(spec, pl, th) : 0;
      const up = shellOn ? sp.len * fl * COLLAR_LIFT : 0;
      for (let e = 0; e < 2; e++) {
        loftSurf(pl.fp, pl.L, edges[e], th, P, Nn);
        P.addScaledVector(Nn, pl.clear[e][j]);
        const w = pl.wAt(edges[e]), inner = P.clone().addScaledVector(Nn, pl.gap - dep), outer = P.clone().addScaledVector(Nn, pl.gap + pl.thick);
        const tn = T[e].clone().multiplyScalar(e ? 1 : -1);
        // side face (inner, outer) then the top edge
        const v = e ? [[outer, tn, 0.72, 1], [inner, tn, 0.72, 0.4]] : [[inner, tn, 0.72, 0.4], [outer, tn, 0.72, 1]];
        for (const q of v) { pos.push(q[0].x, q[0].y, q[0].z); nrm.push(q[1].x, q[1].y, q[1].z); col.push(q[2]); wts.push(w); lift.push(Nn.x * up * q[3], Nn.y * up * q[3], Nn.z * up * q[3]); outN.push(Nn.x, Nn.y, Nn.z); }
        pos.push(outer.x, outer.y, outer.z); nrm.push(Nn.x, Nn.y, Nn.z); col.push(1); wts.push(w); lift.push(Nn.x * up, Nn.y * up, Nn.z * up); outN.push(Nn.x, Nn.y, Nn.z);
      }
    }
    // per column: 0 back inner, 1 back outer, 2 back top, 3 front side outer, 4 front side inner, 5 front top
    for (let j = 0; j < N; j++) {
      const a = j * 6, b = a + 6;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
      idx.push(a + 2, a + 5, b + 2, a + 5, b + 5, b + 2);
      idx.push(a + 3, a + 4, b + 3, a + 4, b + 4, b + 3);
    }
    const band = { pos, nrm, idx, weights: (v) => wts[v], fluff: false };
    const nb = pos.length / 3;
    pushPart(bt, band, A.boneIndex, (v) => [0, 0], (v) => [col[v], col[v], col[v]], false);
    // tag on a split ring, in rest root space at the hang point
    const r = pl.tagR, rr = r * 0.34, H = pl.hang;
    const parts = [torusPart([H.x, H.y - rr * 0.6, H.z], rr, rr * 0.24, 7, 3), discPart([H.x, H.y - rr * 1.45 - r, H.z], r, r * 0.16, 14)];
    for (const q of parts) { q.weights = () => [['ctag', 1]]; q.fluff = false; pushPart(bt, q, A.boneIndex, () => [1, 0], () => [1, 1, 1], false); }
    const g = batchGeometry(bt, true);
    // babies: the band rides on top of the down (birds, kits) and clears a bigger head
    {
      const m = g.morphAttributes.position[0], f = A.ag.fluff * 1.3;
      for (let v = 0; v < nb; v++) {
        const j = Math.floor(v / 6), e = Math.floor((v % 6) / 3), k = f + pl.clearB[e][j];
        m.setXYZ(v, m.getX(v) + outN[v * 3] * k, m.getY(v) + outN[v * 3 + 1] * k, m.getZ(v) + outN[v * 3 + 2] * k);
      }
    }
    const lf = new Float32Array(g.attributes.position.count * 3);
    lf.set(lift);
    g.morphAttributes.position.push(new THREE.Float32BufferAttribute(lf, 3));
    g.boundingSphere = A.geos[0].geo.boundingSphere;
    A.collarShellOn = shellOn;
    return (A.collarGeo = g);
  }
  // band color from the caller; the tag is gold, or silver on yellow and orange bands
  function collarCompile(sh) {
    Object.assign(sh.uniforms, this.userData.aa);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vAaMet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAaMet = uv.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAaMet;\nuniform vec3 aaBand;\nuniform vec3 aaTag;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= mix(aaBand, aaTag, vAaMet);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.3, vAaMet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = 0.55 * vAaMet;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // no environment map in the game: a soft fake sky reflection keeps the metal bright
  float aaF = pow(1.0 - saturate(dot(normal, geometry.viewDir)), 2.0);
  reflectedLight.indirectSpecular += vAaMet * diffuseColor.rgb * (0.35 + 0.65 * aaF) * (irradiance * RECIPROCAL_PI + 0.15);
}`);
  }
  const collarMats = {};
  function collarMat(c) {
    if (collarMats[c]) return collarMats[c];
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, vertexColors: true });
    const band = linColor(c), hsl = {};
    new THREE.Color(c).getHSL(hsl);
    const silver = hsl.h > 0.07 && hsl.h < 0.19 && hsl.s > 0.35 && hsl.l > 0.3;
    m.userData.aa = { aaBand: { value: band }, aaTag: { value: linColor(silver ? 0xD4D8DE : 0xE9B740) } };
    m.onBeforeCompile = collarCompile;
    return (collarMats[c] = m);
  }
  // visibility and morphs (age, fur shells) for the rig's current state
  function syncCollar(R, A) {
    const m = R.collarM;
    if (!m) return;
    const on = R.collarC != null && R.detail > 0;
    // coming back into view: the tag starts hanging still instead of swinging from stale motion
    if (on && !m.visible) R.ct.init = false;
    m.visible = on;
    const sp = A.spec.shell, baby = R.age < 0.4;
    const shells = R.detail === 2 && A.collarShellOn && !!shellGeo(A, 2) && !(sp.babyOnly && !baby);
    m.morphTargetInfluences[0] = 1 - R.age;
    m.morphTargetInfluences[1] = shells ? (baby ? sp.babyLen || 1.5 : 1) : 0;
    R.collarLift = m.morphTargetInfluences[1] * (A.collarLiftAt || 0);
  }
  function setCollar(R, A, c) {
    if (typeof c === 'string') c = new THREE.Color(c).getHex();
    const on = typeof c === 'number' && isFinite(c) && !!A.cplan;
    R.collarC = on ? (c & 0xffffff) : null;
    if (on && !R.collarM) {
      const m = new THREE.SkinnedMesh(collarGeo(A), collarMat(R.collarC));
      m.castShadow = false; m.receiveShadow = false;
      R.root.add(m);
      m.bind(R.skel, R.meshes[0].bindMatrix);
      R.collarM = m;
      R.ct = { dir: new THREE.Vector3(0, -1, 0), vel: new THREE.Vector3(), pp: new THREE.Vector3(), pv: new THREE.Vector3(), spd: 0, init: false };
      // fur lift of the tag pivot: the band's lift at the tag angle
      const pl = A.cplan, sp = A.spec.shell;
      A.collarLiftAt = A.collarShellOn ? sp.len * (pl.mesh ? pl.flTag : collarFl(A.spec, pl, pl.cfg.tag)) * (pl.cfg.lift == null ? COLLAR_LIFT : pl.cfg.lift) : 0;
    }
    if (R.collarM) { if (on) R.collarM.material = collarMat(R.collarC); syncCollar(R, A); }
    if (on) { R.ct.init = false; collarUpdate(R, A, 0, null); }
  }
  // hang the tag: gravity (root space), kept on the outside of the neck, springing behind the pivot's motion
  const _cq = new THREE.Quaternion(), _cq2 = new THREE.Quaternion(), _cg = new THREE.Vector3(), _cn = new THREE.Vector3(), _cp = new THREE.Vector3();
  const _cx = new THREE.Vector3(), _cy = new THREE.Vector3(), _cz = new THREE.Vector3(), _ct = new THREE.Vector3(), _cm = new THREE.Matrix4();
  function collarUpdate(R, A, dt, st) {
    const C = R.ct, tag = R.bones.ctag, pl = A.cplan;
    tag.position.copy(tag.userData.p0).addScaledVector(pl.nOut, R.collarLift || 0);
    rootQuat(tag.parent, R.root, _cq);
    _cn.copy(pl.nOut).applyQuaternion(_cq);
    _cg.set(0, -1, 0).applyQuaternion(_cq2.copy(R.root.quaternion).invert());
    rootPos(tag, R.root, _cp);
    _ct.copy(_cg);
    if (!C.init || !(dt > 0)) {
      C.pp.copy(_cp); C.pv.set(0, 0, 0); C.vel.set(0, 0, 0); C.spd = st ? +st.speed || 0 : 0; C.init = true;
      C.dir.copy(_cg);
    } else {
      // pivot acceleration in root space (animation) plus the body speeding up or slowing down
      _cx.subVectors(_cp, C.pp).divideScalar(dt);
      _cy.subVectors(_cx, C.pv).divideScalar(dt);
      C.pp.copy(_cp); C.pv.copy(_cx);
      const spd = st ? +st.speed || 0 : 0;
      _cy.z += (spd - C.spd) / dt; C.spd = spd;
      if (_cy.lengthSq() > 400) _cy.setLength(20);
      _ct.multiplyScalar(9.8).addScaledVector(_cy, -0.3).normalize();
    }
    // never into the neck: clamp the direction to a cone around the outward normal (it lies along the fur instead)
    const keep = (v) => {
      const k = v.dot(_cn);
      if (k >= 0.3) return;
      v.addScaledVector(_cn, -k);
      if (v.lengthSq() < 1e-8) v.set(0, -1, 0).addScaledVector(_cn, _cn.y);
      if (v.lengthSq() < 1e-8) v.set(0, 0, -1).addScaledVector(_cn, _cn.z);
      v.normalize().multiplyScalar(0.954).addScaledVector(_cn, 0.3);
    };
    keep(_ct);
    if (dt > 0 && C.init) {
      const n = Math.min(8, Math.ceil(dt / 0.016)), h = dt / n;
      for (let i = 0; i < n; i++) {
        _cz.subVectors(_ct, C.dir).multiplyScalar(110 * h);
        C.vel.add(_cz).multiplyScalar(1 - Math.min(0.9, 5 * h));
        C.dir.addScaledVector(C.vel, h).normalize();
      }
    } else C.dir.copy(_ct);
    keep(C.dir);
    // low animals (and babies, whose tags are a bit bigger): the tag swings forward instead of into the ground
    if (_cg.y < -0.8) {
      const len = pl.tagLen * lerp(1.25, 1, R.age), lim = clamp((_cp.y - 0.003) / len, -1, 1);
      if (C.dir.y < -lim) {
        _cz.set(C.dir.x, 0, C.dir.z);
        if (_cz.lengthSq() < 1e-6) _cz.set(_cn.x, 0, _cn.z);
        if (_cz.lengthSq() < 1e-6) _cz.set(0, 0, 1);
        _cz.normalize().multiplyScalar(Math.sqrt(Math.max(0, 1 - lim * lim)));
        C.dir.set(_cz.x, -lim, _cz.z);
        C.vel.y = Math.max(0, C.vel.y);
      }
    }
    // basis: hang along -Y, face (+Z) out from the neck
    _cy.copy(C.dir).negate();
    _cz.copy(_cn).addScaledVector(_cy, -_cn.dot(_cy));
    if (_cz.lengthSq() < 1e-6) _cz.set(0, 0, 1).addScaledVector(_cy, -_cy.z);
    _cz.normalize();
    _cx.crossVectors(_cy, _cz);
    _cm.makeBasis(_cx, _cy, _cz);
    tag.quaternion.setFromRotationMatrix(_cm).premultiply(_cq.invert());
  }

  const ANIM = { legged: animLegged, bird: animBird, snake: animSnake };

  // ---------- round 10: the butterfly and caterpillar animators ----------
  // Butterfly: wing bones turn about the body's long axis (+ up). Flight comes in bursts of quick flaps with short
  // glides on raised wings, the body bobbing up with each downstroke and along a rising and sinking path; on the ground
  // the wings close upright over the back and now and then open slowly to bask; to drink it lowers its head and
  // uncoils the proboscis (a chain of four bones curled in a spiral the rest of the time).
  function animButterfly(R, A) {
    const P = A.spec.anim, B = R.bones;
    const S = { fph: R.rnd * TAU, burst: R.rnd * 3, flap: 0, fly: 0, eat: 0, spd: 0, ph: R.rnd, bask: 0, look: 0, flick: 0 };
    moodInit(S, R.rnd);
    const hips = B.hips, head = B.head, hip0 = hips.userData.p0;
    const wings = [['fwL', 1, true], ['fwR', -1, true], ['hwL', 1, false], ['hwR', -1, false]].map(([n, sd, fore]) => ({ b: B[n], sd, fore }));
    const prob = P.prob.map((n) => B[n]), abd = P.abd.map((n) => B[n]), ants = P.ants.map((n) => B[n]);
    const legs = P.legs.map((n, i) => ({ b: B[n], sd: n.endsWith('L') ? 1 : -1, off: (i % 2) * 0.5 + (i < 2 ? 0 : 0.25) }));
    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const mode = st.mode || 'ground', sleeping = mode === 'sleep', flying = mode === 'fly' || mode === 'air';
      moodUpdate(R, S, st, dt);
      const it = S.it, sl = sstep(0, 1, S.sleep), sick = S.sick, hap = S.happy * (1 - S.sleep), idle = st.idle || 0;
      spring(S, 'fly', flying ? 1 : 0, 6, dt);
      spring(S, 'eat', eatEnvelope(st.eat || 0), 5, dt);
      S.spd = damp(S.spd, sleeping ? 0 : Math.abs(st.speed || 0), 5, dt);
      const vy = st.vy || 0, cyc = P.burst[0] + P.burst[1];
      S.burst += dt;
      const bp = fract(S.burst / cyc), flapping = mode === 'air' || vy > 0.4 || bp < P.burst[0] / cyc ? 1 : 0;
      spring(S, 'flap', flapping, 9, dt);
      S.fph += TAU * P.rate * dt * (0.35 + 0.65 * S.flap) * (1 + 0.2 * hap);
      const fl = S.fly;
      // wings: in flight flapping or held up in a gliding V; on the ground closed upright, basking open now and then
      // (the first opening soon after it stops, then open for most of each spell)
      const baskF = fract(Math.max(0, idle - 2) / P.baskEvery), baskOn = sstep(1.5, 2.5, idle) * (1 - S.eat) * (1 - sl) * (1 - fl);
      S.bask = damp(S.bask, baskOn * (1 - sstep(0.62, 0.74, baskF)), 1.1, dt);
      S.flick = damp(S.flick, hap * (1 - fl) * Math.max(0, Math.sin(it * 11)), 12, dt);
      const restA = lerp(P.closedA, P.baskA, S.bask) - S.flick * 40 - sick * 14;
      for (const w of wings) {
        const lag = w.fore ? 0 : 0.35, k = w.fore ? 1 : 0.9;
        const flapA = P.flapMid + P.flapAmp * k * Math.sin(S.fph - lag);
        const a = lerp(restA, lerp(P.glideA, flapA, S.flap), fl);
        // the forewing sweeps forward a little as it rises; at rest it tucks back into the hind wing
        const sweep = w.fore ? (fl * (4 - 8 * Math.cos(S.fph)) * S.flap - (1 - fl) * 4) : 0;
        w.b.rotation.set(0, w.sd * sweep * DEG, w.sd * a * DEG);
      }
      // body: rises with each downstroke and along the burst (up while flapping, sinking as it glides)
      const bob = fl * (-P.bob * Math.sin(S.fph) * S.flap + P.bobPath * (S.flap - 0.5));
      const br = Math.sin(it * 1.3 + R.rnd * 9) * 0.0002 * (1 - fl);
      hips.position.set(hip0.x, hip0.y + bob + br + fl * 0.004, hip0.z);
      hips.rotation.set(-fl * (P.pitch + 0.1 * Math.cos(S.fph) * S.flap) + S.eat * 0.12 + sick * 0.05, 0, 0);
      // abdomen: swings against the wingbeat in flight, hangs a little at rest
      for (let i = 0; i < abd.length; i++) abd[i].rotation.set(fl * (0.18 * Math.sin(S.fph + 0.6) * S.flap + 0.1) + (1 - fl) * 0.04 + sick * 0.12, 0, 0);
      // head: looks about, tips down to drink
      const lookOn = sstep(1.0, 2.5, idle) * (1 - S.eat) * (1 - sl) * (1 - fl);
      S.look = damp(S.look, lookTarget(it, R.rnd, 2.6, 0.35) * lookOn, 3, dt);
      head.rotation.set(S.eat * 0.38 + sl * 0.15 + sick * 0.15, S.look, 0);
      // proboscis: curled up except while drinking (each bone turns the chain further into the spiral)
      const unc = sstep(0.2, 0.9, S.eat);
      for (let i = 0; i < prob.length; i++) prob[i].rotation.set((i === 0 ? P.coil * 0.55 : P.coil) * (1 - unc) + 0.05 * unc * Math.sin(it * 4 + i), 0, 0);
      // antennae: held up and forward, swept back in flight, lowered asleep; a slow wave now and then
      for (let i = 0; i < 2; i++) {
        const sd = i === 0 ? 1 : -1, wv = Math.sin(it * 1.7 + i * 1.3) * 0.08 * (1 - sl);
        ants[i].rotation.set(fl * 0.35 + sl * 0.35 + sick * 0.3 + wv, sd * (0.05 - fl * 0.12), sd * 0.04 * Math.sin(it * 0.9 + i));
      }
      // legs: step when walking, tucked up in flight
      const L = 0.006;
      S.ph += (S.spd / L) * dt * (1 - fl);
      const mv = sstep(0.003, 0.02, S.spd) * (1 - fl);
      for (const lg of legs) {
        const q = TAU * (S.ph + lg.off);
        lg.b.rotation.set(-fl * 0.9 + Math.max(0, Math.sin(q)) * 0.25 * mv, lg.sd * (Math.cos(q) * 0.3 * mv), -lg.sd * fl * 0.4);
      }
      setEyes(R, 1);
    };
  }
  // Caterpillar: root level segment bones laid out along the body (head to tail), placed each frame. A crawl is a
  // wave of lifted, stretched segments that runs from the rear to the head, its phase advancing with the distance
  // walked; the front end rears up and sways to look about, dips to munch, and the tentacles wave.
  function animCrawl(R, A) {
    const P = A.spec.anim, B = R.bones, names = P.names, N = names.length;
    const segs = names.map((n) => B[n]), head = B.head, tents = P.tents.map((n) => B[n]);
    const S = { ph: R.rnd, spd: 0, eat: 0, look: 0, lean: 0, lift: 0, air: 0 };
    moodInit(S, R.rnd);
    const xs = new Float32Array(N + 1), ys = new Float32Array(N + 1), zs = new Float32Array(N + 1);
    const NZ = new THREE.Vector3(0, 0, -1);
    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const t = st.t || 0, mode = st.mode || 'ground', sleeping = mode === 'sleep';
      moodUpdate(R, S, st, dt);
      const it = S.it, sl = sstep(0, 1, S.sleep), sick = S.sick, hap = S.happy * (1 - S.sleep), idle = st.idle || 0;
      S.spd = damp(S.spd, sleeping ? 0 : Math.abs(st.speed || 0), 4, dt);
      spring(S, 'eat', eatEnvelope(st.eat || 0), 6, dt);
      S.air = damp(S.air, mode === 'air' || mode === 'fly' ? 1 : 0, 8, dt);
      S.lean = damp(S.lean, clamp(st.turn || 0, -3, 3), 3, dt);
      const { z0, dz, r } = P, Lw = N * dz * 0.9;
      // one wave per body length of travel (at most about 4 a second: the game lets it go faster than a real one),
      // a slow idle ripple when still
      const moving = sstep(0.002, 0.008, S.spd);
      S.ph += (Math.min(S.spd / Lw, 2.6) + (1 - moving) * 0.05 * (1 - sl)) * dt * 1.6;
      const lookOn = sstep(1.0, 2.5, idle) * (1 - S.eat) * (1 - sl);
      S.look = damp(S.look, lookTarget(it, R.rnd, 3.0, 0.45) * lookOn + Math.sin(it * 4) * 0.25 * hap, 2, dt);
      S.lift = damp(S.lift, (lookOn * 0.0045 + hap * 0.004) * (1 - 0.7 * sick) - S.eat * 0.0012, 2, dt);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        // the wave: a lifted hump that travels forward (toward u = 0) as the phase grows
        const q = fract(S.ph + u * P.span), hump = q < 0.3 ? Math.sin((q / 0.3) * PI) : 0;
        const amp = P.lift * (0.35 + 0.65 * moving) * (1 - sl);
        xs[i] = S.lean * 0.012 * u * u + Math.sin(it * 0.8 + u * 3) * 0.0004 * (1 - moving) + sl * 0.006 * Math.sin(u * PI) * (R.rnd < 0.5 ? 1 : -1);
        ys[i] = r + hump * amp + (i < 3 ? S.lift * (1 - i / 3) : 0);
        zs[i] = z0 - i * dz + hump * amp * 0.6;
      }
      for (let i = 0; i < N; i++) {
        const b = segs[i];
        b.position.set(xs[i], ys[i], zs[i]);
        _v1.set(xs[i + 1] - xs[i], ys[i + 1] - ys[i], zs[i + 1] - zs[i]).normalize();
        b.quaternion.setFromUnitVectors(NZ, _v1);
      }
      // head: ahead of the first segment; looks about, munches (quick nods) when eating
      _v1.set(xs[0] - xs[1], 0, zs[0] - zs[1]).normalize();
      const yaw = Math.atan2(_v1.x, _v1.z) + S.look;
      const pitch = -S.lift * 60 + S.eat * (0.35 + 0.12 * Math.sin(t * 14)) + sick * 0.2 + sl * 0.2;
      head.position.set(xs[0], ys[0] - r * 0.05, zs[0] + 0.003);
      head.rotation.set(pitch, yaw, 0, 'YXZ');
      // tentacles: a slow wave, faster when happy, drooping when sick or asleep
      for (let i = 0; i < tents.length; i++) {
        const sd = i % 2 ? -1 : 1, w = Math.sin(it * (1.4 + i * 0.3) + i) * 0.25 * (1 + hap) * (1 - 0.6 * sl);
        tents[i].rotation.set(w + sick * 0.4 + sl * 0.3, 0, sd * 0.1 * Math.sin(it * 0.9 + i));
      }
      setEyes(R, 1);
    };
  }
  ANIM.butterfly = animButterfly;
  ANIM.crawl = animCrawl;

  // ===== round 14: narwhal =====
  // A whale's body (anim.type 'whale', only the narwhal): no legs, a spine from the chest back to the flukes and forward
  // to the head. It moves only the body's own parts: the whole body's pitch while diving is the rig root's rotation.x
  // (set by the game), and the strokes, bends and rolls here ride on top of it.
  // - in the water ('swim' at the surface, 'dive' under it): fluke strokes, up and down, a wave running back along the
  //   body, faster and bigger with speed; a slow hover with small beats when still; bending and banking into turns,
  //   the flippers steering; at the surface the head is held up a little (the blowhole out, the tusk tip clear)
  // - 'ground' (stranded on ice or a beach): a slow side-to-side flop, the tail lifting now and then
  // - 'sleep': logging still, a slow breathing rise; eating: a head dip and a quick snap; happy: a slow roll right over
  //   in the water, a playful tail lift on the ground
  function animWhale(R, A) {
    const P = A.spec.anim, B = R.bones;
    const sp = P.spine.map((n) => B[n]), N = sp.length, chest = sp[0], neck = B[P.front[0]], head = B[P.front[1]];
    const fls = [[B.flipperL, 1], [B.flipperR, -1]];
    const S = { ph: R.rnd * TAU, fph: R.rnd * TAU, gph: R.rnd * TAU, spd: 0, amp: 0.3, water: 1, surf: 0, eat: 0, bend: 0, look: 0, vy: 0, hapT: 0, roll: 0, rollDir: R.rnd < 0.5 ? 1 : -1, lift: 0 };
    moodInit(S, R.rnd);
    chest.rotation.order = 'YXZ';
    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const mode = st.mode || 'ground', sleeping = mode === 'sleep', wet = mode === 'swim' || mode === 'dive' || sleeping || !!st.swimSleep;
      moodUpdate(R, S, st, dt);
      const it = S.it, sl = sstep(0, 1, S.sleep), sick = S.sick, hap = S.happy * (1 - S.sleep), idle = st.idle || 0;
      spring(S, 'water', wet ? 1 : 0, 2.2, dt);
      spring(S, 'surf', mode === 'swim' || sleeping ? 1 : 0, 2, dt);
      spring(S, 'eat', eatEnvelope(st.eat || 0), 7, dt);
      S.spd = damp(S.spd, sleeping ? 0 : Math.abs(st.speed || 0), 3, dt);
      S.bend = damp(S.bend, clamp(st.turn || 0, -2.5, 2.5), 3, dt);
      S.vy = damp(S.vy, mode === 'dive' ? clamp(st.vy || 0, -4, 4) : 0, 3, dt);
      const W = S.water, G = 1 - W, U = S.spd, moving = sstep(0.15, 1.2, U), eat = S.eat;
      // the stroke: beats a second from the speed (about a third of the speed in rig m/s, a slow hover when still),
      // bigger with speed; asleep only a breath
      const rate = lerp(P.hover, Math.max(P.hover, U * P.rate), moving) * (1 - 0.35 * sick) * (1 - sl);
      S.ph += TAU * rate * dt;
      const ampT = (lerp(0.3, 1.0, sstep(0.2, 3.2, U)) + 0.15 * sstep(4.5, 7, U)) * (1 - 0.3 * sick) * (1 - sl) * (1 - 0.6 * eat);
      S.amp = damp(S.amp, ampT, 2, dt);
      // happy in the water: now and then a slow roll right over (one way, then the other next time); on the ground the tail
      // lifts and waves instead
      // (a roll under way finishes when the happiness ends: a full turn and none look the same, so it stops there)
      let rp = (S.hapT % 6.5) / 6.5;
      if ((hap > 0.4 && W > 0.5) || (S.hapT > 0 && rp > 0.06 && rp < 0.64)) S.hapT += dt; else S.hapT = 0;
      rp = (S.hapT % 6.5) / 6.5;
      S.roll = S.hapT > 0 ? TAU * sstep(0.08, 0.62, rp) * (Math.floor(S.hapT / 6.5) % 2 ? -S.rollDir : S.rollDir) : 0;
      // the ground: a slow flop from side to side (faster if it scoots along), the tail lifting twice a flop
      S.gph += TAU * (0.28 + 0.35 * sstep(0.05, 0.6, U)) * dt * (1 - 0.8 * sl);
      const flopK = (1 - 0.85 * sl) * (0.7 + 0.3 * sstep(0.05, 0.6, U)), flop = Math.sin(S.gph) * flopK, tlift = (0.5 - 0.5 * Math.cos(2 * S.gph)) * (1 - 0.85 * sl) + hap * (0.6 + 0.4 * Math.sin(it * 3.2));
      // look about when idle (a whale's neck turns only a little)
      const lookOn = sstep(1.5, 3, idle) * (1 - eat) * (1 - sl);
      S.look = damp(S.look, lookTarget(it, R.rnd, 3.6, 0.12) * lookOn, 2, dt);
      // a head dip and a quick snap when eating
      const snap = Math.sin(PI * sat(((st.eat || 0) - 0.45) / 0.17));
      const bnd = S.bend * W, sn = sneezeCurve(S.snT);
      for (let i = 0; i < N; i++) {
        const b = sp[i];
        const stroke = S.amp * P.wave[i] * Math.sin(S.ph - P.lag[i]) * W;
        // stranded: the back rests on the belly, the tail stock sags and lifts
        const gx = G * (i === 0 ? 0 : i === 1 ? -0.1 + 0.1 * tlift : i === 2 ? -0.12 + 0.17 * tlift : i === 3 ? -0.1 + 0.15 * tlift : 0.12 + 0.1 * Math.sin(S.gph * 2 + 1.2));
        const gy = G * flopK * [0.02, 0.07, 0.11, 0.15, 0.2][Math.min(i, 4)] * Math.sin(S.gph - 0.45 * i);
        // logging asleep: the flukes hang a little; diving or rising: the tail trails the turn of the body
        const sx = sl * W * (i === N - 1 ? 0.08 : i > 1 ? 0.02 : 0) - (i > 1 ? S.vy * 0.012 : 0);
        b.rotation.x = stroke + gx + sx + (i === N - 1 ? hap * G * 0.2 * Math.sin(it * 6) : 0);
        b.rotation.y = bnd * P.bend[i] + gy;
        b.rotation.z = 0;
      }
      // the chest: banks into turns, rolls when happy, rises and falls a little with each beat and with the breath
      const c0 = chest.userData.p0;
      chest.rotation.z = -clamp(bnd * P.bank, -0.4, 0.4) + S.roll;
      chest.rotation.x += -S.surf * P.swimHead[0] * (1 - sl * 0.5) + sick * 0.03;
      chest.position.set(c0.x, c0.y + S.amp * 0.018 * Math.sin(S.ph + 0.5) * W + sl * 0.014 * Math.sin(it * 0.9) + G * 0.006 * Math.abs(flop), c0.z + 0.04 * eat);
      // the neck and the head: held up at the surface, the head's little counter-pitch to the stroke, turning with the
      // body, dipping and snapping to eat
      const hx = -S.surf * (1 - sl * 0.6) - S.vy * 0.015;
      neck.rotation.set(hx * P.swimHead[1] + eat * 0.12 - S.amp * 0.02 * Math.sin(S.ph + 0.9) * W - G * 0.04 * tlift + sick * 0.06, bnd * P.neckBend[0] + S.look * 0.5, 0);
      head.rotation.set(hx * P.swimHead[2] + eat * 0.16 - snap * 0.22 + sn * 0.5 + sick * 0.06 + G * 0.03, bnd * P.neckBend[1] + S.look + G * flop * -0.05, 0);
      // the flippers: tucked a little in a fast stroke, out and sculling slowly in a hover, the inside one down in a turn,
      // pitched with the dive, flat on the ground, drooping asleep
      for (const [f, sd] of fls) {
        if (!f) continue;
        const scull = Math.sin(S.fph + (sd > 0 ? 0 : 1.3));
        const flap = W * (S.amp * 0.06 * Math.sin(S.ph + 0.8) + (1 - moving) * 0.1 * scull * (1 - sl)) - sd * bnd * 0.1 - G * 0.18 - sl * 0.06 + hap * W * 0.15 * Math.sin(it * 2.2);
        const sweep = W * (moving * 0.18 - 0.05) + G * 0.1 * flop * sd;
        const pitch = W * ((1 - moving) * 0.25 * Math.sin(S.fph + (sd > 0 ? 1.6 : 2.9)) * (1 - sl) - S.vy * 0.06 + bnd * sd * 0.12);
        f.rotation.set(pitch, sd * sweep, sd * flap);
      }
      S.fph += TAU * 0.35 * dt;
      setEyes(R, eyeOpen(S, it, R.rnd));
    };
  }
  ANIM.whale = animWhale;

  // ===== round 15: manatee =====
  // The manatee swims like the narwhal (animWhale: slow up and down strokes of its paddle, a hover with the flippers
  // sculling, turning and banking, the tail trailing the dive, a roll when happy, a flop when stranded) with its own
  // steps on top:
  // - the big upper lip (the snout bone) never quite still: it twitches and works now and then, and eating it grips
  //   and pulls (the lips work the plants in) while the flippers sweep in toward the mouth, one then the other; no snap
  // - the head turns more (a manatee has a neck it can bend), and at the surface tips up a little so the nostrils on
  //   top of the snout come out for a breath
  // - asleep it rests low in the water, the back just awash, and every half minute or so rises slowly for a breath
  //   and sinks back
  function animManatee(R, A) {
    const base = animWhale(R, A), B = R.bones, P = A.spec.anim;
    const head = B[P.front[1]], neck = B[P.front[0]], snout = B.snout, chest = B[P.spine[0]];
    const fls = [[B.flipperL, 1], [B.flipperR, -1]];
    const S = { lip: 0, lipT: 1 + R.rnd * 3, lipPh: 0, eat: 0, sl: 0, br: 0, brT: 8 + R.rnd * 20, surf: 0, t: R.rnd * 50 };
    return function update(dt, st) {
      base(dt, st);
      dt = clamp(dt || 0, 0, 0.1);
      const mode = st.mode || 'ground', sleeping = mode === 'sleep', e = st.eat || 0;
      S.t += dt;
      spring(S, 'eat', eatEnvelope(e), 7, dt);
      spring(S, 'sl', sleeping ? 1 : 0, 0.8, dt);
      spring(S, 'surf', mode === 'swim' || sleeping ? 1 : 0, 2, dt);
      // undo the whale's quick snap when eating (a manatee grazes, it does not snap)
      const snap = Math.sin(PI * sat((e - 0.45) / 0.17));
      if (head) head.rotation.x += snap * 0.22;
      // the lip: small twitches every few seconds, working steadily while it eats
      S.lipT -= dt;
      if (S.lipT <= 0) { S.lipT = 1.5 + Math.random() * 4; S.lipPh = 0.0001; }
      if (S.lipPh > 0) { S.lipPh += dt / 0.6; if (S.lipPh >= 1) S.lipPh = 0; }
      const tw = S.lipPh > 0 ? Math.sin(PI * S.lipPh) * Math.sin(S.lipPh * 18) : 0;
      const work = S.eat * Math.sin(S.t * 9.5), grip = S.eat * (0.5 + 0.5 * Math.sin(S.t * 4.75));
      if (snout) {
        snout.rotation.set(0.05 * tw * (1 - S.eat) + 0.12 * work - 0.06 * grip, 0.04 * tw, 0);
        const p0 = snout.userData.p0; if (p0) snout.position.set(p0.x, p0.y - 0.006 * grip, p0.z + 0.01 * work);
      }
      // eating: the head dips a little more and nods with the lips; the flippers sweep in toward the mouth in turn
      if (head) head.rotation.x += S.eat * (0.1 + 0.05 * Math.sin(S.t * 4.75));
      for (const [f, sd] of fls) {
        if (!f) continue;
        const k = S.eat * (0.6 + 0.4 * Math.sin(S.t * 2.4 + (sd > 0 ? 0 : PI)));
        f.rotation.y += -sd * 0.55 * k;      // forward, in front of the chest
        f.rotation.z += sd * 0.25 * k;       // lifted toward the mouth
        f.rotation.x += -0.3 * k;
      }
      // asleep: low in the water, rising slowly for a breath now and then (the nostrils up), then sinking back
      if (sleeping) { S.brT -= dt; if (S.brT <= 0) { S.br += dt / 7; if (S.br >= 1) { S.br = 0; S.brT = 25 + Math.random() * 20; } } }
      else { S.br = 0; S.brT = 8 + Math.random() * 10; }
      const breath = S.br > 0 ? Math.sin(PI * S.br) : 0;
      if (chest && chest.userData.p0) chest.position.y += S.sl * (-0.13 + 0.15 * breath);
      if (neck) neck.rotation.x -= S.sl * breath * 0.08;
      if (head) head.rotation.x -= S.sl * breath * 0.1 + S.surf * (1 - S.sl) * 0.04;
    };
  }
  ANIM.manatee = animManatee;
  // round 15: manatee (end of the animator)

  // ===== round 18: the bottlenose dolphin =====
  // The dolphin swims like the narwhal (animWhale: quicker strokes, a hover, turning and banking, the tail trailing the
  // dive, a roll when happy). New: the leap ('air', 60_actors Leap): out of the water the beats stop, the body is held in
  // a curve along the arc (the head and the flukes a little down from the middle), the flippers tucked; the game pitches
  // the whole body along the arc (the rig root). Coming back in, the beats start again.
  function animDolphin(R, A) {
    const base = animWhale(R, A), B = R.bones, P = A.spec.anim;
    const sp = P.spine.map((n) => B[n]), neck = B[P.front[0]], head = B[P.front[1]];
    const fls = [[B.flipperL, 1], [B.flipperR, -1]];
    const st2 = {}, S = { air: 0 }, ARCH = [0, 0.5, 0.9, 1, 0.7];
    return function update(dt, st) {
      dt = clamp(dt || 0, 0, 0.1);
      const leap = st.mode === 'air';
      spring(S, 'air', leap ? 1 : 0, leap ? 7 : 4, dt);
      // (in the air the whale's animator would take it for stranded on the ground: it is told it swims under the water)
      let s = st;
      if (leap) { Object.assign(st2, st); st2.mode = 'dive'; st2.vy = 0; s = st2; }
      base(dt, s);
      const a = S.air;
      if (a < 0.001) return;
      const arch = 0.07;
      for (let i = 1; i < sp.length; i++) sp[i].rotation.x = sp[i].rotation.x * (1 - 0.8 * a) - a * arch * ARCH[i];
      if (neck) neck.rotation.x += a * arch * 0.5;
      if (head) head.rotation.x += a * arch * 0.4;
      for (const [f, sd] of fls) if (f) { f.rotation.z = f.rotation.z * (1 - a) + sd * a * 0.12; f.rotation.y = f.rotation.y * (1 - a) + sd * a * 0.2; }
    };
  }
  ANIM.dolphin = animDolphin;
  // round 18: the bottlenose dolphin (end of the animator)

  // ===== round 16: big and water birds (flamingo, peafowl, ostrich, penguin, puffin) =====
  // round 16: the American flamingo, about 1.4 m tall (a girl 0.88 of that): vivid pink-orange, black flight feathers
  // that show when it flies, long pink legs, a long S neck, a thick bent pink bill with a black tip. It rests and sleeps
  // standing on one leg (anim.oneLeg), feeds with its head upside down in the water sweeping the bill from side to side
  // (eatElev, anim.eatSweep) and flies with its neck and legs stretched out. The chick: gray down, a straight dark bill.
  SPEC.flamingo = () => {
    const xL = 0.062;
    const K = { pink: hex(0xEC6450), deep: hex(0xD8432F), pale: hex(0xF08C78), black: hex(0x171515), leg: hex(0xE0626E), bill: hex(0xEFD2C8) };
    const wing = (atlas, folded, pos) => stdWing({
      s: 1.5, sh: [0.075, 0.96, 0.1], prim: 1.0, wid: 1.0, tip: 0.45, atlas,
      folded, foldedPos: pos,
      featherFold: { tert: [116, 106], sec: [106, 91], prim: [97, 88] },
      flap: { amp: 48, rate: 3.0, upFold: 0.3, twist: 10, glide: 3 },
      cells: atlas ? { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3 } : { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 2, pcov: 2 },
    });
    const W = wing(false, { roll: -16, yaw: 2, pitch: 2 }, [0, 0, -0.03]);
    const WA = wing(true, { roll: -24, yaw: 4, pitch: 1 }, [-0.03, -0.02, -0.04]);
    const toes = [{ a: -26, len: 0.075, r: 0.0055 }, { a: 0, len: 0.088, r: 0.006 }, { a: 26, len: 0.072, r: 0.0055 }, { a: 180, len: 0.012, r: 0.003, back: true, lift: 0.01 }];
    const foot = [xL, 0.02, 0.02];
    return {
      size: { length: 0.8, height: 1.4, radius: 0.16, eyeHeight: 1.36 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'feather', tile: 0.04, amt: 0.1, bump: 0.25 },
      shell: { parts: ['body', 'head'], len: 0.008, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.86, 0.0],
        ['tail', 'hips', 0, 0.9, -0.24],
        ['neck', 'hips', 0, 0.93, 0.21],
        ['neck2', 'neck', 0, 1.09, 0.34],
        ['neck3', 'neck2', 0, 1.25, 0.27],
        ['neck4', 'neck3', 0, 1.36, 0.17],
        ['head', 'neck4', 0, 1.38, 0.21],
        ['thighL', 'hips', xL - 0.012, 0.83, -0.02, 1],
        ['shinL', 'thighL', xL, 0.75, 0.06, 1],
        ['hmetaL', 'shinL', xL, 0.39, -0.03, 1],
        ['hpawL', 'hmetaL', xL, 0.02, 0.02, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'neck3', 'neck4', 'head'], blend: 0.04, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.92, -0.32, 0.02, 0.015, 0.015],
          [0, 0.91, -0.25, 0.07, 0.05, 0.06],
          [0, 0.88, -0.12, 0.11, 0.09, 0.11],
          [0, 0.86, 0.02, 0.12, 0.1, 0.12],
          [0, 0.88, 0.14, 0.1, 0.09, 0.11],
          [0, 0.93, 0.22, 0.05, 0.05, 0.06],
          [0, 1.02, 0.3, 0.032, 0.032, 0.032],
          [0, 1.1, 0.33, 0.026, 0.026, 0.026],
          [0, 1.2, 0.3, 0.022, 0.022, 0.022],
          [0, 1.3, 0.22, 0.02, 0.02, 0.02],
          [0, 1.36, 0.18, 0.022, 0.022, 0.022],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap0: 3, cap1: 2, capLen1: 0.6, dtile: 0.35, keys: [
          [0, 1.39, 0.16, 0.022, 0.022, 0.022],
          [0, 1.4, 0.19, 0.027, 0.028, 0.026],
          [0, 1.395, 0.22, 0.022, 0.023, 0.02],
          [0, 1.38, 0.245, 0.014, 0.016, 0.014],
        ] },
        { name: 'leg', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.01, segs: 8, cap0: 2, cap1: 2, dkind: 'scale', dtile: 0.35, keys: [
          [xL, 0.75, 0.05, 0.03, 0.03, 0.03],
          [xL, 0.66, 0.035, 0.011, 0.011, 0.011],
          [xL, 0.4, -0.028, 0.009, 0.01, 0.01],
          [xL, 0.37, -0.026, 0.009, 0.009, 0.009],
          [xL, 0.2, -0.004, 0.0068, 0.0068, 0.0068],
          [xL, 0.03, 0.018, 0.007, 0.007, 0.007],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.02, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.075, 0.96, 0.1, 0.022, 0.012, 0.012],
          [0.2, 0.96, 0.096, 0.024, 0.011, 0.011],
          [0.35, 0.96, 0.092, 0.018, 0.008, 0.008],
          [0.46, 0.96, 0.09, 0.01, 0.005, 0.005],
        ] },
      ],
      paint(P, C) {
        const fine = noise(P.x * 300, P.y * 300, P.z * 300);
        switch (P.part) {
          case 'body': case 'wcov': cset(C, K.pink); cmix(C, K.pale, sstep(0.95, 1.2, P.y) * 0.5); cmix(C, K.deep, sstep(0.3, 0.8, P.ny) * sstep(0.2, -0.1, P.z) * 0.4); break;
          case 'head': cset(C, K.pale); cmix(C, K.pink, 0.4); break;
          case 'leg': cset(C, K.leg); C.ro = 0.55; break;
        }
        if (P.part !== 'leg') { cmul(C, 0.94 + 0.1 * fine); C.ro = 0.86; }
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.85,
        list: md ? [
          ...WA.feathers,
          ...tailFan('tail', [0, 0.925, -0.3], 7, 0.11, 0.04, 16, 4, 5, { dx: 0.02, dz: 0.01, taper: 0.25, curl: 0.04 }),
        ] : [
          ...W.feathers,
          ...tailFan('tail', [0, 0.92, -0.3], 7, 0.12, 0.045, 20, 4, 3, { dx: 0.03, dz: 0.01, taper: 0.25, curl: 0.05 }),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC);
          if (k === 0 || k === 1) vane(s, t, C, K.black, hex(0x2A2624), hex(0x3A3432));
          else vane(s, t, C, K.pink, K.deep, K.pale);
        },
        babyPaint: downFeather(hex(0x9A9692), hex(0xB8B4AE)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, col: 0xEFD2C8, babyCol: 0x3A3634, keys: [
          [0, 1.39, 0.235, 0.014, 0.016, 0.018, 2.4],
          [0, 1.385, 0.28, 0.012, 0.012, 0.015, 2.5],
          [0, 1.36, 0.31, 0.01, 0.01, 0.012, 2.5],
          [0, 1.33, 0.325, 0.008, 0.008, 0.008, 2.4],
          [0, 1.31, 0.33, 0.005, 0.005, 0.005, 2.2],
        ] },
        ...babyC(birdToes(foot, toes, 0xD8737C, 'hpawL'), 0x6A6462),
        ...babyC([birdWeb(foot, toes, 0xCF6A72, 'hpawL')], 0x5E5856),
      ],
      accentRough: 0.45,
      // the sculpted flamingo: the folded wing's blades tucked under the sculpted wing; asleep the neck laid back over
      // the body with the head on the back
      modelSpec: {
        anim: { wing: WA.wing },
        baby: { muzzle: 0.5, fluff: 0, wing: 0.05, eye: 1.0, neck: [0.5, 1.5] },
      },
      eyes: [{ bone: 'head', p: [0.02, 1.405, 0.205], r: 0.0058, dir: [0.9, 0.2, 0.3], iris: 0xE8D86A, irisR: 0.8, pupilR: 0.35, babyIris: 0x1E140E }],
      mouth: [0, 1.31, 0.33],
      anim: {
        type: 'bird', walk: 1.0, run: 3.0, stride: 0.5, strideMax: 1.5, duty: [0.62, 0.45], lift: 0.08, flex: 1.0,
        bob: 0.01, waddle: 0.015, yawSway: 0.02,
        neck: ['neck', 'neck2', 'neck3', 'neck4', 'head'], neckDist: [0.3, 0.26, 0.2, 0.14, 0.1], eatPitch: 0.3, eatDrop: 0.04, eatMax: 3.0, peck: 0, eatY: 0.0,
        eatElev: [-70, -92, -100, -100, -135], drinkElev: [-70, -92, -100, -100, -135],
        flyElev: [10, 6, 4, 2, -14], flyPitch: 0.04, floatDepth: 0,
        tail: 'tail', tailWag: 0.1, wing: W.wing, canFly: true, flyLegs: [-0.1, -0.98, 0.3], flyFlex: 1.5, jumpFlap: 0.6,
        lookAmp: 0.5, lookDist: [0.25, 0.25, 0.2, 0.15, 0.15],
        sleepNeck: [[-0.39, -0.09], [-0.56, -0.08], [-0.93, -0.11], [-0.88, -0.12], [-0.96, -0.13]], sitDrop: 0,
        // round 16: rests and sleeps standing on one leg (the other folded up under the belly), sweeps its upside-down
        // bill from side to side as it feeds
        oneLeg: { rest: 6, foot: [0.62, 0.2], flex: -2.2 }, eatSweep: [0.35, 1.6],
      },
      baby: { head: 1.5, muzzle: 0.55, eye: 1.1, neck: [0.5, 1.4], body: [1.12, 1.15, 0.9], leg: [0.75, 1.5], tail: 0.35, wing: 0.4, fluff: 0.012 },
      // chick: soft gray down, a straight dark bill, thick gray legs
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x6A6462)); return; }
        downPaint(C, P, hex(0x9C9894), 0.1);
        cmix(C, hex(0xC4C0BA), sstep(-0.3, -0.8, P.ny) * 0.5);
        C.ro = 0.95;
      },
    };
  };

  // round 16: the emperor penguin, about 1.1 m tall, built upright like the owl: black back and head, white belly,
  // yellow-orange ear patches fading to pale yellow on the upper breast, a long black bill with an orange stripe below.
  // The flippers are the wing bones with no feathers (sculpted paddles that hang at its sides and beat under the water).
  // It waddles, slides on its belly on snow and ice (anim.slide, st.slide from poseBody), floats and dives lying level
  // (anim.dive). The chick: fluffy silver-gray down, a black head with a white face mask.
  SPEC.penguin = () => {
    const xL = 0.085;
    const K = { black: hex(0x1A1D22), white: hex(0xF1EFE8), yellow: hex(0xF0B030), pale: hex(0xF4E6B4), bill: hex(0x16171A), plate: hex(0xEE7A3E) };
    // the flippers: three arm bones and no feather bones; hanging down at the sides when folded
    const W = birdWing({
      sh: [0.15, 0.72, 0.0], arm: [0.06, 0.1, 0.17],
      fold: { hum: 0, elb: 0, wri: 0 }, spread: { roll: 0, yaw: 6, pitch: 0 },
      folded: { roll: -78, yaw: -10, pitch: 4 }, foldedPos: [-0.01, -0.01, -0.01],
      flap: { amp: 55, rate: 2.2, upFold: 0.0, twist: 14, glide: 3 },
      sets: [],
    });
    const toes = [{ a: -24, len: 0.06, r: 0.009, claw: 0.016 }, { a: 0, len: 0.07, r: 0.0095, claw: 0.018 }, { a: 24, len: 0.058, r: 0.009, claw: 0.016 }];
    const foot = [xL, 0.012, 0.05];
    return {
      size: { length: 0.5, height: 1.1, radius: 0.22, eyeHeight: 0.99 },
      tex: [256, 256], rough: 0.7,
      detail: { kind: 'feather', tile: 0.02, amt: 0.05, bump: 0.12 },
      shell: { parts: ['body', 'head'], len: 0.01, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.38, -0.02],
        ['tail', 'hips', 0, 0.15, -0.17],
        ['neck', 'hips', 0, 0.8, 0.02],
        ['neck2', 'neck', 0, 0.91, 0.045],
        ['head', 'neck2', 0, 0.98, 0.06],
        ['thighL', 'hips', xL - 0.01, 0.22, 0.0, 1],
        ['shinL', 'thighL', xL, 0.13, 0.05, 1],
        ['hmetaL', 'shinL', xL, 0.06, 0.02, 1],
        ['hpawL', 'hmetaL', xL, 0.012, 0.05, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2'], blend: 0.05, segs: 16, cap0: 3, capLen0: 0.6, keys: [
          [0, 0.05, 0.0, 0.08, 0.06, 0.06],
          [0, 0.15, 0.01, 0.16, 0.16, 0.16],
          [0, 0.32, 0.015, 0.19, 0.2, 0.19],
          [0, 0.5, 0.015, 0.18, 0.19, 0.18],
          [0, 0.68, 0.01, 0.14, 0.15, 0.14],
          [0, 0.82, 0.01, 0.1, 0.1, 0.1],
          [0, 0.92, 0.03, 0.075, 0.075, 0.075],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.6, keys: [
          [0, 0.99, 0.0, 0.055, 0.06, 0.055],
          [0, 1.0, 0.06, 0.065, 0.065, 0.06],
          [0, 0.99, 0.12, 0.04, 0.04, 0.035],
        ] },
        { name: 'flip', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.03, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.15, 0.72, 0.0, 0.03, 0.012, 0.012],
          [0.25, 0.72, 0.0, 0.045, 0.009, 0.009],
          [0.4, 0.72, 0.0, 0.035, 0.007, 0.007],
          [0.47, 0.72, -0.01, 0.012, 0.004, 0.004],
        ] },
        { name: 'leg', mirror: true, bones: ['hmetaL', 'hpawL'], blend: 0.01, segs: 8, cap0: 2, cap1: 2, keys: [
          [xL, 0.08, 0.02, 0.022, 0.022, 0.022],
          [xL, 0.03, 0.04, 0.02, 0.018, 0.018],
        ] },
      ],
      paint(P, C) {
        const fine = noise(P.x * 300, P.y * 300, P.z * 300);
        switch (P.part) {
          case 'body': {
            // white belly in front, black back; the ear patch's yellow fading down the upper breast
            const fr = sstep(-0.05, 0.25, P.nz + 0.15 * (0.75 - P.y));
            cset(C, K.black); cmix(C, K.white, fr * sstep(0.88, 0.8, P.y));
            cmix(C, K.pale, fr * sstep(0.6, 0.78, P.y) * sstep(0.9, 0.8, P.y) * 0.8);
            break;
          }
          case 'head': cset(C, K.black); cmix(C, K.yellow, sstep(0.3, 0.7, Math.abs(P.nx)) * sstep(0.02, -0.03, P.z - 0.06) * sstep(1.01, 0.96, P.y) * 0.9); break;
          case 'flip': cset(C, K.black); cmix(C, K.white, sstep(0.2, -0.4, P.ny) * 0.8); break;
          case 'leg': cset(C, hex(0x202124)); C.ro = 0.6; break;
        }
        cmul(C, 0.95 + 0.08 * fine); if (P.part !== 'leg') C.ro = 0.62;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.7,
        list: [...tailFan('tail', [0, 0.16, -0.18], 7, 0.1, 0.03, 14, -60, 0, { dx: 0.02, dz: 0.005, taper: 0.3, curl: 0.0 })],
        paint(u, t, C) { const s = fract(u * FNC); vane(s, t, C, K.black, hex(0x2A2E34), hex(0x34383E)); },
        babyPaint: downFeather(hex(0x9EA2A6), hex(0xBCC0C4)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, col: 0x17181B, keys: [
          [0, 0.985, 0.115, 0.016, 0.014, 0.016, 2.2],
          [0, 0.98, 0.16, 0.012, 0.01, 0.012, 2.3],
          [0, 0.97, 0.2, 0.008, 0.007, 0.008, 2.3],
          [0, 0.958, 0.225, 0.004, 0.004, 0.004, 2.1],
        ] },
        ...babyC(birdToes(foot, toes, 0x202124, 'hpawL'), 0x3A3C40),
      ],
      accentRough: 0.4,
      modelSpec: { baby: { muzzle: 0.55, fluff: 0, eye: 1.0 } },
      eyes: [{ bone: 'head', p: [0.042, 1.005, 0.1], r: 0.0075, dir: [0.85, 0.15, 0.5], iris: 0x3A2418, irisR: 0.85, pupilR: 0.45, rim: 0x0A0806 }],
      mouth: [0, 0.958, 0.225],
      anim: {
        type: 'bird', walk: 0.45, run: 1.3, stride: 0.13, strideMax: 1.6, duty: [0.62, 0.5], lift: 0.025, flex: 0.6,
        bob: 0.012, waddle: 0.16, yawSway: 0.12,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.45, 0.35, 0.2], eatPitch: 0.75, eatDrop: 0.02, eatMax: 2.2, peck: 0.12, peckRate: 1.5, eatY: 0.03,
        flyElev: [0, 0, 0], flyPitch: 1.4, floatDepth: 0.5,
        tail: 'tail', tailWag: 0.12, wing: W.wing, canFly: false, jumpFlap: 0.6, runPitch: 0.06, standTail: 0,
        lookAmp: 0.9, lookPeriod: 3.6,
        sleepNeck: [[0.35, 0], [0.45, 0], [0.4, 0]], sitDrop: 0.18,
        // round 16: under the water (and floating) it lies level with its flippers beating and its feet trailing; on snow
        // and ice it toboggans on its belly when it runs
        dive: { pitch: 1.45, elev: [4, 2, -6], surf: [62, 48, 0], legs: [-0.05, -0.92, 0.3, 0.12], rate: 1.0, amp: 1.0, fold: 0, flat: true },
        slide: { pitch: 1.5, drop: 0.5, fold: 0.45, rate: 0.7, legs: [-0.1, -0.95, 0.3, 0.3] },
      },
      baby: { head: 1.6, muzzle: 0.5, eye: 1.05, neck: [0.6, 1.2], body: [1.15, 0.86, 1.12], leg: [0.85, 1.3], tail: 0.3, wing: 0.55, fluff: 0.015 },
      // chick: fluffy silver-gray down, a black head with a white face mask
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x3A3C40)); return; }
        downPaint(C, P, hex(0xA4A8AC), 0.1);
        if (P.part === 'head') { cset(C, hex(0x1E2024)); cmix(C, hex(0xF2F2EE), sstep(0.2, 0.6, Math.abs(P.nx)) * sstep(0.0, 0.4, P.nz) * 0.95); }
        C.ro = 0.95;
      },
    };
  };

  // round 16: the Atlantic puffin, about 30 cm, built level like the chickadee (standPitch stands it upright): black
  // back, crown and collar, a pale gray-white face, white below, orange feet, the big summer bill striped blue-gray,
  // yellow and red-orange. Fast whirring wingbeats; it floats like a duck and dives with its wings half open, beating
  // (anim.dive). The puffling: dark gray fluff.
  SPEC.puffin = () => {
    const xL = 0.029;
    const K = { black: hex(0x16171A), white: hex(0xF2F0EA), face: hex(0xD8D8D2), orange: hex(0xF06A28), red: hex(0xE0451E), blue: hex(0x7C8C9C), yellow: hex(0xF2C230) };
    const wing = (atlas, folded, pos) => stdWing({
      s: 0.5, sh: [0.03, 0.122, 0.04], prim: 0.95, wid: 0.85, tip: 0.35, atlas,
      folded, foldedPos: pos,
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 58, rate: 9, upFold: 0.35, twist: 10, glide: 3 },
      cells: atlas ? { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 } : { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3 },
    });
    const W = wing(false, { roll: -40, yaw: 3, pitch: -6 }, [0.004, 0.0, -0.004]);
    const WA = wing(true, { roll: -46, yaw: 3, pitch: -6 }, [0.005, 0.0, -0.004]);
    const toes = [{ a: -24, len: 0.03, r: 0.0026, claw: 0.005 }, { a: 0, len: 0.036, r: 0.0028, claw: 0.0055 }, { a: 24, len: 0.03, r: 0.0026, claw: 0.005 }, { a: 180, len: 0.006, r: 0.0018, back: true, lift: 0.003 }];
    const foot = [xL, 0.004, 0.012];
    return {
      size: { length: 0.3, height: 0.24, radius: 0.07, eyeHeight: 0.2 },
      tex: [256, 256], rough: 0.75,
      detail: { kind: 'feather', tile: 0.012, amt: 0.06, bump: 0.15 },
      shell: { parts: ['body', 'head'], len: 0.004, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.1, 0.0],
        ['tail', 'hips', 0, 0.112, -0.085],
        ['neck', 'hips', 0, 0.122, 0.062],
        ['head', 'neck', 0, 0.15, 0.078],
        ['thighL', 'hips', xL - 0.004, 0.088, 0.0, 1],
        ['shinL', 'thighL', xL, 0.062, 0.02, 1],
        ['hmetaL', 'shinL', xL, 0.034, -0.008, 1],
        ['hpawL', 'hmetaL', xL, 0.004, 0.012, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'head'], blend: 0.015, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.118, -0.1, 0.012, 0.01, 0.008],
          [0, 0.112, -0.07, 0.035, 0.03, 0.03],
          [0, 0.104, -0.03, 0.05, 0.042, 0.045],
          [0, 0.102, 0.01, 0.053, 0.045, 0.048],
          [0, 0.108, 0.045, 0.045, 0.042, 0.042],
          [0, 0.125, 0.07, 0.036, 0.036, 0.034],
          [0, 0.145, 0.08, 0.032, 0.032, 0.03],
        ] },
        { name: 'head', bones: ['head'], segs: 14, cap0: 3, cap1: 2, capLen1: 0.5, keys: [
          [0, 0.152, 0.065, 0.026, 0.026, 0.024],
          [0, 0.156, 0.085, 0.031, 0.03, 0.029],
          [0, 0.154, 0.105, 0.026, 0.026, 0.024],
          [0, 0.15, 0.115, 0.016, 0.018, 0.016],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.004, segs: 6, cap1: 2, keys: [
          [xL - 0.004, 0.086, 0.0, 0.012, 0.012, 0.012],
          [xL, 0.062, 0.018, 0.009, 0.009, 0.009],
          [xL, 0.034, -0.006, 0.0035, 0.0035, 0.0035],
          [xL, 0.006, 0.01, 0.003, 0.003, 0.003],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.006, segs: 6, cap0: 2, cap1: 2, keys: [
          [0.03, 0.122, 0.04, 0.012, 0.006, 0.006],
          [0.07, 0.122, 0.04, 0.012, 0.0055, 0.0055],
          [0.12, 0.122, 0.04, 0.009, 0.004, 0.004],
          [0.15, 0.122, 0.04, 0.004, 0.002, 0.002],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': cset(C, K.black); cmix(C, K.white, sstep(0.0, -0.5, P.ny) * sstep(0.135, 0.12, P.y)); break;
          case 'head': cset(C, K.black); cmix(C, K.face, sstep(0.3, 0.6, Math.abs(P.nx)) * sstep(0.164, 0.156, P.y) * sstep(0.142, 0.148, P.y + 0.0 * P.z)); break;
          case 'leg': cset(C, K.orange); C.ro = 0.55; if (P.y > 0.05) cset(C, K.white); break;
          case 'wcov': cset(C, K.black); break;
        }
        cmul(C, 0.95 + 0.08 * noise(P.x * 900, P.y * 900, P.z * 900));
        if (P.part !== 'leg') C.ro = 0.7;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.75,
        list: [
          ...(md ? WA : W).feathers,
          ...tailFan('tail', [0, 0.114, -0.09], md ? 10 : 8, 0.05, 0.016, 18, -4, 5, { dx: 0.008, dy: 0.003, dz: 0.002, roll: 18, taper: 0.1, curl: 0.03 }),
        ],
        paint(u, t, C) { const s = fract(u * FNC); vane(s, t, C, K.black, hex(0x26282C), hex(0x2E3034)); },
        babyPaint: downFeather(hex(0x4E4A48), hex(0x6A6662)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0xE0451E, babyCol: 0x3A3634, keys: [
          [0, 0.15, 0.108, 0.006, 0.016, 0.018, 2.2],
          [0, 0.147, 0.125, 0.005, 0.012, 0.014, 2.2],
          [0, 0.143, 0.14, 0.0035, 0.007, 0.008, 2.0],
          [0, 0.14, 0.15, 0.0015, 0.003, 0.003, 2.0],
        ] },
        ...babyC(birdToes(foot, toes, 0xF06A28, 'hpawL'), 0x4A4442),
        ...babyC([birdWeb(foot, toes, 0xE85E22, 'hpawL')], 0x403A38),
      ],
      accentRough: 0.4,
      modelSpec: { anim: { wing: WA.wing }, baby: { muzzle: 0.5, fluff: 0, wing: 0.15, eye: 1.0 } },
      eyes: [{ bone: 'head', p: [0.019, 0.16, 0.098], r: 0.0042, dir: [0.9, 0.15, 0.35], iris: 0x1A1410, irisR: 0.9, pupilR: 0.5, rim: 0xC8301E }],
      mouth: [0, 0.14, 0.152],
      anim: {
        type: 'bird', walk: 0.5, run: 1.4, stride: 0.05, strideMax: 1.6, duty: [0.6, 0.48], lift: 0.012, flex: 1.0,
        bob: 0.003, waddle: 0.09, yawSway: 0.07,
        neck: ['neck', 'head'], neckDist: [0.55, 0.45], eatPitch: 0.5, eatDrop: 0.01, eatMax: 2.2, peck: 0.12, peckRate: 2, eatElev: [-50, -85], eatY: 0.008,
        flyElev: [6, -6], flyPitch: 0.0, standPitch: -0.75, standElev: [72, -2], runPitch: 0.1,
        tail: 'tail', tailWag: 0.2, wing: W.wing, canFly: true, flyLegs: [-0.15, -0.9, 1.4], flyFlex: 1.0, jumpFlap: 0.4, flyTail: 0.0, standTail: 0.15,
        floatDepth: 0.055, swimPitch: 0.68, swimElev: [40, -8], paddleY: 0.3, paddleZ: 0.3, swimTail: 0.1,
        lookPeriod: 2.2, lookRate: 6, lookAmp: 1.0,
        sleepNeck: [[0.8, 2.6], [0.45, 0.2]], sleepLevel: 0.5, sleepTail: 0.25, sitDrop: 0.8,
        // round 16: under the water it lies level, its wings half open and beating, its feet trailing
        dive: { pitch: 0.75, elev: [10, -4], legs: [-0.05, -0.95, 0.6, 0.15], rate: 0.35, amp: 0.8, fold: 0.35 },
      },
      baby: { head: 1.4, muzzle: 0.55, eye: 1.08, neck: [0.8, 1.15], body: [1.15, 1.12, 0.95], leg: [0.85, 1.2], tail: 0.3, wing: 0.5, fluff: 0.004 },
      // puffling: dark gray fluff, a paler belly
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x4A4442)); return; }
        downPaint(C, P, hex(0x4E4A48), 0.12);
        cmix(C, hex(0x8A8682), sstep(-0.3, -0.8, P.ny) * 0.5);
        C.ro = 0.95;
      },
    };
  };

  // round 16: the common ostrich, the biggest bird: about 2.4 m to the top of the head. The boy: black body feathers,
  // white wing and tail plumes, a bare pinkish neck and legs; the girl (ostrichf.json, "look": "hen": her own colors)
  // gray-brown. A small head with big lashed eyes and a flat bill, two toes with a big claw. It cannot fly; it runs
  // very fast (a little under the cheetah) with its wings held out for balance (anim.runWings). The chick: striped
  // buff-brown spiky down.
  SPEC.ostrich = () => {
    const xL = 0.15;
    const HEN = (md) => !!md && md.look === 'hen';
    const K = { black: hex(0x1A1817), white: hex(0xF2EFE8), skin: hex(0xD8A098), gray: hex(0x8C7E70), grayDk: hex(0x6A5E52), bill: hex(0xD8B898) };
    const wing = (atlas, folded, pos) => stdWing({
      s: 1.9, sh: [0.19, 1.32, 0.12], prim: 1.0, wid: 1.9, tip: 0.8, atlas,
      folded, foldedPos: pos,
      featherFold: { tert: [118, 110], sec: [110, 96], prim: [100, 92] },
      flap: { amp: 40, rate: 2.2, upFold: 0.2, twist: 8, glide: 3 },
      cells: atlas ? { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 } : { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 2, pcov: 2 },
      spread: { roll: -12, yaw: 10, pitch: 0 },
    });
    const W = wing(false, { roll: -48, yaw: 4, pitch: -8 }, [0.0, -0.02, -0.04]);
    const WA = wing(true, { roll: -42, yaw: 8, pitch: -12 }, [0.09, 0.0, -0.1]);
    const toes = [{ a: -6, len: 0.16, r: 0.028, claw: 0.05, clawCol: 0x3A322C }, { a: 30, len: 0.1, r: 0.02, claw: 0.012, clawCol: 0x3A322C }];
    const foot = [xL, 0.03, 0.06];
    return {
      size: { length: 1.25, height: 2.35, radius: 0.36, eyeHeight: 2.3 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'feather', tile: 0.06, amt: 0.1, bump: 0.25 },
      shell: { parts: ['body', 'head'], len: 0.012, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 1.12, 0.0],
        ['tail', 'hips', 0, 1.24, -0.48],
        ['neck', 'hips', 0, 1.3, 0.34],
        ['neck2', 'neck', 0, 1.62, 0.4],
        ['neck3', 'neck2', 0, 1.96, 0.42],
        ['head', 'neck3', 0, 2.26, 0.44],
        ['thighL', 'hips', xL - 0.03, 1.06, 0.0, 1],
        ['shinL', 'thighL', xL, 0.96, 0.14, 1],
        ['hmetaL', 'shinL', xL, 0.56, -0.08, 1],
        ['hpawL', 'hmetaL', xL, 0.03, 0.06, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck'], blend: 0.08, segs: 16, cap0: 3, capLen0: 0.7, keys: [
          [0, 1.28, -0.62, 0.05, 0.04, 0.04],
          [0, 1.25, -0.5, 0.2, 0.16, 0.18],
          [0, 1.2, -0.25, 0.3, 0.26, 0.24],
          [0, 1.18, 0.0, 0.32, 0.28, 0.24],
          [0, 1.2, 0.2, 0.26, 0.24, 0.22],
          [0, 1.26, 0.34, 0.14, 0.14, 0.14],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'neck3', 'head'], blend: 0.05, segs: 12, keys: [
          [0, 1.3, 0.36, 0.08, 0.08, 0.08],
          [0, 1.6, 0.41, 0.055, 0.055, 0.055],
          [0, 1.95, 0.43, 0.045, 0.045, 0.045],
          [0, 2.24, 0.44, 0.04, 0.04, 0.04],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap0: 3, cap1: 2, capLen1: 0.6, keys: [
          [0, 2.27, 0.42, 0.05, 0.045, 0.04],
          [0, 2.29, 0.47, 0.055, 0.045, 0.04],
          [0, 2.27, 0.53, 0.035, 0.025, 0.025],
        ] },
        { name: 'leg', mirror: true, bones: ['shinL', 'hmetaL', 'hpawL'], blend: 0.02, segs: 10, cap0: 2, cap1: 2, keys: [
          [xL, 0.98, 0.12, 0.09, 0.09, 0.09],
          [xL, 0.8, 0.04, 0.065, 0.065, 0.065],
          [xL, 0.58, -0.07, 0.035, 0.035, 0.035],
          [xL, 0.3, -0.01, 0.026, 0.026, 0.026],
          [xL, 0.05, 0.05, 0.03, 0.03, 0.03],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.03, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.19, 1.32, 0.12, 0.04, 0.02, 0.02],
          [0.35, 1.32, 0.12, 0.04, 0.018, 0.018],
          [0.55, 1.32, 0.12, 0.03, 0.014, 0.014],
          [0.62, 1.32, 0.12, 0.015, 0.008, 0.008],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': cset(C, K.black); break;
          case 'neck': case 'head': cset(C, K.skin); cmix(C, K.gray, 0.35); break;
          case 'leg': cset(C, K.skin); C.ro = 0.55; break;
          case 'wcov': cset(C, K.black); break;
        }
        cmul(C, 0.94 + 0.1 * noise(P.x * 200, P.y * 200, P.z * 200));
        if (P.part !== 'leg') C.ro = 0.85;
      },
      feathers: (rest, md) => {
        const hen = HEN(md);
        const plume = hen ? hex(0xC8BCAE) : K.white, plume2 = hen ? hex(0xA89A8A) : hex(0xE2DED6);
        return {
          tex: [256, 128], rough: 0.9,
          list: [
            ...(md ? WA : W).feathers,
            // the tail: a bunch of soft plumes drooping over the rump
            ...tailFan('tail', [0, 1.25, -0.5], 9, 0.36, 0.13, 40, -40, md ? 5 : 3, { dx: 0.08, dy: 0.03, dz: 0.02, droop: 20, taper: 0.2, curl: 0.25 }),
          ],
          paint(u, t, C) { const s = fract(u * FNC); vane(s, t, C, plume, plume2, plume2); },
          babyPaint: downFeather(hex(0xB89A72), hex(0xD4BC94), hex(0x6A5038)),
        };
      },
      accent: [
        { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0xD8B898, babyCol: 0x9A8A78, keys: [
          [0, 2.272, 0.5, 0.03, 0.012, 0.016, 2.6],
          [0, 2.268, 0.54, 0.028, 0.009, 0.012, 2.6],
          [0, 2.262, 0.575, 0.02, 0.006, 0.008, 2.4],
          [0, 2.258, 0.59, 0.008, 0.004, 0.004, 2.0],
        ] },
        ...babyC(birdToes(foot, toes, 0xC89088, 'hpawL'), 0x9A8A78),
      ],
      accentRough: 0.5,
      modelSpec: (md) => ({ anim: { wing: WA.wing }, baby: { muzzle: 0.6, fluff: 0, wing: 0.2, eye: 1.0 } }),
      eyes: [{ bone: 'head', p: [0.038, 2.29, 0.49], r: 0.022, dir: [0.85, 0.12, 0.5], iris: 0x5A3A1E, irisR: 0.85, pupilR: 0.42, rim: 0x1A1008 }],
      mouth: [0, 2.258, 0.59],
      anim: {
        type: 'bird', walk: 1.4, run: 13.0, stride: 1.15, strideMax: 3.0, duty: [0.6, 0.34], lift: 0.16, flex: 1.4, maxRate: 4,
        bob: 0.025, waddle: 0.02, yawSway: 0.03, runPitch: 0.14,
        neck: ['neck', 'neck2', 'neck3', 'head'], neckDist: [0.32, 0.3, 0.24, 0.14], eatPitch: 0.35, eatDrop: 0.12, eatMax: 2.6, peck: 0.08, peckRate: 1.6, eatElev: [-55, -85, -92, -80], eatY: 0.02,
        tail: 'tail', tailWag: 0.12, wing: W.wing, canFly: false, jumpFlap: 0.6, standTail: 0.1,
        lookAmp: 0.8, lookPeriod: 3.4, walkNeck: 0.06,
        sleepNeck: [[0.25, 0], [0.12, 0], [0.12, 0], [0.55, 0]], sitDrop: 1.0, sleepTail: 0.1,
        // round 16: running, its wings held half out for balance (not beating)
        runWings: 0.55,
      },
      baby: { head: 1.5, muzzle: 0.6, eye: 1.12, neck: [0.4, 1.5], body: [1.12, 1.1, 0.95], leg: [0.8, 1.35], tail: 0.35, wing: 0.4, fluff: 0.02 },
      // chick: spiky buff-brown down with dark brown stripes along the back and the neck
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0x9A8A78)); return; }
        downPaint(C, P, hex(0xC0A078), 0.12);
        cmix(C, hex(0x5A4430), sstep(0.6, 0.9, Math.sin(P.x * 60) * 0.5 + 0.5) * sstep(0.2, 0.7, P.ny) * 0.7);
        C.ro = 0.95;
      },
    };
  };

  // round 16: the Indian peafowl. The peacock: an iridescent blue neck and breast, a fan-shaped crest, a long green
  // train of eyespot feathers (about 1.5 m) that he lifts into a huge shimmering fan to show off (spec.extend: his happy
  // display, and now and then by himself), rufous wing feathers. The train is feather blades on 25 bones of their own
  // (trainC, tr1L..tr12L and their R twins, children of the hips; the species' horn bones, so a chick and a peahen have
  // none: SEX_LOOK horns 0). The peahen (peafowlf.json, "look": "peahen"): brown-gray with a green neck and a small
  // crest. The chick: tan down. Walks a lot, flies only short hops.
  SPEC.peafowl = () => {
    const xL = 0.062;
    const HEN = (md) => !!md && md.look === 'peahen';
    const K = { blue: hex(0x1E4FB0), blueHi: hex(0x2C6CD0), green: hex(0x2E6A3A), bronze: hex(0x7A6A2A), rufous: hex(0xA4502A), buff: hex(0xC8A878), black: hex(0x1A1A18),
      brown: hex(0x8A7158), brownDk: hex(0x5E4A38), white: hex(0xEDEAE2), leg: hex(0x8C8278) };
    const wing = (atlas, folded, pos) => stdWing({
      s: 1.3, sh: [0.09, 0.578, 0.12], prim: 0.9, wid: 1.15, tip: 0.5, atlas,
      folded, foldedPos: pos,
      featherFold: { tert: [112, 104], sec: [104, 90], prim: [96, 88] },
      flap: { amp: 50, rate: 4.5, upFold: 0.3, twist: 10, glide: 3 },
      cells: atlas ? { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3, mcov: 3 } : { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 4, pcov: 3 },
    });
    const W = wing(false, { roll: -38, yaw: 3, pitch: 8 }, [0.012, 0.0, -0.03]);
    const WA = wing(true, { roll: -70, yaw: 0, pitch: 8 }, [0.02, 0.0, -0.03]);
    // the train: 25 rays (bones, the centre one and 12 each side) spread a little behind, sloping down to the ground,
    // each with a column of eyespot feathers (the eyes at the tips, staggered from one ray to the next). The display
    // fans the rays out round a half circle (extend), so the feathers of neighbouring rays fill it between them.
    // (roof: the middle rays slope less than the outer ones, so the train at rest is a low ridge of feathers with its
    // outer edges on the ground, not a flat sheet: from the side it reads as a mass, not a line)
    const TR = { y: 0.52, z: -0.27, spread: 1.1, fan: 7.1, slope: -19, roof: 0.45, n: 12 };
    const trainSlope = (k) => TR.slope + TR.roof * (TR.n - Math.abs(k));
    const trainName = (k) => (k ? 'tr' + Math.abs(k) + (k > 0 ? 'L' : 'R') : 'trainC');
    const trainBones = [['trainC', 'hips', 0, TR.y, TR.z]];
    for (let k = 1; k <= TR.n; k++) trainBones.push(['tr' + k + 'L', 'hips', 0.003 * k, TR.y, TR.z, 1]);
    const trainBlades = () => {
      const out = [];
      for (let k = 0; k <= TR.n; k++) {
        const th = trainSlope(k) * DEG, yaw = k * TR.spread, a = yaw * DEG, tips = k % 2 ? [0.54, 0.78, 1.02, 1.26, 1.5] : [0.42, 0.66, 0.9, 1.14, 1.38, 1.6];
        tips.forEach((tip, j) => {
          // (the shorter feathers near the body lie over the longer ones: up the train, in front of the raised fan)
          const len = 0.36 + 0.04 * j, s = tip - len;
          out.push({ bone: trainName(k), mirror: k > 0, base: [0.003 * k + Math.sin(a) * Math.cos(th) * s, TR.y + Math.sin(th) * s + (6 - j) * 0.003 + (k % 2) * 0.0015, TR.z - Math.cos(a) * Math.cos(th) * s],
            yaw: (90 + yaw) * DEG, pitch: th, roll: 0, len, wid: 0.17, curl: 0.02, cell: fcell(5) });
        });
      }
      return out;
    };
    const trainRoles = {};
    for (let k = -TR.n; k <= TR.n; k++) trainRoles[trainName(k)] = 'horn';
    const toes = [{ a: -30, len: 0.075, r: 0.007, claw: 0.014, clawCol: 0x5A524A }, { a: 0, len: 0.09, r: 0.0075, claw: 0.016, clawCol: 0x5A524A }, { a: 30, len: 0.072, r: 0.007, claw: 0.014, clawCol: 0x5A524A }, { a: 180, len: 0.045, r: 0.006, lift: 0.006, claw: 0.012, clawCol: 0x5A524A }];
    const foot = [xL, 0.012, 0.01];
    // the crest: a little fan of bare shafts with tufted tips, standing up from the crown and leaning back a little
    const crestFan = (hen) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
      const u = i / 4 - 1, hx = 0.5 * u, hz = 0.25, d = Math.atan2(hx, hz), p = Math.atan2(1, Math.hypot(hx, hz));
      return { bone: 'crest', base: [u * 0.008, 0.904, 0.288], yaw: 90 * DEG + d, pitch: p, roll: 0, len: hen ? 0.026 : 0.034, wid: 0.018, curl: 0.0, cell: fcell(6) };
    });
    return {
      size: { length: 1.1, height: 1.05, radius: 0.18, eyeHeight: 1.0 },
      // round 16: the peacock's menu picture: his train up in its fan, seen from in front (a peahen and a chick: as usual)
      icon: (R) => (R.age < 0.6 || !R.trainFan ? null : (R.trainFan(1), { size: 2.9, at: [0, 0.92, -0.25], dir: [0.35, 0.22, 1] })),
      tex: [256, 256], rough: 0.7,
      detail: { kind: 'feather', tile: 0.03, amt: 0.1, bump: 0.25 },
      shell: { parts: ['body', 'head'], len: 0.008, n: 3, babyOnly: true, babyLen: 1, lean: 0.2 },
      bones: [
        ['hips', null, 0, 0.47, 0.0],
        ['tail', 'hips', 0, 0.54, -0.26],
        ['neck', 'hips', 0, 0.56, 0.2],
        ['neck2', 'neck', 0, 0.6789, 0.25],
        ['neck3', 'neck2', 0, 0.7977, 0.27],
        ['head', 'neck3', 0, 0.88, 0.28],
        ['crest', 'head', 0, 0.91, 0.29],
        ['thighL', 'hips', xL - 0.008, 0.42, -0.01, 1],
        ['shinL', 'thighL', xL, 0.33, 0.06, 1],
        ['hmetaL', 'shinL', xL, 0.14, -0.03, 1],
        ['hpawL', 'hmetaL', xL, 0.012, 0.01, 1],
        ...trainBones,
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['tail', 'hips', 'neck', 'neck2', 'neck3', 'head'], blend: 0.04, segs: 14, cap0: 3, capLen0: 0.8, keys: [
          [0, 0.55, -0.34, 0.03, 0.02, 0.02],
          [0, 0.54, -0.26, 0.09, 0.07, 0.08],
          [0, 0.5, -0.12, 0.14, 0.12, 0.13],
          [0, 0.48, 0.02, 0.15, 0.13, 0.14],
          [0, 0.5, 0.14, 0.12, 0.12, 0.12],
          [0, 0.56, 0.21, 0.07, 0.07, 0.07],
          [0, 0.6606, 0.25, 0.045, 0.045, 0.045],
          [0, 0.7794, 0.27, 0.035, 0.035, 0.035],
          [0, 0.8617, 0.275, 0.03, 0.03, 0.03],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap0: 3, cap1: 2, capLen1: 0.6, keys: [
          [0, 0.885, 0.26, 0.025, 0.026, 0.024],
          [0, 0.89, 0.29, 0.03, 0.03, 0.026],
          [0, 0.885, 0.32, 0.022, 0.02, 0.018],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.01, segs: 8, cap1: 2, keys: [
          [xL - 0.008, 0.42, 0.0, 0.045, 0.045, 0.045],
          [xL, 0.33, 0.05, 0.035, 0.035, 0.035],
          [xL, 0.2264, 0.01, 0.014, 0.014, 0.014],
          [xL, 0.1324, -0.028, 0.011, 0.011, 0.011],
          [xL, 0.0181, 0.008, 0.01, 0.01, 0.01],
        ] },
        { name: 'wcov', mirror: true, bones: ['wingL', 'wforeL', 'whandL'], blend: 0.02, segs: 8, cap0: 2, cap1: 2, keys: [
          [0.09, 0.5783, 0.12, 0.025, 0.013, 0.013],
          [0.2, 0.5783, 0.12, 0.026, 0.012, 0.012],
          [0.32, 0.5783, 0.12, 0.02, 0.009, 0.009],
          [0.4, 0.5783, 0.12, 0.01, 0.005, 0.005],
        ] },
      ],
      paint(P, C) {
        switch (P.part) {
          case 'body': cset(C, K.green); cmix(C, K.blue, sstep(0.1, 0.25, P.z) * sstep(0.38, 0.52, P.y)); cmix(C, K.black, sstep(-0.4, -0.8, P.ny) * sstep(0.1, -0.05, P.z)); break;
          case 'head': cset(C, K.blue); break;
          case 'leg': cset(C, K.leg); C.ro = 0.6; if (P.y > 0.34) cset(C, K.buff); break;
          case 'wcov': cset(C, K.buff); break;
        }
        cmul(C, 0.92 + 0.12 * noise(P.x * 300, P.y * 300, P.z * 300));
        if (P.part !== 'leg') C.ro = 0.6;
      },
      feathers: (rest, md) => ({
        tex: [256, 128], rough: 0.62,
        list: [
          ...(md ? WA : W).feathers,
          // the real tail under the train (a peahen's is all there is): stiff brown feathers
          ...tailFan('tail', [0, 0.545, -0.27], 9, HEN(md) ? 0.26 : 0.3, 0.05, 22, HEN(md) ? 8 : -6, 7, { dx: 0.03, dy: 0.01, dz: 0.01, taper: 0.15, curl: 0.04 }),
          ...(HEN(md) ? [] : trainBlades()),
          ...crestFan(HEN(md)),
        ],
        paint(u, t, C) {
          const k = Math.floor(u * FNC), s = fract(u * FNC), e = Math.abs(s - 0.5) * 2;
          switch (k) {
            case 0: vane(s, t, C, K.rufous, hex(0x7A3A20), hex(0x5A2A18)); break;
            case 1: vane(s, t, C, K.black, hex(0x2A2620), hex(0x3A3428)); break;
            case 5: {
              // an eyespot feather: loose bronze-green barbs, at the tip a dark blue heart in turquoise, bronze and gold rings
              vane(s, t, C, K.green, K.bronze, K.bronze);
              const ey = (t - 0.84) / 0.12, r = Math.sqrt(e * e * 1.4 + ey * ey);
              cmix(C, hex(0xC8A040), sstep(1.0, 0.85, r)); cmix(C, hex(0x7A5A22), sstep(0.8, 0.7, r)); cmix(C, hex(0x2AA0A0), sstep(0.66, 0.56, r)); cmix(C, hex(0x1A2A70), sstep(0.45, 0.35, r));
              break;
            }
            case 6: vane(s, t, C, hex(0x3A4A3A), hex(0x2A3A2A)); cmix(C, K.blueHi, sstep(0.75, 0.85, t)); break;
            case 7: vane(s, t, C, K.brown, K.brownDk, K.brownDk); break;
            default: vane(s, t, C, K.buff, K.brownDk, K.brownDk); cmix(C, K.black, sstep(0.55, 0.8, Math.sin(t * 40) * 0.5 + 0.5) * 0.6);
          }
        },
        babyPaint: downFeather(hex(0xC8A878), hex(0xDCC49A)),
      }),
      accent: [
        { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0x8A8072, babyCol: 0x8A7A68, keys: [
          [0, 0.885, 0.31, 0.009, 0.008, 0.008],
          [0, 0.882, 0.33, 0.007, 0.006, 0.006],
          [0, 0.8773, 0.345, 0.004, 0.0035, 0.0035],
          [0, 0.8727, 0.352, 0.0015, 0.0015, 0.0015],
        ] },
        ...babyC(birdToes(foot, toes, 0x8C8278, 'hpawL'), 0xB8A890),
      ],
      accentRough: 0.5,
      modelSpec: (md) => ({ anim: { wing: WA.wing }, baby: { muzzle: 0.55, fluff: 0, wing: 0.15, eye: 1.0 } }),
      eyes: [{ bone: 'head', p: [0.024, 0.8928, 0.3], r: 0.0065, dir: [0.9, 0.12, 0.38], iris: 0x2A1A10, irisR: 0.9, pupilR: 0.48, rim: 0x0A0806 }],
      mouth: [0, 0.8727, 0.352],
      anim: {
        type: 'bird', walk: 0.9, run: 3.5, stride: 0.34, strideMax: 1.8, duty: [0.6, 0.42], lift: 0.05, flex: 1.2,
        bob: 0.01, waddle: 0.03, yawSway: 0.03, headBob: 0.8,
        // (standElev: the neck carried in a gentle S, its base leaning forward, the head held level)
        neck: ['neck', 'neck2', 'neck3', 'head'], neckDist: [0.35, 0.3, 0.22, 0.13], standElev: [44, 80, 72, -8], eatPitch: 0.45, eatMax: 2.4, peck: 0.2, peckRate: 2.2, eatElev: [-35, -70, -85, -85], eatY: 0.025,
        flyElev: [10, 4, 0, -10], flyPitch: 0.05,
        tail: 'tail', tailWag: 0.12, wing: W.wing, canFly: true, flyLegs: [-0.2, -0.8, 1.6], flyFlex: 1.2, jumpFlap: 0.7, runPitch: 0.12,
        lookPeriod: 2.0, lookRate: 6, lookAmp: 0.9, scratch: true,   // (round 19)
        sleepNeck: [[0.9, 2.6], [0.3, 0.3], [0.2, 0.1], [0.3, 0.1]], sitDrop: 0.85,
        crest: 'crest', crestHappy: 0.15, crestFly: -0.2, crestSleep: 0.5,
      },
      baby: { head: 1.6, muzzle: 0.6, eye: 1.1, neck: [0.45, 1.4], body: [1.12, 1.15, 0.92], leg: [0.8, 1.25], tail: 0.25, wing: 0.4, fluff: 0.01, ear: 0.4,
        roles: Object.assign({ crest: 'ear' }, trainRoles) },
      // chick: tan down, paler below, darker on the back
      babyPaint(P, C) {
        if (P.part === 'leg') { cset(C, hex(0xB8A890)); return; }
        downPaint(C, P, hex(0xC8A878), 0.1);
        cmix(C, hex(0x8A6A48), sstep(0.3, 0.8, P.ny) * 0.4);
        cmix(C, hex(0xE6D6B8), sstep(-0.3, -0.8, P.ny) * 0.5);
        C.ro = 0.95;
      },
      // round 16: the peacock's display. A happy moment (a call, being petted) lifts the train into a fan for a few
      // seconds, and he shows off now and then when he stands about; the fan shivers when it is fully up, and the real
      // tail lifts under it. A peahen (no train) and a chick (the train bones are horn bones, scaled away) skip it.
      extend(R, A) {
        if (A.mid === 'peafowlf') return null;
        const B = R.bones, tail = B.tail, hips = B.hips, q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qc = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
        const rays = [];
        for (let k = -TR.n; k <= TR.n; k++) {
          const b = B[trainName(k)];
          if (!b) continue;
          const a = k * TR.spread * DEG, th = trainSlope(k) * DEG, phi = k * TR.fan * DEG;
          const rest = new THREE.Vector3(Math.sin(a) * Math.cos(th), Math.sin(th), -Math.cos(a) * Math.cos(th));
          const disp = new THREE.Vector3(Math.sin(phi), Math.cos(phi), -0.3 + 0.38 * Math.abs(Math.sin(phi))).normalize();
          rays.push({ b, q: new THREE.Quaternion().setFromUnitVectors(rest, disp), disp });
        }
        let k = 0, hold = 0, idleT = 0, nextT = 10 + Math.random() * 25;
        // (the menu picture shows him displaying: spec.icon sets the fan up on its own rig)
        R.trainFan = (f) => { for (const r of rays) r.b.quaternion.copy(q.identity().slerp(r.q, f)); if (tail) tail.rotation.x -= 1.1 * f; };
        return (dt, st) => {
          if ((st.happy || 0) > 0.6) hold = Math.max(hold, 4);
          idleT = (st.idle || 0) > 3 && st.mode === 'ground' ? idleT + dt : 0;
          if (idleT > nextT) { hold = 5 + Math.random() * 4; idleT = 0; nextT = 20 + Math.random() * 40; }
          hold = Math.max(0, hold - dt);
          k = damp(k, hold > 0 && st.mode === 'ground' && (st.speed || 0) < 1.2 && !((st.eat || 0) > 0.1) ? 1 : 0, hold > 0 ? 2.4 : 1.8, dt);
          const t = st.t || 0, shiver = sstep(0.85, 1, k);
          // (at rest the train keeps trailing on the ground when the body tips forward to eat or run)
          qc.setFromAxisAngle(X, -hips.rotation.x * (1 - k));
          for (const r of rays) {
            q.identity().slerp(r.q, k).premultiply(qc);
            if (shiver > 0.01) { q2.setFromAxisAngle(r.disp, Math.sin(t * 31 + r.disp.x * 4) * 0.03 * shiver); q.premultiply(q2); }
            r.b.quaternion.copy(q);
          }
          if (tail) tail.rotation.x -= 1.1 * k;
        };
      },
    };
  };

  // ===== round 17: Chinese dragon =====
  // Rosemary's dragon ("purple pink and blue: purple in the middle, blue on top, and pink on the bottom"): the classic
  // long Chinese dragon, about 6 m from its snout to the tip of its tail and no thicker than a big python, on four short
  // legs with eagle's feet (three toes forward, one back, long claws), a long head with a broad snout and an upturned
  // nose, big round golden eyes under heavy brows, two branching antlers, long whiskers from the upper lip (spec.extend
  // bends them: they trail back when it moves and stream out behind it when it flies), a small beard under the chin, a
  // flowing mane down its neck, a ridge of fin spines all down its back and a tuft at the end of its tail. Blue on top,
  // purple on the sides and pink underneath, the belly in wide bands like a snake's and the body in carp scales. It
  // has no wings: it flies by swimming through the air in slow waves that run down its body (anim.serpent in the
  // legged animator, off for every other species), walks on its four legs with its body following in curves, and
  // swims with its whole body. The sculpted model is tools/blender/chinesedragon.py (the lizard template, lizkit.py,
  // twelve times as big); its loft rows and these bones are the same numbers, here in game meters.
  ids.push('chinesedragon');
  const CDR = {
    // the body loft of chinesedragon.py: z, top, height of the widest line, bottom, half width, exponents (top, bottom)
    body: [
      [-3.2, 0.448, 0.42, 0.396, 0.01, 2.0, 2.0], [-3.1, 0.465, 0.42, 0.38, 0.026, 2.0, 2.0], [-2.9, 0.481, 0.42, 0.364, 0.045, 2.0, 2.0],
      [-2.5, 0.5, 0.42, 0.346, 0.066, 2.0, 2.0], [-2.0, 0.521, 0.42, 0.326, 0.088, 2.1, 2.0], [-1.4, 0.543, 0.42, 0.305, 0.11, 2.1, 2.0],
      [-0.85, 0.56, 0.42, 0.289, 0.128, 2.1, 2.0], [-0.35, 0.572, 0.42, 0.277, 0.142, 2.1, 2.0], [0.0, 0.578, 0.42, 0.272, 0.148, 2.1, 2.0],
      [0.5, 0.582, 0.42, 0.268, 0.152, 2.1, 2.0], [1.0, 0.584, 0.42, 0.268, 0.153, 2.1, 2.0], [1.4, 0.584, 0.423, 0.27, 0.15, 2.1, 2.0],
      [1.62, 0.586, 0.428, 0.277, 0.142, 2.1, 2.0], [1.8, 0.598, 0.448, 0.306, 0.126, 2.1, 2.0], [1.95, 0.628, 0.49, 0.356, 0.114, 2.1, 2.0],
      [2.08, 0.668, 0.534, 0.405, 0.113, 2.2, 2.0], [2.18, 0.704, 0.56, 0.432, 0.134, 2.4, 2.1], [2.3, 0.722, 0.57, 0.442, 0.142, 2.5, 2.1],
      [2.42, 0.698, 0.57, 0.452, 0.126, 2.6, 2.2], [2.54, 0.672, 0.568, 0.462, 0.11, 2.8, 2.2], [2.64, 0.656, 0.565, 0.47, 0.097, 2.8, 2.2],
      [2.71, 0.645, 0.562, 0.478, 0.084, 2.6, 2.1], [2.75, 0.626, 0.556, 0.492, 0.062, 2.3, 2.0], [2.775, 0.6, 0.55, 0.51, 0.032, 2.1, 2.0],
    ],
    // the colors she asked for (the fallback body's; the model paints its own, and the parts chosen to go with them)
    blue: hex(0x2F6FE0), purple: hex(0x7A3CC8), pink: hex(0xF28CC4), whisker: 0xE6B4E6,
  };
  // the whiskers (barbels): a tapered tube from each side of the upper lip, bent every frame by spec.extend (dragonExtend);
  // the species' shared geometry is a placeholder and each rig gets its own
  const DWH = { nr: 12, ns: 5, len: 1.15, r0: 0.014, r1: 0.003, at: [0.074, 0.55, 2.68] };
  const dragonWhiskerGeo = () => {
    const g = new THREE.BufferGeometry(), ns = DWH.ns, n = (DWH.nr + 1) * ns;
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3));
    const idx = [];
    for (let w = 0; w < 2; w++) for (let i = 0; i < DWH.nr; i++) for (let j = 0; j < ns; j++) {
      const a = w * n + i * ns + j, b = w * n + i * ns + (j + 1) % ns, c = a + ns, d = b + ns;
      idx.push(a, c, b, b, c, d);
    }
    g.setIndex(idx);
    return g;
  };
  const dragonExtend = (R) => {
    const m = R.extras.whiskers;
    if (!m) return null;
    const g = dragonWhiskerGeo(), pos = g.attributes.position.array, nor = g.attributes.normal.array, n = DWH.nr, ns = DWH.ns;
    m.geometry = g;
    m.frustumCulled = false;
    const P = [], T = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Vector3();
    for (let i = 0; i <= n; i++) P.push(new THREE.Vector3());
    let trail = 0, fly = 0, ph = R.rnd * 9;
    return (dt, st) => {
      const mode = st.mode || 'ground', spd = Math.abs(st.speed || 0), asleep = mode === 'sleep' ? 1 : 0;
      trail = damp(trail, sat(spd / 3), 2.5, dt);
      fly = damp(fly, mode === 'fly' || mode === 'air' ? 1 : mode === 'swim' ? 0.5 : 0, 2, dt);
      ph += dt * (1.3 + 2.5 * fly + trail);
      // (a baby's whiskers are short; the mesh is scaled with the baby's head, so that is taken back out)
      const s = m.userData.s || 1, L = (DWH.len * lerp(0.3, 1, R.age)) / s;
      for (let i = 0; i < n; i++) {
        const u = i / n;
        // out to the side and a little forward at the lip, then curving back and down; streaming back in the wind
        const back = sat(u * 1.6) * (0.55 + 0.45 * Math.max(trail, fly));
        D.set(lerp(0.78, 0.3 - 0.15 * fly, back), lerp(-0.12, -0.5 + 0.55 * fly - 0.25 * asleep, back), lerp(0.62, -0.85, back));
        // a slow wave runs out along each whisker
        D.x += Math.sin(ph - u * 5.5) * 0.22 * u * (0.4 + fly);
        D.y += Math.cos(ph * 0.8 - u * 4.5) * 0.18 * u * (0.5 + fly);
        D.normalize();
        P[i + 1].copy(P[i]).addScaledVector(D, L / n);
      }
      for (let w = 0; w < 2; w++) {
        // (the right whisker mirrors the left one about the head's middle: the mesh sits at the left one's root)
        const sx = w === 0 ? 1 : -1, dx = w === 0 ? 0 : (-2 * DWH.at[0]) / s, o = w * (n + 1) * ns * 3;
        for (let i = 0; i <= n; i++) {
          T.subVectors(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]).normalize();
          U.set(0, 1, 0).addScaledVector(T, -T.y).normalize();
          W.crossVectors(T, U);
          const r = lerp(DWH.r0, DWH.r1, i / n) / s;
          for (let j = 0; j < ns; j++) {
            const a = (j / ns) * TAU, k = o + (i * ns + j) * 3;
            Q.copy(U).multiplyScalar(Math.cos(a)).addScaledVector(W, Math.sin(a));
            pos[k] = (P[i].x + Q.x * r) * sx + dx; pos[k + 1] = P[i].y + Q.y * r; pos[k + 2] = P[i].z + Q.z * r;
            nor[k] = Q.x * sx; nor[k + 1] = Q.y; nor[k + 2] = Q.z;
          }
        }
      }
      g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    };
  };
  SPEC.chinesedragon = () => {
    const C = CDR;
    const row = (r) => [0, r[2], r[0], r[4], r[1] - r[2], r[2] - r[3], Math.max(2, Math.min(r[5], 2.4))];
    const bones = [
      ['hips', null, 0, 0.42, 0.0], ['s1', 'hips', 0, 0.42, 0.32], ['s2', 's1', 0, 0.42, 0.64], ['s3', 's2', 0, 0.422, 0.96], ['s4', 's3', 0, 0.425, 1.28],
      ['chest', 's4', 0, 0.43, 1.6], ['neck1', 'chest', 0, 0.45, 1.82], ['neck2', 'neck1', 0, 0.5, 1.98], ['head', 'neck2', 0, 0.565, 2.14],
    ];
    const tails = [];
    [-0.32, -0.64, -0.96, -1.28, -1.6, -1.92, -2.24, -2.54, -2.82, -3.04].forEach((z, i) => { tails.push('tail' + (i + 1)); bones.push(['tail' + (i + 1), i ? 'tail' + i : 'hips', 0, 0.42, z]); });
    bones.push(
      ['thighL', 'hips', 0.1, 0.4, 0.0, 1], ['shinL', 'thighL', 0.205, 0.3, 0.1, 1], ['hmetaL', 'shinL', 0.225, 0.085, -0.03, 1], ['hpawL', 'hmetaL', 0.23, 0.03, 0.03, 1],
      ['armL', 'chest', 0.1, 0.4, 1.6, 1], ['foreL', 'armL', 0.195, 0.29, 1.52, 1], ['fmetaL', 'foreL', 0.215, 0.08, 1.6, 1], ['fpawL', 'fmetaL', 0.22, 0.03, 1.66, 1],
    );
    const P = {};
    for (const b of bones) P[b[0]] = b.slice(2, 5);
    const legKeys = (names, r) => {
      const p = names.map((n) => P[n]), mid = [0, 1, 2].map((i) => lerp(p[1][i], p[2][i], 0.5));
      return [[p[0][0] * 0.6, p[0][1], p[0][2], r * 1.25, r * 1.25, r * 1.25], [...p[0], r * 1.1, r * 1.1, r * 1.1], [...p[1], r, r, r], [...mid, r * 0.8, r * 0.8, r * 0.8], [...p[2], r * 0.7, r * 0.6, r * 0.6], [...p[3], r * 0.62, r * 0.45, r * 0.5]];
    };
    const toes = (r, len, claw) => [{ a: -28, len: len * 0.85, r, claw }, { a: 0, len, r, claw }, { a: 28, len: len * 0.85, r, claw }, { a: 180, len: len * 0.62, r, claw }];
    return {
      size: { length: 6.0, height: 0.75, radius: 0.3, eyeHeight: 0.62 },
      tex: [256, 512], rough: 0.5,
      detail: { kind: 'scale', tile: 0.12, amt: 0.25, bump: 0.6, sheen: 0.06 },
      bones,
      fur: [
        { name: 'body', bones: ['hips', 's1', 's2', 's3', 's4', 'chest', 'neck1', 'neck2', 'head'], blend: 0.1, segs: 14, cap1: 3, capLen1: 0.55, keys: C.body.filter((r) => r[0] >= -0.35).map(row) },
        { name: 'tail', bones: ['hips', ...tails], blend: 0.1, segs: 10, cap1: 2, keys: C.body.filter((r) => r[0] <= 0.0).map(row).reverse() },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.04, segs: 8, cap1: 2, keys: legKeys(['armL', 'foreL', 'fmetaL', 'fpawL'], 0.06) },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.04, segs: 8, cap1: 2, keys: legKeys(['thighL', 'shinL', 'hmetaL', 'hpawL'], 0.07) },
      ],
      // (the body without its model: blue on top, purple sides, a pink belly, scales)
      paint(Pp, Cc) {
        const up = Pp.part === 'fleg' || Pp.part === 'hleg' ? Pp.ny : Math.cos(Math.atan2(Math.abs(Pp.nx), Pp.ny));
        cset(Cc, C.purple);
        cmix(Cc, C.blue, sstep(0.25, 0.55, up));
        cmix(Cc, C.pink, sstep(-0.3, -0.55, up));
        const d = cells(Pp.x * 30, Pp.y * 30, Pp.z * 22);
        cmul(Cc, 0.82 + 0.25 * sstep(0.15, 0.6, d));
        Cc.ro = 0.4 + 0.15 * (1 - d);
      },
      accent: [...birdToes(P.fpawL, toes(0.018, 0.13, 0.05), 0xC890D8, 'fpawL'), ...birdToes(P.hpawL, toes(0.02, 0.14, 0.055), 0xC890D8, 'hpawL')],
      accentRough: 0.45,
      extras: () => [{ bone: 'head', name: 'whiskers', geo: dragonWhiskerGeo(), mat: new THREE.MeshStandardMaterial({ color: linColor(C.whisker), roughness: 0.55, metalness: 0, side: THREE.DoubleSide }), at: DWH.at }],
      extend: (R) => dragonExtend(R),
      // the menu picture: the tail swung round in an S and the head turned a little toward the camera, seen from in
      // front and to one side (a straight 6 m dragon is a thin line in a square picture)
      icon: (R) => {
        const B = R.bones, k = R.age < 0.6 ? 0.78 : 1;
        for (let i = 1; i <= 10; i++) B['tail' + i].rotation.y += i <= 3 ? 0.3 : i <= 8 ? -0.34 : 0.1;
        B.s2.rotation.y += 0.08; B.s4.rotation.y -= 0.08; B.neck1.rotation.y -= 0.12; B.neck2.rotation.y += 0.2; B.head.rotation.y += 0.15;
        return { size: 4.0 * k, at: [0.25, 0.55 * k, 0.75 * k], dir: [0.72, 0.4, 0.8] };
      },
      eyes: [{ bone: 'head', p: [0.105, 0.635, 2.37], r: 0.042, dir: [0.85, 0.2, 0.45], iris: 0xE8B020, irisR: 0.86, pupilR: 0.4, rim: 0x3A1A08 }],
      mouth: [0, 0.53, 2.75],
      anim: {
        type: 'legged', walk: 1.2, trot: 2.6, run: 5.5, stride: 0.75, strideMax: 2.0, maxRate: 3.2,
        duty: [0.66, 0.55, 0.45], lift: [0.08, 0.08], flexF: 0.6, flexH: 0.55, splay: 0.6,
        gaits: { w: [0.0, 0.5, 0.5, 0.0], t: [0.0, 0.5, 0.5, 0.0], g: [0.0, 0.5, 0.5, 0.0] },
        bob: [0.004, 0.008, 0.02], pitchRun: 0.0, flexRun: 0.0, roll: 0.02,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0.6, 0.6, -0.5] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0.6, 0.6, 0.5] },
        ],
        spine: [], wave: 0,
        neck: ['neck1', 'neck2', 'head'], neckDist: [0.4, 0.35, 0.25], nod: 0.02, chew: 0.04, chewRate: 6, eatY: 0.02, eatMax: 1.3, eatPitch: 0.05,
        tail: tails, tailSway: 0.03, tailWalk: 0.0,
        floatDepth: 0.48, swimHead: -0.2, swimPitch: 0.0, paddleR: 0.5, lookAmp: 0.5,
        sleep: { style: 'flat', neck: [0.5, 0.15], tail: [0.0, -0.01] }, wag: 0.0,
        // round 17: the dragon's body waves (anim.serpent in animLegged): the trunk bones and the neck from the hips
        // forward (fwd), the head's length, the tail tip (z); the S between its legs as it walks (walk, m), the wave
        // along the tail (tail: amplitude at the tip, m; tailLam: wavelength), flying (amplitude at the head and at the
        // tail tip, wavelength, wave rate slow and fast, the sideways share), swimming (the same for its sideways
        // wave), the curl asleep (radians along the whole body), how steady the head keeps in the waves, the legs
        // tucked in flight and in the water ([up, forward, flex, toe], leg heights along the body)
        serpent: {
          fwd: ['s1', 's2', 's3', 's4', 'chest', 'neck1', 'neck2', 'head'], head: 0.55, tip: -3.2,
          walk: 0.07, tail: 0.24, tailLam: 2.4,
          fly: { a: [0.05, 0.42], lam: 3.2, rate: [2.0, 3.6], side: 0.3 },
          swim: { a: [0.04, 0.34], lam: 2.8, rate: [1.6, 3.2] },
          curl: 3.6, steady: 0.7,
          tuck: { f: [0.55, -0.3, 1.3, 1.0], h: [0.5, -0.5, 0.6, 0.8] },
        },
      },
      // the baby: shorter and rounder, a big head and eyes, a short snout, short legs and tail; antler buds, a low
      // crest and a short mane come from the model's baby offsets, short whiskers from dragonExtend
      baby: { head: 1.6, eye: 1.25, muzzle: 0.78, neck: [0.8, 1.15], body: [1.15, 1.15, 0.72], leg: [0.85, 1.15], tail: 0.72 },
    };
  };
  // round 17: Chinese dragon (end of the spec)
  // ===== round 17: prehistoric animals (triceratops, stegosaurus, velociraptor, pterodactyl) =====
  ids.push('triceratops', 'stegosaurus', 'velociraptor', 'pterodactyl');
  // round 17: TRICERATOPS (Triceratops horridus), about 8.6 m long and 3 m tall at the hips, heavy, on four legs: a huge
  // head (about 2 m) with a solid bony frill edged with small knobs, two long brow horns curving forward, a short nose
  // horn and a hooked beak; the back highest over the hips, short thick legs (the front ones a little bent out at the
  // elbow), a short tail. It walks like an elephant and trots when it runs, lowers its head to graze and lies down to
  // sleep. The hatchling is its own small size (size.baby): a big head with a stubby frill and horn buds (the model's
  // baby offsets).
  SPEC.triceratops = () => {
    const K = { skin: hex(0x6E6450), top: hex(0x4A4434), belly: hex(0xB8AC8E) };
    const xF = 0.82, xH = 0.72;
    return {
      size: { length: 8.6, height: 3.2, radius: 1.2, eyeHeight: 2.05, baby: { length: 1.7, height: 0.75, radius: 0.28, eyeHeight: 0.48 } },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'skin', tile: 0.4, amt: 0.2, bump: 0.5, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 2.2, -0.9],
        ['chest', 'hips', 0, 1.95, 1.15],
        ['neck', 'chest', 0, 1.85, 2.0],
        ['head', 'neck', 0, 1.85, 2.45],
        ['tail1', 'hips', 0, 2.3, -1.9],
        ['tail2', 'tail1', 0, 2.0, -2.8],
        ['tail3', 'tail2', 0, 1.6, -3.55],
        ['tail4', 'tail3', 0, 1.2, -4.1],
        ['thighL', 'hips', xH - 0.1, 2.0, -0.9, 1],
        ['shinL', 'thighL', xH - 0.02, 1.08, -0.6, 1],
        ['hmetaL', 'shinL', xH, 0.48, -1.08, 1],
        ['hpawL', 'hmetaL', xH, 0.04, -0.92, 1],
        ['armL', 'chest', xF - 0.1, 1.55, 1.25, 1],
        ['foreL', 'armL', xF + 0.04, 0.95, 1.08, 1],
        ['fmetaL', 'foreL', xF, 0.36, 1.25, 1],
        ['fpawL', 'fmetaL', xF, 0.04, 1.34, 1],
      ],
      fur: [
        { name: 'body', bones: ['tail1', 'hips', 'chest', 'neck'], blend: 0.4, segs: 16, keys: [
          [0, 2.3, -2.0, 0.6, 0.45, 0.5], [0, 2.25, -1.2, 0.95, 0.8, 0.95], [0, 2.1, -0.2, 1.15, 0.85, 1.15], [0, 1.95, 0.7, 1.1, 0.7, 1.05],
          [0, 1.85, 1.5, 0.85, 0.55, 0.8], [0, 1.85, 2.1, 0.6, 0.45, 0.5],
        ] },
        { name: 'head', bones: ['head'], segs: 12, cap0: 2, cap1: 2, keys: [
          [0, 2.05, 2.4, 0.45, 0.4, 0.4], [0, 1.95, 2.9, 0.42, 0.35, 0.5], [0, 1.7, 3.5, 0.26, 0.3, 0.35], [0, 1.42, 3.95, 0.15, 0.2, 0.22],
          [0, 1.22, 4.22, 0.05, 0.06, 0.08],
        ] },
        { name: 'frill', bones: ['head'], segs: 12, cap1: 2, keys: [
          [0, 2.25, 2.45, 0.55, 0.06, 0.06], [0, 2.75, 2.2, 0.85, 0.05, 0.05], [0, 3.1, 2.0, 0.7, 0.04, 0.04], [0, 3.22, 1.92, 0.3, 0.03, 0.03],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2', 'tail3', 'tail4'], blend: 0.3, segs: 12, cap1: 2, keys: [
          [0, 2.3, -1.9, 0.45, 0.42, 0.45], [0, 2.0, -2.8, 0.3, 0.3, 0.32], [0, 1.6, -3.55, 0.18, 0.18, 0.2], [0, 1.2, -4.1, 0.09, 0.1, 0.1],
          [0, 0.95, -4.5, 0.02, 0.02, 0.02],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.15, segs: 8, keys: [
          [xF - 0.15, 1.7, 1.25, 0.36, 0.4, 0.4], [xF + 0.02, 0.95, 1.08, 0.24, 0.24, 0.24], [xF, 0.36, 1.25, 0.2, 0.2, 0.2], [xF, 0.04, 1.34, 0.24, 0.04, 0.04],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.15, segs: 8, keys: [
          [xH - 0.15, 2.1, -0.9, 0.42, 0.55, 0.55], [xH, 1.08, -0.6, 0.28, 0.3, 0.3], [xH, 0.48, -1.08, 0.22, 0.22, 0.22], [xH, 0.04, -0.92, 0.27, 0.04, 0.04],
        ] },
      ],
      paint(P, C) {
        cset(C, K.skin);
        cmix(C, K.top, sstep(0.3, 0.9, P.ny) * 0.5);
        cmix(C, K.belly, sstep(-0.2, -0.7, P.ny) * 0.7);
        cmul(C, 0.92 + 0.12 * noise(P.x * 9, P.y * 9, P.z * 9));
        C.ro = 0.85;
      },
      babyPaint(P, C) { cmix(C, hex(0x9A8E74), 0.4); },
      accent: [
        // brow horns and the nose horn (the sculpted model has its own)
        { kind: 'tube', bone: 'head', pts: [[0.24, 2.3, 3.0], [0.34, 2.6, 3.4], [0.42, 2.72, 3.9]], radii: [0.1, 0.07, 0.015], segs: 6, mirror: true, col: 0xD8CCB0 },
        { kind: 'tube', bone: 'head', pts: [[0.0, 1.95, 3.7], [0.0, 2.12, 3.82], [0.0, 2.2, 3.9]], radii: [0.07, 0.05, 0.012], segs: 6, col: 0xD8CCB0 },
      ],
      accentRough: 0.6,
      eyes: [{ bone: 'head', p: [0.33, 2.02, 3.05], r: 0.04, dir: [0.85, 0.15, 0.5], iris: 0x6A4A22, irisR: 0.92, pupilR: 0.42 }],
      mouth: [0, 1.12, 4.15],
      anim: {
        type: 'legged', walk: 1.2, trot: 2.8, run: 5.5, stride: 2.0, strideMax: 2.2, maxRate: 1.7,
        duty: [0.7, 0.55, 0.45], lift: [0.16, 0.18], flexF: 0.5, flexH: 0.45, splay: 0,
        // an elephant's walk; a trot (diagonal pairs) when it runs
        gaits: { w: [0.25, 0.75, 0.0, 0.5], t: [0.5, 0.0, 0.0, 0.5], g: [0.5, 0.0, 0.0, 0.5] },
        bob: [0.03, 0.05, 0.08], pitchRun: 0.02, flexRun: 0.02, roll: 0.025,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0.3, 0, -1] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0, 0, 1] },
        ],
        spine: ['hips', 'chest'], wave: 0,
        neck: ['neck', 'head'], neckDist: [0.5, 0.5], nod: 0.03, runNeck: 0.06, trotNeck: 0.03,
        chew: 0.05, chewRate: 3, eatY: 0.03, eatMax: 1.6, eatPitch: 0.08,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.06, tailWalk: 0.08, wag: 0.12,
        lookAmp: 0.4, breathe: 0.01,
        sleep: { style: 'fold', neck: [0.3, 0.35], tail: [0.8, -0.02], roll: 0.04, bend: 0.15 },
      },
      // the hatchling: a fifth of the size (then the game's 0.42), a big head with big eyes, chunky legs
      baby: { head: 0.36, muzzle: 0.75, eye: 1.5, neck: [0.2, 0.22], body: [0.19, 0.19, 0.18], leg: [0.19, 0.23], tail: 0.17, rebind: true, tagK: 0.35 },
    };
  };

  // round 17: the stegosaurus's plates: 17 tall, flat, rounded diamond plates in two alternating rows along the
  // midline from the neck to the tail, small on the neck, biggest over the hips and the base of the tail, small again
  // toward the spikes; each leans out a little to its side. Thick at the base, thin at the rim; olive at the base,
  // rusty brown across the face with darker grooves running out to a dark rim. Each plate rides rigidly on the spine
  // where its base sits (the sculpt's own spine weights at that point). On a hatchling they are small buds (babyAdd).
  // [z of the middle of the base, height, length]; the base heights follow the sculpted back (tools/blender/stegosaurus.py)
  const STEGO_PL = [[2.85, 0.16, 0.2], [2.55, 0.2, 0.24], [2.25, 0.26, 0.3], [1.9, 0.34, 0.38], [1.5, 0.44, 0.46], [1.05, 0.54, 0.56], [0.55, 0.62, 0.66],
    [0.05, 0.7, 0.74], [-0.45, 0.76, 0.8], [-0.95, 0.78, 0.82], [-1.45, 0.74, 0.8], [-1.95, 0.66, 0.74], [-2.45, 0.55, 0.64], [-2.9, 0.42, 0.52],
    [-3.3, 0.32, 0.42], [-3.65, 0.23, 0.32], [-3.95, 0.15, 0.22]];
  const STEGO_TOP = { z: [-4.4, -4.0, -3.6, -3.2, -2.8, -2.4, -2.0, -1.6, -1.2, -0.8, -0.4, 0.0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2],
    y: [1.96, 2.16, 2.35, 2.54, 2.67, 2.79, 2.9, 2.95, 3.0, 3.01, 2.96, 2.86, 2.68, 2.48, 2.24, 2.08, 1.96, 1.68, 1.45, 1.26] };
  const interpArr = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return lerp(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys[ys.length - 1]; };
  // the spine weights at a point on the midline (y, z), as tools/blender/stegosaurus.py fix_weights makes them
  function stegoSpineW(y, z) {
    const SP = ['tail4', 'tail3', 'tail2', 'tail1', 'hips', 'chest', 'neck', 'neck2', 'head'];
    let u = interpArr(z, [-5.5, -4.8, -3.9, -2.8, -1.7, -0.6, 1.3], [0, 1, 2, 3, 4, 5, 6]);
    if (z > 1.5) {
      const dy = 1.0 - 1.75, dz = 3.5 - 1.3, l = Math.hypot(dy, dz), T = [[1.75, 1.3], [1.45, 2.25], [1.2, 2.9], [1.0, 3.5]].map(([py, pz]) => ((py - 1.75) * dy + (pz - 1.3) * dz) / l);
      const t = ((y - 1.75) * dy + (z - 1.3) * dz) / l;
      u = Math.max(u, interpArr(t, [...T, T[3] + 0.6], [6, 7, 8, 9, 10]));
    }
    const out = [], beta = 0.4;
    for (let j = 0; j < SP.length; j++) {
      const lo = j > 0 ? sstep(j - beta, j + beta, u) : 1, hi = j < SP.length - 1 ? sstep(j + 1 + beta, j + 1 - beta, u) : 1, w = lo * hi;
      if (w > 1e-3) out.push([SP[j], w]);
    }
    return out;
  }
  function stegoPlates() {
    const NU = 6, NV = 9, pos = [], idx = [], col = [], badd = [], wts = [];
    const cBase = hex(0x5A5838), cFace = hex(0x9A6A3E), cMid = hex(0xB0834C), cRim = hex(0x3E2A1C), cGroove = hex(0x5E3E26);
    STEGO_PL.forEach(([zc, h0, len0], k) => {
      const h = h0 * 1.15, len = len0 * 0.95;
      const side = k % 2 ? -1 : 1, lean = (6 + 6 * (1 - h / 0.78)) * DEG, yb = interpArr(zc, STEGO_TOP.z, STEGO_TOP.y) - 0.07;
      const W = stegoSpineW(yb, zc), b0 = pos.length / 3, sd = k * 1.7;
      // the outline: half length along the body at height fraction v (the widest a little under the middle, the front
      // edge fuller than the back, the tip leaning back a little)
      const hw = (v) => (len / 2) * (v < 0.4 ? lerp(0.6, 1.0, Math.sqrt(v / 0.4)) : Math.pow(Math.max(0, 1 - (v - 0.4) / 0.6), 0.85));
      const ac = (v) => -0.12 * len * v * v;
      for (let s = 0; s < 2; s++) {
        const sg = s ? -1 : 1;
        for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
          const v = j / NV, u = -1 + (2 * i) / NU, bb = lerp(-0.1, h, v), vv = clamp(bb / h, 0, 1);
          const a = ac(vv) + u * hw(vv) * (u > 0 ? 1.04 : 0.96);
          // thickness: thick at the base and the middle, thin at the rim (closed at the outline)
          const th = (0.012 + 0.055 * Math.pow(1 - vv, 1.4)) * (1 - u * u) * (j === NV ? 0 : 1);
          const xl = sg * th * 0.5;
          // lean out to its side: x grows with height (the plate's up is (side sin, cos), its face normal (side cos, -sin))
          const x = side * (0.035 + bb * Math.sin(lean) + xl * Math.cos(lean)), y = yb + bb * Math.cos(lean) - xl * Math.sin(lean), z = zc + a;
          pos.push(x, y, z);
          // colors: olive at the base, rusty across the face with grooves running out from the base, a dark rim
          const r = Math.max(Math.abs(u), vv), gr = Math.abs(Math.sin(Math.atan2(u, vv + 0.25) * 9 + noise(u * 3 + sd, vv * 3, 2.1) * 2));
          let c = mixc(cFace, cMid, sstep(0.75, 0.2, r) * 0.6);
          c = mixc(c, cGroove, sstep(0.25, 0.05, gr) * sstep(0.15, 0.4, vv) * 0.5);
          c = mixc(c, cRim, sstep(0.72, 0.98, r) * 0.75);
          c = mixc(c, cBase, sstep(0.22, 0.02, vv));
          const n = 0.92 + 0.12 * noise(u * 7 + sd, vv * 9, 4.4);
          col.push([c[0] * n, c[1] * n, c[2] * n]);
          // the hatchling's bud: drawn down toward the base to a third of its height and shorter (in the baby's own
          // scale: its body is a fifth of the grown-up's)
          const bk = 0.19;
          badd.push(0, -bb * 0.68 * bk * Math.cos(lean), -(a - ac(vv)) * 0.4 * bk);
          wts.push(W);
        }
        const o = b0 + s * (NU + 1) * (NV + 1);
        for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
          const a0 = o + j * (NU + 1) + i, a1 = a0 + 1, c0 = a0 + NU + 1, c1 = c0 + 1;
          // both faces outward (the second face reversed)
          if (side * (s ? -1 : 1) > 0) idx.push(a0, c0, a1, a1, c0, c1); else idx.push(a0, a1, c0, a1, c1, c0);
        }
      }
    });
    const nrm = computeNormals(pos, idx);
    return [{ kind: 'raw', make: () => ({ pos, nrm, idx, babyAdd: (v) => badd.slice(v * 3, v * 3 + 3) }), vcol: (v) => col[v], weights: (v) => wts[v] }];
  }
  // round 17: STEGOSAURUS (Stegosaurus stenops), about 9.5 m long: a small low head on a short neck, a high arched back
  // with two alternating rows of tall flat plates, four long spikes at the end of the tail (the thagomizer), short front
  // legs and long hind legs. It ambles with its head low, grazes and lies down to sleep. Now and then, and when it is
  // happy, it swings its spiked tail from side to side (spec.extend). The hatchling has small plate buds (its own baby
  // offsets in the model).
  SPEC.stegosaurus = () => {
    const K = { skin: hex(0x6A6A4E), top: hex(0x4A4A36), belly: hex(0xB6AE8E) };
    const xF = 0.6, xH = 0.6;
    return {
      size: { length: 9.5, height: 3.9, radius: 1.1, eyeHeight: 1.05, baby: { length: 1.8, height: 0.75, radius: 0.24, eyeHeight: 0.3 } },
      tex: [256, 512], rough: 0.85,
      detail: { kind: 'skin', tile: 0.4, amt: 0.2, bump: 0.5, sheen: 0.03 },
      bones: [
        ['hips', null, 0, 2.35, -0.6],
        ['chest', 'hips', 0, 1.75, 1.3],
        ['neck', 'chest', 0, 1.45, 2.25],
        ['neck2', 'neck', 0, 1.2, 2.9],
        ['head', 'neck2', 0, 1.0, 3.5],
        ['tail1', 'hips', 0, 2.45, -1.7],
        ['tail2', 'tail1', 0, 2.3, -2.8],
        ['tail3', 'tail2', 0, 2.0, -3.9],
        ['tail4', 'tail3', 0, 1.65, -4.8],
        ['thighL', 'hips', xH - 0.05, 2.2, -0.6, 1],
        ['shinL', 'thighL', xH, 1.2, -0.3, 1],
        ['hmetaL', 'shinL', xH, 0.45, -0.75, 1],
        ['hpawL', 'hmetaL', xH, 0.04, -0.6, 1],
        ['armL', 'chest', xF - 0.05, 1.3, 1.35, 1],
        ['foreL', 'armL', xF + 0.04, 0.78, 1.22, 1],
        ['fmetaL', 'foreL', xF, 0.3, 1.36, 1],
        ['fpawL', 'fmetaL', xF, 0.03, 1.42, 1],
      ],
      fur: [
        { name: 'body', bones: ['tail1', 'hips', 'chest', 'neck'], blend: 0.4, segs: 16, keys: [
          [0, 2.45, -1.8, 0.55, 0.45, 0.5], [0, 2.4, -0.9, 0.85, 0.65, 0.95], [0, 2.2, 0.1, 0.9, 0.65, 1.05], [0, 1.9, 1.0, 0.8, 0.5, 0.85],
          [0, 1.6, 1.8, 0.55, 0.35, 0.5], [0, 1.45, 2.3, 0.35, 0.25, 0.3],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'head'], blend: 0.25, segs: 10, keys: [
          [0, 1.45, 2.25, 0.33, 0.25, 0.3], [0, 1.2, 2.9, 0.2, 0.18, 0.2], [0, 1.02, 3.45, 0.13, 0.12, 0.13],
        ] },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 1.03, 3.45, 0.13, 0.12, 0.12], [0, 0.98, 3.7, 0.11, 0.1, 0.11], [0, 0.88, 3.95, 0.06, 0.06, 0.07], [0, 0.84, 4.05, 0.02, 0.02, 0.02],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2', 'tail3', 'tail4'], blend: 0.3, segs: 12, cap1: 2, keys: [
          [0, 2.45, -1.7, 0.42, 0.4, 0.42], [0, 2.3, -2.8, 0.28, 0.27, 0.3], [0, 2.0, -3.9, 0.16, 0.16, 0.17], [0, 1.65, -4.8, 0.08, 0.08, 0.09],
          [0, 1.42, -5.45, 0.02, 0.02, 0.02],
        ] },
        { name: 'fleg', mirror: true, bones: ['chest', 'armL', 'foreL', 'fmetaL', 'fpawL'], blend: 0.15, segs: 8, keys: [
          [xF - 0.1, 1.4, 1.35, 0.26, 0.3, 0.3], [xF + 0.03, 0.78, 1.22, 0.18, 0.18, 0.18], [xF, 0.3, 1.36, 0.15, 0.15, 0.15], [xF, 0.03, 1.42, 0.19, 0.03, 0.03],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.15, segs: 8, keys: [
          [xH - 0.12, 2.25, -0.6, 0.36, 0.5, 0.5], [xH, 1.2, -0.3, 0.24, 0.26, 0.26], [xH, 0.45, -0.75, 0.18, 0.18, 0.18], [xH, 0.04, -0.6, 0.23, 0.04, 0.04],
        ] },
      ],
      paint(P, C) {
        cset(C, K.skin);
        cmix(C, K.top, sstep(0.3, 0.9, P.ny) * 0.5);
        cmix(C, K.belly, sstep(-0.2, -0.7, P.ny) * 0.7);
        cmul(C, 0.92 + 0.12 * noise(P.x * 9, P.y * 9, P.z * 9));
        C.ro = 0.85;
      },
      babyPaint(P, C) { cmix(C, hex(0x8E8A6E), 0.4); },
      accent: [
        // a few plates along the back and the four tail spikes (the sculpted model has its own)
        ...[[-2.6, 3.0, 0.5], [-1.6, 3.15, 0.6], [-0.6, 3.1, 0.55], [0.4, 2.85, 0.45], [1.3, 2.4, 0.32]].map(([z, y, h]) => ({ kind: 'sphere', bone: z < -1.6 ? 'tail1' : z < 0.6 ? 'hips' : 'chest', c: [0.06, y, z], r: h, s: [0.12, 1.0, 0.9], ws: 6, hs: 4, mirror: true, col: 0x8A5A3A })),
        { kind: 'tube', bone: 'tail4', pts: [[0.05, 1.62, -4.95], [0.45, 1.85, -5.3]], radii: [0.06, 0.01], segs: 5, mirror: true, col: 0xC8BCA0 },
        { kind: 'tube', bone: 'tail4', pts: [[0.05, 1.56, -5.2], [0.42, 1.8, -5.6]], radii: [0.055, 0.01], segs: 5, mirror: true, col: 0xC8BCA0 },
      ],
      accentRough: 0.6,
      eyes: [{ bone: 'head', p: [0.1, 1.04, 3.68], r: 0.022, dir: [0.9, 0.1, 0.4], iris: 0x5A3A1A, irisR: 0.92, pupilR: 0.42 }],
      mouth: [0, 0.84, 4.02],
      anim: {
        type: 'legged', walk: 1.0, trot: 2.2, run: 4.0, stride: 1.8, strideMax: 2.0, maxRate: 1.6,
        duty: [0.7, 0.6, 0.5], lift: [0.12, 0.18], flexF: 0.45, flexH: 0.45, splay: 0,
        gaits: { w: [0.25, 0.75, 0.0, 0.5], t: [0.25, 0.75, 0.0, 0.5], g: [0.5, 0.0, 0.0, 0.5] },
        bob: [0.03, 0.05, 0.07], pitchRun: 0.02, flexRun: 0.02, roll: 0.025,
        legs: [
          { n: ['armL', 'foreL', 'fmetaL', 'fpawL'], front: true, pole: [0.2, 0, -1] },
          { n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0, 0, 1] },
        ],
        spine: ['hips', 'chest'], wave: 0,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.4, 0.35, 0.25], nod: 0.03, runNeck: 0.05, trotNeck: 0.03,
        chew: 0.04, chewRate: 3.5, eatY: 0.03, eatMax: 1.6, eatPitch: 0.06,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.08, tailWalk: 0.08, wag: 0.05,
        lookAmp: 0.45, breathe: 0.01,
        sleep: { style: 'fold', neck: [0.4, 0.3], tail: [0.9, -0.05], roll: 0.03, bend: 0.15 },
      },
      baby: { head: 0.5, muzzle: 0.62, eye: 1.4, neck: [0.17, 0.22], body: [0.19, 0.19, 0.18], leg: [0.2, 0.24], tail: 0.17, rebind: true, tagK: 0.35 },
      // round 17: the plates on the sculpted body (they alternate left and right, and a sculpt is one mirrored half):
      // one skinned, vertex-colored part (modelAccent, the accent batch: one draw call)
      modelAccent: () => stegoPlates(),
      // round 17: the thagomizer swing: when it is happy, and now and then when it stands about, it swings its spiked
      // tail from side to side a few times (a slow wave down the tail, on top of the animator's tail pose)
      extend(R) {
        const T = ['tail1', 'tail2', 'tail3', 'tail4'].map((n) => R.bones[n]);
        let k = 0, hold = 0, idleT = 0, nextT = 15 + Math.random() * 30, ph = 0;
        return (dt, st) => {
          if ((st.happy || 0) > 0.6) hold = Math.max(hold, 3);
          idleT = (st.idle || 0) > 4 && st.mode === 'ground' ? idleT + dt : 0;
          if (idleT > nextT) { hold = 2.5 + Math.random() * 2; idleT = 0; nextT = 25 + Math.random() * 40; }
          hold = Math.max(0, hold - dt);
          k = damp(k, hold > 0 && st.mode !== 'sleep' && (st.speed || 0) < 1.5 && !((st.eat || 0) > 0.1) ? 1 : 0, 3, dt);
          if (k < 0.002) return;
          ph += dt * 2.2;
          for (let i = 0; i < T.length; i++) T[i].rotation.y += Math.sin(ph - i * 0.2) * (0.24 + 0.06 * i) * k;
        };
      },
    };
  };

  // round 17: VELOCIRAPTOR (Velociraptor mongoliensis) at its real size: about 2 m long with its tail and 0.5 m tall at
  // the hips, like a big turkey. Feathered: short body feathers (the model's fur shells and paint), longer feathers on
  // the arms forming small wings and a fan at the end of the stiff tail (feather blades on the arm and tail bones), a
  // long, low, narrow snout with small teeth, the big sickle claw on each foot held up off the ground. Two legs, like the
  // T. rex (anim.biped); it runs fast. The chick: fluffy down (its own color map), its own small size.
  SPEC.velociraptor = () => {
    const K = { body: hex(0x7A5A3A), top: hex(0x4A3A2A), belly: hex(0xC8B496), leg: hex(0x5A5040), feather: hex(0x6A4A30), bar: hex(0x2E2218) };
    const xH = 0.075, xA = 0.06;
    return {
      size: { length: 2.0, height: 0.78, radius: 0.18, eyeHeight: 0.72, baby: { length: 0.8, height: 0.34, radius: 0.08, eyeHeight: 0.3 } },
      tex: [256, 256], rough: 0.9,
      detail: { kind: 'feather', tile: 0.03, amt: 0.2, bump: 0.3, sheen: 0.1 },
      bones: [
        ['hips', null, 0, 0.5, 0.0],
        ['chest', 'hips', 0, 0.5, 0.2],
        ['neck', 'chest', 0, 0.55, 0.3],
        ['neck2', 'neck', 0, 0.64, 0.36],
        ['head', 'neck2', 0, 0.7, 0.42],
        ['tail1', 'hips', 0, 0.52, -0.14],
        ['tail2', 'tail1', 0, 0.52, -0.42],
        ['tail3', 'tail2', 0, 0.5, -0.72],
        ['tail4', 'tail3', 0, 0.48, -1.0],
        ['thighL', 'hips', xH, 0.48, 0.0, 1],
        ['shinL', 'thighL', xH + 0.01, 0.3, 0.09, 1],
        ['hmetaL', 'shinL', xH + 0.01, 0.12, -0.03, 1],
        ['hpawL', 'hmetaL', xH, 0.015, 0.02, 1],
        ['armL', 'chest', xA, 0.46, 0.27, 1],
        ['foreL', 'armL', xA + 0.025, 0.36, 0.22, 1],
        ['handL', 'foreL', xA + 0.03, 0.33, 0.33, 1],
      ],
      fur: [
        { name: 'body', bones: ['tail1', 'hips', 'chest', 'neck'], blend: 0.05, segs: 12, cap0: 2, keys: [
          [0, 0.52, -0.25, 0.06, 0.05, 0.06], [0, 0.52, -0.08, 0.1, 0.08, 0.12], [0, 0.5, 0.1, 0.11, 0.08, 0.13], [0, 0.51, 0.26, 0.08, 0.06, 0.1],
          [0, 0.56, 0.32, 0.05, 0.045, 0.05],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'head'], blend: 0.03, segs: 10, keys: [
          [0, 0.56, 0.31, 0.045, 0.045, 0.05], [0, 0.64, 0.36, 0.035, 0.035, 0.04], [0, 0.7, 0.41, 0.03, 0.03, 0.03],
        ] },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 0.72, 0.41, 0.035, 0.035, 0.03], [0, 0.72, 0.47, 0.03, 0.03, 0.035], [0, 0.69, 0.56, 0.02, 0.022, 0.024], [0, 0.675, 0.65, 0.012, 0.012, 0.014],
          [0, 0.67, 0.68, 0.004, 0.004, 0.005],
        ] },
        { name: 'tail', bones: ['tail1', 'tail2', 'tail3', 'tail4'], blend: 0.04, segs: 10, cap1: 2, keys: [
          [0, 0.52, -0.14, 0.055, 0.05, 0.055], [0, 0.52, -0.42, 0.035, 0.032, 0.035], [0, 0.5, -0.72, 0.022, 0.02, 0.022], [0, 0.48, -1.0, 0.014, 0.013, 0.014],
          [0, 0.47, -1.3, 0.003, 0.003, 0.003],
        ] },
        { name: 'hleg', mirror: true, bones: ['hips', 'thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.02, segs: 8, keys: [
          [xH - 0.01, 0.46, 0.0, 0.05, 0.07, 0.07], [xH + 0.01, 0.3, 0.09, 0.03, 0.03, 0.03], [xH + 0.01, 0.12, -0.03, 0.015, 0.015, 0.015], [xH, 0.015, 0.02, 0.016, 0.01, 0.01],
          [xH, 0.012, 0.08, 0.008, 0.006, 0.006],
        ] },
        { name: 'arm', mirror: true, bones: ['chest', 'armL', 'foreL', 'handL'], blend: 0.01, segs: 6, cap1: 2, keys: [
          [xA, 0.46, 0.27, 0.018, 0.018, 0.018], [xA + 0.025, 0.36, 0.22, 0.012, 0.012, 0.012], [xA + 0.03, 0.33, 0.33, 0.009, 0.009, 0.009], [xA + 0.03, 0.29, 0.43, 0.004, 0.004, 0.004],
        ] },
      ],
      paint(P, C) {
        cset(C, K.body);
        cmix(C, K.top, sstep(0.2, 0.9, P.ny) * 0.6);
        cmix(C, K.belly, sstep(-0.2, -0.7, P.ny) * 0.7);
        if (P.part === 'hleg') cset(C, K.leg);
        cmul(C, 0.92 + 0.14 * grain(P, 200, 100));
        C.ro = 0.9;
      },
      babyPaint(P, C) { cmix(C, hex(0x9A8670), 0.5); },
      // the arm feathers (a small folded wing along the forearm and the hand) and the fan at the end of the tail
      // (cells of the model's feather atlas: 0 the arm feathers, 1 the tail feathers)
      feathers: (rest, md) => {
        const list = [];
        for (const [bone, n, len0, len1, y, z0, z1] of [['foreL', 5, 0.1, 0.15, 0.35, 0.24, 0.31], ['handL', 4, 0.16, 0.2, 0.32, 0.34, 0.42]]) {
          for (let i = 0; i < n; i++) {
            const u = n > 1 ? i / (n - 1) : 0;
            list.push({ bone, mirror: true, len: lerp(len0, len1, u), wid: 0.035, curl: 0.04, base: [xA + 0.032, y - 0.004 * i, lerp(z0, z1, u)], yaw: (95 + 10 * (1 - u)) * DEG, pitch: -8 * DEG, roll: -80 * DEG, cell: fcell(0) });
          }
        }
        list.push(...tailFan('tail4', [0, 0.48, -1.1], 9, 0.24, 0.045, 32, 4, md ? 1 : 0, { dx: 0.02, dz: 0.18, droop: 4, taper: 0.25, curl: 0.03 }));
        return {
          tex: [256, 128], rough: 0.9,
          list,
          paint(u, t, C) { const s = fract(u * FNC); vane(s, t, C, K.feather, K.top, K.bar); },
          babyPaint: downFeather(hex(0x9A8670), hex(0xB8A68A), null),
        };
      },
      eyes: [{ bone: 'head', p: [0.026, 0.735, 0.47], r: 0.009, dir: [0.8, 0.15, 0.55], iris: 0xC89A30, irisR: 0.9, pupilR: 0.38 }],
      mouth: [0, 0.665, 0.66],
      anim: {
        type: 'legged', biped: true, walk: 1.2, trot: 3.5, run: 9.0, stride: 0.55, strideMax: 2.4, maxRate: 3.6,
        duty: [0.62, 0.48, 0.38], lift: [0.06, 0.08], flexF: 0.5, flexH: 0.8, splay: 0,
        gaits: { w: [0, 0, 0.0, 0.5], t: [0, 0, 0.0, 0.5], g: [0, 0, 0.0, 0.5] },
        bob: [0.006, 0.01, 0.015], pitchRun: 0.06, flexRun: 0.02, roll: 0.02,
        legs: [{ n: ['thighL', 'shinL', 'hmetaL', 'hpawL'], front: false, pole: [0, 0, 1] }],
        spine: ['hips', 'chest'], wave: 0,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.35, 0.35, 0.3], nod: 0.05, runNeck: 0.08, trotNeck: 0.04,
        chew: 0.05, chewRate: 6, eatY: 0.02, eatMax: 2.4, eatPitch: 0.45, eatDrop: 0.25,
        tail: ['tail1', 'tail2', 'tail3', 'tail4'], tailSway: 0.04, tailWalk: 0.04, tailRun: [0.05, 0.02, 0.0, 0.0],
        lookAmp: 0.9, breathe: 0.004,
        sleep: { style: 'fold', neck: [1.2, 0.5], tail: [0.9, 0.02], roll: 0, bend: 0.3 },
      },
      // the chick: its own small size, a big head with big eyes, a short snout, long legs (and down: its color map)
      baby: { head: 0.75, muzzle: 0.6, eye: 1.5, neck: [0.42, 0.45], body: [0.42, 0.42, 0.4], leg: [0.5, 0.42], tail: 0.36, rebind: true, tagK: 0.5,
        roles: { armL: 'arm', armR: 'arm', foreL: 'arm', foreR: 'arm', handL: 'arm', handR: 'arm' } },
    };
  };
  // round 17: PTERODACTYL (the big crested Pteranodon longiceps; "Pterodactyl" in the game): about 7 m across the
  // wings, a long toothless pointed beak and a long crest pointing back from the skull (the crest is on the species'
  // horn bone, so a hatchling has none and a girl's is smaller: SEX_LOOK horns), a small furry body (pycnofibres), a
  // tiny tail. Each wing is skin stretched from the very long fourth finger (f0, on the end of the long hand) back to
  // the body and the thigh, with three small clawed fingers at the knuckle and a little membrane in front of the arm.
  // Built level in its flight pose with the wings spread, like the fruit bat, and flown by the bird animator: it
  // flaps slowly and soars, and catches fish at the water surface in flight (grab). On the ground it walks on all
  // fours (anim.crawl) with its wings folded: the arm folds into a long front leg standing on the three small fingers,
  // the wing finger folded up and back along it. The arm's own membrane bones (f1 to f8, as the bat's) fold along the
  // arm and shrink across it.
  const PTERO = {
    sh: [0.12, 0.9, 0.22], arm: [0.26, 0.5, 0.6],
    // the wing finger: [yaw in flight (deg, 0 straight out, 90 straight back), yaw folded (absolute), length]
    finger: [6, 150, 2.0],
    // folded, the wing finger shrinks toward the knuckle (its far end comes up to the shoulder, not high over the back)
    // (round 17: z, and the skin behind it gathers in to the finger, so no flap of it shows)
    fscl: { fold: 0.5, z: 0.12 },
    // the arm's fold (a little of it on each upstroke in flight; folded on the ground it takes PTERO.ground's instead)
    fold: { hum: 60, elb: -95, wri: 10 },
    // the membrane's own bones along the humerus, the forearm and the hand: pointing back in flight, folded up along
    // the arm (their membrane gathers in across the arm as they shrink, sc)
    plag: [{ parent: 'wingL', n: 2, at: [0.35, 0.9], spread: [92, 90], fold: [70, 80] },
      { parent: 'wforeL', n: 3, at: [0.2, 0.9], spread: [90, 88], fold: [140, 148] },
      { parent: 'whandL', n: 3, at: [0.2, 0.9], spread: [86, 80], fold: [146, 150] }],
    // round 17 (ground stance fix): folded on the ground (the animator's gfold): the arm a long front leg bent at the
    // elbow and the wrist, the humerus back along the flank (the membrane gathers in along it, no flaps), the forearm
    // down and forward, the hand straight down to the knuckle on the ground a little out to the side, the wing finger
    // folded up and back along the side; [roll, pitch, yaw] of the folded plane and [hum, elb, wri] (deg), the
    // grown-up's and the hatchling's (short arms: straighter); the membrane bones keep their folds along the arm, their
    // skin gathered in to them along it too (sx)
    ground: { fold: [-70, 40, 0, 60, -130, 50], baby: [-75, 30, -10, 50, -85, 20], finger: 150, sx: 0.1 },
  };
  SPEC.pterodactyl = () => {
    const K = { body: hex(0x8A7A66), dk: hex(0x5A4A3A), wing: hex(0x6A5446), beak: hex(0xD8C8A0), crest: hex(0xA8402A), leg: hex(0x6A5A4A) };
    const [sx, sy, sz] = PTERO.sh, el = sx + PTERO.arm[0], wr = el + PTERO.arm[1], kn = wr + PTERO.arm[2];
    const W = birdWing({
      sh: PTERO.sh, arm: PTERO.arm, fold: PTERO.fold, spread: { roll: 2, yaw: 0, pitch: 0 },
      folded: { roll: -78, yaw: 0, pitch: 20 }, foldedPos: [0.0, 0.0, 0.0],
      flap: { amp: 34, rate: 1.2, upFold: 0.25, twist: 5, glide: 2 },
      sets: [{ parent: 'whandL', n: 1, at: [1, 1], spread: [PTERO.finger[0], PTERO.finger[0]], fold: [PTERO.finger[1], PTERO.finger[1]], blades: [] },
        ...PTERO.plag.map((p) => Object.assign({ blades: [] }, p))],
    });
    W.wing.shrink = true;
    for (let i = 1; i < W.wing.fb.length; i++) W.wing.fb[i].sc = 0.1;
    W.wing.fscl = Object.assign({ n: 1, hd: [0] }, PTERO.fscl);
    // (round 17: the ground fold, see PTERO.ground; the wing finger's turn from its own fold, the others' as folded)
    const gf = (v) => ({ roll: v[0], pitch: v[1], yaw: v[2], hum: v[3], elb: v[4], wri: v[5],
      d: W.wing.fb.map((f, i) => (i ? f.d : (PTERO.ground.finger - v[3] - v[4] - v[5] - PTERO.finger[0]) * DEG)) });
    W.wing.gfold = Object.assign(gf(PTERO.ground.fold), { baby: gf(PTERO.ground.baby), sx: PTERO.ground.sx });
    const fa = PTERO.finger[0] * DEG, fT = (s) => [kn + Math.cos(fa) * PTERO.finger[2] * s, sy, sz - Math.sin(fa) * PTERO.finger[2] * s];
    const xL = 0.1;
    return {
      size: { length: 2.3, height: 1.4, radius: 0.45, eyeHeight: 1.1 },
      tex: [256, 256], rough: 0.85,
      detail: { kind: 'fur', tile: 0.02, amt: 0.1, bump: 0.2, sheen: 0.1 },
      bones: [
        ['hips', null, 0, 0.82, -0.15],
        ['neck', 'hips', 0, 0.92, 0.28],
        ['neck2', 'neck', 0, 1.0, 0.52],
        ['head', 'neck2', 0, 1.06, 0.76],
        // the crest: the species' horn bone (none on a hatchling, smaller on a girl)
        ['hornC', 'head', 0, 1.14, 0.78],
        ['tail', 'hips', 0, 0.82, -0.36],
        ['thighL', 'hips', xL, 0.8, -0.16, 1],
        ['shinL', 'thighL', xL + 0.02, 0.5, -0.08, 1],
        ['hmetaL', 'shinL', xL + 0.02, 0.12, -0.2, 1],
        ['hpawL', 'hmetaL', xL + 0.02, 0.02, -0.12, 1],
        ...W.bones,
      ],
      fur: [
        { name: 'body', bones: ['hips', 'neck'], blend: 0.05, segs: 12, cap0: 2, keys: [
          [0, 0.82, -0.4, 0.03, 0.03, 0.03], [0, 0.84, -0.25, 0.11, 0.1, 0.12], [0, 0.86, 0.0, 0.15, 0.12, 0.16], [0, 0.89, 0.2, 0.13, 0.1, 0.13],
          [0, 0.92, 0.3, 0.07, 0.06, 0.07],
        ] },
        { name: 'neck', bones: ['neck', 'neck2', 'head'], blend: 0.04, segs: 10, keys: [
          [0, 0.92, 0.28, 0.07, 0.06, 0.07], [0, 1.0, 0.52, 0.05, 0.05, 0.05], [0, 1.06, 0.74, 0.045, 0.045, 0.045],
        ] },
        { name: 'head', bones: ['head'], segs: 10, cap0: 2, cap1: 2, keys: [
          [0, 1.08, 0.74, 0.05, 0.05, 0.05], [0, 1.08, 0.88, 0.06, 0.07, 0.07], [0, 1.05, 1.1, 0.04, 0.05, 0.06], [0, 1.01, 1.4, 0.025, 0.03, 0.035],
          [0, 0.98, 1.72, 0.004, 0.004, 0.006],
        ] },
        { name: 'crest', bones: ['hornC'], segs: 8, cap1: 2, keys: [
          [0, 1.13, 0.82, 0.02, 0.06, 0.03], [0, 1.18, 0.55, 0.012, 0.05, 0.02], [0, 1.24, 0.15, 0.006, 0.025, 0.01],
        ] },
        { name: 'leg', mirror: true, bones: ['thighL', 'shinL', 'hmetaL', 'hpawL'], blend: 0.02, segs: 8, cap1: 2, keys: [
          [xL, 0.8, -0.16, 0.05, 0.05, 0.05], [xL + 0.02, 0.5, -0.08, 0.03, 0.03, 0.03], [xL + 0.02, 0.12, -0.2, 0.02, 0.02, 0.02], [xL + 0.02, 0.02, -0.08, 0.025, 0.01, 0.01],
        ] },
        { name: 'arm', mirror: true, bones: ['wingL', 'wforeL', 'whandL', 'f0L'], blend: 0.02, segs: 8, cap1: 2, keys: [
          [sx, sy, sz, 0.05, 0.04, 0.04], [el, sy, sz, 0.035, 0.03, 0.03], [wr, sy, sz, 0.03, 0.025, 0.025], [kn, sy, sz, 0.025, 0.02, 0.02],
          [fT(1)[0], sy, fT(1)[2], 0.006, 0.005, 0.005],
        ] },
      ],
      accent: [
        // procedural membranes: behind the arm and behind the wing finger (the sculpted model has real ones)
        { kind: 'loft', bone: 'wforeL', mirror: true, segs: 6, cap0: 2, cap1: 2, col: 0x6A5446, keys: [
          [sx + 0.05, sy, sz - 0.2, 0.2, 0.004, 0.004], [el, sy, sz - 0.3, 0.3, 0.004, 0.004], [kn - 0.05, sy, sz - 0.25, 0.25, 0.004, 0.004],
        ] },
        { kind: 'loft', bone: 'f0L', mirror: true, segs: 6, cap0: 2, cap1: 2, col: 0x6A5446, keys: [
          [kn + 0.1, sy, sz - 0.25, 0.25, 0.004, 0.004], [fT(0.5)[0], sy, fT(0.5)[2] - 0.2, 0.2, 0.004, 0.004], [fT(0.97)[0], sy, fT(0.97)[2] - 0.02, 0.02, 0.003, 0.003],
        ] },
      ],
      accentRough: 0.7,
      eyes: [{ bone: 'head', p: [0.045, 1.1, 0.9], r: 0.018, dir: [0.8, 0.2, 0.55], iris: 0x3A2A1A, irisR: 0.9, pupilR: 0.45 }],
      mouth: [0, 0.98, 1.7],
      paint(P, C) {
        cset(C, K.body);
        cmix(C, K.dk, sstep(0.3, 0.9, P.ny) * 0.4);
        if (P.part === 'head') { cset(C, K.beak); }
        if (P.part === 'crest') cset(C, K.crest);
        if (P.part === 'leg') cset(C, K.leg);
        if (P.part === 'arm') cset(C, K.wing);
        cmul(C, 0.92 + 0.12 * grain(P, 150, 80));
        C.ro = 0.85;
      },
      // the hatchling: paler and fuzzier, a big head and eyes, short wings, a short beak, no crest
      babyPaint(P, C) { cmix(C, hex(0xB0A08A), 0.4); },
      baby: { head: 1.4, muzzle: 0.55, eye: 1.3, neck: [0.7, 1.1], body: [1.15, 1.1, 1.0], leg: [0.8, 1.15], wing: 0.55 },
      anim: {
        type: 'bird', walk: 0.9, run: 2.6, stride: 0.6, strideMax: 1.8, duty: [0.65, 0.5], lift: 0.06, flex: 0.8,
        bob: 0.02, waddle: 0.05, yawSway: 0.05,
        neck: ['neck', 'neck2', 'head'], neckDist: [0.4, 0.35, 0.25], eatPitch: 0.25, eatElev: [-40, -60, -75], eatY: 0.02,
        // (round 17 ground stance: the body tipped up in front about 40 degrees on its long front legs (a hatchling's
        // less, grownStance), the neck in an S, its base forward, then up, the head held forward and level)
        flyElev: [2, -2, -4], flyPitch: 0.0, standPitch: -0.35, grownStance: { pitch: -0.2 }, standElev: [15, 50, 0], runPitch: 0.05,
        tail: 'tail', tailWag: 0.05,
        wing: W.wing, canFly: true, flyLegs: [-0.25, -1.1, 0.4], flyFlex: 0.3, jumpFlap: 0.8,
        lookPeriod: 3.5, lookRate: 2.5, lookAmp: 0.8, lookDist: [0.3, 0.3, 0.4],
        // slow deep wingbeats, then long glides
        soar: { climb: 0.8, every: 7, beats: 3 },
        // on the ground: it walks on all fours, the folded arms stepping in turn (round 17: the hands planted and
        // stepping like feet, lifted lift m; plant, low: see the bird animator)
        crawl: { lift: 0.08, plant: 0.03, low: 0.5 },
        // grab: catching a fish at the water surface in flight: the body tips down, the neck reaches down to dip the
        // beak, the legs trail
        grab: { legs: [-0.1, -0.9, 0.3], pitch: 0.12, wings: 18, neck: [0.25, 0.3, 0.25] },
        sleepNeck: [[0.35, 0], [0.3, 0], [0.3, 0]], sitDrop: 0.8,
      },
    };
  };
  // ===== round 17: prehistoric animals (end) =====

  // ===== round 20: water birds (Canada goose, mandarin duck, common loon, great blue heron, brown pelican) =====
  // All made from existing birds (scaleBird, dropBird), as in rounds 16 and 17: the goose and the pelican from the mute
  // swan, the mandarin duck and the loon from the mallard, the heron from the flamingo. Their sculpts
  // (tools/blender/<id>.py, refit.py) are made on the same base files with the same numbers.
  ids.push('goose', 'mandarin', 'loon', 'heron', 'pelican');
  // a bird spec's bones moved (base units, before dropBird and scaleBird): { name: [x, y, z] }
  const moveBones = (s, mv) => { s.bones = s.bones.map((b) => (mv[b[0]] ? [b[0], b[1], ...mv[b[0]], ...b.slice(5)] : b)); return s; };
  // a wing's flap rate (procedural and sculpted wings)
  const flapRate = (s, rate) => { for (const w of new Set([s.anim.wing, s.modelSpec && s.modelSpec.anim && s.modelSpec.anim.wing])) if (w && w.flap) w.flap = Object.assign({}, w.flap, { rate }); };

  // ===== CANADA GOOSE =====
  // About 1 m: the swan's body at 0.8 of its size on legs 7 cm (swan units) longer, a straighter neck held up, the head
  // level, a short black bill. A black head and neck with a white chinstrap, a brown-gray body barred with pale feather
  // tips, a pale breast, a white belly and undertail, a black tail, black legs. It walks with a waddle, grazes, swims,
  // flies with steady beats and its neck stretched out, and a wild one hisses with its neck out low when something big
  // comes near (anim.hiss). The gosling: yellow-olive down.
  SPEC.goose = () => {
    const k = 0.8;
    const s = scaleBird(dropBird(moveBones(SPEC.swan(), { neck2: [0, 0.6, 0.37], neck3: [0, 0.8, 0.385] }), -0.07, 0.02, 0.2), k);
    const K = { brown: hex(0x7A6A58), pale: hex(0xCFC4B2), black: hex(0x151414), white: hex(0xE4E2DC) };
    s.size.length = 1.0;
    s.paint = (P, C) => {
      const y = P.y / k;
      cset(C, K.brown);
      if (P.part === 'body' || P.part === 'head') {
        cmix(C, K.pale, sstep(0.0, -0.6, P.ny) * sstep(0.62, 0.5, y));
        cmix(C, K.black, sstep(0.6, 0.64, y));
      }
      if (P.part === 'head') cset(C, K.black);
      if (P.part === 'leg') cset(C, K.black);
      cmul(C, 0.94 + 0.1 * noise(P.x * 300, P.y * 300, P.z * 300));
    };
    s.babyPaint = (P, C) => { if (P.part === 'leg') { cset(C, hex(0x3A3834)); return; } downPaint(C, P, hex(0xC8BC5A), 0.1); cmix(C, hex(0x847A44), sstep(0.2, 0.8, P.ny) * 0.6); C.ro = 0.95; };
    s.accent = s.accent.filter((a) => !(a.kind === 'sphere' && a.r > 0.01)).map((a) => Object.assign(a, a.colFn ? { colFn: null, col: 0x161514 } : null));
    const f0 = s.feathers;
    s.feathers = (rest, md) => Object.assign(f0(rest, md), {
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); if (kk <= 1) vane(s2, t, C, hex(0x2E2822), hex(0x3A332C)); else if (kk === 5) vane(s2, t, C, K.black, hex(0x24221F)); else { vane(s2, t, C, hex(0x6E604E), hex(0x5E5242)); cmix(C, hex(0xBFB096), sstep(0.8, 0.95, t) * 0.8); } },
      babyPaint: downFeather(hex(0x8A8048), hex(0xBCB058)),
    });
    Object.assign(s.modelSpec.baby, { head: 1.6, neck: [0.24, 1.75] });
    flapRate(s, 3.6);
    Object.assign(s.anim, { walk: 0.9, run: 2.4, waddle: 0.07, fl: { bias: 3, bob: 0.025, sweep: 6 },
      // round 20: hiss: the neck stretched out low and forward, the bill open, the wings held a little out
      hiss: { elev: [-35, 10, 25, 10], pitch: 0.12, wings: 22 } });
    return s;
  };
  COLLAR.goose = COLLAR.swan;

  // ===== MANDARIN DUCK =====
  // About 45 cm: the mallard's body at 0.78 of its size with a short red bill and a fuller head with a mane. The drake:
  // the white crescent from over the eye back to the copper and purple crest, orange whiskers on the cheeks and two
  // orange sails standing up on his back (feather blades: atlas cell 6, which the mallard used for its black uppertail
  // coverts and curls), a maroon breast with two white and black bars behind it, ochre flanks. The hen (her own colors
  // on his sculpt, mandarinf.json "look": "hen"): gray-brown, a white eye ring and line, no sails or whiskers.
  SPEC.mandarin = () => {
    const k = 0.78, d = SPEC.duck();
    // (the drake's sails, whiskers and crest hang on bones of their own that grow in as he grows up, the horn role, so a
    // duckling has none; a hen's sculpt has no blades on them)
    d.bones.push(['sailL', 'hips', 0.03, 0.274, -0.07, 1], ['whiskL', 'head', 0.026, 0.375, 0.166, 1], ['mcrest', 'head', 0, 0.42, 0.146]);
    d.baby.roles = { sailL: 'horn', sailR: 'horn', whiskL: 'horn', whiskR: 'horn', mcrest: 'horn' };
    const fc5 = fcell(5), fc6 = fcell(6);
    const f0 = d.feathers;
    d.feathers = (rest, md) => {
      const f = f0(rest, md);
      if (!md) return f;
      const drake = md.look !== 'hen';
      // the mallard's black coverts and curls out; olive uppertail coverts in
      f.list = f.list.filter((b) => b.cell[0] !== fc6[0]).concat([-2, -1, 0, 1, 2].map((i) => ({ bone: 'tail', base: [i * 0.008, 0.253 - Math.abs(i) * 0.002, -0.212], yaw: (90 + i * 11) * DEG, pitch: 7 * DEG, len: 0.05, wid: 0.04, curl: 0.04, cell: fc5 })));
      if (drake) f.list.push(
        // the sails: two broad orange tertials standing up on the back, their faces turned out
        { bone: 'sailL', mirror: true, base: [0.03, 0.274, -0.07], yaw: 84 * DEG, pitch: 80 * DEG, roll: 90 * DEG, len: 0.082, wid: 0.066, curl: -0.06, camber: 0.004, cell: fc6 },
        // the whiskers: a fan of long narrow orange feathers down the cheek and the side of the neck
        ...[0, 1, 2, 3, 4].map((i) => ({ bone: 'whiskL', mirror: true, base: [0.026 + i * 0.0012, 0.375 - i * 0.005, 0.166 - i * 0.004], yaw: (66 - i * 3) * DEG, pitch: (-16 - i * 11) * DEG, roll: 80 * DEG, len: 0.046 - i * 0.003, wid: 0.015, curl: 0.06, cell: fc6 })),
        // the long crest over the nape
        ...[0, 1].map((i) => ({ bone: 'mcrest', base: [0, 0.42 - i * 0.007, 0.146 - i * 0.008], yaw: 90 * DEG, pitch: (-14 - i * 16) * DEG, roll: 90 * DEG, len: 0.045, wid: 0.03, curl: 0.06, cell: fc6 })));
      return f;
    };
    const s = scaleBird(d, k);
    const K = { ochre: hex(0xC89654), maroon: hex(0x4E2238), back: hex(0x4A4434), belly: hex(0xEDEBE6), buff: hex(0xE8C9A0), orange: hex(0xE0782A), green: hex(0x1E3A2C) };
    s.paint = (P, C) => {
      const y = P.y / k;
      C.ro = 0.85; C.me = 0;
      if (P.part === 'body') { cset(C, K.ochre); cmix(C, K.belly, sstep(-0.5, -0.85, P.ny)); cmix(C, K.back, sstep(0.25, 0.6, P.ny)); cmix(C, K.maroon, sstep(0.06, 0.1, P.z / k) * sstep(0.283, 0.272, y)); cmix(C, K.orange, sstep(0.3, 0.33, y)); }
      else if (P.part === 'head') { cset(C, K.buff); cmix(C, K.green, sstep(0.3, 0.7, P.ny)); }
      else if (P.part === 'leg') cset(C, hex(0xE8A030));
      else cset(C, K.back);
    };
    s.accent = s.accent.map((a) => (a.kind === 'loft' && a.bone === 'head' ? Object.assign(a, { col: 0xC8241C }) : a));
    flapRate(s, 7.5);
    Object.assign(s.anim, { walk: 0.7, run: 2.0 });
    return s;
  };
  COLLAR.mandarin = COLLAR.duck;

  // ===== COMMON LOON =====
  // About 80 cm: the mallard's body at 1.4 of its size with a long black dagger bill. A glossy black head and neck with
  // a striped white necklace and throat bar, a black back checkered white, white below, red eyes. It sits low in the
  // water, swims and dives for fish with its wings tucked in and its feet kicking (anim.dive, as the puffin's), walks
  // badly (its legs are far back: slow, rolling steps) and flies fast on quick beats with its head a little low. The
  // chick: sooty brown-black down.
  SPEC.loon = () => {
    const k = 1.4, d = SPEC.duck();
    const f0 = d.feathers;
    d.feathers = (rest, md) => { const f = f0(rest, md); f.list = f.list.filter((b) => !(b.curl > 0.5)); return f; };
    const s = scaleBird(d, k);
    const K = { black: hex(0x141518), white: hex(0xF0EFEA) };
    s.size.length = 0.8;
    s.paint = (P, C) => { cset(C, K.black); if (P.part === 'body') cmix(C, K.white, sstep(-0.1, -0.5, P.ny) * sstep(0.39, 0.33, P.y)); C.ro = 0.7; C.me = 0; };
    s.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0x3A3A3C) : hex(0x2E2622)); C.ro = 0.95; };
    // the dagger bill (procedural body; the sculpt has its own)
    const bill = [[0, 0.3805, 0.186, 0.0074, 0.016, 0.0074], [0, 0.3778, 0.215, 0.0052, 0.0085, 0.0052], [0, 0.3753, 0.244, 0.003, 0.0028, 0.003], [0, 0.3741, 0.2625, 0.0008, 0.0006, 0.0008]];
    s.accent = [{ kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, col: 0x15161A, babyCol: 0x4A4A4E, keys: bill.map((a) => a.map((v) => v * k)) },
      ...s.accent.filter((a) => a.bone !== 'head').map((a) => Object.assign(a, { col: 0x222326, babyCol: 0x3A3A3C }))];
    flapRate(s, 5.2);
    Object.assign(s.anim, {
      walk: 0.35, run: 0.9, waddle: 0.16, yawSway: 0.1, floatDepth: 0.1, swimDrop: 0.1, dabble: false,
      flyElev: [0, -6, -14], swimEatPitch: 0.25,
      // round 20: under the water it lies level and long, the wings tucked in, the feet kicking behind
      dive: { pitch: 0.12, elev: [12, 4, -4], legs: [-0.05, -0.95, 0.4, 0.3], rate: 0.2, amp: 0.04, fold: 1.0 },
    });
    return s;
  };
  COLLAR.loon = COLLAR.duck;

  // ===== GREAT BLUE HERON =====
  // About 1.1 m tall: the flamingo's body at 0.9 of its size on legs 17 cm (flamingo units) shorter, with a long
  // straight yellow dagger bill. Blue-gray, a white face with a black stripe over the eye running back into two long
  // black plumes, a gray neck with a white front streaked black, long pale plumes hanging over the breast and the back
  // (feather blades: atlas cells 6 and 7), rusty thighs. It wades slowly in shallow water, stands still, rests on one leg
  // (the flamingo's anim.oneLeg), and strikes down fast at fish; it flies with slow deep beats, the neck folded back in
  // an S and the legs trailing. The chick: shaggy gray down.
  SPEC.heron = () => {
    const k = 0.9, D = 0.17, f6 = fcell(6), f7 = fcell(7);
    const d = dropBird(SPEC.flamingo(), D, 0.05, 0.7);
    const f0 = d.feathers, Y = (y) => y - D;
    d.feathers = (rest, md) => {
      const f = f0(rest, md);
      if (md) f.list.push(
        // two long black plumes from the back of the head
        ...[0, 1].map((i) => ({ bone: 'head', base: [0, Y(1.404) - i * 0.004, 0.168], yaw: 90 * DEG, pitch: (-8 - i * 9) * DEG, roll: 90 * DEG, len: 0.12 - i * 0.02, wid: 0.009, curl: 0.04, cell: f7 })),
        // long pale plumes hanging over the breast from the lower neck
        ...[-2, -1, 0, 1, 2].map((i) => ({ bone: 'neck', base: [i * 0.008, Y(1.02) - Math.abs(i) * 0.006, 0.3 - Math.abs(i) * 0.008], yaw: (-90 + i * 8) * DEG, pitch: (-74 + Math.abs(i) * 3) * DEG, len: 0.13 - Math.abs(i) * 0.012, wid: 0.016, curl: 0.06, cell: f6 })),
        // and over the back, drooping toward the tail
        ...[0, 1, 2].map((i) => ({ bone: 'hips', mirror: true, base: [0.03 + i * 0.012, Y(0.985) - i * 0.006, -0.04 - i * 0.02], yaw: (90 - 4 - i * 4) * DEG, pitch: (-12 - i * 3) * DEG, len: 0.2 - i * 0.03, wid: 0.018, curl: 0.05, cell: f6 })));
      return f;
    };
    const s = scaleBird(d, k);
    const K = { blue: hex(0x6E7E90), white: hex(0xEDEDE8), black: hex(0x18191C), neck: hex(0x8C8A94), leg: hex(0x7E7A58) };
    s.size.length = 1.0;
    s.paint = (P, C) => {
      cset(C, P.part === 'head' ? K.white : P.part === 'leg' ? K.leg : K.blue);
      if (P.part === 'body') cmix(C, K.neck, sstep(0.95, 1.05, P.y / k + D));
      cmul(C, 0.94 + 0.1 * noise(P.x * 300, P.y * 300, P.z * 300)); C.ro = 0.85;
    };
    const bill = [[0, Y(1.398) + 0.002, 0.23, 0.009, 0.012, 0.012], [0, Y(1.398) - 0.003, 0.29, 0.006, 0.007, 0.007], [0, Y(1.398) - 0.006, 0.36, 0.002, 0.002, 0.002], [0, Y(1.398) - 0.0062, 0.375, 0.0006, 0.0006, 0.0006]];
    s.accent = [{ kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, col: 0xD8B23C, babyCol: 0x5A564E, keys: bill.map((a) => a.map((v) => v * k)) },
      ...s.accent.filter((a) => a.bone !== 'head').map((a) => Object.assign(a, { col: 0x7E7A58, babyCol: 0x6A6462 }))];
    s.eyes = [Object.assign(s.eyes[0], { iris: 0xE8D040 })];
    flapRate(s, 2.2);
    for (const w of new Set([s.anim.wing, s.modelSpec.anim.wing])) w.flap = Object.assign({}, w.flap, { amp: 58 });
    Object.assign(s.anim, {
      walk: 0.55, run: 1.8, eatSweep: null, peck: 0.3, peckRate: 1.1, standPitch: -0.12,
      eatElev: [-35, -70, -80, -85, -70], drinkElev: [-35, -70, -80, -85, -70],
      // round 20: the neck folded back in an S in flight, the head drawn in over the shoulders
      flyElev: [55, 130, -30, 10, -5], flyLegs: [-0.1, -0.98, 0.3], fl: { bias: 2, bob: 0.03, sweep: 6 },
    });
    return s;
  };
  COLLAR.heron = COLLAR.flamingo;

  // ===== BROWN PELICAN =====
  // About 1.2 m long, 2 m across the wings: the swan's body at 0.72 of its size with the pelican's huge bill and throat
  // pouch, the bill resting down along the front of the S neck. A white head with a pale yellow crown, white stripes
  // down the neck, the back of the neck dark chestnut, a silvery gray-brown body, a dark belly, black legs. It swims and
  // flies a few beats and then glides low (anim.soar), its head drawn back onto its shoulders. The chick: white down.
  SPEC.pelican = () => {
    const k = 0.72, s = scaleBird(SPEC.swan(), k);
    const K = { gray: hex(0x8C8478), white: hex(0xE8E6E0), chest: hex(0x4A2A1E), belly: hex(0x463C34), bill: 0x8E8A86 };
    s.size.length = 1.2;
    s.paint = (P, C) => {
      const y = P.y / k;
      cset(C, K.gray);
      if (P.part === 'body') { cmix(C, K.belly, sstep(-0.2, -0.7, P.ny)); cmix(C, K.white, sstep(0.6, 0.7, y) * sstep(-0.2, 0.3, P.nz)); cmix(C, K.chest, sstep(0.6, 0.7, y) * sstep(0.0, -0.5, P.nz)); }
      if (P.part === 'head') cset(C, K.white);
      if (P.part === 'leg') cset(C, hex(0x1E1C1A));
      C.ro = 0.86;
    };
    s.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0x5A5654) : hex(0xE4E2DC)); C.ro = 0.95; };
    // the long bill (procedural body; the sculpt has its own): from the face down and forward
    const bill = [[0, 0.995, 0.42, 0.017, 0.02, 0.016], [0, 0.88, 0.52, 0.014, 0.03, 0.014], [0, 0.76, 0.62, 0.013, 0.022, 0.013], [0, 0.69, 0.68, 0.006, 0.008, 0.006]];
    s.accent = [{ kind: 'loft', bone: 'head', segs: 10, cap1: 2, capLen1: 0.5, col: K.bill, babyCol: 0x8A8682, keys: bill.map((a) => a.map((v) => v * k)) },
      ...s.accent.filter((a) => a.bone !== 'head').map((a) => Object.assign(a, { col: 0x1E1C1A, babyCol: 0x5A5654 }))];
    s.eyes = [Object.assign(s.eyes[0], { iris: 0xE8E2C0 })];
    s.feathers = ((f0) => (rest, md) => Object.assign(f0(rest, md), {
      paint(u, t, C) { const kk = Math.floor(u * FNC), s2 = fract(u * FNC); if (kk <= 1) vane(s2, t, C, hex(0x2C2620), hex(0x3E3830)); else vane(s2, t, C, hex(0x8A8276), hex(0xBCB6AA)); },
      babyPaint: downFeather(hex(0xC4C2BC), hex(0xE4E2DC)),
    }))(s.feathers);
    Object.assign(s.modelSpec.baby, { head: 1.3, muzzle: 0.4 });
    Object.assign(s.anim, {
      walk: 0.7, run: 1.8, waddle: 0.1, dabble: false, fstyle: 'soar', soar: { climb: 0.5, every: 3.0, beats: 5 },
      // round 20: in flight the head is drawn back onto the shoulders, the bill resting on the breast
      flyElev: [60, 125, 0, -12], fl: { bias: 2, bob: 0.025, sweep: 6, splay: 10 },
    });
    return s;
  };
  COLLAR.pelican = COLLAR.swan;
  // ===== round 20: small and pet birds (a house sparrow, an American goldfinch, an eastern bluebird, a pileated
  // woodpecker, a budgerigar and a sulphur-crested cockatoo) =====
  // All made from existing birds, as in rounds 16 and 17: the sparrow, the goldfinch and the woodpecker are the
  // chickadee's bird body at a new size (songBird), the bluebird the robin's (songBird with the robin's numbers), the
  // budgie and the cockatoo the cockatiel's (scaleBird). Their sculpts (tools/blender/<id>.py) are made on the same base
  // files with the same numbers (tools/blender/refit.py). A girl with her own colors is a coat on the boy's sculpt
  // (game/models/<id>f.json, SEX_LOOK model).
  ids.push('sparrow', 'goldfinch', 'bluebird', 'woodpecker', 'budgie', 'cockatoo');

  // ===== SPARROW (house sparrow) =====
  // About 16 cm: the chickadee's body at 1.2 with a thick cone-shaped seed-eater's bill. The boy: a gray crown, chestnut
  // from behind the eye down the side of the nape, pale gray cheeks, a black bib, a streaked brown and black back, a white
  // wing bar, a black bill. The girl (her own colors on the same sculpt): plain buff-brown with a pale buff stripe over
  // the eye and a streaked back, a horn-colored bill. It hops, and flies in quick bursts with dips.
  SPEC.sparrow = () => {
    const K = { brown: hex(0x7A5A3C), chestnut: hex(0x8E4A26), gray: hex(0x8A8A86), cheek: hex(0xC8C6BE), belly: hex(0xC4C0B6), black: hex(0x1A1612), white: hex(0xEEEAE0) };
    return songBird({
      k: 1.2, lenK: 1.02,
      bill: [[0, 0.0713, 0.047, 0.0033, 0.0036, 0.0034], [0, 0.071, 0.0505, 0.0026, 0.0028, 0.0027], [0, 0.0704, 0.054, 0.0016, 0.0017, 0.0017], [0, 0.0698, 0.0568, 0.0006, 0.0006, 0.0006]],
      billCol: 0x1E1A18, babyBillCol: 0x8A7A5A, legCol: 0xB09078, claw: 0x4A3A30, babyLeg: 0xB8A08C,
      mouth: [0, 0.0699, 0.0568],
      eye: { r: 0.0025 * 1.2, iris: 0x1E140C },
      // (atlas cell 3, the white-tipped median coverts, only on the row that makes the wing bar)
      wing: { s: 0.25, prim: 0.92, wid: 1.25, tip: 0.38, cells: { pcov: 7, mcov: 6 } },
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.047 * k, 0.017 * k, 14, -6, 5, { dx: 0.008 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 20, taper: -0.08, curl: 0.03, tip: md ? undefined : 0.85 }),
      down: [0x6E6258, 0x8A7E72],
      paint(q, C) {
        cset(C, K.brown);
        cmix(C, K.belly, sstep(0.1, -0.5, q.ny));
        if (q.part === 'head') { cmix(C, K.cheek, sstep(0.2, 0.7, Math.abs(q.nx))); cmix(C, K.gray, sstep(0.076, 0.08, q.y)); }
        if (q.part === 'head' || q.part === 'body') cmix(C, K.black, sstep(0.069, 0.066, q.y) * sstep(0.034, 0.042, q.z) * sstep(0.008, 0.005, Math.abs(q.x)));
        if (q.part === 'wcov') cset(C, K.chestnut);
        if (q.part === 'leg') cset(C, hex(0xB09078));
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 0 || kk === 1) vane(s, t, C, hex(0x4A3A2C), hex(0x8A6A48), hex(0x2A2018));
        else if (kk === 2) { vane(s, t, C, hex(0x5A3E28), hex(0x8E4A26), hex(0x2A2018)); cmix(C, K.white, sstep(0.82, 0.9, t)); }
        else vane(s, t, C, hex(0x6A4A30), hex(0x9A7A58), hex(0x2A2018));
      },
      anim: { walk: 0.4, run: 1.0 },
    });
  };

  // ===== GOLDFINCH (American goldfinch) =====
  // About 12 cm: the chickadee's body at 0.9 with a small pink-orange cone bill. The boy: bright lemon yellow, a black
  // cap on the forehead, black wings with white bars, a white rump and undertail, a black notched tail. The girl (her own
  // colors on the same sculpt): dull olive-yellow, brownish black wings with buff bars, no cap. It hops, and flies in
  // deep bounds (fl.dip: the body dips farther with the wings tucked than other small birds').
  SPEC.goldfinch = () => {
    const K = { yellow: hex(0xF2D41C), yellowDk: hex(0xD8B814), black: hex(0x141210), white: hex(0xF0EEE6) };
    return songBird({
      k: 0.9, lenK: 0.98,
      bill: [[0, 0.0713, 0.0472, 0.0029, 0.0031, 0.003], [0, 0.071, 0.0505, 0.0022, 0.0024, 0.0023], [0, 0.0704, 0.0538, 0.0013, 0.0014, 0.0014], [0, 0.0699, 0.0562, 0.0005, 0.0005, 0.0005]],
      billCol: 0xE89A72, babyBillCol: 0x7A6A5A, legCol: 0xB8907A, claw: 0x4A3A30, babyLeg: 0xB8A08C,
      mouth: [0, 0.07, 0.0562],
      eye: { r: 0.0026 * 0.9, iris: 0x1A120C },
      // (the folded wing set a little farther out: on the chickadee's full body it sank into the sides)
      wing: { s: 0.25, prim: 0.98, wid: 1.2, tip: 0.36, foldedPos: [0.0048, 0.0003, -0.002], cells: { mcov: 6 } },
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.05 * k, 0.016 * k, 16, -3, 5, { dx: 0.008 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 20, taper: -0.22, curl: 0.03, tip: md ? undefined : 0.85 }),
      down: [0x7E7A62, 0x9A967C],
      paint(q, C) {
        cset(C, K.yellow);
        cmix(C, K.yellowDk, sstep(0.3, 0.9, q.ny) * 0.3);
        cmix(C, K.white, sstep(-0.022, -0.032, q.z));
        if (q.part === 'head') cmix(C, K.black, sstep(0.0765, 0.08, q.y + 0.25 * (q.z - 0.045)) * sstep(0.04, 0.048, q.z));
        if (q.part === 'wcov') cset(C, K.black);
        if (q.part === 'leg') cset(C, hex(0xB8907A));
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        vane(s, t, C, K.black, hex(0x2A2620), hex(0x0E0C0A));
        if (kk === 1 || kk === 2) cmix(C, K.white, sstep(0.8, 0.9, t) * 0.9);
      },
      anim: { walk: 0.32, run: 0.85, fl: { bound: [3, 0.34], dip: 1.1 } },
    });
  };

  // ===== BLUEBIRD (eastern bluebird) =====
  // About 18 cm: the robin's body (a thrush, like the bluebird) at 1.33 of the chickadee's size, a rounder head and a short
  // thin black bill. The boy: bright royal blue above, a rusty orange throat and breast, a white belly. The girl (her
  // own colors on the same sculpt): gray-blue above with blue wings and tail, a paler orange breast, a white eye ring. The
  // chick: gray with white speckles. It hops, perches upright and flies with steady beats.
  SPEC.bluebird = () => {
    const K = { blue: hex(0x2E5EC8), blueDk: hex(0x1E3E96), orange: hex(0xC0602C), white: hex(0xF0EEE8) };
    return songBird({
      k: 1.33, lenK: 1.04,
      bill: [[0, 0.0712, 0.0465, 0.0024, 0.0026, 0.0025], [0, 0.0708, 0.0503, 0.0018, 0.0019, 0.0019], [0, 0.0702, 0.0538, 0.001, 0.001, 0.001], [0, 0.0697, 0.0563, 0.0004, 0.0004, 0.0004]],
      billCol: 0x1A1A1E, babyBillCol: 0x4A4440, legCol: 0x2A2A2E, claw: 0x161618, babyLeg: 0x6A6660,
      mouth: [0, 0.0698, 0.0563],
      eye: { r: 0.0028 * 1.33, iris: 0x140E0A },
      wing: { s: 0.25, prim: 1.0, wid: 1.2, tip: 0.36, foldedPos: [0.0048, 0.0003, -0.002] },   // (as the goldfinch's)
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.054 * k, 0.017 * k, 14, -4, 5, { dx: 0.008 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 20, taper: -0.06, curl: 0.03, tip: md ? undefined : 0.85 }),
      down: [0x7A7C80, 0x9A9CA0],
      paint(q, C) {
        cset(C, K.blue);
        cmix(C, K.orange, sstep(0.15, -0.45, q.ny) * sstep(-0.012, 0.004, q.z));
        cmix(C, K.white, sstep(-0.6, -0.92, q.ny) * sstep(0.01, -0.006, q.z) + sstep(-0.024, -0.034, q.z) * sstep(0.1, -0.5, q.ny));
        if (q.part === 'leg') cset(C, hex(0x2A2A2E));
      },
      featherPaint(u, t, C) {
        const s = fract(u * FNC);
        vane(s, t, C, K.blue, hex(0x4A7AE0), K.blueDk);
        cmix(C, hex(0x1A1A22), sstep(0.8, 1.0, t) * 0.5);
      },
      anim: { walk: 0.4, run: 1.1, standPitch: -0.62, standElev: [66, -2], fstyle: 'flap', lookPeriod: 1.8, lookRate: 7 },
    });
  };

  // ===== WOODPECKER (pileated woodpecker) =====
  // About 45 cm, crow-sized: the chickadee's body at 3.3 with shorter legs (drop), a slim body, a long neck and head, a
  // flaming red pointed crest and a long gray chisel bill, all sculpted. Black, a white stripe from the face down the side
  // of the neck, a white chin, white under the wings in flight, stiff pointed tail feathers. The boy has a red moustache
  // stripe and red down to the bill; the girl (her own colors on the same sculpt) a black moustache and a black forehead.
  // It hops on the ground and flies in deep swoops. Its own move (SPECIES trunk, anim.trunk): it climbs tree trunks
  // (SPECIES climb), clinging upright, propped on its stiff tail, hitching up in little jumps, and now and then drums on
  // the trunk with its bill, its head hammering.
  SPEC.woodpecker = () => {
    const K = { black: hex(0x16141A), white: hex(0xF0EEE8), red: hex(0xD01A1E) };
    return songBird({
      k: 3.3, drop: 0.008, lenK: 1.08,
      bill: [[0, 0.0728, 0.0495, 0.0031, 0.0033, 0.0031], [0, 0.0725, 0.055, 0.0024, 0.0026, 0.0024], [0, 0.0721, 0.0605, 0.0015, 0.0016, 0.0014], [0, 0.0717, 0.0655, 0.0006, 0.0007, 0.0005]],
      billCol: 0x6A6A70, babyBillCol: 0x8A8A8E, legCol: 0x5A5A60, claw: 0x2A2A2E, babyLeg: 0x7A7A7E,
      mouth: [0, 0.0718, 0.0655], gape: [0.0032, 0.0712, 0.051],
      eye: { r: 0.0015 * 3.3, iris: 0xD8D0B0, pupilR: 0.42, babyIris: 0x2A2420 },
      wing: { s: 0.25, prim: 0.9, wid: 1.4, tip: 0.48, flap: { amp: 74, rate: 7, upFold: 0.45, twist: 10, glide: 4 } },
      // stiff black tail feathers ending in points (it props itself on them on a trunk)
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.051, -0.036]), md ? 12 : 8, 0.054 * k, 0.015 * k, 12, -6, 5, { dx: 0.007 * k, dy: 0.003 * k, dz: 0.002 * k, roll: 18, taper: 0.22, curl: 0.0, tip: 0.35 }),
      down: [0x3A3840, 0x54525A],
      paint(q, C) {
        cset(C, K.black);
        if (q.part === 'head') {
          cmix(C, K.red, sstep(0.08, 0.084, q.y));
          cmix(C, K.white, sstep(0.0035, 0.0015, Math.abs(q.y - 0.0735 + 0.15 * (q.z - 0.045))) * sstep(0.03, 0.04, q.z));
        }
        if (q.part === 'leg') cset(C, hex(0x5A5A60));
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        vane(s, t, C, K.black, hex(0x2A2830), hex(0x0E0E10));
        if (kk === 0 || kk === 1) cmix(C, K.white, sstep(0.3, 0.12, t) * 0.9);
      },
      anim: { walk: 0.5, run: 1.4, standPitch: -0.55, lookPeriod: 2.0, lookRate: 6, fl: { bound: [4, 0.32], dip: 0.8 },
        // round 20 (the woodpecker; no other bird has it): trunk, its pose clinging to a tree trunk (60_actors climb mode
        // stands the body on end, belly to the bark): pitch, the body leaning out from the bark at the head (rad); elev, the neck's
        // segment elevations (deg, as standElev); low, how far the body comes in to the bark on bent legs (a share of the
        // hip height); tail,
        // the tail pressed to the bark (rad); hop, the hitch up the trunk (a share of the body length); drum: beats a
        // second, how far the head swings (rad), seconds between bursts
        trunk: { pitch: -0.2, elev: [24, -14], low: 0.55, tail: 0.55, hop: 0.12, drum: [15, 0.12, 4.5] } },
    });
  };

  // ===== BUDGIE (budgerigar) =====
  // About 18 cm with its long pointed tail: the cockatiel's body at 0.6 without the crest. Wild colors: a green body, a
  // yellow face and forehead, fine black barring on the back of the head and down the back, small violet-blue cheek
  // patches and three black throat spots each side, a blue tail. A boy has a blue cere over the bill, a girl a tan one
  // (her own colors on the same sculpt). The chick: gray-white fluff. It hops, and flies fast with steady beats.
  SPEC.budgie = () => {
    const c = SPEC.cockatiel(), K = { green: hex(0x5AB43A), greenDk: hex(0x3E8A2A), yellow: hex(0xF2E04A), black: hex(0x141410), blue: hex(0x2E5AB8) };
    const f0 = c.feathers;
    c.feathers = (rest, md) => {
      const f = f0(rest, md);
      f.list = f.list.filter((b) => b.bone !== 'crest');
      f.paint = (u, t, C) => {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 4 || kk === 5) vane(s, t, C, K.blue, hex(0x4A7ACC), hex(0x1A2A5A));
        else { vane(s, t, C, K.green, K.yellow, K.black); cmix(C, K.black, sstep(0.3, 0.7, t) * 0.5); }
      };
      f.babyPaint = downFeather(hex(0xD8D8D4), hex(0xECECE8), null);
      return f;
    };
    for (const key of ['crest', 'crestHappy', 'crestSleep', 'crestFly']) delete c.anim[key];
    delete c.baby.ear; delete c.baby.roles;
    Object.assign(c.anim, { walk: 0.32, run: 0.85, lookPeriod: 1.8, lookRate: 6 });
    c.paint = (P, C) => {
      cset(C, K.green);
      if (P.part === 'head') cmix(C, K.yellow, sstep(0.36, 0.385, P.y / 0.42));
      if (P.part === 'leg') cset(C, hex(0xB8A0B8));
      C.ro = 0.8;
    };
    c.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0xD8C4C0) : hex(0xDADAD6)); C.ro = 0.95; };
    c.eyes = [Object.assign(c.eyes[0], { iris: 0x1A1410, irisR: 0.95, pupilR: 0.7 })];
    return scaleBird(c, 0.6);
  };

  // ===== COCKATOO (sulphur-crested cockatoo) =====
  // About 50 cm: the cockatiel's body at 1.6 with a heavy dark gray hooked bill (sculpted), a short broad tail and a long
  // yellow crest that lies flat on the head and rises in a fan when it is happy, excited or calling (anim.crestFan: the
  // crest's feathers on three bones, the front ones rising farthest, so it opens like a fan). White all over, yellow
  // under the wings and the tail, a bare pale blue ring round the dark eye (reddish brown in a girl: her own json on
  // the boy's sculpt), gray feet. The chick: white fluff over pink skin. It walks, flies with steady beats and glides.
  SPEC.cockatoo = () => {
    const c = SPEC.cockatiel(), K = { white: hex(0xF4F2EC), shade: hex(0xD8D6CE), yellow: hex(0xF4D428), yellowLt: hex(0xF6E88A) };
    // the crest: long narrow feathers lying back along the crown from the forehead, on three bones (front, middle,
    // back); at rest flat, raised each bone turns up by its share of anim.crestFan (cockatiel units, before scaleBird)
    const crest = [];
    for (const [bone, n, u0, u1] of [['crest', 6, 0.0, 0.3], ['crest2', 6, 0.3, 0.65], ['crest3', 5, 0.65, 1.0]]) {
      for (let i = 0; i < n; i++) {
        const u = lerp(u0, u1, n > 1 ? i / (n - 1) : 0), sd = i % 2 ? 1 : -1;
        crest.push({ bone, base: [sd * 0.0012, lerp(0.1778, 0.1781, u), lerp(0.0545, 0.036, u)], yaw: (90 + sd * lerp(3, 10, u)) * DEG, pitch: lerp(16, 8, u) * DEG,
          roll: sd * 78 * DEG, len: lerp(0.054, 0.036, u), wid: lerp(0.0115, 0.009, u), curl: 0.2, tip: 0.3, cell: fcell(6) });
      }
    }
    c.bones = c.bones.concat([['crest2', 'head', 0, 0.418 * 0.42, 0.098 * 0.42], ['crest3', 'head', 0, 0.416 * 0.42, 0.086 * 0.42]]);
    // broad, rounded wings (the cockatiel's are long and pointed): the same bones, shorter and wider flight feathers,
    // slower beats
    const k0 = 0.42, S0 = (a) => a.map((v) => v * k0);
    const wing2 = (atlas) => stdWing({
      s: 0.98 * k0, sh: S0([0.058, 0.245, 0.05]), prim: 1.08, wid: 1.32, tip: 0.42, atlas,
      folded: { roll: atlas ? -58 : -52, yaw: 3, pitch: -10 }, foldedPos: S0(atlas ? [0.018, 0.0, -0.016] : [0.014, 0.0, -0.016]),
      featherFold: { tert: [112, 104], sec: [106, 92], prim: [97, 90] },
      flap: { amp: 56, rate: 5.5, upFold: 0.35, twist: 10, glide: 6 },
      cells: { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 1, pcov: 3, mcov: 7 },
    });
    const W2 = wing2(false), WA2 = wing2(true);
    c.anim.wing = W2.wing; c.modelSpec.anim.wing = WA2.wing;
    const f0 = c.feathers;
    c.feathers = (rest, md) => {
      const f = f0(rest, md);
      f.list = (md ? WA2 : W2).feathers.concat(
        // a short broad rounded tail under white coverts
        tailFan('tail', [0, 0.205 * 0.42, -0.124 * 0.42], 12, 0.085, 0.017, 14, -10, 5, { dx: 0.006, dz: 0.002, taper: -0.04, curl: 0.03 }),
        tailFan('tail', [0, 0.215 * 0.42, -0.108 * 0.42], 6, 0.042, 0.017, 22, 4, 3, { dx: 0.008, taper: 0.15, curl: 0.04 }),
        crest);
      f.paint = (u, t, C) => {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 6) vane(s, t, C, K.yellow, K.yellowLt, hex(0xC8A818));
        else { vane(s, t, C, K.white, K.shade, hex(0xC8C6BE)); if (kk <= 1 || kk === 5) cmix(C, K.yellowLt, sstep(0.1, 0.6, t) * 0.35); }
      };
      f.babyPaint = downFeather(hex(0xF4F2EE), hex(0xFAF8F4), null);
      return f;
    };
    for (const key of ['crest', 'crestHappy', 'crestSleep', 'crestFly']) delete c.anim[key];
    // round 20 (the cockatoo; no other bird has it): crestFan, the crest's bones and how far each turns up (rad) when it
    // is raised (happy, calling, coming in to land); flat asleep
    Object.assign(c.anim, { walk: 0.36, run: 0.9, standPitch: -0.42, waddle: 0.14, lookPeriod: 2.6, lookRate: 5, crestFan: [['crest', 1.9], ['crest2', 1.35], ['crest3', 0.8]] });
    c.baby.roles = { crest: 'ear', crest2: 'ear', crest3: 'ear' };
    c.baby.ear = 0.3;
    c.paint = (P, C) => { cset(C, K.white); cmix(C, K.shade, sstep(-0.2, -0.8, P.ny) * 0.4); if (P.part === 'leg') cset(C, hex(0x6A6A6E)); C.ro = 0.8; };
    c.babyPaint = (P, C) => { cset(C, P.part === 'leg' ? hex(0xD8B8B0) : hex(0xF0E8E4)); C.ro = 0.95; };
    c.eyes = [Object.assign(c.eyes[0], { iris: 0x141010, irisR: 0.95, pupilR: 0.7 })];
    c.accent = c.accent.map((a) => Object.assign(a, a.bone === 'head' ? { col: 0x2E2C2E, babyCol: 0x8A8480 } : { col: 0x6A6A6E }));
    return scaleBird(c, 1.6);
  };
  Object.assign(COLLAR, { sparrow: COLLAR.chickadee, goldfinch: COLLAR.chickadee, bluebird: COLLAR.chickadee, woodpecker: COLLAR.chickadee, budgie: COLLAR.cockatiel, cockatoo: COLLAR.cockatiel });
  // ===== round 20: small and pet birds (end) =====
  // ===== round 20: farm, field and big birds (wild turkey, ring-necked pheasant, California quail, rock pigeon, emu) =====
  // All five are made from existing birds, as in rounds 16 and 17: the turkey, the pheasant and the quail from the hen
  // (scaleBird; the turkey's legs shorter with dropBird), the pigeon from the chickadee (songBird), the emu from the
  // ostrich (scaleBird). Their sculpts (tools/blender/<id>.py) use the same numbers (tools/blender/refit.py).
  ids.push('turkey', 'pheasant', 'quail', 'pigeon', 'emu');
  // round 20: the hen's wing (the same bones and blades as SPEC.chicken's) with a bird's own wingbeat; atlas: the
  // sculpted model's blades. henBird puts it on a spec made from the hen, with an object modelSpec (the hen's own is a
  // function, which scaleBird leaves alone, so its folded wing would not be sized).
  const henWing = (atlas, flap) => stdWing({
    s: 0.92, sh: [0.06, 0.29, 0.05], prim: 0.85, wid: 1.15, tip: 0.5, atlas,
    folded: atlas ? { roll: -78, yaw: 0, pitch: 10 } : { roll: -38, yaw: 3, pitch: 8 }, foldedPos: atlas ? [0.022, 0.0, -0.02] : [0.012, 0.0, -0.02],
    featherFold: { tert: [110, 102], sec: [104, 90], prim: [96, 88] },
    flap: Object.assign({ amp: 50, rate: 7, upFold: 0.3, twist: 10, glide: 3 }, flap),
    cells: atlas ? { prim: 0, sec: 1, gcov: 2, lcov: 3, tert: 2, pcov: 3 } : { prim: 0, sec: 1, gcov: 2, lcov: 2, tert: 2, pcov: 2 },
  });
  function henBird(s0, flap, baby) {
    const W = henWing(false, flap), WA = henWing(true, flap);
    s0.bones = [...s0.bones.filter(notWing), ...W.bones];
    s0.anim.wing = W.wing;
    s0.modelSpec = { anim: { wing: WA.wing }, baby: Object.assign({ muzzle: 0.42, fluff: 0, wing: 0.12, eye: 1.0 }, baby) };
    return { W, WA };
  }
  const henMoveBones = (s, NB) => { s.bones = s.bones.map((b) => (NB[b[0]] ? [b[0], b[1], ...NB[b[0]], ...b.slice(5)] : b)); };   // round 20 lead: renamed (the water birds have a moveBones of their own)
  const henToes = (f) => [{ a: -30, len: 0.045, r: 0.0045, claw: 0.008 }, { a: 0, len: 0.055, r: 0.005, claw: 0.009 }, { a: 30, len: 0.043, r: 0.0045, claw: 0.008 }, { a: 180, len: 0.025, r: 0.004, lift: 0.004, claw: 0.007 }]
    .map((t) => Object.assign(t, { len: t.len * f, r: t.r * f, claw: t.claw * f, clawCol: 0x4A3E34 }));

  // ===== TURKEY (wild turkey) =====
  // About 1.1 m long and 1 m tall: the hen's body at 2.3 times her size with shorter legs (dropBird) and the head
  // carried higher on a longer neck. The tom: dark bronze body feathers with copper and green sheen and black tips,
  // a bare blue and red head, a red wattle under the chin and a fleshy red snood hanging over the bill (both on the comb
  // bone, so a poult has none), a black hair-like beard on the breast (feather blades on a bone of its own), barred
  // wings and a big tail of chestnut-tipped feathers. Each tail feather and its covert are on a ray bone of their own (as
  // the peacock's train: 25 rays, the species' horn bones for a poult), so when he is happy, or now and then when he
  // stands about, he fans the tail up into a full upright half circle, puffs up his body feathers and drops his wings
  // (spec.extend). The hen (turkeyf.json, "look": "hen": her own colors on his sculpt, SEX_LOOK size 0.7): brown with
  // pale feather edges, no beard, no display. The poult: buff-brown down with dark marks on the head. Walks; flies only
  // in short strong bursts (anim.soar with fast beats).
  SPEC.turkey = () => {
    const k = 2.3, D = 0.025, s0 = SPEC.chicken();
    const HEN = (md) => !!md && md.look === 'hen';
    const K = { bronze: hex(0x3E3022), bronzeHi: hex(0x5E4A2E), black: hex(0x16120E), chest: hex(0x6E4424), buff: hex(0xC8A070), white: hex(0xE6E2D8), red: hex(0xB8262A), blue: hex(0x8EAACC), leg: hex(0xA8807A) };
    henBird(s0, { amp: 58, rate: 6 }, { muzzle: 0.5 });
    // (the comb bone, under the snood and the wattle, sits inside the bill's base: for a poult they shrink away into it)
    henMoveBones(s0, { neck2: [0, 0.36, 0.112], head: [0, 0.425, 0.128], comb: [0, 0.43, 0.15] });
    // the tail: 25 rays (bones on the hips: trainC and tr1L..tr12L with their R twins), each with one tail feather and
    // one covert over it; at rest a closed tail sloping down behind (the outer feathers a little lower), displayed a
    // half circle standing up behind him (hen units, before the leg drop)
    const TR = { y: 0.3, z: -0.14, n: 12, spread: 1.6, fan: 7.4, slope: -24, roof: 0.35 };
    const trSlope = (i) => TR.slope - TR.roof * Math.abs(i);
    const trName = (i) => (i ? 'tr' + Math.abs(i) + (i > 0 ? 'L' : 'R') : 'trainC');
    s0.bones.push(['trainC', 'hips', 0, TR.y, TR.z], ['beard', 'hips', 0, 0.272, 0.142]);
    for (let i = 1; i <= TR.n; i++) s0.bones.push(['tr' + i + 'L', 'hips', 0.002 * i, TR.y, TR.z, 1]);
    const fan = () => {
      const out = [];
      for (let i = 0; i <= TR.n; i++) {
        const th = trSlope(i) * DEG, a = i * TR.spread * DEG, d = [Math.sin(a) * Math.cos(th), Math.sin(th), -Math.cos(a) * Math.cos(th)];
        const at = (s, dy) => [0.002 * i + d[0] * s, TR.y + d[1] * s + dy, TR.z + d[2] * s];
        const b = { bone: trName(i), mirror: i > 0, yaw: (90 + i * TR.spread) * DEG, pitch: th, roll: 0 };
        out.push(Object.assign({ base: at(0.008, (TR.n - i) * 0.0005), len: 0.175, wid: 0.05, curl: 0.03, cell: fcell(5) }, b));
        out.push(Object.assign({ base: at(0.0, 0.006 + (TR.n - i) * 0.0005), len: 0.1, wid: 0.05, curl: 0.04, cell: fcell(6) }, b));
      }
      return out;
    };
    // the beard: a tuft of coarse black bristles hanging from the breast
    const beard = [0, 1, 2, 3, 4, 5, 6].map((j) => ({ bone: 'beard', base: [(j - 3) * 0.0011, 0.272 - Math.abs(j - 3) * 0.0006, 0.142], yaw: -90 * DEG + (j - 3) * 0.06, pitch: (-66 + Math.abs(j - 3) * 2) * DEG,
      roll: (j % 2 ? 90 : 0) * DEG, len: 0.095 - Math.abs(j - 3) * 0.007, wid: 0.009, curl: 0.0, cell: fcell(7) }));
    s0.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.68,
      list: [...henWing(!!md).feathers, ...fan(), ...(HEN(md) ? [] : beard)],
      paint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 0 || kk === 1) { vane(s, t, C, K.black, hex(0x2A2620), K.black); cmix(C, K.white, sstep(0.55, 0.8, Math.sin(t * 34) * 0.5 + 0.5) * 0.8); }
        else if (kk === 5) { vane(s, t, C, K.chest, K.black, K.black); cmix(C, K.black, sstep(0.55, 0.85, Math.sin(t * 40) * 0.5 + 0.5) * 0.5 * sstep(0.85, 0.7, t)); cmix(C, K.black, sstep(0.8, 0.83, t)); cmix(C, K.buff, sstep(0.9, 0.93, t)); }
        else if (kk === 6) { vane(s, t, C, K.bronze, K.bronzeHi, K.black); cmix(C, K.chest, sstep(0.82, 0.88, t)); }
        else if (kk === 7) cset(C, K.black);
        else { vane(s, t, C, K.bronze, K.bronzeHi, K.black); cmix(C, K.black, sstep(0.82, 0.9, t)); }
      },
      babyPaint: downFeather(hex(0xB89A70), hex(0xD0B890), hex(0x6A5038)),
    });
    s0.fur = s0.fur.map((f) => (f.name === 'head' ? Object.assign({}, f, { keys: f.keys.map((q) => [q[0], q[1] + 0.022, q[2] + 0.004, q[3] * 0.75, q[4] * 0.72, q[5] * 0.72, ...q.slice(6)]) }) : f));
    s0.accent = [
      { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0xC8B8A0, babyCol: 0xC0A088, keys: [[0, 0.4325, 0.146, 0.0055, 0.005, 0.005], [0, 0.4305, 0.153, 0.0045, 0.0042, 0.0042], [0, 0.4275, 0.159, 0.0026, 0.0025, 0.0025], [0, 0.4255, 0.1625, 0.001, 0.001, 0.001]] },
      { kind: 'sphere', bone: 'comb', c: [0, 0.428, 0.157], r: 0.004, s: [0.55, 2.2, 0.6], col: 0xB8262A },
      { kind: 'sphere', bone: 'comb', c: [0, 0.41, 0.136], r: 0.008, s: [0.4, 1.5, 0.8], col: 0xB8262A },
      ...babyC(birdToes([0.042, 0.007, 0.004], henToes(1.15), 0xA8807A, 'hpawL'), 0xC8A890),
    ];
    s0.eyes = [Object.assign(s0.eyes[0], { p: [0.0108, 0.4345, 0.1365], r: 0.0034, dir: [0.94, 0.1, 0.32], iris: 0x3A2A1A, irisR: 0.88, pupilR: 0.5, babyIris: 0x1E140E })];
    s0.mouth = [0, 0.4255, 0.1625];
    s0.size = { length: 0.48, height: 0.44, radius: 0.1, eyeHeight: 0.4345 };
    Object.assign(s0.anim, { walk: 0.9, run: 3.0, stride: 0.22, canFly: true, jumpFlap: 0.8, flyLegs: [-0.2, -0.8, 1.6], flyFlex: 1.2, flyElev: [12, 4, -10], flyPitch: 0.05,
      soar: { climb: 0.6, every: 2.2, beats: 7 }, headBob: 0.8, lookPeriod: 2.0, lookRate: 6, lookAmp: 0.8 });
    const roles = { comb: 'horn', beard: 'horn', trainC: 'horn' };
    for (let i = 1; i <= TR.n; i++) roles['tr' + i + 'L'] = roles['tr' + i + 'R'] = 'horn';
    s0.baby = Object.assign(s0.baby, { tail: 0.25, roles });
    s0.paint = (P, C) => {
      cset(C, K.bronze);
      if (P.part === 'body' || P.part === 'drum' || P.part === 'wcov') { cmix(C, K.bronzeHi, sstep(0.3, 0.9, P.ny) * 0.4); cmix(C, K.black, sstep(0.55, 0.8, cells(P.x * 60, P.y * 60, P.z * 60)) * 0.5); }
      if (P.part === 'head') { cset(C, K.red); cmix(C, K.blue, sstep(0.428, 0.434, P.y)); }
      if (P.part === 'leg') { cset(C, K.leg); C.ro = 0.55; }
      if (P.part !== 'leg') C.ro = 0.7;
    };
    s0.babyPaint = (P, C) => {
      if (P.part === 'leg') { cset(C, hex(0xC8A890)); return; }
      downPaint(C, P, hex(0xC0A274), 0.1);
      cmix(C, hex(0x7A5A38), sstep(0.3, 0.8, P.ny) * 0.5);
      C.ro = 0.95;
    };
    // the display (round 20; after the peacock's): the rays swing up into the fan, the real tail under it lifts, the
    // body puffs up (the legs keep their size, as in the round 19 shake), the wings drop and the head draws back
    s0.extend = (R, A) => {
      if (A.mid === 'turkeyf') return null;
      const B = R.bones, hips = B.hips, tail = B.tail, q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
      const rays = [], frame = (d, n) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, n, new THREE.Vector3().crossVectors(d, n)));
      for (let i = -TR.n; i <= TR.n; i++) {
        const b = B[trName(i)];
        if (!b) continue;
        const a = i * TR.spread * DEG, th = trSlope(i) * DEG, ph = i * TR.fan * DEG;
        // (each feather's own frame turns too: its upper side at rest faces forward in the fan, so every feather is
        // seen flat from in front, overlapping its neighbours)
        const rest = new THREE.Vector3(Math.sin(a) * Math.cos(th), Math.sin(th), -Math.cos(a) * Math.cos(th));
        const rn = new THREE.Vector3(-Math.sin(a) * Math.sin(th), Math.cos(th), Math.cos(a) * Math.sin(th));
        const disp = new THREE.Vector3(Math.sin(ph), Math.cos(ph), -0.08).normalize();
        const dn = new THREE.Vector3(0, 0, 1).addScaledVector(disp, -disp.z).normalize();
        rays.push({ b, q: frame(disp, dn).multiply(frame(rest, rn).invert()), disp });
      }
      let f = 0, hold = 0, idleT = 0, nextT = 8 + Math.random() * 20;
      const strut = (v) => {
        for (const r of rays) r.b.quaternion.copy(q.identity().slerp(r.q, v));
        if (tail) tail.rotation.x -= 0.35 * v;   // (the rump's coverts lift with the fan; the tail feathers are the rays)
        if (v < 0.01) return;
        const pf = 1 + 0.1 * v;
        hips.scale.multiplyScalar(pf);
        for (const nm of ['thighL', 'thighR']) if (B[nm]) B[nm].scale.multiplyScalar(1 / pf);
        q2.setFromAxisAngle(X, -0.45 * v);
        for (const nm of ['wingL', 'wingR']) if (B[nm]) B[nm].quaternion.premultiply(q2);
        if (B.neck) B.neck.rotation.x -= 0.2 * v;
        if (B.head) B.head.rotation.x += 0.15 * v;
      };
      // (the menu picture shows him displaying: spec.icon sets the fan up on its own rig)
      R.trainFan = strut;
      return (dt, st) => {
        if ((R.age || 0) < 0.6) return;
        if ((st.happy || 0) > 0.6) hold = Math.max(hold, 5);
        idleT = (st.idle || 0) > 3 && st.mode === 'ground' ? idleT + dt : 0;
        if (idleT > nextT) { hold = 6 + Math.random() * 5; idleT = 0; nextT = 15 + Math.random() * 30; }
        hold = Math.max(0, hold - dt);
        f = damp(f, hold > 0 && st.mode === 'ground' && (st.speed || 0) < 1.0 && !((st.eat || 0) > 0.1) ? 1 : 0, hold > 0 ? 2.6 : 2.0, dt);
        strut(f);
        if (f > 0.85) { const t = st.t || 0; for (const r of rays) { q2.setFromAxisAngle(r.disp, Math.sin(t * 27 + r.disp.x * 3) * 0.02 * sstep(0.85, 1, f)); r.b.quaternion.premultiply(q2); } }
      };
    };
    s0.icon = (R) => (R.age < 0.6 || !R.trainFan ? null : (R.trainFan(1), { size: 1.45, at: [0, 0.56, -0.12], dir: [0.6, 0.2, 1] }));
    return scaleBird(dropBird(s0, D, 0.02, 0.12), k);
  };

  // ===== PHEASANT (ring-necked pheasant) =====
  // About 80 cm with the long tail: the hen's body at 0.95 of her size, slimmer, on a longer neck. The cock: an
  // iridescent green-purple head with small ear tufts (feather blades on the comb bone: they rise when he calls), bare
  // red face wattles, a white neck ring, a copper-gold body with dark scalloped marks, a long pointed barred tail of
  // about 50 cm (the middle feathers longest). The hen (pheasantf.json, "look": "hen", SEX_LOOK size 0.85): mottled
  // buff-brown all over with a shorter tail, no tufts. The chick: striped buff fluff. Walks and runs; flushes up in a
  // burst of fast beats, then glides (anim.soar).
  SPEC.pheasant = () => {
    const k = 0.95, s0 = SPEC.chicken();
    const HEN = (md) => !!md && md.look === 'hen';
    const K = { copper: hex(0xB0602A), gold: hex(0xC8883A), dark: hex(0x2A1A10), green: hex(0x1E3A2A), purple: hex(0x3A2450), white: hex(0xEEEAE0), tail: hex(0x9A7A4E), leg: hex(0x8A7A6A) };
    henBird(s0, { amp: 60, rate: 11 }, null);
    henMoveBones(s0, { neck2: [0, 0.36, 0.118], head: [0, 0.412, 0.133], comb: [0, 0.426, 0.118] });
    const tufts = (md) => (HEN(md) ? [] : [0, 1].map((j) => ({ bone: 'comb', mirror: true, base: [0.0055, 0.4262 - j * 0.0015, 0.122 - j * 0.004], yaw: (112 + j * 8) * DEG, pitch: (34 - j * 8) * DEG, roll: 60 * DEG, len: 0.017 - j * 0.003, wid: 0.0055, curl: 0.05, cell: fcell(7) })));
    s0.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.7,
      list: [
        ...henWing(!!md).feathers,
        // the long, pointed, graduated tail (the middle pair longest), carried a little raised, short coverts over it
        ...tailFan('tail', [0, 0.302, -0.132], 12, HEN(md) ? 0.3 : 0.52, 0.03, 9, 6, 4, { dx: 0.012, dy: 0.004, dz: 0.004, roll: 55, taper: 0.72, curl: 0.02, tip: 0.6 }),
        ...tailFan('tail', [0, 0.31, -0.115], 7, 0.08, 0.04, 22, 14, 6, { dx: 0.016, taper: 0.15, curl: 0.06 }),
        ...tufts(md),
      ],
      paint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 4) { vane(s, t, C, K.tail, hex(0x7A5A3A), K.dark); cmix(C, K.dark, sstep(0.6, 0.85, Math.sin(t * 60) * 0.5 + 0.5) * 0.85); }
        else if (kk === 0 || kk === 1) { vane(s, t, C, hex(0x6A5A44), hex(0x8A7A5E), K.dark); cmix(C, hex(0xC8B890), sstep(0.6, 0.85, Math.sin(t * 30) * 0.5 + 0.5) * 0.5); }
        else if (kk === 7) vane(s, t, C, K.green, K.purple, K.dark);
        else { vane(s, t, C, K.copper, K.gold, K.dark); cmix(C, K.dark, sstep(0.75, 0.88, t) * sstep(0.5, 0.1, Math.abs(s - 0.5) * 2) * 0.8); }
      },
      babyPaint: downFeather(hex(0xC8A870), hex(0xDCC490), hex(0x5A4430)),
    });
    s0.accent = [
      { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0xD8C8A0, babyCol: 0xC8A880, keys: [[0, 0.4155, 0.149, 0.0062, 0.0058, 0.0056], [0, 0.4125, 0.158, 0.0048, 0.0045, 0.0044], [0, 0.4085, 0.166, 0.0026, 0.0026, 0.0025], [0, 0.4055, 0.171, 0.001, 0.001, 0.001]] },
      ...babyC(birdToes([0.042, 0.007, 0.004], henToes(1.0), 0x8A7A6A, 'hpawL'), 0xC8B090),
    ];
    s0.eyes = [Object.assign(s0.eyes[0], { p: [0.0128, 0.4195, 0.142], r: 0.0046, dir: [0.93, 0.12, 0.34], iris: 0xB88A2A, irisR: 0.82, pupilR: 0.45, babyIris: 0x1E140E })];
    s0.mouth = [0, 0.4055, 0.171];
    s0.size = { length: 0.84, height: 0.45, radius: 0.09, eyeHeight: 0.4195 };
    Object.assign(s0.anim, { walk: 1.0, run: 3.6, stride: 0.24, canFly: true, jumpFlap: 0.8, flyLegs: [-0.2, -0.8, 1.6], flyFlex: 1.2, flyElev: [14, 4, -8], flyPitch: 0.02,
      soar: { climb: 0.5, every: 1.6, beats: 8 }, headBob: 0.9, runPitch: 0.2, lookPeriod: 1.8, lookRate: 8, flyTail: 0.0,
      crest: 'comb', crestHappy: 0.5, crestSleep: -0.3, crestFly: -0.3 });
    s0.paint = (P, C) => {
      cset(C, K.copper);
      if (P.part === 'body' || P.part === 'drum' || P.part === 'wcov') { cmix(C, K.gold, sstep(-0.2, -0.8, P.ny) * 0.3); cmix(C, K.dark, sstep(0.6, 0.85, cells(P.x * 90, P.y * 90, P.z * 90)) * 0.6); }
      if (P.part === 'body' && P.y > 0.33) { cset(C, K.green); cmix(C, K.white, sstep(0.335, 0.34, P.y) * sstep(0.35, 0.345, P.y)); }
      if (P.part === 'head') cset(C, K.green);
      if (P.part === 'leg') { cset(C, K.leg); C.ro = 0.55; }
      if (P.part !== 'leg') C.ro = 0.72;
    };
    s0.babyPaint = (P, C) => {
      if (P.part === 'leg') { cset(C, hex(0xC8B090)); return; }
      downPaint(C, P, hex(0xC8A872), 0.1);
      cmix(C, hex(0x5A4430), sstep(0.6, 0.9, Math.sin(P.x * 400) * 0.5 + 0.5) * sstep(0.3, 0.8, P.ny) * 0.7);
      C.ro = 0.95;
    };
    return scaleBird(s0, k);
  };

  // ===== QUAIL (California quail) =====
  // About 25 cm, plump: the hen's body at 0.5 of her size, rounder, on shorter legs, the head on a short neck. The male: a blue-gray
  // breast, a cream belly scaled in chestnut and black, a brown back, a black face and throat edged in white, and a
  // black teardrop plume curling forward from the crown (feather blades on the comb bone, so a chick has none). The
  // female (quailf.json, "look": "hen"): a plainer gray-brown face and a smaller plume. The chick: tiny and striped
  // brown and buff. Runs more than it flies, with quick little steps, and flushes in a whirring burst.
  SPEC.quail = () => {
    const k = 0.5, s0 = SPEC.chicken();
    const HEN = (md) => !!md && md.look === 'hen';
    const K = { blue: hex(0x6A7482), brown: hex(0x7A6650), cream: hex(0xE0D2B0), black: hex(0x141210), leg: hex(0x7A6A5E) };
    henBird(s0, { amp: 62, rate: 16 }, { muzzle: 0.55 });
    henMoveBones(s0, { neck2: [0, 0.325, 0.11], head: [0, 0.365, 0.122], comb: [0, 0.39, 0.135] });
    // the plume: a stack of black feathers from the forehead, rising and curling forward into a teardrop
    const plume = (md) => [0, 1, 2, 3, 4, 5].map((j) => ({ bone: 'comb', base: [(j % 2 ? 1 : -1) * 0.0007, 0.39 - j * 0.0009, 0.134 - j * 0.0012], yaw: -90 * DEG, pitch: (80 - j * 3) * DEG, roll: 90 * DEG,
      len: (HEN(md) ? 0.034 : 0.075) - j * 0.003, wid: 0.02, curl: 0.8, cell: fcell(6) }));
    s0.feathers = (rest, md) => ({
      tex: [256, 128], rough: 0.8,
      list: [
        ...henWing(!!md).feathers,
        ...tailFan('tail', [0, 0.3, -0.13], 8, 0.105, 0.04, 22, 8, 4, { dx: 0.012, dy: 0.004, roll: 30, taper: 0.15, curl: 0.04 }),
        ...plume(md),
      ],
      paint(u, t, C) {
        const kk = Math.floor(u * FNC), s = fract(u * FNC);
        if (kk === 6) vane(s, t, C, K.black, hex(0x2A2622), K.black);
        else if (kk === 4) vane(s, t, C, K.blue, hex(0x58606A), K.black);
        else vane(s, t, C, K.brown, hex(0x8C7860), hex(0x4A3E30));
      },
      babyPaint: downFeather(hex(0xB89A72), hex(0xD0B890), hex(0x5A4430)),
    });
    s0.accent = [
      { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0x1E1A18, babyCol: 0x6A5A4A, keys: [[0, 0.3735, 0.148, 0.0075, 0.0072, 0.007], [0, 0.37, 0.157, 0.0058, 0.0056, 0.0052], [0, 0.3655, 0.164, 0.003, 0.003, 0.003], [0, 0.362, 0.168, 0.0012, 0.0012, 0.0012]] },
      ...babyC(birdToes([0.042, 0.007, 0.004], henToes(1.1), 0x7A6A5E, 'hpawL'), 0xB0A090),
    ];
    s0.eyes = [Object.assign(s0.eyes[0], { p: [0.0158, 0.3765, 0.1385], r: 0.006, dir: [0.92, 0.12, 0.36], iris: 0x2A1A10, irisR: 0.9, pupilR: 0.5, babyIris: 0x1E140E })];
    s0.mouth = [0, 0.3636, 0.169];
    s0.size = { length: 0.48, height: 0.42, radius: 0.1, eyeHeight: 0.3765 };
    Object.assign(s0.anim, { walk: 0.6, run: 3.2, stride: 0.18, strideMax: 2.2, canFly: true, jumpFlap: 0.8, flyLegs: [-0.2, -0.8, 1.6], flyFlex: 1.2, flyElev: [12, 4, -8], flyPitch: 0.02,
      soar: { climb: 0.5, every: 1.2, beats: 10 }, headBob: 1.0, runPitch: 0.12, lookPeriod: 1.4, lookRate: 9,
      crest: 'comb', crestHappy: 0.2, crestSleep: 0.4, crestFly: -0.3 });
    s0.paint = (P, C) => {
      cset(C, K.brown);
      if (P.part === 'body') { cmix(C, K.blue, sstep(0.0, 0.08, P.z) * sstep(0.1, -0.4, P.ny)); cmix(C, K.cream, sstep(-0.5, -0.9, P.ny) * sstep(0.06, 0.0, P.z)); }
      if (P.part === 'head') { cset(C, K.black); cmix(C, K.brown, sstep(0.4, 0.8, P.ny)); }
      if (P.part === 'leg') { cset(C, K.leg); C.ro = 0.55; }
      if (P.part !== 'leg') C.ro = 0.82;
    };
    s0.babyPaint = (P, C) => {
      if (P.part === 'leg') { cset(C, hex(0xB0A090)); return; }
      downPaint(C, P, hex(0xC0A07A), 0.1);
      cmix(C, hex(0x4A3828), sstep(0.6, 0.9, Math.sin(P.x * 500) * 0.5 + 0.5) * sstep(0.3, 0.8, P.ny) * 0.7);
      C.ro = 0.95;
    };
    // (short legs: dropBird brings the body 2.2 cm down over the feet, the same numbers as tools/blender/quail.py)
    return scaleBird(dropBird(s0, 0.045, 0.02, 0.12), k);
  };

  // ===== PIGEON (rock dove, the city pigeon) =====
  // About 33 cm: the chickadee's body at 2.5 times its size with shorter legs (songBird drop), a smaller head (its own
  // sculpt) and longer pointed wings. Blue-gray with two black bars across each wing, an iridescent green and purple
  // neck, an orange-red eye, a white cere over a short dark bill, a dark band at the tail's tip, pink feet. Walks with
  // its head bobbing (round 19), coos and puffs out its neck feathers when it is happy (spec.extend), claps its wings as
  // it takes off (SPECIES takeoff 'clap'), flies fast with steady beats and glides. The squab: sparse yellow fluff over
  // gray skin. Boys and girls look alike.
  SPEC.pigeon = () => {
    const K = { gray: hex(0x8A909C), grayLt: hex(0xA4AAB6), dark: hex(0x3A3E46), black: hex(0x1A1A1E), green: hex(0x3E7A5A) };
    const s = songBird({
      k: 2.5, lenK: 1.0, drop: 0.005,
      bill: [[0, 0.0719, 0.0446, 0.0017, 0.0019, 0.0018], [0, 0.0716, 0.048, 0.0012, 0.0013, 0.0013], [0, 0.0711, 0.0506, 0.0008, 0.0009, 0.0008], [0, 0.0704, 0.0523, 0.0004, 0.0004, 0.0004]],
      billCol: 0x2A2626, babyBillCol: 0x8A7A6A, legCol: 0xC8706E, claw: 0x2A2424, babyLeg: 0xB08A84,
      gape: [0.0016, 0.0712, 0.0458], mouth: [0, 0.0704, 0.0523],
      eye: { p: [0.0079 * 2.5, (0.0757 - 0.005) * 2.5, 0.0452 * 2.5], r: 0.0019 * 2.5, iris: 0xD8501E, irisR: 0.82, pupilR: 0.38, rim: 0x5A2A10, babyIris: 0x2A2020 },
      // (the folded wing a little farther out and turned more upright on the side, so its two black bars show)
      wing: { s: 0.27, prim: 1.15, wid: 1.15, tip: 0.3, flap: { amp: 72, rate: 7, upFold: 0.4, twist: 10, glide: 5 }, folded: { roll: -62 }, foldedPos: [0.0048, 0.0008, -0.002] },
      tail: (md, P3, k) => tailFan('tail', P3([0, 0.05, -0.036]), md ? 12 : 8, 0.05 * k, 0.017 * k, 15, -4, 5, { dx: 0.009 * k, dy: 0.002 * k, dz: 0.002 * k, roll: 16, taper: 0.04, curl: 0.03, tip: md ? undefined : 0.9 }),
      down: [0xC8B870, 0xA49C90],
      paint(q, C) {
        cset(C, K.gray);
        cmix(C, K.grayLt, sstep(0.2, 0.8, q.ny) * 0.25);
        if (q.part === 'head') cset(C, K.dark);
        if (q.part === 'body' && q.y > 0.058) cmix(C, K.green, 0.6);
        if (q.part === 'leg') cset(C, hex(0xC8706E));
      },
      featherPaint(u, t, C) {
        const kk = Math.floor(u * FNC), s2 = fract(u * FNC);
        if (kk === 0) vane(s2, t, C, K.dark, hex(0x4A4E56), K.black);
        else if (kk === 1 || kk === 2) { vane(s2, t, C, K.gray, K.grayLt, K.dark); cmix(C, K.black, sstep(0.72, 0.8, t)); }
        else if (kk === 5) { vane(s2, t, C, K.gray, K.grayLt, K.dark); cmix(C, K.black, sstep(0.78, 0.84, t)); }
        else vane(s2, t, C, K.gray, K.grayLt, K.dark);
      },
      anim: { walk: 0.6, run: 1.8, standPitch: -0.3, headBob: 1.1, lookPeriod: 1.8, lookRate: 7, fstyle: 'flap', fl: { bob: 0.03, sweep: 8 } },
      baby: { head: 1.5, muzzle: 1.0 },
    });
    // round 20: cooing, happy: the neck feathers puff out (the neck bone fattens, the head keeps its size) and the head
    // bows now and then
    s.extend = (R) => {
      const B = R.bones, nk = B.neck, hd = B.head;
      let f = 0, hold = 0;
      return (dt, st) => {
        if (!nk || !hd || (R.age || 0) < 0.6) return;
        if ((st.happy || 0) > 0.6) hold = 4;
        hold = Math.max(0, hold - dt);
        f = damp(f, hold > 0 && st.mode === 'ground' && (st.speed || 0) < 1 ? 1 : 0, 3, dt);
        if (f < 0.002 && nk.scale.x === 1) return;
        nk.scale.set(1 + 0.32 * f, 1 + 0.12 * f, 1 + 0.28 * f);
        hd.scale.set(1 / nk.scale.x, 1 / nk.scale.y, 1 / nk.scale.z);
        const bow = sstep(0.6, 1, Math.sin((st.t || 0) * 2.4)) * f;
        nk.rotation.x += 0.45 * bow; hd.rotation.x -= 0.25 * bow;
      };
    };
    return s;
  };

  // ===== EMU =====
  // About 1.7 m tall, the second tallest bird: the ostrich's body at 0.74 of its size, built heavier and lower: a
  // rounded body of shaggy gray-brown feathers that droop like hair over its sides and thighs (each feather is split in
  // two; they hang in long dark-tipped tufts), a bare blue-gray neck and face with sparse dark feathers, dark feathers
  // on the crown, a red-brown eye, a short broad dark bill, tiny wings hidden in the feathers (no feather blades at
  // all: the shaggy coat is the sculpt), long strong scaly legs and three toes on each foot. It runs fast (like the
  // ostrich, but with its wings tucked in) and cannot fly or jump. The chick: cream with dark brown stripes along its
  // body. Boys and girls look alike.
  SPEC.emu = () => {
    const k = 0.74, s0 = SPEC.ostrich();
    const K = { brown: hex(0x6A5A48), dark: hex(0x2E2620), pale: hex(0x8A7A64), blue: hex(0x8A9AAE), leg: hex(0x5E5650) };
    const toes = [{ a: -24, len: 0.12, r: 0.022, claw: 0.026, clawCol: 0x2A2420 }, { a: 0, len: 0.15, r: 0.026, claw: 0.03, clawCol: 0x2A2420 }, { a: 24, len: 0.12, r: 0.022, claw: 0.026, clawCol: 0x2A2420 }];
    s0.accent = [
      { kind: 'loft', bone: 'head', segs: 8, cap1: 2, capLen1: 0.4, col: 0x2E2A28, babyCol: 0x6A6058, keys: [[0, 2.27, 0.5, 0.026, 0.014, 0.016, 2.4], [0, 2.262, 0.535, 0.022, 0.011, 0.012, 2.4], [0, 2.252, 0.562, 0.014, 0.007, 0.008, 2.2], [0, 2.244, 0.575, 0.005, 0.004, 0.004, 2.0]] },
      ...babyC(birdToes([0.15, 0.03, 0.06], toes, 0x5E5650, 'hpawL'), 0x9A8E80),
    ];
    s0.feathers = () => ({ tex: [256, 128], rough: 0.9, list: [], paint(u, t, C) { cset(C, K.brown); }, babyPaint: downFeather(hex(0xE0D4B8), hex(0xEEE4CC), hex(0x5A4430)) });
    s0.eyes = [Object.assign(s0.eyes[0], { iris: 0x8A3A1E, irisR: 0.86, pupilR: 0.4, rim: 0x2A1008, babyIris: 0x3A2014 })];
    s0.mouth = [0, 2.244, 0.575];
    Object.assign(s0.anim, { walk: 1.3, run: 12.0, runWings: 0, jumpFlap: 0, eatElev: [-50, -80, -90, -80], lookPeriod: 2.8, headBob: 0.3 });
    s0.paint = (P, C) => {
      cset(C, K.brown);
      if (P.part === 'body') { cmix(C, K.dark, sstep(0.55, 0.8, noise(P.x * 30, P.y * 12, P.z * 30)) * 0.6); cmix(C, K.pale, sstep(0.4, 0.6, noise(P.x * 50, P.y * 20, P.z * 50)) * 0.3); }
      if (P.part === 'neck') { cset(C, K.blue); cmix(C, K.dark, sstep(1.9, 1.6, P.y) * 0.7); }
      if (P.part === 'head') { cset(C, K.dark); cmix(C, K.blue, sstep(0.0, -0.6, P.ny) * 0.6); }
      if (P.part === 'leg') { cset(C, K.leg); C.ro = 0.6; }
      if (P.part !== 'leg') C.ro = 0.9;
    };
    s0.babyPaint = (P, C) => {
      if (P.part === 'leg') { cset(C, hex(0x9A8E80)); return; }
      downPaint(C, P, hex(0xE0D2B4), 0.1);
      cmix(C, hex(0x4A3A2A), sstep(0.55, 0.85, Math.sin(Math.atan2(P.x, P.y - 1.2) * 14) * 0.5 + 0.5) * sstep(-0.2, 0.5, P.ny) * 0.8);
      C.ro = 0.95;
    };
    return scaleBird(s0, k);
  };
  // ===== round 20: farm, field and big birds (end) =====

  // opts.sex ('m' or 'f', round 12): a boy or a girl, with that one's own sculpt and horns where SEX_LOOK says so
  function build(id, opts) {
    if (!SPEC[id]) id = 'fox';
    const sex = opts && (opts.sex === 'm' || opts.sex === 'f') ? opts.sex : null, L = sex ? sexLook(id, sex) : null;
    const A = getAssets(id, L && L.model && MODELS[id + sex] ? id + sex : id);
    const R = instantiate(A);
    if (L && L.horns != null) { R.hornK = L.horns; for (const nm of A.age.horns) R.bones[nm].scale.setScalar(Math.max(0.001, R.hornK)); }
    const sz = A.spec.size, an = A.spec.anim;
    const upd = ANIM[an.type](R, A);
    // round 11: spec.extend(R, A, rig) adds a species' own per-frame steps (run after the animator) and rig methods
    // (the chameleon's eyes, tongue and color change; the Komodo dragon's tongue); no other species has one
    let ext = null;
    const rig = {
      id, sex, model: A.mid,
      root: R.root,
      length: sz.length, height: sz.height, radius: sz.radius, eyeHeight: sz.eyeHeight,
      stride: an.stride, floatDepth: an.floatDepth || 0,
      walkSpeed: an.walk, runSpeed: an.run,
      climbs: !!an.climb, flies: !!an.canFly,
      bird: an.type === 'bird',   // (round 19: the bird animator wants st.agl, its height over the ground, in the air)
      // round 14: a species can frame its own menu picture (spec.icon(R): the narwhal's tusk reaches far past its body)
      iconFrame: A.spec.icon ? () => A.spec.icon(R) : null,
      age: 1,
      autoSneeze: true, onSneeze: null,
      mouthWorld(out) { R.mouth.updateWorldMatrix(true, false); return out.setFromMatrixPosition(R.mouth.matrixWorld); },
      // where a leash clips on: the collar's ring (the tag's pivot under the throat), world space; null without a collar
      leashWorld(out) { const b = R.bones.ctag; if (!b || !A.cplan) return null; b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld); },
      update(dt, st) {
        R.autoSneeze = rig.autoSneeze; R.onSneeze = rig.onSneeze; upd(dt, st || {});
        if (ext) ext(clamp(dt || 0, 0, 0.1), st || {});
        if (R.collarC != null && R.detail > 0) collarUpdate(R, A, clamp(dt || 0, 0, 0.1), st);
      },
      setVisible(v) { R.root.visible = !!v; },
      setAge(a) {
        a = clamp(+a, 0, 1);
        if (!(a >= 0)) a = 1;
        if (Math.abs(a - R.age) < 1e-4) return;
        applyAge(R, A, a);
        rig.age = a;
        // sizes stay in the rig's own (unscaled) units; the baby skeleton sits lower on its shorter legs
        rig.height = sz.height - R.ageDrop; rig.eyeHeight = sz.eyeHeight - R.ageDrop;
        rig.floatDepth = an.floatDepth ? Math.max(0, an.floatDepth - R.ageDrop) : 0;
        // a baby much smaller than the adult (a crocodile hatchling) gives its own sizes (rig units)
        const sb = sz.baby;
        if (sb) {
          rig.length = lerp(sb.length, sz.length, a); rig.height = lerp(sb.height, sz.height, a); rig.radius = lerp(sb.radius, sz.radius, a);
          rig.eyeHeight = lerp(sb.eyeHeight, sz.eyeHeight, a);
          // a much smaller baby takes steps to match (legged animator: stride and foot lift)
          R.strideK = lerp(sb.length / sz.length, 1, a);
          if (sb.float != null) rig.floatDepth = lerp(sb.float, an.floatDepth || 0, a);
        }
      },
      // the game calls this when it plays a sneeze sound; from then on this rig only sneezes on request
      sneeze() { R.sneezeReq = true; rig.autoSneeze = false; },
      // 0 far away, 1 normal, 2 close-up (the player's own animal): fur shells
      setDetail(l) { l = clamp(Math.round(+l || 0), 0, 2); if (l !== R.detail) setDetail(R, A, l); },
      // pets with a home wear a collar with an ID tag: a hex color shows it in that color, null or false hides it
      setCollar(c) { setCollar(R, A, c); },
    };
    R.rig = rig;
    if (A.spec.extend) ext = A.spec.extend(R, A, rig);
    setDetail(R, A, 1);
    upd(0, { t: 0, speed: 0, mode: 'ground', vy: 0, eat: 0, turn: 0, idle: 0 });
    return rig;
  }

  return { ids, build, get ready() { return loadAll(); }, useModels, setSky };   // (round 16: setSky, the lift's sky light)
})();
