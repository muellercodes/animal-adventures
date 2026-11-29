// ---------- People: procedural 3D people (three.js r149, skinned lofts) ----------
// round 19: real people. Men and women, children, adults and older people with their own proportions; a sculpted head
// (brow ridge, eye sockets, a nose with nostrils, cheekbones, lips, chin and jaw) with a small face picture for brows,
// lashes, lips, stubble and shading; eyes with whites, colored irises, pupils and lids; shaped ears; hands with
// fingers; real hair styles (short, buzz cut, curly, balding, bob, long, ponytail, bun) with volume and locks, beards
// and glasses; clothes cut as clothes (tees, long sleeves, shirts with collars and a belt, sweaters with ribbed cuffs,
// open jackets over a shirt, jeans and trousers, shorts, skirts, sneakers, leather shoes and boots) in woven, denim
// and knit fabrics; a natural walk (weight shift, stoop and shorter steps when old) and idle (shifting weight, looking
// around in glances). Near people (and only them) get the detailed body; farther away a simple one in one draw.
const People = (() => {
  const TAU = Math.PI * 2, PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const fract = (x) => x - Math.floor(x);
  const gs = (x, y, sx, sy) => Math.exp(-(x * x) / (sx * sx) - (y * y) / (sy * sy));
  // round 19: phones get the detailed body a little closer in
  const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const NEAR = PHONE ? 13 : 18;

  function hash2(x, y) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), fx), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), fx), fy);
  }
  // CSS color to a working-space (linear) THREE.Color, whatever the ColorManagement mode is
  function cssColor(css, fallback) {
    const c = new THREE.Color();
    try { c.setStyle(css || fallback); } catch (e) { c.setStyle(fallback); }
    if (!THREE.ColorManagement || THREE.ColorManagement.legacyMode !== false) c.convertSRGBToLinear();
    return c;
  }
  function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ---------- loft geometry (path keys [x, y, z, halfWidth, top, bottom, exponent]) ----------
  const SF = ['x', 'y', 'z', 'w', 't', 'b', 'e'];
  const station = (a) => ({ x: a[0], y: a[1], z: a[2], w: a[3], t: a[4], b: a[5] === undefined ? a[4] : a[5], e: a[6] || 2 });
  function crStation(k0, k1, k2, k3, t) {
    const o = {}, t2 = t * t, t3 = t2 * t;
    for (let i = 0; i < 7; i++) {
      const f = SF[i], p0 = k0[f], p1 = k1[f], p2 = k2[f], p3 = k3[f];
      let v = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      if (i >= 3) v = clamp(v, Math.min(p1, p2) * 0.9, Math.max(p1, p2) * 1.08);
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
  function computeNormals(pos, idx) {
    const n = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
    return Array.from(n);
  }
  // round 19: LOQ (set while the far body is built) puts fewer rings in each loft
  let LOQ = false;
  function buildLoft(def) {
    const keys = def.keys.map(station), segs = def.segs || 10, sub = def.sub || (LOQ ? 2 : 3), n = keys.length, st = [];
    const refl = (a, b) => Object.assign({}, a, { x: 2 * a.x - b.x, y: 2 * a.y - b.y, z: 2 * a.z - b.z });
    for (let i = 0; i < n - 1; i++) {
      const k0 = i > 0 ? keys[i - 1] : refl(keys[0], keys[1]), k3 = i + 2 < n ? keys[i + 2] : refl(keys[n - 1], keys[n - 2]);
      for (let s = 0; s < sub; s++) st.push(crStation(k0, keys[i], keys[i + 1], k3, s / sub));
    }
    st.push(Object.assign({}, keys[n - 1]));
    const V = (s) => new THREE.Vector3(s.x, s.y, s.z);
    const addCap = (atEnd, nr, lenScale) => {
      const B = atEnd ? st[st.length - 1] : st[0], C2 = atEnd ? st[st.length - 2] : st[1];
      const T = V(B).sub(V(C2)).normalize(), r = (B.w + (B.t + B.b) * 0.5) * 0.5, L = r * (lenScale || 0.9), caps = [];
      for (let k = 1; k <= nr; k++) {
        const ph = (k / nr) * PI * 0.5, c = Math.cos(ph), p = V(B).addScaledVector(T, L * Math.sin(ph));
        caps.push({ x: p.x, y: p.y, z: p.z, w: B.w * c, t: B.t * c, b: B.b * c, e: B.e });
      }
      if (atEnd) st.push(...caps); else st.unshift(...caps.reverse());
    };
    if (def.cap0) addCap(false, def.cap0 === true ? 3 : def.cap0, def.capLen0);
    if (def.cap1) addCap(true, def.cap1 === true ? 3 : def.cap1, def.capLen1);
    const R = st.length, side0 = new THREE.Vector3().fromArray(def.side || [1, 0, 0]), rings = [];
    let arc = 0;
    for (let i = 0; i < R; i++) {
      const s = st[i], C = V(s), a = st[Math.max(0, i - 1)], b = st[Math.min(R - 1, i + 1)];
      const T = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      if (T.lengthSq() < 1e-12) T.set(0, 0, 1);
      T.normalize();
      const N = new THREE.Vector3().crossVectors(T, side0);
      if (N.lengthSq() < 1e-8) N.set(0, 1, 0);
      N.normalize();
      const S = new THREE.Vector3().crossVectors(N, T).normalize();
      if (i > 0) arc += C.distanceTo(rings[i - 1].C);
      rings.push({ C, T, N, S, w: s.w, t: s.t, b: s.b, e: s.e, arc });
    }
    const pos = [], idx = [], uv = [], ringOf = [], tmp = [0, 0], circ = [];
    for (let i = 0; i < R; i++) {
      const r = rings[i];
      circ.push(PI * (r.w + (r.t + r.b) * 0.5));
      const gp = def.gapFn ? def.gapFn(r.C.y) : 0;
      for (let j = 0; j <= segs; j++) {
        sectionPoint(r.w, r.t, r.b, r.e, gp ? PI + gp + (j / segs) * (TAU - 2 * gp) : (j / segs) * TAU, tmp);
        pos.push(r.C.x + r.S.x * tmp[0] + r.N.x * tmp[1], r.C.y + r.S.y * tmp[0] + r.N.y * tmp[1], r.C.z + r.S.z * tmp[0] + r.N.z * tmp[1]);
        uv.push(j / segs, r.arc);
        ringOf.push(i);
      }
    }
    const rw = segs + 1;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < segs; j++) { const a = i * rw + j, b = a + rw; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const nrm = computeNormals(pos, idx);
    for (let i = 0; i < R; i++) {
      const a = i * rw, b = a + segs;
      if (!def.gapFn) for (let k = 0; k < 3; k++) { const m = (nrm[a * 3 + k] + nrm[b * 3 + k]) * 0.5; nrm[a * 3 + k] = nrm[b * 3 + k] = m; }
      const r = rings[i];
      if (Math.max(r.w, r.t, r.b) < 1e-4) { const sg = i === 0 ? -1 : 1; for (let j = 0; j <= segs; j++) { const k = (a + j) * 3; nrm[k] = r.T.x * sg; nrm[k + 1] = r.T.y * sg; nrm[k + 2] = r.T.z * sg; } }
    }
    // fabric uv: around in meters-ish (circumference), along arc
    const avgC = circ.reduce((s, c) => s + c, 0) / R;
    for (let v = 0; v < uv.length / 2; v++) uv[v * 2] *= avgC;
    return { rings, pos, nrm, idx, uv, ringOf, len: arc };
  }
  // bone weights along a loft: each bone after the first takes over at its pivot's projection onto the path
  function skinLoft(L, names, rest, blend) {
    const R = L.rings.length, starts = [];
    for (let k = 0; k < names.length; k++) {
      if (k === 0) { starts.push(-1e9); continue; }
      let best = 1e9, bi = 0;
      for (let i = 0; i < R; i++) { const d = L.rings[i].C.distanceToSquared(rest[names[k]]); if (d < best) { best = d; bi = i; } }
      starts.push(L.rings[bi].arc);
    }
    const out = [];
    for (let i = 0; i < R; i++) {
      const s = L.rings[i].arc;
      let k = 0;
      while (k < names.length - 1 && s >= starts[k + 1]) k++;
      const w = new Map([[k, 1]]);
      if (k + 1 < names.length) { const g = sstep(starts[k + 1] - blend, starts[k + 1] + blend, s); if (g > 0.001) { w.set(k + 1, g); w.set(k, 1 - g); } }
      if (k > 0) { const g = 1 - sstep(starts[k] - blend, starts[k] + blend, s); if (g > 0.001) { const cur = w.get(k); w.set(k - 1, g * cur); w.set(k, cur * (1 - g)); } }
      out.push(Array.from(w.entries()).map(([kk, ww]) => [names[kk], ww]));
    }
    return out;
  }
  function ellipsoid(c, r, segW, segH) {
    const g = new THREE.SphereGeometry(1, segW || 10, segH || 8), p = g.attributes.position.array, nn = g.attributes.normal.array, pos = [], nrm = [], uv = [];
    for (let i = 0; i < p.length; i += 3) {
      pos.push(c[0] + p[i] * r[0], c[1] + p[i + 1] * r[1], c[2] + p[i + 2] * r[2]);
      const nx = nn[i] / r[0], ny = nn[i + 1] / r[1], nz = nn[i + 2] / r[2], l = Math.hypot(nx, ny, nz);
      nrm.push(nx / l, ny / l, nz / l);
    }
    const ua = g.attributes.uv.array;
    for (let i = 0; i < ua.length; i++) uv.push(ua[i]);
    const idx = Array.from(g.index.array);
    g.dispose();
    return { pos, nrm, idx, uv };
  }
  // a grid surface: f(i / nI, j / nJ) -> [x, y, z]; normals from the faces
  function gridPart(nI, nJ, f, uvf) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= nI; i++) for (let j = 0; j <= nJ; j++) { const p = f(i / nI, j / nJ); pos.push(p[0], p[1], p[2]); const q = uvf ? uvf(i / nI, j / nJ) : [j / nJ, i / nI]; uv.push(q[0], q[1]); }
    const rw = nJ + 1;
    for (let i = 0; i < nI; i++) for (let j = 0; j < nJ; j++) { const a = i * rw + j, b = a + rw; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    return { pos, uv, idx, nrm: computeNormals(pos, idx) };
  }
  // round 19: a thin tube through points (closed: a ring), for glasses
  function tube(pts, r, segs, closed) {
    const n = pts.length, pos = [], uv = [], idx = [], T = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
    const rows = closed ? n + 1 : n;
    for (let i = 0; i < rows; i++) {
      const p = pts[i % n], a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      T.subVectors(b, a).normalize();
      N.copy(Math.abs(T.z) > 0.9 ? new THREE.Vector3(0, 1, 0) : up).addScaledVector(T, -(Math.abs(T.z) > 0.9 ? T.y : T.z)).normalize();
      S.crossVectors(T, N);
      for (let j = 0; j <= segs; j++) { const th = (j / segs) * TAU, c = Math.cos(th) * r, s2 = Math.sin(th) * r; pos.push(p.x + N.x * c + S.x * s2, p.y + N.y * c + S.y * s2, p.z + N.z * c + S.z * s2); uv.push(0, 0); }
    }
    const rw = segs + 1;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < segs; j++) { const a = i * rw + j, b = a + rw; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    return { pos, uv, idx, nrm: computeNormals(pos, idx) };
  }
  // move a part by a matrix (positions and normals)
  function xform(part, m) {
    const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < part.pos.length; i += 3) {
      v.set(part.pos[i], part.pos[i + 1], part.pos[i + 2]).applyMatrix4(m); part.pos[i] = v.x; part.pos[i + 1] = v.y; part.pos[i + 2] = v.z;
      v.set(part.nrm[i], part.nrm[i + 1], part.nrm[i + 2]).applyMatrix3(nm).normalize(); part.nrm[i] = v.x; part.nrm[i + 1] = v.y; part.nrm[i + 2] = v.z;
    }
    return part;
  }
  // mirror a left-side bone name to the right side
  const mirrorName = (nm) => (nm.endsWith('L') ? nm.slice(0, -1) + 'R' : nm);
  function newBatch() { return { pos: [], nrm: [], uv: [], col: [], si: [], sw: [], idx: [], part: [] }; }
  // part: { pos, nrm, idx, uv?, weights(v) -> [[bone, w]...], col?(x, y, z) -> [r, g, b] linear, pid?(x, y, z) -> part id }
  function push(bt, part, boneIndex, mirror, pid) {
    const base = bt.pos.length / 3, nv = part.pos.length / 3;
    for (let v = 0; v < nv; v++) {
      const x = part.pos[v * 3], y = part.pos[v * 3 + 1], z = part.pos[v * 3 + 2];
      bt.pos.push(mirror ? -x : x, y, z);
      bt.nrm.push(mirror ? -part.nrm[v * 3] : part.nrm[v * 3], part.nrm[v * 3 + 1], part.nrm[v * 3 + 2]);
      bt.uv.push(part.uv ? part.uv[v * 2] : 0, part.uv ? part.uv[v * 2 + 1] : 0);
      const c = part.col ? part.col(x, y, z, v) : null;
      bt.col.push(c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1);
      bt.part.push(part.pid ? part.pid(x, y, z, v) : pid || 0);
      const ws = part.weights(v, x, y, z), four = [];
      let tot = 0;
      for (let k = 0; k < 4; k++) {
        if (k < ws.length) { const nm = mirror ? mirrorName(ws[k][0]) : ws[k][0]; four.push([boneIndex[nm], ws[k][1]]); tot += ws[k][1]; } else four.push([0, 0]);
      }
      for (let k = 0; k < 4; k++) { bt.si.push(four[k][0]); bt.sw.push(tot > 0 ? four[k][1] / tot : k === 0 ? 1 : 0); }
    }
    for (let i = 0; i < part.idx.length; i += 3) {
      if (mirror) bt.idx.push(base + part.idx[i], base + part.idx[i + 2], base + part.idx[i + 1]);
      else bt.idx.push(base + part.idx[i], base + part.idx[i + 1], base + part.idx[i + 2]);
    }
  }
  function joinBatches(list) {
    const o = newBatch();
    for (const b of list) {
      const base = o.pos.length / 3;
      for (const k of ['pos', 'nrm', 'uv', 'col', 'si', 'sw', 'part']) { const a = b[k], t = o[k]; for (let i = 0; i < a.length; i++) t.push(a[i]); }
      for (let i = 0; i < b.idx.length; i++) o.idx.push(b.idx[i] + base);
    }
    return o;
  }
  function toGeometry(bt, skinned) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bt.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bt.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bt.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(bt.col, 3));
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bt.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(bt.sw, 4));
      g.setAttribute('part', new THREE.Float32BufferAttribute(bt.part, 1));
    }
    g.setIndex(bt.idx);
    g.computeBoundingSphere();
    g.boundingSphere.radius *= 1.4;
    return g;
  }
  function loftPart(def, rest) {
    const L = buildLoft(def);
    const W = def.bones.length > 1 ? skinLoft(L, def.bones, rest, def.blend || 0.02) : null;
    return { pos: L.pos, nrm: L.nrm, idx: L.idx, uv: L.uv, col: def.col, pid: def.pid, weights: def.weights || ((v) => (W ? W[L.ringOf[v]] : [[def.bones[0], 1]])) };
  }
  const rigid = (part, bone, col) => Object.assign(part, { weights: () => [[bone, 1]], col: col || part.col });

  // ---------- shared textures (small, made once) ----------
  let fabricTex = null, hairTex = null, faceTex = null;
  function dataTex(N, fill, wrap) {
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, c = fill(x, y); for (let k = 0; k < 4; k++) d[o + k] = clamp(Math.round(c[k] * 255), 0, 255); }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }
  // round 19: four cloths in one 64 x 64 tile (about 6 cm of cloth): r jersey knit, g denim twill (diagonal wales and
  // slubby threads), b plain weave, a rib knit (sweaters)
  function getFabric() {
    if (fabricTex) return fabricTex;
    const N = 64;
    fabricTex = dataTex(N, (x, y) => {
      const n1 = vnoise(x / 5, y / 5) - 0.5, n2 = vnoise(x / 2 + 30, y / 9) - 0.5;
      const jersey = 0.93 + 0.05 * Math.sin((x / N) * TAU * 32) * Math.sin((y / N) * TAU * 21) + 0.05 * n1;
      const tw = 0.5 + 0.5 * Math.sin(((x + y) / N) * TAU * 16), slub = vnoise(x * 1.7 + 11, y / 14) - 0.5;
      const denim = 0.84 + 0.1 * tw + 0.14 * slub + 0.05 * n1;
      const weave = 0.93 + 0.035 * Math.sin((x / N) * TAU * 32) * Math.sin((y / N) * TAU * 32) + 0.06 * n2;
      const rib = 0.8 + 0.18 * Math.pow(0.5 + 0.5 * Math.cos((x / N) * TAU * 8), 0.6) + 0.04 * n1;
      return [jersey, denim, weave, rib];
    }, true);
    fabricTex.repeat.set(22, 22);
    return fabricTex;
  }
  function getHair() {
    // strands running along v, in clumps, a little darker underneath
    if (!hairTex) hairTex = dataTex(128, (x, y) => {
      const s = vnoise(x * 0.9, y * 0.05) * 0.55 + vnoise(x * 0.33 + 50, y * 0.03) * 0.35 + vnoise(x * 2.5 + 9, y * 0.12) * 0.25;
      const v = 0.6 + 0.5 * s;
      return [v, v, v, 1];
    }, true);
    return hairTex;
  }
  // round 19: the face picture (128 x 128, made once), laid flat on the front of the head in face units: a across
  // (eye centers at +-0.39), e up from the eye line (brows +0.22, nose tip -0.33, mouth -0.5, chin -0.8).
  // r: shading (x 1.25), g: lips and rosy cheeks, b: brows (0.55..1) and a stubble area (0.15..0.42), a: 1 - eyeliner
  function getFace() {
    if (faceTex) return faceTex;
    const N = 128;
    faceTex = dataTex(N, (px, py) => {
      const a = ((px + 0.5) / N) * 2 - 1, e = ((py + 0.5) / N) * 2 - 1, ax = Math.abs(a);
      let sh = 1, red = 0, brow = 0, lash = 0, stub = 0;
      // around the eyes: a soft socket shadow, the lid crease, darker inner corners and a lash shadow at the outer end
      const ex = (ax - 0.39) / 0.2, ey = e;
      sh -= 0.12 * gs(ax - 0.37, e + 0.01, 0.2, 0.1) + 0.08 * gs(ax - 0.2, e + 0.02, 0.06, 0.07);
      const crease = 0.075 + 0.02 * (1 - ex * ex);
      sh -= 0.1 * gs(0, ey - crease, 1, 0.014) * sat(1 - ex * ex);
      lash = Math.max(lash, 0.5 * gs(ax - 0.585, e - 0.015, 0.035, 0.022));
      // a dark almond of lashes under the real eye: the far body (no eyeballs) shows eyes from afar, and a blink shows
      // closed lids
      if (Math.abs(ex) < 1) { const op = 0.04 * Math.pow(1 - ex * ex, 0.7); if (Math.abs(e - 0.005) < op + 0.01) lash = Math.max(lash, 0.6 * sstep(op + 0.01, op - 0.01, Math.abs(e - 0.005))); }
      sh -= 0.07 * gs(ax - 0.37, e + 0.085, 0.14, 0.03);   // under the eye
      // brows: an arch from the inner end (0.1, 0.18) up to (0.42, 0.25) and down to the tail (0.66, 0.2), thicker inside
      const bt = sat((ax - 0.1) / 0.56), by = 0.18 + 0.1 * Math.sin(bt * PI * 0.92) - 0.02 * bt, bth = lerp(0.046, 0.018, bt);
      const bd = Math.abs(e - by) / bth;
      if (ax > 0.06 && ax < 0.7) {
        const strokes = 0.75 + 0.25 * vnoise(px * 1.3 + py * 0.6, py * 0.4);
        brow = sat(1 - bd * bd) * sstep(0.06, 0.12, ax) * (1 - sstep(0.64, 0.7, ax)) * strokes;
      }
      // nose: shaded sides, a rosy tip, dark nostrils and shade under it
      sh -= 0.08 * gs(ax - 0.11, e + 0.2, 0.035, 0.14);
      red += 0.18 * gs(a, e + 0.33, 0.07, 0.05);
      sh -= 0.55 * gs(ax - 0.06, e + 0.405, 0.03, 0.014);
      sh -= 0.06 * gs(a, e + 0.425, 0.07, 0.018);
      // philtrum and the nasolabial folds
      sh -= 0.05 * gs(ax - 0.035, e + 0.45, 0.012, 0.03);
      const nl = ax - (0.17 + (-0.38 - e) * 0.7);
      if (e < -0.34 && e > -0.62) sh -= 0.07 * gs(nl, 0, 0.022, 1) * sstep(-0.34, -0.4, e) * sstep(-0.62, -0.55, e);
      // lips: the upper lip (in shade), the lower lip (lit), a dark line between, rosy all over
      const cx = a / 0.25, bow = 0.012 * Math.cos(cx * PI * 1.5) * (1 - Math.abs(cx));
      const upT = -0.468 + bow + 0.03 * cx * cx, line = -0.506 + 0.008 * cx * cx, loB = -0.57 + 0.05 * cx * cx;
      const inW = sat(1 - Math.pow(Math.abs(cx) / 1.0, 4));
      const up = sstep(upT + 0.008, upT - 0.006, e) * sstep(line - 0.004, line + 0.004, e) * inW;
      const lo = sstep(line + 0.004, line - 0.004, e) * sstep(loB - 0.01, loB + 0.008, e) * sat(1 - Math.pow(Math.abs(a / 0.23), 4));
      red += 0.85 * Math.max(up, lo);
      sh -= 0.12 * up;
      sh -= 0.45 * gs(0, e - line, 1, 0.006) * sat(1 - Math.pow(Math.abs(a / 0.27), 6));
      sh -= 0.15 * gs(ax - 0.26, e - line, 0.025, 0.02);   // corners
      sh -= 0.06 * gs(a, e + 0.62, 0.12, 0.03);   // under the lower lip
      // rosy cheeks
      red += 0.16 * gs(ax - 0.44, e + 0.27, 0.15, 0.12);
      // stubble: below a cheek line from the ear down to the mouth corners (chin, jaw, upper lip), not on the lips
      const cheekLine = -0.44 + 0.42 * sstep(0.3, 0.92, ax);
      stub = sstep(cheekLine + 0.02, cheekLine - 0.05, e) * sstep(0.95, 0.85, ax) * (1 - sat(Math.max(up, lo) * 1.5));
      stub = sat(stub) * (0.6 + 0.4 * vnoise(px * 2.3, py * 2.3));
      const edge = sstep(0.97, 0.9, ax) * sstep(0.98, 0.92, Math.abs(e));
      sh = lerp(1, sh, edge); red *= edge; brow *= edge; stub *= edge; lash *= edge;
      // a: 0..0.5 eyeliner, 0.55..1 stubble (1 = none)
      return [sat(sh * 0.8), sat(red), sat(brow), lash > 0.02 ? 0.5 - 0.5 * sat(lash) : 1 - 0.45 * stub];
    }, false);
    return faceTex;
  }

  // ---------- who: a look filled in with everything a person needs ----------
  // looks saved before round 19 have only colors, a height and hairStyle 0 (short), 1 (ponytail) or 2 (bun); the rest
  // comes from a hash of what they have, so the same person always looks the same
  const STYLES = ['short', 'pony', 'bun', 'long', 'bob', 'curly', 'bald', 'buzz'];
  const NAME_SEX = { Maya: 'f', Leo: 'm', Nora: 'f', Sam: 'm', Ivy: 'f', Ben: 'm', Ruth: 'f', Omar: 'm', June: 'f', Eli: 'm', Hazel: 'f', Theo: 'm', Ada: 'f', Finn: 'm',
    Lily: 'f', Max: 'm', Zoe: 'f', Jack: 'm', Mia: 'f', Noah: 'm', Ella: 'f', Luke: 'm', Clara: 'f', Joe: 'm', Kim: 'f', Walt: 'm', Wren: 'f', Lucy: 'f', Mateo: 'm', Priya: 'f', Rosa: 'f', Lee: 'm', Pat: 'm' };
  function nameSex(name) {
    if (!name) return null;
    const w = String(name).replace(/ B\.$/, '').split(' ');
    return NAME_SEX[w[w.length - 1]] || null;
  }
  const PAL = {
    skin: ['#F5D5C0', '#EDC3A4', '#E2B08C', '#D09A73', '#B57E58', '#966242', '#74482F', '#563424'],
    hair: ['#1E1A18', '#2B1E16', '#3E2A1C', '#5A3A22', '#7A5536', '#8B3E22', '#B98A52', '#D4B67E'],
    grey: ['#B8B2A8', '#D8D4CC', '#8E8A84', '#A7A29A', '#EAE7E0'],
    eyes: ['#3B2416', '#4E321C', '#6A4A26', '#6E6A3A', '#4E6A4A', '#4A6E96', '#6A7E8E'],
    tee: ['#F2F0EA', '#2A2A2A', '#8A8D91', '#2C3E5C', '#7A1E2A', '#3E5A3A', '#C9533A', '#D9A43A', '#4A7AB0', '#C9577F', '#6A4E8A', '#E0D6C2'],
    kid: ['#E8483A', '#3A7AE0', '#F2C02E', '#4AB070', '#E0609A', '#8A5AD0', '#F28C28', '#40B0C0', '#F2F0EA'],
    collar: ['#F4F4F0', '#BCD0E6', '#E2DCEC', '#D6E4D2', '#F0E2D8', '#2C3E5C', '#8A3A3A', '#E8E2D4'],
    sweater: ['#7A1E2A', '#2C3E5C', '#5A5E3E', '#8A8D91', '#C8B89A', '#3A3A3A', '#A0522D', '#2E5A5A'],
    jacket: ['#2A2A2A', '#4A3A2A', '#3E4A3A', '#2C3E5C', '#7A2A2A', '#C2B49A', '#4E5A66'],
    jeans: ['#2B3A55', '#3D5A80', '#56729A', '#1E2228'],
    pants: ['#B8A47E', '#6E6E6E', '#2A3346', '#262626', '#5A5E3E', '#6B4A2B', '#8A7A60'],
    shorts: ['#B8A47E', '#3D5A80', '#2A3346', '#6E6E6E', '#5A5E3E'],
    skirt: ['#2A2A2A', '#2C3E5C', '#7A1E2A', '#5A5E3E', '#C8B89A', '#3D5A80', '#6A4E8A'],
    sneaker: ['#F2F2F2', '#2A2A2A', '#3A5A8A', '#8A8D91', '#C9533A', '#F2F2F2'],
    leather: ['#2A1E16', '#4A2E1E', '#1A1A1A', '#6B4A2B'],
    boot: ['#5A3A22', '#3A2A1E', '#2A2A2A', '#7A5A3A'],
    inner: ['#F2F0EA', '#2A2A2A', '#8A8D91', '#E0D6C2', '#BCD0E6'],
    frame: ['#1E1A18', '#5A3A22', '#A89060', '#3A3A44'],
  };
  // a new random person (the name, set when they are made, decides boy or girl, and then the height)
  function randomLook(kid) {
    const R = Math.random;
    const age = kid ? 5 + R() * 8 : R() < 0.24 ? 60 + R() * 22 : 18 + R() * 40;
    const si = (R() * PAL.skin.length) | 0, dark = si / (PAL.skin.length - 1);
    const hair = age > 58 && R() < 0.85 ? PAL.grey[(R() * PAL.grey.length) | 0] : PAL.hair[Math.min(PAL.hair.length - 1, (Math.pow(R(), 1 + dark * 3) * PAL.hair.length) | 0)];
    const eyes = PAL.eyes[Math.min(PAL.eyes.length - 1, (Math.pow(R(), 1 + dark * 4) * PAL.eyes.length) | 0)];
    return { kid: !!kid, age: Math.round(age), skin: PAL.skin[si], hair, eyes, seed: (R() * 1e6) | 0, h0: R() };
  }
  const isBlue = (css) => { const c = new THREE.Color(); try { c.setStyle(css); } catch (e) { return false; } return c.b > c.r * 1.15 && c.b > c.g; };
  // fill in a look: sex, age, height, styles and colors. Everything else follows from the seed, so the saved look
  // (in a home) only keeps a few of them: sex, height, seed and the shirt color (pets' collars match it)
  function norm(look, name) {
    const L = Object.assign({}, look);
    const seed = L.seed != null ? L.seed | 0 : strHash([L.skin, L.hair, L.hairStyle, L.shirt, L.pants, L.shoes, L.height].join('|'));
    const r = (i) => hash2(seed, i * 7 + 3);
    const pick = (a, i) => a[Math.min(a.length - 1, (r(i) * a.length) | 0)];
    const legacy = typeof L.hairStyle === 'number';
    if (!L.sex) L.sex = nameSex(name) || (legacy && L.hairStyle > 0 ? 'f' : r(1) < 0.5 ? 'f' : 'm');
    const f = L.sex === 'f';
    if (L.height == null) {
      const h0 = L.h0 != null ? L.h0 : r(2);
      L.height = L.kid ? 1.15 + 0.33 * h0 : (f ? 1.54 : 1.66) + h0 * (f ? 0.22 : 0.26) - (L.age > 65 ? 0.03 : 0);
    }
    const kid = L.height < 1.5;
    if (L.age == null) L.age = kid ? Math.round(6 + 6 * r(3)) : L.hair && /^#B8B2A8$/i.test(L.hair) ? Math.round(62 + 18 * r(3)) : Math.round(20 + 36 * r(3));
    const old = !kid && L.age > 58;
    if (!L.skin) L.skin = pick(PAL.skin, 4);
    if (!L.hair) L.hair = old ? pick(PAL.grey, 5) : pick(PAL.hair, 5);
    if (!L.eyes) L.eyes = pick(PAL.eyes, 6);
    // hair style
    let st = legacy ? ['short', 'pony', 'bun'][clamp(L.hairStyle | 0, 0, 2)] : L.style;
    if (legacy && st === 'short' && !L.style) {
      st = f ? pick(['bob', 'long', 'short', 'curly'], 7) : old && r(8) < 0.45 ? 'bald' : pick(['short', 'short', 'buzz', 'curly'], 7);
    }
    if (!st || STYLES.indexOf(st) < 0) {
      if (kid) st = f ? pick(['long', 'pony', 'pony', 'bob', 'curly', 'long'], 7) : pick(['short', 'short', 'buzz', 'curly'], 7);
      else if (f) st = old ? pick(['bob', 'short', 'bun', 'curly', 'bob'], 7) : pick(['long', 'long', 'pony', 'bob', 'bun', 'curly', 'short'], 7);
      else st = old && r(8) < 0.5 ? 'bald' : pick(['short', 'short', 'short', 'buzz', 'curly', 'long'], 7);
    }
    L.style = st;
    if (L.beard == null) L.beard = !f && !kid && r(9) < (old ? 0.3 : 0.2) ? 1 : 0;
    if (L.stubble == null) L.stubble = !f && !kid && !L.beard && r(10) < 0.45 ? 0.4 + 0.6 * r(11) : 0;
    if (L.glasses == null) L.glasses = !kid && r(12) < (old ? 0.6 : 0.16) ? 1 : 0;
    // clothes
    if (!L.top) {
      const u = r(13);
      L.top = kid ? (u < 0.6 ? 'tee' : u < 0.85 ? 'long' : 'sweater')
        : old ? (u < 0.35 ? 'collar' : u < 0.7 ? 'sweater' : u < 0.9 ? 'jacket' : 'tee')
          : u < 0.3 ? 'tee' : u < 0.55 ? 'collar' : u < 0.7 ? 'sweater' : u < 0.85 ? 'jacket' : 'long';
    }
    if (L.sleeve == null) L.sleeve = L.top === 'tee' ? 0 : L.top === 'collar' ? (r(14) < 0.5 ? 0 : 1) : 1;
    if (!L.bottom) {
      const u = r(15);
      L.bottom = f ? (u < 0.28 ? 'skirt' : u < 0.42 ? 'shorts' : u < 0.75 ? 'jeans' : 'pants')
        : old ? 'pants' : kid ? (u < 0.4 ? 'shorts' : 'jeans') : u < 0.15 ? 'shorts' : u < 0.6 ? 'jeans' : 'pants';
      if (old && f && u < 0.25) L.bottom = 'skirt';
      if (legacy && L.pants && L.bottom !== 'skirt' && L.bottom !== 'shorts') L.bottom = isBlue(L.pants) ? 'jeans' : 'pants';
    }
    if (!L.shoe) {
      const u = r(16);
      L.shoe = kid ? 'sneaker' : L.bottom === 'skirt' ? (u < 0.6 ? 'leather' : 'boot') : old ? (u < 0.7 ? 'leather' : 'sneaker') : u < 0.45 ? 'sneaker' : u < 0.8 ? 'leather' : 'boot';
      if (legacy && /^#E8E8E8$/i.test(L.shoes || '')) L.shoe = 'sneaker';
    }
    if (!L.shirt) L.shirt = pick(kid && L.top !== 'collar' ? PAL.kid : PAL[L.top === 'long' ? 'tee' : L.top] || PAL.tee, 17);
    if (!L.pants) L.pants = r(18) < 0.18 && L.bottom === 'skirt' && L.top === 'tee' ? L.shirt : pick(PAL[L.bottom], 19);
    if (!L.shoes) L.shoes = pick(PAL[L.shoe], 20);
    if (!L.inner) L.inner = pick(PAL.inner, 21);
    if (!L.frame) L.frame = pick(PAL.frame, 22);
    if (L.pattern == null) L.pattern = (L.top === 'tee' || L.top === 'long') && r(23) < 0.14 ? 'stripes' : L.top === 'collar' && r(23) < 0.22 ? 'plaid' : '';
    L.seed = seed;
    look.sex = L.sex; look.height = +L.height.toFixed(3); look.seed = seed; look.shirt = L.shirt; look.age = L.age;
    delete look.h0; delete look.kid;
    return L;
  }

  // ---------- proportions ----------
  // k: 0 = young child (head about 1/5.5 of height), 1 = adult (about 1/7.5). All values are fractions of height.
  // round 19: men and women differ more as they grow up (shoulders, chest, waist, hips, neck, jaw)
  function props(k, sex) {
    const m = (a, b) => a + (b - a) * k, P = { k, sex }, f = sex === 'f', g = k * k;
    P.hh = m(0.18, 0.13);
    P.chin = 1 - P.hh;
    P.ry = P.hh * 0.5; P.rx = P.hh * (m(0.37, 0.34) + (f ? -0.008 : 0.006) * g); P.rzf = P.hh * m(0.39, 0.38); P.rzb = P.hh * 0.45;
    P.hc = [0, P.chin + P.ry, m(0.006, 0.012)];
    P.eyeV = m(0.14, 0.04); // eye level below head center, fraction of ry
    P.fyE = -Math.sin(P.eyeV);
    P.faceS = m(0.82, 1);   // a child's face is shorter under the eyes
    P.eyeS = m(1.12, 1);
    P.sh = m(0.772, 0.815);
    P.shX = m(0.094, 0.104) + g * (f ? -0.008 : 0.004);
    P.neckR = 0.034 + g * (f ? -0.004 : 0.003);
    P.hipJ = m(0.465, 0.525);
    P.hipX = m(0.045, 0.05) + g * (f ? 0.003 : 0);
    P.knee = m(0.25, 0.283);
    P.ankle = 0.05;
    P.elbow = P.sh - m(0.152, 0.178);
    P.wrist = P.elbow - m(0.128, 0.15);
    P.handLen = m(0.085, 0.1) - g * (f ? 0.006 : 0);
    P.chestW = m(0.088, 0.096) + g * (f ? -0.009 : 0.005); P.waistW = m(0.084, 0.082) + g * (f ? -0.012 : 0.001); P.hipW = m(0.088, 0.092) + g * (f ? 0.008 : -0.004);
    P.belly = m(0.066, 0.058);
    P.bust = f ? 0.016 * g : 0;
    P.jaw = f ? 0 : g;
    P.limb = m(1.06, 1) - g * (f ? 0.08 : 0);
    return P;
  }
  // head surface: deformed sphere. th: around (0 = front, +Z), ph: 0 at the crown, PI at the chin
  function headPoint(P, th, ph, s, out) {
    const y = Math.cos(ph), r = Math.sin(ph), sx = r * Math.sin(th), sz = r * Math.cos(th);
    const j = sstep(0.05, -0.95, y);
    const X = sx * P.rx * (1 - (0.2 - 0.05 * P.jaw) * j);
    let Z = sz >= 0 ? sz * P.rzf * (1 - 0.1 * j) : sz * P.rzb * (1 - 0.5 * j);
    Z += Math.max(0, sz) * j * P.hh * 0.015;
    // round 19: the chin comes forward under the mouth and the jaw's underside runs back to the neck
    Z += sstep(-0.5, -1, y) * P.rzf * (0.36 + 0.08 * P.jaw);
    const Y = y * P.ry * (y > 0 ? 1.02 : 1);
    return out.set(P.hc[0] + X * s, P.hc[1] + Y * s, P.hc[2] + Z * s);
  }
  // round 19: face units of a head direction: a across, e up from the eyes (scaled so features sit alike at any age)
  const faceA = (th, ph) => Math.sin(th) * Math.sin(ph);
  const faceE = (P, ph) => (Math.cos(ph) - P.fyE) / P.faceS;
  // round 19: the face sculpt, pushed out from the head's sphere (in head heights): nose, sockets, brows, cheeks, lips
  function faceDisp(P, th, ph, lo) {
    const fw = sstep(0.05, 0.5, Math.cos(th));
    if (fw <= 0) return 0;
    const a = faceA(th, ph), e = faceE(P, ph), ax = Math.abs(a), k = P.k, jw = P.jaw;
    if (lo) return fw * (0.06 * gs(a, e + 0.27, 0.1, 0.13) * sstep(-0.42, -0.34, e) - 0.02 * gs(ax - 0.37, e, 0.2, 0.12) + 0.015 * gs(a, e + 0.75, 0.2, 0.1));
    let d = 0;
    // nose: a bridge rising from between the eyes to the tip, wider at the tip, wings each side; it ends under the tip
    const cut = sstep(-0.41, -0.35, e), nw = lerp(0.04, 0.068, sstep(0.0, -0.3, e));
    d += cut * (lerp(0.042, 0.028, 1 - k) * sstep(0.08, -0.3, e) * Math.exp(-(a * a) / (nw * nw)) + 0.018 * gs(a, e + 0.3, 0.065, 0.05));
    d += sstep(-0.43, -0.38, e) * 0.022 * gs(ax - 0.075, e + 0.34, 0.04, 0.04);
    // eye sockets, the brow ridge (heavier on men) and between the brows
    d -= 0.026 * gs(ax - 0.37, e + 0.005, 0.17, 0.12);
    d += (0.014 + 0.016 * jw) * gs(ax - 0.33, e - 0.2, 0.26, 0.065);
    d += 0.01 * gs(a, e - 0.12, 0.1, 0.08);
    // cheekbones, a child's round cheeks, the hollow under the cheekbone, temples
    d += 0.024 * gs(ax - 0.5, e + 0.22, 0.15, 0.12);
    d += 0.022 * (1 - k) * gs(ax - 0.42, e + 0.4, 0.2, 0.18);
    d -= 0.01 * k * gs(ax - 0.5, e + 0.52, 0.12, 0.1);
    d -= 0.014 * gs(ax - 0.82, e - 0.18, 0.12, 0.22);
    // the mouth: muzzle, lips, the line between them, under the lower lip, then the chin (squarer on men)
    d += 0.012 * gs(a, e + 0.5, 0.25, 0.1);
    d += 0.008 * gs(a, e + 0.475, 0.24, 0.035) + (0.007 + (P.sex === 'f' ? 0.004 : 0)) * gs(a, e + 0.55, 0.21, 0.04);
    d -= 0.006 * gs(a, e + 0.506, 0.24, 0.012);
    d -= 0.008 * gs(a, e + 0.63, 0.15, 0.04);
    d += (0.02 + 0.014 * jw) * gs(a, e + 0.77, 0.17 + 0.05 * jw, 0.08);
    return d * fw;
  }
  // a point on the head with the face sculpt, d extra (head heights) out along the radius
  const _hp = new THREE.Vector3();
  function headAt(P, th, ph, d, out) {
    headPoint(P, th, ph, 1, _hp);
    const r0 = Math.hypot(_hp.x - P.hc[0], _hp.y - P.hc[1], _hp.z - P.hc[2]) || 1e-6;
    return headPoint(P, th, ph, 1 + (d * P.hh) / r0, out);
  }
  // ring angles from the crown (0) to under the chin (PI), packed over the face
  function phiTable(n, dense) {
    const M = 300, cdf = [0];
    for (let i = 1; i <= M; i++) { const ph = (i / M) * PI; cdf.push(cdf[i - 1] + 1 + dense * Math.exp(-(((ph - 1.9) / 0.55) ** 2))); }
    const out = [];
    for (let kk = 0; kk <= n; kk++) {
      const target = (kk / n) * cdf[M];
      let i = 0;
      while (i < M - 1 && cdf[i + 1] < target) i++;
      const f = (target - cdf[i]) / Math.max(1e-9, cdf[i + 1] - cdf[i]);
      out.push(clamp(((i + f) / M) * PI, 0, PI));
    }
    return out;
  }
  const thOf = (u, dense) => PI * (u * (1 - dense) + dense * u * u * u);
  // the head (face picture uv on the front; the back of the head maps to the picture's plain edge)
  function headMesh(P, hi) {
    const nTh = hi ? 36 : 12, phs = phiTable(hi ? 30 : 9, hi ? 2.4 : 0.6), pos = [], uv = [], idx = [], v = new THREE.Vector3();
    for (let i = 0; i < phs.length; i++) for (let j = 0; j <= nTh; j++) {
      const th = thOf((j / nTh) * 2 - 1, hi ? 0.74 : 0.4), ph = phs[i];
      headAt(P, th, ph, faceDisp(P, th, ph, !hi), v);
      pos.push(v.x, v.y, v.z);
      const a = faceA(th, ph), e = faceE(P, ph);
      uv.push(Math.cos(th) >= 0 ? clamp(0.5 + 0.5 * a, 0, 1) : a < 0 || j === 0 ? 0 : 1, clamp(0.5 + 0.5 * e, 0, 1));
    }
    const rw = nTh + 1;
    for (let i = 0; i < phs.length - 1; i++) for (let j = 0; j < nTh; j++) { const a = i * rw + j, b = a + rw; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const nrm = computeNormals(pos, idx);
    for (let i = 0; i < phs.length; i++) { const a = i * rw, b = a + nTh; for (let k = 0; k < 3; k++) { const mm = (nrm[a * 3 + k] + nrm[b * 3 + k]) * 0.5; nrm[a * 3 + k] = nrm[b * 3 + k] = mm; } }
    return { pos, nrm, idx, uv };
  }
  // where a face point (a, e) is on the head: [th, ph]
  function faceDir(P, a, e) {
    const ph = Math.acos(clamp(P.fyE + e * P.faceS, -0.999, 0.999));
    return [Math.asin(clamp(a / Math.sin(ph), -1, 1)), ph];
  }

  // ---------- frames: the skeleton for an age bucket and sex ----------
  const frames = {};
  function getFrame(bucket, sex) {
    const key = bucket + sex;
    if (frames[key]) return frames[key];
    const P = props(bucket / 2, sex), hh = P.hh;
    const bones = [
      ['hips', null, 0, P.hipJ + 0.01, 0],
      ['spine', 'hips', 0, P.hipJ + 0.3 * (P.sh - P.hipJ), 0],
      ['chest', 'spine', 0, P.hipJ + 0.62 * (P.sh - P.hipJ), 0],
      ['neck', 'chest', 0, P.sh + 0.012, -0.006],
      ['head', 'neck', 0, P.chin + 0.022, 0.0],
      ['hairT', 'head', 0, P.hc[1] + 0.12 * hh, P.hc[2] - P.rzb * 0.98],
      ['clavL', 'chest', 0.02, P.sh - 0.012, 0, 1],
      ['armL', 'clavL', P.shX, P.sh, 0, 1],
      ['foreL', 'armL', P.shX + 0.016, P.elbow, -0.008, 1],
      ['handL', 'foreL', P.shX + 0.02, P.wrist, 0.004, 1],
      ['fingL', 'handL', P.shX + 0.021, P.wrist - 0.55 * P.handLen, 0.006, 1],
      ['thighL', 'hips', P.hipX, P.hipJ, 0, 1],
      ['shinL', 'thighL', P.hipX + 0.003, P.knee, 0.008, 1],
      ['footL', 'shinL', P.hipX + 0.005, P.ankle, -0.008, 1],
      ['toeL', 'footL', P.hipX + 0.008, 0.016, 0.075, 1],
    ];
    const defs = [];
    for (const b of bones) {
      defs.push({ name: b[0], parent: b[1], p: new THREE.Vector3(b[2], b[3], b[4]) });
      if (b[5]) defs.push({ name: mirrorName(b[0]), parent: b[1] && b[1].endsWith('L') ? mirrorName(b[1]) : b[1], p: new THREE.Vector3(-b[2], b[3], b[4]) });
    }
    const boneIndex = {}, rest = {};
    defs.forEach((d, i) => { boneIndex[d.name] = i; rest[d.name] = d.p; });
    // the eyes: centers and how they face (a little out and down)
    const eyes = [1, -1].map((sg) => {
      const [th, ph] = faceDir(P, sg * 0.39, 0), F = headAt(P, th, ph, faceDisp(P, th, ph) + 0.02, new THREE.Vector3());
      const fwd = new THREE.Vector3(sg * 0.1, -0.05, 1).normalize(), R = { x: 0.072 * hh * P.eyeS, y: 0.06 * hh * P.eyeS, z: 0.052 * hh * P.eyeS };
      const C = F.clone().addScaledVector(fwd, -R.z), X = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize(), Y = new THREE.Vector3().crossVectors(fwd, X);
      return { sg, C, R, m: new THREE.Matrix4().makeBasis(X, Y, fwd).setPosition(C) };
    });
    frames[key] = { P, defs, rest, boneIndex, eyes, eyeY: eyes[0].C.y };
    return frames[key];
  }

  // ---------- body pieces (raw batches, cached) ----------
  const raw = {};
  // skin: head, ears, eyelids, neck, arms (as far as the sleeves leave bare), hands; legs under shorts and skirts
  function skinBatch(F, sleeve, legs, hi) {
    const key = 'skin|' + F.P.k + F.P.sex + '|' + sleeve + '|' + legs + '|' + hi;
    if (raw[key]) return raw[key];
    LOQ = !hi;
    const P = F.P, hh = P.hh, l = P.limb, rest = F.rest, bi = F.boneIndex, bt = newBatch();
    // the head: part 6 (skin with the face picture)
    push(bt, rigid(headMesh(P, hi), 'head'), bi, false, 6);
    // ears: a flattened shell with a bowl, rosier inside
    {
      const [th, ph] = [PI / 2 + 0.1, Math.acos(clamp(P.fyE - 0.13 * P.faceS, -1, 1))];
      const ep = headAt(P, th, ph, -0.015, new THREE.Vector3());
      const ear = ellipsoid([0, 0, 0], [0.035 * hh, 0.15 * hh, 0.09 * hh], hi ? 9 : 5, hi ? 7 : 4);
      for (let i = 0; i < ear.pos.length; i += 3) {
        const y = ear.pos[i + 1] / (0.15 * hh), z = ear.pos[i + 2] / (0.09 * hh);
        if (ear.pos[i] > 0) ear.pos[i] -= 0.03 * hh * Math.exp(-(y * y + z * z) / 0.35);
      }
      ear.nrm = computeNormals(ear.pos, ear.idx);
      xform(ear, new THREE.Matrix4().makeRotationY(-0.25).premultiply(new THREE.Matrix4().makeRotationZ(-0.12)).setPosition(ep.x, ep.y, ep.z));
      const earPart = rigid(ear, 'head', (x, y, z) => { const inner = sat(1 - Math.hypot((y - ep.y) / (0.1 * hh), (z - ep.z) / (0.06 * hh))); return [1 - 0.05 * inner, 0.9 - 0.12 * inner, 0.88 - 0.12 * inner]; });
      push(bt, earPart, bi, false, 0);
      push(bt, earPart, bi, true, 0);
    }
    // eyelids (detailed body only): shells round each eye, lash-dark at the upper rim
    if (hi) for (const E of F.eyes) {
      const R = E.R, q = (x) => sat(1 - (x / (R.x * 0.97)) ** 2);
      const yU = (x) => R.y * (0.5 * Math.pow(q(x), 0.65) - 0.08), yL = (x) => R.y * (-0.36 * Math.pow(q(x), 0.8) - 0.08);
      for (const up of [1, -1]) {
        const lid = gridPart(5, 10, (s, c) => {
          const x = lerp(-1.0, 1.0, c) * R.x, y0 = up > 0 ? yU(x) : yL(x), y1 = up * R.y * lerp(1.06, 0.5, Math.pow(Math.abs(c * 2 - 1), 3));
          const y = lerp(y0, y1, s * s), sc = s === 0 ? 1.0 : lerp(1.07, 1.1, s);
          const zz = Math.sqrt(Math.max(0, 1 - (x / (R.x * sc)) ** 2 - (y / (R.y * sc)) ** 2)) * R.z * sc;
          return [x, y, zz - (s === 0 ? 0.003 * hh : 0)];
        });
        xform(lid, E.m);
        push(bt, rigid(lid, 'head', (x, y, z, v) => { const row = Math.floor(v / 11); return row === 0 ? (up > 0 ? [0.08, 0.06, 0.05] : [0.62, 0.5, 0.48]) : row === 1 ? (up > 0 ? [0.3, 0.24, 0.22] : [0.8, 0.7, 0.68]) : up > 0 ? [0.8, 0.76, 0.74] : [0.86, 0.82, 0.8]; }), bi, false, 0);
      }
    }
    // neck
    push(bt, loftPart({ bones: ['chest', 'neck', 'head'], blend: 0.015, segs: hi ? 12 : 6, keys: [
      [0, P.sh - 0.02, -0.006, P.neckR * 1.25, P.neckR * 1.1, P.neckR * 1.0],
      [0, P.sh + 0.02, -0.006, P.neckR, P.neckR * 1.02, P.neckR * 0.95],
      [0, P.chin + 0.01, 0.002, P.neckR * 0.95, P.neckR * 1.05, P.neckR * (0.95 + 0.06 * P.jaw)],
      [0, P.chin + 0.06 * hh + 0.03, P.hc[2] - 0.004, P.neckR * 1.1, P.neckR * 1.3, P.neckR],
    ] }, rest), bi, false, 0);
    // arms: bare from inside a short sleeve, or only the wrist under a long one
    const ax = P.shX;
    const arm = sleeve ? [
      [ax + 0.02, P.wrist + 0.03, 0.003, 0.019 * l, 0.021 * l],
      [ax + 0.02, P.wrist + 0.012, 0.004, 0.018 * l, 0.02 * l],
      [ax + 0.02, P.wrist - 0.004, 0.004, 0.017 * l, 0.019 * l],
    ] : [
      [ax + 0.012, P.sh - 0.07, -0.004, 0.028 * l, 0.03 * l],
      [ax + 0.016, P.elbow + 0.02, -0.007, 0.025 * l, 0.026 * l],
      [ax + 0.016, P.elbow, -0.008, 0.024 * l, 0.024 * l],
      [ax + 0.018, P.elbow - 0.05, -0.002, 0.025 * l, 0.026 * l],
      [ax + 0.02, P.wrist + 0.012, 0.004, 0.018 * l, 0.02 * l],
      [ax + 0.02, P.wrist - 0.004, 0.004, 0.017 * l, 0.019 * l],
    ];
    const armDef = { bones: sleeve ? ['foreL', 'handL'] : ['armL', 'foreL', 'handL'], blend: 0.02, segs: hi ? 9 : 5, side: [0, 0, 1], keys: arm };
    push(bt, loftPart(armDef, rest), bi, false, 0);
    push(bt, loftPart(armDef, rest), bi, true, 0);
    // hands: palm facing the thigh, the back of the hand out, thumb in front, four fingers that curl at the knuckles
    const hx = ax + 0.021, hl = P.handLen, kn = P.wrist - 0.55 * hl;
    const handCol = (x, y, z) => [1.0, 0.97 - 0.03 * sstep(P.wrist - 0.5 * hl, P.wrist - 0.9 * hl, y), 0.96 - 0.03 * sstep(P.wrist - 0.5 * hl, P.wrist - 0.9 * hl, y)];
    if (hi) {
      const palm = { bones: ['handL', 'fingL'], blend: 0.008, segs: 10, side: [0, 0, 1], cap1: 2, capLen1: 0.35, col: handCol, keys: [
        [hx, P.wrist + 0.005, 0.004, 0.019 * l, 0.011 * l, 0.01 * l, 2.4],
        [hx - 0.001, P.wrist - 0.25 * hl, 0.005, 0.024 * l, 0.01 * l, 0.0085 * l, 2.8],
        [hx - 0.002, kn + 0.01, 0.006, 0.026 * l, 0.0085 * l, 0.0075 * l, 3],
        [hx - 0.002, kn - 0.004, 0.006, 0.025 * l, 0.007 * l, 0.0065 * l, 3],
      ] };
      push(bt, loftPart(palm, rest), bi, false, 0);
      push(bt, loftPart(palm, rest), bi, true, 0);
      for (const [dz, len, rad] of [[0.017, 0.4, 0.0052], [0.0055, 0.44, 0.0054], [-0.0058, 0.41, 0.0051], [-0.017, 0.33, 0.0045]]) {
        const z0 = 0.006 + dz * l, L1 = len * hl;
        const fd = { bones: ['fingL'], segs: 6, side: [0, 0, 1], cap1: 2, capLen1: 0.8, col: handCol, keys: [
          [hx - 0.002, kn + 0.004, z0, rad * l, rad * l * 1.05],
          [hx - 0.0025, kn - L1 * 0.45, z0 - dz * 0.06, rad * l * 0.95, rad * l * 0.92],
          [hx - 0.003, kn - L1 * 0.9, z0 - dz * 0.1, rad * l * 0.82, rad * l * 0.8],
        ] };
        push(bt, loftPart(fd, rest), bi, false, 0);
        push(bt, loftPart(fd, rest), bi, true, 0);
      }
      const thumb = { bones: ['handL'], segs: 6, side: [0, 0, 1], cap1: 2, col: handCol, keys: [
        [hx - 0.006, P.wrist - 0.08 * hl, 0.016 * l, 0.0085 * l, 0.009 * l],
        [hx - 0.011, P.wrist - 0.3 * hl, 0.028 * l, 0.0068 * l, 0.0072 * l],
        [hx - 0.014, P.wrist - 0.5 * hl, 0.032 * l, 0.0058 * l, 0.006 * l],
      ] };
      push(bt, loftPart(thumb, rest), bi, false, 0);
      push(bt, loftPart(thumb, rest), bi, true, 0);
    } else {
      const mit = { bones: ['handL', 'fingL'], blend: 0.01, segs: 5, side: [0, 0, 1], cap1: 2, capLen1: 0.7, col: handCol, keys: [
        [hx, P.wrist + 0.005, 0.004, 0.019 * l, 0.011 * l, 0.01 * l],
        [hx - 0.001, P.wrist - 0.4 * hl, 0.005, 0.026 * l, 0.01 * l, 0.009 * l],
        [hx - 0.002, P.wrist - 0.9 * hl, 0.006, 0.02 * l, 0.007 * l, 0.006 * l],
      ] };
      push(bt, loftPart(mit, rest), bi, false, 0);
      push(bt, loftPart(mit, rest), bi, true, 0);
    }
    // bare legs under shorts (from the knee up into them) or a skirt (from high on the thigh)
    if (legs) {
      const lx = P.hipX, K = P.knee, top = legs === 2 ? P.hipJ - 0.03 : K + 0.12;
      const keys = [];
      if (legs === 2) keys.push([lx - 0.004, top, 0.002, 0.05 * l, 0.054 * l, 0.056 * l], [lx, K + 0.12, 0.005, 0.044 * l, 0.046 * l, 0.046 * l]);
      else keys.push([lx, top, 0.005, 0.044 * l, 0.046 * l, 0.046 * l]);
      keys.push([lx + 0.002, K + 0.05, 0.006, 0.039 * l, 0.04 * l, 0.04 * l], [lx + 0.003, K, 0.008, 0.035 * l, 0.037 * l, 0.034 * l],
        [lx + 0.004, K - 0.07, 0.002, 0.036 * l, 0.033 * l, 0.043 * l], [lx + 0.005, P.ankle + 0.06, -0.004, 0.024 * l, 0.023 * l, 0.025 * l],
        [lx + 0.005, P.ankle + 0.012, -0.006, 0.025 * l, 0.027 * l, 0.027 * l]);
      const ld = { bones: ['thighL', 'shinL'], blend: 0.03, segs: hi ? 10 : 5, keys };
      push(bt, loftPart(ld, rest), bi, false, 0);
      push(bt, loftPart(ld, rest), bi, true, 0);
    }
    raw[key] = bt;
    return bt;
  }
  // a darker band near the ends of a piece of clothing (hems, cuffs, collars, waistbands): k by y
  const band = (yA, yB, w, dk) => (x, y) => { const g = Math.max(sat(1 - Math.abs(y - yA) / w), sat(1 - Math.abs(y - yB) / w)); const c = 1 - dk * g; return [c, c, c]; };
  // the top: tee, long sleeves, a shirt with a collar (and a placket), a sweater (ribbed hem, cuffs and neck) or an open
  // jacket over a shirt (part 5 shows the shirt down the front). Part 1, knit / woven by the material.
  function topBatch(F, top, sleeve, tucked, hi) {
    const key = 'top|' + F.P.k + F.P.sex + '|' + top + '|' + sleeve + '|' + tucked + '|' + hi;
    if (raw[key]) return raw[key];
    LOQ = !hi;
    const P = F.P, l = P.limb, rest = F.rest, bi = F.boneIndex, bt = newBatch(), H0 = P.hipJ, SH = P.sh, ax = P.shX;
    const jk = top === 'jacket' ? 1.05 : top === 'sweater' ? 1.025 : 1, bust = P.bust;
    const yBot = tucked ? H0 + 0.045 : top === 'jacket' ? H0 - 0.035 : H0 + 0.005;
    // (a tucked shirt goes down inside the waistband)
    const keys = [tucked ? [0, yBot, 0, P.hipW * 0.9, 0.056, P.belly * 0.9, 2.3] : [0, yBot, 0, P.hipW * 1.26 * jk, 0.07 * jk, P.belly * 1.2 * jk, 2.6]];
    if (!tucked) keys.push([0, H0 + 0.05, 0, P.hipW * 1.18 * jk, 0.07 * jk, P.belly * 1.14 * jk, 2.4]);
    keys.push([0, H0 + 0.11, 0, P.waistW * 1.02 * jk, 0.06 * jk, P.belly * 1.04 * jk, 2.3],
      [0, H0 + 0.45 * (SH - H0), 0, P.waistW * 1.04 * jk, 0.06 * jk, P.belly * jk, 2.3],
      [0, H0 + 0.75 * (SH - H0), 0.002, P.chestW * jk, 0.064 * jk, (0.066 + bust) * jk, 2.4],
      [0, SH - 0.03, 0, P.chestW * 1.02 * jk, 0.06 * jk, (0.056 + bust * 0.5) * jk, 2.5],
      [0, SH - 0.004, -0.002, P.chestW * 0.86 * jk, 0.05 * jk, 0.042 * jk, 2.4],
      [0, SH + 0.018, -0.004, P.chestW * 0.55 * jk, 0.042 * jk, 0.034 * jk, 2.2],
      [0, SH + 0.032, -0.005, P.neckR * 1.22 * jk, P.neckR * 1.12 * jk, P.neckR * 1.12 * jk, 2]);
    const rib = top === 'sweater' ? 0.14 : top === 'tee' || top === 'long' ? 0.1 : 0.05;
    const torsoCol = (x, y, z) => {
      let c = band(yBot, SH + 0.032, top === 'sweater' ? 0.02 : 0.01, rib)(x, y)[0];
      if (top === 'collar' && z > 0 && Math.abs(x) < 0.012) c *= 0.93 + 0.07 * sat(Math.abs(x) / 0.012);   // the placket
      return [c, c, c];
    };
    const torso = { bones: ['hips', 'spine', 'chest', 'neck'], blend: 0.03, segs: hi ? 16 : 8, cap1: 1, keys, col: torsoCol };
    if (top === 'jacket') {
      // an open jacket (a V down the front, wider at the neck) over a shirt (part 5)
      const inner = keys.map((k, i) => [k[0], i === 0 ? H0 + 0.005 : k[1], k[2], k[3] / jk, k[4] / jk, k[5] / jk, k[6]]);
      push(bt, loftPart({ bones: torso.bones, blend: 0.03, segs: hi ? 16 : 8, cap1: 1, keys: inner, col: band(H0 + 0.005, SH + 0.032, 0.01, 0.08) }, rest), bi, false, 5);
      torso.gapFn = (y) => 0.22 + 0.55 * sstep(SH - 0.16, SH + 0.03, y);
      torso.cap1 = 0;
      torso.col = (x, y, z) => { const c = (1 - 0.1 * sat(1 - Math.abs(y - yBot) / 0.012)) * (z > 0.03 && Math.abs(x) < P.chestW * 0.5 ? 0.9 : 1); return [c, c, c]; };
    }
    push(bt, loftPart(torso, rest), bi, false, 1);
    // sleeves
    const sk = jk;
    const sl = [
      [ax * 0.55, SH - 0.016, 0, 0.032 * sk, 0.034 * sk],
      [ax - 0.004, SH - 0.012, 0, 0.037 * sk, 0.039 * sk],
      [ax + 0.008, SH - 0.045, -0.002, 0.036 * l * sk, 0.038 * l * sk],
    ];
    let cuff;
    if (sleeve) {
      sl.push([ax + 0.012, SH - 0.09, -0.004, 0.031 * l * sk, 0.033 * l * sk], [ax + 0.016, P.elbow + 0.01, -0.007, 0.029 * l * sk, 0.03 * l * sk],
        [ax + 0.018, P.elbow - 0.05, -0.003, 0.027 * l * sk, 0.028 * l * sk], [ax + 0.02, P.wrist + 0.026, 0.003, 0.022 * l * sk, 0.024 * l * sk],
        [ax + 0.02, P.wrist + 0.006, 0.004, 0.023 * l * sk, 0.025 * l * sk]);
      cuff = P.wrist + 0.006;
    } else {
      sl.push([ax + 0.012, SH - 0.084, -0.004, 0.032 * l, 0.034 * l], [ax + 0.0125, SH - 0.09, -0.004, 0.033 * l, 0.035 * l]);
      cuff = SH - 0.09;
    }
    const slDef = { bones: sleeve ? ['chest', 'clavL', 'armL', 'foreL'] : ['chest', 'clavL', 'armL'], blend: 0.02, segs: hi ? 10 : 6, side: [0, 0, 1], cap0: 2, capLen0: 0.6, keys: sl,
      col: (x, y) => { const g = sat(1 - Math.abs(y - cuff) / (top === 'sweater' ? 0.025 : 0.01)); const c = 1 - rib * g; return [c, c, c]; } };
    push(bt, loftPart(slDef, rest), bi, false, 1);
    push(bt, loftPart(slDef, rest), bi, true, 1);
    // collars: a shirt's folded collar, or a jacket's wider one (lapels), in two flaps round the neck
    if (top === 'collar' || top === 'jacket') {
      const cw = top === 'jacket' ? 0.03 : 0.02, y0 = SH + 0.03, nr = P.neckR * (top === 'jacket' ? 1.5 : 1.3);
      const flap = gridPart(2, hi ? 8 : 4, (s, c) => {
        const ang = lerp(PI * 0.98, 0.18, c), r = nr + s * cw * 0.55 + (top === 'jacket' ? 0.006 : 0.002), y = y0 + 0.006 - s * cw * (0.9 - 0.4 * c) - c * 0.012;
        return [Math.sin(ang) * r * 1.05, y, -0.005 + Math.cos(ang) * r * 0.95];
      });
      for (let i = 0; i < flap.idx.length; i += 3) { const t = flap.idx[i + 1]; flap.idx[i + 1] = flap.idx[i + 2]; flap.idx[i + 2] = t; }
      flap.nrm = computeNormals(flap.pos, flap.idx);
      const fp = Object.assign(flap, { weights: () => [['chest', 0.5], ['neck', 0.5]] });
      push(bt, fp, bi, false, 1);
      push(bt, fp, bi, true, 1);
    }
    raw[key] = bt;
    return bt;
  }
  // the bottom: trousers or jeans (part 2), shorts, or a skirt that swings with the legs; a belt (part 7) on a tucked shirt
  function bottomBatch(F, bottom, belt, hi) {
    const key = 'bot|' + F.P.k + F.P.sex + '|' + bottom + '|' + belt + '|' + hi;
    if (raw[key]) return raw[key];
    LOQ = !hi;
    const P = F.P, l = P.limb, rest = F.rest, bi = F.boneIndex, bt = newBatch(), H0 = P.hipJ, lx = P.hipX, K = P.knee;
    const wb = (x, y) => { const c = 1 - 0.1 * sat(1 - Math.abs(y - (H0 + 0.06)) / 0.012); return [c, c, c]; };
    if (bottom === 'skirt') {
      const hem = K + 0.03;
      const sk = buildLoft({ segs: hi ? 16 : 8, keys: [
        [0, H0 + 0.075, 0, P.waistW * 1.04, P.belly * 0.97, 0.062, 2.3],
        [0, H0 + 0.01, 0, P.hipW * 1.1, P.belly * 1.02, 0.07, 2.3],
        [0, H0 - 0.08, 0, P.hipW * 1.24, 0.08, 0.084, 2.2],
        [0, hem, 0, P.hipW * 1.5, 0.11, 0.11, 2.1],
      ] });
      const part = { pos: sk.pos, nrm: sk.nrm, idx: sk.idx, uv: sk.uv, col: (x, y) => { const c = 1 - 0.08 * sat(1 - (y - hem) / 0.012); return [c, c, c]; },
        weights: (v, x, y) => {
          const dd = sstep(H0 - 0.01, hem, y) * 0.75, sx = clamp(x / (P.hipW * 1.3), -1, 1);
          return [['hips', 1 - dd], ['thighL', dd * (0.5 + 0.5 * sx)], ['thighR', dd * (0.5 - 0.5 * sx)]];
        } };
      push(bt, part, bi, false, 2);
    } else {
      push(bt, loftPart({ bones: ['hips'], segs: hi ? 14 : 7, cap0: 2, capLen0: 0.25, col: wb, keys: [
        [0, H0 - 0.035, 0, P.hipW * 0.8, 0.05, 0.055, 2.2],
        [0, H0 + 0.0, 0, P.hipW * 0.99, 0.064, 0.068, 2.3],
        [0, H0 + 0.035, 0, P.hipW, 0.062, P.belly * 0.98, 2.3],
        [0, H0 + 0.07, 0, P.hipW * 0.95, P.belly * 0.97, P.belly * 0.9, 2.3],
      ] }, rest), bi, false, 2);
      const shorts = bottom === 'shorts', end = shorts ? K + 0.075 : P.ankle + 0.01;
      const keys = [
        [lx - 0.008, H0 + 0.02, 0, 0.056 * l, 0.064 * l, 0.068 * l],
        [lx, H0 - 0.05, 0.002, 0.058 * l, 0.06 * l, 0.063 * l],
      ];
      if (shorts) keys.push([lx + 0.002, K + 0.13, 0.005, 0.054 * l, 0.054 * l, 0.056 * l], [lx + 0.003, end, 0.006, 0.055 * l, 0.054 * l, 0.056 * l]);
      else keys.push([lx + 0.002, K + 0.07, 0.006, 0.045 * l, 0.046 * l, 0.046 * l], [lx + 0.003, K, 0.008, 0.042 * l, 0.044 * l, 0.042 * l],
        [lx + 0.004, K - 0.08, 0.002, 0.042 * l, 0.04 * l, 0.048 * l], [lx + 0.005, P.ankle + 0.065, -0.004, 0.036 * l, 0.035 * l, 0.038 * l],
        [lx + 0.005, end, -0.006, 0.04 * l, 0.043 * l, 0.044 * l]);
      const legDef = { bones: ['hips', 'thighL', 'shinL'], blend: 0.03, segs: hi ? 11 : 6, keys,
        col: (x, y) => { const g = sat(1 - Math.abs(y - end) / 0.012); const c = 1 - 0.1 * g; return [c, c, c]; } };
      push(bt, loftPart(legDef, rest), bi, false, 2);
      push(bt, loftPart(legDef, rest), bi, true, 2);
    }
    if (belt) {
      const bd = { bones: ['hips'], segs: hi ? 16 : 8, keys: [
        [0, H0 + 0.05, 0, P.hipW * 1.0, 0.066, P.belly * 1.01, 2.3],
        [0, H0 + 0.068, 0, P.hipW * 0.98, 0.066, P.belly * 1.0, 2.3],
      ] };
      push(bt, loftPart(bd, rest), bi, false, 7);
      if (hi) push(bt, rigid(ellipsoid([0, H0 + 0.059, P.belly * 1.04 + 0.002], [0.012, 0.01, 0.003], 6, 4), 'hips', () => [2.6, 2.4, 2.0]), bi, false, 7);
    }
    raw[key] = bt;
    return bt;
  }
  // shoes: an upper (part 3) on a sole (part 8): chunky sneakers with white soles, slim leather shoes, ankle boots
  function shoeBatch(F, shoe, hi) {
    const key = 'shoe|' + F.P.k + F.P.sex + '|' + shoe + '|' + hi;
    if (raw[key]) return raw[key];
    LOQ = !hi;
    const P = F.P, rest = F.rest, bi = F.boneIndex, bt = newBatch(), fx = P.hipX + 0.005, s = P.k < 1 ? lerp(0.82, 1, P.k) : P.sex === 'f' ? 0.93 : 1;
    const sole = shoe === 'sneaker' ? 0.016 : shoe === 'boot' ? 0.012 : 0.008, wd = shoe === 'leather' ? 0.93 : 1;
    const up = shoe === 'boot' ? [
      [fx, 0.1, -0.03, 0.03, 0.03, 0.034], [fx, 0.06, -0.028, 0.032, 0.034, 0.038], [fx, 0.048, 0.0, 0.036, 0.04, 0.042],
    ] : [
      [fx, 0.034 + sole * 0.4, -0.045, 0.029, 0.026, 0.032], [fx, 0.042 + sole * 0.4, -0.025, 0.033, 0.036, 0.04], [fx, 0.046 + sole * 0.3, 0.005, 0.036, 0.042, 0.044],
    ];
    up.push([fx + 0.003, 0.034 + sole * 0.3, 0.055, 0.04 * wd, 0.026, 0.032 - sole * 0.3], [fx + 0.004, 0.028 + sole * 0.25, 0.092, 0.036 * wd, 0.019, 0.027 - sole * 0.3],
      [fx + 0.004, 0.026 + sole * 0.2, 0.115 + (shoe === 'leather' ? 0.006 : 0), 0.027 * wd, 0.014, 0.024 - sole * 0.3]);
    const lace = shoe === 'sneaker' ? (x, y, z) => { const c = z > 0.01 && z < 0.07 && y > 0.05 && Math.abs(x - fx) < 0.012 ? 1.25 : 1; return [c, c, c]; } : null;
    const upDef = { bones: ['footL', 'toeL'], blend: 0.012, segs: hi ? 9 : 6, cap0: 2, cap1: 3, capLen0: 0.5, capLen1: 0.6, col: lace, keys: up.map((k) => [k[0], k[1], k[2] * s, k[3] * s, k[4] * s, k[5] * s]) };
    push(bt, loftPart(upDef, rest), bi, false, 3);
    push(bt, loftPart(upDef, rest), bi, true, 3);
    const so = { bones: ['footL', 'toeL'], blend: 0.012, segs: hi ? 8 : 4, sub: 2, cap0: 1, cap1: 1, capLen0: 0.3, capLen1: 0.4, keys: [
      [fx, sole * 0.5, -0.05 * s, 0.03 * s, sole * 0.5, sole * 0.5, 4],
      [fx + 0.002, sole * 0.5, 0.0, 0.036 * s, sole * 0.5, sole * 0.5, 4],
      [fx + 0.003, sole * 0.5, 0.06 * s, 0.042 * s * wd, sole * 0.5, sole * 0.5, 4],
      [fx + 0.004, sole * 0.55, (0.115 + (shoe === 'leather' ? 0.006 : 0)) * s, 0.03 * s * wd, sole * 0.5, sole * 0.5, 4],
    ] };
    push(bt, loftPart(so, rest), bi, false, 8);
    push(bt, loftPart(so, rest), bi, true, 8);
    raw[key] = bt;
    return bt;
  }

  // ---------- hair (part 4), beards and glasses (part 7) ----------
  // coverage: how far down the hair comes (ph) at the front (forehead), at the sides and at the back
  const cover = (th, f, sd, bk) => { const a = Math.abs(th); return f + (sd - f) * sstep(0.3, 1.35, a) + (bk - sd) * sstep(1.6, 2.8, a); };
  // thick: hair depth in head heights (taper to nothing at the hairline); lump: locks and curls (lf: how many round
  // and along); fall: below the widest ring it hangs straight; part: a side parting
  const top = (ph) => sstep(1.4, 0.35, ph), edge = (s, a) => 1 - a * sstep(0.55, 1, s);
  const HAIR = {
    short: { ph1: (th) => cover(th, 0.92, 1.36, 1.98), thick: (th, ph, s) => (0.022 + 0.05 * top(ph) + 0.04 * gs(th, ph - 0.75, 0.7, 0.4)) * edge(s, 0.85), lump: 0.03, lf: [11, 1.8], part: 0.45 },
    buzz: { ph1: (th) => cover(th, 0.9, 1.42, 2.0), thick: (th, ph, s) => 0.013 * edge(s, 0.7), lump: 0, tint: 0.85 },
    curly: { ph1: (th) => cover(th, 0.9, 1.5, 2.02), thick: (th, ph, s) => (0.06 + 0.07 * top(ph)) * edge(s, 0.7), lump: 0.07, lf: [17, 7] },
    bald: { ph0: (th) => lerp(1.32, 0.98, sstep(1.5, 2.9, Math.abs(th))), ph1: (th) => lerp(1.62, 1.98, sstep(1.4, 2.8, Math.abs(th))), gone: 1.05, thick: (th, ph, s) => 0.022 * Math.sin(PI * s), lump: 0.01, lf: [12, 3] },
    bob: { ph1: (th) => cover(th, 0.95 + 0.28 * sstep(-0.3, 0.5, th), 2.15, 2.25), thick: (th, ph, s) => (0.05 + 0.05 * top(ph)) * edge(s, 0.45), fall: 1.05, lump: 0.025, lf: [13, 1.4], part: -0.4 },
    long: { ph1: (th) => cover(th, 0.96, 2.3, 2.45), thick: (th, ph, s) => (0.045 + 0.045 * top(ph)) * edge(s, 0.45), fall: 1.04, lump: 0.025, lf: [15, 1.2], curtain: 1, part: 0.35 },
    pony: { ph1: (th) => cover(th, 0.95, 1.5, 2.05), thick: (th, ph, s) => (0.024 + 0.02 * top(ph)) * edge(s, 0.7), lump: 0.012, lf: [16, 1.2], tail: 1 },
    bun: { ph1: (th) => cover(th, 0.95, 1.5, 2.05), thick: (th, ph, s) => (0.024 + 0.02 * top(ph)) * edge(s, 0.7), lump: 0.012, lf: [16, 1.2], bun: 1 },
  };
  function hairBatch(F, style, beard, glasses, hi) {
    const key = 'hair|' + F.P.k + F.P.sex + '|' + style + '|' + beard + '|' + glasses + '|' + hi;
    if (raw[key]) return raw[key];
    LOQ = !hi;
    const P = F.P, hh = P.hh, rest = F.rest, bi = F.boneIndex, bt = newBatch(), H = HAIR[style] || HAIR.short;
    const v = new THREE.Vector3(), q = new THREE.Vector3(), nTh = hi ? 30 : 10, nR = hi ? 12 : 4;
    const pos = [], uv = [], idx = [], cols = [], lumpOff = style.length * 13.7;
    for (let j = 0; j <= nTh; j++) {
      const th = (j / nTh) * TAU - PI, ph0 = H.ph0 ? H.ph0(th) : 0;
      let ph1 = H.ph1(th);
      if (H.gone && Math.abs(th) < H.gone) ph1 = ph0;   // balding: no hair over the forehead
      let maxR = 0;
      for (let i = 0; i <= nR + 1; i++) {
        const last = i === nR + 1, s = Math.min(i, nR) / nR, ph = lerp(ph0, ph1, s);
        let t = last ? -0.012 : H.thick(th, ph, s), shade = 1;
        if (!last && H.lump) { const n = vnoise(th * H.lf[0] + lumpOff, s * H.lf[1]); if (hi) t += H.lump * (n - 0.5) * (0.5 + 0.5 * s); shade = 0.8 + 0.4 * n; }
        // a side parting: the hair goes thin along it, and dark
        if (H.part && !last) { const pk = gs(th - H.part, 0, 0.07, 1) * sstep(1.0, 0.2, ph); t *= 1 - 0.6 * pk; shade *= 1 - 0.45 * pk; }
        if (!last && H.ph0 && i === 0) t = -0.012;
        headPoint(P, th, ph, 1, q);
        const r0 = Math.hypot(q.x - P.hc[0], q.y - P.hc[1], q.z - P.hc[2]) || 1e-6;
        headPoint(P, th, ph, 1 + (t * hh) / r0, v);
        if (H.fall && !last) {
          const hx = v.x - P.hc[0], hz = v.z - P.hc[2], hr = Math.hypot(hx, hz) || 1e-6;
          if (ph < PI / 2) maxR = Math.max(maxR, hr);
          else if (hr < maxR * H.fall) { const k = (maxR * H.fall) / hr; v.x = P.hc[0] + hx * k; v.z = P.hc[2] + hz * k; }
        }
        pos.push(v.x, v.y, v.z);
        uv.push((j / nTh) * 5, s * 1.4);
        cols.push(shade * (H.tint || 1));
      }
    }
    const rw = nR + 2;
    for (let j = 0; j < nTh; j++) for (let i = 0; i < rw - 1; i++) { const a = j * rw + i, b = a + rw; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const nrm = computeNormals(pos, idx);
    for (let i = 0; i < rw; i++) { const a = i, b = nTh * rw + i; for (let k = 0; k < 3; k++) { const mm = (nrm[a * 3 + k] + nrm[b * 3 + k]) * 0.5; nrm[a * 3 + k] = nrm[b * 3 + k] = mm; } }
    push(bt, rigid({ pos, nrm, idx, uv }, 'head', (x, y, z, vi) => [cols[vi], cols[vi], cols[vi]]), bi, false, 4);
    // long hair falls down the back to the shoulder blades
    if (H.curtain) {
      const yTop = P.hc[1] - 0.25 * hh, zb = P.hc[2] - P.rzb * 0.9, yEnd = P.sh - (P.k < 0.75 ? 0.07 : 0.1);
      const cd = { bones: ['head', 'neck', 'chest'], blend: 0.03, segs: hi ? 12 : 6, cap1: 2, capLen1: 0.3, keys: [
        [0, yTop, zb + 0.01, P.rx * 0.95, 0.03 * hh, 0.07 * hh, 2.4],
        [0, P.chin, zb - 0.002, P.rx * 0.98, 0.04 * hh, 0.08 * hh, 2.6],
        [0, P.sh + 0.01, -0.06, P.rx * 1.05, 0.03 * hh, 0.08 * hh, 2.8],
        [0, yEnd, -0.072, P.rx * 0.92, 0.02 * hh, 0.05 * hh, 2.8],
      ] };
      const cp = loftPart(cd, rest);
      cp.uv = cp.uv.map((u, i) => (i % 2 ? u * 6 : u * 3));
      push(bt, cp, bi, false, 4);
    }
    if (H.tail) {
      const t0 = rest.hairT;
      const tp = loftPart({ bones: ['hairT'], segs: hi ? 10 : 6, cap0: 2, cap1: 3, capLen1: 1.2, keys: [
        [0, t0.y + 0.01 * hh, t0.z + 0.04 * hh, 0.1 * hh, 0.1 * hh],
        [0, t0.y - 0.08 * hh, t0.z - 0.1 * hh, 0.12 * hh, 0.12 * hh],
        [0, t0.y - 0.35 * hh, t0.z - 0.16 * hh, 0.1 * hh, 0.1 * hh],
        [0, t0.y - 0.65 * hh, t0.z - 0.12 * hh, 0.07 * hh, 0.07 * hh],
        [0, t0.y - 0.85 * hh, t0.z - 0.06 * hh, 0.03 * hh, 0.03 * hh],
      ] }, rest);
      tp.uv = tp.uv.map((u, i) => (i % 2 ? u * 5 : u * 2));
      push(bt, tp, bi, false, 4);
      // the hair tie
      push(bt, rigid(ellipsoid([0, t0.y - 0.02 * hh, t0.z - 0.01 * hh], [0.07 * hh, 0.05 * hh, 0.07 * hh], 8, 5), 'hairT', () => [0.35, 0.35, 0.35]), bi, false, 7);
    } else if (H.bun) {
      const bp = new THREE.Vector3();
      headPoint(P, PI, 0.95, 1 + 0.06 * hh / P.ry, bp);
      const bun = ellipsoid([bp.x, bp.y, bp.z], [0.19 * hh, 0.17 * hh, 0.17 * hh], hi ? 12 : 7, hi ? 9 : 5);
      if (hi) for (let i = 0; i < bun.pos.length; i += 3) { const n = 1 + 0.08 * (vnoise(bun.pos[i] * 400, bun.pos[i + 1] * 400 + bun.pos[i + 2] * 200) - 0.5); bun.pos[i] = bp.x + (bun.pos[i] - bp.x) * n; bun.pos[i + 1] = bp.y + (bun.pos[i + 1] - bp.y) * n; bun.pos[i + 2] = bp.z + (bun.pos[i + 2] - bp.z) * n; }
      for (let i = 0; i < bun.uv.length; i++) bun.uv[i] *= 3;
      push(bt, rigid(bun, 'head'), bi, false, 4);
    }
    // a beard: a shell over the jaw, chin and upper lip (not the lips), sinking under the skin where there is none
    if (beard) {
      const g = gridPart(hi ? 12 : 5, hi ? 18 : 8, (s, c) => {
        const a = lerp(-0.95, 0.95, c), e = lerp(-1.12, 0.02, s), ax = Math.abs(a);
        let m = sstep(-0.3, -0.48, e - 0.3 * sstep(0.55, 0.9, ax)) * sstep(1.0, 0.85, ax);
        if (ax > 0.7) m = Math.max(m, sstep(0.7, 0.84, ax) * sstep(0.05, -0.1, e) * sstep(1.0, 0.9, ax));
        const lips = sstep(0.2, 0.15, ax) * sstep(-0.47, -0.49, e) * sstep(-0.63, -0.6, e);
        m *= 1 - lips;
        const [th, ph] = faceDir(P, a, Math.max(e, -1.12));
        // (thin at its edges, so it grows out of the skin)
        const out = headAt(P, th, ph, faceDisp(P, th, ph) + (m > 0.02 ? 0.004 + 0.045 * m * m * (hi ? 0.8 + 0.4 * vnoise(a * 9, e * 9) : 1) : -0.01), new THREE.Vector3());
        return [out.x, out.y, out.z];
      });
      push(bt, rigid(g, 'head'), bi, false, 4);
    }
    // glasses: two rims, a bridge over the nose and the arms back to the ears (detailed body only)
    if (glasses && hi) {
      const V = (x, y, z) => new THREE.Vector3(x, y, z), r = 0.0055 * hh;
      const [tn, pn] = faceDir(P, 0, 0.03), nose = headAt(P, tn, pn, faceDisp(P, tn, pn) + 0.012, V(0, 0, 0));
      const inner = [];
      for (const E of F.eyes) {
        const c = E.C, zf = Math.max(c.z + E.R.z + 0.03 * hh, nose.z - 0.01 * hh), rx = E.R.x * 1.12, ry = E.R.y * 0.95, cx = c.x + E.sg * 0.01 * hh, ring = [];
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TAU, sa = Math.sin(a), ca = Math.cos(a);
          // a rounded rectangle, a little wider at the top
          const ex = Math.sign(sa) * Math.pow(Math.abs(sa), 0.7), ey = Math.sign(ca) * Math.pow(Math.abs(ca), 0.7);
          ring.push(V(cx + ex * rx * (1 + 0.06 * ey), c.y + 0.006 * hh + ey * ry, zf - 0.012 * hh * Math.abs(ex)));
        }
        push(bt, rigid(tube(ring, r, 5, true), 'head'), bi, false, 7);
        inner.push(V(cx - E.sg * rx, c.y + 0.012 * hh, zf - 0.008 * hh));
        const [th, ph] = faceDir(P, E.sg * 0.985, 0.06), ear = headAt(P, th, ph, 0.012, V(0, 0, 0));
        const hinge = V(cx + E.sg * rx * 1.02, c.y + 0.02 * hh, zf - 0.016 * hh);
        push(bt, rigid(tube([hinge, V(hinge.x + E.sg * 0.004 * hh, hinge.y, hinge.z - 0.03 * hh), V(ear.x, ear.y, ear.z - 0.05 * hh), V(ear.x * 0.98, ear.y - 0.04 * hh, ear.z - 0.12 * hh)], r * 0.85, 4, false), 'head'), bi, false, 7);
      }
      push(bt, rigid(tube([inner[0], V(0, inner[0].y + 0.01 * hh, Math.max(inner[0].z, nose.z)), inner[1]], r * 0.8, 4, false), 'head'), bi, false, 7);
    }
    raw[key] = bt;
    return bt;
  }

  // ---------- eyes (their own small mesh, so they can blink): whites, an iris (colored by the material) and pupil ----------
  const eyeGeos = {};
  function eyeGeo(F) {
    const key = F.P.k + F.P.sex;
    if (eyeGeos[key]) return eyeGeos[key];
    const hh = F.P.hh, bt = { pos: [], nrm: [], uv: [], col: [], idx: [] };
    const add = (part, col, iris) => {
      const base = bt.pos.length / 3;
      for (let i = 0; i < part.pos.length; i += 3) { bt.pos.push(part.pos[i], part.pos[i + 1], part.pos[i + 2]); bt.nrm.push(part.nrm[i], part.nrm[i + 1], part.nrm[i + 2]); }
      for (let i = 0; i < part.pos.length / 3; i++) { const c = col(i); bt.col.push(c[0], c[1], c[2]); bt.uv.push(iris ? 1 : 0, 0); }
      for (const ii of part.idx) bt.idx.push(base + ii);
    };
    for (const E of F.eyes) {
      const R = E.R;
      const white = xform(ellipsoid([0, 0, 0], [R.x * 0.98, R.y * 0.98, R.z], 12, 8), E.m);
      add(white, () => [0.78, 0.74, 0.7]);
      const ri = 0.028 * hh * F.P.eyeS;
      const iris = ellipsoid([0, 0, R.z * 0.9], [ri, ri, 0.012 * hh], 12, 6);
      const ic = [];
      for (let i = 0; i < iris.pos.length; i += 3) { const r = Math.hypot(iris.pos[i], iris.pos[i + 1]) / ri; ic.push(r > 0.86 ? 0.35 : 0.75 + 0.5 * (1 - r) * vnoise(i * 0.7, 3)); }
      xform(iris, E.m);
      add(iris, (i) => [ic[i], ic[i], ic[i]], true);
      const pu = xform(ellipsoid([0, 0, R.z * 0.9 + 0.0105 * hh], [0.011 * hh * F.P.eyeS, 0.011 * hh * F.P.eyeS, 0.003 * hh], 8, 4), E.m);
      add(pu, () => [0.02, 0.02, 0.02]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bt.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bt.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bt.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(bt.col, 3));
    g.setIndex(bt.idx);
    g.computeBoundingSphere();
    eyeGeos[key] = g;
    return g;
  }

  // ---------- geometry per person kind (cached) ----------
  const geos = {};
  function kinds(L) {
    const top = L.top === 'dress' ? 'tee' : L.top, sleeve = L.top === 'tee' ? 0 : L.top === 'collar' ? (L.sleeve ? 1 : 0) : 1;
    const bottom = L.bottom === 'jeans' ? 'pants' : L.bottom, tucked = top === 'collar' && bottom !== 'skirt' ? 1 : 0;
    return { top, sleeve, bottom, tucked, belt: tucked, legs: bottom === 'shorts' ? 1 : bottom === 'skirt' ? 2 : 0, shoe: L.shoe, style: L.style, beard: L.beard ? 1 : 0, glasses: L.glasses ? 1 : 0 };
  }
  function bodyGeo(F, K, hi) {
    const key = 'b|' + F.P.k + F.P.sex + '|' + K.top + K.sleeve + K.bottom + K.tucked + K.shoe + '|' + hi;
    if (!geos[key]) geos[key] = toGeometry(joinBatches([skinBatch(F, K.sleeve, K.legs, hi), topBatch(F, K.top, K.sleeve, K.tucked, hi), bottomBatch(F, K.bottom, K.belt, hi), shoeBatch(F, K.shoe, hi)]), true);
    return geos[key];
  }
  function hairGeo(F, K) {
    const key = 'h|' + F.P.k + F.P.sex + '|' + K.style + K.beard + K.glasses;
    if (!geos[key]) geos[key] = toGeometry(hairBatch(F, K.style, K.beard, K.glasses, true), true);
    return geos[key];
  }
  // far away: body and hair in one geometry (one draw)
  function loGeo(F, K) {
    const key = 'l|' + F.P.k + F.P.sex + '|' + K.top + K.sleeve + K.bottom + K.tucked + K.shoe + '|' + K.style + K.beard;
    if (!geos[key]) geos[key] = toGeometry(joinBatches([skinBatch(F, K.sleeve, K.legs, false), topBatch(F, K.top, K.sleeve, K.tucked, false), bottomBatch(F, K.bottom, K.belt, false), shoeBatch(F, K.shoe, false), hairBatch(F, K.style, K.beard, 0, false)]), true);
    return geos[key];
  }

  // ---------- materials ----------
  const mats = {};
  // the eyes: the uv x marks the iris, which takes the material's eye color
  function eyeMat(css) {
    const key = 'eye|' + css;
    if (mats[key]) return mats[key];
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0 });
    const U = { irisC: { value: cssColor(css, '#4E321C') } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vIris;\nvoid main() {\n  vIris = uv.x;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 irisC;\nvarying float vIris;\nvoid main() {')
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= mix(vec3(1.0), irisC, vIris);');
    };
    m.customProgramCacheKey = () => 'person-eye';
    mats[key] = m;
    return m;
  }
  // one material for a whole person: the part attribute picks the color, roughness and cloth of each piece (chosen in
  // the vertex shader); the face picture, the hair texture, stripes and plaid in the fragment shader.
  // parts: 0 skin, 1 top, 2 bottom, 3 shoes, 4 hair, 5 the shirt under a jacket, 6 face, 7 belt / glasses, 8 soles
  const FAB = { tee: [1, 0, 0, 0], long: [1, 0, 0, 0], collar: [0, 0, 1, 0], sweater: [0, 0, 0, 1], jacket: [0, 0, 0.7, 0], jeans: [0, 1, 0, 0], pants: [0, 0, 0.8, 0], shorts: [0, 0, 0.8, 0], skirt: [0, 0, 0.9, 0] };
  const SOLE = { sneaker: '#EEEEEA', leather: '#2A2420', boot: '#2E2620' };
  function bodyMat(L) {
    const key = 'body|' + [L.skin, L.shirt, L.pants, L.shoes, L.hair, L.inner, L.frame, L.top, L.bottom, L.shoe, L.pattern, L.stubble, L.sex].join('|');
    if (mats[key]) return mats[key];
    const skin = cssColor(L.skin, '#E7B48F'), hair = cssColor(L.hair, '#5A3A22');
    const cols = [skin, cssColor(L.shirt, '#3F7FD8'), cssColor(L.pants, '#2F3E66'), cssColor(L.shoes, '#3A3A3A'), hair, cssColor(L.inner, '#F2F0EA'), skin, cssColor(L.top === 'collar' && L.bottom !== 'skirt' ? '#2A1E16' : L.frame, '#2A1E16'), cssColor(SOLE[L.shoe] || '#2A2420', '#2A2420')];
    // the belt (part 7) on a tucked shirt, the frames of glasses otherwise (they never come together on one person:
    // glasses wear the belt's color then)
    const V4 = (a) => new THREE.Vector4(a[0], a[1], a[2], a[3]);
    const fab = [V4([0, 0, 0, 0]), V4(FAB[L.top] || FAB.tee), V4(FAB[L.bottom] || FAB.pants), V4([0, 0, 0, 0]), V4([0, 0, 0, 0]), V4([1, 0, 0, 0]), V4([0, 0, 0, 0]), V4([0, 0, 0, 0]), V4([0, 0, 0, 0])];
    const rough = [0.6, 0.92, 0.9, L.shoe === 'leather' ? 0.38 : L.shoe === 'boot' ? 0.6 : 0.75, 0.72, 0.92, 0.55, 0.35, 0.85];
    const pat = L.pattern === 'stripes' ? 1 : L.pattern === 'plaid' ? 2 : 0;
    const m = new THREE.MeshStandardMaterial({ map: getFabric(), vertexColors: true, roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
    const U = { pCol: { value: cols }, pRough: { value: rough }, pFab: { value: fab }, pHair: { value: getHair() }, pFace: { value: getFace() },
      pFaceP: { value: new THREE.Vector4(L.sex === 'f' ? 0.45 : 0.18, L.stubble || 0, 1, L.sex === 'f' ? 1.15 : 0.85) }, pPat: { value: new THREE.Vector4(pat, 0, 0, 0) } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute float part;
uniform vec3 pCol[9];
uniform float pRough[9];
uniform vec4 pFab[9];
varying vec3 vPc;
varying float vPr;
varying vec4 vPf;
varying vec3 vKind;
varying vec2 vRawUv;
void main() {
  int pi = int(part + 0.5);
  vPc = pCol[pi]; vPr = pRough[pi]; vPf = pFab[pi];
  vKind = vec3(pi == 6 ? 1.0 : 0.0, pi == 4 ? 1.0 : 0.0, pi == 1 ? 1.0 : 0.0);
  vRawUv = uv;`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform vec3 pCol[9];
uniform sampler2D pHair;
uniform sampler2D pFace;
uniform vec4 pFaceP;
uniform vec4 pPat;
varying vec3 vPc;
varying float vPr;
varying vec4 vPf;
varying vec3 vKind;
varying vec2 vRawUv;
void main() {`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
  vec3 pc = vPc;
  if (vKind.x > 0.5) {
    vec4 fc = texture2D(pFace, vRawUv);
    vec3 hc = pCol[4];
    pc *= fc.r * 1.25;
    pc = mix(pc, pc * vec3(1.04, 0.6, 0.58), fc.g * pFaceP.w);
    float bm = smoothstep(pFaceP.x, pFaceP.x + 0.25, fc.b);
    pc = mix(pc, hc * 0.6, bm * 0.95);
    float st = clamp((1.0 - fc.a) / 0.45, 0.0, 1.0) * smoothstep(0.45, 0.55, fc.a) * pFaceP.y;
    pc = mix(pc, pc * mix(vec3(0.72, 0.74, 0.8), hc * 2.0, 0.35), st * 0.5);
    pc *= mix(1.0, 0.3, clamp((0.5 - fc.a) * 2.0, 0.0, 1.0) * pFaceP.z);
  } else if (vKind.y > 0.5) {
    vec3 ht = texture2D(pHair, vRawUv).rgb;
    pc = pc * ht + max(ht.r - 0.82, 0.0) * 0.09;
  } else {
    float fw = vPf.x + vPf.y + vPf.z + vPf.w;
    if (fw > 0.0) { vec4 fb = texture2D(map, vUv); pc *= dot(fb, vPf) + 1.0 - fw; }
    if (vKind.z > 0.5 && pPat.x > 0.5) {
      vec2 q = vRawUv * vec2(40.0, 40.0);
      if (pPat.x < 1.5) pc *= mix(1.0, 0.62, step(0.62, fract(q.y)));
      else { float a = step(0.55, fract(q.x * 0.5)), b = step(0.55, fract(q.y * 0.5)); pc *= 1.0 - 0.22 * a - 0.22 * b + 0.1 * a * b; pc *= 1.0 - 0.12 * step(0.9, fract(q.x * 2.0)) - 0.12 * step(0.9, fract(q.y * 2.0)); }
    }
  }
  diffuseColor.rgb *= pc;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPr;');
    };
    m.customProgramCacheKey = () => 'person-body19';
    mats[key] = m;
    return m;
  }

  // ---------- IK helpers ----------
  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q4 = new THREE.Quaternion(), _q5 = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
  function rootPos(bone, top, out) { out.set(0, 0, 0); let o = bone; while (o && o !== top) { out.applyQuaternion(o.quaternion).add(o.position); o = o.parent; } return out; }
  function rootQuat(bone, top, out) { out.identity(); let o = bone; while (o && o !== top) { out.premultiply(o.quaternion); o = o.parent; } return out; }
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
  function aimBone(bone, parentQ, a, b, restDir, outQ) {
    _v4.subVectors(b, a);
    if (_v4.lengthSq() < 1e-12) return outQ.multiplyQuaternions(parentQ, bone.quaternion);
    _v4.normalize();
    _q5.copy(parentQ).invert();
    _v4.applyQuaternion(_q5);
    bone.quaternion.setFromUnitVectors(restDir, _v4);
    return outQ.multiplyQuaternions(parentQ, bone.quaternion);
  }
  function orientX(bone, parentQ, ang) { _q4.setFromAxisAngle(AX, ang); _q5.copy(parentQ).invert(); bone.quaternion.multiplyQuaternions(_q5, _q4); }

  // ---------- build ----------
  let count = 0, hiLast = -1e9;
  function build(look, name) {
    look = look || {};
    const L = norm(look, name);
    const height = clamp(+L.height || 1.7, 1.0, 2.1);
    const bucket = Math.round(clamp((height - 1.15) / (1.62 - 1.15), 0, 1) * 2);
    const F = getFrame(bucket, L.sex === 'f' ? 'f' : 'm'), P = F.P, K = kinds(L);
    const root = new THREE.Group(), body = new THREE.Group();
    root.name = 'person';
    body.scale.setScalar(height);
    root.add(body);
    const B = {}, list = [];
    for (const d of F.defs) {
      const b = new THREE.Bone();
      b.name = d.name;
      b.position.copy(d.p);
      if (d.parent) { b.position.sub(F.rest[d.parent]); B[d.parent].add(b); } else body.add(b);
      B[d.name] = b; list.push(b);
    }
    body.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(list), bm = bodyMat(L);
    const mk = (geo) => { const s = new THREE.SkinnedMesh(geo, bm); s.castShadow = true; s.receiveShadow = false; body.add(s); s.bind(skel); return s; };
    // far: one simple mesh (made now); near: the detailed body and hair (made the first time someone comes close)
    const lo = mk(loGeo(F, K));
    let hiBody = null, hiHair = null;
    const eyePiv = new THREE.Group();
    eyePiv.position.set(0, F.eyeY, 0).sub(F.rest.head);
    B.head.add(eyePiv);
    let eyes = null;
    function makeHi() {
      if (hiBody) return;
      hiBody = mk(bodyGeo(F, K, true)); hiHair = mk(hairGeo(F, K));
      eyes = new THREE.Mesh(eyeGeo(F), eyeMat(L.eyes));
      eyes.position.set(0, -F.eyeY, 0);
      eyes.castShadow = false; eyes.receiveShadow = false;
      eyePiv.add(eyes);
    }
    for (const nm in B) B[nm].userData.p0 = B[nm].position.clone();
    for (const nm of ['head', 'neck', 'chest', 'spine', 'hips', 'hairT']) B[nm].rotation.order = 'YXZ';
    count++;
    const rnd = fract(count * 0.7548776662 + 0.31);
    const old = sstep(55, 80, L.age || 30) * (bucket === 2 ? 1 : 0), kidK = bucket < 2 ? 1 : 0;

    // leg / arm constants (template units)
    const legs = ['L', 'R'].map((s, i) => ({
      i, sg: i === 0 ? 1 : -1, thigh: B['thigh' + s], shin: B['shin' + s], foot: B['foot' + s], toe: B['toe' + s],
      L1: F.rest['thigh' + s].distanceTo(F.rest['shin' + s]), L2: F.rest['shin' + s].distanceTo(F.rest['foot' + s]),
      d0: F.rest['shin' + s].clone().sub(F.rest['thigh' + s]).normalize(), d1: F.rest['foot' + s].clone().sub(F.rest['shin' + s]).normalize(),
      ank: F.rest['foot' + s].clone(), pole: new THREE.Vector3(),
    }));
    const arms = ['L', 'R'].map((s, i) => ({
      i, sg: i === 0 ? 1 : -1, arm: B['arm' + s], fore: B['fore' + s], hand: B['hand' + s], fing: B['fing' + s],
      L1: F.rest['arm' + s].distanceTo(F.rest['fore' + s]), L2: F.rest['fore' + s].distanceTo(F.rest['hand' + s]),
      d0: F.rest['fore' + s].clone().sub(F.rest['arm' + s]).normalize(), d1: F.rest['hand' + s].clone().sub(F.rest['fore' + s]).normalize(),
    }));
    const hip0 = B.hips.userData.p0.clone(), tail = B.hairT;
    // round 19: ws: weight shift when standing (-1 left leg .. 1 right leg); gaze: where the head looks, in glances
    const S = { ph: rnd, spd: 0, move: 0, run: 0, crouch: 0, reach: 0, sit: 0, look: 0, lookP: 0, idle: 0, ws: 0, wsT: 3 + rnd * 5, wsTo: rnd < 0.5 ? -1 : 1, gy: 0, gp: 0, gT: 1 + rnd * 2, gyTo: 0, gpTo: 0 };
    const qFK1 = new THREE.Quaternion(), qFK2 = new THREE.Quaternion(), qFK3 = new THREE.Quaternion();
    const shP = new THREE.Vector3(), tgt = new THREE.Vector3(), elb = new THREE.Vector3(), pole = new THREE.Vector3(), qP = new THREE.Quaternion(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
    const hipP = new THREE.Vector3(), knee = new THREE.Vector3(), ankT = new THREE.Vector3();
    const walkV = 0.8 * height;

    function update(dt, st) {
      st = st || {};
      dt = clamp(dt || 0, 0, 0.1);
      const t = st.t || 0, spdIn = Math.max(0, st.speed || 0);
      S.spd = damp(S.spd, spdIn, 6, dt);
      S.move = damp(S.move, spdIn > 0.05 ? 1 : 0, 5, dt);
      S.run = damp(S.run, sstep(walkV * 1.5, walkV * 2.6, spdIn), 4, dt);
      S.crouch = damp(S.crouch, sat(st.crouch || 0), 4, dt);
      S.reach = damp(S.reach, sat(st.reach || 0), 4, dt);
      // sitting on a chair, a swing or a bench: seatY is how high the seat is, in meters
      S.sit = damp(S.sit, sat(st.sit || 0), 5, dt);
      S.idle = spdIn > 0.05 ? 0 : S.idle + dt;
      const spd = S.spd, run = S.run, cr = S.crouch, rc = S.reach, sit = S.sit;
      const seatH = (st.seatY !== undefined ? st.seatY : 0.42) / height + 0.035;
      const mv = S.move * (1 - cr * 0.85) * (1 - sit);
      // round 19: standing, people shift their weight onto one leg now and then
      const stand = (1 - S.move) * (1 - cr) * (1 - sit) * (1 - rc);
      S.wsT -= dt;
      if (S.wsT <= 0) { S.wsT = 4 + 7 * fract(t * 0.37 + rnd * 9.1); S.wsTo = fract(t * 0.21 + rnd * 3.7) < 0.2 ? 0 : -Math.sign(S.wsTo || 1); }
      S.ws = damp(S.ws, S.wsTo * stand, 1.6, dt);
      const ws = S.ws;
      // stride: cycle length in meters grows with speed (shorter steps when old)
      const L0 = 0.8 * height * clamp(Math.pow(Math.max(spd, 0.15) / walkV, 0.55), 0.55, 2.4) * (1 + run * 0.15) * (1 - 0.14 * old);
      S.ph += (spd / L0) * dt;
      const Lt = L0 / height, duty = lerp(0.6, 0.36, run), w2 = TAU * S.ph;

      // ----- pelvis and spine -----
      const bobW = 0.011 * Math.cos(2 * TAU * (S.ph - duty * 0.5)) * (1 + 0.3 * kidK), bobR = -0.025 * Math.cos(2 * TAU * (S.ph - duty * 0.5));
      const bob = lerp(bobW, bobR, run) * mv;
      const sway = Math.sin(t * 0.55 + rnd * 10) * 0.004 * (1 - S.move);
      // the weight goes over the standing foot at each step
      const shift = 0.011 * Math.cos(TAU * (S.ph - duty * 0.5)) * mv * (1 - run * 0.6);
      const stoop = 0.16 * old;
      const lean = run * 0.14 * mv + cr * 0.5 + rc * 0.16 * (1 - cr * 0.5);
      const crDrop = cr * (P.hipJ - P.knee) * 0.92, crBack = cr * 0.07;
      B.hips.position.set(hip0.x + sway + shift + ws * 0.018, lerp(hip0.y + bob - 0.012 * mv - crDrop - Math.abs(ws) * 0.006, seatH, sit), hip0.z - crBack * (1 - sit));
      B.hips.rotation.set(lean * 0.45 + 0.02 * mv + stoop * 0.25, 0.09 * Math.sin(w2) * mv * (1 - run * 0.4), 0.035 * Math.sin(w2) * mv * (1 - run) - ws * 0.05);
      const breathe = Math.sin(t * 1.5 + rnd * 7) * 0.012;
      B.spine.rotation.set(lean * 0.3 + breathe * 0.4 + stoop * 0.35, -0.06 * Math.sin(w2) * mv, -0.02 * Math.sin(w2) * mv + ws * 0.035);
      B.chest.rotation.set(lean * 0.25 + breathe + stoop * 0.4, -0.1 * Math.sin(w2) * mv, ws * 0.02);

      // ----- legs -----
      for (const lg of legs) {
        const p = fract(S.ph + lg.i * 0.5);
        let dz, dy, fp, toe;
        if (p < duty) {
          const s = p / duty;
          dz = (0.5 - s) * duty * Lt; dy = 0;
          fp = -0.22 * (1 - sstep(0, 0.18, s)) + 0.55 * sstep(0.65, 1, s) * (1 - run * 0.3);
          toe = -0.6 * sstep(0.65, 1, s);
        } else {
          const s = (p - duty) / (1 - duty), e = sstep(0, 1, s);
          dz = (e - 0.5) * duty * Lt;
          dy = Math.sin(PI * s) * lerp(0.035, 0.11, run);
          fp = lerp(0.5, -0.22, sstep(0, 0.85, s));
          toe = -0.3 * (1 - sstep(0, 0.4, s));
        }
        lg.dz = dz / Math.max(1e-3, duty * Lt * 0.5);
        // heel lifted when the foot pitches toe-down (pivot about the ball), toe raised at heel strike
        const ay = dy + Math.max(0, fp) * 0.065 + Math.max(0, -fp) * 0.02;
        fp *= mv; toe *= mv;
        // the relaxed leg (when standing on the other one) rests a little forward and out
        const relax = Math.max(0, -ws * lg.sg);
        const cx = lg.ank.x + lg.sg * cr * 0.02 + lg.sg * relax * 0.012, cy = lg.ank.y + ay * mv + cr * 0.016, cz = lg.ank.z + dz * mv + relax * 0.035;
        ankT.set(lerp(cx, lg.ank.x + lg.sg * 0.015, sit), lerp(cy, lg.ank.y, sit), lerp(cz, lg.ank.z + lg.L1 * 0.9, sit));
        rootPos(lg.thigh, body, hipP);
        rootQuat(lg.thigh.parent, body, qP);
        lg.pole.set(lg.sg * cr * 0.45, 0, 1).normalize();
        ik2(hipP, ankT, lg.L1, lg.L2, lg.pole, knee);
        aimBone(lg.thigh, qP, hipP, knee, lg.d0, qA);
        _v1.subVectors(ankT, knee).normalize().multiplyScalar(lg.L2).add(knee);
        aimBone(lg.shin, qA, knee, _v1, lg.d1, qB);
        orientX(lg.foot, qB, fp + cr * 0.28);
        lg.toe.rotation.set(toe - cr * 0.28, 0, 0);
      }

      // ----- arms -----
      for (const a of arms) {
        const other = legs[1 - a.i];
        const swing = lerp(0.28, 0.75, run) * mv * other.dz * (1 + 0.25 * kidK - 0.35 * old);
        const elbowF = 0.2 + run * 1.25 * mv + Math.max(0, swing) * 0.45 + stoop * 0.3;
        // the torso pitch is cancelled so arms hang vertically; crouching rests the forearms forward over the knees
        a.arm.rotation.set(-swing - lean * 0.95 - stoop * 0.8 - cr * 0.35 - sit * 0.35, 0, a.sg * (0.07 + run * 0.08 * mv + cr * 0.12));
        a.fore.rotation.set(-elbowF - cr * 0.55 - sit * 0.8, 0, 0);
        a.hand.rotation.set(-0.05, 0, a.sg * 0.05);
        a.fing.rotation.set(0, 0, -a.sg * (0.45 + run * 0.4));
      }
      // reach: right arm IK toward a point forward and down, blended over the swing pose
      if (rc > 0.001) {
        const a = arms[1];
        qFK1.copy(a.arm.quaternion); qFK2.copy(a.fore.quaternion); qFK3.copy(a.hand.quaternion);
        rootPos(a.arm, body, shP);
        rootQuat(a.arm.parent, body, qP);
        _v2.set(0.1, -lerp(0.95, 0.75, cr), 0.85).normalize();
        tgt.copy(shP).addScaledVector(_v2, (a.L1 + a.L2) * 0.96);
        pole.set(-0.6, -0.6, -0.5).normalize();
        ik2(shP, tgt, a.L1, a.L2, pole, elb);
        aimBone(a.arm, qP, shP, elb, a.d0, qA);
        _v1.subVectors(tgt, elb).normalize().multiplyScalar(a.L2).add(elb);
        aimBone(a.fore, qA, elb, _v1, a.d1, qB);
        // palm turned down, wrist slightly extended, fingers open
        _q1.setFromAxisAngle(AY, 1.45);
        _q2.setFromAxisAngle(AX, 0.0);
        a.hand.quaternion.copy(_q1).multiply(_q2);
        a.arm.quaternion.copy(qFK1.slerp(a.arm.quaternion, rc));
        a.fore.quaternion.copy(qFK2.slerp(a.fore.quaternion, rc));
        a.hand.quaternion.copy(qFK3.slerp(a.hand.quaternion, rc));
        a.fing.rotation.z *= 1 - rc;
      }

      // ----- head -----
      // round 19: standing still, people glance about: the head turns to a new spot quickly and holds there a while
      const lookOn = sstep(1.5, 3, S.idle) * (1 - rc);
      S.gT -= dt;
      if (S.gT <= 0) {
        S.gT = 1.2 + 3.5 * fract(t * 0.31 + rnd * 5.3);
        const u = fract(t * 0.173 + rnd * 11.1);
        S.gyTo = u < 0.3 ? 0 : (fract(t * 0.29 + rnd * 2.9) - 0.5) * 1.8;
        S.gpTo = (fract(t * 0.41 + rnd * 7.7) - 0.5) * 0.25;
      }
      S.gy = damp(S.gy, S.gyTo * lookOn, 5, dt); S.gp = damp(S.gp, S.gpTo * lookOn, 5, dt);
      S.look = S.gy;
      const down = cr * 0.25 + rc * 0.35 + sit * 0.08;
      const comp = -(lean * 0.45 + lean * 0.3 + lean * 0.25) * 0.85 - stoop * 0.75;
      B.neck.rotation.set((comp + down) * 0.4 - breathe * 0.5 + S.gp * 0.4, S.look * 0.4, -ws * 0.03);
      B.head.rotation.set((comp + down) * 0.6 + S.gp * 0.6 + 0.04 * Math.sin(2 * w2) * mv, S.look * 0.6 + 0.08 * Math.sin(w2) * mv, 0);
      // ponytail swing
      tail.rotation.set(0.15 * mv * Math.sin(2 * w2 + 1) - lean * 0.6, 0, 0.18 * Math.sin(w2) * mv - S.gy * 0.15);
      // blink
      const bp = fract(t / (3.1 + rnd * 2) + rnd), bk = bp * (3.1 + rnd * 2);
      eyePiv.scale.y = bk < 0.14 ? Math.max(0.1, Math.abs(1 - bk / 0.07)) : 1;
    }

    update(0, { t: 0, speed: 0, crouch: 0, reach: 0 });
    return {
      root, height,
      radius: 0.15 * height,
      headHeight: (P.chin + P.ry) * height,
      stride: 0.8 * height,
      update,
      setVisible(v) { root.visible = !!v; },
      // round 19: near people get the detailed body, hair and eyes; far away the simple one (one draw) and, farther,
      // no shadow, which saves draws in a busy town
      // (force: make the detailed body now, for tests and pictures)
      lod(d, force) {
        if (!hiBody && d < NEAR + 8) { const now = performance.now(); if (force || now - hiLast > 40) { hiLast = now; makeHi(); hiBody.visible = hiHair.visible = eyes.visible = false; } }
        const near = d < NEAR && !!hiBody, shadow = d < 34;
        if (near !== this.lodNear) {
          this.lodNear = near;
          if (near) makeHi();
          lo.visible = !near;
          if (hiBody) { hiBody.visible = near; hiHair.visible = near; eyes.visible = near; }
          this.lodShadow = null;
        }
        if (shadow !== this.lodShadow) { this.lodShadow = shadow; lo.castShadow = shadow; if (hiBody) { hiBody.castShadow = shadow; hiHair.castShadow = shadow; } }
      },
      // hold something in the left hand (a pet carrier, a net, a basket, a book); null puts it away
      hold(obj) {
        if (this.held) B.handL.remove(this.held);
        this.held = obj || null;
        if (obj) { obj.scale.setScalar(1 / height); obj.position.set(0, -P.handLen * 0.55, 0); obj.rotation.z = (obj.userData && obj.userData.roll) || 0; obj.traverse((m) => { if (m.isMesh) m.castShadow = true; }); B.handL.add(obj); }
      },
      held: null,
      look: L,
    };
  }

  return { build, randomLook, nameSex, norm };
})();
