/* ============================================================
   Env: procedural 3D scenery kit for Animal Adventures.
   Props, materials, grass, water, sky, clouds, effects and food.
   Units are meters, Y is up, every prop has its base at y = 0.
   Everything is procedural: geometry, canvas textures and shaders.
   ============================================================ */
const Env = (() => {
  const TAU = Math.PI * 2;
  const V3 = THREE.Vector3;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- random numbers and value noise ---------- */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function strSeed(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const PERM = new Uint8Array(512);
  const VAL = new Float32Array(256);
  (() => {
    const r = rng(1337), p = [];
    for (let i = 0; i < 256; i++) { p.push(i); VAL[i] = r() * 2 - 1; }
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  })();
  const lat = (x, y, z) => VAL[PERM[PERM[PERM[x & 255] + (y & 255)] + (z & 255)]];
  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const x0 = lerp(lat(xi, yi, zi), lat(xi + 1, yi, zi), u);
    const x1 = lerp(lat(xi, yi + 1, zi), lat(xi + 1, yi + 1, zi), u);
    const x2 = lerp(lat(xi, yi, zi + 1), lat(xi + 1, yi, zi + 1), u);
    const x3 = lerp(lat(xi, yi + 1, zi + 1), lat(xi + 1, yi + 1, zi + 1), u);
    return lerp(lerp(x0, x1, v), lerp(x2, x3, v), w);
  }
  function fbm(x, y, z, oct = 3) {
    let s = 0, a = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += noise3(x, y, z) * a; n += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 - 7.3; z = z * 2.03 + 3.9; }
    return s / n;
  }

  /* ---------- colors (vertex colors and uniforms are linear) ---------- */
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L = (hex) => [s2l(((hex >> 16) & 255) / 255), s2l(((hex >> 8) & 255) / 255), s2l((hex & 255) / 255)];
  function lcol(hex) { const c = new THREE.Color(), l = L(hex); c.r = l[0]; c.g = l[1]; c.b = l[2]; return c; }
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mulc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

  /* ---------- geometry helpers (everything is merged non-indexed) ---------- */
  const KEEP = { position: 1, normal: 1, uv: 1, color: 1, tint: 1, card: 1, hang: 1, glow: 1 };
  const OPT = { tint: 1, card: 2, hang: 1, glow: 1 };
  function prep(geo) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    for (const k of Object.keys(g.attributes)) if (!KEEP[k]) g.deleteAttribute(k);
    g.clearGroups();
    return g;
  }
  // fn(x, y, z, nx, ny, nz, i) -> [r, g, b] linear
  function paint(geo, fn) {
    const g = prep(geo), p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array;
    const cnt = g.attributes.position.count;
    for (let i = 0; i < cnt; i++) {
      const k = i * 3, col = typeof fn === 'function' ? fn(p[k], p[k + 1], p[k + 2], n[k], n[k + 1], n[k + 2], i) : fn;
      c[k] = col[0]; c[k + 1] = col[1]; c[k + 2] = col[2];
    }
    g.attributes.color.needsUpdate = true;
    return g;
  }
  function setAttr1(geo, name, v) {
    const g = prep(geo), n = g.attributes.position.count;
    g.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n).fill(v), 1));
    return g;
  }
  const setGlow = (geo, v = 1) => setAttr1(geo, 'glow', v);
  function setTint(geo, v) {
    const g = prep(geo), n = g.attributes.position.count;
    g.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(n).fill(v), 1));
    return g;
  }
  function merge(list) {
    const gs = list.filter(Boolean).map(prep);
    let n = 0;
    const opt = {};
    for (const g of gs) { n += g.attributes.position.count; for (const k in OPT) if (g.attributes[k]) opt[k] = OPT[k]; }
    const base = { position: 3, normal: 3, uv: 2, color: 3 };
    const all = Object.assign({}, base, opt), arr = {};
    for (const k in all) arr[k] = new Float32Array(n * all[k]);
    if (opt.tint) arr.tint.fill(0);
    let o = 0;
    for (const g of gs) {
      const c = g.attributes.position.count;
      for (const k in all) if (g.attributes[k]) arr[k].set(g.attributes[k].array.subarray(0, c * all[k]), o * all[k]);
      o += c;
    }
    const out = new THREE.BufferGeometry();
    for (const k in all) out.setAttribute(k, new THREE.BufferAttribute(arr[k], all[k]));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }
  // smooth normals by welding equal positions (works across seams of non-indexed meshes)
  function smoothNormals(geo) {
    const g = prep(geo), p = g.attributes.position.array, cnt = g.attributes.position.count;
    const map = new Map(), ids = new Int32Array(cnt), acc = [];
    for (let i = 0; i < cnt; i++) {
      const k = Math.round(p[i * 3] * 2000) + ',' + Math.round(p[i * 3 + 1] * 2000) + ',' + Math.round(p[i * 3 + 2] * 2000);
      let id = map.get(k);
      if (id === undefined) { id = acc.length / 3; map.set(k, id); acc.push(0, 0, 0); }
      ids[i] = id;
    }
    for (let t = 0; t + 2 < cnt; t += 3) {
      const a = t * 3, b = a + 3, c = a + 6;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (let j = 0; j < 3; j++) { const q = ids[t + j] * 3; acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
    }
    const n = g.attributes.normal.array;
    for (let i = 0; i < cnt; i++) {
      const q = ids[i] * 3, l = Math.hypot(acc[q], acc[q + 1], acc[q + 2]) || 1;
      n[i * 3] = acc[q] / l; n[i * 3 + 1] = acc[q + 1] / l; n[i * 3 + 2] = acc[q + 2] / l;
    }
    g.attributes.normal.needsUpdate = true;
    return g;
  }
  // per-triangle box projection uvs (good for noisy detail textures)
  function boxUV(geo, s) {
    const g = prep(geo), p = g.attributes.position.array, uv = g.attributes.uv.array, cnt = g.attributes.position.count;
    for (let t = 0; t + 2 < cnt; t += 3) {
      const a = t * 3, b = a + 3, c = a + 6;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
      for (let j = 0; j < 3; j++) {
        const k = (t + j) * 3, w = (t + j) * 2;
        if (nx >= ny && nx >= nz) { uv[w] = p[k + 2] * s; uv[w + 1] = p[k + 1] * s; }
        else if (ny >= nz) { uv[w] = p[k] * s; uv[w + 1] = p[k + 2] * s; }
        else { uv[w] = p[k] * s; uv[w + 1] = p[k + 1] * s; }
      }
    }
    g.attributes.uv.needsUpdate = true;
    return g;
  }
  function eachVertex(geo, fn) {
    const g = prep(geo), p = g.attributes.position.array, cnt = g.attributes.position.count, v = new V3();
    for (let i = 0; i < cnt; i++) { v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); fn(v, i); p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z; }
    g.attributes.position.needsUpdate = true;
    return g;
  }
  const mat4 = () => new THREE.Matrix4();
  function place(geo, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
    const m = mat4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new V3(s, s, s) : s);
    geo.applyMatrix4(m);
    return geo;
  }
  // triangle soup builder
  function soup() {
    const P = [], U = [], C = [];
    return {
      tri(a, b, c, ca, cb, cc, ua, ub, uc) {
        P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        ca = ca || [1, 1, 1]; cb = cb || ca; cc = cc || ca;
        C.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
        U.push(ua ? ua[0] : 0, ua ? ua[1] : 0, ub ? ub[0] : 0, ub ? ub[1] : 0, uc ? uc[0] : 0, uc ? uc[1] : 0);
      },
      quad(a, b, c, d, ca, cb, cc, cd, ua, ub, uc, ud) { this.tri(a, b, c, ca, cb, cc, ua, ub, uc); this.tri(a, c, d, ca, cc, cd || ca, ua, uc, ud); },
      geo(smoothN = true) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length), 3));
        if (smoothN) smoothNormals(g); else g.computeVertexNormals();
        return g;
      },
    };
  }
  // smooth path through control points
  function path(pts, n) {
    if (pts.length < 3) { const out = []; for (let i = 0; i <= n; i++) out.push(new V3().lerpVectors(pts[0], pts[1], i / n)); return out; }
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(n);
  }
  /* tube along a polyline.
     rad: number | array | fn(i, t, angle) ; o.radial, o.cap ('end'|'both'), o.uRep, o.vLen, o.color fn(t, angle, pos) */
  function tube(pts, rad, o = {}) {
    const n = pts.length, R = o.radial || 6, S = soup();
    const T = [], Nn = [], B = [];
    for (let i = 0; i < n; i++) T.push(new V3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize());
    const nrm = new V3().crossVectors(T[0], Math.abs(T[0].y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize();
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const ax = new V3().crossVectors(T[i - 1], T[i]), l = ax.length();
        if (l > 1e-6) nrm.applyAxisAngle(ax.divideScalar(l), Math.acos(clamp(T[i - 1].dot(T[i]), -1, 1)));
      }
      Nn.push(nrm.clone());
      B.push(new V3().crossVectors(T[i], nrm).normalize());
    }
    const len = [0];
    for (let i = 1; i < n; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = len[n - 1] || 1, uRep = o.uRep || 1, vLen = o.vLen || 1;
    const ring = [];
    for (let i = 0; i < n; i++) {
      const row = [], t = len[i] / total;
      for (let j = 0; j <= R; j++) {
        const a = (j / R) * TAU + (o.twist || 0) * t;
        const r = typeof rad === 'function' ? rad(i, t, a) : Array.isArray(rad) ? rad[i] : rad;
        const d = new V3().copy(Nn[i]).multiplyScalar(Math.cos(a)).addScaledVector(B[i], Math.sin(a));
        const p = new V3().copy(pts[i]).addScaledVector(d, r);
        row.push({ p, uv: [(j / R) * uRep, len[i] / vLen], c: o.color ? o.color(t, a, p) : [1, 1, 1] });
      }
      ring.push(row);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < R; j++) {
      const a = ring[i][j], b = ring[i + 1][j], c = ring[i + 1][j + 1], d = ring[i][j + 1];
      S.tri(a.p, d.p, b.p, a.c, d.c, b.c, a.uv, d.uv, b.uv);
      S.tri(d.p, c.p, b.p, d.c, c.c, b.c, d.uv, c.uv, b.uv);
    }
    const capCol = o.capColor;
    if (o.cap === 'end' || o.cap === 'both') {
      const last = ring[n - 1], cp = pts[n - 1], cc = capCol || last[0].c;
      for (let j = 0; j < R; j++) S.tri(cp, last[j].p, last[j + 1].p, cc, cc, cc, [0.5, 0.5], [0.5 + 0.5 * Math.cos(j / R * TAU), 0.5 + 0.5 * Math.sin(j / R * TAU)], [0.5 + 0.5 * Math.cos((j + 1) / R * TAU), 0.5 + 0.5 * Math.sin((j + 1) / R * TAU)]);
    }
    if (o.cap === 'both') {
      const first = ring[0], cp = pts[0], cc = capCol || first[0].c;
      for (let j = 0; j < R; j++) S.tri(cp, first[j + 1].p, first[j].p, cc, cc, cc);
    }
    const g = S.geo(o.smooth !== false);
    return g;
  }
  /* displaced icosphere blob (non-indexed, smooth normals) */
  function blobRadius(c, dx, dy, dz) {
    return c.r * (1 + c.amp * fbm(dx * c.fq + c.off, dy * c.fq - c.off * 0.7, dz * c.fq + c.off * 1.3, c.oct));
  }
  function blob(c) {
    // c: {x,y,z,r,sx,sy,sz,detail,amp,fq,off,oct}
    c.sx = c.sx || 1; c.sy = c.sy || 1; c.sz = c.sz || 1; c.amp = c.amp == null ? 0.2 : c.amp; c.fq = c.fq || 1.5; c.off = c.off || 0; c.oct = c.oct || 2;
    const g = prep(new THREE.IcosahedronGeometry(1, c.detail == null ? 1 : c.detail));
    eachVertex(g, (v) => {
      v.normalize();
      const k = blobRadius(c, v.x, v.y, v.z);
      v.set(c.x + v.x * k * c.sx, c.y + v.y * k * c.sy, c.z + v.z * k * c.sz);
    });
    return smoothNormals(g);
  }
  function insideBlob(c, x, y, z, shrink) {
    const lx = (x - c.x) / c.sx, ly = (y - c.y) / c.sy, lz = (z - c.z) / c.sz, d = Math.hypot(lx, ly, lz);
    if (d < 1e-6) return true;
    return d < blobRadius(c, lx / d, ly / d, lz / d) * shrink;
  }
  // drop triangles fully hidden inside other blobs
  function cullHidden(geos, clumps, shrink = 0.95) {
    return geos.map((g, gi) => {
      const p = g.attributes.position.array, cnt = g.attributes.position.count, keep = [];
      for (let t = 0; t + 2 < cnt; t += 3) {
        let hidden = false;
        for (let ci = 0; ci < clumps.length && !hidden; ci++) {
          if (ci === gi) continue;
          const c = clumps[ci];
          if (insideBlob(c, p[t * 3], p[t * 3 + 1], p[t * 3 + 2], shrink) && insideBlob(c, p[t * 3 + 3], p[t * 3 + 4], p[t * 3 + 5], shrink) && insideBlob(c, p[t * 3 + 6], p[t * 3 + 7], p[t * 3 + 8], shrink)) hidden = true;
        }
        if (!hidden) keep.push(t);
      }
      if (keep.length * 3 === cnt) return g;
      const out = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv', 'color', 'card', 'hang', 'glow'].filter((k) => g.attributes[k])) {
        const a = g.attributes[name], s = a.itemSize, arr = new Float32Array(keep.length * 3 * s);
        keep.forEach((t, k) => arr.set(a.array.subarray(t * s, (t + 3) * s), k * 3 * s));
        out.setAttribute(name, new THREE.BufferAttribute(arr, s));
      }
      return out;
    });
  }
  /* foliage crown from clumps: culls hidden faces, bends normals outward from the crown center
     (soft volumetric lighting) and paints a dark-inside, light-on-top gradient. */
  function crown(clumps, o) {
    const ctr = o.center, rad = o.radii, bend = o.bend == null ? 0.55 : o.bend, r = rng(o.seed || 1);
    const geos = cullHidden(clumps.map(blob), clumps, 0.97);
    const tints = clumps.map(() => (r() - 0.5) * 2);
    const out = geos.map((g, gi) => {
      g = prep(g);
      const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, cnt = g.attributes.position.count;
      for (let i = 0; i < cnt; i++) {
        const k = i * 3;
        let dx = (p[k] - ctr.x) / rad.x, dy = (p[k + 1] - ctr.y) / rad.y, dz = (p[k + 2] - ctr.z) / rad.z;
        const rel = Math.hypot(dx, dy, dz) || 1;
        dx /= rel; dy /= rel; dz /= rel;
        let nx = n[k] * (1 - bend) + dx * bend, ny = n[k + 1] * (1 - bend) + dy * bend, nz = n[k + 2] * (1 - bend) + dz * bend;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        n[k] = nx; n[k + 1] = ny; n[k + 2] = nz;
        const up = ny * 0.5 + 0.5;
        const occl = smooth(0.35, 1.0, rel);
        const nz2 = fbm(p[k] * 0.9 + 3.1, p[k + 1] * 0.9, p[k + 2] * 0.9 - 1.7, 2);
        let t = clamp(up * 0.55 + occl * 0.45 + nz2 * 0.18 + tints[gi] * 0.06, 0, 1);
        let col = t < 0.5 ? mixc(o.dark, o.mid, t * 2) : mixc(o.mid, o.light, (t - 0.5) * 2);
        col = mulc(col, 0.55 + 0.45 * occl);
        if (o.extra) col = o.extra(col, p[k], p[k + 1], p[k + 2], nx, ny, nz, gi);
        c[k] = col[0]; c[k + 1] = col[1]; c[k + 2] = col[2];
      }
      g.attributes.normal.needsUpdate = true;
      if (o.cards) {
        g.attributes.uv.array.fill(0.5);
        const cc = g.attributes.color.array;
        for (let i = 0; i < cc.length; i++) cc[i] *= o.coreK || CORE_K;
        return g;
      }
      return boxUV(g, o.uvScale || 0.7);
    });
    // (round 19: the core's vertex count, so a far version can draw the core and only some of the cards)
    let coreN = 0;
    for (const g of out) coreN += g.attributes.position.count;
    if (o.cards) out.push(cards(out, Object.assign({ ck: o.coreK }, o.cards), r));
    const g = merge(out);
    if (o.cards) g.userData.coreN = coreN;
    return g;
  }
  // round 19: the solid core under the leaf cards is the deep shade inside a crown (it was lighter, and showed as
  // smooth green balls between the cards); the cards keep their brightness
  const CORE_K = 0.56;
  /* round 19: the far version of a tree (past TREE_LOD_D): the same wood and core, and only some of the leaf cards
     (a view of the same buffers, so it costs no memory), casting no shadow (only near trees do anyway) */
  const TREE_LOD_D = 48;
  function treeLod(parts, frac = 0.5) {
    return {
      parts: parts.map((pt) => {
        const g = pt.geometry;
        if (g.userData.coreN == null) return Object.assign({}, pt, { castShadow: false });
        const geo = new THREE.BufferGeometry();
        for (const k in g.attributes) geo.setAttribute(k, g.attributes[k]);
        const cardsN = g.attributes.position.count - g.userData.coreN;
        geo.setDrawRange(0, g.userData.coreN + Math.floor(cardsN / 6 * frac) * 6);
        return Object.assign({}, pt, { geometry: geo, castShadow: false });
      }),
    };
  }
  /* billboard leaf cards scattered over the crown surface. Every corner of a card sits at the card center;
     the vertex shader spreads the corners in view space using the 'card' attribute (so the card always faces
     the camera, or the light in the shadow pass). */
  function cards(geos, o, r) {
    // area-weighted random points on the core surface
    const tris = [];
    let total = 0;
    for (const g of geos) {
      const p = g.attributes.position.array;
      for (let t = 0; t + 2 < g.attributes.position.count; t += 3) {
        const k = t * 3;
        const ux = p[k + 3] - p[k], uy = p[k + 4] - p[k + 1], uz = p[k + 5] - p[k + 2];
        const vx = p[k + 6] - p[k], vy = p[k + 7] - p[k + 1], vz = p[k + 8] - p[k + 2];
        const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        total += area;
        tris.push([g, t, total]);
      }
    }
    const sites = [];
    for (let s = 0; s < o.count && tris.length; s++) {
      const x = r() * total;
      let lo = 0, hi = tris.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid][2] < x) lo = mid + 1; else hi = mid; }
      const [g, t] = tris[lo];
      let b1 = r(), b2 = r();
      if (b1 + b2 > 1) { b1 = 1 - b1; b2 = 1 - b2; }
      const b0 = 1 - b1 - b2, q = [];
      for (const name of ['position', 'normal', 'color']) {
        const a = g.attributes[name].array, k = t * 3;
        for (let c = 0; c < 3; c++) q.push(a[k + c] * b0 + a[k + 3 + c] * b1 + a[k + 6 + c] * b2);
      }
      const nl = Math.hypot(q[3], q[4], q[5]) || 1;
      q[3] /= nl; q[4] /= nl; q[5] /= nl;
      sites.push(q);
    }
    const cnt = Math.min(o.count, sites.length), V = cnt * 6;
    const P = new Float32Array(V * 3), N = new Float32Array(V * 3), Cc = new Float32Array(V * 3), U = new Float32Array(V * 2), K = new Float32Array(V * 2);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (let s = 0; s < cnt; s++) {
      const q = sites[s], size = o.size * (0.75 + r() * 0.5), ang = r() * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
      const push = (o.push == null ? 0.18 : o.push) * size * (0.3 + r() * 1.6);   // round 11: ragged crowns
      const br = (0.9 + r() * 0.3 + Math.max(0, q[4]) * 0.15) / (o.ck || CORE_K);
      for (let k = 0; k < 6; k++) {
        const v = s * 6 + k, cx = corners[k][0], cy = corners[k][1];
        P[v * 3] = q[0] + q[3] * push; P[v * 3 + 1] = q[1] + q[4] * push; P[v * 3 + 2] = q[2] + q[5] * push;
        N[v * 3] = q[3]; N[v * 3 + 1] = q[4]; N[v * 3 + 2] = q[5];
        Cc[v * 3] = q[6] * br; Cc[v * 3 + 1] = q[7] * br; Cc[v * 3 + 2] = q[8] * br;
        U[v * 2] = cx * 0.5 + 0.5; U[v * 2 + 1] = cy * 0.5 + 0.5;
        K[v * 2] = (cx * ca - cy * sa) * size * 0.5; K[v * 2 + 1] = (cx * sa + cy * ca) * size * 0.5;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('card', new THREE.BufferAttribute(K, 2));
    return g;
  }
  /* cards from explicit sites: [{ p: Vector3, n: Vector3, c: [r,g,b], s: size }] */
  function cardGeo(list, r) {
    const V = list.length * 6;
    const P = new Float32Array(V * 3), N = new Float32Array(V * 3), Cc = new Float32Array(V * 3), U = new Float32Array(V * 2), K = new Float32Array(V * 2);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    list.forEach((q, s) => {
      const ang = r() * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
      for (let k = 0; k < 6; k++) {
        const v = s * 6 + k, cx = corners[k][0], cy = corners[k][1];
        P[v * 3] = q.p.x; P[v * 3 + 1] = q.p.y; P[v * 3 + 2] = q.p.z;
        N[v * 3] = q.n.x; N[v * 3 + 1] = q.n.y; N[v * 3 + 2] = q.n.z;
        Cc[v * 3] = q.c[0]; Cc[v * 3 + 1] = q.c[1]; Cc[v * 3 + 2] = q.c[2];
        U[v * 2] = cx * 0.5 + 0.5; U[v * 2 + 1] = cy * 0.5 + 0.5;
        K[v * 2] = (cx * ca - cy * sa) * q.s * 0.5; K[v * 2 + 1] = (cx * sa + cy * ca) * q.s * 0.5;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('card', new THREE.BufferAttribute(K, 2));
    return g;
  }

  /* ---------- small cached canvas textures ---------- */
  const texCache = {};
  function canvasTex(key, w, h, draw, o = {}) {
    if (texCache[key]) return texCache[key];
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    draw(c, w, h, rng(strSeed(key)));
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.encoding = o.srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    t.anisotropy = 4;
    texCache[key] = t;
    return t;
  }
  // draw fn at x,y and at its wrapped copies so the tile repeats seamlessly
  function wrapDraw(w, h, x, y, m, fn) {
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const X = x + ox, Y = y + oy;
      if (X > -m && X < w + m && Y > -m && Y < h + m) fn(X, Y);
    }
  }
  const gray = (v, a = 1) => { const g = Math.round(clamp(v, 0, 1) * 255); return `rgba(${g},${g},${g},${a})`; };

  // grayscale detail maps (linear, multiply vertex colors; values stay near 1)
  const TX = {
    // leaf cluster with alpha for billboard cards (center always opaque for the core blobs)
    // round 11: a more realistic leaf cluster: 256 px, many smaller leaves of a few sizes, each lit from above with a
    // darker half across its midrib and a lighter edge, overlapping in depth (back ones darker), with gaps toward the
    // rim so the crown's outline breaks up (center always opaque for the core blobs)
    cluster: () => canvasTex('cluster2', 256, 256, (c, w, h, r) => {
      c.clearRect(0, 0, w, h);
      const leaf = (x, y, len, wid, a, v) => {
        c.save(); c.translate(x, y); c.rotate(a);
        c.beginPath(); c.moveTo(0, 0);
        c.bezierCurveTo(len * 0.2, -wid * 1.05, len * 0.7, -wid * 0.95, len, 0);
        c.bezierCurveTo(len * 0.7, wid * 0.95, len * 0.2, wid * 1.05, 0, 0);
        const g = c.createLinearGradient(0, -wid, 0, wid);
        g.addColorStop(0, gray(v * 1.02)); g.addColorStop(0.48, gray(v * 0.9)); g.addColorStop(0.52, gray(v * 0.74)); g.addColorStop(1, gray(v * 0.62));
        c.fillStyle = g; c.fill();
        c.strokeStyle = gray(v * 0.55, 0.5); c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(len * 0.04, 0); c.lineTo(len * 0.92, 0); c.stroke();
        for (let k = 1; k < 4; k++) { const t = k / 4; c.beginPath(); c.moveTo(len * t, 0); c.lineTo(len * (t + 0.12), -wid * 0.7); c.moveTo(len * t, 0); c.lineTo(len * (t + 0.12), wid * 0.7); c.stroke(); }
        c.restore();
      };
      // back to front: deeper leaves first and darker
      for (let i = 0; i < 230; i++) {
        const depth = i / 230, a = r() * TAU, d = Math.pow(r(), 0.6) * 104;
        if (d > 80 && r() < 0.45) continue;   // ragged rim
        const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
        const ang = r() * TAU, len = 16 + r() * 16, v = 0.42 + depth * 0.4 + r() * 0.16;
        leaf(x - Math.cos(ang) * len * 0.5, y - Math.sin(ang) * len * 0.5, len, len * (0.22 + r() * 0.1), ang, Math.min(1, v));
      }
      // a few twig bits showing between the leaves
      c.strokeStyle = gray(0.35); c.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) { const a = r() * TAU; c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + Math.cos(a) * 60, h / 2 + Math.sin(a) * 60); c.stroke(); }
      c.beginPath(); c.arc(w / 2, h / 2, 18, 0, TAU); c.fillStyle = gray(0.55); c.fill();
    }, { clamp: true }),
    // conifer spray card: twigs radiating from the center with short needles, alpha cut
    spray: () => canvasTex('spray', 128, 128, (c, w, h, r) => {
      c.clearRect(0, 0, w, h);
      c.lineCap = 'round';
      const twigs = 11;
      for (let i = 0; i < twigs; i++) {
        const a = (i / twigs) * TAU + r() * 0.5, len = 38 + r() * 20;
        const bend = (r() - 0.5) * 0.5;
        let x = w / 2, y = h / 2;
        const steps = 12;
        for (let k = 0; k < steps; k++) {
          const t = k / steps, aa = a + bend * t;
          const nx = x + Math.cos(aa) * len / steps, ny = y + Math.sin(aa) * len / steps;
          const nl = 11 * (1 - t * 0.5);
          for (const sd of [-1, 1]) {
            const na = aa + sd * (0.9 + r() * 0.3);
            c.strokeStyle = gray(0.62 + r() * 0.38);
            c.lineWidth = 2;
            c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(na) * nl, y + Math.sin(na) * nl); c.stroke();
          }
          c.strokeStyle = gray(0.5); c.lineWidth = 2;
          c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke();
          x = nx; y = ny;
        }
      }
      c.beginPath(); c.arc(w / 2, h / 2, 9, 0, TAU); c.fillStyle = gray(0.5); c.fill();
    }, { clamp: true }),
    // fluffy blossom card for the pastel sky trees: overlapping soft round puffs, alpha cut
    fluff: () => canvasTex('fluff', 128, 128, (c, w, h, r) => {
      c.clearRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 40, rr = 7 + r() * 9 * (1 - d / 60);
        const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
        const g = c.createRadialGradient(x - rr * 0.3, y - rr * 0.3, rr * 0.1, x, y, rr);
        const v = 0.78 + r() * 0.22;
        g.addColorStop(0, gray(Math.min(1, v + 0.15))); g.addColorStop(0.7, gray(v)); g.addColorStop(1, gray(v * 0.75));
        c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill();
      }
      // the crown core samples the card center: keep it opaque
      c.beginPath(); c.arc(w / 2, h / 2, 12, 0, TAU); c.fillStyle = gray(0.85); c.fill();
    }, { clamp: true }),
    // round 19: real bark (it was a few soft streaks): deep vertical furrows that wander, split and join, with
    // ridges between them broken into blocks by cross cracks, the left side of each ridge lit and the furrow in
    // shade, fine grain and a few pale lichen spots. The same picture is the bark's bump map (dark = deep), so the
    // ridges stand out in relief in the light. Tiles both ways.
    bark: () => canvasTex('bark19', 128, 256, (c, w, h, r) => {
      c.fillStyle = gray(0.8); c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) { c.fillStyle = gray(0.62 + r() * 0.36, 0.5); c.fillRect(r() * w, r() * h, 1 + r() * 2, 2 + r() * 5); }
      c.lineCap = 'round'; c.lineJoin = 'round';
      const nf = 8, furrows = [];
      for (let k = 0; k < nf; k++) {
        const x0 = (k + r() * 0.5) * (w / nf), a1 = 2 + r() * 3, a2 = 1 + r() * 2, p1 = r() * TAU, p2 = r() * TAU, f1 = 1 + Math.floor(r() * 2), f2 = 3 + Math.floor(r() * 3);
        const pts = [];
        for (let y = -8; y <= h + 8; y += 8) pts.push([x0 + Math.sin(y / h * TAU * f1 + p1) * a1 + Math.sin(y / h * TAU * f2 + p2) * a2, y]);
        furrows.push(pts);
      }
      const stroke = (pts, col, wd, dx) => {
        for (const ox of [-w, 0, w]) { c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x + ox + dx, y) : c.moveTo(x + ox + dx, y))); c.stroke(); }
      };
      // the ridge faces: lit on the left of each furrow's far side, shaded into the furrow
      for (const pts of furrows) { stroke(pts, gray(1, 0.35), 7, 5); stroke(pts, gray(0.5, 0.45), 9, -1); }
      // furrows: a dark core, wider in places
      for (const pts of furrows) { stroke(pts, gray(0.32, 0.9), 3.2, 0); stroke(pts.filter((_, i) => i % 3 !== 1), gray(0.2, 0.7), 1.6, 0.5); }
      // cross cracks breaking the ridges into blocks, and joins between neighboring furrows
      for (let i = 0; i < 60; i++) {
        const k = Math.floor(r() * nf), pts = furrows[k], nx = furrows[(k + 1) % nf], j = 1 + Math.floor(r() * (pts.length - 2));
        const [x1, y1] = pts[j], x2 = nx[j][0] + (k + 1 === nf ? w : 0), y2 = y1 + (r() - 0.5) * 10;
        const diag = r() < 0.25;
        wrapDraw(w, h, x1, y1, 40, (X, Y) => {
          c.strokeStyle = gray(0.3, 0.8); c.lineWidth = diag ? 2.4 : 1.3; c.beginPath(); c.moveTo(X, Y);
          if (diag) c.lineTo(X + (x2 - x1), Y + 14 + r() * 10); else c.lineTo(X + (x2 - x1) * (0.4 + r() * 0.6), Y + (y2 - y1));
          c.stroke();
          c.strokeStyle = gray(1, 0.25); c.lineWidth = 1; c.beginPath(); c.moveTo(X + 1, Y - 1.5); c.lineTo(X + (x2 - x1) * 0.6, Y - 1.5 + (y2 - y1) * 0.6); c.stroke();
        });
      }
      // pale lichen and a little moss
      for (let i = 0; i < 18; i++) {
        const x = r() * w, y = r() * h, rr = 2 + r() * 5;
        wrapDraw(w, h, x, y, 12, (X, Y) => { for (let k = 0; k < 5; k++) { c.fillStyle = gray(0.97, 0.35); c.beginPath(); c.arc(X + (r() - 0.5) * rr * 2, Y + (r() - 0.5) * rr * 2, rr * (0.3 + r() * 0.5), 0, TAU); c.fill(); } });
      }
    }),
    palm: () => canvasTex('palmbark', 32, 64, (c, w, h, r) => {
      c.fillStyle = gray(0.92); c.fillRect(0, 0, w, h);
      // one ring band per 32 px: dark groove at the bottom, lighter overlapping scale above
      for (let k = 0; k < 2; k++) {
        const y0 = k * 32;
        const g = c.createLinearGradient(0, y0, 0, y0 + 32);
        g.addColorStop(0, gray(0.6)); g.addColorStop(0.18, gray(0.98)); g.addColorStop(0.75, gray(0.86)); g.addColorStop(1, gray(0.68));
        c.fillStyle = g; c.fillRect(0, y0, w, 32);
      }
      for (let i = 0; i < 50; i++) { c.fillStyle = gray(0.7 + r() * 0.3, 0.5); c.fillRect(r() * w, r() * h, 1, 3 + r() * 6); }
    }),
    rock: () => canvasTex('rock', 128, 128, (c, w, h, r) => {
      c.fillStyle = gray(0.88); c.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) { c.fillStyle = gray(0.65 + r() * 0.37, 0.55); const s = 1 + r() * 2.5; wrapDraw(w, h, r() * w, r() * h, 4, (X, Y) => c.fillRect(X, Y, s, s)); }
      c.lineWidth = 1;
      for (let i = 0; i < 10; i++) {
        let x = r() * w, y = r() * h; c.strokeStyle = gray(0.55, 0.5); c.beginPath(); c.moveTo(x, y);
        for (let j = 0; j < 6; j++) { x += (r() - 0.5) * 22; y += (r() - 0.5) * 22; c.lineTo(x, y); }
        c.stroke();
      }
    }),
    wood: () => canvasTex('wood', 64, 64, (c, w, h, r) => {
      c.fillStyle = gray(0.9); c.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        const y = r() * h; c.strokeStyle = gray(0.62 + r() * 0.25, 0.6); c.lineWidth = 0.6 + r();
        c.beginPath(); c.moveTo(0, y);
        for (let x = 0; x <= w; x += 8) c.lineTo(x, y + Math.sin(x * 0.1 + i) * 1.2);
        c.stroke();
      }
    }),
    straw: () => canvasTex('straw', 128, 128, (c, w, h, r) => {
      c.fillStyle = gray(0.85); c.fillRect(0, 0, w, h);
      c.lineCap = 'round';
      for (let i = 0; i < 700; i++) {
        const x = r() * w, y = r() * h, l = 8 + r() * 20, a = (r() - 0.5) * 0.5;
        c.strokeStyle = r() < 0.5 ? gray(0.58 + r() * 0.15, 0.7) : gray(1, 0.7); c.lineWidth = 0.8 + r() * 0.8;
        wrapDraw(w, h, x, y, 30, (X, Y) => { c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); c.stroke(); });
      }
    }),
    soil: () => canvasTex('soil', 128, 128, (c, w, h, r) => {
      c.fillStyle = gray(0.85); c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) { c.fillStyle = r() < 0.5 ? gray(0.55 + r() * 0.2, 0.7) : gray(0.95 + r() * 0.05, 0.6); const s = 1 + r() * 3; wrapDraw(w, h, r() * w, r() * h, 4, (X, Y) => c.fillRect(X, Y, s, s * 0.8)); }
    }),
    boards: () => canvasTex('boards', 128, 128, (c, w, h, r) => {
      // vertical barn boards, 8 per tile, with battens, knots and grain
      c.fillStyle = gray(0.92); c.fillRect(0, 0, w, h);
      const bw = w / 8;
      for (let b = 0; b < 8; b++) {
        c.fillStyle = gray(0.84 + r() * 0.14); c.fillRect(b * bw, 0, bw, h);
        for (let i = 0; i < 6; i++) { c.fillStyle = gray(0.7 + r() * 0.2, 0.35); c.fillRect(b * bw + r() * bw, 0, 1, h); }
        c.fillStyle = gray(0.45); c.fillRect(b * bw, 0, 1.5, h);
        c.fillStyle = gray(1, 0.5); c.fillRect(b * bw + 1.5, 0, 1, h);
        if (r() < 0.4) { c.fillStyle = gray(0.55, 0.7); c.beginPath(); c.ellipse(b * bw + bw * 0.5, r() * h, 1.6, 2.6, 0, 0, TAU); c.fill(); }
      }
      for (let i = 0; i < 300; i++) { c.fillStyle = gray(0.6 + r() * 0.3, 0.25); c.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 3); }
    }),
    shingle: () => canvasTex('shingle', 128, 128, (c, w, h, r) => {
      c.fillStyle = gray(0.85); c.fillRect(0, 0, w, h);
      const rows = 8, rh = h / rows;
      for (let y = 0; y < rows; y++) {
        let x = (y % 2) * 7 - 8;
        while (x < w) {
          const sw = 10 + r() * 10;
          c.fillStyle = gray(0.74 + r() * 0.24); c.fillRect(x, y * rh, sw - 1.2, rh);
          c.fillStyle = gray(0.5, 0.8); c.fillRect(x + sw - 1.2, y * rh, 1.2, rh);
          x += sw;
        }
        const g = c.createLinearGradient(0, y * rh, 0, (y + 1) * rh);
        g.addColorStop(0, 'rgba(0,0,0,0.0)'); g.addColorStop(0.8, 'rgba(0,0,0,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0.42)');
        c.fillStyle = g; c.fillRect(0, y * rh, w, rh);
      }
    }),
    stone: () => canvasTex('stone', 128, 64, (c, w, h, r) => {
      // fieldstone foundation: rounded stones with dark mortar
      // round 19: flatter, more irregular split stones of mixed tones (not shiny pebbles), lichen and grime specks
      c.fillStyle = gray(0.5); c.fillRect(0, 0, w, h);
      for (let row = 0; row < 4; row++) {
        let x = -r() * 20;
        while (x < w + 10) {
          const sw = 12 + r() * 22, sh = 11 + r() * 5, cx = x + sw / 2, cy = row * 16 + 8 + (r() - 0.5) * 3, tone = 0.66 + r() * 0.3, rot = (r() - 0.5) * 0.25;
          const pts = []; for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + r() * 0.5; pts.push([Math.cos(a) * (sw / 2 - 1.2) * (0.85 + r() * 0.15), Math.sin(a) * (sh / 2 - 1) * (0.8 + r() * 0.2)]); }
          wrapDraw(w, h, cx, cy, 30, (X, Y) => {
            c.save(); c.translate(X, Y); c.rotate(rot);
            c.beginPath(); pts.forEach(([px, py], k) => (k ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath();
            c.fillStyle = gray(tone); c.fill();
            const g = c.createLinearGradient(0, -sh / 2, 0, sh / 2); g.addColorStop(0, gray(1, 0.06)); g.addColorStop(1, gray(0, 0.12));
            c.fillStyle = g; c.fill();
            c.restore();
          });
          x += sw;
        }
      }
      for (let i = 0; i < 260; i++) { c.fillStyle = r() < 0.5 ? gray(0.4, 0.25) : gray(0.95, 0.2); c.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r()); }
    }),
  };

  /* ---------- shared wind (props foliage + grass) ---------- */
  const windU = { time: { value: 0 }, wind: { value: 1 } };
  const GLSL_BASE = `
vec3 envBase() {
  vec4 b = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
  b = instanceMatrix * b;
  #endif
  return (modelMatrix * b).xyz;
}`;

  /* ---------- shared season and night state ---------- */
  const autumnU = { value: 0 };   // 0 summer .. 1 full autumn colors
  const nightU = { value: 0 };    // 0 day .. 1 night: warm window, lantern and fire glow

  /* ---------- material factory ----------
     o: { map, color, side, std (MeshStandardMaterial), basic (MeshBasicMaterial), roughness, metalness, emissive,
          sway (meters of crown sway per meter of height), flutter, tinted (instanceColor only where tint = 1),
          cards (camera facing leaf cards), hang (hanging strands: 'hang' attribute 0 at the top .. 1 at the tip),
          fall: { a, b, c, k, br } (autumn palette: three linear colors, strength, brightness),
          glow: 'night' | 'day' | 'fire' | 'flicker' (emissive scaled by the 'glow' attribute and the night state),
          transparent, blending, depthWrite, alphaTest }
     Materials whose shader code is the same share one GL program (the cache key is the code signature);
     per-material values such as the autumn palette live in their own uniforms. */
  const matCache = {};
  const sigOf = (o, two) => ['s', o.std ? 1 : 0, o.basic ? 1 : 0, o.sway || 0, o.flutter || 0, o.tinted ? 1 : 0, o.cards ? 1 : 0, o.hang ? 1 : 0, o.fall ? 1 : 0, o.glow || '', two ? 1 : 0].join('|');
  function mat(key, o = {}) {
    if (matCache[key]) return matCache[key];
    const p = { vertexColors: true, fog: o.fog !== false };
    if (o.map) p.map = o.map;
    if (o.side) p.side = o.side;
    if (o.color) p.color = lcol(o.color);
    let m;
    if (o.basic) m = new THREE.MeshBasicMaterial(p);
    else {
      if (o.emissive) p.emissive = lcol(o.emissive);
      if (o.std) m = new THREE.MeshStandardMaterial(Object.assign(p, { roughness: o.roughness == null ? 0.8 : o.roughness, metalness: o.metalness || 0 }));
      else m = new THREE.MeshLambertMaterial(p);
    }
    if (o.alphaTest) m.alphaTest = o.alphaTest;
    if (o.transparent) m.transparent = true;
    if (o.blending) m.blending = o.blending;
    if (o.depthWrite === false) m.depthWrite = false;
    // round 19 (o.bump): the color map is also the bump map (bark: the dark furrows lie deeper than the ridges)
    if (o.bump && o.map && !o.basic) { m.bumpMap = o.map; m.bumpScale = o.bump; }
    const vtx = o.sway || o.tinted || o.cards || o.hang || o.fall || o.glow, two = o.side === THREE.DoubleSide && !o.basic;
    const lit = o.cards && !o.basic && !o.std && !o.plainCards;   // (round 19: plainCards, the Sky Lands' pastel puff trees, keep their old look)
    if (vtx || two) {
      const sig = sigOf(o, two);
      m.onBeforeCompile = (sh) => { if (vtx) patchVertex(sh, o); if (o.glow) patchGlow(sh, o); if (two) noFlip(sh); if (lit) translucent(sh); if (o.keepGreen) keepGreen(sh); };
      m.customProgramCacheKey = () => 'envmat-' + sig + (o.keepGreen ? '|kg' : '') + (o.plainCards ? '|pc' : '');
    }
    matCache[key] = m;
    return m;
  }
  /* round 19: leaves let the sun through. Seen against the sun, leaf cards glow a warm yellow green, more the
     brighter (outer) ones, the way a real tree's crown lights up at its edges when the sun is behind it. */
  function translucent(sh) {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  {
    float envBack = pow(max(dot(-geometry.viewDir, directionalLights[0].direction), 0.0), 8.0);
    float envOut = smoothstep(0.03, 0.16, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
    reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(0.95, 1.0, 0.5) * envBack * envOut * 0.4 * (1.0 - vEnvCore);
    // the solid core is the deep shade inside the crown: little direct sun reaches it
    reflectedLight.directDiffuse *= 1.0 - vEnvCore * 0.35;
  }
  #endif`).replace('void main() {', 'varying float vEnvCore;\nvoid main() {');
  }
  /* round 19 (o.keepGreen): only the gray parts of the picture take the vertex color (the petals of the flower bed
     cards); the colored parts (the green leaves drawn with them) keep their own color */
  function keepGreen(sh) {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
  #if defined( USE_COLOR ) && defined( USE_MAP )
  {
    vec3 tx = diffuseColor.rgb;
    float envSat = (max(tx.r, max(tx.g, tx.b)) - min(tx.r, min(tx.g, tx.b))) / max(max(tx.r, max(tx.g, tx.b)), 1e-3);
    diffuseColor.rgb *= mix(vColor, vec3(1.0), smoothstep(0.22, 0.4, envSat));
  }
  #else
  #include <color_fragment>
  #endif`);
  }
  /* depth material for shadows of alpha cut foliage (mesh.customDepthMaterial) */
  function depthMat(key, o) {
    const k = 'depth:' + key;
    if (matCache[k]) return matCache[k];
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: o.map, alphaTest: o.alphaTest || 0.5 });
    const od = Object.assign({}, o, { fall: null, tinted: false, glow: null });
    const sig = sigOf(od, false);
    m.onBeforeCompile = (sh) => patchVertex(sh, od);
    m.customProgramCacheKey = () => 'envdepth-' + sig;
    matCache[k] = m;
    return m;
  }
  /* double sided foliage: keep the (upward bent) normal on back faces instead of flipping it,
     so thin leaves and blades never turn black when seen from behind */
  function noFlip(sh) {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  #if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
    normal = normalize( vNormal );
    geometryNormal = normal;
  #endif`)
      // round 19: the back of a thin leaf (whose normal now faces away from the eye) must not shine: a glossy
      // material gave it a white glare against the sun (the leafy foods: lettuce, grass, carrot tops, twigs)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  #ifdef DOUBLE_SIDED
    if ( ! gl_FrontFacing ) roughnessFactor = 1.0;
  #endif`);
  }
  const GLSL_HASH = `
float envHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;
  function patchVertex(sh, o) {
    const sway = o.sway || 0, flutter = o.flutter || 0;
    sh.uniforms.envTime = windU.time;
    sh.uniforms.envWind = windU.wind;
    let pre = 'uniform float envTime;\nuniform float envWind;\n' + GLSL_BASE + GLSL_HASH + '\n';
    if (o.tinted) pre += 'attribute float tint;\n';
    if (o.cards) pre += 'attribute vec2 card;\n';
    if (o.hang) pre += 'attribute float hang;\n';
    if (o.fall) {
      sh.uniforms.envAutumn = autumnU;
      sh.uniforms.envFallA = { value: lcolArr(o.fall.a) };
      sh.uniforms.envFallB = { value: lcolArr(o.fall.b) };
      sh.uniforms.envFallC = { value: lcolArr(o.fall.c) };
      sh.uniforms.envFallK = { value: new THREE.Vector2(o.fall.k == null ? 1 : o.fall.k, o.fall.br == null ? 1 : o.fall.br) };
      pre += 'uniform float envAutumn;\nuniform vec3 envFallA, envFallB, envFallC;\nuniform vec2 envFallK;\n';
    }
    if (o.glow) {
      sh.uniforms.envNight = nightU;
      pre += 'uniform float envNight;\nattribute float glow;\nvarying float vEnvGlow;\n';
    }
    sh.vertexShader = sh.vertexShader.replace('void main() {', pre + 'void main() {');
    if (o.tinted) {
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `
  vColor = vec3(1.0);
  #ifdef USE_COLOR
  vColor *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(1.0), instanceColor, tint);
  #endif`);
    }
    if (o.fall) {
      // autumn: each tree (hashed by its world position) turns at its own pace and picks its own hue;
      // leaf cards turn one by one (patches of green and color, never a muddy average); green shading is kept as brightness
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
  {
    vec3 fb = envBase();
    float h1 = envHash(floor(fb.xz * 0.73) + 0.5);
    float h2 = envHash(floor(fb.xz * 0.73) + 17.3);
    float pv = fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float pv2 = sin(position.x * 1.3 + position.y * 0.9) * sin(position.z * 1.1 - position.y * 0.7) * 0.5 + 0.5;
    float stage = envAutumn * 1.3 - h2 * 0.3;
    float amt = smoothstep(pv * 0.8 - 0.05, pv * 0.8 + 0.15, stage) * envFallK.x;
    float sel = clamp(h1 + (pv2 - 0.5) * 0.35, 0.0, 1.0);
    vec3 fall = sel < 0.5 ? mix(envFallA, envFallB, sel * 2.0) : mix(envFallB, envFallC, sel * 2.0 - 1.0);
    float lum = dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vColor.rgb = mix(vColor.rgb, fall * clamp(lum * 4.2 * envFallK.y, 0.04, 1.5), amt);
  }`);
    }
    if (sway || o.hang || o.glow === 'fire') {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `
  vec3 transformed = vec3(position);
  {
    vec3 wb = envBase();
    float h = max(position.y, 0.0);
    float ph = dot(wb.xz, vec2(0.071, 0.053));
    float g = 0.6 + 0.4 * sin(envTime * 0.35 + wb.x * 0.04 + wb.z * 0.03);
    float s = (sin(envTime * 0.9 + ph) * 0.7 + sin(envTime * 1.7 + ph * 1.7) * 0.3) * g;
    vec2 sw = vec2(s, s * 0.6) * h * h * ${(sway * 0.1).toFixed(5)} * envWind;
    float fl = sin(envTime * 5.0 + position.x * 3.1 + position.z * 2.7 + ph * 9.0) * ${flutter.toFixed(4)} * envWind * min(h, 1.0);
    transformed.xz += sw + vec2(fl, -fl * 0.7);
    transformed.y += fl * 0.6;
    ${o.hang ? `// hanging strands swing from where they hang
    float hg = hang * hang;
    transformed.xz += vec2(sin(envTime * 1.25 + ph * 5.0 + position.x * 0.6), cos(envTime * 1.05 + ph * 4.0 + position.z * 0.6)) * vec2(0.42, 0.3) * hg * envWind * (0.55 + 0.45 * g);` : ''}
    ${o.glow === 'fire' ? `// flames lick upward and sway
    float fy = max(position.y - ${(o.fireBase || 0).toFixed(3)}, 0.0);
    transformed.x += sin(envTime * 9.0 + position.y * 18.0 + position.z * 7.0) * 0.035 * fy * 3.0;
    transformed.z += cos(envTime * 8.0 + position.y * 15.0 + position.x * 9.0) * 0.03 * fy * 3.0;
    transformed.y = ${(o.fireBase || 0).toFixed(3)} + fy * (0.85 + 0.25 * sin(envTime * 12.0 + position.x * 20.0));` : ''}
  }`);
    }
    if (o.cards) {
      // (round 19: vEnvCore is 1 on the solid core under the cards, for the leaves' lighting in translucent())
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vEnvCore;\nvoid main() {\n  vEnvCore = (card.x == 0.0 && card.y == 0.0) ? 1.0 : 0.0;');
      // spread the card corners in view space so each leaf card faces the camera (or the sun in the shadow pass)
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
  vec4 mvPosition = vec4(transformed, 1.0);
  float cardScale = length(modelMatrix[0].xyz);
  #ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  cardScale *= length(instanceMatrix[0].xyz);
  #endif
  mvPosition = modelViewMatrix * mvPosition;
  mvPosition.xy += card * cardScale;
  gl_Position = projectionMatrix * mvPosition;`);
    }
    if (o.glow) {
      const flick = `(0.8 + 0.2 * sin(envTime * 11.0 + gph * 13.0) * sin(envTime * 6.7 + gph * 7.0 + 1.3) + 0.06 * sin(envTime * 23.0 + gph))`;
      const k = o.glow === 'day' ? 'mix(1.0, 0.07, envNight)'
        : o.glow === 'fire' ? `mix(0.8, 1.15, envNight) * ${flick}`
        : o.glow === 'flicker' ? `envNight * ${flick}` : 'envNight';
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
  {
    vec3 gb = envBase();
    float gph = gb.x * 1.7 + gb.z * 2.3;
    vEnvGlow = glow * ${k};
  }`);
    }
  }
  function patchGlow(sh, o) {
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vEnvGlow;\nvoid main() {');
    if (o.basic) sh.fragmentShader = sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * vEnvGlow, opacity );');
    else sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vEnvGlow;');
  }
  function lcolArr(hex) { return lcol(hex); }

  /* ---------- more detail textures (houses, interiors, yard) ---------- */
  // woven fabric: fine crosshatch, near white so vertex colors carry the hue
  TX.fabric = () => canvasTex('fabric', 64, 64, (c, w, h, r) => {
    c.fillStyle = gray(0.9); c.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 2) { c.fillStyle = gray(0.78 + r() * 0.1, 0.5); c.fillRect(i, 0, 1, h); }
    for (let j = 0; j < h; j += 2) { c.fillStyle = gray(0.8 + r() * 0.1, 0.4); c.fillRect(0, j, w, 1); }
    for (let i = 0; i < 120; i++) { c.fillStyle = gray(1, 0.25); c.fillRect(r() * w, r() * h, 1, 1); }
  });
  // lap siding (clapboard): 8 boards per tile with a shadow line under each lap
  TX.clapboard = () => canvasTex('clapboard', 64, 128, (c, w, h, r) => {
    const bh = h / 8;
    for (let b = 0; b < 8; b++) {
      const y = b * bh;
      const g = c.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, gray(0.66)); g.addColorStop(0.12, gray(0.9)); g.addColorStop(0.85, gray(0.97)); g.addColorStop(1, gray(0.92));
      c.fillStyle = g; c.fillRect(0, y, w, bh);
      for (let i = 0; i < 4; i++) { c.fillStyle = gray(0.85 + r() * 0.1, 0.4); c.fillRect(0, y + 3 + r() * (bh - 5), w, 1); }
    }
  });
  // red brick with light mortar (colored)
  TX.brick = () => canvasTex('brick', 128, 128, (c, w, h, r) => {
    c.fillStyle = '#c9c2b4'; c.fillRect(0, 0, w, h);
    const rows = 16, bh = h / rows, bw = w / 4;
    for (let y = 0; y < rows; y++) {
      const off = (y % 2) * bw / 2;
      for (let x = -1; x < 5; x++) {
        const v = r();
        const R = Math.round(150 + v * 45), G = Math.round(58 + v * 22), B = Math.round(40 + v * 14);
        c.fillStyle = `rgb(${R},${G},${B})`;
        c.fillRect(x * bw + off + 1, y * bh + 1, bw - 2, bh - 2);
        c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x * bw + off + 1, y * bh + bh - 2.5, bw - 2, 1.5);
      }
    }
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,230,210'},${r() * 0.12})`; c.fillRect(r() * w, r() * h, 1 + r() * 2, 1); }
  }, { srgb: true });
  // wood floor planks running along u, staggered joints
  TX.planks = () => canvasTex('planks', 128, 128, (c, w, h, r) => {
    const rows = 8, ph = h / rows;
    for (let y = 0; y < rows; y++) {
      let x = -r() * 60;
      while (x < w) {
        const len = 50 + r() * 50, v = 0.78 + r() * 0.2;
        c.fillStyle = gray(v); c.fillRect(x, y * ph, len, ph);
        for (let k = 0; k < 4; k++) { c.fillStyle = gray(v * (0.8 + r() * 0.15), 0.5); c.fillRect(x, y * ph + 2 + r() * (ph - 4), len, 1); }
        c.fillStyle = gray(0.45); c.fillRect(x, y * ph, 1.2, ph);
        x += len;
      }
      c.fillStyle = gray(0.42); c.fillRect(0, y * ph, w, 1.2);
    }
  });
  // checker tile (kitchen style)
  TX.tile = () => canvasTex('tile', 64, 64, (c, w, h, r) => {
    const n = 4, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      c.fillStyle = (x + y) % 2 ? gray(0.95 - r() * 0.04) : gray(0.55 - r() * 0.04);
      c.fillRect(x * s, y * s, s, s);
      c.fillStyle = gray(0.7, 0.8); c.fillRect(x * s, y * s, s, 1); c.fillRect(x * s, y * s, 1, s);
    }
  });
  // painted plaster: very soft mottling
  TX.plaster = () => canvasTex('plaster', 64, 64, (c, w, h, r) => {
    c.fillStyle = gray(0.94); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { c.fillStyle = gray(0.86 + r() * 0.14, 0.25); const s = 2 + r() * 6; wrapDraw(w, h, r() * w, r() * h, 8, (X, Y) => c.fillRect(X, Y, s, s)); }
  });
  // wallpaper: soft vertical stripes with a small sprig motif
  TX.wallpaper = () => canvasTex('wallpaper', 64, 64, (c, w, h, r) => {
    c.fillStyle = gray(0.95); c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { c.fillStyle = gray(0.86); c.fillRect(x, 0, 6, h); }
    c.fillStyle = gray(0.74);
    for (let y = 8; y < h; y += 32) for (let x = 11; x < w; x += 32) {
      const yy = y + ((x / 32) % 2) * 16;
      c.beginPath(); c.ellipse(x, yy, 2.2, 3.5, 0.5, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(x + 2.5, yy + 2, 2, 3, -0.6, 0, TAU); c.fill();
    }
  });
  // wire mesh (alpha cut): square grid of thin wires
  TX.wire = () => canvasTex('wire', 64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = gray(0.85);
    for (let i = 0; i < w; i += 8) { c.fillRect(i, 0, 2, h); c.fillRect(0, i, w, 2); }
  });
  // flame sprite (colored, used additively)
  TX.flame = () => canvasTex('flame', 64, 128, (c, w, h, r) => {
    c.clearRect(0, 0, w, h);
    const tongue = (x, bw, top, col) => {
      c.beginPath();
      c.moveTo(x - bw, h);
      c.bezierCurveTo(x - bw, h * 0.6, x - bw * 0.2, h * 0.5, x, top);
      c.bezierCurveTo(x + bw * 0.3, h * 0.5, x + bw, h * 0.6, x + bw, h);
      c.closePath(); c.fillStyle = col; c.fill();
    };
    tongue(w * 0.5, w * 0.42, h * 0.05, 'rgba(200,60,10,0.85)');
    tongue(w * 0.32, w * 0.2, h * 0.3, 'rgba(230,110,20,0.9)');
    tongue(w * 0.66, w * 0.2, h * 0.25, 'rgba(230,110,20,0.9)');
    tongue(w * 0.5, w * 0.28, h * 0.28, 'rgba(255,170,40,1)');
    tongue(w * 0.5, w * 0.15, h * 0.55, 'rgba(255,235,150,1)');
  }, { srgb: true, clamp: true });
  // four small paintings in one atlas (2 x 2): meadow, sailboat, flowers, a cat
  TX.pictures = () => canvasTex('pictures', 256, 256, (c, w, h) => {
    const q = w / 2;
    // meadow with a red barn
    let g = c.createLinearGradient(0, 0, 0, q); g.addColorStop(0, '#9cc8ec'); g.addColorStop(0.6, '#e8f0f4'); g.addColorStop(0.61, '#8cc060'); g.addColorStop(1, '#5a9a3a');
    c.fillStyle = g; c.fillRect(0, 0, q, q);
    c.fillStyle = '#b8322a'; c.fillRect(70, 52, 30, 22); c.beginPath(); c.moveTo(66, 54); c.lineTo(85, 40); c.lineTo(104, 54); c.fill();
    c.fillStyle = '#3a6a2a'; c.beginPath(); c.arc(30, 58, 14, 0, TAU); c.fill(); c.fillStyle = '#5a3a20'; c.fillRect(28, 66, 4, 14);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(40, 20, 8, 0, TAU); c.arc(50, 18, 10, 0, TAU); c.arc(60, 22, 7, 0, TAU); c.fill();
    // sailboat at sea
    g = c.createLinearGradient(0, 0, 0, q); g.addColorStop(0, '#f4c890'); g.addColorStop(0.55, '#f8e8c8'); g.addColorStop(0.56, '#3a7ab0'); g.addColorStop(1, '#1e4a7a');
    c.fillStyle = g; c.fillRect(q, 0, q, q);
    c.fillStyle = '#f6f2e8'; c.beginPath(); c.moveTo(q + 64, 22); c.lineTo(q + 64, 66); c.lineTo(q + 34, 66); c.fill();
    c.fillStyle = '#e04a3a'; c.beginPath(); c.moveTo(q + 68, 30); c.lineTo(q + 68, 66); c.lineTo(q + 90, 66); c.fill();
    c.fillStyle = '#5a3a20'; c.fillRect(q + 30, 68, 64, 7);
    c.fillStyle = '#ffd070'; c.beginPath(); c.arc(q + 100, 40, 10, 0, TAU); c.fill();
    // vase of flowers
    c.fillStyle = '#f0e6d0'; c.fillRect(0, q, q, q);
    c.fillStyle = '#4a7aa0'; c.beginPath(); c.moveTo(48, q + 120); c.lineTo(80, q + 120); c.lineTo(86, q + 84); c.lineTo(42, q + 84); c.fill();
    c.strokeStyle = '#3a7a2a'; c.lineWidth = 2;
    const fl = [[40, 40, '#e05a7a'], [64, 30, '#f0c030'], [88, 42, '#e86a2a'], [52, 52, '#a05ac8'], [76, 50, '#f4f0f0']];
    for (const [x, y, col] of fl) { c.beginPath(); c.moveTo(64, q + 86); c.lineTo(x, q + y); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(x, q + y, 9, 0, TAU); c.fill(); c.fillStyle = '#ffe080'; c.beginPath(); c.arc(x, q + y, 3, 0, TAU); c.fill(); }
    // a sleepy orange cat
    c.fillStyle = '#cfe0d8'; c.fillRect(q, q, q, q);
    c.fillStyle = '#7a5a8a'; c.fillRect(q, q + 90, q, 38);
    c.fillStyle = '#e8902a';
    c.beginPath(); c.ellipse(q + 64, q + 86, 34, 18, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(q + 36, q + 72, 15, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(q + 24, q + 64); c.lineTo(q + 26, q + 50); c.lineTo(q + 34, q + 60); c.fill();
    c.beginPath(); c.moveTo(q + 40, q + 58); c.lineTo(q + 47, q + 48); c.lineTo(q + 50, q + 62); c.fill();
    c.strokeStyle = '#3a2a1a'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(q + 31, q + 72, 3, 0.2, Math.PI - 0.2); c.stroke(); c.beginPath(); c.arc(q + 42, q + 72, 3, 0.2, Math.PI - 0.2); c.stroke();
    c.strokeStyle = '#e8902a'; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath(); c.moveTo(q + 96, q + 90); c.quadraticCurveTo(q + 112, q + 100, q + 100, q + 110); c.stroke();
  }, { srgb: true, clamp: true });

  /* ============================================================
     Props
     ============================================================ */
  const C = {
    bark: L(0x6b5440), barkDark: L(0x3e3024), barkLight: L(0x8a735b),
    oakDark: L(0x1f3d17), oakMid: L(0x3e6b26), oakLight: L(0x7da53e),
    appleDark: L(0x24461a), appleMid: L(0x467a2c), appleLight: L(0x8ab54a),
    pineDark: L(0x0f2a20), pineMid: L(0x22483a), pineLight: L(0x3f6a50),
    palmDark: L(0x22401a), palmMid: L(0x2e5a22), palmLight: L(0x587c34),   // round 11: less lime
    snag: L(0x8d8a82), snagDark: L(0x55524c),
  };
  function barkColor(base, dark, light, seed) {
    return (t, a, p) => {
      const n = fbm(p.x * 2.1 + seed, p.y * 0.9, p.z * 2.1 - seed, 2);
      const moss = smooth(0.2, 0.6, n) * (1 - smooth(0.0, 0.5, t)) * 0.35;
      let c = mixc(dark, base, smooth(-0.6, 0.4, n) * 0.8 + 0.2);
      c = mixc(c, light, smooth(0.3, 0.8, Math.cos(a - 0.6)) * 0.25);
      return mixc(c, L(0x5a6a2a), moss);
    };
  }
  /* trunk: path from ground with flared base */
  function trunkPts(r, h, lean, bend, n = 7) {
    const ax = r() * TAU, pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = Math.sin(t * Math.PI * (0.8 + bend)) * lean;
      pts.push(new V3(Math.cos(ax) * off + (r() - 0.5) * 0.04 * t, t * h, Math.sin(ax) * off + (r() - 0.5) * 0.04 * t));
    }
    return pts;
  }
  function flareRad(r0, r1, flare) {
    return (i, t, a) => {
      const base = lerp(r0, r1, Math.pow(t, 0.8));
      const f = flare * Math.pow(1 - smooth(0, 0.18, t), 2) * (0.75 + 0.25 * Math.cos(a * 5));
      return base * (1 + f);
    };
  }
  function branch(from, dir, len, r0, r1, r, seg = 4, radial = 5, droop = 0) {
    const pts = [from.clone()];
    const d = dir.clone().normalize();
    for (let i = 1; i <= seg; i++) {
      const t = i / seg;
      d.x += (r() - 0.5) * 0.35; d.z += (r() - 0.5) * 0.35; d.y += (r() - 0.5) * 0.25 - droop * t;
      d.normalize();
      pts.push(pts[i - 1].clone().addScaledVector(d, len / seg));
    }
    return { pts, geo: tube(pts, (i, t) => lerp(r0, r1, t), { radial, cap: 'end', vLen: 1.2, uRep: 1, color: barkColor(C.bark, C.barkDark, C.barkLight, from.x) }) };
  }

  // round 19: bark in relief (bump mapped by its own picture), shared by the trees, stumps and logs
  const BARK_BUMP = 1.6;
  const barkMat = () => mat('bark', { map: TX.bark(), bump: BARK_BUMP });
  /* autumn palettes (gold / orange / red mixes), strength and brightness per species */
  const FALL = {
    // round 11: muted to the browns, rusts and golds real fall leaves have
    oak: { a: 0x6e3a18, b: 0x9a5a24, c: 0x8a7a34, k: 0.9, br: 0.95 },
    apple: { a: 0x8a5a22, b: 0xa48434, c: 0x6e6a2a, k: 0.75, br: 0.95 },
    maple: { a: 0x9a2414, b: 0xc4521c, c: 0xd0962a, k: 0.95, br: 1.0 },
    birch: { a: 0xb88c1c, b: 0xd0aa36, c: 0xa07c28, k: 0.95, br: 1.0 },
    willow: { a: 0x9a9438, b: 0xb4a036, c: 0x8a9634, k: 0.6, br: 0.95 },
    bush: { a: 0x7a2a1e, b: 0x96481e, c: 0x86622a, k: 0.5, br: 0.95 },
  };
  /* foliage part with leaf cards: o { map, sway, flutter, fall, hang } */
  function leafPart(geo, key = 'leafCards', map = TX.cluster(), sway = 0.012, flutter = 0.02, extra = {}) {
    const o = Object.assign({ map, sway, flutter, cards: true, alphaTest: 0.5, side: extra.hang ? THREE.DoubleSide : undefined }, extra);
    return { geometry: geo, material: mat(key, o), castShadow: true, depthMaterial: depthMat(key, o) };
  }
  /* where a small animal can perch: height, trunk radius there and the trunk axis offset at that height */
  function climbInfo(pts, y, radAt) {
    let i = 1;
    while (i < pts.length - 1 && pts[i].y < y) i++;
    const a = pts[i - 1], b = pts[i], t = clamp((y - a.y) / ((b.y - a.y) || 1), 0, 1);
    return { climbH: y, trunkR: radAt, climbX: lerp(a.x, b.x, t), climbZ: lerp(a.z, b.z, t) };
  }
  function makeOak(v) {
    const r = rng(1000 + v * 77), h = 7.0 + v * 0.45;
    const trunkH = 2.7 + r() * 0.4;
    const tp = trunkPts(r, trunkH + 0.6, 0.18, 0.3);
    const wood = [tube(tp, flareRad(0.4, 0.26, 0.55), { radial: 8, vLen: 1.4, uRep: 2, color: barkColor(C.bark, C.barkDark, C.barkLight, 0) })];
    const top = tp[tp.length - 1];
    const clumps = [];
    const crownC = new V3(top.x, trunkH + (h - trunkH) * 0.52, top.z);
    const cr = { x: 3.3 + r() * 0.4, y: (h - trunkH) * 0.5, z: 3.3 + r() * 0.4 };
    // main limbs fanning out, each ending in a foliage mass
    const nb = 4 + (v % 2);
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * TAU + r() * 0.6;
      const from = tp[Math.min(tp.length - 1, 4 + (i % 3))].clone();
      const dir = new V3(Math.cos(a), 0.9 + r() * 0.5, Math.sin(a));
      const b = branch(from, dir, 2.2 + r() * 0.8, 0.17, 0.07, r, 3, 5);
      wood.push(b.geo);
      const e = b.pts[b.pts.length - 1];
      clumps.push({ x: e.x, y: e.y + 0.5, z: e.z, r: 1.55 + r() * 0.45, sx: 1.15, sy: 0.85, sz: 1.15, amp: 0.3, fq: 1.3, off: r() * 50, detail: 1 });
    }
    // a couple of visible lower side branches
    for (let i = 0; i < 2; i++) {
      const a = r() * TAU, from = tp[3].clone();
      const b = branch(from, new V3(Math.cos(a), 0.45, Math.sin(a)), 1.6, 0.1, 0.04, r, 3, 5);
      wood.push(b.geo);
      const e = b.pts[b.pts.length - 1];
      clumps.push({ x: e.x, y: e.y + 0.25, z: e.z, r: 0.95, sx: 1.2, sy: 0.75, sz: 1.2, amp: 0.3, fq: 1.6, off: r() * 50, detail: 1 });
    }
    // crown fill and top
    clumps.push({ x: crownC.x, y: crownC.y + 0.3, z: crownC.z, r: 2.3, sx: 1.25, sy: 0.9, sz: 1.25, amp: 0.25, fq: 1.1, off: r() * 50, detail: 1 });
    clumps.push({ x: crownC.x + (r() - 0.5), y: h - 1.4, z: crownC.z + (r() - 0.5), r: 1.6, sx: 1.1, sy: 0.85, sz: 1.1, amp: 0.3, fq: 1.4, off: r() * 50, detail: 1 });
    for (let i = 0; i < 3; i++) {
      const a = r() * TAU, d = 1.6 + r();
      clumps.push({ x: crownC.x + Math.cos(a) * d, y: crownC.y + 0.9 + r() * 1.2, z: crownC.z + Math.sin(a) * d, r: 1.2 + r() * 0.4, sx: 1.1, sy: 0.85, sz: 1.1, amp: 0.32, fq: 1.5, off: r() * 50, detail: 1 });
    }
    // round 19: more leaf cards, standing farther out, so the crown reads as clumps of leaves with a ragged edge
    const leaves = crown(clumps, { center: crownC, radii: cr, dark: C.oakDark, mid: C.oakMid, light: C.oakLight, seed: v + 3, cards: { count: 470, size: 1.22, push: 0.26 } });
    const parts = [
      { geometry: merge(wood), material: barkMat(), castShadow: true },
      leafPart(leaves, 'leafOak', TX.cluster(), 0.012, 0.02, { fall: FALL.oak }),
    ];
    return {
      parts, lod: treeLod(parts), lodD: TREE_LOD_D,
      radius: 0.45,
      ...climbInfo(tp, tp[5].y, lerp(0.4, 0.26, Math.pow(5 / 7, 0.8))),
    };
  }

  function makeApple(v) {
    const r = rng(2000 + v * 31), h = 3.8 + v * 0.3;
    const trunkH = 1.5 + r() * 0.2;
    const tp = trunkPts(r, trunkH + 0.4, 0.12, 0.6, 5);
    const wood = [tube(tp, flareRad(0.2, 0.14, 0.45), { radial: 8, vLen: 1, uRep: 2, color: barkColor(L(0x5f4a3a), L(0x3a2c22), L(0x7d6a58), 5) })];
    const top = tp[tp.length - 1];
    const clumps = [];
    const crownC = new V3(top.x, trunkH + (h - trunkH) * 0.5, top.z);
    const cr = { x: 2.2, y: (h - trunkH) * 0.5, z: 2.2 };
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + r() * 0.8;
      const b = branch(top.clone(), new V3(Math.cos(a), 1.0 + r() * 0.4, Math.sin(a)), 1.3 + r() * 0.3, 0.09, 0.04, r, 3, 5);
      wood.push(b.geo);
      const e = b.pts[b.pts.length - 1];
      clumps.push({ x: e.x, y: e.y + 0.3, z: e.z, r: 1.05 + r() * 0.25, sx: 1.1, sy: 0.9, sz: 1.1, amp: 0.26, fq: 1.7, off: r() * 50, detail: 1 });
    }
    clumps.push({ x: crownC.x, y: crownC.y + 0.2, z: crownC.z, r: 1.7, sx: 1.25, sy: 1.0, sz: 1.25, amp: 0.2, fq: 1.3, off: r() * 50, detail: 1 });
    clumps.push({ x: crownC.x, y: h - 0.95, z: crownC.z, r: 1.15, sx: 1.15, sy: 0.85, sz: 1.15, amp: 0.25, fq: 1.6, off: r() * 50, detail: 1 });
    const leaves = crown(clumps, { center: crownC, radii: cr, dark: C.appleDark, mid: C.appleMid, light: C.appleLight, seed: v + 9, cards: { count: 400, size: 0.8, push: 0.24 } });   // (round 19: more cards)
    // apples hanging on the outside of the canopy
    const apples = [], P = leaves.attributes.position.array, N = leaves.attributes.normal.array, KC = leaves.attributes.card.array, cnt = leaves.attributes.position.count;
    const used = [];
    let tries = 0;
    while (apples.length < 16 && tries++ < 600) {
      const i = Math.floor(r() * cnt), k = i * 3;
      if (KC[i * 2] === 0 && KC[i * 2 + 1] === 0) continue; // only card centers (they sit on the crown surface)
      if (N[k + 1] > 0.55 || P[k + 1] < trunkH + 0.4) continue;
      const pos = new V3(P[k] + N[k] * 0.02, P[k + 1] - 0.03, P[k + 2] + N[k + 2] * 0.02);
      if (used.some((u) => u.distanceTo(pos) < 0.55)) continue;
      used.push(pos);
      const s = 0.065 + r() * 0.015, red = r();
      const col = red < 0.2 ? L(0xc8a02a) : mixc(L(0x9a0e10), L(0xc8281c), red);
      const g = paint(new THREE.IcosahedronGeometry(s, 0), (x, y) => mulc(col, 1.0 + y / s * 0.15));
      g.scale(1, 0.9, 1);
      smoothNormals(g);
      apples.push(place(g, pos.x, pos.y, pos.z));
    }
    const parts = [
      { geometry: merge(wood), material: barkMat(), castShadow: true },
      leafPart(leaves, 'leafApple', TX.cluster(), 0.012, 0.02, { fall: FALL.apple }),
      { geometry: merge(apples), material: mat('appleFruit', { sway: 0.012, flutter: 0.01 }), castShadow: false },
    ];
    return {
      parts, lod: treeLod(parts), lodD: TREE_LOD_D,
      radius: 0.22,
      ...climbInfo(tp, top.y - 0.05, 0.14),
    };
  }

  /* conifer: drooping tiers (dark solid core) fringed with needle spray cards */
  function makePine(v) {
    const r = rng(3000 + v * 53), h = 9.5 + v * 2.2;
    const tp = trunkPts(r, h * 0.92, 0.05, 0.2, 6);
    const wood = [tube(tp, flareRad(0.3, 0.05, 0.6), { radial: 7, vLen: 1.3, uRep: 2, color: barkColor(L(0x6a4a34), L(0x3a281c), L(0x8c6a4e), 9) })];
    const S = soup();
    const tiers = 7 + v;
    const base = h * 0.2; // bare trunk below
    const rims = [];
    for (let k = 0; k < tiers; k++) {
      const u = k / (tiers - 1);
      const yb = lerp(base, h * 0.84, Math.pow(u, 0.92));
      const R = lerp(h * 0.25, h * 0.055, Math.pow(u, 0.9)) * (0.9 + r() * 0.2);
      const tierH = lerp(h * 0.2, h * 0.12, u);
      const top = new V3(0, yb + tierH, 0), n = 9, rot = r() * TAU;
      const inner = [], tip = [], under = [];
      for (let j = 0; j <= n; j++) {
        const jj = j % n, a = rot + (jj / n) * TAU;
        const rr = R * (0.85 + 0.3 * fbm(Math.cos(a) * 2 + k * 3.1, Math.sin(a) * 2, v * 7, 1) + 0.12);
        const droop = R * 0.28;
        inner.push(new V3(Math.cos(a) * rr * 0.5, yb + tierH * 0.42, Math.sin(a) * rr * 0.5));
        tip.push(new V3(Math.cos(a) * rr, yb - droop, Math.sin(a) * rr));
        under.push(new V3(Math.cos(a) * rr * 0.2, yb + tierH * 0.15, Math.sin(a) * rr * 0.2));
      }
      for (let j = 0; j < n; j++) {
        S.tri(top, inner[j + 1], inner[j], C.pineMid, C.pineDark, C.pineDark);
        S.quad(inner[j], inner[j + 1], tip[j + 1], tip[j], C.pineDark, C.pineDark, C.pineMid, C.pineMid);
        S.quad(tip[j], tip[j + 1], under[j + 1], under[j], mulc(C.pineDark, 0.7), mulc(C.pineDark, 0.7), mulc(C.pineDark, 0.4), mulc(C.pineDark, 0.4));
        rims.push([inner[j], inner[j + 1], tip[j + 1], tip[j], top, u]);
      }
    }
    const core = S.geo(false);
    // soften: bend normals up/out so the tiers read as soft masses, darken the core (cards carry the detail)
    const P = core.attributes.position.array, Nn = core.attributes.normal.array, Cc = core.attributes.color.array;
    for (let i = 0; i < core.attributes.position.count; i++) {
      const k = i * 3, x = P[k], y = P[k + 1], z = P[k + 2], d = Math.hypot(x, z) || 1;
      let nx = Nn[k] * 0.5 + (x / d) * 0.5, ny = Nn[k + 1] * 0.5 + 0.35, nz = Nn[k + 2] * 0.5 + (z / d) * 0.5;
      const l = Math.hypot(nx, ny, nz); Nn[k] = nx / l; Nn[k + 1] = ny / l; Nn[k + 2] = nz / l;
      const ao = 0.75 + 0.25 * smooth(0, h * 0.7, y);
      Cc[k] *= ao; Cc[k + 1] *= ao; Cc[k + 2] *= ao;
    }
    core.attributes.uv.array.fill(0.5);
    // needle cards along the tier slopes, denser toward the drooping rims
    const K = [];
    const nCards = 230 + v * 45;
    for (let i = 0; i < nCards; i++) {
      const q = rims[Math.floor(r() * rims.length)];
      const s1 = r(), t1 = 0.5 + 0.55 * Math.sqrt(r());
      const a = new V3().lerpVectors(q[0], q[1], s1), b = new V3().lerpVectors(q[3], q[2], s1);
      const p = new V3().lerpVectors(a, b, t1);
      const out = new V3(p.x, 0, p.z).normalize();
      const nrm = new V3(out.x * 0.6, 0.8, out.z * 0.6).normalize();
      const col = mixc(C.pineDark, C.pineMid, clamp(0.3 + r() * 0.7 + q[5] * 0.2, 0, 1));
      p.y -= 0.12 * (h / 11);
      K.push({ p: p.addScaledVector(nrm, 0.05), n: nrm, c: col, s: lerp(1.45, 0.85, q[5]) * (0.8 + r() * 0.4) * (h / 11) });
    }
    const needles = merge([core, cardGeo(K, r)]);
    needles.userData.coreN = core.attributes.position.count;   // (round 19: for the far version)
    const parts = [
      { geometry: merge(wood), material: barkMat(), castShadow: true },
      leafPart(needles, 'needleCards', TX.spray(), 0.006, 0.0),
    ];
    return {
      parts, lod: treeLod(parts, 0.6), lodD: TREE_LOD_D,
      radius: 0.32,
      ...climbInfo(tp, base, lerp(0.3, 0.05, Math.pow(base / (h * 0.92), 0.8))),
    };
  }

  /* palm frond: strip of leaflets along a drooping curve (double sided) */
  // round 11: a real pinnate palm frond: a curving midrib with two rows of narrow leaflets that droop from it and
  // sweep a little toward the tip (it was a few broad paper triangles)
  function frond(S, base, dir, len, r, colA, colB) {
    const pts = [], seg = 12;
    const d = dir.clone().normalize();
    const side = new V3(-d.z, 0, d.x).normalize();
    let p = base.clone();
    const up = 0.55 + r() * 0.3;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      pts.push(p.clone());
      const step = len / seg;
      p = p.clone().add(new V3(d.x * step, (up - t * 1.9) * step, d.z * step));
    }
    const at = (t) => { const f = t * seg, i = Math.min(seg - 1, Math.floor(f)); return pts[i].clone().lerp(pts[i + 1], f - i); };
    // the midrib: a thin strip seen from above
    for (let i = 0; i < seg; i++) {
      const a = pts[i], b = pts[i + 1], wa = 0.035 * (1 - i / seg) + 0.006, wb = 0.035 * (1 - (i + 1) / seg) + 0.006, rib = mulc(colA, 0.85);
      S.quad(a.clone().addScaledVector(side, -wa), b.clone().addScaledVector(side, -wb), b.clone().addScaledVector(side, wb), a.clone().addScaledVector(side, wa), rib, rib, rib, rib);
    }
    const n = 22;
    for (let k = 1; k <= n; k++) {
      const t = 0.08 + 0.9 * (k / n), q = at(t);
      const lf = len * 0.3 * Math.sin(Math.PI * Math.pow(t, 0.8)) + 0.08, w = len * 0.028 * (1 - t * 0.5) + 0.012;
      const col = mixc(colA, colB, t * 0.8 + r() * 0.2), yel = r() < 0.08 ? mixc(col, L(0x9a8a3a), 0.5) : col, tipC = mulc(yel, 0.78);
      for (const sd of [-1, 1]) {
        const out = side.clone().multiplyScalar(sd), lift = (sd > 0 ? 1 : -1) * (k % 2 ? 0.02 : -0.02);
        const m1 = q.clone().addScaledVector(out, lf * 0.5).addScaledVector(d, lf * 0.08).add(new V3(0, -lf * 0.12 + lift, 0));
        const tip = q.clone().addScaledVector(out, lf * 0.95).addScaledVector(d, lf * 0.3).add(new V3(0, -lf * 0.48 + lift, 0));
        const a0 = q.clone().addScaledVector(d, -w), a1 = q.clone().addScaledVector(d, w);
        const b0 = m1.clone().addScaledVector(d, -w * 0.8), b1 = m1.clone().addScaledVector(d, w * 0.8);
        if (sd > 0) { S.quad(a0, b0, b1, a1, yel, yel, yel, yel); S.tri(b0, tip, b1, yel, tipC, yel); }
        else { S.quad(a1, b1, b0, a0, yel, yel, yel, yel); S.tri(b1, tip, b0, yel, tipC, yel); }
      }
    }
    return pts;
  }
  function makePalm(v) {
    const r = rng(4000 + v * 19), h = 7.0 + v * 0.9;
    const ax = r() * TAU, pts = [];
    const lean = 1.3 + r() * 0.6;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const off = lean * t * t;
      pts.push(new V3(Math.cos(ax) * off, t * h, Math.sin(ax) * off));
    }
    const trunk = tube(pts, (i, t) => lerp(0.24, 0.16, t) * (1 + 0.35 * Math.pow(1 - smooth(0, 0.12, t), 2)), {
      radial: 8, vLen: 0.3, uRep: 1,
      color: (t, a, p) => mixc(L(0x7a6650), L(0x9c876a), fbm(p.x * 3, p.y * 0.6, p.z * 3, 2) * 0.5 + 0.5),
    });
    const top = pts[pts.length - 1];
    const extra = [];
    // coconuts under the crown
    for (let i = 0; i < 4; i++) {
      const a = r() * TAU;
      const g = paint(new THREE.IcosahedronGeometry(0.11, 1), (x, y) => mixc(L(0x4a3a1c), L(0x6b5a2a), y * 3 + 0.5));
      g.scale(1, 1.1, 1);
      extra.push(place(g, top.x + Math.cos(a) * 0.2, top.y - 0.25 - r() * 0.1, top.z + Math.sin(a) * 0.2));
    }
    // crown bulb
    extra.push(paint(place(new THREE.IcosahedronGeometry(0.24, 1), top.x, top.y - 0.05, top.z, 0, 0, 0, new V3(1, 0.8, 1)), L(0x6e6a3a)));
    const S = soup();
    const n = 9 + v;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.3;
      const tilt = i % 3 === 0 ? 0.35 : 0;
      frond(S, top.clone().add(new V3(0, 0.05, 0)), new V3(Math.cos(a), tilt, Math.sin(a)), 3.2 + r() * 0.8, r, C.palmMid, C.palmLight);
    }
    const leaves = S.geo(false);
    // bend frond normals upward so both faces light like foliage
    const N = leaves.attributes.normal.array;
    for (let i = 0; i < N.length; i += 3) { const ny = Math.abs(N[i + 1]) * 0.4 + 0.6; const l = Math.hypot(N[i] * 0.4, ny, N[i + 2] * 0.4); N[i] = N[i] * 0.4 / l; N[i + 1] = ny / l; N[i + 2] = N[i + 2] * 0.4 / l; }
    return {
      parts: [
        { geometry: merge([trunk, ...extra]), material: mat('palmBark', { map: TX.palm() }), castShadow: true },
        { geometry: leaves, material: mat('frond', { side: THREE.DoubleSide, sway: 0.01, flutter: 0.03 }), castShadow: true },
      ],
      radius: 0.25,
      ...climbInfo(pts, top.y - 0.45, 0.17),
    };
  }

  /* bare swamp snag */
  function makeDead(v) {
    const r = rng(5000 + v * 41), h = 4.6 + v * 1.1;
    const col = (t, a, p) => {
      const n = fbm(p.x * 3, p.y * 1.4, p.z * 3, 2);
      return mixc(mixc(C.snagDark, C.snag, 0.55 + n * 0.5), L(0x4a4f2c), (1 - smooth(0, 0.25, t)) * 0.4 * (n + 0.5));
    };
    const pts = [];
    let p = new V3(0, 0, 0), d = new V3(0, 1, 0);
    for (let i = 0; i <= 7; i++) {
      pts.push(p.clone());
      d.x += (r() - 0.5) * 0.45; d.z += (r() - 0.5) * 0.45; d.normalize();
      p = p.clone().addScaledVector(d, h / 7);
    }
    const parts = [tube(pts, flareRad(0.28, 0.06, 0.8), { radial: 7, vLen: 1.2, uRep: 2, cap: 'end', color: col })];
    function grow(from, dir, len, r0, depth) {
      const pp = [from.clone()];
      const dd = dir.clone().normalize();
      const seg = 3;
      for (let i = 1; i <= seg; i++) {
        dd.x += (r() - 0.5) * 0.9; dd.z += (r() - 0.5) * 0.9; dd.y += (r() - 0.5) * 0.6; dd.normalize();
        pp.push(pp[i - 1].clone().addScaledVector(dd, len / seg));
      }
      parts.push(tube(pp, (i, t) => lerp(r0, r0 * 0.25, t), { radial: 4, vLen: 1.2, uRep: 1, cap: 'end', color: col }));
      if (depth > 0) for (let k = 0; k < 2; k++) {
        const at = pp[1 + k];
        const a = r() * TAU;
        grow(at, new V3(Math.cos(a), 0.4 + r() * 0.6, Math.sin(a)), len * 0.5, r0 * 0.45, depth - 1);
      }
    }
    const nb = 4 + v;
    for (let i = 0; i < nb; i++) {
      const at = pts[3 + Math.floor(r() * 4)];
      const a = r() * TAU;
      grow(at, new V3(Math.cos(a), 0.35 + r() * 0.8, Math.sin(a)), 1.2 + r() * 1.0, 0.09, 1);
    }
    return { parts: [{ geometry: merge(parts), material: mat('snag', { map: TX.bark(), bump: BARK_BUMP }), castShadow: true }], radius: 0.3, ...climbInfo(pts, pts[3].y, lerp(0.28, 0.06, Math.pow(3 / 7, 0.8))) };
  }

  function makeBush(v) {
    const r = rng(6000 + v * 13);
    const big = v === 2, k = big ? 1.75 : 1;
    const clumps = [];
    const ring = big ? 8 : 6;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * TAU + r() * 0.5, d = (0.22 + r() * 0.05) * k * (big ? 1.25 : 1);
      clumps.push({ x: Math.cos(a) * d, y: (0.28 + r() * 0.08) * k, z: Math.sin(a) * d, r: (0.26 + r() * 0.05) * k, sx: 1.1, sy: 0.95, sz: 1.1, amp: 0.3, fq: 2.6 / k, off: r() * 50, detail: 1 });
    }
    clumps.push({ x: 0, y: 0.46 * k, z: 0, r: 0.34 * k, sx: 1.1, sy: 0.9, sz: 1.1, amp: 0.25, fq: 2.2 / k, off: r() * 50, detail: 1 });
    if (big) for (let i = 0; i < 3; i++) { const a = r() * TAU; clumps.push({ x: Math.cos(a) * 0.35, y: 1.05 + r() * 0.12, z: Math.sin(a) * 0.35, r: 0.42, sx: 1.1, sy: 0.9, sz: 1.1, amp: 0.3, fq: 1.6, off: r() * 50, detail: 1 }); }
    const dark = v === 1 ? L(0x26431a) : L(0x1f3f1a), mid = v === 1 ? L(0x4a7a2c) : L(0x3d6e2a), light = v === 1 ? L(0x8ab04a) : L(0x76a444);
    const g = crown(clumps, { center: new V3(0, 0.45 * k, 0), radii: { x: 0.6 * k * (big ? 1.2 : 1), y: 0.45 * k, z: 0.6 * k * (big ? 1.2 : 1) }, dark, mid, light, seed: 40 + v, cards: big ? { count: 330, size: 0.52, push: 0.24 } : { count: 240, size: 0.3, push: 0.24 } });   // (round 19: more cards)
    eachVertex(g, (p) => { if (p.y < 0.02) p.y = 0.02 + p.y * 0.1; });
    const parts = [leafPart(g, 'leafBush', TX.cluster(), 0.012, 0.02, { fall: FALL.bush })];
    return { parts, lod: treeLod(parts), lodD: TREE_LOD_D, radius: big ? 0.7 : 0 };
  }


  /* ============================================================
     More trees: birch, maple, weeping willow, giant oak
     ============================================================ */
  // leaf drawing used by the card textures: pointed oval leaf from (0,0) along +x
  function leafShape(c, x, y, len, wid, a, v) {
    c.save(); c.translate(x, y); c.rotate(a);
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.45, -wid, len, 0);
    c.quadraticCurveTo(len * 0.45, wid, 0, 0);
    const g = c.createLinearGradient(0, -wid, 0, wid);
    g.addColorStop(0, gray(v * 0.82)); g.addColorStop(0.5, gray(v)); g.addColorStop(1, gray(v * 0.7));
    c.fillStyle = g; c.fill();
    c.restore();
  }
  // white birch bark: chalky white with dark horizontal lenticels and black knot marks
  TX.birch = () => canvasTex('birch', 64, 256, (c, w, h, r) => {
    c.fillStyle = gray(0.93); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { c.fillStyle = gray(0.8 + r() * 0.15, 0.5); wrapDraw(w, h, r() * w, r() * h, 30, (X, Y) => c.fillRect(X, Y, 8 + r() * 20, 2 + r() * 5)); }
    for (let i = 0; i < 70; i++) {
      const x = r() * w, y = r() * h, lw = 4 + r() * 16;
      c.fillStyle = gray(0.12 + r() * 0.2, 0.85);
      wrapDraw(w, h, x, y, 24, (X, Y) => c.fillRect(X, Y, lw, 1 + r() * 1.5));
    }
    for (let i = 0; i < 9; i++) {
      // chevron shaped black marks below old branches
      const x = r() * w, y = r() * h, s = 5 + r() * 8;
      wrapDraw(w, h, x, y, 20, (X, Y) => {
        c.fillStyle = gray(0.06, 0.92);
        c.beginPath(); c.moveTo(X - s * 1.4, Y - s * 0.2); c.quadraticCurveTo(X, Y + s * 0.9, X + s * 1.4, Y - s * 0.2);
        c.quadraticCurveTo(X, Y + s * 0.3, X - s * 1.4, Y - s * 0.2); c.fill();
      });
    }
  });
  // maple leaf cluster: palmate five lobed leaves
  TX.maple = () => canvasTex('mapleLeaves', 128, 128, (c, w, h, r) => {
    c.clearRect(0, 0, w, h);
    const maple = (x, y, s, a, v) => {
      c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
      c.beginPath();
      const lobes = [[-1.57, 1.0], [-0.75, 0.82], [0.0, 0.5], [0.75, 0.82], [1.57, 1.0]];
      c.moveTo(0, 0.35);
      for (const [la, ll] of lobes) {
        const ang = la - Math.PI / 2;
        c.lineTo(Math.cos(ang - 0.28) * ll * 0.55, Math.sin(ang - 0.28) * ll * 0.55);
        c.lineTo(Math.cos(ang) * ll, Math.sin(ang) * ll);
        c.lineTo(Math.cos(ang + 0.28) * ll * 0.55, Math.sin(ang + 0.28) * ll * 0.55);
      }
      c.closePath();
      c.fillStyle = gray(v); c.fill();
      c.strokeStyle = gray(v * 0.65, 0.7); c.lineWidth = 0.06;
      c.beginPath(); c.moveTo(0, 0.3); c.lineTo(0, -0.9); c.moveTo(0, 0.1); c.lineTo(-0.7, -0.5); c.moveTo(0, 0.1); c.lineTo(0.7, -0.5); c.stroke();
      c.restore();
    };
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 40;
      maple(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, 11 + r() * 5, r() * TAU, 0.6 + (1 - d / 46) * 0.25 + r() * 0.15);
    }
    c.beginPath(); c.arc(w / 2, h / 2, 12, 0, TAU); c.fillStyle = gray(0.66); c.fill();
  }, { clamp: true });
  // airy birch leaves: small leaves scattered with gaps
  TX.airy = () => canvasTex('airyLeaves', 128, 128, (c, w, h, r) => {
    c.clearRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 46;
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d, ang = r() * TAU, len = 10 + r() * 6;
      leafShape(c, x - Math.cos(ang) * len * 0.5, y - Math.sin(ang) * len * 0.5, len, 4 + r() * 2, ang, 0.62 + (1 - d / 50) * 0.22 + r() * 0.16);
    }
    c.beginPath(); c.arc(w / 2, h / 2, 9, 0, TAU); c.fillStyle = gray(0.66); c.fill();
  }, { clamp: true });
  // willow strand: a thin hanging twig with narrow leaves, u across, v from tip (0) to top (1)
  TX.strand = () => canvasTex('willowStrand', 32, 128, (c, w, h, r) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = gray(0.5); c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke();
    for (let k = 0; k < 3; k++) {
      const sx = w * (0.22 + k * 0.28) + (r() - 0.5) * 3;
      c.strokeStyle = gray(0.5); c.lineWidth = 1;
      c.beginPath(); c.moveTo(sx, 0); c.lineTo(sx + (r() - 0.5) * 4, h); c.stroke();
      for (let y = 1 + k; y < h - 1; y += 2.6) {
        for (const sd of [-1, 1]) {
          const len = (7 + r() * 5) * (0.75 + 0.25 * (y / h));
          const ang = Math.PI / 2 + sd * (0.25 + r() * 0.4);
          leafShape(c, sx, y, len, 1.4 + r() * 0.6, ang - Math.PI, 0.6 + r() * 0.4);
        }
      }
    }
  });

  /* ---------------- birch ---------------- */
  function makeBirch(v) {
    const r = rng(9100 + v * 37), h = 10 + v * 1.2;
    const wood = [], clumps = [];
    const stems = v === 1 ? 3 : 1;
    const barkC = (t, a, p) => {
      const n = fbm(p.x * 3, p.y * 0.7, p.z * 3, 2);
      let c = mixc(L(0xd8d4cc), L(0xf2f0ea), 0.5 + n * 0.6);
      return mixc(c, L(0x3a352e), (1 - smooth(0.0, 0.07, t)) * 0.75);
    };
    let main = null;
    const crownC = new V3(0, h * 0.62, 0);
    for (let s = 0; s < stems; s++) {
      const sa = s * 2.3 + r(), lean = stems > 1 ? 0.12 + r() * 0.08 : 0.03;
      const sh = h * (s === 0 ? 1 : 0.86 + r() * 0.1);
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        pts.push(new V3(Math.cos(sa) * (0.18 * (stems > 1) + lean * t * sh * 0.3) + Math.sin(t * 5 + s) * 0.08, t * sh * 0.97, Math.sin(sa) * (0.18 * (stems > 1) + lean * t * sh * 0.3) + Math.cos(t * 4 + s) * 0.08));
      }
      if (!main) main = pts;
      const r0 = stems > 1 ? 0.13 : 0.17;
      wood.push(tube(pts, flareRad(r0, 0.035, 0.35), { radial: stems > 1 ? 5 : 7, vLen: 2, uRep: 1, color: barkC }));
      // thin branches angled upward along the upper trunk, each carrying a small leaf mass
      const nb = stems > 1 ? 3 : 7;
      for (let i = 0; i < nb; i++) {
        const t = 0.38 + (i / nb) * 0.55, k = Math.min(7, Math.floor(t * 8));
        const from = pts[k].clone().lerp(pts[k + 1], t * 8 - k);
        const a = sa + i * 2.39 + r() * 0.5;
        const b = branch(from, new V3(Math.cos(a), 0.9 + r() * 0.6, Math.sin(a)), (1.4 + r() * 0.8) * (1.2 - t * 0.5), 0.045, 0.015, r, 3, 4);
        b.geo.attributes.color.array.forEach((_, j, arr) => { arr[j] = j % 3 === 0 ? 0.62 : j % 3 === 1 ? 0.6 : 0.56; });
        wood.push(b.geo);
        const e = b.pts[b.pts.length - 1];
        clumps.push({ x: e.x * 0.8 + from.x * 0.2, y: e.y + 0.1, z: e.z * 0.8 + from.z * 0.2, r: 1.0 + r() * 0.3, sx: 1.0, sy: 1.2, sz: 1.0, amp: 0.35, fq: 1.6, off: r() * 50, detail: 1 });
      }
      const top = pts[pts.length - 1];
      clumps.push({ x: top.x, y: top.y - 0.8, z: top.z, r: 1.0, sx: 1, sy: 1.4, sz: 1, amp: 0.3, fq: 1.6, off: r() * 50, detail: 1 });
      for (let k = 0; k < 2; k++) { const p = pts[5 + k]; clumps.push({ x: p.x, y: p.y, z: p.z, r: 1.1, sx: 1.1, sy: 1.3, sz: 1.1, amp: 0.3, fq: 1.5, off: r() * 50, detail: 1 }); }
    }
    const leaves = crown(clumps, { center: crownC, radii: { x: 2.4, y: h * 0.32, z: 2.4 }, dark: L(0x35521c), mid: L(0x5e8c30), light: L(0xa6c45a), seed: 91 + v, cards: { count: stems > 1 ? 400 : 410, size: 1.45, push: 0.28 } });   // (round 19: more cards)
    const parts = [
      { geometry: merge(wood), material: mat('birchBark', { map: TX.birch(), bump: 0.8 }), castShadow: true },
      leafPart(leaves, 'leafBirch', TX.airy(), 0.01, 0.03, { fall: FALL.birch }),
    ];
    return {
      parts, lod: treeLod(parts), lodD: TREE_LOD_D,
      radius: stems > 1 ? 0.45 : 0.22,
      ...climbInfo(main, h * 0.42, 0.12),
    };
  }

  /* ---------------- maple ---------------- */
  function makeMaple(v) {
    const r = rng(9200 + v * 53), h = 8.2 + v * 0.8;
    const trunkH = 2.3 + r() * 0.4;
    const tp = trunkPts(r, trunkH + 0.5, 0.12, 0.4, 6);
    const barkC = barkColor(L(0x5c544a), L(0x36302a), L(0x7a7266), 3);
    const wood = [tube(tp, flareRad(0.36, 0.24, 0.5), { radial: 8, vLen: 1.3, uRep: 2, color: barkC })];
    const top = tp[tp.length - 1];
    const crownC = new V3(top.x, trunkH + (h - trunkH) * 0.5, top.z);
    const cr = { x: 3.4 + r() * 0.3, y: (h - trunkH) * 0.52, z: 3.4 + r() * 0.3 };
    const clumps = [];
    const nb = 5;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * TAU + r() * 0.5;
      const b = branch(tp[4 + (i % 2)].clone(), new V3(Math.cos(a), 1.1 + r() * 0.4, Math.sin(a)), 2.3 + r() * 0.6, 0.15, 0.06, r, 3, 5);
      wood.push(b.geo);
      const e = b.pts[b.pts.length - 1];
      clumps.push({ x: e.x, y: e.y + 0.3, z: e.z, r: 1.6 + r() * 0.3, sx: 1.1, sy: 0.95, sz: 1.1, amp: 0.22, fq: 1.2, off: r() * 50, detail: 1 });
    }
    // round, full dome
    clumps.push({ x: crownC.x, y: crownC.y + 0.2, z: crownC.z, r: 2.5, sx: 1.2, sy: 1.0, sz: 1.2, amp: 0.18, fq: 1.0, off: r() * 50, detail: 1 });
    clumps.push({ x: crownC.x, y: h - 1.5, z: crownC.z, r: 1.8, sx: 1.15, sy: 0.9, sz: 1.15, amp: 0.2, fq: 1.2, off: r() * 50, detail: 1 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.6 + r() * 0.4;
      clumps.push({ x: crownC.x + Math.cos(a) * 1.7, y: crownC.y + 1.3 + r() * 0.5, z: crownC.z + Math.sin(a) * 1.7, r: 1.3 + r() * 0.3, sx: 1.1, sy: 0.9, sz: 1.1, amp: 0.25, fq: 1.4, off: r() * 50, detail: 1 });
    }
    const leaves = crown(clumps, { center: crownC, radii: cr, dark: L(0x1c3a14), mid: L(0x3b6c22), light: L(0x7aa83c), seed: 33 + v, cards: { count: 480, size: 1.15, push: 0.26 } });   // (round 19: more cards)
    const parts = [
      { geometry: merge(wood), material: barkMat(), castShadow: true },
      leafPart(leaves, 'leafMaple', TX.maple(), 0.012, 0.02, { fall: FALL.maple }),
    ];
    return {
      parts, lod: treeLod(parts), lodD: TREE_LOD_D,
      radius: 0.4,
      ...climbInfo(tp, tp[4].y, lerp(0.36, 0.24, Math.pow(4 / 6, 0.8))),
    };
  }

  /* ---------------- weeping willow ---------------- */
  function makeWillow(v) {
    const r = rng(9300 + v * 71), h = 8.6 + v * 0.9;
    const trunkH = 2.4 + r() * 0.3;
    const tp = trunkPts(r, trunkH + 0.4, 0.25, 0.5, 5);
    const barkC = barkColor(L(0x5a4a3a), L(0x332820), L(0x786652), 7);
    const wood = [tube(tp, flareRad(0.5, 0.38, 0.6), { radial: 9, vLen: 1.0, uRep: 3, color: barkC })];
    const top = tp[tp.length - 1];
    const nb = 5;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * TAU + r() * 0.5;
      // big limbs arch up and out under the dome
      const b = branch(top.clone(), new V3(Math.cos(a) * 0.75, 1.2, Math.sin(a) * 0.75), 4.0 + r() * 0.8, 0.22, 0.07, r, 4, 6, 0.2);
      wood.push(b.geo);
    }
    // umbrella dome: one wide flattened mass plus a few lumps, edged with leaf cards
    const R = 4.4, cy = h - 2.4;
    const clumps = [{ x: top.x, y: cy, z: top.z, r: R * 0.8, sx: 1.15, sy: 0.6, sz: 1.15, amp: 0.2, fq: 0.9, off: r() * 50, detail: 2 }];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + r(); clumps.push({ x: top.x + Math.cos(a) * 1.6, y: cy + 1.3, z: top.z + Math.sin(a) * 1.6, r: 1.6, sx: 1.2, sy: 0.8, sz: 1.2, amp: 0.2, fq: 1.2, off: r() * 50, detail: 1 }); }
    const lightG = L(0x8aa64e), midG = L(0x5e7e32), darkG = L(0x2e4a1c);   // (round 19: less lime, a little silvery)
    const domeC = new V3(top.x, cy, top.z);
    const leaves = crown(clumps, { center: domeC, radii: { x: R, y: 2.0, z: R }, dark: darkG, mid: midG, light: lightG, seed: 77 + v, cards: { count: 230, size: 1.55 } });
    // hanging curtains: strips from the dome surface down toward the ground, facing outward;
    // attribute hang 0 (top) .. 1 (tip) drives the swing
    const P = [], N = [], Cc = [], U = [], Hh = [];
    const nStr = 124;
    for (let i = 0; i < nStr; i++) {
      const u = i / nStr, ring = Math.sqrt(0.25 + 0.75 * ((i * 0.618) % 1));
      const a = u * TAU * 7 + r() * 0.5;
      const rad = R * 1.12 * ring;
      const domeY = cy + Math.sqrt(Math.max(0, 1 - (rad / (R * 1.2)) * (rad / (R * 1.2)))) * 2.2 - 0.3;
      const y0 = domeY - 0.2, y1 = 0.4 + r() * 1.6 + (1 - ring) * 2.4;
      const cx = top.x + Math.cos(a) * rad, cz = top.z + Math.sin(a) * rad;
      const out = new V3(Math.cos(a), 0, Math.sin(a)), side = new V3(-out.z, 0, out.x);
      const w0 = 0.95 + r() * 0.25, w1 = 0.5;
      const seg = 3, rows = [];
      for (let k = 0; k <= seg; k++) {
        const t = k / seg, y = lerp(y0, y1, t), bow = Math.sin(t * Math.PI * 0.5) * 0.45 * ring;
        const w = lerp(w0, w1, t) * 0.5;
        const c = mixc(mixc(midG, lightG, 0.3 + r() * 0.4 + ring * 0.2), darkG, (1 - ring) * 0.45 + t * 0.1);
        const pc = new V3(cx + out.x * bow, y, cz + out.z * bow);
        rows.push({ a: pc.clone().addScaledVector(side, -w), b: pc.clone().addScaledVector(side, w), t, c });
      }
      const nrm = new V3(out.x * 0.7, 0.6, out.z * 0.7).normalize();
      for (let k = 0; k < seg; k++) {
        const A = rows[k], B = rows[k + 1];
        const quad = [[A.a, A, 0], [A.b, A, 1], [B.b, B, 1], [A.a, A, 0], [B.b, B, 1], [B.a, B, 0]];
        for (const [p, row, uu] of quad) {
          P.push(p.x, p.y, p.z); N.push(nrm.x, nrm.y, nrm.z); Cc.push(row.c[0], row.c[1], row.c[2]);
          U.push(uu, 1 - row.t); Hh.push(row.t);
        }
      }
    }
    const strands = new THREE.BufferGeometry();
    strands.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    strands.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    strands.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    strands.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    strands.setAttribute('hang', new THREE.Float32BufferAttribute(Hh, 1));
    const parts = [
      { geometry: merge(wood), material: barkMat(), castShadow: true },
      leafPart(leaves, 'leafWillow', TX.airy(), 0.008, 0.02, { fall: FALL.willow }),
      leafPart(strands, 'willowStrands', TX.strand(), 0.008, 0.0, { fall: FALL.willow, hang: true }),
    ];
    return {
      parts, lod: treeLod(parts), lodD: TREE_LOD_D,
      radius: 0.55,
      ...climbInfo(tp, trunkH, 0.42),
    };
  }

  /* ---------------- giant landmark oak ---------------- */
  function makeGiant() {
    const r = rng(9400), h = 20;
    const forkH = 5.2;
    const barkC = barkColor(L(0x5e4a38), L(0x34281e), L(0x806a54), 11);
    const tp = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; tp.push(new V3(Math.sin(t * 2.2) * 0.25, t * (forkH + 1.2), Math.cos(t * 1.7) * 0.2 - 0.2)); }
    const trunkRad = (i, t, a) => lerp(1.45, 0.95, Math.pow(t, 0.7)) * (1 + 0.08 * Math.sin(a * 3 + t * 6) + 0.45 * Math.pow(1 - smooth(0, 0.25, t), 2) * (0.6 + 0.4 * Math.cos(a * 6)));
    const wood = [tube(tp, trunkRad, { radial: 14, vLen: 2.0, uRep: 4, color: barkC })];
    // flared roots spreading over the ground
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + r() * 0.4, len = 2.6 + r() * 1.4;
      const d = new V3(Math.cos(a), 0, Math.sin(a));
      const pts = [new V3(d.x * 0.8, 1.3, d.z * 0.8), new V3(d.x * 1.7, 0.55, d.z * 1.7), new V3(d.x * (1.7 + len * 0.6), 0.12, d.z * (1.7 + len * 0.6)), new V3(d.x * (1.8 + len), -0.25, d.z * (1.8 + len))];
      wood.push(tube(path(pts, 5), (k, t) => lerp(0.62, 0.08, Math.pow(t, 0.8)), { radial: 6, vLen: 1.4, uRep: 1, color: barkC }));
    }
    const clumps = [];
    const top = tp[tp.length - 1];
    const crownC = new V3(0, 12.5, 0);
    const nb = 6;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * TAU + r() * 0.4;
      const start = tp[6 + (i % 3) > 8 ? 8 : 6 + (i % 3)].clone();
      const b = branch(start, new V3(Math.cos(a), 0.75 + r() * 0.35, Math.sin(a)), 7.0 + r() * 1.5, 0.62, 0.2, r, 4, 7);
      wood.push(b.geo);
      // two sub branches per limb
      for (let k = 0; k < 2; k++) {
        const at = b.pts[2 + k], sa = a + (k ? 0.7 : -0.7);
        const sb = branch(at, new V3(Math.cos(sa), 0.9 + r() * 0.4, Math.sin(sa)), 3.2 + r(), 0.24, 0.08, r, 3, 5);
        wood.push(sb.geo);
        const e = sb.pts[sb.pts.length - 1];
        clumps.push({ x: e.x, y: e.y + 0.6, z: e.z, r: 2.4 + r() * 0.4, sx: 1.2, sy: 0.8, sz: 1.2, amp: 0.3, fq: 0.8, off: r() * 50, detail: 1 });
      }
      const e = b.pts[b.pts.length - 1];
      clumps.push({ x: e.x, y: e.y + 0.8, z: e.z, r: 3.0 + r() * 0.5, sx: 1.2, sy: 0.8, sz: 1.2, amp: 0.3, fq: 0.7, off: r() * 50, detail: 1 });
    }
    clumps.push({ x: 0, y: 14.5, z: 0, r: 4.6, sx: 1.3, sy: 0.75, sz: 1.3, amp: 0.22, fq: 0.6, off: r() * 50, detail: 1 });
    clumps.push({ x: 0.5, y: h - 2.8, z: -0.4, r: 3.0, sx: 1.2, sy: 0.8, sz: 1.2, amp: 0.25, fq: 0.7, off: r() * 50, detail: 1 });
    const leaves = crown(clumps, { center: crownC, radii: { x: 9.5, y: 6.5, z: 9.5 }, dark: C.oakDark, mid: C.oakMid, light: C.oakLight, seed: 404, cards: { count: 1500, size: 1.9, push: 0.3 } });   // (round 19: more and smaller cards: real sized leaves)
    const parts = [
      { geometry: merge(wood), material: barkMat(), castShadow: true },
      leafPart(leaves, 'leafOak', TX.cluster(), 0.012, 0.02, { fall: FALL.oak }),
    ];
    return {
      parts, lod: treeLod(parts), lodD: TREE_LOD_D,
      radius: 1.6,
      ...climbInfo(tp, forkH, 1.0),
    };
  }

  function makeRock(v) {
    const r = rng(7000 + v * 29);
    const size = [0.55, 0.9, 1.25][v % 3];
    const off = r() * 40;
    const g = prep(new THREE.IcosahedronGeometry(1, 2));
    const sx = 1.1 + r() * 0.25, sz = 0.9 + r() * 0.2, sy = 0.85 + r() * 0.15;
    eachVertex(g, (p) => {
      p.normalize();
      let k = 1 + 0.22 * fbm(p.x * 1.4 + off, p.y * 1.4, p.z * 1.4 - off, 3);
      // flattened facets for a weathered, slightly blocky look
      const f = Math.max(Math.abs(p.x), Math.abs(p.y) * 1.1, Math.abs(p.z));
      k *= lerp(1, 0.86 / f, 0.35);
      p.set(p.x * k * sx, p.y * k * sy, p.z * k * sz);
      if (p.y < -0.05) p.y = -0.05 + (p.y + 0.05) * 0.2; // flat buried base
    });
    eachVertex(g, (p) => { p.y += 0.12; p.multiplyScalar(size * 0.5); });
    smoothNormals(g);
    const base = L(0x9a948a), dark = L(0x58544e), lichen = L(0xa8a466), moss = L(0x4f6a2c);
    paint(g, (x, y, z, nx, ny) => {
      const n = fbm(x * 3 / size + off, y * 3 / size, z * 3 / size, 3);
      let c = mixc(dark, base, clamp(0.55 + n * 0.9 + ny * 0.15, 0, 1));
      c = mixc(c, lichen, smooth(0.12, 0.35, fbm(x * 7 / size, y * 7 / size, z * 7 / size + off, 2)) * 0.7);
      c = mixc(c, L(0xd8d4c8), smooth(0.3, 0.45, fbm(x * 13 / size + 9, y * 13 / size, z * 13 / size, 1)) * 0.5);
      c = mixc(c, moss, smooth(0.45, 0.95, ny) * smooth(-0.1, 0.3, n) * 0.6);
      c = mulc(c, 0.75 + 0.25 * smooth(0, size * 0.25, y));
      return c;
    });
    boxUV(g, 1.4 / size);
    return { parts: [{ geometry: g, material: mat('rock', { map: TX.rock() }), castShadow: true }], radius: size * 0.42 };
  }

  /* curved leaf blade along a path, leaf shape given by width fn */
  function leafStrip(S, base, dir, len, widthFn, r, o) {
    const seg = o.seg || 6, d = dir.clone().normalize();
    const side = new V3(-d.z, 0, d.x).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    const lift = o.lift == null ? 0.7 : o.lift, droop = o.droop == null ? 1.4 : o.droop;
    const pts = [];
    let p = base.clone();
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      pts.push(p.clone());
      const st = len / seg;
      p = p.clone().add(new V3(d.x * st, (lift - t * droop) * st, d.z * st));
    }
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg, t1 = (i + 1) / seg;
      const w0 = widthFn(t0) * len, w1 = widthFn(t1) * len;
      const fold = o.fold || 0.15;
      const a0 = pts[i].clone().addScaledVector(side, -w0).add(new V3(0, -w0 * fold, 0));
      const b0 = pts[i].clone().addScaledVector(side, w0).add(new V3(0, -w0 * fold, 0));
      const a1 = pts[i + 1].clone().addScaledVector(side, -w1).add(new V3(0, -w1 * fold, 0));
      const b1 = pts[i + 1].clone().addScaledVector(side, w1).add(new V3(0, -w1 * fold, 0));
      const c0 = o.color(t0, 0), c1 = o.color(t1, 0), e0 = o.color(t0, 1), e1 = o.color(t1, 1);
      if (o.vein) {
        // thin midrib strip plus the blade on each side
        const vw = o.vein, m0 = o.color(t0, 0.2), m1 = o.color(t1, 0.2);
        const va0 = new V3().lerpVectors(pts[i], a0, vw), vb0 = new V3().lerpVectors(pts[i], b0, vw);
        const va1 = new V3().lerpVectors(pts[i + 1], a1, vw), vb1 = new V3().lerpVectors(pts[i + 1], b1, vw);
        S.quad(pts[i], pts[i + 1], va1, va0, c0, c1, m1, m0);
        S.quad(va0, va1, a1, a0, m0, m1, e1, e0);
        S.quad(pts[i], vb0, vb1, pts[i + 1], c0, m0, m1, c1);
        S.quad(vb0, b0, b1, vb1, m0, e0, e1, m1);
      } else {
        S.quad(pts[i], pts[i + 1], a1, a0, c0, c1, e1, e0);
        S.quad(pts[i], b0, b1, pts[i + 1], c0, e0, e1, c1);
      }
    }
    return pts;
  }
  function upNormals(g, k = 0.6) {
    const N = g.attributes.normal.array;
    for (let i = 0; i < N.length; i += 3) {
      const nx = N[i] * (1 - k), ny = Math.abs(N[i + 1]) * (1 - k) + k, nz = N[i + 2] * (1 - k);
      const l = Math.hypot(nx, ny, nz) || 1;
      N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
    }
    g.attributes.normal.needsUpdate = true;
    return g;
  }
  const plantMat = () => mat('plant', { side: THREE.DoubleSide, sway: 0.3, flutter: 0.02 });

  function makeFern(v) {
    const r = rng(8000 + v), S = soup();
    const n = 10;
    const dark = L(0x183a16), mid = L(0x2f6424), light = L(0x5e9438);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.4, len = 0.7 + r() * 0.3;
      const d = new V3(Math.cos(a), 0, Math.sin(a)), side = new V3(-d.z, 0, d.x);
      // arching rachis
      const seg = 12, pts = [];
      const lift = 1.5 + r() * 0.5, droop = 2.7;
      let p = new V3(d.x * 0.03, 0.02, d.z * 0.03);
      for (let k = 0; k <= seg; k++) {
        const t = k / seg;
        pts.push(p.clone());
        p = p.clone().add(new V3(d.x, lift - t * droop, d.z).multiplyScalar(len / seg));
      }
      // pinnae: pairs of narrow leaflets, longest in the middle, swept forward
      for (let k = 1; k < seg; k++) {
        const t = k / seg, base = pts[k], fwd = new V3().subVectors(pts[k + 1], pts[k - 1]).normalize();
        const pl = len * 0.2 * Math.sin(Math.min(1, t * 1.1) * Math.PI) + 0.02;
        const pw = pl * 0.22;
        const col = mixc(mid, light, t * 0.7), tipc = mixc(dark, mid, 0.6 + t * 0.4);
        for (const sd of [-1, 1]) {
          const out = side.clone().multiplyScalar(sd).addScaledVector(fwd, 0.45).normalize();
          const tip = base.clone().addScaledVector(out, pl); tip.y -= pl * 0.25;
          const m1 = base.clone().addScaledVector(out, pl * 0.45).addScaledVector(fwd, pw);
          const m2 = base.clone().addScaledVector(out, pl * 0.45).addScaledVector(fwd, -pw);
          S.tri(base, m1, tip, col, col, tipc);
          S.tri(base, tip, m2, col, tipc, col);
        }
      }
    }
    return { parts: [{ geometry: upNormals(S.geo(false), 0.45), material: plantMat(), castShadow: true }], radius: 0 };
  }

  function makeBigleaf(v) {
    const r = rng(8100 + v), S = soup();
    const dark = L(0x0c2c14), mid = L(0x1d5424), light = L(0x3f7c30), vein = L(0x9ac46a);
    const parts = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.5;
      const d = new V3(Math.cos(a), 0, Math.sin(a));
      // petiole
      const h = 0.75 + r() * 0.55;
      const top = new V3(d.x * 0.25, h, d.z * 0.25);
      parts.push(tube([new V3(0, 0, 0), new V3(d.x * 0.08, h * 0.5, d.z * 0.08), top], (k, t) => lerp(0.025, 0.014, t), { radial: 4, color: () => L(0x4a7a2a) }));
      // huge heart-ish leaf drooping outward
      leafStrip(S, top, d, 0.9 + r() * 0.3, (t) => Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI), 0.7) * 0.32 * (1 - t * 0.35), r, {
        seg: 7, lift: 0.5, droop: 1.6, fold: 0.3, vein: 0.07,
        color: (t, e) => (e === 0 ? mixc(vein, light, t * 0.4) : e < 1 ? mixc(mid, light, 0.35 - t * 0.2) : mixc(dark, mid, 0.5 + t * 0.3)),
      });
    }
    const leaves = upNormals(S.geo(false), 0.3);
    return { parts: [{ geometry: merge([leaves, ...parts]), material: plantMat(), castShadow: true }], radius: 0 };
  }

  function makeMushroom(v) {
    const r = rng(8200 + v), gs = [];
    const n = 4;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = i ? 0.06 + r() * 0.07 : 0;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const h = (i ? 0.08 + r() * 0.07 : 0.17), cr = (i ? 0.05 + r() * 0.035 : 0.09);
      const stem = new THREE.CylinderGeometry(cr * 0.28, cr * 0.36, h, 7, 1, true);
      place(stem, x, h / 2, z);
      gs.push(paint(stem, L(0xece2cc)));
      const cap = new THREE.SphereGeometry(cr, 8, 4, 0, TAU, 0, Math.PI * 0.55);
      place(cap, x, h - cr * 0.15, z, (r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3, new V3(1, 0.75, 1));
      gs.push(paint(cap, (px, py, pz, nx, ny) => {
        const base = mixc(L(0x9a4a28), L(0xc87a3a), ny);
        const spot = fbm(px * 90, py * 90, pz * 90, 1) > 0.35 ? 1 : 0;
        return mixc(base, L(0xf2eadc), spot * 0.85 * ny);
      }));
      const under = new THREE.CircleGeometry(cr * 0.95, 8);
      place(under, x, h - cr * 0.12, z, Math.PI / 2, 0, 0);
      gs.push(paint(under, L(0xd8c8a8)));
    }
    return { parts: [{ geometry: merge(gs), material: mat('plainStd', { std: true, roughness: 0.7 }), castShadow: true }], radius: 0 };
  }

  function makeCattail(v) {
    const r = rng(8300 + v), S = soup(), gs = [];
    const dark = L(0x3d5a26), light = L(0x8aa856);
    for (let i = 0; i < 14; i++) {
      const a = r() * TAU, d = r() * 0.15;
      const base = new V3(Math.cos(a) * d, 0, Math.sin(a) * d);
      const dir = new V3(Math.cos(a) * 0.15 + (r() - 0.5) * 0.2, 0, Math.sin(a) * 0.15 + (r() - 0.5) * 0.2);
      const len = 1.0 + r() * 0.5;
      // reed blade: tall thin, grows mostly up
      const seg = 5, pts = [];
      let p = base.clone();
      const side = new V3(-dir.z, 0, dir.x).normalize();
      for (let k = 0; k <= seg; k++) {
        const t = k / seg;
        pts.push(p.clone());
        p = p.clone().add(new V3(dir.x * (0.3 + t * 2), 1, dir.z * (0.3 + t * 2)).multiplyScalar(len / seg));
      }
      for (let k = 0; k < seg; k++) {
        const w0 = 0.016 * (1 - k / seg) + 0.002, w1 = 0.016 * (1 - (k + 1) / seg) + 0.002;
        const c0 = mixc(dark, light, k / seg), c1 = mixc(dark, light, (k + 1) / seg);
        S.quad(pts[k].clone().addScaledVector(side, -w0), pts[k].clone().addScaledVector(side, w0), pts[k + 1].clone().addScaledVector(side, w1), pts[k + 1].clone().addScaledVector(side, -w1), c0, c0, c1, c1);
      }
    }
    // stalks with brown heads
    for (let i = 0; i < 4; i++) {
      const a = r() * TAU, d = r() * 0.1;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 1.1 + r() * 0.25;
      const tx = x + (r() - 0.5) * 0.1, tz = z + (r() - 0.5) * 0.1;
      gs.push(tube([new V3(x, 0, z), new V3((x + tx) / 2, h * 0.5, (z + tz) / 2), new V3(tx, h + 0.18, tz)], 0.007, { radial: 4, color: () => L(0x6a7a3a) }));
      const head = new THREE.CylinderGeometry(0.024, 0.024, 0.16, 7, 3);
      eachVertex(head, (p) => { const k = 1 - Math.pow(Math.abs(p.y) / 0.08, 4) * 0.35; p.x *= k; p.z *= k; });
      place(head, tx, h, tz);
      gs.push(paint(head, (px, py, pz) => mixc(L(0x4a2c18), L(0x6e4426), fbm(px * 200, py * 60, pz * 200, 1) * 0.5 + 0.5)));
    }
    const reeds = upNormals(S.geo(false), 0.5);
    return { parts: [{ geometry: merge([reeds, ...gs]), material: mat('reed', { side: THREE.DoubleSide, sway: 0.25, flutter: 0.01 }), castShadow: true }], radius: 0 };
  }

  function makeLily(v) {
    const r = rng(8400 + v), gs = [];
    const R = 0.175, n = 20, S = soup();
    const notch = 0.35;
    const ctr = new V3(0, 0.012, 0);
    for (let i = 0; i < n; i++) {
      const a0 = notch / 2 + (i / n) * (TAU - notch), a1 = notch / 2 + ((i + 1) / n) * (TAU - notch);
      const r0 = R * (1 + 0.04 * Math.sin(a0 * 5)), r1 = R * (1 + 0.04 * Math.sin(a1 * 5));
      const p0 = new V3(Math.cos(a0) * r0, 0.012 + 0.006 * Math.sin(a0 * 3), Math.sin(a0) * r0);
      const p1 = new V3(Math.cos(a1) * r1, 0.012 + 0.006 * Math.sin(a1 * 3), Math.sin(a1) * r1);
      const cE = mixc(L(0x245a1e), L(0x4a8030), 0.4 + 0.3 * Math.sin(a0 * 7)), cC = L(0x3a7426);
      S.tri(ctr, p1, p0, cC, cE, cE);
    }
    const pad = S.geo(false);
    gs.push(pad);
    if (v === 1) {
      // water lily: two rings of pointed pink petals and a yellow center
      for (let ring = 0; ring < 2; ring++) {
        const np = 8, len = ring ? 0.08 : 0.105, up = ring ? 1.1 : 0.6;
        for (let i = 0; i < np; i++) {
          const a = (i / np) * TAU + ring * 0.4;
          const petal = soup();
          const b = new V3(0.02, 0.02, 0), d = new V3(Math.cos(a), 0, Math.sin(a));
          const s = new V3(-d.z, 0, d.x);
          const tip = new V3(Math.cos(a) * len, 0.02 + up * len * 0.6, Math.sin(a) * len);
          const m = new V3(Math.cos(a) * len * 0.5, 0.02 + up * len * 0.25, Math.sin(a) * len * 0.5);
          const cb = L(0xf6d8e6), ct = L(0xe86aa0);
          petal.tri(new V3(0, 0.02 + ring * 0.01, 0), m.clone().addScaledVector(s, len * 0.22), tip, cb, mixc(cb, ct, 0.5), ct);
          petal.tri(new V3(0, 0.02 + ring * 0.01, 0), tip, m.clone().addScaledVector(s, -len * 0.22), cb, ct, mixc(cb, ct, 0.5));
          gs.push(upNormals(petal.geo(false), 0.5));
        }
      }
      gs.push(paint(place(new THREE.IcosahedronGeometry(0.022, 1), 0, 0.035, 0), L(0xf2c43a)));
    }
    return { parts: [{ geometry: merge(gs), material: mat('lily', { side: THREE.DoubleSide, std: true, roughness: 0.45 }), castShadow: false }], radius: 0 };
  }

  function makeHay(v) {
    const R = 0.6, W = 1.2, gs = [];
    const cyl = new THREE.CylinderGeometry(R, R, W, 18, 1, true);
    gs.push(paint(cyl, (x, y, z) => mixc(L(0xb8963e), L(0xdcc272), fbm(x * 6, y * 2, z * 6, 2) * 0.6 + 0.5)));
    for (const s of [-1, 1]) {
      // end faces: spiral shading, slightly domed
      const S = soup(), n = 18, rings = 4;
      for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU, r0 = (k / rings) * R, r1 = ((k + 1) / rings) * R;
        const dome = (rr) => (1 - (rr / R) * (rr / R)) * 0.04;
        const P = (rr, a) => new V3(Math.cos(a) * rr, s * (W / 2 + dome(rr)), Math.sin(a) * rr);
        const col = (rr, a) => mulc(mixc(L(0xc8a650), L(0xe6d08a), 0.5 + 0.5 * Math.sin(rr * 40 + a * 1.0)), 0.85 + 0.15 * (rr / R));
        const A = P(r0, a0), B = P(r1, a0), Cq = P(r1, a1), D = P(r0, a1);
        if (s > 0) S.quad(A, D, Cq, B, col(r0, a0), col(r0, a1), col(r1, a1), col(r1, a0));
        else S.quad(A, B, Cq, D, col(r0, a0), col(r1, a0), col(r1, a1), col(r0, a1));
      }
      gs.push(S.geo(false));
    }
    const g = merge(gs);
    g.rotateZ(Math.PI / 2);
    g.translate(0, R, 0);
    boxUV(g, 1.2);
    return { parts: [{ geometry: g, material: mat('straw', { map: TX.straw() }), castShadow: true }], radius: 0.55 };
  }

  const PUFF = [[0xf6b8d2, 0xd884ae], [0xd6c2f4, 0xa98ad8], [0xbdeed6, 0x7ccaa6], [0xfbe9a8, 0xe6c46a]];
  function makePuff(v) {
    const r = rng(8500 + v * 7), h = 4;
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new V3(Math.sin(t * 3 + v) * 0.25 * t, t * 2.4, Math.cos(t * 2 + v) * 0.15 * t)); }
    const trunk = tube(pts, flareRad(0.16, 0.08, 0.5), { radial: 7, vLen: 1, color: (t) => mixc(L(0xb69a86), L(0xe2d2c4), t) });
    const top = pts[pts.length - 1];
    const clumps = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + r() * 0.5;
      clumps.push({ x: top.x + Math.cos(a) * 0.75, y: 2.75 + r() * 0.3, z: top.z + Math.sin(a) * 0.75, r: 0.62 + r() * 0.12, amp: 0.12, fq: 1.6, off: r() * 30, detail: 2 });
    }
    clumps.push({ x: top.x, y: 3.25, z: top.z, r: 0.8, amp: 0.1, fq: 1.4, off: r() * 30, detail: 2 });
    const pal = PUFF[v % 4];
    const light = L(pal[0]), dark = L(pal[1]);
    const leaves = crown(clumps, { center: new V3(top.x, 2.95, top.z), radii: { x: 1.4, y: 0.95, z: 1.4 }, dark, mid: mixc(dark, light, 0.6), light: mixc(light, [1, 1, 1], 0.35), seed: v + 70, bend: 0.65, cards: { count: 170, size: 0.75, push: 0.05 }, coreK: 0.62 });
    return {
      parts: [
        { geometry: trunk, material: mat('puffTrunk', { std: true, roughness: 0.8 }), castShadow: true },
        leafPart(leaves, 'puffCards', TX.fluff(), 0.01, 0.01, { plainCards: true }),
      ],
      radius: 0.2,
      ...climbInfo(pts, top.y - 0.15, 0.085),
    };
  }

  function makeStump(v) {
    const r = rng(8600 + v), gs = [];
    const R = 0.38, H = 0.45;
    const cyl = new THREE.CylinderGeometry(R, R * 1.15, H, 12, 3, true);
    eachVertex(cyl, (p) => {
      const a = Math.atan2(p.z, p.x), t = (p.y + H / 2) / H;
      const k = 1 + 0.06 * Math.sin(a * 7) + 0.4 * Math.pow(1 - t, 3) * (0.6 + 0.4 * Math.cos(a * 4));
      p.x *= k; p.z *= k;
      if (t > 0.9) p.y += 0.04 * Math.sin(a * 3);
    });
    place(cyl, 0, H / 2, 0);
    gs.push(paint(cyl, (x, y, z) => mixc(mixc(C.barkDark, C.bark, fbm(x * 8, y * 3, z * 8, 2) + 0.5), L(0x4f6a2c), (1 - smooth(0, 0.25, y)) * 0.5)));
    const S = soup(), n = 12, rings = 3;
    for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU, r0 = (k / rings) * R * 1.04, r1 = ((k + 1) / rings) * R * 1.04;
      const y = (rr, a) => H + (rr / R) * 0.04 * Math.sin(a * 3) - (1 - rr / R) * 0.015;
      const col = (rr) => mixc(L(0xc8a676), L(0x9c7a4c), 0.5 + 0.5 * Math.sin(rr * 90));
      const P = (rr, a) => new V3(Math.cos(a) * rr * (1 + 0.06 * Math.sin(a * 7)), y(rr, a), Math.sin(a) * rr * (1 + 0.06 * Math.sin(a * 7)));
      S.quad(P(r0, a0), P(r0, a1), P(r1, a1), P(r1, a0), col(r0), col(r0), col(r1), col(r1));
    }
    gs.push(S.geo(false));
    const g = merge(gs);
    boxUV(g, 2);
    return { parts: [{ geometry: g, material: barkMat(), castShadow: true }], radius: 0.42 };
  }

  function makeLog(v) {
    const r = rng(8700 + v), gs = [];
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new V3(-1.5 + t * 3, 0.24 + Math.sin(t * Math.PI) * 0.02, Math.sin(t * 2.5) * 0.08)); }
    gs.push(tube(pts, (i, t, a) => (0.24 - t * 0.04) * (1 + 0.05 * Math.sin(a * 6 + t * 10)), {
      radial: 10, vLen: 1, uRep: 2, cap: 'both', capColor: L(0x9a7a50),
      color: (t, a, p) => {
        const top = smooth(-0.2, 0.9, Math.sin(a) * Math.sign(Math.sin(a)) * (Math.sin(a) > 0 ? 1 : 0));
        const n = fbm(p.x * 3, p.y * 3, p.z * 3, 2);
        const mossy = smooth(0.35, 0.75, (p.y - 0.24) / 0.24 + n * 0.9) * smooth(-0.2, 0.3, fbm(p.x * 1.3 + 4, 0, p.z, 2));
        const grain = 0.85 + 0.15 * Math.sin(a * 9 + p.x * 3);
        return mixc(mulc(mixc(C.barkDark, C.bark, n + 0.6), grain), mixc(L(0x3f6a22), L(0x6a9a3a), n + 0.5), mossy * 0.9);
      },
    }));
    // a broken branch stub and a couple of moss tufts
    const a = r() * TAU;
    gs.push(tube([new V3(0.4, 0.3, 0.1), new V3(0.55, 0.55, 0.25)], (i, t) => lerp(0.06, 0.04, t), { radial: 5, cap: 'end', color: () => C.bark }));
    const g = merge(gs);
    eachVertex(g, (p) => { if (p.y < 0.02) p.y = 0.02 + (p.y - 0.02) * 0.2; });
    return { parts: [{ geometry: g, material: barkMat(), castShadow: true }], radius: 0.3 };
  }

  function makeFlower(v) {
    const r = rng(8800 + v), stemGs = [];
    const h = 0.22;
    const top = new V3(0.01, h, 0.005);
    stemGs.push(tube([new V3(0, 0, 0), new V3(0.008, h * 0.5, 0), top], 0.004, { radial: 4, color: () => L(0x3f7a2a) }));
    const S = soup();
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI + r();
      leafStrip(S, new V3(0, 0.03 + i * 0.03, 0), new V3(Math.cos(a), 0, Math.sin(a)), 0.09, (t) => Math.sin(t * Math.PI) * 0.18, r, { seg: 4, lift: 0.9, droop: 1.6, color: (t) => mixc(L(0x2f6a22), L(0x6a9a3a), t) });
    }
    stemGs.push(upNormals(S.geo(false), 0.5));
    const stem = setTint(merge(stemGs), 0);
    // petals: white in vertex color, tinted by instanceColor through the tint attribute
    const P = soup(), np = 8, pl = 0.05;
    for (let i = 0; i < np; i++) {
      const a = (i / np) * TAU;
      const d = new V3(Math.cos(a), 0, Math.sin(a)), s = new V3(-d.z, 0, d.x);
      const b = top.clone().add(new V3(0, 0.004, 0));
      const tip = top.clone().addScaledVector(d, pl).add(new V3(0, 0.012, 0));
      const m1 = top.clone().addScaledVector(d, pl * 0.6).addScaledVector(s, pl * 0.26).add(new V3(0, 0.014, 0));
      const m2 = top.clone().addScaledVector(d, pl * 0.6).addScaledVector(s, -pl * 0.26).add(new V3(0, 0.014, 0));
      const cw = [0.52, 0.52, 0.52], cb = [0.4, 0.4, 0.4];
      P.tri(b, m1, tip, cb, cw, cw);
      P.tri(b, tip, m2, cb, cw, cw);
    }
    const petals = setTint(upNormals(P.geo(false), 0.7), 1);
    const eye = setTint(paint(place(new THREE.IcosahedronGeometry(0.014, 1), top.x, top.y + 0.012, top.z, 0, 0, 0, new V3(1, 0.6, 1)), L(0xf0b830)), 0);
    return { parts: [{ geometry: merge([stem, petals, eye]), material: mat('flower', { side: THREE.DoubleSide, tinted: true, sway: 3.0, flutter: 0.004 }), castShadow: false }], radius: 0 };
  }

  /* ============================================================
     round 19: wildflowers that look like the real ones, for the fields of the Land and the Meadow: oxeye daisies,
     dandelions (with a seed clock), buttercups, clover (white, or pink red clover) and lupines, grown as three kinds
     of plant (prop 'wild' 0: daisies with buttercups, 1: a dandelion with clover, 2: lupines), one draw call each.
     Each is a few small cards cut from one picture of the flower heads and leaves (alpha cut, 512 x 384), on thin
     stems, about 40 to 60 triangles. The cells: 0 daisy, 1 dandelion, 2 buttercup (seen from above), 3 seed clock, 4 red clover head,
     5 lupine spike (light, tinted per plant), 6 clover leaves, 7 white clover head and stem green, 8 dandelion leaf,
     9 narrow leaf, 10 lupine leaf.
     ============================================================ */
  const WF_C = 4, WF_R = 3;
  const wfUV = (k, x0 = 0, y0 = 0, x1 = 1, y1 = 1) => { const c = k % WF_C, rw = Math.floor(k / WF_C); return [(c + x0) / WF_C, 1 - (rw + y1) / WF_R, (c + x1) / WF_C, 1 - (rw + y0) / WF_R]; };
  TX.wild = () => canvasTex('wildflowers19', 512, 384, (c, w, h, r) => {
    c.clearRect(0, 0, w, h);
    const Q = 128, O = (k) => [(k % WF_C) * Q, Math.floor(k / WF_C) * Q];
    const rgb = (R, G, B, a = 1) => `rgba(${R | 0},${G | 0},${B | 0},${a})`;
    const ell = (x, y, rx, ry, a, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), a, 0, TAU); c.fill(); };
    // 0 oxeye daisy from above: a ring of narrow white rays, gray toward the base, a domed golden disc
    { const [ox, oy] = O(0), cx = ox + 64, cy = oy + 64;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + (r() - 0.5) * 0.12, len = 26 + r() * 6, rr = 14 + len / 2;
        const g = c.createLinearGradient(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12, cx + Math.cos(a) * (14 + len), cy + Math.sin(a) * (14 + len));
        g.addColorStop(0, rgb(196, 196, 186)); g.addColorStop(0.35, rgb(246, 246, 240)); g.addColorStop(1, rgb(252, 252, 248));
        ell(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, len / 2, 4.2 + r() * 1.2, a, g);
        c.strokeStyle = rgb(210, 210, 200, 0.6); c.lineWidth = 0.6; c.beginPath(); c.moveTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16); c.lineTo(cx + Math.cos(a) * (rr + len * 0.35), cy + Math.sin(a) * (rr + len * 0.35)); c.stroke();
      }
      const g = c.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, 15); g.addColorStop(0, rgb(250, 206, 60)); g.addColorStop(0.7, rgb(226, 160, 20)); g.addColorStop(1, rgb(170, 110, 10));
      ell(cx, cy, 15, 15, 0, g);
      for (let i = 0; i < 70; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 13; ell(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1, 1, 0, rgb(160, 100, 10, 0.6)); }
    }
    // 1 dandelion from above: many strap shaped florets in rings, longest outside, deeper orange in the middle
    { const [ox, oy] = O(1), cx = ox + 64, cy = oy + 64;
      for (let ring = 0; ring < 6; ring++) {
        const R = 50 - ring * 8, n = 46 - ring * 5;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + ring * 0.37 + r() * 0.1, len = 12 + r() * 6, d = R - len / 2, k = ring / 6;
          ell(cx + Math.cos(a) * d, cy + Math.sin(a) * d, len / 2, 2.6, a, rgb(250 - k * 10, 210 - k * 50, 40 - k * 20));
          ell(cx + Math.cos(a) * (d - len * 0.2), cy + Math.sin(a) * (d - len * 0.2), len * 0.25, 1.2, a, rgb(200, 140, 10, 0.4));
        }
      }
      ell(cx, cy, 7, 7, 0, rgb(214, 130, 12));
    }
    // 2 buttercup from above: five broad glossy overlapping petals, a green knob ringed with stamens
    { const [ox, oy] = O(2), cx = ox + 64, cy = oy + 64;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU - Math.PI / 2;
        const g = c.createRadialGradient(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 2, cx + Math.cos(a) * 24, cy + Math.sin(a) * 24, 32);
        g.addColorStop(0, rgb(255, 238, 90)); g.addColorStop(0.5, rgb(246, 206, 16)); g.addColorStop(1, rgb(212, 160, 0));
        ell(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 27, 24, a, g);
        ell(cx + Math.cos(a) * 19 - 3, cy + Math.sin(a) * 19 - 3, 9, 5, a, rgb(255, 250, 200, 0.55));
      }
      ell(cx, cy, 10, 10, 0, rgb(150, 160, 50));
      for (let i = 0; i < 40; i++) { const a = r() * TAU, d = 9 + r() * 6; ell(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.6, 1.6, 0, rgb(250, 200, 30)); }
    }
    // 3 dandelion seed clock: a ball of fine white parachutes
    { const [ox, oy] = O(3), cx = ox + 64, cy = oy + 64;
      c.lineCap = 'round';
      for (let i = 0; i < 260; i++) {
        const a = r() * TAU, z = r() * 2 - 1, d = 46 * Math.sqrt(1 - z * z) * (0.85 + r() * 0.15), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        c.strokeStyle = rgb(236, 236, 232, 0.55); c.lineWidth = 0.7; c.beginPath(); c.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6); c.lineTo(x, y); c.stroke();
        ell(x, y, 2.4, 2.4, 0, rgb(250, 250, 246, 0.7));
      }
      ell(cx, cy, 6, 6, 0, rgb(140, 110, 70));
    }
    // 4 red clover head from the side: a round head of pink purple tubes, paler tips, two leaves under it
    { const [ox, oy] = O(4), cx = ox + 64, cy = oy + 60;
      for (let i = 0; i < 150; i++) {
        const a = -Math.PI * r(), d = Math.sqrt(r()) * 36, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 1.15 + 10;
        ell(x, y, 2.4, 6, a + Math.PI / 2, rgb(190 + r() * 30, 70 + r() * 30, 130 + r() * 30));
        ell(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 1.6, 2.4, a + Math.PI / 2, rgb(240, 170, 210, 0.8));
      }
      for (let i = 0; i < 40; i++) { const a = Math.PI * r(), d = 20 + r() * 14; ell(cx + Math.cos(a) * d, cy + 10 + Math.sin(a) * 8, 2.4, 5, a, rgb(170, 60, 110)); }
      for (const sd of [-1, 1]) ell(cx + sd * 22, cy + 34, 18, 7, sd * 0.35, rgb(70, 112, 50));
    }
    // 5 lupine spike from the side: whorls of pea flowers up a tapering spike, light (tinted per plant), green buds on top
    { const [ox, oy] = O(5), cx = ox + 64;
      for (let y = 122; y > 8; y -= 4.2) {
        const t = (122 - y) / 114, R = 22 * (1 - t * 0.85) + 3, bud = t > 0.78;
        for (const sd of [-1, 0, 1]) {
          const x = cx + sd * R * (0.65 + r() * 0.3), yy = oy + y + (r() - 0.5) * 2;
          if (bud) { ell(x * 0.6 + cx * 0.4, yy, 3, 3.6, 0, rgb(150, 170, 120)); continue; }
          ell(x, yy, 6.2, 4.6, sd * 0.4, rgb(214, 204, 236));
          ell(x - sd * 2, yy - 2.4, 4.4, 3.2, sd * 0.4, rgb(248, 246, 252));
        }
      }
      c.strokeStyle = rgb(90, 120, 70); c.lineWidth = 2.5; c.beginPath(); c.moveTo(cx, oy + 127); c.lineTo(cx, oy + 100); c.stroke();
    }
    // 6 white clover leaves from above: three rounded leaflets with the pale chevron
    { const [ox, oy] = O(6), cx = ox + 64, cy = oy + 64;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU - Math.PI / 2, lx = cx + Math.cos(a) * 26, ly = cy + Math.sin(a) * 26;
        for (const sd of [-1, 1]) ell(lx + Math.cos(a + sd * 1.57) * 8, ly + Math.sin(a + sd * 1.57) * 8, 18, 16, a + sd * 0.25, rgb(58, 108, 42));
        c.strokeStyle = rgb(170, 200, 150, 0.85); c.lineWidth = 2.2; c.beginPath();
        c.moveTo(lx + Math.cos(a + 2.2) * 12, ly + Math.sin(a + 2.2) * 12); c.lineTo(lx + Math.cos(a) * 4, ly + Math.sin(a) * 4); c.lineTo(lx + Math.cos(a - 2.2) * 12, ly + Math.sin(a - 2.2) * 12); c.stroke();
        c.strokeStyle = rgb(40, 80, 30, 0.6); c.lineWidth = 1; c.beginPath(); c.moveTo(cx, cy); c.lineTo(lx + Math.cos(a) * 20, ly + Math.sin(a) * 20); c.stroke();
      }
    }
    // 7 white clover head from the side (top half) over plain stem green (bottom part)
    { const [ox, oy] = O(7), cx = ox + 64, cy = oy + 34;
      for (let i = 0; i < 120; i++) {
        const a = -Math.PI * 1.1 * r() + 0.05, d = Math.sqrt(r()) * 26, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 1.05 + 6;
        ell(x, y, 2, 5, a + Math.PI / 2, rgb(236, 232, 220)); ell(x - Math.cos(a) * 3, y - Math.sin(a) * 3, 1.4, 2.6, a + Math.PI / 2, rgb(220, 196, 190, 0.8));
      }
      const g = c.createLinearGradient(ox, 0, ox + Q, 0); g.addColorStop(0, rgb(56, 92, 40)); g.addColorStop(0.5, rgb(84, 122, 58)); g.addColorStop(1, rgb(56, 92, 40));
      c.fillStyle = g; c.fillRect(ox, oy + 72, Q, 56);
    }
    // 8 dandelion leaf: long, with backward pointing teeth, a pale midrib (base at the bottom)
    { const [ox, oy] = O(8), cx = ox + 64, pts = [];
      for (let k = 0; k <= 9; k++) { const t = k / 9; pts.push([oy + 126 - t * 118, 22 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.9) + 2, k % 2 ? 0.45 : 1]); }
      c.fillStyle = rgb(58, 104, 40); c.beginPath(); c.moveTo(cx, oy + 126);
      for (const [y, wd, f] of pts) c.lineTo(cx + wd * f, y);
      for (const [y, wd, f] of pts.slice().reverse()) c.lineTo(cx - wd * f, y + 3);
      c.closePath(); c.fill();
      c.strokeStyle = rgb(150, 180, 110); c.lineWidth = 2.4; c.beginPath(); c.moveTo(cx, oy + 126); c.lineTo(cx, oy + 14); c.stroke();
    }
    // 9 narrow leaf (daisies, buttercups): lance shaped with a midrib
    { const [ox, oy] = O(9), cx = ox + 64;
      const g = c.createLinearGradient(cx - 16, 0, cx + 16, 0); g.addColorStop(0, rgb(50, 92, 36)); g.addColorStop(0.5, rgb(80, 128, 54)); g.addColorStop(1, rgb(44, 84, 32));
      c.fillStyle = g; c.beginPath(); c.moveTo(cx, oy + 126); c.quadraticCurveTo(cx + 34, oy + 70, cx, oy + 6); c.quadraticCurveTo(cx - 34, oy + 70, cx, oy + 126); c.fill();
      c.strokeStyle = rgb(130, 165, 100); c.lineWidth = 1.6; c.beginPath(); c.moveTo(cx, oy + 124); c.lineTo(cx, oy + 14); c.stroke();
    }
    // 10 lupine leaf from above: a fan of nine narrow leaflets
    { const [ox, oy] = O(10), cx = ox + 64, cy = oy + 64;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + r() * 0.1;
        ell(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, 28, 7.5, a, rgb(58 + r() * 14, 100 + r() * 16, 50));
        c.strokeStyle = rgb(120, 150, 100, 0.8); c.lineWidth = 1; c.beginPath(); c.moveTo(cx + Math.cos(a) * 5, cy + Math.sin(a) * 5); c.lineTo(cx + Math.cos(a) * 54, cy + Math.sin(a) * 54); c.stroke();
      }
      ell(cx, cy, 4, 4, 0, rgb(60, 90, 50));
    }
  }, { clamp: true, srgb: true });
  function makeWild(v) {
    // S: stems and leaves, T: flower heads (tinted per plant where the kind is: clover and lupines)
    const r = rng(19190 + v * 17);
    let S = soup(), T = soup();
    const up = new V3(0, 1, 0), stemUV = wfUV(7, 0.4, 0.7, 0.6, 0.95);
    const col = (k) => [k, k, k];
    const at = (x, y, z) => new V3(x, y, z);
    // a card: corners around center p, spanned by unit vectors e1, e2 (half sizes a, b), uv rect q
    const card = (D, p, e1, e2, a, b, q, c0, c1 = c0) => D.quad(
      p.clone().addScaledVector(e1, -a).addScaledVector(e2, -b), p.clone().addScaledVector(e1, a).addScaledVector(e2, -b),
      p.clone().addScaledVector(e1, a).addScaledVector(e2, b), p.clone().addScaledVector(e1, -a).addScaledVector(e2, b),
      c0, c0, c1, c1, [q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]);
    // a stem from base through mid to top: a thin strip facing a random way
    const stem = (base, mid, top, wd = 0.0035) => {
      const a = r() * Math.PI, sd = new V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(wd), pts = [base, mid, top];
      for (let i = 0; i < 2; i++) S.quad(pts[i].clone().sub(sd), pts[i].clone().add(sd), pts[i + 1].clone().add(sd), pts[i + 1].clone().sub(sd), col(0.8), col(0.8), col(1), col(1), [stemUV[0], stemUV[1]], [stemUV[2], stemUV[1]], [stemUV[2], stemUV[3]], [stemUV[0], stemUV[3]]);
    };
    // a flat head (seen from above) at p, tilted a little to one side
    const flatHead = (D, p, size, k, tilt) => {
      const ta = r() * TAU, n = new V3(Math.cos(ta) * Math.sin(tilt), Math.cos(tilt), Math.sin(ta) * Math.sin(tilt));
      const e1 = new V3(1, 0, 0).cross(n).normalize(), e2 = n.clone().cross(e1).normalize();
      const rot = r() * TAU, c1 = e1.clone().multiplyScalar(Math.cos(rot)).addScaledVector(e2, Math.sin(rot)), c2 = n.clone().cross(c1).normalize();
      card(D, p, c1, c2, size / 2, size / 2, wfUV(k), col(1));
    };
    // a head seen from the side: two crossed upright cards
    const sideHead = (D, p, wd, ht, q) => { const a = r() * Math.PI; for (let i = 0; i < 2; i++) { const e = new V3(Math.cos(a + i * Math.PI / 2), 0, Math.sin(a + i * Math.PI / 2)); card(D, p, e, up, wd / 2, ht / 2, q, col(0.85), col(1)); } };
    // a leaf lying out from the base at angle a, rising by lift radians
    const leaf = (base, a, len, wd, lift, k) => {
      const out = new V3(Math.cos(a) * Math.cos(lift), Math.sin(lift), Math.sin(a) * Math.cos(lift)), sd = new V3(-Math.sin(a), 0, Math.cos(a));
      card(S, base.clone().addScaledVector(out, len / 2), sd, out, wd / 2, len / 2, wfUV(k), col(0.75), col(1));
    };
    // a leaf held flat-ish at p, facing up tilted by tl toward angle a
    const flatLeaf = (p, a, tl, size, k, shade) => {
      const n = new V3(Math.cos(a) * Math.sin(tl), Math.cos(tl), Math.sin(a) * Math.sin(tl)), e1 = new V3(-Math.sin(a), 0, Math.cos(a)), e2 = n.clone().cross(e1).normalize();
      card(S, p, e1, e2, size / 2, size / 2, wfUV(k), col(shade));
    };
    const species = (k) => {
    if (k === 0) {
      // oxeye daisies: three stems from one clump, narrow leaves at the base
      for (let i = 0; i < 3; i++) {
        const a = r() * TAU, d = 0.02 + r() * 0.04, bx = Math.cos(a) * d, bz = Math.sin(a) * d, hh = 0.26 + r() * 0.16;
        const top = at(bx + (r() - 0.5) * 0.06, hh, bz + (r() - 0.5) * 0.06);
        stem(at(bx, 0, bz), at(bx + (top.x - bx) * 0.3, hh * 0.5, bz + (top.z - bz) * 0.3), top);
        flatHead(T, top.clone().add(at(0, 0.004, 0)), 0.05 + r() * 0.012, 0, 0.25 + r() * 0.35);
      }
      for (let i = 0; i < 5; i++) leaf(at(0, 0, 0), r() * TAU, 0.08 + r() * 0.04, 0.018, 0.5 + r() * 0.5, 9);
    } else if (k === 1) {
      // dandelion: a flat rosette of toothed leaves, two flowers and a seed clock on a taller stem
      for (let i = 0; i < 6; i++) leaf(at(0, 0.005, 0), (i / 6) * TAU + r() * 0.5, 0.13 + r() * 0.06, 0.045, 0.12 + r() * 0.2, 8);
      for (let i = 0; i < 2; i++) {
        const a = r() * TAU, hh = 0.1 + r() * 0.08, top = at(Math.cos(a) * 0.04, hh, Math.sin(a) * 0.04);
        stem(at(0, 0, 0), at(top.x * 0.5, hh * 0.55, top.z * 0.5), top, 0.003);
        flatHead(T, top.clone().add(at(0, 0.004, 0)), 0.042 + r() * 0.008, 1, 0.2 + r() * 0.3);
      }
      const ct = at((r() - 0.5) * 0.05, 0.24 + r() * 0.06, (r() - 0.5) * 0.05);
      stem(at(0, 0, 0), at(ct.x * 0.5, ct.y * 0.5, ct.z * 0.5), ct, 0.0028);
      sideHead(T, ct.clone().add(at(0, 0.012, 0)), 0.05, 0.05, wfUV(3));
    } else if (k === 2) {
      // buttercups: a branching stem with three cupped flowers, lobed leaves low down
      const hh = 0.34 + r() * 0.1, fork = at((r() - 0.5) * 0.03, hh * 0.6, (r() - 0.5) * 0.03);
      stem(at(0, 0, 0), at(fork.x * 0.5, hh * 0.3, fork.z * 0.5), fork);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + r(), top = at(fork.x + Math.cos(a) * (0.04 + r() * 0.04), hh * (0.8 + r() * 0.25), fork.z + Math.sin(a) * (0.04 + r() * 0.04));
        stem(fork, fork.clone().lerp(top, 0.5).add(at(0, 0.01, 0)), top, 0.0025);
        flatHead(T, top.clone().add(at(0, 0.004, 0)), 0.028 + r() * 0.006, 2, 0.2 + r() * 0.4);
      }
      for (let i = 0; i < 3; i++) { const a = r() * TAU; flatLeaf(at(Math.cos(a) * 0.04, 0.05 + r() * 0.04, Math.sin(a) * 0.04), a, 0.3 + r() * 0.3, 0.06, 10, 0.8); }
    } else if (k === 3) {
      // clover: a low patch of three part leaves and round flower heads (white, or pink for red clover: the tint)
      for (let i = 0; i < 9; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.1, y = 0.025 + r() * 0.045;
        flatLeaf(at(Math.cos(a) * d, y, Math.sin(a) * d), r() * TAU, r() * 0.4, 0.032 + r() * 0.014, 6, 0.7 + y * 4);
      }
      for (let i = 0; i < 3; i++) {
        const a = r() * TAU, d = r() * 0.08, top = at(Math.cos(a) * d, 0.09 + r() * 0.06, Math.sin(a) * d);
        stem(at(top.x * 0.8, 0, top.z * 0.8), at(top.x, top.y * 0.5, top.z), top, 0.002);
        sideHead(T, top.clone().add(at(0, 0.006, 0)), 0.024, 0.024, wfUV(7, 0.25, 0.02, 0.75, 0.52));
      }
    } else {
      // lupines: two or three tall spikes of pea flowers over a ring of fan shaped leaves
      const n = 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const a = r() * TAU, d = 0.03 + r() * 0.05, bx = Math.cos(a) * d, bz = Math.sin(a) * d, hh = 0.34 + r() * 0.16, sh = 0.2 + r() * 0.08;
        const top = at(bx + (r() - 0.5) * 0.04, hh, bz + (r() - 0.5) * 0.04);
        stem(at(bx, 0, bz), at(bx, hh * 0.5, bz), top, 0.004);
        sideHead(T, top.clone().add(at(0, sh / 2 - 0.02, 0)), 0.075, sh, wfUV(5));
      }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r() * 0.4, d = 0.05 + r() * 0.05, y = 0.08 + r() * 0.12; flatLeaf(at(Math.cos(a) * d, y, Math.sin(a) * d), a, 0.15 + r() * 0.3, 0.09, 10, 0.75 + y); }
    }
    };
    // three kinds of plant, so three draw calls: 0 oxeye daisies with buttercups, 1 a dandelion with white clover
    // (or pink red clover: the tint), 2 lupines
    const gs = [];
    for (const [k, ox, oz] of [[[0, -0.07, -0.03], [2, 0.1, 0.06]], [[1, -0.06, 0.02], [3, 0.12, -0.05]], [[4, 0, 0]]][v]) {
      S = soup(); T = soup();
      species(k);
      const a = setTint(upNormals(S.geo(false), 0.6), 0), b = setTint(upNormals(T.geo(false), 0.75), k >= 3 ? 1 : 0);
      a.translate(ox, 0, oz); b.translate(ox, 0, oz);
      gs.push(a, b);
    }
    const g = merge(gs);
    return { parts: [{ geometry: g, material: mat('wildflower', { map: TX.wild(), alphaTest: 0.5, side: THREE.DoubleSide, tinted: true, sway: 3.0, flutter: 0.004 }), castShadow: false }], radius: 0 };
  }

  const PROPS = { birch: makeBirch, maple: makeMaple, willow: makeWillow, giant: makeGiant, pumpkin: makePumpkin, cornstalk: makeCornstalk, oak: makeOak, apple: makeApple, pine: makePine, palm: makePalm, dead: makeDead, bush: makeBush, rock: makeRock, fern: makeFern, bigleaf: makeBigleaf, mushroom: makeMushroom, cattail: makeCattail, lily: makeLily, hay: makeHay, puff: makePuff, stump: makeStump, log: makeLog, flower: makeFlower, wild: makeWild };
  const VARIANTS = { oak: 3, apple: 2, pine: 3, palm: 2, dead: 2, bush: 3, rock: 3, puff: 4, lily: 2, birch: 2, maple: 3, willow: 2, giant: 1, pumpkin: 3, wild: 3 };
  const propCache = {};
  function prop(type, variant = 0) {
    const make = PROPS[type];
    if (!make) throw new Error('Env.prop: unknown type ' + type);
    const nv = VARIANTS[type] || 1;
    const v = ((Math.floor(variant) % nv) + nv) % nv;
    const key = type + ':' + v;
    if (!propCache[key]) {
      const p = make(v);
      if (p.climbH == null) { p.climbH = 0; p.trunkR = 0; p.climbX = 0; p.climbZ = 0; }
      for (const part of p.parts.concat(p.lod && p.lodD ? p.lod.parts : [])) {
        const g = part.geometry;
        g.computeBoundingBox();
        g.computeBoundingSphere();
        // leaf cards grow in the vertex shader: pad the bounds by the largest card half size
        if (g.attributes.card) {
          let m = 0;
          const k = g.attributes.card.array;
          for (let i = 0; i < k.length; i++) m = Math.max(m, Math.abs(k[i]));
          g.boundingSphere.radius += m * 1.42;
          g.boundingBox.expandByScalar(m * 1.42);
        }
      }
      propCache[key] = p;
    }
    return propCache[key];
  }

  /* ============================================================
     Buildings: barn, fence, garden
     ============================================================ */
  function boxG(w, h, d, x, y, z, col, uvs = 1, ry = 0) {
    const g = prep(new THREE.BoxGeometry(w, h, d));
    place(g, x, y, z, 0, ry, 0);
    paint(g, col);
    return boxUV(g, uvs);
  }
  // world-space box uv after placement (so textures keep scale)
  function meshOf(geo, material, cast = true, recv = true) {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = cast; m.receiveShadow = recv;
    return m;
  }

  let barnGroup = null;
  function barn() {
    if (!barnGroup) barnGroup = buildBarn();
    const g = barnGroup.clone();
    g.userData = JSON.parse(JSON.stringify(barnGroup.userData));
    return resolveDoors(g);
  }
  function buildBarn() {
    const W = 10, D = 14, wallH = 4.2, H = 8.2;
    const found = 0.6;
    const red = L(0x9a2a22), white = L(0xf2efe6), roofC = L(0x4f4f52);
    const walls = [], trim = [], stone = [], roof = [], dark = [];
    // gambrel profile (x, y) from left eave to right eave
    const prof = [[-W / 2, wallH], [-W / 2 + 1.5, wallH + 2.5], [0, H], [W / 2 - 1.5, wallH + 2.5], [W / 2, wallH]];
    // stone foundation
    stone.push(boxUV(paint(prep(new THREE.BoxGeometry(W + 0.24, found, D + 0.24)).translate(0, found / 2, 0), (x, y, z) => mixc(L(0x8a8580), L(0xa8a49c), fbm(x * 2, y * 2, z * 2, 2) + 0.5)), 1.1));
    // long side walls (box), end walls with gable as soup
    const wallT = 0.2;
    walls.push(boxG(wallT, wallH - found, D, -W / 2 + wallT / 2, found + (wallH - found) / 2, 0, red, 0.5));
    walls.push(boxG(wallT, wallH - found, D, W / 2 - wallT / 2, found + (wallH - found) / 2, 0, red, 0.5));
    for (const s of [-1, 1]) {
      const S = soup(), z = s * D / 2;
      if (s > 0) {
        // front end: wall around the big door opening, gable above the eaves
        const dw = 3.6, dh = 3.4;
        walls.push(wallQuadZ(-W / 2, -dw / 2, found, wallH, z, 1, red), wallQuadZ(dw / 2, W / 2, found, wallH, z, 1, red), wallQuadZ(-dw / 2, dw / 2, found + dh, wallH, z, 1, red));
        walls.push(polyZ(prof, z, 1, red));
        continue;
      }
      const pts = [[-W / 2, found], [W / 2, found], ...prof.slice().reverse()];
      // fan triangulate the convex end wall polygon from its center
      const cx = 0, cy = (found + H) / 2;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const A = new V3(a[0], a[1], z), B = new V3(b[0], b[1], z), Cc = new V3(cx, cy, z);
        if (s > 0) S.tri(Cc, A, B, red, red, red); else S.tri(Cc, B, A, red, red, red);
      }
      const g = S.geo(false);
      walls.push(g);
    }
    // white corner trim and eave/rake trim
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trim.push(boxG(0.22, wallH - found, 0.22, sx * (W / 2 + 0.01), found + (wallH - found) / 2, sz * (D / 2 + 0.01), white));
    for (const s of [-1, 1]) {
      const z = s * (D / 2 + 0.04);
      for (let i = 0; i < prof.length - 1; i++) {
        const a = prof[i], b = prof[i + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.2, ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const g = prep(new THREE.BoxGeometry(len, 0.24, 0.1));
        g.rotateZ(ang);
        g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.05, z);
        trim.push(paint(g, white));
      }
      // big sliding doors (two leaves), white X bracing, white frame. The back pair is fixed;
      // the front (+Z) pair are real leaves on an outside track (built below)
      const dw = 3.6, dh = 3.4, dz = s * (D / 2 + 0.06);
      trim.push(boxG(dw + 0.3, 0.2, 0.12, 0, found + dh + 0.1, dz + s * 0.01, white));
      for (const side of [-1, 1]) trim.push(boxG(0.18, dh, 0.12, side * (dw / 2 + 0.05), found + dh / 2, dz + s * 0.01, white));
      if (s < 0) {
        walls.push(boxG(dw, dh, 0.08, 0, found + dh / 2, dz, mulc(red, 0.92), 0.5));
        trim.push(boxG(0.1, dh, 0.12, 0, found + dh / 2, dz + s * 0.02, white));
        for (const half of [-1, 1]) {
          const cx = half * dw / 4, diag = Math.hypot(dw / 2, dh) - 0.1, ang = Math.atan2(dh, dw / 2);
          for (const k of [-1, 1]) {
            const g = prep(new THREE.BoxGeometry(diag, 0.14, 0.1));
            g.rotateZ(ang * k);
            g.translate(cx, found + dh / 2, dz + s * 0.03);
            trim.push(paint(g, white));
          }
          trim.push(boxG(dw / 2 - 0.1, 0.14, 0.1, cx, found + dh / 2, dz + s * 0.04, white));
        }
        // track rail above the door
        dark.push(boxG(dw * 2, 0.1, 0.12, 0, found + dh + 0.32, dz + s * 0.04, L(0x2a2a2a)));
      } else {
        // track rail the front leaves hang from, with wall brackets
        const ry = found + 0.01 + (dh + 0.1) + 0.115, rk = L(0x2a2a2a);
        dark.push(boxG(dw * 2 + 0.5, 0.1, 0.1, 0, ry, D / 2 + 0.2, rk));
        for (const bx of [-dw - 0.1, -dw / 2 - 0.3, dw / 2 + 0.3, dw + 0.1]) dark.push(boxG(0.06, 0.08, 0.15, bx, ry - 0.01, D / 2 + 0.075, rk));
      }
      // hayloft door with frame, and the hay hood beam
      const hy = wallH + 1.45, hw = 1.5, hh = 1.6;
      walls.push(boxG(hw, hh, 0.08, 0, hy, dz, mulc(red, 0.9), 0.5));
      trim.push(boxG(hw + 0.3, 0.16, 0.12, 0, hy + hh / 2 + 0.08, dz + s * 0.01, white));
      trim.push(boxG(hw + 0.3, 0.16, 0.12, 0, hy - hh / 2 - 0.08, dz + s * 0.01, white));
      for (const side of [-1, 1]) trim.push(boxG(0.16, hh + 0.3, 0.12, side * (hw / 2 + 0.07), hy, dz + s * 0.01, white));
      for (const k of [-1, 1]) {
        const g = prep(new THREE.BoxGeometry(Math.hypot(hw, hh) - 0.1, 0.12, 0.1));
        g.rotateZ(Math.atan2(hh, hw) * k);
        g.translate(0, hy, dz + s * 0.03);
        trim.push(paint(g, white));
      }
      // hay hood: a small peaked hood over the hayloft door
      const hood = prep(new THREE.ConeGeometry(0.75, 0.5, 4, 1)); hood.rotateY(Math.PI / 4); hood.scale(1.4, 1, 0.7); hood.translate(0, hy + hh / 2 + 0.55, dz + s * 0.35);
      roof.push(paint(hood, mulc(roofC, 0.9)));
    }
    // windows on the long sides
    for (const sx of [-1, 1]) for (const z of [-4, 0, 4]) {
      const x = sx * (W / 2 + 0.05);
      dark.push(boxG(0.06, 0.9, 0.9, x, 2.7, z, L(0x1e2a30)));
      trim.push(boxG(0.1, 1.1, 0.14, x + sx * 0.01, 2.7, z - 0.5, white));
      trim.push(boxG(0.1, 1.1, 0.14, x + sx * 0.01, 2.7, z + 0.5, white));
      trim.push(boxG(0.1, 0.14, 1.14, x + sx * 0.01, 3.27, z, white));
      trim.push(boxG(0.1, 0.14, 1.14, x + sx * 0.01, 2.13, z, white));
      trim.push(boxG(0.08, 0.06, 0.9, x + sx * 0.02, 2.7, z, white));
      trim.push(boxG(0.08, 0.9, 0.06, x + sx * 0.02, 2.7, z, white));
    }
    // gambrel roof: 4 slopes with overhang, shingle texture, thickness edge
    const over = 0.45, S = soup();
    const roofPts = [[-W / 2 - 0.35, wallH - 0.25], ...prof.slice(1, 4), [W / 2 + 0.35, wallH - 0.25]];
    for (let i = 0; i < roofPts.length - 1; i++) {
      const a = roofPts[i], b = roofPts[i + 1];
      const lift = 0.12;
      const A = new V3(a[0], a[1] + lift, -D / 2 - over), B = new V3(b[0], b[1] + lift, -D / 2 - over);
      const Cc = new V3(b[0], b[1] + lift, D / 2 + over), Dd = new V3(a[0], a[1] + lift, D / 2 + over);
      const sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ua = [0, 0], ub = [0, sl / 2.2], uc = [(D + 2 * over) / 2.2, sl / 2.2], ud = [(D + 2 * over) / 2.2, 0];
      const shade = 0.9 + 0.1 * i / 3;
      const cA = mulc(roofC, shade), cB = mulc(roofC, shade);
      if (a[0] < b[0] || (a[0] === b[0])) S.quad(A, Dd, Cc, B, cA, cA, cB, cB, ua, ud, uc, ub);
    }
    const roofG = S.geo(false);
    // underside of roof (dark), so it is not see-through from below
    const U = soup();
    for (let i = 0; i < roofPts.length - 1; i++) {
      const a = roofPts[i], b = roofPts[i + 1];
      const A = new V3(a[0], a[1] + 0.04, -D / 2 - over), B = new V3(b[0], b[1] + 0.04, -D / 2 - over);
      const Cc = new V3(b[0], b[1] + 0.04, D / 2 + over), Dd = new V3(a[0], a[1] + 0.04, D / 2 + over);
      U.quad(A, B, Cc, Dd, L(0x3a2a20), L(0x3a2a20), L(0x3a2a20), L(0x3a2a20));
    }
    dark.push(U.geo(false));
    // roof edge fascia (white) along both gable ends
    for (const s of [-1, 1]) for (let i = 0; i < roofPts.length - 1; i++) {
      const a = roofPts[i], b = roofPts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const g = prep(new THREE.BoxGeometry(len + 0.06, 0.16, 0.08));
      g.rotateZ(ang); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.08, s * (D / 2 + over));
      trim.push(paint(g, white));
    }
    // ridge cap and a little cupola with a weathervane post
    roof.push(boxG(0.35, 0.12, D + 2 * over, 0, H + 0.14, 0, mulc(roofC, 0.8), 1));
    const cup = [];
    cup.push(boxG(1.0, 0.8, 1.0, 0, H + 0.45, 0, white));
    for (const s of [-1, 1]) {
      cup.push(boxG(0.04, 0.45, 0.65, s * 0.51, H + 0.5, 0, L(0x55524c)));
      cup.push(boxG(0.65, 0.45, 0.04, 0, H + 0.5, s * 0.51, L(0x55524c)));
    }
    const capRoof = prep(new THREE.ConeGeometry(0.85, 0.55, 4, 1));
    capRoof.rotateY(Math.PI / 4); capRoof.translate(0, H + 1.12, 0);
    roof.push(paint(capRoof, mulc(roofC, 0.9)));
    dark.push(...weathervane(0, H + 1.38, 0));
    // the big doors sit on the stone foundation: a short ramp up to them and a timber sill
    const rampW = 4.4, land = 0.35, rampL = 1.3, rz0 = D / 2 + 0.12;
    stone.push(boxUV(paint(rampGeo(rampW, found, rz0, land, rampL), (x, y, z) => mixc(L(0x7a756e), L(0x9a958c), fbm(x * 2, y * 2, z * 2, 2) + 0.5)), 1.1));
    trim.push(boxG(3.9, 0.06, 0.3, 0, found + 0.005, D / 2 + 0.15, L(0x8a7a66)));
    const grp = new THREE.Group();
    grp.name = 'barn';
    const barnRed = mat('barnBoards', { map: TX.boards() });
    grp.add(meshOf(boxUV(merge(walls), 0.5), barnRed));
    grp.add(meshOf(merge([...trim, ...cup]), mat('paint', { map: TX.wood() })));
    grp.add(meshOf(merge(stone), mat('stoneWall', { map: TX.stone() })));
    grp.add(meshOf(merge([roofG, ...roof]), mat('shingle', { map: TX.shingle() })));
    grp.add(meshOf(merge(dark), mat('plain', {})));
    // dim barn aisle seen through the open doors (posts, a beam, stall walls); warm at night
    const dwB = 3.6, dhB = 3.4;
    const hall = hallGeo(-dwB / 2 - 0.05, dwB / 2 + 0.05, found, found + dhB + 0.02, D / 2 - 0.01, 3.4, {
      wall: 0x4a3a2a, floor: 0x7a6440, rug: false, inner: false, glow: 0.45,
      extra: (S, P, zb) => {
        const pc = L(0x1c140c), sc = L(0x4a3a26), n = new V3(0, 0, 1);
        for (const x of [-1.2, 1.2]) quadTo(S, P(x - 0.1, found, zb + 1.0), P(x + 0.1, found, zb + 1.0), P(x + 0.1, found + dhB, zb + 1.0), P(x - 0.1, found + dhB, zb + 1.0), n, pc);
        quadTo(S, P(-1.85, found + dhB - 0.5, zb + 1.0), P(1.85, found + dhB - 0.5, zb + 1.0), P(1.85, found + dhB - 0.25, zb + 1.0), P(-1.85, found + dhB - 0.25, zb + 1.0), n, pc);
        for (const s of [-1, 1]) {
          const x = s * 1.84, nn = new V3(-s, 0, 0);
          quadTo(S, P(x, found, D / 2 - 0.3), P(x, found + 1.2, D / 2 - 0.3), P(x, found + 1.2, zb + 0.2), P(x, found, zb + 0.2), nn, sc, sc, mulc(sc, 0.5), mulc(sc, 0.5));
        }
        quadTo(S, P(-0.12, found + dhB - 0.95, zb + 0.6), P(0.12, found + dhB - 0.95, zb + 0.6), P(0.12, found + dhB - 0.65, zb + 0.6), P(-0.12, found + dhB - 0.65, zb + 0.6), n, L(0xa07a40));
      },
    });
    grp.add(meshOf(hall, mat('windowGlow', { emissive: 0xffbb66, glow: 'night' }), false, false));
    // the front leaves slide apart along x on the track
    const leafW = dwB / 2 + 0.02, leafH = dhB + 0.1, doorDefs = [];
    for (const side of [-1, 1]) {
      const lf = barnLeaf(leafW, leafH, mulc(red, 0.92), white, 1, -side * (leafW / 2 - 0.12));
      const pv = pivot(side < 0 ? 'barnDoorL' : 'barnDoorR', side * leafW / 2, found + 0.01, D / 2 + 0.2);
      pv.add(meshOf(lf.boards, barnRed), meshOf(lf.trim, mat('paint', { map: TX.wood() })), meshOf(lf.dark, mat('plain', {})));
      grp.add(pv);
      doorDefs.push(doorRec(pv.name, 'slide', side * (leafW + 0.02), pv.position.x));
    }
    grp.userData.radius = Math.hypot(W, D) / 2;
    grp.userData.size = { w: W, d: D, h: H };
    grp.userData.roof = { across: 'x', pos: [[0, H], [W / 2 - 1.5, wallH + 2.5], [W / 2, wallH]] };
    grp.userData.outside = { x: 0, z: rz0 + land + rampL + 0.6 };
    grp.userData.ramp = { x: 0, z: rz0 + (land + rampL) / 2, hw: rampW / 2, hd: (land + rampL) / 2, h: found };
    grp.userData.doors = doorDefs;
    return grp;
  }

  /* fence along +X starting at x = 0 (geometry cached per length and style).
     style: 'split' (default split rail), 'rail' (white 3-board), 'wire' (chicken wire), 'stone' (dry stone wall).
     userData = { len, h, thick } */
  const fenceCache = {}, gardenCache = {};
  function fence(len, style) {
    len = Math.max(0.5, Math.round(len * 100) / 100);
    const st = FENCE_STYLES[style] ? style : '';
    const key = (st ? st + ':' : '') + len.toFixed(2);
    if (!fenceCache[key]) fenceCache[key] = st ? FENCE_STYLES[st](len) : buildFence(len);
    return fenceCache[key].clone();
  }
  function buildFence(len) {
    const r = rng(strSeed('fence' + len.toFixed(2)));
    const posts = Math.max(2, Math.round(len / 2.4) + 1), step = len / (posts - 1);
    const gs = [];
    const wcol = () => mixc(L(0x6e5c48), L(0x9a8a74), r());
    for (let i = 0; i < posts; i++) {
      const x = i * step, h = 1.25 + r() * 0.08, c = wcol();
      const g = prep(new THREE.CylinderGeometry(0.075, 0.09, h, 6, 1));
      eachVertex(g, (p) => { if (p.y > h / 2 - 0.01) p.y += (p.x > 0 ? 0.03 : -0.03); });
      place(g, x, h / 2, (r() - 0.5) * 0.03, 0, r() * 3, (r() - 0.5) * 0.04);
      gs.push(paint(g, (px, py, pz) => mulc(c, 0.75 + 0.25 * smooth(0, 0.4, py) + fbm(px * 4, py * 4, pz * 4, 1) * 0.15)));
    }
    for (let i = 0; i < posts - 1; i++) for (const y of [0.45, 0.95]) {
      const x0 = i * step, x1 = (i + 1) * step;
      const c = wcol();
      const pts = [new V3(x0 - 0.12, y + (r() - 0.5) * 0.04, 0.0), new V3((x0 + x1) / 2, y - 0.02 + (r() - 0.5) * 0.03, 0.02), new V3(x1 + 0.12, y + (r() - 0.5) * 0.04, 0)];
      gs.push(tube(pts, (k, t, a) => 0.05 * (1 + 0.25 * Math.cos(a * 3)), { radial: 5, cap: 'both', vLen: 1.5, color: (t, a, p) => mulc(c, 0.8 + 0.2 * Math.sin(a) + fbm(p.x * 3, p.y * 3, 0, 1) * 0.15) }));
    }
    const g = merge(gs);
    const grp = new THREE.Group();
    grp.name = 'fence';
    grp.add(meshOf(g, mat('fenceWood', { map: TX.wood() })));
    grp.userData = { len, h: 1.3, thick: 0.25 };
    return grp;
  }

  /* tilled vegetable garden w x d, rows run along z (geometry cached per size) */
  function garden(w, d) {
    w = Math.max(1.5, Math.round(w * 100) / 100); d = Math.max(1.5, Math.round(d * 100) / 100);
    const key = w.toFixed(2) + 'x' + d.toFixed(2);
    if (!gardenCache[key]) gardenCache[key] = buildGarden(w, d);
    const g = gardenCache[key].clone();
    g.userData = { rows: gardenCache[key].userData.rows.map((q) => Object.assign({}, q)), rowHeight: gardenCache[key].userData.rowHeight };
    return g;
  }
  function buildGarden(w, d) {
    const border = 0.12, inW = w - border * 2, inD = d - border * 2;
    const nRows = Math.max(1, Math.floor(inW / 0.8));
    const pitch = inW / nRows;
    const rows = [];
    const soil = [], wood = [];
    const S = soup();
    const segX = nRows * 6, segZ = Math.max(4, Math.round(inD / 0.4));
    const hAt = (x, z) => {
      const u = (x + inW / 2) / pitch, f = u - Math.floor(u);
      const ridge = Math.pow(Math.sin(f * Math.PI), 1.4);
      const edge = smooth(0, 0.25, z + inD / 2) * smooth(0, 0.25, inD / 2 - z);
      return 0.04 + ridge * 0.14 * edge + fbm(x * 4, 0, z * 4, 2) * 0.012;
    };
    const cAt = (x, z, y) => {
      const n = fbm(x * 3, 1.3, z * 3, 2);
      return mixc(L(0x2e2018), L(0x5a4232), clamp(0.3 + y * 3.2 + n * 0.5, 0, 1));
    };
    for (let i = 0; i < segX; i++) for (let j = 0; j < segZ; j++) {
      const x0 = -inW / 2 + (i / segX) * inW, x1 = -inW / 2 + ((i + 1) / segX) * inW;
      const z0 = -inD / 2 + (j / segZ) * inD, z1 = -inD / 2 + ((j + 1) / segZ) * inD;
      const P = (x, z) => new V3(x, hAt(x, z), z);
      const a = P(x0, z0), b = P(x1, z0), c = P(x1, z1), e = P(x0, z1);
      S.quad(a, e, c, b, cAt(x0, z0, a.y), cAt(x0, z1, e.y), cAt(x1, z1, c.y), cAt(x1, z0, b.y));
    }
    soil.push(boxUV(S.geo(true), 1.2));
    for (let i = 0; i < nRows; i++) rows.push({ x: -inW / 2 + (i + 0.5) * pitch, z0: -inD / 2 + 0.25, z1: inD / 2 - 0.25 });
    // wooden border boards
    const bc = L(0x7a6248);
    wood.push(boxG(w, 0.22, border, 0, 0.11, -d / 2 + border / 2, bc, 1));
    wood.push(boxG(w, 0.22, border, 0, 0.11, d / 2 - border / 2, bc, 1));
    wood.push(boxG(border, 0.22, d - border * 2, -w / 2 + border / 2, 0.11, 0, bc, 1));
    wood.push(boxG(border, 0.22, d - border * 2, w / 2 - border / 2, 0.11, 0, bc, 1));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) wood.push(boxG(0.14, 0.32, 0.14, sx * (w / 2 - 0.07), 0.16, sz * (d / 2 - 0.07), mulc(bc, 0.85), 1));
    const grp = new THREE.Group();
    grp.name = 'garden';
    grp.add(meshOf(merge(soil), mat('soil', { map: TX.soil() }), false, true));
    grp.add(meshOf(merge(wood), mat('fenceWood', { map: TX.wood() })));
    grp.userData.rows = rows;
    grp.userData.rowHeight = 0.18;
    return grp;
  }

  /* ============================================================
     Houses: five New England homes, front door facing +Z
     ============================================================ */
  // vertical wall quads (single sided, facing out) and polygons
  function wallQuadZ(x0, x1, y0, y1, z, out, col) { // wall in the XY plane at z, facing +z (out = 1) or -z (out = -1)
    const S = soup();
    const a = new V3(x0, y0, z), b = new V3(x1, y0, z), c = new V3(x1, y1, z), d = new V3(x0, y1, z);
    if (out > 0) S.quad(a, b, c, d, col); else S.quad(b, a, d, c, col);
    return S.geo(false);
  }
  function wallQuadX(z0, z1, y0, y1, x, out, col) { // wall in the ZY plane at x, facing +x or -x
    const S = soup();
    const a = new V3(x, y0, z1), b = new V3(x, y0, z0), c = new V3(x, y1, z0), d = new V3(x, y1, z1);
    if (out > 0) S.quad(a, b, c, d, col); else S.quad(b, a, d, c, col);
    return S.geo(false);
  }
  // convex polygon walls (fan from the centroid), oriented to face the given direction
  function polyFan(P3, dir, col) {
    const S = soup(), C0 = P3.reduce((acc, p) => acc.add(p), new V3()).multiplyScalar(1 / P3.length);
    const n = new V3().crossVectors(new V3().subVectors(P3[0], C0), new V3().subVectors(P3[1], C0));
    const flip = n.dot(dir) < 0;
    for (let i = 0; i < P3.length; i++) {
      const A = P3[i], B = P3[(i + 1) % P3.length];
      if (flip) S.tri(C0, B, A, col); else S.tri(C0, A, B, col);
    }
    return S.geo(false);
  }
  const polyX = (pts, x, out, col) => polyFan(pts.map(([z, y]) => new V3(x, y, z)), new V3(out, 0, 0), col);
  const polyZ = (pts, z, out, col) => polyFan(pts.map(([x, y]) => new V3(x, y, z)), new V3(0, 0, out), col);
  // a rotated box: from point a to point b (in a vertical plane), thickness t, depth d
  function beam(ax, ay, bx, by, z, t, d, col, axis = 'x') {
    const len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
    const g = prep(new THREE.BoxGeometry(len, t, d));
    g.rotateZ(ang);
    g.translate((ax + bx) / 2, (ay + by) / 2, z);
    if (axis === 'z') g.rotateY(-Math.PI / 2);
    return paint(g, col);
  }
  /* roof with the ridge along x: front eave (z = +D/2) at yf, back eave (z = -D/2) at yb, ridge at z = zr, height yr.
     ox / oz overhangs. Returns shingle top, dark underside and the gable fascia boards. */
  function roofX(W, D, yf, yb, zr, yr, ox, oz, roofC, trimC) {
    const top = soup(), under = soup(), fascia = [];
    const sF = (yr - yf) / (D / 2 - zr), sB = (yr - yb) / (D / 2 + zr);
    const fz = D / 2 + oz, bz = -D / 2 - oz, fy = yf - oz * sF, by = yb - oz * sB;
    const x0 = -W / 2 - ox, x1 = W / 2 + ox, t = 0.1;
    const lenF = Math.hypot(fz - zr, yr - fy), lenB = Math.hypot(zr - bz, yr - by), us = 0.83;
    const cf = mulc(roofC, 1.0), cb = mulc(roofC, 0.92);
    // front slope (faces +z) and back slope (faces -z), uv: u along the ridge, v up the slope
    top.quad(new V3(x0, fy + t, fz), new V3(x1, fy + t, fz), new V3(x1, yr + t, zr), new V3(x0, yr + t, zr), cf, cf, cf, cf, [0, 0], [(x1 - x0) * us, 0], [(x1 - x0) * us, lenF * us], [0, lenF * us]);
    top.quad(new V3(x1, by + t, bz), new V3(x0, by + t, bz), new V3(x0, yr + t, zr), new V3(x1, yr + t, zr), cb, cb, cb, cb, [0, 0], [(x1 - x0) * us, 0], [(x1 - x0) * us, lenB * us], [0, lenB * us]);
    // thickness edges along the eaves
    top.quad(new V3(x0, fy, fz), new V3(x1, fy, fz), new V3(x1, fy + t, fz), new V3(x0, fy + t, fz), trimC);
    top.quad(new V3(x1, by, bz), new V3(x0, by, bz), new V3(x0, by + t, bz), new V3(x1, by + t, bz), trimC);
    const dk = L(0x3a3430);
    under.quad(new V3(x1, fy, fz), new V3(x0, fy, fz), new V3(x0, yr, zr), new V3(x1, yr, zr), dk);
    under.quad(new V3(x0, by, bz), new V3(x1, by, bz), new V3(x1, yr, zr), new V3(x0, yr, zr), dk);
    // gable ends: rake fascia boards and the triangular roof edge
    for (const s of [-1, 1]) {
      const x = s * (W / 2 + ox);
      fascia.push(beam(fz, fy + t * 0.5, zr, yr + t * 0.5, 0, 0.2, 0.06, trimC, 'z').translate(x, 0, 0));
      fascia.push(beam(zr, yr + t * 0.5, bz, by + t * 0.5, 0, 0.2, 0.06, trimC, 'z').translate(x, 0, 0));
    }
    return { top: top.geo(false), under: under.geo(false), fascia, fy, by };
  }
  // hip roof: ridge along x of length W - D at height yr above eave height ye
  function roofHip(W, D, ye, yr, o, roofC, trimC) {
    const top = soup(), under = soup();
    const x0 = -W / 2 - o, x1 = W / 2 + o, z0 = -D / 2 - o, z1 = D / 2 + o;
    const slope = (yr - ye) / (D / 2), yo = ye - o * slope, t = 0.1, us = 0.83;
    const rx = Math.max(0.2, (W - D) / 2);
    const R0 = new V3(-rx, yr + t, 0), R1 = new V3(rx, yr + t, 0);
    const A = new V3(x0, yo + t, z1), B = new V3(x1, yo + t, z1), Cc = new V3(x1, yo + t, z0), Dd = new V3(x0, yo + t, z0);
    const sl = Math.hypot(D / 2 + o, yr - yo) * us, c1 = roofC, c2 = mulc(roofC, 0.93);
    top.quad(A, B, R1, R0, c1, c1, c1, c1, [0, 0], [(x1 - x0) * us, 0], [(rx + x1) * us, sl], [(x1 - rx) * us, sl]);
    top.quad(Cc, Dd, R0, R1, c2, c2, c2, c2, [0, 0], [(x1 - x0) * us, 0], [(rx + x1) * us, sl], [(x1 - rx) * us, sl]);
    top.tri(B, Cc, R1, c2, c2, c2, [0, 0], [(z1 - z0) * us, 0], [(z1 - z0) * 0.5 * us, sl]);
    top.tri(Dd, A, R0, c1, c1, c1, [0, 0], [(z1 - z0) * us, 0], [(z1 - z0) * 0.5 * us, sl]);
    const dk = L(0x3a3430), a2 = A.clone().setY(yo), b2 = B.clone().setY(yo), c3 = Cc.clone().setY(yo), d2 = Dd.clone().setY(yo);
    for (const [p, q] of [[A, B], [B, Cc], [Cc, Dd], [Dd, A]]) top.quad(p.clone().setY(yo), q.clone().setY(yo), q, p, trimC);
    under.quad(b2, a2, d2, c3, dk);
    return { top: top.geo(false), under: under.geo(false), fascia: [] };
  }
  // a window centered at (0, 0) on a wall at z = 0 facing +z; placed with place()
  function windowParts(w, h, o, out) {
    const tc = o.trim, g = [], fr = 0.09;
    // round 19: the glass reflects the sky (lighter at the top, a soft diagonal sheen) and has curtains drawn to the
    // sides behind it (a pane, not a box: only its face shows)
    const glass = prep(new THREE.PlaneGeometry(w, h, 4, 1)).translate(0, 0, 0.04);
    const cur = o.curtain || L(0x8c8474);
    paint(glass, (x, y) => {
      const sky = mixc(L(0x1a2530), L(0x5a7488), smooth(-h / 2, h / 2, y) * 0.75), sheen = smooth(0.35, 0, Math.abs((x / w) + (y / h) * 0.8 - 0.1)) * 0.25;
      return mixc(mixc(sky, L(0x9ab0c0), sheen), cur, smooth(0.3, 0.48, Math.abs(x) / w) * 0.85);
    });
    out.glass.push(setGlow(glass, o.glow == null ? 1 : o.glow));
    g.push(boxG(w + fr * 2 + 0.06, fr + 0.03, 0.08, 0, h / 2 + fr / 2 + 0.01, 0.04, tc));
    g.push(boxG(w + fr * 2 + 0.14, 0.06, 0.16, 0, -h / 2 - 0.03, 0.07, tc));
    for (const s of [-1, 1]) g.push(boxG(fr, h, 0.08, s * (w / 2 + fr / 2), 0, 0.04, tc));
    if (o.muntins !== false) {
      g.push(boxG(w, 0.045, 0.05, 0, 0, 0.05, tc));
      for (const s of [-1, 1]) g.push(boxG(0.03, h, 0.045, s * w / 6, 0, 0.05, tc));
    }
    if (o.shutters) for (const s of [-1, 1]) {
      g.push(boxG(w * 0.48, h + 0.06, 0.04, s * (w / 2 + fr + 0.03 + w * 0.24), 0, 0.03, o.shutters));
      for (let k = -2; k <= 2; k++) g.push(boxG(w * 0.38, 0.025, 0.015, s * (w / 2 + fr + 0.03 + w * 0.24), k * h * 0.17, 0.055, mulc(o.shutters, 0.7)));
    }
    if (o.box) {
      g.push(boxG(w + 0.2, 0.2, 0.22, 0, -h / 2 - 0.2, 0.14, o.box));
      const fr2 = rng(Math.round(w * 100 + h * 10));
      for (let k = 0; k < 9; k++) {
        const fx = (k / 8 - 0.5) * w, col = o.flowers[k % o.flowers.length];
        g.push(paint(place(new THREE.IcosahedronGeometry(0.07 + fr2() * 0.03, 0), fx, -h / 2 - 0.05 + fr2() * 0.05, 0.16 + fr2() * 0.06), col));
        g.push(paint(place(new THREE.IcosahedronGeometry(0.08, 0), fx + 0.05, -h / 2 - 0.1, 0.12), L(0x3a6a2a)));
      }
    }
    return g;
  }
  function addWindow(out, x, y, z, w, h, face, o) {
    const ry = face === 'z+' ? 0 : face === 'x+' ? Math.PI / 2 : face === 'x-' ? -Math.PI / 2 : Math.PI;
    const before = out.glass.length;
    const parts = windowParts(w, h, o, out);
    const m = mat4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V3(1, 1, 1));
    for (const g of parts) { g.applyMatrix4(m); out.trim.push(g); }
    for (let i = before; i < out.glass.length; i++) out.glass[i].applyMatrix4(m);
  }
  // front door panel with its hinge at x = 0 (opens inward with positive rotation.y)
  function doorGeo(w, h, col, o = {}) {
    const g = [];
    g.push(boxG(w, h, 0.06, w / 2, h / 2, 0.0, col, 1));
    const pc = mulc(col, 0.82);
    const pw = w * 0.36, ph = h * 0.3;
    for (const sx of [-1, 1]) for (const yy of [0.25, 0.62]) g.push(boxG(pw, ph, 0.02, w / 2 + sx * w * 0.22, h * yy, 0.035, pc));
    if (o.lite) { const gl = prep(new THREE.BoxGeometry(w * 0.6, h * 0.16, 0.02)).translate(w / 2, h * 0.86, 0.035); g.push(paint(gl, L(0x2a3a48))); }
    g.push(paint(place(new THREE.IcosahedronGeometry(0.035, 1), w - 0.1, h * 0.47, 0.07), L(0xc8a040)));
    g.push(boxG(0.03, 0.12, 0.02, w - 0.1, h * 0.47, 0.04, L(0xc8a040)));
    return merge(g);
  }
  function chimneyGeo(x, z, w, d, y0, y1) {
    const g = [boxG(w, y1 - y0, d, x, (y0 + y1) / 2, z, [1, 1, 1], 0.83)];
    return g;
  }

  const HOUSES = [
    { name: 'cape', W: 8.6, D: 7.2, wallH: 2.75, rise: 3.3, siding: 'clap', wall: 0xf1eee6, trim: 0xfbfaf6, door: 0x9a2a22, shutters: 0x262a2c, roof: 0x4a4b50 },
    { name: 'farmhouse', W: 8.4, D: 7.0, wallH: 4.3, rise: 2.5, siding: 'clap', wall: 0xf0cf6a, trim: 0xfbfaf4, door: 0x2f5a3a, roof: 0x5a4c44 },
    { name: 'cottage', W: 7.0, D: 6.6, wallH: 2.7, rise: 2.7, siding: 'clap', wall: 0x8eb6d6, trim: 0xfbfaf6, door: 0xf0c450, roof: 0x45474c },
    { name: 'brick', W: 8.8, D: 7.2, wallH: 3.1, rise: 2.5, siding: 'brick', wall: 0xffffff, trim: 0xf6f2ea, door: 0x1e2224, shutters: 0x1f2a24, roof: 0x3e4044 },
    { name: 'shingle', W: 8.0, D: 6.8, wallH: 2.7, rise: 2.9, siding: 'shake', wall: 0x9a968e, trim: 0xf8f6f0, door: 0x2c4a7a, roof: 0x4c4a48 },
  ];
  const houseCache = {};
  function buildHouse(v) {
    const S = HOUSES[v], F = 0.45, W = S.W, D = S.D, eave = F + S.wallH;
    const wallC = S.siding === 'brick' ? [1, 1, 1] : L(S.wall), trimC = L(S.trim), roofC = L(S.roof);
    const out = { siding: [], trim: [], roof: [], glass: [], stone: [], brick: [], dark: [] };
    const dw = 1.0, dh = 2.15, doorX = v === 4 ? -1.5 : 0;
    const frontGable = v === 2;
    // stone foundation
    out.stone.push(boxUV(paint(prep(new THREE.BoxGeometry(W + 0.16, F + 0.1, D + 0.16)).translate(0, (F + 0.1) / 2 - 0.1, 0), (x, y, z) => mixc(L(0x8a8580), L(0xaaa59c), fbm(x * 2, y * 2, z * 2, 2) + 0.5)), 1.1));
    // walls: sides, back, front with the door opening
    let yr, roofParts, ybk = eave, roof;
    if (frontGable) {
      yr = eave + S.rise;
      roof = { across: 'x', pos: [[0, yr], [W / 2, eave]] };
      out.siding.push(wallQuadX(-D / 2, D / 2, F, eave, W / 2, 1, wallC), wallQuadX(-D / 2, D / 2, F, eave, -W / 2, -1, wallC));
      out.siding.push(polyZ([[W / 2, F], [-W / 2, F], [-W / 2, eave], [0, yr], [W / 2, eave]], -D / 2, -1, wallC));
      out.siding.push(polyZ([[-W / 2, eave], [W / 2, eave], [0, yr]], D / 2, 1, wallC));
      const rp = roofX(D, W, eave, eave, 0, yr, 0.35, 0.4, roofC, trimC);
      for (const k of ['top', 'under']) rp[k].rotateY(Math.PI / 2);
      for (const f of rp.fascia) f.rotateY(Math.PI / 2);
      roofParts = rp;
    } else {
      let yf = eave, yb = eave, zr = 0;
      yr = eave + S.rise;
      if (v === 4) { zr = 0.9; yb = F + 1.9; ybk = yb; }
      roof = v === 3 ? { across: 'z', pos: [[0, yr], [D / 2, eave]], hip: Math.max(0, W / 2 - D / 2) } : { across: 'z', c: zr, pos: [[0, yr], [D / 2 - zr, yf]], neg: [[0, yr], [D / 2 + zr, yb]] };
      if (v === 3) {
        roofParts = roofHip(W, D, eave, yr, 0.45, roofC, trimC);
      } else {
        roofParts = roofX(W, D, yf, yb, zr, yr, 0.3, 0.38, roofC, trimC);
      }
      const gable = v === 3 ? null : [[D / 2, F], [-D / 2, F], [-D / 2, yb], [zr, yr], [D / 2, yf]];
      for (const s of [-1, 1]) {
        if (gable) out.siding.push(polyX(s > 0 ? gable : gable.map(([z, y]) => [z, y]).reverse(), s * W / 2, s, wallC));
        else out.siding.push(wallQuadX(-D / 2, D / 2, F, eave, s * W / 2, s, wallC));
      }
      out.siding.push(wallQuadZ(-W / 2, W / 2, F, Math.min(yb, eave), -D / 2, -1, wallC));
    }
    const yFront = eave;
    const dl = doorX - dw / 2 - 0.02, dr = doorX + dw / 2 + 0.02, dt = F + dh + 0.02;
    out.siding.push(wallQuadZ(-W / 2, dl, F, yFront, D / 2, 1, wallC), wallQuadZ(dr, W / 2, F, yFront, D / 2, 1, wallC), wallQuadZ(dl, dr, dt, yFront, D / 2, 1, wallC));
    // dim hallway behind the front door: dark by day, warm light at night when the door is opened
    out.glass.push(hallGeo(doorX - dw / 2 - 0.1, doorX + dw / 2 + 0.03, F, F + dh + 0.02, D / 2 - 0.005, 1.3, { glow: 0.8 }));
    // door casing and cap
    out.trim.push(boxG(0.14, dh + 0.1, 0.1, dl - 0.07, F + dh / 2, D / 2 + 0.05, trimC), boxG(0.14, dh + 0.1, 0.1, dr + 0.07, F + dh / 2, D / 2 + 0.05, trimC));
    out.trim.push(boxG(dw + 0.5, 0.16, 0.14, doorX, dt + 0.08, D / 2 + 0.06, trimC));
    // corner boards, water table, eave frieze
    if (S.siding !== 'brick') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const ct = sz > 0 ? eave : ybk; out.trim.push(boxG(0.16, ct - F, 0.16, sx * (W / 2 + 0.02), (F + ct) / 2, sz * (D / 2 + 0.02), trimC)); }
    }
    out.trim.push(boxG(W + 0.1, 0.12, 0.06, 0, F + 0.06, D / 2 + 0.03, trimC));
    out.trim.push(boxG(W + 0.1, 0.18, 0.06, 0, yFront - 0.09, D / 2 + 0.03, trimC));
    // steps up to the door
    const steps = 3, sr = F / steps;
    let porchD = 0;
    if (v === 1) {
      // farmhouse: full width porch with posts, rail and a shed roof
      porchD = 2.1;
      const pz = D / 2 + porchD / 2;
      out.trim.push(boxUV(paint(prep(new THREE.BoxGeometry(W + 0.2, 0.12, porchD)).translate(0, F - 0.06, pz), (x, y, z) => mixc(L(0x8a7a66), L(0xa08e78), 0.5 + 0.5 * Math.sin(x * 9))), 1));
      out.stone.push(boxUV(paint(prep(new THREE.BoxGeometry(W + 0.1, F - 0.1, porchD - 0.1)).translate(0, (F - 0.1) / 2, pz), L(0x8a8580)), 1.1));
      const pyTop = F + 2.7, pyFront = F + 2.4;
      for (const px of [-W / 2 + 0.15, -1.1, 1.1, W / 2 - 0.15]) {
        out.trim.push(boxG(0.16, pyFront - F, 0.16, px, (F + pyFront) / 2, D / 2 + porchD - 0.15, trimC));
      }
      for (const [a, b] of [[-W / 2 + 0.15, -1.1], [1.1, W / 2 - 0.15]]) {
        out.trim.push(boxG(b - a, 0.08, 0.08, (a + b) / 2, F + 0.85, D / 2 + porchD - 0.15, trimC), boxG(b - a, 0.06, 0.06, (a + b) / 2, F + 0.12, D / 2 + porchD - 0.15, trimC));
        for (let x = a + 0.16; x < b - 0.08; x += 0.16) out.trim.push(boxG(0.035, 0.7, 0.035, x, F + 0.48, D / 2 + porchD - 0.15, trimC));
      }
      out.trim.push(boxG(W + 0.3, 0.2, 0.14, 0, pyFront + 0.1, D / 2 + porchD - 0.12, trimC));
      const pr = soup(), z0 = D / 2, z1 = D / 2 + porchD + 0.25, x0 = -W / 2 - 0.2, x1 = W / 2 + 0.2, ln = Math.hypot(z1 - z0, pyTop - pyFront) * 0.83;
      pr.quad(new V3(x0, pyFront + 0.2, z1), new V3(x1, pyFront + 0.2, z1), new V3(x1, pyTop + 0.2, z0), new V3(x0, pyTop + 0.2, z0), roofC, roofC, roofC, roofC, [0, 0], [(x1 - x0) * 0.83, 0], [(x1 - x0) * 0.83, ln], [0, ln]);
      pr.quad(new V3(x1, pyFront + 0.2, z1), new V3(x0, pyFront + 0.2, z1), new V3(x0, pyTop + 0.2, z0), new V3(x1, pyTop + 0.2, z0), L(0xe8e2d6));
      out.roof.push(pr.geo(false));
      out.trim.push(boxG(W + 0.4, 0.14, 0.06, 0, pyFront + 0.17, z1, trimC));
      for (let k = 0; k < steps; k++) out.stone.push(boxG(2.0, sr * (k + 1), 0.32, 0, sr * (k + 1) / 2, D / 2 + porchD + 0.16 + (steps - 1 - k) * 0.32, L(0x9a958c), 1.1));
      porchD += steps * 0.32;
    } else {
      for (let k = 0; k < steps; k++) out.stone.push(boxG(dw + 0.8 - k * 0.1, sr * (k + 1), 0.34, doorX, sr * (k + 1) / 2, D / 2 + 0.17 + (steps - 1 - k) * 0.34, L(0x9a958c), 1.1));
      porchD = steps * 0.34;
    }
    // windows
    const wy = F + 1.5, ww = 0.9, wh = 1.4;
    const wo = { trim: trimC, shutters: S.shutters ? L(S.shutters) : null };
    if (v === 2) { wo.box = L(0xf6f4ee); wo.flowers = [L(0xe0405a), L(0xf6d040), L(0xf2f0f0), L(0xd05aa0)]; }
    if (v === 4) { wo.box = L(0xf6f4ee); wo.flowers = [L(0xd8282a), L(0xe84a3a), L(0xf6f0f0)]; }
    const front = v === 4 ? [0.6, 2.6] : v === 2 ? [-1.9, 1.9] : [-3.0, -1.55, 1.55, 3.0];
    for (const x of front) addWindow(out, x, wy, D / 2, v === 4 && x === 0.6 ? 1.3 : ww, wh, 'z+', wo);
    for (const s of [-1, 1]) {
      for (const z of [-1.5, 1.5]) addWindow(out, s * W / 2, wy, z, ww, wh, s > 0 ? 'x+' : 'x-', Object.assign({}, wo, { box: null }));
      if (v !== 3 && v !== 2) addWindow(out, s * W / 2, Math.min(eave, F + 2.7) + (v === 1 ? 0.6 : 1.0), v === 4 ? 0.3 : 0, 0.75, 0.95, s > 0 ? 'x+' : 'x-', { trim: trimC });
    }
    for (const x of [-2.2, 2.2]) addWindow(out, x, v === 4 ? F + 0.95 : wy, -D / 2, ww, v === 4 ? 0.9 : wh, 'z-', { trim: trimC });
    if (v === 1) for (const x of [-2.6, 0, 2.6]) addWindow(out, x, F + 3.35, D / 2, 0.8, 0.95, 'z+', { trim: trimC });
    if (v === 2) addWindow(out, 0, eave + 0.9, D / 2, 0.7, 0.7, 'z+', { trim: trimC, muntins: false });
    if (v === 3) {
      // transom light over the front door, pilasters and a small pediment (kept under the eave)
      const tr = prep(new THREE.BoxGeometry(dw, 0.28, 0.04)).translate(doorX, dt + 0.17, D / 2 + 0.0);
      out.glass.push(setGlow(paint(tr, L(0x2a3a48)), 1));
      out.trim.push(boxG(dw + 0.1, 0.05, 0.08, doorX, dt + 0.17, D / 2 + 0.03, trimC));
      out.trim.push(boxG(1.6, 0.12, 0.2, doorX, dt + 0.4, D / 2 + 0.1, trimC));
      out.trim.push(beam(doorX - 0.85, dt + 0.45, doorX, dt + 0.75, D / 2 + 0.1, 0.1, 0.2, trimC), beam(doorX, dt + 0.75, doorX + 0.85, dt + 0.45, D / 2 + 0.1, 0.1, 0.2, trimC));
      out.siding.push(polyZ([[doorX - 0.75, dt + 0.46], [doorX + 0.75, dt + 0.46], [doorX, dt + 0.7]], D / 2 + 0.15, 1, trimC));
      for (const s of [-1, 1]) out.trim.push(boxG(0.18, dh + 0.4, 0.12, doorX + s * 0.72, F + (dh + 0.4) / 2, D / 2 + 0.06, trimC));
    }
    // dormers on the cape
    if (v === 0) {
      const sF = S.rise / (D / 2);
      for (const x of [-2.0, 2.0]) {
        const zf = D / 2 - 0.9, yb0 = eave + (D / 2 - zf) * sF - 0.05, dW = 1.4, dH = 1.45;
        out.siding.push(boxUV(paint(prep(new THREE.BoxGeometry(dW, dH, 2.4)).translate(x, yb0 + dH / 2, zf - 1.2), wallC), 0.96));
        addWindow(out, x, yb0 + 0.72, zf, 0.7, 0.95, 'z+', { trim: trimC });
        const dr = roofX(2.6, dW, yb0 + dH, yb0 + dH, 0, yb0 + dH + 0.6, 0.12, 0.15, roofC, trimC);
        for (const k of ['top', 'under']) { dr[k].rotateY(Math.PI / 2); dr[k].translate(x, 0, zf - 1.3 + 0.12); }
        out.roof.push(dr.top); out.dark.push(dr.under);
        for (const f of dr.fascia) { f.rotateY(Math.PI / 2); f.translate(x, 0, zf - 1.3 + 0.12); out.trim.push(f); }
        out.siding.push(polyZ([[x - dW / 2, yb0 + dH], [x + dW / 2, yb0 + dH], [x, yb0 + dH + 0.6]], zf + 0.001, 1, wallC));
      }
    }
    // hoods over the cottage and shingle doors, and a lantern
    if (v === 2 || v === 4) {
      const hz = D / 2, hy = dt + 0.25;
      const hr = roofX(0.9, 1.6, hy, hy, 0, hy + 0.55, 0.05, 0.05, roofC, trimC);
      for (const k of ['top', 'under']) { hr[k].rotateY(Math.PI / 2); hr[k].translate(doorX, 0, hz + 0.45); }
      out.roof.push(hr.top); out.dark.push(hr.under);
      for (const f of hr.fascia) { f.rotateY(Math.PI / 2); f.translate(doorX, 0, hz + 0.45); out.trim.push(f); }
      out.siding.push(polyZ([[doorX - 0.8, hy], [doorX + 0.8, hy], [doorX, hy + 0.55]], hz + 0.9, 1, trimC));
      for (const s of [-1, 1]) out.trim.push(beam(hz + 0.04, hy - 0.5, hz + 0.62, hy - 0.03, 0, 0.08, 0.08, trimC, 'z').translate(doorX + s * 0.7, 0, 0));
      const lx = doorX + dw / 2 + 0.38;
      const lan = prep(new THREE.BoxGeometry(0.16, 0.24, 0.16)).translate(lx, F + 1.75, D / 2 + 0.12);
      out.glass.push(setGlow(paint(lan, L(0xd8c890)), 1.4));
      out.dark.push(boxG(0.2, 0.06, 0.2, lx, F + 1.9, D / 2 + 0.12, L(0x1e1e1e)), boxG(0.04, 0.1, 0.12, lx, F + 1.75, D / 2 + 0.03, L(0x1e1e1e)));
    }
    // chimneys
    const chim = [];
    if (v === 0 || v === 4) chim.push([0.3, v === 4 ? 0.9 : -0.2, yr + 0.9]);
    if (v === 1) chim.push([2.8, 0, yr + 0.9]);
    if (v === 3) chim.push([-(W / 2 - 0.7), 0, yr + 0.5], [W / 2 - 0.7, 0, yr + 0.5]);
    for (const [x, z, top] of chim) {
      out.brick.push(...chimneyGeo(x, z, 0.75, 0.7, eave, top));
      out.stone.push(boxG(0.9, 0.12, 0.85, x, top + 0.06, z, L(0x8a8680), 1));
    }
    if (v === 2) {
      // exterior chimney up the side wall
      out.brick.push(...chimneyGeo(W / 2 + 0.38, -0.8, 0.7, 0.75, 0, yr - 0.3));
      out.brick.push(...chimneyGeo(W / 2 + 0.38, -0.8, 0.55, 0.55, yr - 0.3, yr + 0.5));
    }
    houseDetails(v, S, out, { W, D, F, eave, yr, ybk, doorX, dw, dh, dt, porchD, roofParts, trimC, roofC, chim, wallC });
    const grp = new THREE.Group();
    grp.name = 'house-' + S.name;
    const sidingMat = S.siding === 'brick' ? mat('brickWall', { map: TX.brick() }) : S.siding === 'shake' ? mat('shakeWall', { map: TX.shingle() }) : mat('clapboard', { map: TX.clapboard() });
    const us = S.siding === 'brick' ? 0.83 : S.siding === 'shake' ? 0.75 : 0.96;
    const sidingG = boxUV(merge([...out.siding, ...(S.siding === 'brick' ? out.brick : [])]), us);
    grp.add(meshOf(sidingG, sidingMat));
    grp.add(meshOf(merge([...out.trim, ...roofParts.fascia, ...out.dark, roofParts.under]), mat('paint', { map: TX.wood() })));
    grp.add(meshOf(merge([roofParts.top, ...out.roof]), mat('shingle', { map: TX.shingle() })));
    grp.add(meshOf(merge(out.glass), mat('windowGlow', { emissive: 0xffbb66, glow: 'night' }), false, false));
    grp.add(meshOf(merge(out.stone), mat('stoneWall', { map: TX.stone() })));
    if (S.siding !== 'brick' && out.brick.length) grp.add(meshOf(boxUV(merge(out.brick), 0.83), mat('brickWall', { map: TX.brick() })));
    const door = new THREE.Mesh(doorGeo(dw, dh, L(S.door), { lite: v !== 3 }), mat('paint', { map: TX.wood() }));
    door.name = 'door';
    door.position.set(doorX - dw / 2, F, D / 2 + 0.01);
    door.castShadow = true; door.receiveShadow = true;
    grp.add(door);
    // roof: the walkable roof shape (height above the base across the ridge), so animals can land on it
    grp.userData = { w: W, d: D, h: yr + 0.9, hw: W / 2 + 0.1, hd: D / 2 + 0.1, outside: { x: doorX, z: D / 2 + porchD + 1.2 }, floorY: F, variant: v, name: S.name, porchD, doors: [doorRec('door', 'swing', 1.45)], roof };
    return grp;
  }
  /* round 19: the details that make a house look lived in and real: gutters along the eaves with downspouts down the
     corners, a ridge cap, chimney flues, louvered gable vents, a porch light and a doormat by every door, and a
     mailbox on a post by the front gate (outside the picket fence, which addHouse puts at d / 2 + 4.2) */
  function houseDetails(v, S, out, o) {
    const { W, D, F, eave, yr, ybk, doorX, dw, dt, porchD, roofParts, trimC, roofC, chim } = o;
    const gutC = v === 1 || v === 3 ? mulc(trimC, 0.97) : L(0xe8e6e0), dk = L(0x1e1e1e), t = 0.1;
    const gutX = (x0, x1, y, z) => out.trim.push(boxG(x1 - x0, 0.11, 0.13, (x0 + x1) / 2, y, z, gutC));
    const gutZ = (z0, z1, y, x) => out.trim.push(boxG(0.13, 0.11, z1 - z0, x, y, (z0 + z1) / 2, gutC));
    // a downspout down a wall at (x, z) from y1, with an elbow out (dx, dz) to the gutter and a kick-out at the foot
    const spout = (x, z, y1, dx, dz) => {
      out.trim.push(boxG(0.075, y1 - 0.1, 0.075, x, (y1 + 0.1) / 2, z, gutC));
      out.trim.push(boxG(Math.abs(dx) + 0.075, 0.075, Math.abs(dz) + 0.075, x + dx / 2, y1, z + dz / 2, gutC));
      out.trim.push(boxG(0.08, 0.05, 0.3, x, 0.08, z + (dz ? Math.sign(dz) * 0.14 : 0.14), gutC));
    };
    if (v === 3) {
      const o2 = 0.45, slope = (yr - eave) / (D / 2), yo = eave - o2 * slope - 0.07;
      gutX(-W / 2 - o2, W / 2 + o2, yo, D / 2 + o2 + 0.05); gutX(-W / 2 - o2, W / 2 + o2, yo, -D / 2 - o2 - 0.05);
      gutZ(-D / 2 - o2, D / 2 + o2, yo, W / 2 + o2 + 0.05); gutZ(-D / 2 - o2, D / 2 + o2, yo, -W / 2 - o2 - 0.05);
      for (const s of [-1, 1]) spout(s * (W / 2 + 0.06), D / 2 - 0.3, yo, 0, o2 + 0.35);
    } else if (v === 2) {
      const yo = roofParts.fy - 0.07;
      for (const s of [-1, 1]) { gutZ(-D / 2 - 0.35, D / 2 + 0.35, yo, s * (W / 2 + 0.45)); spout(s * (W / 2 + 0.06), D / 2 - 0.3, yo, s * 0.39, 0); }
      // ridge cap along z
      out.roof.push(boxG(0.24, 0.08, D + 0.7, 0, yr + t + 0.03, 0, mulc(roofC, 0.8)));
    } else {
      const yf = roofParts.fy - 0.07, yb = roofParts.by - 0.07;
      gutX(-W / 2 - 0.3, W / 2 + 0.3, yf, D / 2 + 0.43); gutX(-W / 2 - 0.3, W / 2 + 0.3, yb, -D / 2 - 0.43);
      // downspouts at the front corners (at the back on the farmhouse, behind its porch)
      for (const s of [-1, 1]) {
        if (v === 1) spout(s * (W / 2 + 0.06), -D / 2 + 0.3, yb, 0, -0.73);
        else spout(s * (W / 2 + 0.06), D / 2 - 0.3, yf, 0, 0.73);
      }
      const zr = v === 4 ? 0.9 : 0;
      out.roof.push(boxG(W + 0.6, 0.08, 0.24, 0, yr + t + 0.03, zr, mulc(roofC, 0.8)));
      // louvered vents high in the gable ends
      for (const s of [-1, 1]) {
        const vy = yr - (v === 1 ? 1.1 : 0.95), x = s * (W / 2 + 0.03);
        out.trim.push(boxG(0.06, 0.62, 0.52, x, vy, zr, trimC));
        for (let k = 0; k < 3; k++) out.trim.push(boxG(0.04, 0.07, 0.4, x + s * 0.03, vy - 0.18 + k * 0.18, zr, mulc(trimC, 0.62)));
      }
    }
    if (v === 1) {
      // the farmhouse porch roof's own gutter
      gutX(-W / 2 - 0.2, W / 2 + 0.2, F + 2.52, D / 2 + 2.1 + 0.31);
    }
    // chimney flues on the caps
    for (const [x, z, top] of chim) out.dark.push(paint(place(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 6), x + 0.18, top + 0.28, z), L(0x3a3634)));
    if (v === 2) out.dark.push(paint(place(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 6), W / 2 + 0.38, yr + 0.65, -0.8), L(0x3a3634)));
    // a porch light beside the farmhouse door (the cottage and the shingle house have their own; the cape and the
    // brick house have no room between the door and the shutters) and a doormat
    if (v === 1) {
      const lx = doorX + dw / 2 + 0.38, lz = D / 2 + 0.12;
      const lan = prep(new THREE.BoxGeometry(0.15, 0.22, 0.15)).translate(lx, F + 1.75, lz);
      out.glass.push(setGlow(paint(lan, L(0xd8c890)), 1.4));
      out.dark.push(boxG(0.19, 0.05, 0.19, lx, F + 1.89, lz, dk), boxG(0.12, 0.04, 0.12, lx, F + 1.62, lz, dk), boxG(0.04, 0.1, 0.12, lx, F + 1.75, lz - 0.09, dk));
    }
    out.dark.push(boxG(0.95, 0.025, 0.5, doorX, F + 0.012, D / 2 + (v === 1 ? 0.45 : 0.22), L(0x4a3a2a)));
    // the mailbox: a rounded black box on a white post, its red flag down
    const mx = 1.95, mz = D / 2 + 4.5;
    out.trim.push(boxG(0.09, 1.08, 0.09, mx, 0.54, mz, trimC), boxG(0.3, 0.05, 0.12, mx, 1.0, mz, trimC));
    const box = prep(new THREE.BoxGeometry(0.21, 0.13, 0.46)).translate(mx, 1.1, mz);
    const lid = prep(new THREE.CylinderGeometry(0.105, 0.105, 0.46, 6, 1, false, -Math.PI / 2, Math.PI)).rotateX(Math.PI / 2).translate(mx, 1.165, mz);
    out.dark.push(paint(box, L(0x262626)), paint(lid, L(0x262626)));
    out.dark.push(boxG(0.015, 0.16, 0.04, mx + 0.115, 1.13, mz - 0.12, L(0xb02020)));
  }
  function house(variant = 0) {
    const v = ((Math.floor(variant) % 5) + 5) % 5;
    if (!houseCache[v]) houseCache[v] = buildHouse(v);
    const src = houseCache[v], g = src.clone();
    g.userData = JSON.parse(JSON.stringify(src.userData));
    g.userData.door = g.getObjectByName('door');
    return resolveDoors(g);
  }

  /* ============================================================
     Interiors: one cozy open room per house style (no ceiling)
     ============================================================ */
  // box with rounded (beveled) edges and smooth shading, for cushions and soft furniture
  function roundBox(w, h, d, rad, col) {
    const g = prep(new THREE.BoxGeometry(w, h, d, 2, 2, 2));
    const hx = w / 2 - rad, hy = h / 2 - rad, hz = d / 2 - rad;
    eachVertex(g, (p) => {
      const q = new V3(clamp(p.x, -hx, hx), clamp(p.y, -hy, hy), clamp(p.z, -hz, hz));
      const n = new V3().subVectors(p, q);
      if (n.lengthSq() > 1e-9) p.copy(q.add(n.normalize().multiplyScalar(rad)));
    });
    smoothNormals(g);
    return col ? paint(g, col) : g;
  }
  // paint per triangle (crisp patches) from the triangle centroid
  function paintTris(geo, fn) {
    const g = prep(geo), p = g.attributes.position.array, c = g.attributes.color.array;
    for (let t = 0; t < p.length; t += 9) {
      const col = fn((p[t] + p[t + 3] + p[t + 6]) / 3, (p[t + 1] + p[t + 4] + p[t + 7]) / 3, (p[t + 2] + p[t + 5] + p[t + 8]) / 3);
      for (let k = 0; k < 3; k++) { c[t + k * 3] = col[0]; c[t + k * 3 + 1] = col[1]; c[t + k * 3 + 2] = col[2]; }
    }
    return g;
  }
  function lathe(pts, seg, col) {
    const g = prep(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
    smoothNormals(g);
    return col ? paint(g, col) : g;
  }
  const at = (g, x, y, z, ry = 0) => place(g, x, y, z, 0, ry, 0);
  const IP = [
    { floor: 'planks', floorC: 0xc08a50, wallTex: 'plaster', wallC: 0xf1e6cf, wains: null, trim: 0xf8f6f0, wood: 0x8a4a2a, sofa: 0xa83a32, chair: 0x2e4a72, pillow: 0xe8d8a8, quilt: [0xa83a32, 0x2e4a72, 0xf0e6cc, 0xc8963a], rug: [0xa83a32, 0x2e4a72, 0xe8dcc0, 0xc8963a], masonry: 'stone', masonryC: 0xd0c8bc, petBed: 0x7a4a8a },
    { floor: 'planks', floorC: 0xd4a464, wallTex: 'plaster', wallC: 0xb4c49c, wains: 0xf6f2e6, trim: 0xf6f2e6, wood: 0xa8743c, sofa: 0xc89a3a, chair: 0x5a7a4a, pillow: 0xf2ecd8, quilt: [0xe8c050, 0x6a8a4a, 0xf6f0e0, 0xc06a3a], rug: [0x6a8a4a, 0xd8b050, 0xf0e8d0, 0x9a5a3a], masonry: 'brick', masonryC: 0xffffff, petBed: 0xb84a3a },
    { floor: 'tile', floorC: 0xf0f2f4, wallTex: 'wallpaper', wallC: 0xbcd6ea, wains: 0xf6f6f2, trim: 0xf8f8f4, wood: 0xeeeae2, sofa: 0xe8a2aa, chair: 0x4a9a98, pillow: 0xf8f0d8, quilt: [0xe8a2aa, 0x8ac6c4, 0xf8f4ec, 0xf2d070], rug: [0xe8a2aa, 0x8ac6c4, 0xf8f4ec, 0xb8a0d0], masonry: 'stone', masonryC: 0xf4f2ee, petBed: 0x4a7ac0 },
    { floor: 'planks', floorC: 0x7a4e30, wallTex: 'wallpaper', wallC: 0xf0e2c2, wains: 0x6a3e26, trim: 0xf4eee0, wood: 0x5e3a24, sofa: 0x2e5a3e, chair: 0x7a2a2e, pillow: 0xd8b860, quilt: [0x7a2a2e, 0xd8b860, 0x2e5a3e, 0xf2e6cc], rug: [0x7a2a2e, 0x2e4a5a, 0xd8b860, 0xe8dcc0], masonry: 'brick', masonryC: 0xffffff, petBed: 0x3a6a4a },
    { floor: 'planks', floorC: 0xbab2a6, wallTex: 'plaster', wallC: 0xf6f4f0, wains: 0x9cb2c2, trim: 0xfbfaf8, wood: 0x9a8e7e, sofa: 0x2a3e62, chair: 0xd8c8a0, pillow: 0xe8743a, quilt: [0x2a3e62, 0xf6f4f0, 0x8ab0c8, 0xe8743a], rug: [0x2a3e62, 0xf0ece4, 0x8ab0c8, 0xc8b890], masonry: 'stone', masonryC: 0xc8c2b8, petBed: 0xe8743a },
  ];
  const ROOM = { W: 8, D: 6, H: 2.7, T: 0.16 };
  /* shared furniture pieces; B is the bucket set { wood, fabric, masonry, ceramic, plant, glass, lamp, fire, pic, floor, wall } */
  function sofaGeo(B, w, col, pillowC, wood) {
    B.fabric.push(roundBox(w, 0.34, 0.86, 0.05, col).translate(0, 0.27, 0));
    const n = w > 1.4 ? 3 : 1, cw = (w - 0.36) / n;
    for (let i = 0; i < n; i++) {
      B.fabric.push(roundBox(cw - 0.02, 0.14, 0.62, 0.05, mulc(col, 1.06)).translate(-w / 2 + 0.18 + cw * (i + 0.5), 0.5, -0.06));
      B.fabric.push(roundBox(cw - 0.02, 0.46, 0.18, 0.07, mulc(col, 1.03)).translate(-w / 2 + 0.18 + cw * (i + 0.5), 0.74, 0.3).rotateX(0));
    }
    for (const s of [-1, 1]) B.fabric.push(roundBox(0.2, 0.64, 0.86, 0.08, mulc(col, 0.95)).translate(s * (w / 2 - 0.1), 0.42, 0));
    B.fabric.push(roundBox(w - 0.1, 0.5, 0.16, 0.06, mulc(col, 0.92)).translate(0, 0.72, 0.36));
    if (pillowC) for (const s of [-1, 1]) B.fabric.push(roundBox(0.38, 0.38, 0.12, 0.05, pillowC).rotateX(0.25).rotateZ(s * 0.15).translate(s * (w / 2 - 0.42), 0.78, 0.2));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.wood.push(boxG(0.06, 0.1, 0.06, sx * (w / 2 - 0.08), 0.05, sz * 0.36, wood));
  }
  function tableGeo(B, w, d, h, wood) {
    B.wood.push(boxG(w, 0.05, d, 0, h - 0.025, 0, wood, 2));
    B.wood.push(boxG(w - 0.12, 0.08, d - 0.12, 0, h - 0.09, 0, mulc(wood, 0.9), 2));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.wood.push(boxG(0.06, h - 0.05, 0.06, sx * (w / 2 - 0.07), (h - 0.05) / 2, sz * (d / 2 - 0.07), wood, 2));
  }
  function chairGeo(B, wood, cushion) {
    tableGeo(B, 0.44, 0.44, 0.46, wood);
    for (const s of [-1, 1]) B.wood.push(boxG(0.05, 0.5, 0.05, s * 0.19, 0.7, 0.19, wood));
    B.wood.push(boxG(0.44, 0.08, 0.04, 0, 0.92, 0.19, wood));
    for (const s of [-1, 0, 1]) B.wood.push(boxG(0.04, 0.4, 0.025, s * 0.09, 0.68, 0.19, wood));
    if (cushion) B.fabric.push(roundBox(0.4, 0.05, 0.4, 0.02, cushion).translate(0, 0.485, 0));
  }
  function bookshelfGeo(B, w, h, d, wood, r) {
    for (const s of [-1, 1]) B.wood.push(boxG(0.04, h, d, s * (w / 2 - 0.02), h / 2, 0, wood, 2));
    B.wood.push(boxG(w, 0.04, d, 0, h - 0.02, 0, wood, 2), boxG(w, 0.02, 0.02, 0, h / 2, -d / 2 + 0.01, wood));
    B.wood.push(boxG(w - 0.06, h - 0.04, 0.02, 0, h / 2, -d / 2 + 0.01, mulc(wood, 0.8), 2));
    const shelves = 5, sh = (h - 0.12) / shelves;
    const bc = [0xa83232, 0x2e5a8a, 0x3a7a4a, 0xd8a83a, 0x6a3a7a, 0xe8dcc0, 0x2a2a2a, 0xc8642a, 0x4a8aa0];
    for (let i = 0; i <= shelves; i++) B.wood.push(boxG(w - 0.08, 0.025, d - 0.02, 0, 0.08 + i * sh, 0.01, wood, 2));
    for (let i = 0; i < shelves; i++) {
      const y0 = 0.09 + i * sh + 0.01;
      if (i === 2) {
        B.ceramic.push(lathe([[0, 0], [0.06, 0], [0.07, 0.08], [0.05, 0.16], [0.03, 0.2], [0, 0.2]], 8, L(0x4a7aa0)).translate(-w / 4, y0, 0));
        B.wood.push(boxG(0.18, 0.12, 0.14, w / 5, y0 + 0.06, 0.02, L(0x8a6a4a)));
        continue;
      }
      let x = -w / 2 + 0.07;
      while (x < w / 2 - 0.12) {
        const bw = 0.025 + r() * 0.035, bh = Math.min(sh - 0.04, 0.17 + r() * 0.1);
        const col = L(bc[Math.floor(r() * bc.length)]);
        const lean = x > w / 2 - 0.25 && r() < 0.5;
        const g = boxG(bw, bh, d * 0.7, 0, bh / 2, 0, col);
        if (lean) { g.translate(0, -bh / 2, 0); g.rotateZ(-0.25); g.translate(0, bh / 2, 0); }
        g.translate(x + bw / 2, y0, 0.02);
        B.wood.push(g);
        B.wood.push(boxG(bw * 0.9, 0.012, d * 0.71, x + bw / 2, y0 + bh * 0.82, 0.02, mulc(L(0xd8b860), 0.9)));
        x += bw + 0.004 + (r() < 0.08 ? 0.08 : 0);
      }
    }
  }
  function fireplaceGeo(B, pal, nightLight) {
    // chimney breast with a firebox opening, built at the origin facing +z (front face at z = 0.45)
    const mc = L(pal.masonryC), w = 1.7, dpt = 0.45, ow = 0.84, oh = 0.72, H = ROOM.H;
    B.masonry.push(boxG((w - ow) / 2, H, dpt, -(w + ow) / 4, H / 2, dpt / 2, mc, 1.2), boxG((w - ow) / 2, H, dpt, (w + ow) / 4, H / 2, dpt / 2, mc, 1.2));
    B.masonry.push(boxG(ow, H - oh, dpt, 0, oh + (H - oh) / 2, dpt / 2, mc, 1.2));
    B.wood.push(boxG(ow + 0.02, oh, 0.04, 0, oh / 2, 0.02, L(0x1a1410)));
    B.wood.push(boxG(ow, 0.04, dpt - 0.04, 0, 0.02, dpt / 2, L(0x2a2420)));
    for (const s of [-1, 1]) B.wood.push(boxG(0.04, oh, dpt - 0.04, s * (ow / 2 - 0.02), oh / 2, dpt / 2, L(0x2a2018)));
    B.wood.push(boxG(ow, 0.04, dpt - 0.04, 0, oh - 0.02, dpt / 2, L(0x2a2018)));
    // hearth and mantel
    B.masonry.push(boxG(w + 0.3, 0.08, 0.6, 0, 0.04, dpt + 0.3, mulc(mc, 0.92), 1.2));
    B.wood.push(boxG(w + 0.2, 0.08, 0.3, 0, 1.32, dpt + 0.1, L(pal.wood), 2));
    B.wood.push(boxG(w + 0.1, 0.14, 0.05, 0, 1.24, dpt + 0.02, mulc(L(pal.wood), 0.9), 2));
    // logs and andirons
    const lc = L(0x5a3e28);
    for (const [x, z, a] of [[-0.12, 0.22, 0.25], [0.12, 0.26, -0.3], [0, 0.18, 0]]) {
      const g = prep(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 6)).rotateZ(Math.PI / 2).rotateY(a);
      B.wood.push(paint(g.translate(x * 0.3, x === 0 ? 0.17 : 0.09, z), (px, py) => mixc(lc, L(0x2a1a10), smooth(0.05, 0.2, py))));
    }
    // flames: three crossed planes drawn additively, plus glowing embers
    for (let k = 0; k < 3; k++) {
      const pl = prep(new THREE.PlaneGeometry(0.62, 0.55, 1, 3)).translate(0, 0.33, 0).rotateY(k * Math.PI / 3);
      pl.translate(0, 0.02, 0.22);
      B.fire.push(setGlow(paint(pl, [1, 1, 1]), 1));
    }
    const em = prep(new THREE.PlaneGeometry(0.6, 0.25)).rotateX(-Math.PI / 2).translate(0, 0.045, 0.22);
    B.fire.push(setGlow(paint(em, L(0xff7a2a)), 0.8));
    // things on the mantel
    B.ceramic.push(lathe([[0, 0], [0.05, 0], [0.06, 0.05], [0.04, 0.18], [0.05, 0.22], [0, 0.22]], 8, L(0xe8e2d4)).translate(-0.6, 1.36, dpt + 0.1));
    B.ceramic.push(lathe([[0, 0], [0.035, 0], [0.025, 0.02], [0.015, 0.2], [0.025, 0.22], [0, 0.22]], 6, L(0xc8a040)).translate(0.55, 1.36, dpt + 0.1));
    B.ceramic.push(lathe([[0, 0], [0.035, 0], [0.025, 0.02], [0.015, 0.2], [0.025, 0.22], [0, 0.22]], 6, L(0xc8a040)).translate(0.72, 1.36, dpt + 0.1));
    B.wood.push(boxG(0.24, 0.3, 0.1, 0, 1.51, dpt + 0.08, L(pal.wood)));
    B.ceramic.push(prep(new THREE.CircleGeometry(0.08, 12)).translate(0, 1.54, dpt + 0.131));
    paint(B.ceramic[B.ceramic.length - 1], L(0xf6f0e0));
  }
  function plantGeo(B, size, r, leafC) {
    const pot = lathe([[0, 0], [0.14, 0], [0.18, 0.26], [0.2, 0.3], [0.19, 0.32], [0, 0.3]], 10, L(0xb8603a));
    B.ceramic.push(pot.scale(size, size, size));
    const S = soup(), n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.5, h = (0.3 + r() * 0.5) * size;
      const base = new V3(0, 0.3 * size, 0), top = new V3(Math.cos(a) * 0.15 * size, 0.3 * size + h, Math.sin(a) * 0.15 * size);
      B.plant.push(tube([base, top], 0.008 * size, { radial: 3, color: () => L(0x3a6a2a) }));
      leafStrip(S, top, new V3(Math.cos(a), 0, Math.sin(a)), (0.32 + r() * 0.15) * size, (t) => Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI), 0.7) * 0.3, r, {
        seg: 4, lift: 0.6, droop: 1.6, fold: 0.3, vein: 0.08,
        color: (t, e) => (e === 0 ? mixc(L(0x8ab85a), leafC, 0.4) : mixc(leafC, mulc(leafC, 0.6), e === 1 ? 0.6 : 0.2)),
      });
    }
    B.plant.push(upNormals(S.geo(false), 0.35));
  }
  function lampShade(B, x, y, z, r0, r1, h) {
    const g = lathe([[r1, 0], [r0, h], [r0 - 0.005, h], [r1 - 0.005, 0]], 12, L(0xf2e6c8));
    B.lamp.push(setGlow(g.translate(x, y, z), 1));
  }
  function pictureGeo(B, x, y, z, ry, w, h, cell, wood) {
    const g = [];
    const fw = 0.05;
    g.push(boxG(w + fw * 2, fw, 0.04, 0, h / 2 + fw / 2, 0.02, wood), boxG(w + fw * 2, fw, 0.04, 0, -h / 2 - fw / 2, 0.02, wood));
    g.push(boxG(fw, h, 0.04, -w / 2 - fw / 2, 0, 0.02, wood), boxG(fw, h, 0.04, w / 2 + fw / 2, 0, 0.02, wood));
    const pl = prep(new THREE.PlaneGeometry(w, h)).translate(0, 0, 0.012);
    const uv = pl.attributes.uv.array, cx = (cell % 2) * 0.5, cy = cell < 2 ? 0.5 : 0;
    for (let i = 0; i < uv.length; i += 2) { uv[i] = cx + 0.02 + uv[i] * 0.46; uv[i + 1] = cy + 0.02 + uv[i + 1] * 0.46; }
    paint(pl, [1, 1, 1]);
    const m = mat4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V3(1, 1, 1));
    for (const q of g) { q.applyMatrix4(m); B.wood.push(q); }
    pl.applyMatrix4(m); B.pic.push(pl);
  }
  // window seen from inside: bright sky glass by day, dark blue at night
  function inWindow(B, x, y, z, ry, w, h, trimC, curtainC) {
    const parts = [], m = mat4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V3(1, 1, 1));
    const gl = prep(new THREE.PlaneGeometry(w, h)).translate(0, 0, 0.005);
    paint(gl, (px, py) => mixc(L(0x2a3a5a), L(0x5a6a8a), smooth(-h / 2, h / 2, py)));
    gl.applyMatrix4(m); B.glass.push(setGlow(gl, 1));
    const fr = 0.08;
    parts.push(boxG(w + fr * 2, fr, 0.06, 0, h / 2 + fr / 2, 0.03, trimC), boxG(w + fr * 2 + 0.1, 0.05, 0.16, 0, -h / 2 - 0.025, 0.08, trimC));
    for (const s of [-1, 1]) parts.push(boxG(fr, h, 0.06, s * (w / 2 + fr / 2), 0, 0.03, trimC));
    parts.push(boxG(w, 0.04, 0.03, 0, 0, 0.02, trimC), boxG(0.03, h, 0.03, 0, 0, 0.02, trimC));
    if (curtainC) {
      parts.push(boxG(w + 0.7, 0.03, 0.03, 0, h / 2 + 0.22, 0.12, L(0x8a6a3a)));
      for (const s of [-1, 1]) {
        const c = prep(new THREE.BoxGeometry(0.34, h + 0.45, 0.05, 4, 1, 1));
        eachVertex(c, (p) => { p.z += Math.sin(p.x * 28 + s) * 0.025; });
        c.translate(s * (w / 2 + 0.16), -0.02, 0.1);
        smoothNormals(c);
        paint(c, curtainC);
        c.applyMatrix4(m); B.fabric.push(c);
      }
    }
    for (const q of parts) { q.applyMatrix4(m); B.wood.push(q); }
  }
  function rugGeo(B, rx, rz, cols) {
    // braided oval rug: concentric rings
    const rings = 9, seg = 28, S = soup();
    for (let k = 0; k < rings; k++) {
      const r0 = k / rings, r1 = (k + 1) / rings, col = L(cols[k % cols.length]);
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
        const P = (rr, a) => new V3(Math.cos(a) * rx * rr, 0.012, Math.sin(a) * rz * rr);
        const c0 = mulc(col, 0.92 + 0.08 * Math.sin(i * 2.0 + k)), c1 = mulc(col, 0.92 + 0.08 * Math.sin(i * 2.0 + 1 + k));
        S.quad(P(r0, a0), P(r0, a1), P(r1, a1), P(r1, a0), c0, c1, c1, c0);
      }
    }
    const g = S.geo(false);
    const n = g.attributes.normal.array;
    for (let i = 0; i < n.length; i += 3) { n[i] = 0; n[i + 1] = 1; n[i + 2] = 0; }
    B.fabric.push(boxUV(g, 6));
  }
  function petCorner(B, x, z, bedC) {
    const ring = prep(new THREE.TorusGeometry(0.36, 0.12, 6, 16));
    ring.rotateX(Math.PI / 2); ring.scale(1, 0.85, 1); ring.translate(x, 0.1, z);
    B.fabric.push(paint(ring, L(bedC)));
    const cush = roundBox(0.62, 0.09, 0.62, 0.04, L(0xf0e6d0));
    eachVertex(cush, (p) => { const d = Math.hypot(p.x, p.z); if (d > 0.3) { p.x *= 0.3 / d; p.z *= 0.3 / d; } });
    smoothNormals(cush);
    B.fabric.push(cush.translate(x, 0.07, z));
    // little bone print on the cushion edge
    B.fabric.push(boxG(0.12, 0.012, 0.03, x, 0.12, z + 0.12, L(0xd8c8a8)));
  }
  function bowlsGeo(B, bx, bz, wx, wz) {
    const prof = [[0, 0], [0.11, 0], [0.13, 0.015], [0.13, 0.07], [0.115, 0.075], [0.1, 0.03], [0, 0.03]];
    B.ceramic.push(lathe(prof, 14, L(0xd8483a)).translate(bx, 0, bz));
    B.ceramic.push(lathe(prof, 14, L(0x3a7ac0)).translate(wx, 0, wz));
    const r = rng(4242);
    for (let i = 0; i < 14; i++) { const a = r() * TAU, d = r() * 0.08; B.ceramic.push(paint(place(new THREE.IcosahedronGeometry(0.018, 0), bx + Math.cos(a) * d, 0.05 + r() * 0.015, bz + Math.sin(a) * d), L(0x8a5a2a))); }
    const water = prep(new THREE.CircleGeometry(0.105, 14)).rotateX(-Math.PI / 2).translate(wx, 0.058, wz);
    B.ceramic.push(paint(water, L(0x6aa8d8)));
    B.fabric.push(roundBox(0.75, 0.012, 0.38, 0.005, L(0x5a8a5a)).translate((bx + wx) / 2, 0.006, (bz + wz) / 2));
  }
  function ballGeo() {
    const g = prep(new THREE.IcosahedronGeometry(0.09, 2));
    smoothNormals(g);
    return paint(g, (x, y) => (Math.abs(y) < 0.022 ? L(0xf2d040) : L(0xd8362a)));
  }

  // mirror a non-indexed geometry across x = 0 (keeps triangles front facing)
  function mirrorX(g) {
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { p[i] = -p[i]; n[i] = -n[i]; }
    for (const name in g.attributes) {
      const a = g.attributes[name], s = a.itemSize, arr = a.array;
      for (let t = 0; t + 3 * s <= arr.length; t += 3 * s) for (let k = 0; k < s; k++) { const tmp = arr[t + s + k]; arr[t + s + k] = arr[t + 2 * s + k]; arr[t + 2 * s + k] = tmp; }
      a.needsUpdate = true;
    }
    return g;
  }
  // build into a temporary bucket set, then rotate / move everything into B
  function sub(B, fn, x, z, ry = 0) {
    const t = {};
    for (const k in B) if (Array.isArray(B[k])) t[k] = [];
    fn(t);
    for (const k in t) for (const g of t[k]) { if (ry) g.rotateY(ry); B[k].push(g.translate(x, 0, z)); }
  }
  const interiorCache = {};
  function buildInterior(v) {
    const pal = IP[v], r = rng(4600 + v);
    const B = { wood: [], fabric: [], masonry: [], ceramic: [], plant: [], glass: [], lamp: [], fire: [], pic: [], floor: [], wall: [] };
    const { W, D, H, T } = ROOM, hw = W / 2, hd = D / 2;
    const trimC = L(pal.trim), wood = L(pal.wood), wallC = L(pal.wallC);
    const doorX = 1.4, dw = 1.0, dh = 2.1, mir = v % 2 === 1 ? -1 : 1;
    // floor
    const fl = prep(new THREE.BoxGeometry(W + T * 2, 0.1, D + T * 2)).translate(0, -0.05, 0);
    B.floor.push(boxUV(paint(fl, L(pal.floorC)), pal.floor === 'tile' ? 1.6 : 0.75));
    // walls (boxes outside the room so the inner faces sit on the room edges)
    B.wall.push(boxG(W + T * 2, H, T, 0, H / 2, -hd - T / 2, wallC, 1.3), boxG(T, H, D, -hw - T / 2, H / 2, 0, wallC, 1.3), boxG(T, H, D, hw + T / 2, H / 2, 0, wallC, 1.3));
    B.wall.push(boxG(doorX - dw / 2 + hw + T, H, T, (-hw - T + doorX - dw / 2) / 2, H / 2, hd + T / 2, wallC, 1.3));
    B.wall.push(boxG(hw + T - (doorX + dw / 2), H, T, (doorX + dw / 2 + hw + T) / 2, H / 2, hd + T / 2, wallC, 1.3));
    B.wall.push(boxG(dw, H - dh, T, doorX, dh + (H - dh) / 2, hd + T / 2, wallC, 1.3));
    // daylight beyond the door
    const out = prep(new THREE.PlaneGeometry(dw, dh)).rotateY(Math.PI).translate(doorX, dh / 2, hd + T + 0.02);
    B.glass.push(setGlow(paint(out, L(0x6a7a6a)), 1));
    // wall caps, baseboards, wainscot
    const capC = mulc(trimC, 0.95);
    B.wood.push(boxG(W + T * 2 + 0.04, 0.04, T + 0.04, 0, H + 0.02, -hd - T / 2, capC), boxG(T + 0.04, 0.04, D + T * 2, -hw - T / 2, H + 0.02, 0, capC), boxG(T + 0.04, 0.04, D + T * 2, hw + T / 2, H + 0.02, 0, capC));
    B.wood.push(boxG(doorX - dw / 2 + hw + T, 0.04, T + 0.04, (-hw - T + doorX - dw / 2) / 2, H + 0.02, hd + T / 2, capC), boxG(hw + T - (doorX - dw / 2), 0.04, T + 0.04, (doorX - dw / 2 + hw + T) / 2, H + 0.02, hd + T / 2, capC));
    const base = (x0, x1, z0, z1, h, dpt, col) => {
      if (Math.abs(z1 - z0) < 1e-3) B.wood.push(boxG(x1 - x0, h, dpt, (x0 + x1) / 2, h / 2, z0, col));
      else B.wood.push(boxG(dpt, h, z1 - z0, x0, h / 2, (z0 + z1) / 2, col));
    };
    const wh = pal.wains ? 0.9 : 0.12, wc = pal.wains ? L(pal.wains) : trimC;
    base(-hw, hw, -hd + 0.015, -hd + 0.015, wh, 0.03, wc);
    base(-hw + 0.015, 0, -hd, hd, wh, 0.03, wc);
    base(hw - 0.015, 0, -hd, hd, wh, 0.03, wc);
    base(-hw, doorX - dw / 2 - 0.08, hd - 0.015, hd - 0.015, wh, 0.03, wc);
    base(doorX + dw / 2 + 0.08, hw, hd - 0.015, hd - 0.015, wh, 0.03, wc);
    if (pal.wains) {
      B.wood.push(boxG(W, 0.05, 0.05, 0, wh, -hd + 0.03, trimC), boxG(0.05, 0.05, D, -hw + 0.03, wh, 0, trimC), boxG(0.05, 0.05, D, hw - 0.03, wh, 0, trimC));
      B.wood.push(boxG(doorX - dw / 2 - 0.08 + hw, 0.05, 0.05, (-hw + doorX - dw / 2 - 0.08) / 2, wh, hd - 0.03, trimC), boxG(hw - doorX - dw / 2 - 0.08, 0.05, 0.05, (hw + doorX + dw / 2 + 0.08) / 2, wh, hd - 0.03, trimC));
    }
    // door casing
    B.wood.push(boxG(0.1, dh + 0.1, 0.05, doorX - dw / 2 - 0.05, (dh + 0.1) / 2, hd - 0.02, trimC), boxG(0.1, dh + 0.1, 0.05, doorX + dw / 2 + 0.05, (dh + 0.1) / 2, hd - 0.02, trimC), boxG(dw + 0.3, 0.12, 0.06, doorX, dh + 0.06, hd - 0.02, trimC));
    // fireplace on the back wall
    const fp = { wood: [], fabric: [], masonry: [], ceramic: [], plant: [], glass: [], lamp: [], fire: [], pic: [] };
    fireplaceGeo(fp, pal);
    for (const k in fp) for (const g of fp[k]) B[k].push(g.translate(-1.8, 0, -hd));
    pictureGeo(B, -1.8, 1.95, -hd + 0.45, 0, 0.8, 0.55, 1, wood);
    // living area
    rugGeo(B, 1.55, 1.05, pal.rug);
    const rugShift = B.fabric.pop(); B.fabric.push(rugShift.translate(-1.8, 0, -0.85));
    const sofa = { wood: [], fabric: [] };
    sofaGeo(sofa, 2.1, L(pal.sofa), L(pal.pillow), wood);
    for (const k in sofa) for (const g of sofa[k]) B[k].push(g.translate(-1.8, 0, 0.75));
    const coffee = { wood: [] };
    tableGeo(coffee, 1.0, 0.55, 0.42, wood);
    for (const g of coffee.wood) B.wood.push(g.translate(-1.8, 0, -0.8));
    B.ceramic.push(lathe([[0, 0], [0.04, 0], [0.045, 0.09], [0.04, 0.09], [0.035, 0.01], [0, 0.01]], 8, L(0xf4f0e6)).translate(-1.55, 0.42, -0.75));
    B.wood.push(boxG(0.22, 0.04, 0.16, -2.0, 0.44, -0.85, L(0x2e5a8a)), boxG(0.2, 0.03, 0.15, -2.0, 0.475, -0.84, L(0xa83232)));
    const arm = { wood: [], fabric: [] };
    sofaGeo(arm, 0.95, L(pal.chair), null, wood);
    for (const k in arm) for (const g of arm[k]) B[k].push(g.rotateY(-Math.PI / 2 + 0.35).translate(-3.25, 0, -1.05));
    // floor lamp beside the armchair
    B.wood.push(paint(prep(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 10)).translate(-3.45, 0.02, 0.15), L(0x3a3430)));
    B.wood.push(paint(prep(new THREE.CylinderGeometry(0.018, 0.018, 1.45, 6)).translate(-3.45, 0.74, 0.15), L(0xa88a4a)));
    lampShade(B, -3.45, 1.38, 0.15, 0.13, 0.24, 0.3);
    // bookshelf on the left wall
    const bs = { wood: [], ceramic: [] };
    bookshelfGeo(bs, 1.1, 2.0, 0.34, wood, r);
    for (const k in bs) for (const g of bs[k]) B[k].push(g.rotateY(Math.PI / 2).translate(-hw + 0.18, 0, 1.75));
    // bed in the back right corner
    const bx = 2.65, bl = 2.05, bw2 = 1.45, bz = -hd + bl / 2 + 0.05;
    B.wood.push(boxG(bw2 + 0.1, 0.3, bl, bx, 0.2, bz, wood, 2));
    B.wood.push(boxG(bw2 + 0.16, 1.15, 0.08, bx, 0.58, -hd + 0.06, wood, 2), boxG(bw2 + 0.16, 0.12, 0.1, bx, 1.2, -hd + 0.06, mulc(wood, 0.9)));
    B.wood.push(boxG(bw2 + 0.16, 0.6, 0.07, bx, 0.3, bz + bl / 2 + 0.03, wood, 2));
    for (const s of [-1, 1]) B.wood.push(boxG(0.08, 1.25, 0.08, bx + s * (bw2 / 2 + 0.08), 0.62, -hd + 0.06, mulc(wood, 0.95)), boxG(0.08, 0.7, 0.08, bx + s * (bw2 / 2 + 0.08), 0.35, bz + bl / 2 + 0.03, mulc(wood, 0.95)));
    B.fabric.push(roundBox(bw2 - 0.04, 0.2, bl - 0.08, 0.05, L(0xf4f0e8)).translate(bx, 0.45, bz));
    for (const s of [-1, 1]) B.fabric.push(roundBox(0.58, 0.13, 0.36, 0.06, L(0xfbf8f2)).translate(bx + s * 0.33, 0.6, -hd + 0.36));
    const quilt = prep(new THREE.BoxGeometry(bw2 + 0.04, 0.05, 1.5, 6, 1, 6)).translate(bx, 0.58, bz + 0.27);
    const side1 = prep(new THREE.BoxGeometry(0.03, 0.3, 1.5, 1, 1, 6)).translate(bx - bw2 / 2 - 0.035, 0.44, bz + 0.27);
    const side2 = prep(new THREE.BoxGeometry(0.03, 0.3, 1.5, 1, 1, 6)).translate(bx + bw2 / 2 + 0.035, 0.44, bz + 0.27);
    const qc = pal.quilt.map(L);
    for (const q of [quilt, side1, side2]) B.fabric.push(paintTris(q, (x, y, z) => qc[(Math.floor((x - bx) / 0.245 + 10) + Math.floor((z + 10) / 0.25) * 3 + Math.floor((y + 10) / 0.15)) % qc.length]));
    // nightstand with a table lamp
    tableGeo(B, 0.45, 0.4, 0.55, wood);
    const ns = B.wood.splice(B.wood.length - 6, 6);
    for (const g of ns) B.wood.push(g.translate(bx - bw2 / 2 - 0.42, 0, -hd + 0.3));
    B.ceramic.push(lathe([[0, 0], [0.07, 0], [0.09, 0.08], [0.06, 0.2], [0.02, 0.26], [0.02, 0.32], [0, 0.32]], 10, L(0x5a8aa8)).translate(bx - bw2 / 2 - 0.42, 0.55, -hd + 0.3));
    lampShade(B, bx - bw2 / 2 - 0.42, 0.83, -hd + 0.3, 0.08, 0.15, 0.2);
    // dining table and chairs by the right wall
    const dt = { wood: [], fabric: [] };
    tableGeo(dt, 0.85, 1.3, 0.76, wood);
    for (const k in dt) for (const g of dt[k]) B[k].push(g.translate(3.15, 0, 1.15));
    const chairs = [[2.48, 0.85, -Math.PI / 2], [2.48, 1.45, -Math.PI / 2], [3.15, 2.05, 0], [3.15, 0.25, Math.PI]];
    for (const [x, z, a] of chairs) {
      const ch = { wood: [], fabric: [] };
      chairGeo(ch, wood, L(pal.chair));
      for (const k in ch) for (const g of ch[k]) B[k].push(g.rotateY(a).translate(x, 0, z));
    }
    B.ceramic.push(lathe([[0, 0], [0.06, 0], [0.08, 0.1], [0.04, 0.2], [0.05, 0.24], [0, 0.24]], 10, L(0xf0ece2)).translate(3.15, 0.76, 1.15));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU, fc = L([0xe85a6a, 0xf2c83a, 0xf4f0f0, 0xa06ac8, 0xe8803a, 0xe85a6a][i]);
      const tip = new V3(3.15 + Math.cos(a) * 0.1, 1.15 + (i % 2) * 0.06, 1.15 + Math.sin(a) * 0.1);
      B.plant.push(tube([new V3(3.15, 0.95, 1.15), tip], 0.006, { radial: 3, color: () => L(0x3a7a2a) }));
      B.plant.push(paint(place(new THREE.IcosahedronGeometry(0.045, 0), tip.x, tip.y, tip.z), fc));
    }
    for (const [x, z] of [[2.95, 0.75], [3.35, 1.55]]) B.ceramic.push(lathe([[0, 0], [0.12, 0], [0.13, 0.015], [0, 0.015]], 12, L(0xf6f2ea)).translate(x, 0.765, z));
    // house plants (the one that stood on the back wall made room for the cage spot; still built so the random sequence stays the same)
    plantGeo({ ceramic: [], plant: [] }, 1.5, r, L(0x3a7a32));
    sub(B, (t) => plantGeo(t, 1.2, r, L(0x4a8a3a)), hw - 0.35, hd - 0.35);
    sub(B, (t) => plantGeo(t, 1.0, r, L(0x5a9a42)), -hw + 0.35, -hd + 0.35);
    // windows
    const cur = L(pal.sofa);
    inWindow(B, 0.55, 1.5, -hd, 0, 1.0, 1.25, trimC, mulc(cur, 1.1));
    inWindow(B, -hw, 1.5, -2.05, Math.PI / 2, 1.0, 1.25, trimC, mulc(cur, 1.1));
    inWindow(B, hw, 1.5, -0.35, -Math.PI / 2, 1.0, 1.25, trimC, mulc(cur, 1.1));
    inWindow(B, -1.8, 1.5, hd, Math.PI, 1.2, 1.25, trimC, mulc(cur, 1.1));
    // pictures on the walls
    pictureGeo(B, bx, 1.75, -hd + 0.11, 0, 0.75, 0.5, 0, wood);
    pictureGeo(B, -hw + 0.01, 1.7, -0.75, Math.PI / 2, 0.5, 0.62, 2, wood);
    pictureGeo(B, hw - 0.01, 1.65, 1.15, -Math.PI / 2, 0.6, 0.45, 3, wood);
    // pet corner: bed, bowls on a mat
    const pet = { x: -3.05, z: 2.2 }, bowl = { x: -2.05, z: 2.6 }, water = { x: -1.6, z: 2.6 };
    petCorner(B, pet.x, pet.z, pal.petBed);
    bowlsGeo(B, bowl.x, bowl.z, water.x, water.z);
    // assemble, one mesh per material
    const grp = new THREE.Group();
    grp.name = 'interior-' + HOUSES[v].name;
    const wallMat = pal.wallTex === 'wallpaper' ? mat('wallPaper', { map: TX.wallpaper() }) : mat('wallPlaster', { map: TX.plaster() });
    const floorMat = pal.floor === 'tile' ? mat('floorTile', { map: TX.tile() }) : mat('floorPlanks', { map: TX.planks() });
    const masonMat = pal.masonry === 'brick' ? mat('brickWall', { map: TX.brick() }) : mat('stoneWall', { map: TX.stone() });
    const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
    // every other house gets the mirror image layout
    if (mir < 0) for (const k in B) for (const g of B[k]) mirrorX(g);
    // keep leaves inside the walls
    for (const g of B.plant) eachVertex(g, (p) => { p.x = clamp(p.x, -hw + 0.04, hw - 0.04); p.z = clamp(p.z, -hd + 0.04, hd - 0.04); });
    add(B.floor, floorMat, false);
    add(B.wall, wallMat);
    add(B.wood, mat('paint', { map: TX.wood() }));
    add(B.fabric, mat('fabric', { map: TX.fabric() }));
    add([boxUV(merge(B.masonry), 1.4)], masonMat);
    add(B.ceramic, mat('ceramic', { std: true, roughness: 0.35 }));
    add(B.plant, mat('plantIn', { side: THREE.DoubleSide }));
    add(B.glass, mat('windowDay', { emissive: 0xcfe6ff, glow: 'day' }), false);
    add(B.lamp, mat('lampGlow', { emissive: 0xffc070, glow: 'night' }), false);
    add(B.pic, mat('pictures', { map: TX.pictures() }), false);
    const fire = new THREE.Mesh(merge(B.fire), mat('fire', { basic: true, map: TX.flame(), glow: 'fire', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fireBase: 0.05 }));
    fire.name = 'fire'; fire.renderOrder = 3;
    grp.add(fire);
    // panel faces into the room, hinge at its left edge (seen from outside), opens inward with positive rotation.y
    const door = new THREE.Mesh(mirrorX(doorGeo(dw, dh, mulc(trimC, 0.97), { lite: false })).rotateY(Math.PI), mat('paint', { map: TX.wood() }));
    door.name = 'door';
    door.position.set(doorX * mir - dw / 2, 0, hd - 0.04);
    door.castShadow = true;
    grp.add(door);
    const ball = new THREE.Mesh(ballGeo(), mat('toyBall', { std: true, roughness: 0.45 }));
    ball.name = 'ball'; ball.position.set(-0.75 * mir, 0.09, 1.7); ball.castShadow = true;
    grp.add(ball);
    const colliders = [
      { box: true, x: 0, z: -hd - T / 2, hw: hw + T, hd: T / 2 + 0.05 }, { box: true, x: -hw - T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: hw + T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: (-hw - T + doorX - dw / 2) / 2, z: hd + T / 2, hw: (doorX - dw / 2 + hw + T) / 2, hd: T / 2 + 0.05 },
      { box: true, x: (doorX + dw / 2 + hw + T) / 2, z: hd + T / 2, hw: (hw + T - doorX - dw / 2) / 2, hd: T / 2 + 0.05 },
      { box: true, x: -1.8, z: -hd + 0.4, hw: 1.0, hd: 0.45 },
      { box: true, x: -1.8, z: 0.75, hw: 1.08, hd: 0.45 },
      { x: -1.8, z: -0.8, r: 0.5 },
      { x: -3.25, z: -1.05, r: 0.55 },
      { x: -3.45, z: 0.15, r: 0.2 },
      { box: true, x: -hw + 0.18, z: 1.75, hw: 0.2, hd: 0.58 },
      { box: true, x: bx, z: bz, hw: bw2 / 2 + 0.12, hd: bl / 2 + 0.05 },
      { x: bx - bw2 / 2 - 0.42, z: -hd + 0.3, r: 0.3 },
      { box: true, x: 3.0, z: 1.15, hw: 0.75, hd: 1.0 },
      { x: hw - 0.35, z: hd - 0.35, r: 0.3 }, { x: -hw + 0.35, z: -hd + 0.35, r: 0.28 },
    ];
    for (const c of colliders) { if (c.box && c.rot === undefined) c.rot = 0; c.x *= mir; if (c.rot) c.rot = -c.rot; }
    const mp = (p) => Object.assign({}, p, { x: p.x * mir });
    grp.userData = {
      w: W, d: D, wallH: H, variant: v, name: HOUSES[v].name, mirrored: mir < 0,
      spawn: { x: doorX * mir, z: hd - 1.1, yaw: Math.PI },
      exit: { x: doorX * mir, z: hd - 0.3, r: 0.6 },
      petBed: mp(pet), bowl: mp(bowl), water: mp(water),
      light: { x: -0.4 * mir, y: 2.3, z: -0.4 },
      fire: { x: -1.8 * mir, y: 0.4, z: -hd + 0.25 },
      // clear 1.6 x 1.2 m floor area on the back wall (between the hearth and the nightstand) for a cage; its +Z faces the room
      cageSpot: { x: 0.25 * mir, z: -hd + 0.62, yaw: 0 },
      colliders,
      doors: [doorRec('door', 'swing', 1.45)],
    };
    return grp;
  }
  function interior(variant = 0) {
    const v = ((Math.floor(variant) % 5) + 5) % 5;
    if (!interiorCache[v]) interiorCache[v] = buildInterior(v);
    const src = interiorCache[v], g = src.clone();
    g.userData = JSON.parse(JSON.stringify(src.userData));
    g.userData.door = g.getObjectByName('door');
    g.userData.ball = g.getObjectByName('ball');
    return resolveDoors(g);
  }

  /* ============================================================
     Animal pound: a friendly shelter building and its interior
     ============================================================ */
  function pawPath(c, x, y, s) {
    c.beginPath(); c.ellipse(x, y + s * 0.25, s * 0.42, s * 0.36, 0, 0, TAU); c.fill();
    for (const [dx, dy, rr] of [[-0.42, -0.2, 0.15], [-0.15, -0.45, 0.16], [0.15, -0.45, 0.16], [0.42, -0.2, 0.15]]) {
      c.beginPath(); c.ellipse(x + dx * s, y + dy * s, rr * s, rr * s * 1.25, dx * 0.6, 0, TAU); c.fill();
    }
  }
  // painted sign board texture: centered text with paw prints at both ends
  function boardTex(key, text, o = {}) {
    return canvasTex(key, o.w || 1024, o.h || 256, (c, w, h) => {
      c.fillStyle = o.bg || '#f6ecd2'; c.fillRect(0, 0, w, h);
      c.strokeStyle = o.border || '#2f6a6a'; c.lineWidth = h * 0.07; c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.12 > 0 ? h - h * 0.12 : h);
      c.fillStyle = o.ink || '#2f5a5a';
      const room = w - (o.paws !== false ? h * 2.3 : h * 0.5);
      let fs = Math.round(h * (o.size || 0.48));
      const fnt = (n) => `bold ${n}px Grandstander, 'Trebuchet MS', 'Arial Rounded MT Bold', Verdana, sans-serif`;
      c.font = fnt(fs);
      while (fs > 10 && c.measureText(text).width > room) { fs -= 2; c.font = fnt(fs); }
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, w / 2, h * 0.54);
      if (o.paws !== false) {
        c.fillStyle = o.paw || '#c8643a';
        pawPath(c, h * 0.55, h * 0.52, h * 0.32);
        pawPath(c, w - h * 0.55, h * 0.52, h * 0.32);
      }
    }, { srgb: true, clamp: true });
  }
  const pawTex = () => canvasTex('pawDecal', 128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#f6ecd2'; c.beginPath(); c.arc(w / 2, h / 2, w * 0.47, 0, TAU); c.fill();
    c.lineWidth = 6; c.strokeStyle = '#2f6a6a'; c.stroke();
    c.fillStyle = '#c8643a'; pawPath(c, w / 2, h * 0.53, w * 0.42);
  }, { srgb: true, clamp: true });
  // a flat textured plane facing +z, placed with a matrix, in its own (cached) material
  function decal(tex, key, w, h, x, y, z, ry = 0, alpha = false) {
    const m = mat(key, { map: tex, alphaTest: alpha ? 0.5 : 0, std: false });
    const g = paint(prep(new THREE.PlaneGeometry(w, h)), [1, 1, 1]);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z); mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    return mesh;
  }

  /* weathervane: post, arrow with a tail fin and a little ball, base at (x, y, z) */
  function weathervane(x, y, z) {
    const k = L(0x2a2a2a), g = [];
    g.push(boxG(0.04, 0.75, 0.04, x, y + 0.37, z, k));
    g.push(paint(place(new THREE.IcosahedronGeometry(0.06, 1), x, y + 0.45, z), L(0xc8a040)));
    g.push(boxG(0.7, 0.025, 0.025, x, y + 0.68, z, k));
    const head = prep(new THREE.ConeGeometry(0.07, 0.18, 4)).rotateZ(-Math.PI / 2).scale(1, 1, 0.25).translate(x + 0.42, y + 0.68, z);
    g.push(paint(head, k));
    g.push(boxG(0.2, 0.16, 0.012, x - 0.3, y + 0.71, z, k));
    g.push(boxG(0.03, 0.02, 0.3, x, y + 0.55, z, k), boxG(0.3, 0.02, 0.03, x, y + 0.55, z, k));
    return g;
  }
  let poundGrp = null;
  function buildPound() {
    const W = 14, D = 10, F = 0.35, wallH = 3.3, rise = 2.6, eave = F + wallH, yr = eave + rise;
    const wallC = L(0x86c0b4), trimC = L(0xfbfaf4), roofC = L(0x4c4a48);
    const out = { siding: [], trim: [], roof: [], glass: [], stone: [], brick: [], dark: [] };
    const dw = 1.3, dh = 2.25, doorX = 0;
    out.stone.push(boxUV(paint(prep(new THREE.BoxGeometry(W + 0.16, F + 0.1, D + 0.16)).translate(0, (F + 0.1) / 2 - 0.1, 0), (x, y, z) => mixc(L(0x8a8580), L(0xaaa59c), fbm(x * 2, y * 2, z * 2, 2) + 0.5)), 1.1));
    const gable = [[D / 2, F], [-D / 2, F], [-D / 2, eave], [0, yr], [D / 2, eave]];
    for (const s of [-1, 1]) out.siding.push(polyX(gable, s * W / 2, s, wallC));
    out.siding.push(wallQuadZ(-W / 2, W / 2, F, eave, -D / 2, -1, wallC));
    const dl = doorX - dw / 2 - 0.02, dr = doorX + dw / 2 + 0.02, dt = F + dh + 0.02;
    out.siding.push(wallQuadZ(-W / 2, dl, F, eave, D / 2, 1, wallC), wallQuadZ(dr, W / 2, F, eave, D / 2, 1, wallC), wallQuadZ(dl, dr, dt, eave, D / 2, 1, wallC));
    out.glass.push(hallGeo(doorX - dw / 2 - 0.1, doorX + dw / 2 + 0.03, F, F + dh + 0.02, D / 2 - 0.005, 1.55, { glow: 0.8, wall: 0x2c3632, floor: 0x4a3a2a, rug: 0x2f5a5a }));
    out.trim.push(boxG(0.16, dh + 0.1, 0.1, dl - 0.08, F + dh / 2, D / 2 + 0.05, trimC), boxG(0.16, dh + 0.1, 0.1, dr + 0.08, F + dh / 2, D / 2 + 0.05, trimC));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.trim.push(boxG(0.18, eave - F, 0.18, sx * (W / 2 + 0.02), (F + eave) / 2, sz * (D / 2 + 0.02), trimC));
    out.trim.push(boxG(W + 0.1, 0.14, 0.06, 0, F + 0.07, D / 2 + 0.03, trimC), boxG(W + 0.1, 0.2, 0.06, 0, eave - 0.1, D / 2 + 0.03, trimC));
    const rp = roofX(W, D, eave, eave, 0, yr, 0.4, 0.5, roofC, trimC);
    // porch canopy over the door on two posts
    const cz = D / 2, cy = dt + 0.75;
    const cr = roofX(1.9, 3.6, cy, cy, 0, cy + 0.75, 0.05, 0.05, roofC, trimC);
    for (const k of ['top', 'under']) { cr[k].rotateY(Math.PI / 2); cr[k].translate(doorX, 0, cz + 0.95); }
    out.roof.push(cr.top); out.dark.push(cr.under);
    for (const f of cr.fascia) { f.rotateY(Math.PI / 2); f.translate(doorX, 0, cz + 0.95); out.trim.push(f); }
    out.siding.push(polyZ([[doorX - 1.8, cy], [doorX + 1.8, cy], [doorX, cy + 0.75]], cz + 1.9, 1, trimC));
    for (const s of [-1, 1]) out.trim.push(boxG(0.16, cy - F, 0.16, doorX + s * 1.65, (cy + F) / 2, cz + 1.8, trimC));
    out.trim.push(boxG(3.5, 0.14, 0.14, doorX, cy - 0.07, cz + 1.8, trimC));
    out.stone.push(boxUV(paint(prep(new THREE.BoxGeometry(3.8, F, 2.2)).translate(doorX, F / 2, cz + 1.1), L(0x9a958c)), 1.1));
    out.stone.push(boxG(2.2, F * 0.5, 0.4, doorX, F * 0.25, cz + 2.4, L(0x9a958c), 1.1));
    // windows with flower boxes
    const wo = { trim: trimC, shutters: L(0xd8643a), box: L(0xf6f4ee), flowers: [L(0xe0405a), L(0xf6d040), L(0xf2f0f0), L(0xd05aa0)] };
    for (const x of [-5.0, -3.4, 3.4, 5.0]) addWindow(out, x, F + 1.45, D / 2, 0.95, 1.3, 'z+', wo);
    for (const s of [-1, 1]) for (const z of [-2.5, 0, 2.5]) addWindow(out, s * W / 2, F + 1.55, z, 1.0, 1.35, s > 0 ? 'x+' : 'x-', { trim: trimC });
    for (const x of [-4, 0, 4]) addWindow(out, x, F + 1.55, -D / 2, 1.0, 1.35, 'z-', { trim: trimC });
    // cupola with a weathervane, for a friendly landmark silhouette
    out.siding.push(boxUV(paint(prep(new THREE.BoxGeometry(1.0, 0.9, 1.0)).translate(0, yr + 0.3, 0), wallC), 0.96));
    const cp = roofX(1.0, 1.0, yr + 0.75, yr + 0.75, 0, yr + 1.25, 0.12, 0.12, roofC, trimC);
    out.roof.push(cp.top); out.dark.push(cp.under); out.trim.push(...cp.fascia);
    out.siding.push(polyX([[0.5, yr + 0.75], [-0.5, yr + 0.75], [0, yr + 1.25]], 0.5, 1, wallC), polyX([[0.5, yr + 0.75], [-0.5, yr + 0.75], [0, yr + 1.25]], -0.5, -1, wallC));
    out.dark.push(...weathervane(0, yr + 1.3, 0));
    const grp = new THREE.Group();
    grp.name = 'pound';
    grp.add(meshOf(boxUV(merge(out.siding), 0.96), mat('clapboard', { map: TX.clapboard() })));
    grp.add(meshOf(merge([...out.trim, ...rp.fascia, ...out.dark, rp.under]), mat('paint', { map: TX.wood() })));
    grp.add(meshOf(merge([rp.top, ...out.roof]), mat('shingle', { map: TX.shingle() })));
    grp.add(meshOf(merge(out.glass), mat('windowGlow', { emissive: 0xffbb66, glow: 'night' }), false, false));
    grp.add(meshOf(merge(out.stone), mat('stoneWall', { map: TX.stone() })));
    // the sign over the door and a paw medallion on the gable
    // the sign hangs on the front of the porch canopy; a paw medallion on the gable above
    const signTexP = boardTex('poundSign', 'ANIMAL POUND', { w: 1024, h: 200, size: 0.56 });
    const bm = meshOf(boxG(3.3, 0.72, 0.1, 0, 0, 0, L(0x2f6a6a)), mat('paint', { map: TX.wood() }));
    bm.position.set(doorX, cy - 0.5, cz + 1.86);
    grp.add(bm);
    grp.add(decal(signTexP, 'poundSignMat', 3.16, 0.62, doorX, cy - 0.5, cz + 1.915));
    grp.add(decal(pawTex(), 'pawDecalMat', 0.6, 0.6, doorX, cy + 0.27, cz + 1.915, 0, true));
    for (const s of [-1, 1]) grp.add(decal(pawTex(), 'pawDecalMat', 1.6, 1.6, 0, eave + 1.0, s * (D / 2 + 0.02), s > 0 ? 0 : Math.PI, true));
    const door = new THREE.Mesh(doorGeo(dw, dh, L(0xd8443a), { lite: true }), mat('paint', { map: TX.wood() }));
    door.name = 'door';
    door.position.set(doorX - dw / 2, F, D / 2 + 0.01);
    door.castShadow = true; door.receiveShadow = true;
    grp.add(door);
    grp.userData = { w: W, d: D, h: yr + 1.9, hw: W / 2 + 0.1, hd: D / 2 + 0.1, outside: { x: doorX, z: D / 2 + 2.6 + 1.2 }, floorY: F, name: 'pound', doors: [doorRec('door', 'swing', 1.45)], roof: { across: 'z', pos: [[0, yr], [D / 2, eave]] } };
    return grp;
  }
  function pound() {
    if (!poundGrp) poundGrp = buildPound();
    const g = poundGrp.clone();
    g.userData = JSON.parse(JSON.stringify(poundGrp.userData));
    g.userData.door = g.getObjectByName('door');
    return resolveDoors(g);
  }

  /* ---------- pound interior ---------- */
  let poundInGrp = null;
  function buildPoundInterior() {
    const W = 12, D = 8, H = 3.0, T = 0.16, hw = W / 2, hd = D / 2;
    const r = rng(8484);
    const B = { wood: [], fabric: [], masonry: [], ceramic: [], plant: [], glass: [], lamp: [], fire: [], pic: [], floor: [], wall: [], metal: [], wire: [], bags: [], chain: [] };
    const trimC = L(0xfbfaf4), wood = L(0xb07a44), wallC = L(0xd6e8d0), wains = L(0xf6f2e6);
    const doorX = 0, dw = 1.3, dh = 2.25;
    B.floor.push(boxUV(paint(prep(new THREE.BoxGeometry(W + T * 2, 0.1, D + T * 2)).translate(0, -0.05, 0), L(0xd0a066)), 0.75));
    B.wall.push(boxG(W + T * 2, H, T, 0, H / 2, -hd - T / 2, wallC, 1.3), boxG(T, H, D, -hw - T / 2, H / 2, 0, wallC, 1.3), boxG(T, H, D, hw + T / 2, H / 2, 0, wallC, 1.3));
    B.wall.push(boxG(doorX - dw / 2 + hw + T, H, T, (-hw - T + doorX - dw / 2) / 2, H / 2, hd + T / 2, wallC, 1.3));
    B.wall.push(boxG(hw + T - (doorX + dw / 2), H, T, (doorX + dw / 2 + hw + T) / 2, H / 2, hd + T / 2, wallC, 1.3));
    B.wall.push(boxG(dw, H - dh, T, doorX, dh + (H - dh) / 2, hd + T / 2, wallC, 1.3));
    const out = prep(new THREE.PlaneGeometry(dw, dh)).rotateY(Math.PI).translate(doorX, dh / 2, hd + T + 0.02);
    B.glass.push(setGlow(paint(out, L(0x6a7a6a)), 1));
    const capC = mulc(trimC, 0.95);
    B.wood.push(boxG(W + T * 2 + 0.04, 0.04, T + 0.04, 0, H + 0.02, -hd - T / 2, capC), boxG(T + 0.04, 0.04, D + T * 2, -hw - T / 2, H + 0.02, 0, capC), boxG(T + 0.04, 0.04, D + T * 2, hw + T / 2, H + 0.02, 0, capC));
    B.wood.push(boxG(doorX - dw / 2 + hw + T, 0.04, T + 0.04, (-hw - T + doorX - dw / 2) / 2, H + 0.02, hd + T / 2, capC), boxG(hw + T - (doorX - dw / 2), 0.04, T + 0.04, (doorX - dw / 2 + hw + T) / 2, H + 0.02, hd + T / 2, capC));
    // wainscot all around
    B.wood.push(boxG(W, 1.0, 0.03, 0, 0.5, -hd + 0.015, wains), boxG(0.03, 1.0, D, -hw + 0.015, 0.5, 0, wains), boxG(0.03, 1.0, D, hw - 0.015, 0.5, 0, wains));
    B.wood.push(boxG(hw - dw / 2 - 0.1, 1.0, 0.03, (-hw + doorX - dw / 2 - 0.1) / 2, 0.5, hd - 0.015, wains), boxG(hw - dw / 2 - 0.1, 1.0, 0.03, (hw + doorX + dw / 2 + 0.1) / 2, 0.5, hd - 0.015, wains));
    B.wood.push(boxG(W, 0.05, 0.05, 0, 1.0, -hd + 0.03, trimC), boxG(0.05, 0.05, D, -hw + 0.03, 1.0, 0, trimC), boxG(0.05, 0.05, D, hw - 0.03, 1.0, 0, trimC));
    B.wood.push(boxG(0.12, dh + 0.1, 0.05, doorX - dw / 2 - 0.06, (dh + 0.1) / 2, hd - 0.02, trimC), boxG(0.12, dh + 0.1, 0.05, doorX + dw / 2 + 0.06, (dh + 0.1) / 2, hd - 0.02, trimC), boxG(dw + 0.34, 0.12, 0.06, doorX, dh + 0.06, hd - 0.02, trimC));
    // windows
    for (const x of [-5.0, -3.4, 3.4, 5.0]) inWindow(B, x, 1.65, hd, Math.PI, 0.95, 1.3, trimC, L(0xd8643a));
    for (const z of [-0.2, 2.5]) { inWindow(B, -hw, 1.75, z, Math.PI / 2, 1.0, 1.3, trimC, null); inWindow(B, hw, 1.75, z, -Math.PI / 2, 1.0, 1.3, trimC, null); }
    // ----- cages along the back wall -----
    const cw = 1.2, ch = 1.0, cd = 1.0, nC = 6, cx0 = -hw + 0.35;
    const cages = [], cageDoorAt = [];
    const steel = L(0xb8bec4), steelDark = L(0x7a8288);
    B.wood.push(boxG(nC * cw + 0.1, 0.12, cd + 0.1, cx0 + nC * cw / 2, 0.06, -hd + cd / 2 + 0.02, L(0x7a8a8e)));
    for (let i = 0; i < nC; i++) {
      const x0 = cx0 + i * cw, x1 = x0 + cw, xc = (x0 + x1) / 2, z0 = -hd + 0.02, z1 = z0 + cd, y0 = 0.12, y1 = y0 + ch;
      // wire panels: sides (shared ones only once), top
      const panel = (w, h, x, y, z, ry, rx = 0) => {
        const g = prep(new THREE.PlaneGeometry(w, h)); if (rx) g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z); return paint(g, [1, 1, 1]);
      };
      if (i === 0) B.wire.push(panel(cd, ch, x0, (y0 + y1) / 2, (z0 + z1) / 2, Math.PI / 2));
      B.wire.push(panel(cd, ch, x1, (y0 + y1) / 2, (z0 + z1) / 2, Math.PI / 2));
      B.wire.push(panel(cw, cd, xc, y1, (z0 + z1) / 2, 0, -Math.PI / 2));
      // frame bars
      for (const x of [x0, x1]) for (const z of [z1]) B.metal.push(boxG(0.035, ch, 0.035, x, (y0 + y1) / 2, z, steel));
      B.metal.push(boxG(cw, 0.035, 0.035, xc, y1, z1, steel), boxG(cw, 0.035, 0.035, xc, y0 + 0.02, z1, steel));
      B.metal.push(boxG(0.035, 0.035, cd, x1, y1, (z0 + z1) / 2, steel));
      // front door: a wire panel hinged at the left front edge (a real door, built below)
      r(); // keeps the random sequence of the rest of the room
      cageDoorAt.push([x0 + 0.03, (y0 + y1) / 2, z1 + 0.02]);
      // cushion and a name plate
      const cush = roundBox(0.8, 0.1, 0.7, 0.04, L([0xe8a2aa, 0x8ac6c4, 0xf2d070, 0xb8a0d0, 0xa8d08a, 0xf0b080][i]));
      B.fabric.push(cush.translate(xc, y0 + 0.05, z0 + cd * 0.5));
      B.wood.push(boxG(0.5, 0.16, 0.02, xc, y1 + 0.14, z1 - 0.02, L(0xf6ecd2)));
      B.wood.push(boxG(0.06, 0.06, 0.012, xc - 0.18, y1 + 0.14, z1 - 0.005, L(0xc8643a)));
      cages.push({ x: xc, z: z0 + cd * 0.45, yaw: 0, y: y0 + 0.08 });
    }
    // ----- two kennel runs on the floor: chain link panels on pipe frames, a door that swings in, a raised bed and a bowl -----
    const pens = [{ x: -3.4, z: -0.6, w: 2.8, d: 2.0 }, { x: 0.3, z: -0.6, w: 2.8, d: 2.0 }];
    const penCol = [L(0xa8d08a), L(0xf2d070)], cotCol = [L(0x2f6a6a), L(0xc8643a)], blanketCol = [L(0xf2d070), L(0x8ac6c4)];
    const RH = 1.3, gap = 1.0, runDoorAt = [];
    pens.forEach((p, k) => {
      const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2, gl = p.x - gap / 2, gr = p.x + gap / 2;
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [p.x, z0], [x0, p.z], [x1, p.z], [gl, z1], [gr, z1]]) B.metal.push(pipeGeo(x, 0, z, x, RH + 0.03, z, 0.026, steel));
      for (const y of [RH, 0.06]) {
        B.metal.push(pipeGeo(x0, y, z0, x1, y, z0, 0.02, steel), pipeGeo(x0, y, z0, x0, y, z1, 0.02, steel), pipeGeo(x1, y, z0, x1, y, z1, 0.02, steel));
        B.metal.push(pipeGeo(x0, y, z1, gl, y, z1, 0.02, steel), pipeGeo(gr, y, z1, x1, y, z1, 0.02, steel));
      }
      B.metal.push(pipeGeo(gl, RH, z1, gr, RH, z1, 0.02, steel));
      for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x0, z0, x0, z1], [x1, z0, x1, z1], [x0, z1, gl, z1], [gr, z1, x1, z1]]) B.chain.push(vPanel(ax, az, bx, bz, 0.05, RH));
      // soft mat, a raised dog cot with a blanket, a steel bowl and a toy
      B.fabric.push(roundBox(p.w - 0.2, 0.03, p.d - 0.2, 0.012, penCol[k]).translate(p.x, 0.015, p.z));
      const bx = p.x + 0.35, bz = z0 + 0.5, cy = 0.17;
      for (const s of [-1, 1]) B.metal.push(pipeGeo(bx - 0.5, cy, bz + s * 0.31, bx + 0.5, cy, bz + s * 0.31, 0.018, steelDark), pipeGeo(bx + s * 0.5, cy, bz - 0.31, bx + s * 0.5, cy, bz + 0.31, 0.018, steelDark));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.metal.push(pipeGeo(bx + sx * 0.44, 0.03, bz + sz * 0.27, bx + sx * 0.46, cy, bz + sz * 0.29, 0.016, steelDark));
      B.fabric.push(roundBox(0.98, 0.03, 0.6, 0.012, cotCol[k]).translate(bx, cy + 0.005, bz));
      const bl = roundBox(0.46, 0.06, 0.52, 0.025, blanketCol[k]);
      eachVertex(bl, (q) => { q.y += Math.sin(q.x * 9) * 0.012; });
      B.fabric.push(smoothNormals(bl).rotateY(0.15).translate(bx + 0.18, cy + 0.05, bz));
      const bwl = { x: x1 - 0.35, z: z1 - 0.4 };
      B.metal.push(lathe([[0, 0], [0.1, 0], [0.13, 0.01], [0.15, 0.065], [0.16, 0.07], [0.15, 0.072], [0.12, 0.026], [0, 0.026]], 14, L(0xd8dde2)).translate(bwl.x, 0, bwl.z));
      const kr = rng(77 + k);
      for (let i = 0; i < 10; i++) { const a = kr() * TAU, d = kr() * 0.08; B.ceramic.push(paint(place(new THREE.IcosahedronGeometry(0.016, 0), bwl.x + Math.cos(a) * d, 0.04, bwl.z + Math.sin(a) * d), L(0x8a5a2a))); }
      runDoorAt.push([gl + 0.03, z1]);
      Object.assign(p, { bed: { x: bx, z: bz }, bowl: bwl });
      const bone = merge([boxG(0.18, 0.04, 0.04, 0, 0, 0, L(0xf6ecd2)), paint(place(new THREE.IcosahedronGeometry(0.035, 0), -0.1, 0, 0.02), L(0xf6ecd2)), paint(place(new THREE.IcosahedronGeometry(0.035, 0), -0.1, 0, -0.02), L(0xf6ecd2)), paint(place(new THREE.IcosahedronGeometry(0.035, 0), 0.1, 0, 0.02), L(0xf6ecd2)), paint(place(new THREE.IcosahedronGeometry(0.035, 0), 0.1, 0, -0.02), L(0xf6ecd2))]);
      B.ceramic.push(bone.rotateY(0.6 + k).translate(p.x + 0.5, 0.06, p.z + 0.3));
    });
    // ----- front desk (left of the door), the receptionist stands behind it facing into the room -----
    const dx = -2.7, dz = 2.6, desk = { x: dx + 0.3, z: dz + 0.8 };
    B.wood.push(boxG(2.2, 1.0, 0.6, dx, 0.5, dz, wood, 1.5), boxG(2.35, 0.06, 0.75, dx, 1.03, dz, mulc(wood, 0.85), 1.5));
    B.wood.push(boxG(2.0, 0.6, 0.02, dx, 0.5, dz - 0.31, L(0x2f6a6a)));
    for (const s of [-1, 1]) B.wood.push(boxG(0.1, 0.1, 0.012, dx + s * 0.55, 0.62, dz - 0.32, L(0xf6ecd2)));
    B.wood.push(boxG(0.5, 0.35, 0.03, dx + 0.3, 1.24, dz + 0.05, L(0x2a2a2a)), boxG(0.08, 0.15, 0.06, dx + 0.3, 1.1, dz + 0.03, L(0x2a2a2a)));
    B.glass.push(setGlow(paint(prep(new THREE.PlaneGeometry(0.44, 0.29)).rotateY(Math.PI).translate(dx + 0.3, 1.24, dz + 0.068), L(0x6a9ab8)), 0.6));
    B.ceramic.push(lathe([[0, 0], [0.09, 0], [0.12, 0.02], [0.12, 0.08], [0, 0.08]], 10, L(0x3a7ac0)).translate(dx - 0.6, 1.06, dz - 0.15));
    for (let i = 0; i < 8; i++) B.ceramic.push(paint(place(new THREE.IcosahedronGeometry(0.025, 0), dx - 0.6 + (r() - 0.5) * 0.12, 1.15, dz - 0.15 + (r() - 0.5) * 0.12), L([0xe0405a, 0xf2c83a, 0x4a9ad0][i % 3])));
    B.wood.push(boxG(0.3, 0.02, 0.22, dx - 0.15, 1.07, dz + 0.1, L(0xf6f2ea)));
    const chairT = { wood: [], fabric: [] };
    chairGeo(chairT, wood, L(0x2f6a6a));
    for (const k in chairT) for (const g of chairT[k]) B[k].push(g.translate(desk.x, 0, desk.z + 0.25));
    // ----- shelves of food bags on the left wall -----
    for (let u = 0; u < 2; u++) {
      const zc = -1.0 + u * 1.5 + 0.9, x = -hw + 0.25;
      for (const s of [-1, 1]) B.wood.push(boxG(0.4, 2.0, 0.04, x, 1.0, zc + s * 0.6, wood));
      for (const y of [0.1, 0.75, 1.4, 1.98]) B.wood.push(boxG(0.4, 0.04, 1.24, x, y, zc, wood));
      for (const y of [0.12, 0.77, 1.42]) {
        let z = zc - 0.55;
        while (z < zc + 0.45) {
          const bw = 0.22 + r() * 0.08, bh = 0.32 + r() * 0.18, bc = L([0xb8401e, 0x245a9a, 0x2e7a3e, 0xc8901a, 0x6a3a8a][Math.floor(r() * 5)]);
          const bag = roundBox(0.28, bh, bw, 0.05, null);
          eachVertex(bag, (p) => { if (p.y > bh * 0.3) { const k = 1 - (p.y - bh * 0.3) / bh * 0.5; p.z *= k; } });
          paint(bag, (px, py) => mulc(bc, py > bh * 0.3 ? 0.8 : 1));
          B.bags.push(bag.translate(x + 0.02, y + bh / 2 + 0.02, z + bw / 2));
          // paper label with a paw dot on the front of the bag
          B.bags.push(boxG(0.01, bh * 0.28, bw * 0.7, x + 0.165, y + bh * 0.42, z + bw / 2, L(0xf6ecd2)));
          B.bags.push(boxG(0.01, bh * 0.1, bw * 0.2, x + 0.172, y + bh * 0.42, z + bw / 2, mulc(bc, 0.9)));
          z += bw + 0.03;
        }
      }
    }
    // ----- vet corner (back right) -----
    const vet = { x: 4.2, z: -1.9, y: 0.86 };
    B.metal.push(boxG(1.3, 0.05, 0.7, vet.x, 0.84, vet.z, L(0xd8dde2)), boxG(1.2, 0.04, 0.6, vet.x, 0.25, vet.z, steelDark));
    for (const sx of [-1, 1]) B.metal.push(boxG(0.06, 0.82, 0.5, vet.x + sx * 0.55, 0.41, vet.z, steel));
    B.fabric.push(roundBox(1.1, 0.04, 0.55, 0.015, L(0x8ac6c4)).translate(vet.x, 0.88, vet.z));
    // tall supply cabinet against the right wall
    B.wood.push(boxG(0.45, 1.9, 1.0, hw - 0.25, 0.95, -hd + 1.0, L(0xf4f2ec), 1));
    B.wood.push(boxG(0.02, 1.8, 0.02, hw - 0.475, 0.95, -hd + 1.0, L(0xb8b0a0)));
    for (const z of [-0.08, 0.08]) B.metal.push(boxG(0.02, 0.18, 0.02, hw - 0.49, 1.0, -hd + 1.0 + z, steel));
    // wall cabinet with jars, a scale and the VET sign
    B.wood.push(boxG(1.4, 0.04, 0.3, vet.x + 0.2, 1.55, -hd + 0.17, wood), boxG(1.4, 0.04, 0.3, vet.x + 0.2, 1.95, -hd + 0.17, wood));
    for (let i = 0; i < 7; i++) {
      const jc = L([0xe8e2d4, 0x9ad0e8, 0xf2c83a, 0xe8a2aa][i % 4]);
      B.ceramic.push(lathe([[0, 0], [0.05, 0], [0.05, 0.14], [0.03, 0.16], [0.03, 0.19], [0, 0.19]], 8, jc).translate(vet.x - 0.4 + i * 0.18, i < 4 ? 1.57 : 1.97, -hd + 0.17));
    }
    B.metal.push(boxG(0.5, 0.05, 0.4, vet.x + 1.0, 0.03, vet.z + 1.2, steel), boxG(0.06, 0.6, 0.06, vet.x + 1.0, 0.33, vet.z + 1.0, steel));
    B.ceramic.push(prep(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 14)).rotateX(Math.PI / 2).translate(vet.x + 1.0, 0.7, vet.z + 1.03));
    paint(B.ceramic[B.ceramic.length - 1], L(0xf6f4ee));
    // pet play corner with bed, bowls and ball (right front)
    const pet = { x: 4.6, z: 2.6 }, bowl = { x: 3.2, z: 3.3 }, water = { x: 3.65, z: 3.3 };
    petCorner(B, pet.x, pet.z, 0x2f6a6a);
    bowlsGeo(B, bowl.x, bowl.z, water.x, water.z);
    rugGeo(B, 1.3, 0.9, [0xc8643a, 0xf2d070, 0x2f6a6a, 0xf6ecd2]);
    B.fabric.push(B.fabric.pop().translate(4.2, 0, 2.3));
    // plants and pictures
    sub(B, (t) => plantGeo(t, 1.4, r, L(0x3a7a32)), 1.6, hd - 0.45);
    sub(B, (t) => plantGeo(t, 1.1, r, L(0x4a8a3a)), -hw + 0.45, hd - 0.45);
    pictureGeo(B, -4.5, 2.0, -hd + 0.01, 0, 0.6, 0.45, 3, wood);
    pictureGeo(B, -hw + 0.01, 2.1, -2.6, Math.PI / 2, 0.55, 0.42, 0, wood);
    pictureGeo(B, hw - 0.01, 2.1, 1.2, -Math.PI / 2, 0.55, 0.42, 2, wood);
    // hanging lamps (glow at night)
    for (const x of [-1.6, 1.6]) {
      B.metal.push(boxG(0.06, 0.12, 0.2, x, 2.2, -hd + 0.1, L(0x3a3430)));
      lampShade(B, x, 2.25, -hd + 0.2, 0.08, 0.13, 0.2);
    }
    for (const z of [-2.2, 1.6]) {
      B.metal.push(boxG(0.2, 0.12, 0.06, hw - 0.1, 2.2, z, L(0x3a3430)));
      lampShade(B, hw - 0.2, 2.25, z, 0.08, 0.13, 0.2);
    }
    for (const g of B.plant) eachVertex(g, (p) => { p.x = clamp(p.x, -hw + 0.04, hw - 0.04); p.z = clamp(p.z, -hd + 0.04, hd - 0.04); });
    // assemble
    const grp = new THREE.Group();
    grp.name = 'pound-interior';
    const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
    add(B.floor, mat('floorPlanks', { map: TX.planks() }), false);
    add(B.wall, mat('wallPlaster', { map: TX.plaster() }));
    add(B.wood, mat('paint', { map: TX.wood() }));
    add(B.fabric, mat('fabric', { map: TX.fabric() }));
    add(B.bags, mat('fabric', { map: TX.fabric() }));
    add(B.ceramic, mat('ceramic', { std: true, roughness: 0.35 }));
    add(B.metal, mat('metal', { std: true, roughness: 0.35, metalness: 0.6 }));
    add([boxUV(merge(B.wire), 1 / 0.6)], mat('wire', { map: TX.wire(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xc8ccd0, std: true, metalness: 0.5, roughness: 0.4 }));
    add([boxUV(merge(B.chain), CHAIN_UV)], chainMat());
    add(B.plant, mat('plantIn', { side: THREE.DoubleSide }));
    add(B.glass, mat('windowDay', { emissive: 0xcfe6ff, glow: 'day' }), false);
    add(B.lamp, mat('lampGlow', { emissive: 0xffc070, glow: 'night' }), false);
    add(B.pic, mat('pictures', { map: TX.pictures() }), false);
    // VET sign and a "Welcome" board behind the desk
    grp.add(decal(boardTex('vetSign', 'VET', { w: 256, h: 128, size: 0.62, bg: '#f6f4ee', border: '#c8463a', ink: '#c8463a', paws: false }), 'vetSignMat', 0.9, 0.45, vet.x + 0.2, 2.45, -hd + 0.02));
    grp.add(decal(boardTex('welcomeSign', 'Welcome, friend!', { w: 1024, h: 160, size: 0.5 }), 'welcomeMat', 2.6, 0.4, -hw + 0.02, 2.45, 1.0, Math.PI / 2));
    // door and ball
    const door = new THREE.Mesh(mirrorX(doorGeo(dw, dh, mulc(trimC, 0.97), { lite: false })).rotateY(Math.PI), mat('paint', { map: TX.wood() }));
    door.name = 'door';
    door.position.set(doorX - dw / 2, 0, hd - 0.04);
    door.castShadow = true;
    grp.add(door);
    const ball = new THREE.Mesh(ballGeo(), mat('toyBall', { std: true, roughness: 0.45 }));
    ball.name = 'ball'; ball.position.set(3.4, 0.09, 1.6); ball.castShadow = true;
    grp.add(ball);
    const doors = [doorRec('door', 'swing', 1.45)];
    // kennel run doors: pipe frame with chain link, hinged on the left, swing into the run
    const metalM = mat('metal', { std: true, roughness: 0.35, metalness: 0.6 }), dW = gap - 0.06, dH = RH - 0.08;
    const rdFrame = merge([pipeGeo(0, 0.07, 0, dW, 0.07, 0, 0.018, steel), pipeGeo(0, dH, 0, dW, dH, 0, 0.018, steel), pipeGeo(0.012, 0.07, 0, 0.012, dH, 0, 0.018, steel), pipeGeo(dW, 0.07, 0, dW, dH, 0, 0.018, steel),
      pipeGeo(0, dH * 0.55, 0, dW, dH * 0.55, 0, 0.012, steel), boxG(0.12, 0.04, 0.05, dW - 0.02, dH * 0.6, 0.03, steelDark), boxG(0.05, 0.06, 0.06, 0, 0.3, 0, steelDark), boxG(0.05, 0.06, 0.06, 0, dH - 0.2, 0, steelDark)]);
    const rdLink = boxUV(vPanel(0, 0, dW, 0, 0.08, dH), CHAIN_UV);
    runDoorAt.forEach(([x, z], k) => {
      const pv = pivot('runDoor' + k, x, 0, z);
      pv.add(meshOf(rdFrame, metalM), meshOf(rdLink, chainMat()));
      grp.add(pv);
      pens[k].door = doors.length;
      doors.push(doorRec(pv.name, 'swing', 1.5));
    });
    // small doors on the wall cages (wire panel, hinged at the left; they swing out, the cages are too shallow to swing in)
    const cdW = cw - 0.06, cdH = ch - 0.06;
    const cdPanel = boxUV(paint(prep(new THREE.PlaneGeometry(cdW, cdH)).translate(cdW / 2, 0, 0), [1, 1, 1]), 1 / 0.6);
    const cdEdge = merge([boxG(cdW, 0.03, 0.03, cdW / 2, cdH / 2, 0, steelDark), boxG(cdW, 0.03, 0.03, cdW / 2, -cdH / 2, 0, steelDark), boxG(0.03, cdH, 0.03, cdW, 0, 0, steelDark), boxG(0.03, cdH, 0.03, 0, 0, 0, steelDark), boxG(0.03, 0.12, 0.05, cdW - 0.02, 0, 0.03, steel)]);
    const wireM = mat('wire', { map: TX.wire(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xc8ccd0, std: true, metalness: 0.5, roughness: 0.4 });
    const cageDoors = [];
    cageDoorAt.forEach(([x, y, z], i) => {
      const pv = pivot('cageDoor' + i, x, y, z);
      pv.add(meshOf(cdPanel, wireM), meshOf(cdEdge, metalM));
      grp.add(pv);
      cages[i].door = doors.length;
      cageDoors.push(doors.length);
      doors.push(doorRec(pv.name, 'swing', -1.75));
    });
    const colliders = [
      { box: true, x: 0, z: -hd - T / 2, hw: hw + T, hd: T / 2 + 0.05 }, { box: true, x: -hw - T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: hw + T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: (-hw - T + doorX - dw / 2) / 2, z: hd + T / 2, hw: (doorX - dw / 2 + hw + T) / 2, hd: T / 2 + 0.05 },
      { box: true, x: (doorX + dw / 2 + hw + T) / 2, z: hd + T / 2, hw: (hw + T - doorX - dw / 2) / 2, hd: T / 2 + 0.05 },
      { box: true, x: dx, z: dz, hw: 1.18, hd: 0.38 },
      { box: true, x: -hw + 0.25, z: 0.65, hw: 0.25, hd: 1.4 },
      { box: true, x: vet.x, z: vet.z, hw: 0.68, hd: 0.38 }, { box: true, x: hw - 0.25, z: -hd + 1.0, hw: 0.25, hd: 0.52 },
      { x: 1.6, z: hd - 0.45, r: 0.35 }, { x: -hw + 0.45, z: hd - 0.45, r: 0.3 },
    ];
    // cage side walls (thin) so animals enter from the front only
    for (let i = 0; i <= nC; i++) colliders.push({ box: true, x: cx0 + i * cw, z: -hd + 0.52, hw: 0.04, hd: 0.5 });
    for (const p of pens) {
      const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2, gl = p.x - gap / 2, gr = p.x + gap / 2;
      colliders.push({ box: true, x: p.x, z: z0, hw: p.w / 2, hd: 0.05 }, { box: true, x: x0, z: p.z, hw: 0.05, hd: p.d / 2 }, { box: true, x: x1, z: p.z, hw: 0.05, hd: p.d / 2 });
      colliders.push({ box: true, x: (x0 + gl) / 2, z: z1, hw: (gl - x0) / 2, hd: 0.05 }, { box: true, x: (x1 + gr) / 2, z: z1, hw: (x1 - gr) / 2, hd: 0.05 });
      p.entry = { x: p.x, z: z1 + 0.5 };
      p.doorCollider = { box: true, x: p.x, z: z1, hw: gap / 2, hd: 0.05, rot: 0 };
    }
    for (const c of colliders) if (c.box && c.rot === undefined) c.rot = 0;
    grp.userData = {
      w: W, d: D, wallH: H, name: 'pound',
      spawn: { x: doorX, z: hd - 1.1, yaw: Math.PI },
      exit: { x: doorX, z: hd - 0.3, r: 0.7 },
      petBed: pet, bowl, water,
      light: { x: 0, y: 2.5, z: 0.2 },
      colliders, cages, pens: pens.map((p) => JSON.parse(JSON.stringify(p))),
      vet: { x: vet.x, z: vet.z, y: vet.y },
      desk: { x: desk.x, z: desk.z },
      doors, cageDoors,
    };
    return grp;
  }
  function poundInterior() {
    if (!poundInGrp) poundInGrp = buildPoundInterior();
    const g = poundInGrp.clone();
    g.userData = JSON.parse(JSON.stringify(poundInGrp.userData));
    g.userData.door = g.getObjectByName('door');
    g.userData.ball = g.getObjectByName('ball');
    return resolveDoors(g);
  }

  /* ============================================================
     Grass: one clump of 3 curved tapered blades, 1 unit tall.
     Sways in the shared wind; instanceColor tints the clump.
     ============================================================ */
  let grassObj = null;
  const dryGrassObj = {};
  function grass(opts = {}) {
    if (opts.dry ? dryGrassObj.v : grassObj) return opts.dry ? dryGrassObj.v : grassObj;
    const S = soup();
    const r = rng(99);
    // round 11: less yellow tips; the dry (savanna) kind is pale straw with a brown base and its own material
    const baseC = opts.dry ? L(0x6a5a3a) : L(0x1c3c12), tipC = opts.dry ? L(0xf0e2b8) : L(0x7aa646);
    // round 19: a real clump of grass instead of three tiny blades: nine blades fanning out from a spot about 5 cm
    // across, of different heights, widths and bends (the long ones arch over, a few stand straight), each a little
    // different in color (a yellower one, a bluer one, the odd dry one), dark at the base where they shade each other.
    // The short ones are two segments and the long ones three, so a clump is about 33 triangles.
    const blades = opts.blades || 9;
    const dryC = L(0x9a8a4a), blueC = L(0x4f7a46), yelC = L(0x9aae4e);
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * TAU + r() * 0.7;
      const off = 0.04 + Math.sqrt(r()) * 0.3;
      const ox = Math.cos(a) * off, oz = Math.sin(a) * off;
      const tall = b < 3;
      const h = tall ? 0.85 + r() * 0.15 : 0.42 + r() * 0.4;
      // leaning out from the middle of the clump, more for the long ones; a turn so they don't all point outward
      const da = a + (r() - 0.5) * 1.2, lean = (tall ? 0.35 + r() * 0.45 : 0.15 + r() * 0.35) * (opts.dry ? 0.7 : 1);
      const w = (opts.dry ? 0.03 : 0.04) + r() * 0.025;
      const d = new V3(Math.cos(da), 0, Math.sin(da)), side = new V3(-d.z, 0, d.x);
      const seg = tall ? 3 : 2;
      // the blade curves over: height drops a little as it leans (an arch), never below the ground
      const P = (t) => new V3(ox + d.x * lean * t * t * h, h * t * (1 - 0.22 * lean * t * t), oz + d.z * lean * t * t * h);
      const tint = r(), bc = mixc(baseC, [0.02, 0.03, 0.015], 0.25);
      let tc = tipC;
      if (!opts.dry) { if (tint < 0.12) tc = dryC; else if (tint < 0.35) tc = mixc(tipC, yelC, 0.6); else if (tint < 0.55) tc = mixc(tipC, blueC, 0.6); }
      else if (tint < 0.3) tc = mixc(tipC, L(0xb89a62), 0.6);
      for (let i = 0; i < seg; i++) {
        const t0 = i / seg, t1 = (i + 1) / seg;
        const w0 = w * (1 - t0 * 0.7), w1 = i === seg - 1 ? 0 : w * (1 - t1 * 0.7);
        const p0 = P(t0), p1 = P(t1);
        const c0 = mixc(bc, tc, Math.pow(t0, 0.7)), c1 = mixc(bc, tc, Math.pow(t1, 0.7));
        const a0 = p0.clone().addScaledVector(side, -w0), b0 = p0.clone().addScaledVector(side, w0);
        const a1 = p1.clone().addScaledVector(side, -w1), b1 = p1.clone().addScaledVector(side, w1);
        if (i === seg - 1) S.tri(a0, b0, p1, c0, c0, c1, [0, t0], [1, t0], [0.5, t1]);
        else S.quad(a0, b0, b1, a1, c0, c0, c1, c1, [0, t0], [1, t0], [1, t1], [0, t1]);
      }
    }
    const geometry = S.geo(false);
    // normals point mostly up (soft, no black backsides); a little sideways for shape
    const N = geometry.attributes.normal.array, Pp = geometry.attributes.position.array;
    for (let i = 0; i < N.length; i += 3) {
      const nx = N[i] * 0.25 + Pp[i] * 0.4, nz = N[i + 2] * 0.25 + Pp[i + 2] * 0.4, ny = 1;
      const l = Math.hypot(nx, ny, nz);
      N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
    }
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius = 1.2;
    const uniforms = { time: windU.time, wind: windU.wind };
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
    material.onBeforeCompile = (sh) => {
      sh.uniforms.envTime = windU.time;
      sh.uniforms.envWind = windU.wind;
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'uniform float envTime;\nuniform float envWind;\n' + GLSL_BASE + '\nvoid main() {')
        .replace('#include <begin_vertex>', `
  vec3 transformed = vec3(position);
  {
    vec3 wb = envBase();
    float h = max(position.y, 0.0);
    float hh = h * h;
    // gust: a soft band traveling across the field
    float gp = dot(wb.xz, vec2(0.12, 0.07)) - envTime * 1.6;
    float gust = pow(0.5 + 0.5 * sin(gp), 3.0);
    float ph = wb.x * 0.37 + wb.z * 0.29;
    float s1 = sin(envTime * 2.1 + ph) * 0.12 + sin(envTime * 3.7 + ph * 1.9) * 0.05;
    vec2 dir = normalize(vec2(0.85, 0.5));
    vec2 bend = (dir * (0.10 + gust * 0.35) + vec2(s1, s1 * 0.6)) * envWind;
    transformed.xz += bend * hh;
    transformed.y -= dot(bend, bend) * hh * 0.35;
  }`)
        .replace('#include <color_vertex>', `#include <color_vertex>
  {
    vec3 wb2 = envBase();
    float gp2 = dot(wb2.xz, vec2(0.12, 0.07)) - envTime * 1.6;
    vColor.rgb *= 1.0 + pow(0.5 + 0.5 * sin(gp2), 3.0) * 0.18 * envWind * position.y;
  }`);
    };
    const prevGrass = material.onBeforeCompile;
    material.onBeforeCompile = (sh) => { prevGrass(sh); noFlip(sh); };
    material.customProgramCacheKey = () => 'env-grass';
    const out = { geometry, material, uniforms };
    if (opts.dry) dryGrassObj.v = out; else grassObj = out;
    return out;
  }

  /* round 19: fine short grass for close to the viewer, between the clumps: a patch about a unit across of twenty
     thin blades, each a single long triangle leaning its own way, so the ground near you is covered in grass instead
     of showing flat green between the clumps (it uses the grass material and its wind) */
  const fineGeo = {};
  function grassFine(dry = false) {
    if (fineGeo[dry]) return fineGeo[dry];
    const S = soup(), r = rng(1919);
    const baseC = dry ? L(0x6a5a3a) : L(0x1c3c12), tipC = dry ? L(0xe0d0a0) : L(0x7aa646);
    for (let b = 0; b < 20; b++) {
      const a = r() * TAU, d = Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d;
      const h = 0.45 + r() * 0.55, la = r() * TAU, lean = 0.12 + r() * 0.4, w = 0.035 + r() * 0.025;
      const side = new V3(-Math.sin(la), 0, Math.cos(la));
      const tip = new V3(x + Math.cos(la) * lean * h, h * (1 - 0.15 * lean), z + Math.sin(la) * lean * h);
      const t = r();
      const tc = t < 0.1 ? mixc(tipC, L(0x9a8a4a), 0.8) : t < 0.4 ? mixc(tipC, L(0x9aae4e), 0.5) : t < 0.6 ? mixc(tipC, L(0x4f7a46), 0.5) : tipC;
      S.tri(new V3(x - side.x * w, 0, z - side.z * w), new V3(x + side.x * w, 0, z + side.z * w), tip, baseC, baseC, tc, [0, 0], [1, 0], [0.5, 1]);
    }
    const g = S.geo(false);
    const N = g.attributes.normal.array, P = g.attributes.position.array;
    for (let i = 0; i < N.length; i += 3) { const nx = N[i] * 0.25 + P[i] * 0.1, nz = N[i + 2] * 0.25 + P[i + 2] * 0.1, l = Math.hypot(nx, 1, nz); N[i] = nx / l; N[i + 1] = 1 / l; N[i + 2] = nz / l; }
    g.computeBoundingSphere(); g.boundingSphere.radius = 1.6;
    return (fineGeo[dry] = g);
  }

  /* ============================================================
     Water
     ============================================================ */
  const waterUniforms = { time: { value: 0 } };
  function water(size = 40, opts = {}) {
    const swampy = !!opts.swampy;
    // round 11: the deeper, greener blues of real lakes and ponds (it was a bright swimming-pool blue)
    const shallow = lcol(opts.color != null ? opts.color : swampy ? 0x6a6e3e : 0x3c7484);
    const deep = lcol(opts.deep != null ? opts.deep : swampy ? 0x3a3a20 : 0x0f3446);
    const opacity = opts.opacity != null ? opts.opacity : swampy ? 0.93 : 0.88;
    const seg = Math.max(8, Math.min(64, Math.round(size / 2)));
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights]);
    Object.assign(u, {
      uTime: waterUniforms.time,
      uShallow: { value: shallow }, uDeep: { value: deep },
      uOpacity: { value: opacity }, uSwamp: { value: swampy ? 1 : 0 },
      uSize: { value: size },
    });
    // round 18: opts.depth, the water's look by how deep it is (the Coral Reef): clear turquoise over the sand in the
    // shallows, deep blue where it is deep, a little foam where it is very shallow. A map of the depth over a square
    // (from depth.at, the world's ground height; 0 at the surface, 1 at 20 m and deeper), deep outside it. Only with the
    // define WATER_DEPTH: every other water is drawn as before.
    const dp = opts.depth;
    if (dp) {
      const N = dp.n || 128, data = new Uint8Array(N * N * 4);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const h = dp.at(dp.x0 + ((i + 0.5) / N) * dp.size, dp.z0 + ((j + 0.5) / N) * dp.size), v = Math.round(clamp(-h / 20, 0, 1) * 255), k = (j * N + i) * 4;
        data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 255;
      }
      const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
      tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
      Object.assign(u, { uDepthT: { value: tex }, uDepthB: { value: new V3(dp.x0, dp.z0, 1 / dp.size) }, uTurq: { value: lcol(dp.shallow) }, uMidC: { value: lcol(dp.mid) } });
    }
    const m = new THREE.ShaderMaterial({
      uniforms: u, fog: true, lights: true, transparent: true, depthWrite: false,
      defines: dp ? { WATER_DEPTH: '' } : {},
      vertexShader: `
uniform float uTime;
varying vec3 vWorld;
varying vec2 vLocal;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  vec4 w = modelMatrix * vec4(p, 1.0);
  float t = uTime;
  p.y += (sin(w.x * 0.35 + t * 1.1) * 0.5 + sin(w.z * 0.42 - t * 0.9) * 0.5) * 0.035;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vLocal = position.xz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `
uniform float uTime, uOpacity, uSwamp, uSize;
uniform vec3 uShallow, uDeep;
#ifdef WATER_DEPTH
uniform sampler2D uDepthT;
uniform vec3 uDepthB, uTurq, uMidC;
#endif
varying vec3 vWorld;
varying vec2 vLocal;
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
float wh(vec2 p) { return sin(p.x) * sin(p.y); }
vec2 waveGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  vec2 d1 = vec2(0.8, 0.6), d2 = vec2(-0.5, 0.86), d3 = vec2(0.2, -0.98), d4 = vec2(-0.93, -0.37);
  g += d1 * cos(dot(p, d1) * 1.3 + t * 1.6) * 0.30;
  g += d2 * cos(dot(p, d2) * 2.1 - t * 1.9) * 0.22;
  g += d3 * cos(dot(p, d3) * 3.7 + t * 2.6) * 0.12;
  g += d4 * cos(dot(p, d4) * 6.3 - t * 3.1) * 0.07;
  g += vec2(0.6, -0.8) * cos(dot(p, vec2(0.6, -0.8)) * 11.0 + t * 4.0) * 0.035;
  g += vec2(0.95, 0.3) * cos(dot(p, vec2(0.95, 0.3)) * 19.0 - t * 5.0) * 0.03;
  g += vec2(-0.3, 0.95) * cos(dot(p, vec2(-0.3, 0.95)) * 27.0 + t * 6.0) * 0.022;
  return g;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float t = uTime;
  vec2 g = waveGrad(vWorld.xz, t) * mix(0.16, 0.08, uSwamp);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 sunDir = vec3(0.0, 1.0, 0.0);
  vec3 sunCol = vec3(1.0);
  vec3 skyCol = vec3(0.35, 0.55, 0.8);
  vec3 amb = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    skyCol = hemisphereLights[0].skyColor;
    amb += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.7);
  #endif
  #if NUM_DIR_LIGHTS > 0
    sunDir = directionalLights[0].direction; // view space
    sunCol = directionalLights[0].color;
  #endif
  vec3 ld = normalize((vec4(sunDir, 0.0) * viewMatrix).xyz); // view to world
  // reflected sky: deeper blue overhead, toward the fog/horizon color at grazing angles
  vec3 R = reflect(-V, n);
  vec3 horizon = skyCol;
  #ifdef USE_FOG
    horizon = fogColor;
  #endif
  vec3 refl = mix(horizon, skyCol * vec3(0.55, 0.75, 1.0), smoothstep(0.0, 0.5, R.y));
  refl = mix(refl, refl * normalize(uShallow + 0.05) * 1.6, 0.35);
  // body color: looking down we see into the water (shallow tint, more transparent),
  // at low angles the deep color dominates; slow patches break up uniformity
  float patchN = sin(vWorld.x * 0.21 + sin(vWorld.z * 0.17) * 1.5) * sin(vWorld.z * 0.19 + t * 0.05) * 0.5 + 0.5;
  vec3 body = mix(uShallow, uDeep, clamp(0.95 - ndv * 0.45 + patchN * 0.15, 0.0, 1.0));
  #ifdef WATER_DEPTH
  vec2 dq = (vWorld.xz - uDepthB.xy) * uDepthB.z;
  float dep = (dq.x > 0.0 && dq.y > 0.0 && dq.x < 1.0 && dq.y < 1.0) ? texture2D(uDepthT, dq).r : 1.0;
  body = mix(mix(uTurq, uMidC, smoothstep(0.0, 0.3, dep)), body, smoothstep(0.2, 0.85, dep));
  #endif
  vec3 lit = body * (amb * mix(0.55, 0.85, uSwamp) + sunCol * max(ld.y, 0.0) * mix(0.22, 0.4, uSwamp));
  // soft ripple shading so the surface reads as moving water
  float rip = (g.x * 0.7 + g.y * 0.5) / mix(0.16, 0.08, uSwamp);
  lit *= 1.0 + rip * 0.12;
  vec3 col = mix(lit, refl, min(fres, 0.5) * mix(0.75, 0.4, uSwamp));
  // sun glint
  vec3 h = normalize(ld + V);
  float nh = max(dot(n, h), 0.0);
  float spec = pow(nh, 400.0) * 4.0 + pow(nh, 60.0) * 0.15;
  col += sunCol * spec * mix(1.0, 0.3, uSwamp) * smoothstep(-0.05, 0.1, ld.y);
  float alpha = mix(uOpacity, 1.0, clamp(fres * 1.5 + (1.0 - ndv) * 0.3, 0.0, 1.0));
  #ifdef WATER_DEPTH
  col = mix(lit, refl, min(fres, 0.5) * 0.45);
  alpha = mix(mix(0.32, uOpacity, smoothstep(0.0, 0.5, dep)), 1.0, clamp(fres * 1.2 + (1.0 - ndv) * 0.25, 0.0, 1.0));
  // foam where the water is very shallow, over the reef crest and along the beach
  vec2 fq = vWorld.xz * 0.45 + vec2(t * 0.11, -t * 0.07);
  float fn = sin(fq.x * 2.1 + sin(fq.y * 1.7)) * sin(fq.y * 2.6 + sin(fq.x * 1.3 + t * 0.4)) * 0.5 + 0.5;
  float foam = smoothstep(0.034, 0.012, dep) * smoothstep(0.55, 0.85, fn + rip * 0.08) * (1.0 - step(dep, 0.002));
  col = mix(col, (amb + sunCol * max(ld.y, 0.0)) * 0.8, foam * 0.7);
  alpha = max(alpha, foam * 0.85);
  #endif
  // swamp: floating specks and duckweed patches
  if (uSwamp > 0.5) {
    vec2 c = floor(vWorld.xz * 3.0);
    vec2 f = fract(vWorld.xz * 3.0) - 0.5;
    float hsh = hash(c);
    vec2 o = vec2(hash(c + 7.0), hash(c + 13.0)) - 0.5;
    float d = length(f - o * 0.6);
    float speck = step(0.82, hsh) * smoothstep(0.12, 0.05, d);
    // small duckweed rafts drifting slowly
    vec2 q = vWorld.xz * 1.2 + vec2(t * 0.03, t * 0.01);
    float pch = smoothstep(0.62, 0.7, sin(q.x * 1.3 + sin(q.y * 0.9) * 2.0) * sin(q.y * 1.1 + sin(q.x * 0.7) * 2.0) * 0.5 + 0.5);
    pch *= step(0.5, hash(floor(vWorld.xz * 0.15)));
    vec3 weed = vec3(0.09, 0.16, 0.025) * (amb + sunCol * max(ld.y, 0.0) * 0.8);
    col = mix(col, weed, max(speck, pch * 0.85));
    alpha = max(alpha, max(speck, pch));
  }
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
  #include <fog_fragment>
}`,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = 'water';
    mesh.receiveShadow = false;
    mesh.renderOrder = 1;
    return mesh;
  }

  /* ============================================================
     Yard: picket fence, animal pen, kennel, signpost
     ============================================================ */
  const yardCache = {};
  function cachedGroup(key, build) {
    if (!yardCache[key]) yardCache[key] = build();
    const src = yardCache[key], g = src.clone();
    g.userData = JSON.parse(JSON.stringify(src.userData));
    return g;
  }
  /* white picket fence along +X from x = 0 */
  function picket(len = 4) {
    len = Math.max(0.6, Math.round(len * 100) / 100);
    return cachedGroup('picket' + len.toFixed(2), () => {
      const white = L(0xf4f2ec), gs = [];
      const posts = Math.max(2, Math.round(len / 2.4) + 1), step = len / (posts - 1);
      for (let i = 0; i < posts; i++) {
        gs.push(boxG(0.1, 1.1, 0.1, i * step, 0.55, 0, white));
        gs.push(paint(place(new THREE.ConeGeometry(0.085, 0.12, 4), i * step, 1.16, 0, 0, Math.PI / 4, 0), white));
      }
      for (const y of [0.3, 0.75]) gs.push(boxG(len, 0.07, 0.04, len / 2, y, -0.06, white));
      // pointed pickets: a pentagon prism
      const S = soup();
      for (let x = 0.12; x < len - 0.06; x += 0.15) {
        if (posts > 1 && Math.abs(x / step - Math.round(x / step)) * step < 0.08) continue;
        const w = 0.042, h = 0.9, tip = 0.08, z0 = -0.02, z1 = 0.0;
        const pts = [[x - w, 0.04], [x + w, 0.04], [x + w, h], [x, h + tip], [x - w, h]];
        const c = mulc(white, 0.95 + 0.05 * Math.sin(x * 37));
        for (let k = 0; k < 5; k++) {
          const p = pts[k], q = pts[(k + 1) % 5];
          S.quad(new V3(p[0], p[1], z1), new V3(p[0], p[1], z0), new V3(q[0], q[1], z0), new V3(q[0], q[1], z1), c);
        }
        S.tri(new V3(pts[0][0], pts[0][1], z1), new V3(pts[1][0], pts[1][1], z1), new V3(pts[2][0], pts[2][1], z1), c);
        S.tri(new V3(pts[0][0], pts[0][1], z1), new V3(pts[2][0], pts[2][1], z1), new V3(pts[4][0], pts[4][1], z1), c);
        S.tri(new V3(pts[4][0], pts[4][1], z1), new V3(pts[2][0], pts[2][1], z1), new V3(pts[3][0], pts[3][1], z1), c);
        S.tri(new V3(pts[0][0], pts[0][1], z0), new V3(pts[2][0], pts[2][1], z0), new V3(pts[1][0], pts[1][1], z0), c);
        S.tri(new V3(pts[0][0], pts[0][1], z0), new V3(pts[4][0], pts[4][1], z0), new V3(pts[2][0], pts[2][1], z0), c);
        S.tri(new V3(pts[4][0], pts[4][1], z0), new V3(pts[3][0], pts[3][1], z0), new V3(pts[2][0], pts[2][1], z0), c);
      }
      gs.push(boxUV(S.geo(false), 1));
      const grp = new THREE.Group();
      grp.name = 'picket';
      grp.add(meshOf(merge(gs), mat('paint', { map: TX.wood() })));
      grp.userData = { len };
      return grp;
    });
  }
  /* small wooden animal pen w x d centered at the origin, gate gap on the +Z side */
  function pen(w = 4, d = 3) {
    w = Math.max(1.5, Math.round(w * 100) / 100); d = Math.max(1.5, Math.round(d * 100) / 100);
    return cachedGroup('pen' + w + 'x' + d, () => {
      const r = rng(strSeed('pen' + w + d)), gs = [], wc = () => mixc(L(0x7a6046), L(0x9a8064), r());
      const gate = 1.2, hw = w / 2, hd = d / 2;
      const sides = [
        [[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[-hw, hd], [-hw, -hd]],
        [[hw, hd], [gate / 2, hd]], [[-gate / 2, hd], [-hw, hd]],
      ];
      const colliders = [];
      for (const [[ax, az], [bx, bz]] of sides) {
        const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.5));
        for (let i = 0; i <= n; i++) {
          const x = ax + (bx - ax) * (i / n), z = az + (bz - az) * (i / n), c = wc();
          gs.push(paint(place(new THREE.BoxGeometry(0.12, 1.05, 0.12), x, 0.52, z, 0, r() * 0.2, 0), c));
        }
        const ang = Math.atan2(bz - az, bx - ax);
        for (const y of [0.35, 0.8]) {
          const g = prep(new THREE.BoxGeometry(len + 0.1, 0.12, 0.04));
          g.rotateY(-ang); g.translate((ax + bx) / 2, y, (az + bz) / 2);
          gs.push(paint(g, wc()));
        }
        colliders.push({ box: true, x: (ax + bx) / 2, z: (az + bz) / 2, hw: Math.abs(bx - ax) / 2 + 0.08, hd: Math.abs(bz - az) / 2 + 0.08, rot: 0 });
      }
      // a little straw on the ground and a water trough inside
      const straw = prep(new THREE.CircleGeometry(0.8, 10)); straw.rotateX(-Math.PI / 2); straw.translate(-hw * 0.35, 0.02, -hd * 0.3);
      gs.push(paint(straw, L(0xd8bc70)));
      gs.push(boxG(0.9, 0.3, 0.35, hw * 0.45, 0.15, -hd + 0.4, L(0x6a5a48)));
      gs.push(boxG(0.8, 0.02, 0.27, hw * 0.45, 0.29, -hd + 0.4, L(0x4a78a0)));
      const grp = new THREE.Group();
      grp.name = 'pen';
      grp.add(meshOf(boxUV(merge(gs), 1.2), mat('fenceWood', { map: TX.wood() })));
      grp.userData = { w, d, gate: { x: 0, z: hd }, colliders };
      return grp;
    });
  }
  /* small wooden pet house (about 1.2 m) with a round topped door on +Z */
  function kennel() {
    return cachedGroup('kennel', () => {
      const W = 1.0, D = 1.2, H = 0.72, R = 0.42, wall = L(0xb0442e), trim = L(0xf2eee4), roofC = L(0x4a4a4e);
      const walls = [], trims = [], roofs = [];
      walls.push(wallQuadX(-D / 2, D / 2, 0.08, H, W / 2, 1, wall), wallQuadX(-D / 2, D / 2, 0.08, H, -W / 2, -1, wall));
      walls.push(polyZ([[-W / 2, 0.08], [W / 2, 0.08], [W / 2, H], [0, H + R], [-W / 2, H]], -D / 2, -1, wall));
      // front wall around an arched opening
      const S = soup(), op = 0.26, ot = 0.45;
      const front = [];
      for (let k = 0; k <= 8; k++) { const a = Math.PI * (k / 8); front.push([Math.cos(a) * op, ot + Math.sin(a) * op]); }
      // fill the front as strips between the outline of the opening and the wall edge
      const outline = (x) => { const yTop = x <= 0 ? H + R * (1 + x / (W / 2)) : H + R * (1 - x / (W / 2)); return Math.min(yTop, H + R); };
      const N = 16;
      for (let i = 0; i < N; i++) {
        const x0 = -W / 2 + (i / N) * W, x1 = -W / 2 + ((i + 1) / N) * W;
        const hole = (x) => (Math.abs(x) < op ? ot + Math.sqrt(op * op - x * x) : 0.08);
        const b0 = hole(x0), b1 = hole(x1), t0 = outline(x0), t1 = outline(x1);
        S.quad(new V3(x0, b0, D / 2), new V3(x1, b1, D / 2), new V3(x1, t1, D / 2), new V3(x0, t0, D / 2), wall);
      }
      walls.push(S.geo(false));
      walls.push(boxG(W + 0.06, 0.08, D + 0.06, 0, 0.04, 0, mulc(wall, 0.7)));
      // dark inside
      const inner = prep(new THREE.BoxGeometry(op * 2, ot + op, 0.02)).translate(0, (ot + op) / 2 + 0.04, D / 2 - 0.3);
      trims.push(paint(inner, L(0x1a1410)));
      for (const s of [-1, 1]) trims.push(boxG(0.06, H, 0.06, s * (W / 2), H / 2, D / 2 + 0.01, trim));
      trims.push(boxG(0.4, 0.12, 0.02, 0, H + 0.18, D / 2 + 0.01, L(0xf6e6b0)));
      const rp = roofX(D, W, H, H, 0, H + R, 0.1, 0.12, roofC, trim);
      for (const k of ['top', 'under']) rp[k].rotateY(Math.PI / 2);
      for (const f of rp.fascia) { f.rotateY(Math.PI / 2); trims.push(f); }
      roofs.push(rp.top); trims.push(rp.under);
      const grp = new THREE.Group();
      grp.name = 'kennel';
      grp.add(meshOf(boxUV(merge(walls), 3), mat('barnBoards', { map: TX.boards() })));
      grp.add(meshOf(merge(trims), mat('paint', { map: TX.wood() })));
      grp.add(meshOf(merge(roofs), mat('shingle', { map: TX.shingle() })));
      grp.userData = { w: W, d: D, h: H + R + 0.1, door: { x: 0, z: D / 2 + 0.3 }, inside: { x: 0, z: 0 }, hw: W / 2 + 0.05, hd: D / 2 + 0.05 };
      return grp;
    });
  }
  /* wooden signpost about 1.8 m tall with painted text */
  const signTexCache = {};
  function signTexture(text) {
    if (signTexCache[text]) return signTexCache[text];
    const cv = document.createElement('canvas');
    const c = cv.getContext('2d');
    const font = "bold 84px Grandstander, 'Trebuchet MS', 'Arial Rounded MT Bold', Verdana, sans-serif";
    c.font = font;
    const tw = Math.ceil(c.measureText(text).width);
    cv.width = Math.min(2048, Math.max(256, tw + 90)); cv.height = 140;
    const r = rng(strSeed(text));
    c.fillStyle = '#8a6440'; c.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '60,40,20' : '200,160,110'},${0.08 + r() * 0.1})`; c.fillRect(0, r() * cv.height, cv.width, 1 + r() * 2); }
    c.strokeStyle = 'rgba(50,30,15,0.6)'; c.lineWidth = 6; c.strokeRect(6, 6, cv.width - 12, cv.height - 12);
    c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(40,25,10,0.5)'; c.fillText(text, cv.width / 2 + 3, cv.height / 2 + 5);
    c.fillStyle = '#fbf2d8'; c.fillText(text, cv.width / 2, cv.height / 2 + 2);
    const t = new THREE.CanvasTexture(cv);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    signTexCache[text] = { tex: t, aspect: cv.width / cv.height };
    return signTexCache[text];
  }
  const signMats = {};
  function sign(text = 'Hello') {
    text = String(text).slice(0, 40);
    const st = signTexture(text);
    const bh = 0.42, bw = Math.min(3.2, Math.max(0.9, bh * st.aspect)), by = 1.45;
    const grp = new THREE.Group();
    grp.name = 'sign';
    const wc = L(0x7a5a3c), gs = [];
    const posts = bw > 1.5 ? [-bw / 2 + 0.12, bw / 2 - 0.12] : [0];
    for (const x of posts) {
      gs.push(boxG(0.1, by + bh / 2 + 0.08, 0.1, x, (by + bh / 2 + 0.08) / 2, -0.06, wc, 2));
      gs.push(paint(place(new THREE.ConeGeometry(0.08, 0.1, 4), x, by + bh / 2 + 0.13, -0.06, 0, Math.PI / 4, 0), mulc(wc, 0.8)));
    }
    gs.push(boxG(bw + 0.08, bh + 0.08, 0.06, 0, by, 0, mulc(wc, 0.85), 2));
    grp.add(meshOf(merge(gs), mat('fenceWood', { map: TX.wood() })));
    if (!signMats[text]) {
      signMats[text] = new THREE.MeshLambertMaterial({ map: st.tex, fog: true });
    }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), signMats[text]);
    face.position.set(0, by, 0.031);
    face.receiveShadow = true;
    grp.add(face);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), signMats[text]);
    back.position.set(0, by, -0.031); back.rotation.y = Math.PI;
    grp.add(back);
    grp.userData = { text, w: bw, h: by + bh / 2 + 0.15 };
    return grp;
  }

  /* Fog and clear colors are used as display colors by three r149 when ColorManagement.legacyMode is on
     (the default): convert to sRGB then. With legacyMode off, three converts from linear itself. */
  const l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function displayColor(lin, out) {
    const legacy = !THREE.ColorManagement || THREE.ColorManagement.legacyMode !== false;
    if (legacy) { out.r = l2s(lin.r); out.g = l2s(lin.g); out.b = l2s(lin.b); } else out.copy(lin);
    return out;
  }

  /* ============================================================
     Sky dome
     ============================================================ */
  function sky() {
    const geo = new THREE.SphereGeometry(900, 48, 24);
    const u = {
      uSun: { value: new V3(0.3, 0.6, 0.2).normalize() },
      uDay: { value: 1 }, uDusk: { value: 0 }, uTime: { value: 0 },
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`,
      fragmentShader: `
uniform vec3 uSun, uZenith, uHorizon, uGlow;
uniform float uDay, uDusk, uTime;
varying vec3 vDir;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  // round 19: a real clear sky: deep blue overhead, lightening slowly down the sky, then a pale band of haze in the
  // lowest few degrees, and the sky brighter toward the sun
  float yy = clamp(y, 0.0, 1.0);
  vec3 col = mix(uZenith, mix(uZenith, uHorizon, 0.6), pow(1.0 - yy, 2.4));
  col = mix(col, uHorizon, exp(-yy * 8.0));
  // below the horizon: fade to a slightly darker horizon color (hidden by terrain mostly)
  col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.15, y));
  float sd = dot(d, uSun);
  // dusk glow hugging the horizon around the sun
  float az = clamp(0.5 + 0.5 * dot(normalize(vec2(d.x, d.z) + 1e-5), normalize(vec2(uSun.x, uSun.z) + 1e-5)), 0.0, 1.0);
  float band = exp(-max(y, 0.0) * 5.0) * (1.0 - smoothstep(0.0, -0.2, y));
  float near = pow(az, 4.0);
  col = mix(col, uGlow, clamp(band * near * uDusk * 1.1, 0.0, 0.85));
  col += uGlow * band * 0.12 * uDusk;
  col += vec3(1.0, 0.85, 0.5) * exp(-max(y, 0.0) * 14.0) * pow(az, 12.0) * uDusk * 0.5;
  // sun disc + halo
  float sunUp = smoothstep(-0.12, 0.02, uSun.y);
  vec3 sunCol = mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.96, 0.88), smoothstep(0.05, 0.4, uSun.y));
  col += sunCol * (pow(max(sd, 0.0), 900.0) * 3.0 + smoothstep(0.9993, 0.9997, sd) * 4.0) * sunUp;
  col += sunCol * pow(max(sd, 0.0), 12.0) * 0.22 * sunUp * (0.4 + 0.6 * uDay);
  col += uHorizon * pow(max(sd, 0.0), 3.0) * 0.12 * sunUp * uDay * (1.0 - yy * 0.5);
  // night: stars and moon
  float night = 1.0 - uDay;
  if (night > 0.01) {
    vec3 sp = d * 220.0;
    vec3 cell = floor(sp);
    float h = hash3(cell);
    vec3 f = fract(sp) - 0.5;
    float star = step(0.985, h) * smoothstep(0.32, 0.0, length(f - (vec3(hash3(cell + 3.1), hash3(cell + 7.7), hash3(cell + 1.3)) - 0.5) * 0.4));
    float tw = 0.6 + 0.4 * sin(uTime * (2.0 + h * 5.0) + h * 40.0);
    float bright = fract(h * 97.0);
    col += vec3(0.9, 0.93, 1.0) * star * tw * (0.6 + bright * 1.4) * night * smoothstep(0.0, 0.25, y);
    // moon opposite the sun
    vec3 md = normalize(-uSun + vec3(0.0, 0.25, 0.0));
    float m = dot(d, md);
    float disc = smoothstep(0.99935, 0.9996, m);
    // simple shading: a crescent-ish terminator and maria
    vec3 mp = d - md;
    float maria = 0.85 + 0.15 * sin(mp.x * 900.0) * sin(mp.y * 700.0 + 1.0);
    col += vec3(0.95, 0.94, 0.86) * disc * maria * night * 1.4;
    col += vec3(0.45, 0.5, 0.7) * pow(max(m, 0.0), 300.0) * 0.35 * night;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <encodings_fragment>
}`,
    });
    // the sky is authored in display colors: not tone mapped, so fog (which three mixes in after tone mapping
    // and encoding) can match the horizon exactly
    m.toneMapped = false;
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = 'sky';
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    const horizonColor = new THREE.Color(), horizonLinear = new THREE.Color();
    // palette (linear)
    const P = {
      dayZ: lcol(0x2c69c0), dayH: lcol(0xbfdcef),   // (round 19: a deeper blue overhead)
      duskZ: lcol(0x3a4f8a), duskH: lcol(0xe8a890), glow: lcol(0xff8a3a),
      nightZ: lcol(0x050a1c), nightH: lcol(0x1a2846),
    };
    const tz = new THREE.Color(), th = new THREE.Color();
    // round 14: a world can have its own daytime sky (the Arctic Ocean's is paler); null puts the usual one back
    const P0 = { dayZ: P.dayZ.clone(), dayH: P.dayH.clone() };
    function palette(o) {
      P.dayZ.copy(o && o.dayZ != null ? lcol(o.dayZ) : P0.dayZ);
      P.dayH.copy(o && o.dayH != null ? lcol(o.dayH) : P0.dayH);
    }
    function update(sunDir, day = 1, dusk = 0) {
      if (sunDir) u.uSun.value.copy(sunDir).normalize();
      day = clamp(day, 0, 1); dusk = clamp(dusk, 0, 1);
      u.uDay.value = day; u.uDusk.value = dusk;
      u.uTime.value = performance.now() / 1000;
      tz.copy(P.nightZ).lerp(P.dayZ, day);
      th.copy(P.nightH).lerp(P.dayH, day);
      tz.lerp(P.duskZ, dusk * 0.6);
      th.lerp(P.duskH, dusk * 0.75 * Math.max(0.35, day));
      u.uZenith.value.copy(tz);
      u.uHorizon.value.copy(th);
      u.uGlow.value.copy(P.glow).multiplyScalar(0.6 + 0.4 * day);
      // the horizon color the game copies to fog and clear color, warmed a little toward the dusk glow
      horizonLinear.copy(th).lerp(P.glow, dusk * 0.12 * day);
      displayColor(horizonLinear, horizonColor);
    }
    update(u.uSun.value, 1, 0);
    return { mesh, update, horizonColor, horizonLinear, uniforms: u, palette };
  }

  /* ============================================================
     Clouds: billboarded soft sprites, several puffs per cloud
     ============================================================ */
  /* round 19: real looking cumulus. All the clouds are one mesh (one draw call; they were two to four sprites each, a
     draw call apiece) of camera facing cards cut from one picture of six clouds worked out pixel by pixel when the
     game loads: a heap of billows on a flat base whose outline is broken up by noise (cauliflower tops, ragged sides),
     shaded by how much cloud lies between each spot and the sun above it (bright tops, soft gray-blue bases), with
     thin edges a little brighter, the way the sun shines through them. 768 x 576, about 2.3 MB. */
  const CL_W = 384, CL_H = 192;
  const cumulusAtlas = () => canvasTex('cumulus19', CL_W * 2, CL_H * 3, (c, w, h, r) => { for (let k = 0; k < 6; k++) cumulusCell(c, (k % 2) * CL_W, Math.floor(k / 2) * CL_H, k, r); }, { clamp: true, srgb: true });
  function cumulusCell(c, ox, oy, k, r) {
    {
      const w = CL_W, h = CL_H;
      const base = h * (0.8 + r() * 0.06), top = h * 0.1;
      const blobs = [], nb = 5 + Math.floor(r() * 3);
      const span = 0.62 + r() * 0.22, x0 = 0.5 - span / 2;
      for (let i = 0; i < nb; i++) {
        const u = (i + 0.5) / nb, x = w * (x0 + span * u + (r() - 0.5) * 0.05), mid = 1 - Math.abs(u - 0.5) * 2;
        const rr = h * (0.15 + 0.17 * mid * (0.6 + 0.6 * r()));
        blobs.push([x, base - rr * (0.5 + 0.25 * r()), rr]);
      }
      // towers: one to three rounded heads climbing from the middle
      const nt = 1 + Math.floor(r() * 3);
      for (let i = 0; i < nt; i++) { const x = w * (0.5 + (r() - 0.5) * span * 0.6), rr = h * (0.17 + r() * 0.08); blobs.push([x, Math.max(top + rr, base - rr * (1.5 + r() * 0.8)), rr]); }
      const D = new Float32Array(w * h), S = 1 / h;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let f = -9;
        for (const [bx, by, rr] of blobs) { const dx = (x - bx) / rr, dy = (y - by) / (rr * 0.9), d = 1 - Math.sqrt(dx * dx + dy * dy); if (d > f) f = d; }
        if (f < -0.1) { D[y * w + x] = -1; continue; }
        // billows: big lumps and small cauliflower detail, more on the upper side; the base stays flat. The noise
        // only reaches a little past the heap, so no stray bits float off on their own
        const up = clamp((base - y) / (base - top), 0, 1), fb = f;
        f += fbm(x * S * 4.2 + k * 13.7, y * S * 4.2, k * 3.1, 3) * (0.2 + 0.18 * up) + fbm(x * S * 13 + 5.3, y * S * 13 - k, k * 7.7, 2) * (0.05 + 0.08 * up);
        f = Math.min(f, fb + 0.08) * smooth(0, 1, (base - y) / (h * 0.05) + 0.15);
        D[y * w + x] = f;
      }
      const img = c.createImageData(w, h), dat = img.data;
      // light from above and a little from the left (the sprites always face the camera)
      const lx = -0.35, ly = -0.94, steps = 6, st = h * 0.035;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, f = D[i];
        if (f <= 0) { dat[i * 4 + 3] = 0; continue; }
        let od = 0;
        for (let s = 1; s <= steps; s++) {
          const sx = Math.round(x + lx * st * s), sy = Math.round(y + ly * st * s);
          if (sx < 0 || sx >= w || sy < 0 || sy >= h) break;
          od += Math.max(0, D[sy * w + sx]);
        }
        const lit = Math.exp(-od * 0.75);
        const up = clamp((base - y) / (base - top), 0, 1);
        const thin = 1 - smooth(0, 0.3, f);
        // ambient sky light (cool) plus sunlight that got through (warm white)
        let R = 0.55 + 0.12 * up + 0.5 * lit + 0.12 * thin, G = 0.6 + 0.12 * up + 0.48 * lit + 0.12 * thin, B = 0.7 + 0.1 * up + 0.42 * lit + 0.1 * thin;
        const flat = 1 - smooth(0, 1, (base - y) / (h * 0.12));   // the shaded flat underside
        R *= 1 - flat * 0.14; G *= 1 - flat * 0.12; B *= 1 - flat * 0.08;
        dat[i * 4] = clamp(R, 0, 1) * 255; dat[i * 4 + 1] = clamp(G, 0, 1) * 255; dat[i * 4 + 2] = clamp(B, 0, 1) * 255;
        dat[i * 4 + 3] = smooth(0, 0.2, f) * 250;
      }
      c.putImageData(img, ox, oy);
    }
  }
  function clouds(count = 14, radius = 400, height = 160) {
    const group = new THREE.Group();
    group.name = 'clouds';
    const r = rng(4242);
    const items = [];
    for (let i = 0; i < count; i++) {
      const a = r() * TAU, d = radius * (0.25 + 0.75 * Math.sqrt(r()));
      // round 19: from small fair weather puffs to big heaps, six different ones
      const size = height < 60 ? 45 + r() * 55 : 55 + Math.pow(r(), 1.3) * 95, k = i % 6;   // (the Sky Lands' low layer keeps its old sizes)
      items.push({ p: new V3(Math.cos(a) * d, height + (r() - 0.5) * height * 0.25, Math.sin(a) * d), speed: 0.6 + r() * 0.8, hw: size * 1.05, hh: size * 0.525 * (0.85 + r() * 0.3),
        uv: [(k % 2) / 2, 1 - (Math.floor(k / 2) + 1) / 3, (k % 2 + 1) / 2, 1 - Math.floor(k / 2) / 3], d: 0 });
    }
    // (round 19: one mesh of camera facing cards, the kit's leaf card trick: 'card' spreads the corners in view space)
    const V = count * 6, P = new Float32Array(V * 3), Kc = new Float32Array(V * 2), U = new Float32Array(V * 2), Cc = new Float32Array(V * 4);
    const geo = new THREE.BufferGeometry();
    const pA = new THREE.BufferAttribute(P, 3), kA = new THREE.BufferAttribute(Kc, 2), uA = new THREE.BufferAttribute(U, 2), cA = new THREE.BufferAttribute(Cc, 4);
    for (const at of [pA, kA, uA, cA]) at.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pA); geo.setAttribute('card', kA); geo.setAttribute('uv', uA); geo.setAttribute('color', cA);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
    const mesh = new THREE.Mesh(geo, mat('clouds19', { basic: true, map: cumulusAtlas(), cards: true, transparent: true, depthWrite: false, fog: false }));
    mesh.frustumCulled = false; mesh.name = 'cloudCards';
    group.add(mesh);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const dayCol = new THREE.Color(1, 1, 1), nightCol = new THREE.Color(0.08, 0.1, 0.17), duskCol = new THREE.Color(1.0, 0.62, 0.5);
    const tmp = new THREE.Color(), order = items.slice();
    // (round 19: cam, the camera's place: the clouds stay overhead wherever you go, and far ones fade into the haze)
    function update(dt = 0, day = 1, dusk = 0, cam = null) {
      if (cam) { group.position.x = cam.x; group.position.z = cam.z; }
      const cy = cam ? cam.y : 0;
      for (const it of items) {
        it.p.x += it.speed * dt; it.p.z += it.speed * dt * 0.35;
        if (Math.hypot(it.p.x, it.p.z) > radius * 1.05) { it.p.x = -it.p.x * 0.98; it.p.z = -it.p.z * 0.98; }
        it.d = it.p.x * it.p.x + (it.p.y - cy) * (it.p.y - cy) + it.p.z * it.p.z;
      }
      // far clouds first, so nearer ones blend over them
      order.sort((x, y) => y.d - x.d);
      tmp.copy(nightCol).lerp(dayCol, clamp(day, 0, 1)).lerp(duskCol, clamp(dusk, 0, 1) * 0.8 * clamp(day * 1.3, 0, 1));
      // (round 19: the shaded gray-blue undersides would turn the sunset tint gray: lift them a little at dusk)
      tmp.multiplyScalar((1 + 0.3 * clamp(dusk, 0, 1) * clamp(day * 1.3, 0, 1)) * (cam ? 1 : 1.18));   // (and the low layer among the islands stays bright)
      order.forEach((it, n) => {
        const el = (it.p.y - cy) / Math.max(1, Math.hypot(it.p.x, it.p.z));
        const haze = cam ? 1 - smooth(0.12, 0.5, el) : 0;   // (the Sky Lands' low clouds among the islands keep their look)
        const op = (0.8 + 0.2 * day) * (1 - haze * 0.55);
        for (let q = 0; q < 6; q++) {
          const v = n * 6 + q, cx = corners[q][0], cz = corners[q][1];
          P[v * 3] = it.p.x; P[v * 3 + 1] = it.p.y; P[v * 3 + 2] = it.p.z;
          Kc[v * 2] = cx * it.hw; Kc[v * 2 + 1] = cz * it.hh;
          U[v * 2] = cx < 0 ? it.uv[0] : it.uv[2]; U[v * 2 + 1] = cz < 0 ? it.uv[1] : it.uv[3];
          Cc[v * 4] = tmp.r; Cc[v * 4 + 1] = tmp.g; Cc[v * 4 + 2] = tmp.b; Cc[v * 4 + 3] = op;
        }
      });
      pA.needsUpdate = kA.needsUpdate = uA.needsUpdate = cA.needsUpdate = true;
    }
    update(0, 1, 0);
    return { group, update };
  }

  /* endless soft cloud layer far below the sky islands */
  function cloudSea(size = 1600, y = -40) {
    const geo = new THREE.PlaneGeometry(size, size, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights]);
    u.uTime = { value: 0 };
    const m = new THREE.ShaderMaterial({
      uniforms: u, fog: true, lights: true, transparent: false,
      vertexShader: `
varying vec3 vWorld;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `
uniform float uTime;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm2(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += vn(p) * a; p = p * 2.03 + 11.7; a *= 0.5; } return s; }
float field(vec2 p, float t) {
  // billowy cumulus: sharpened cells of noise
  float n = fbm2(p + vec2(t * 0.004, t * 0.002));
  float c = fbm2(p * 2.3 - vec2(t * 0.006, 0.0));
  return pow(clamp(n * 1.25 - 0.1, 0.0, 1.0), 1.4) * 0.8 + c * 0.25;
}
void main() {
  vec2 p = vWorld.xz * 0.01;
  float e = 0.02;
  float h = field(p, uTime);
  float hx = field(p + vec2(e, 0.0), uTime), hz = field(p + vec2(0.0, e), uTime);
  vec3 n = normalize(vec3(-(hx - h) / e * 0.35, 1.0, -(hz - h) / e * 0.35));
  vec3 sunCol = vec3(1.0); vec3 sky = vec3(0.6, 0.7, 0.85); vec3 ld = vec3(0.3, 0.8, 0.2);
  #if NUM_DIR_LIGHTS > 0
    sunCol = directionalLights[0].color;
    ld = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
  #endif
  #if NUM_HEMI_LIGHTS > 0
    sky = hemisphereLights[0].skyColor;
  #endif
  // overall light level from the scene lights, then a fixed-contrast billow shading on top
  vec3 level = sky * 0.42 + sunCol * 0.22 * max(ld.y, 0.0) + ambientLightColor;
  float slope = dot(normalize(n.xz + 1e-4), normalize(ld.xz + 1e-4)) * length(n.xz);
  float shade = clamp(0.25 + 0.75 * smoothstep(0.12, 0.7, h) + slope * 1.6, 0.0, 1.0);
  vec3 col = level * mix(vec3(0.55, 0.62, 0.8), vec3(1.0, 0.99, 0.97), shade);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
  #ifdef USE_FOG
    // the sea sits far below: thin the fog so the billows still read, fade fully only near the horizon
    float fogFactor = smoothstep(fogNear, fogFar * 3.0, vFogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif
}`,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.y = y;
    mesh.name = 'cloudSea';
    mesh.frustumCulled = false;
    // pass the camera position as center to keep the layer endless (the pattern is in world space)
    return { mesh, update(dt = 0, center) { u.uTime.value += dt; if (center) { mesh.position.x = center.x; mesh.position.z = center.z; } }, uniforms: u };
  }

  function rainbow(radius = 120) {
    const geo = new THREE.RingGeometry(radius * 0.88, radius, 96, 1, 0, Math.PI);
    const m = new THREE.ShaderMaterial({
      uniforms: { uIn: { value: radius * 0.88 }, uOut: { value: radius }, uOpacity: { value: 0.45 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
uniform float uIn, uOut, uOpacity;
varying vec2 vP;
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
void main() {
  float t = (length(vP) - uIn) / (uOut - uIn);
  vec3 c = hue((1.0 - t) * 0.78);
  float a = smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.85, t);
  a *= smoothstep(0.0, 0.25 * uOut, vP.y);
  gl_FragColor = vec4(c * a * uOpacity, 1.0);
}`,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = 'rainbow';
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return mesh;
  }

  /* ============================================================
     Glow, leaf icon, fireflies
     ============================================================ */
  const glowTexture = canvasTex('glow', 64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { clamp: true, srgb: true });

  const leafTexture = canvasTex('leafIcon', 64, 64, (c, w, h) => {
    c.save();
    c.translate(w / 2, h / 2); c.rotate(-Math.PI / 4); c.translate(-w / 2, -h / 2);
    const leaf = new Path2D();
    leaf.moveTo(w * 0.5, h * 0.08);
    leaf.bezierCurveTo(w * 0.86, h * 0.3, w * 0.84, h * 0.7, w * 0.5, h * 0.88);
    leaf.bezierCurveTo(w * 0.16, h * 0.7, w * 0.14, h * 0.3, w * 0.5, h * 0.08);
    const g = c.createLinearGradient(w * 0.3, 0, w * 0.7, h);
    g.addColorStop(0, '#8fd45f'); g.addColorStop(1, '#3f9a3a');
    c.fillStyle = g; c.fill(leaf);
    c.lineWidth = 3; c.strokeStyle = '#21522a'; c.stroke(leaf);
    c.lineCap = 'round'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(w * 0.5, h * 0.96); c.lineTo(w * 0.5, h * 0.18); c.stroke();
    c.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const y = h * (0.62 - i * 0.14);
      c.beginPath(); c.moveTo(w * 0.5, y + 6); c.lineTo(w * 0.32, y - 2); c.moveTo(w * 0.5, y + 6); c.lineTo(w * 0.68, y - 2); c.stroke();
    }
    c.restore();
  }, { clamp: true, srgb: true });

  function fireflies(count = 60) {
    const r = rng(777);
    const pos = new Float32Array(count * 3), seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { seed[i * 4] = r() * 100; seed[i * 4 + 1] = r() * 100; seed[i * 4 + 2] = r(); seed[i * 4 + 3] = r(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const u = { uTime: { value: 0 }, uCenter: { value: new V3() }, uNight: { value: 0 }, uMap: { value: glowTexture }, uScale: { value: 300 } };
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `
attribute vec4 seed;
uniform float uTime, uNight, uScale;
uniform vec3 uCenter;
varying float vA;
void main() {
  float t = uTime;
  vec3 p;
  // each firefly wanders in a cell near the center; positions wrap within 50 m
  vec2 base = vec2(seed.x, seed.y) * 0.5;
  vec2 o = vec2(sin(t * 0.21 + seed.x) + 0.5 * sin(t * 0.53 + seed.y), cos(t * 0.17 + seed.y) + 0.5 * cos(t * 0.47 + seed.x)) * 2.5;
  vec2 xz = mod(base + o - uCenter.xz + 25.0, 50.0) - 25.0 + uCenter.xz;
  p = vec3(xz.x, uCenter.y + 0.4 + seed.z * 2.2 + sin(t * 0.9 + seed.x) * 0.35, xz.y);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float blink = 0.25 + 0.75 * smoothstep(0.3, 0.9, sin(t * (1.2 + seed.w * 1.5) + seed.y * 7.0) * 0.5 + 0.5);
  float distF = 1.0 - smoothstep(18.0, 25.0, length(xz - uCenter.xz));
  vA = blink * uNight * distF;
  gl_PointSize = max(2.5, uScale * (0.3 + 0.1 * seed.z) / -mv.z);
}`,
      fragmentShader: `
uniform sampler2D uMap;
varying float vA;
void main() {
  if (vA < 0.01) discard;
  vec4 tx = texture2D(uMap, gl_PointCoord);
  float d = length(gl_PointCoord - 0.5);
  float core = smoothstep(0.16, 0.0, d);
  vec3 c = vec3(0.7, 1.0, 0.25) * tx.a * 1.4 + vec3(1.0, 1.0, 0.75) * core * 1.5;
  gl_FragColor = vec4(c * vA, 1.0);
}`,
    });
    const points = new THREE.Points(geo, m);
    points.frustumCulled = false;
    points.name = 'fireflies';
    const sz = new THREE.Vector2();
    // world-size points: pixels per meter at distance 1 from the camera projection
    points.onBeforeRender = (renderer, scene, camera) => {
      renderer.getDrawingBufferSize(sz);
      u.uScale.value = sz.y * 0.5 * camera.projectionMatrix.elements[5];
    };
    function update(t, center, night = 1) {
      u.uTime.value = t;
      if (center) u.uCenter.value.copy(center);
      u.uNight.value = clamp(night, 0, 1);
      points.visible = night > 0.01;
    }
    return { points, update, uniforms: u };
  }

  /* ============================================================
     Halloween: pumpkins, corn stalks, jack-o'-lanterns, scarecrow, falling leaves
     ============================================================ */
  const pumpkinMat = () => mat('pumpkin', { std: true, roughness: 0.55 });
  /* ribbed pumpkin body of diameter d with its base at y = 0 */
  function pumpkinBody(d, ribs, o = {}) {
    const R = d / 2, seg = ribs * 2;
    const g = prep(new THREE.SphereGeometry(1, seg, o.rows || 12));
    const sq = o.squash || 0.76;
    eachVertex(g, (p) => {
      const ph = Math.atan2(p.z, p.x), ay = Math.abs(p.y);
      const groove = 1 - Math.abs(Math.sin(ph * ribs / 2));
      const k = 1 - 0.085 * Math.pow(groove, 1.5) * (1 - Math.pow(ay, 4));
      const dimple = 0.2 * Math.exp(-(1 - ay) * 7);
      p.set(p.x * k * R, (p.y * sq - Math.sign(p.y) * dimple) * R, p.z * k * R);
    });
    const minY = -(sq - 0.2 * Math.exp(0)) * R;
    smoothNormals(g);
    const base = L(o.color || 0xe0701c), dark = L(o.dark || 0xa8420e), pale = L(o.pale || 0xf0a040);
    paint(g, (x, y, z) => {
      const ph = Math.atan2(z, x);
      const groove = 1 - Math.abs(Math.sin(ph * ribs / 2));
      const n = fbm(x * 9 / d, y * 9 / d, z * 9 / d, 2);
      let c = mixc(base, dark, Math.pow(groove, 2) * 0.8);
      c = mixc(c, pale, smooth(0.1, 0.6, n) * 0.35 * (1 - groove));
      c = mixc(c, L(0x8a7a2a), smooth(-0.55 * R, -0.75 * R, y) * 0.35);
      return c;
    });
    g.translate(0, -minY - 0.02 * R, 0);
    return { g, top: (sq - 0.2) * R * 2 - 0.02 * R };
  }
  function pumpkinStem(d, topY, r, curly) {
    const R = d / 2, gs = [];
    const lean = (r() - 0.5) * 0.6;
    const pts = [new V3(0, topY - 0.02 * R, 0), new V3(lean * 0.05 * R, topY + 0.12 * R, 0.02 * R), new V3(lean * 0.25 * R + 0.06 * R, topY + 0.24 * R, 0.04 * R)];
    gs.push(tube(path(pts, 4), (i, t) => lerp(0.075, 0.05, t) * R * (1 + 0.15 * Math.cos(i * 0)), { radial: 6, cap: 'end', capColor: L(0x9a8a5a), color: (t, a) => mixc(L(0x5a5a2a), L(0x7a6a3a), 0.5 + 0.5 * Math.cos(a * 6)) }));
    if (curly) {
      // a thin curly tendril
      const cp = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, a = t * TAU * 1.6;
        cp.push(new V3(0.05 * R + t * 0.35 * R + Math.cos(a) * 0.07 * R, topY + 0.04 * R + Math.sin(a) * 0.07 * R + t * 0.05 * R, -0.05 * R + Math.sin(a * 0.5) * 0.04 * R));
      }
      gs.push(tube(cp, Math.max(0.004, 0.012 * R), { radial: 3, color: () => L(0x5a7a2a) }));
    }
    return merge(gs);
  }
  function makePumpkin(v) {
    const d = [0.32, 0.45, 0.6][v % 3], r = rng(9500 + v);
    const ribs = v === 0 ? 8 : 10;
    const { g, top } = pumpkinBody(d, ribs, { color: [0xe8781e, 0xdc6a18, 0xd4621a][v % 3], rows: v === 0 ? 9 : 11, squash: [0.8, 0.74, 0.7][v % 3] });
    const geo = merge([g, pumpkinStem(d, top, r, true)]);
    return { parts: [{ geometry: geo, material: pumpkinMat(), castShadow: true }], radius: v === 2 ? 0.28 : 0 };
  }

  function makeCornstalk() {
    const r = rng(9600), S = soup(), gs = [];
    const tieY = 0.75, n = 9;
    const dry = L(0xc4a464), dryDark = L(0x86683e), pale = L(0xdcc088);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.4;
      const dir = new V3(Math.cos(a), 0, Math.sin(a));
      const hgt = 1.55 + r() * 0.35;
      const p0 = new V3(dir.x * 0.16, 0, dir.z * 0.16);
      const p1 = new V3(dir.x * 0.05, tieY, dir.z * 0.05);
      const p2 = new V3(dir.x * (0.2 + r() * 0.12), hgt, dir.z * (0.2 + r() * 0.12));
      const pts = [p0, p1, p2];
      gs.push(tube(path(pts, 3), (k, t) => lerp(0.024, 0.012, t), { radial: 4, cap: 'end', color: (t) => mixc(dryDark, dry, 0.4 + t * 0.6) }));
      // two or three dry curling leaves along the upper stalk
      const nl = 3 + (r() < 0.5 ? 1 : 0);
      for (let k = 0; k < nl; k++) {
        const t = 0.45 + k * 0.17 + r() * 0.06;
        const at = new V3().lerpVectors(p1, p2, (t - 0.42) / 0.58);
        const la = a + (r() - 0.5) * 2.2;
        leafStrip(S, at, new V3(Math.cos(la), 0, Math.sin(la)), 0.5 + r() * 0.25, (u) => 0.085 * Math.sin(Math.min(1, u * 1.2) * Math.PI) + 0.006, r, {
          seg: 3, lift: 0.9 + r() * 0.6, droop: 3.0, fold: 0.5,
          color: (u, e) => mixc(mixc(dry, pale, u * 0.6), dryDark, e * 0.4),
        });
      }
      // tassel
      if (i % 2 === 0) for (let k = 0; k < 3; k++) {
        const ta = r() * TAU;
        gs.push(tube([p2.clone(), p2.clone().add(new V3(Math.cos(ta) * 0.08, 0.12, Math.sin(ta) * 0.08)), p2.clone().add(new V3(Math.cos(ta) * 0.16, 0.1, Math.sin(ta) * 0.16))], 0.004, { radial: 3, color: () => pale }));
      }
    }
    // twine tie
    const tie = prep(new THREE.TorusGeometry(0.11, 0.018, 4, 10));
    tie.rotateX(Math.PI / 2); tie.translate(0, tieY, 0);
    gs.push(paint(tie, L(0x7a5a34)));
    const geo = merge([upNormals(S.geo(false), 0.45), ...gs]);
    return { parts: [{ geometry: geo, material: mat('cornstalk', { side: THREE.DoubleSide, sway: 0.12, flutter: 0.012 }), castShadow: true }], radius: 0.15 };
  }

  /* ---------- jack-o'-lantern: unit diameter, scaled by size ---------- */
  let jackGeo = null;
  function buildJack() {
    const r = rng(9700);
    const { g, top } = pumpkinBody(1, 10, { color: 0xe2721c, rows: 12, squash: 0.74 });
    const stem = pumpkinStem(1, top, r, false);
    const cy = top * 0.53;
    // face shapes in the front view (x right, y up), projected onto the shell
    const shapes = [];
    const tri = (pts) => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; };
    shapes.push(tri([[-0.24, 0.07], [-0.06, 0.06], [-0.14, 0.2]]));
    shapes.push(tri([[0.24, 0.07], [0.06, 0.06], [0.14, 0.2]]));
    shapes.push(tri([[-0.045, -0.02], [0.045, -0.02], [0, 0.05]]));
    const mouth = new THREE.Shape();
    mouth.moveTo(-0.27, -0.06);
    mouth.quadraticCurveTo(0, -0.34, 0.27, -0.06);
    mouth.lineTo(0.17, -0.11); mouth.lineTo(0.13, -0.07); mouth.lineTo(0.08, -0.14);
    mouth.lineTo(0.03, -0.1); mouth.lineTo(-0.03, -0.14); mouth.lineTo(-0.08, -0.1);
    mouth.lineTo(-0.13, -0.15); mouth.lineTo(-0.17, -0.1); mouth.closePath();
    shapes.push(mouth);
    // the shell surface z for a front point (approximate ellipsoid of the body)
    const sq = 0.74, Rr = 0.5;
    const project = (geo, lift, scl) => {
      return eachVertex(geo, (p) => {
        const x = p.x * scl * 0.9, y = (p.y * scl - 0.02) * 0.9;
        const ey = y / (sq * Rr);
        const zz = Math.sqrt(Math.max(0.0001, 1 - (x / Rr) * (x / Rr) - ey * ey)) * Rr * 0.985;
        p.set(x, y + cy, zz + lift);
      });
    };
    const holes = [], rims = [];
    for (const s of shapes) {
      const hg = new THREE.ShapeGeometry(s, 6);
      holes.push(setGlow(paint(project(hg, 0.012, 1), L(0x2a1406)), 1));
      const rg = new THREE.ShapeGeometry(s, 6);
      rims.push(paint(project(rg, 0.006, 1.14), L(0xf2c060)));
    }
    const face = merge(holes);
    // face normals point out of the front
    const fn = face.attributes.normal.array;
    for (let i = 0; i < fn.length; i += 3) { fn[i] = 0; fn[i + 1] = 0.2; fn[i + 2] = 0.98; }
    const rimG = merge(rims);
    const rn = rimG.attributes.normal.array;
    for (let i = 0; i < rn.length; i += 3) { rn[i] = 0; rn[i + 1] = 0.2; rn[i + 2] = 0.98; }
    return { shell: merge([g, stem, rimG]), face, lightY: cy };
  }
  function jackolantern(size = 0.5) {
    if (!jackGeo) jackGeo = buildJack();
    const grp = new THREE.Group();
    grp.name = 'jackolantern';
    const shell = new THREE.Mesh(jackGeo.shell, pumpkinMat());
    const face = new THREE.Mesh(jackGeo.face, mat('jackFace', { emissive: 0xffa22e, glow: 'flicker' }));
    shell.castShadow = true; shell.receiveShadow = true; face.castShadow = false;
    grp.add(shell, face);
    grp.scale.setScalar(size);
    grp.userData.light = { x: 0, y: jackGeo.lightY * size, z: 0.25 * size };
    grp.userData.size = size;
    return grp;
  }

  /* ---------- scarecrow ---------- */
  TX.plaid = () => canvasTex('plaid', 64, 64, (c, w, h) => {
    c.fillStyle = '#b8322a'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(40,20,30,0.55)';
    c.fillRect(0, 8, w, 14); c.fillRect(8, 0, 14, h);
    c.fillStyle = 'rgba(40,20,30,0.35)';
    c.fillRect(0, 40, w, 6); c.fillRect(40, 0, 6, h);
    c.fillStyle = 'rgba(255,214,120,0.6)';
    c.fillRect(0, 31, w, 2); c.fillRect(31, 0, 2, h);
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; c.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }, { srgb: true });
  TX.scareFace = () => canvasTex('scareFace', 256, 128, (c, w, h, r) => {
    // burlap with a friendly stitched face centered at u = 0.25 (the +Z side of a sphere)
    c.fillStyle = '#d9c08c'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 3) { c.fillStyle = `rgba(120,90,50,${0.12 + r() * 0.1})`; c.fillRect(i, 0, 1, h); }
    for (let j = 0; j < h; j += 3) { c.fillStyle = `rgba(120,90,50,${0.1 + r() * 0.1})`; c.fillRect(0, j, w, 1); }
    const fx = w * 0.25, fy = h * 0.52;
    c.fillStyle = '#2a2018';
    c.beginPath(); c.arc(fx - 12, fy - 8, 5, 0, TAU); c.fill();
    c.beginPath(); c.arc(fx + 12, fy - 8, 5, 0, TAU); c.fill();
    c.fillStyle = '#fff6e0'; c.beginPath(); c.arc(fx - 10.5, fy - 9.5, 1.6, 0, TAU); c.fill(); c.beginPath(); c.arc(fx + 13.5, fy - 9.5, 1.6, 0, TAU); c.fill();
    c.fillStyle = 'rgba(230,110,110,0.55)';
    c.beginPath(); c.arc(fx - 20, fy + 4, 5, 0, TAU); c.fill(); c.beginPath(); c.arc(fx + 20, fy + 4, 5, 0, TAU); c.fill();
    c.fillStyle = '#e07a2a'; c.beginPath(); c.moveTo(fx - 4, fy - 1); c.lineTo(fx + 4, fy - 1); c.lineTo(fx, fy + 6); c.closePath(); c.fill();
    c.strokeStyle = '#3a2a1a'; c.lineWidth = 2; c.lineCap = 'round';
    c.beginPath(); c.arc(fx, fy + 4, 13, 0.25 * Math.PI, 0.75 * Math.PI); c.stroke();
    for (let k = -3; k <= 3; k++) { const a = Math.PI / 2 + k * 0.11 * Math.PI / 1.4; c.beginPath(); c.moveTo(fx + Math.cos(a) * 10, fy + 4 + Math.sin(a) * 10); c.lineTo(fx + Math.cos(a) * 16, fy + 4 + Math.sin(a) * 16); c.stroke(); }
  }, { srgb: true, clamp: true });
  let scarecrowGrp = null;
  function buildScarecrow() {
    const wood = [], shirt = [], cloth = [], straw = [];
    const wc = L(0x7a6248);
    wood.push(boxUV(paint(prep(new THREE.CylinderGeometry(0.05, 0.06, 2.0, 6)).translate(0, 1.0, 0), wc), 2));
    wood.push(boxUV(paint(prep(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6)).rotateZ(Math.PI / 2).translate(0, 1.45, 0), wc), 2));
    // shirt: torso and sleeves along the crossbar (plaid texture via uv)
    const torso = prep(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 10, 2));
    eachVertex(torso, (p) => { p.z *= 0.62; });
    torso.translate(0, 1.2, 0);
    shirt.push(boxUV(paint(torso, [1, 1, 1]), 3.5));
    for (const s of [-1, 1]) {
      const sl = prep(new THREE.CylinderGeometry(0.075, 0.095, 0.58, 8));
      sl.rotateZ(Math.PI / 2); sl.translate(s * 0.47, 1.43, 0);
      shirt.push(boxUV(paint(sl, [1, 1, 1]), 3.5));
      // straw tufts at the cuffs
      for (let k = 0; k < 5; k++) {
        const t = prep(new THREE.ConeGeometry(0.025, 0.16, 4));
        t.rotateZ(-s * (Math.PI / 2 + (k - 2) * 0.25)); t.translate(s * (0.8 + 0.02 * k), 1.43 + (k - 2) * 0.025, (k % 2 - 0.5) * 0.04);
        straw.push(paint(t, L(0xe0c070)));
      }
    }
    // pants: two legs hanging below the shirt, a patch, straw at the ankles
    for (const s of [-1, 1]) {
      const leg = prep(new THREE.CylinderGeometry(0.075, 0.085, 0.58, 8));
      leg.rotateZ(s * 0.06); leg.translate(s * 0.1, 0.63, 0.02);
      cloth.push(boxUV(paint(leg, L(0x3a5a8a)), 3));
      for (let k = 0; k < 4; k++) {
        const t = prep(new THREE.ConeGeometry(0.022, 0.13, 4));
        t.rotateX(Math.PI); t.rotateZ((k - 1.5) * 0.3); t.translate(s * 0.12 + (k - 1.5) * 0.025, 0.31, 0.02);
        straw.push(paint(t, L(0xe0c070)));
      }
    }
    cloth.push(paint(prep(new THREE.BoxGeometry(0.09, 0.09, 0.01)).translate(0.11, 0.62, 0.105), L(0xc89a3a)));
    // rope belt
    const belt = prep(new THREE.TorusGeometry(0.175, 0.015, 4, 12));
    belt.rotateX(Math.PI / 2); belt.scale(1, 1, 0.66); belt.translate(0, 0.92, 0);
    cloth.push(paint(belt, L(0x9a7a4a)));
    // head
    const head = prep(new THREE.SphereGeometry(0.17, 14, 10));
    head.scale(1, 1.05, 0.95); head.translate(0, 1.72, 0);
    paint(head, [1, 1, 1]);
    // straw hat with a red band
    const brim = prep(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 14));
    brim.translate(0, 1.85, 0);
    const crownH = prep(new THREE.CylinderGeometry(0.13, 0.155, 0.15, 12));
    crownH.translate(0, 1.93, 0);
    const band = prep(new THREE.CylinderGeometry(0.157, 0.157, 0.035, 12, 1, true));
    band.translate(0, 1.875, 0);
    const hat = merge([paint(brim, L(0xd8b464)), paint(crownH, L(0xd0ac5c)), paint(band, L(0xb02a24))]);
    hat.rotateZ(0.08); hat.rotateX(-0.06);
    straw.push(hat);
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * (0.15 + 0.7 * (k / 8)) + Math.PI;
      const t = prep(new THREE.ConeGeometry(0.02, 0.12, 4));
      t.rotateZ(Math.PI); t.rotateY(-a); t.translate(Math.cos(a) * 0.16, 1.79, -Math.sin(a) * 0.15);
      straw.push(paint(t, L(0xe4c878)));
    }
    const grp = new THREE.Group();
    grp.name = 'scarecrow';
    grp.add(meshOf(merge(wood), mat('fenceWood', { map: TX.wood() })));
    grp.add(meshOf(merge(shirt), mat('plaidShirt', { map: TX.plaid() })));
    grp.add(meshOf(merge(cloth), mat('fabric', { map: TX.fabric() })));
    grp.add(meshOf(merge(straw), mat('straw', { map: TX.straw() })));
    grp.add(meshOf(head, mat('scareHead', { map: TX.scareFace() })));
    grp.userData.radius = 0.3;
    return grp;
  }
  function scarecrow() {
    if (!scarecrowGrp) scarecrowGrp = buildScarecrow();
    const g = scarecrowGrp.clone();
    g.userData = Object.assign({}, scarecrowGrp.userData);
    return g;
  }

  /* ---------- falling autumn leaves ---------- */
  const leafSprite = () => canvasTex('fallLeaf', 64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2); c.rotate(-0.6);
    c.beginPath();
    c.moveTo(0, -26); c.bezierCurveTo(16, -18, 20, 6, 0, 24); c.bezierCurveTo(-20, 6, -16, -18, 0, -26);
    c.fillStyle = gray(0.92); c.fill();
    c.strokeStyle = gray(0.6); c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -22); c.lineTo(0, 28); c.stroke();
    c.lineWidth = 1.2;
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(0, i * 8); c.lineTo(10, i * 8 - 7); c.moveTo(0, i * 8); c.lineTo(-10, i * 8 - 7); c.stroke(); }
    c.restore();
  }, { clamp: true });
  // a soft round snowflake
  const snowSprite = () => canvasTex('snowFlake', 32, 32, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { clamp: true });
  // falling leaves in autumn; with o.snow, falling snow (round flakes that do not tumble)
  function fallingLeaves(count = 160, o = {}) {
    const r = rng(o.snow ? 5160 : 5150);
    const seed = new Float32Array(count * 4), col = new Float32Array(count * 3), pos = new Float32Array(count * 3);
    const pal = o.snow ? [0xffffff, 0xf4f8ff, 0xe8f0fa] : [0xd8a020, 0xe07a1a, 0xc0401a, 0x9a3a14, 0xc8a040, 0x8a5a24];
    for (let i = 0; i < count; i++) {
      seed[i * 4] = r() * 40; seed[i * 4 + 1] = r() * 40; seed[i * 4 + 2] = r(); seed[i * 4 + 3] = r();
      const c = L(pal[Math.floor(r() * pal.length)]);
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('leafColor', new THREE.BufferAttribute(col, 3));
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights]);
    Object.assign(u, { uTime: { value: 0 }, uCenter: { value: new V3() }, uAmount: { value: 0 }, uMap: { value: o.snow ? snowSprite() : leafSprite() }, uScale: { value: 300 }, uSnow: { value: o.snow ? 1 : 0 } });
    const m = new THREE.ShaderMaterial({
      uniforms: u, fog: true, lights: true,
      vertexShader: `
attribute vec4 seed;
attribute vec3 leafColor;
uniform float uTime, uAmount, uScale, uSnow;
uniform vec3 uCenter;
varying vec3 vCol;
varying float vA, vRot, vSquash;
#include <common>
#include <fog_pars_vertex>
void main() {
  float t = uTime;
  float H = 12.0;
  float fall = 0.55 + seed.z * 0.45;
  float y = mod(seed.w * H - t * fall, H);
  vec2 drift = vec2(sin(t * 0.8 + seed.x) * 1.1 + t * 0.3, cos(t * 0.6 + seed.y) * 0.8 + t * 0.12);
  vec2 xz = mod(seed.xy + drift - uCenter.xz + 20.0, 40.0) - 20.0 + uCenter.xz;
  vec3 p = vec3(xz.x, uCenter.y - 0.5 + y, xz.y);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float on = step(fract(seed.x * 7.31 + seed.y * 3.17), uAmount);
  vA = on * smoothstep(0.0, 0.6, y) * smoothstep(H, H - 2.0, y) * (1.0 - smoothstep(16.0, 20.0, length(xz - uCenter.xz)));
  vRot = t * (1.2 + seed.w * 2.5) + seed.x;
  vSquash = mix(0.35 + 0.65 * abs(cos(t * (1.5 + seed.z * 2.0) + seed.y)), 1.0, uSnow);
  vCol = leafColor;
  gl_PointSize = max(mix(3.0, 2.0, uSnow), uScale * (0.24 + seed.z * 0.08) * mix(1.0, 0.45, uSnow) / -mvPosition.z);
  #include <fog_vertex>
}`,
      fragmentShader: `
uniform sampler2D uMap;
varying vec3 vCol;
varying float vA, vRot, vSquash;
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
void main() {
  if (vA < 0.01) discard;
  vec2 q = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  q.x /= vSquash;
  vec2 uv = q + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0) discard;
  vec4 tx = texture2D(uMap, uv);
  if (tx.a < 0.5) discard;
  vec3 light = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    light += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.7);
  #endif
  #if NUM_DIR_LIGHTS > 0
    light += directionalLights[0].color * 0.45;
  #endif
  gl_FragColor = vec4(vCol * tx.r * light * 0.95, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
  #include <fog_fragment>
}`,
    });
    const points = new THREE.Points(geo, m);
    points.frustumCulled = false;
    points.name = 'fallingLeaves';
    const sz = new THREE.Vector2();
    points.onBeforeRender = (renderer, scene, camera) => {
      renderer.getDrawingBufferSize(sz);
      u.uScale.value = sz.y * 0.5 * camera.projectionMatrix.elements[5];
    };
    points.visible = false;
    function update(t, center, amount = 1) {
      u.uTime.value = t;
      if (center) u.uCenter.value.copy(center);
      u.uAmount.value = clamp(amount, 0, 1);
      points.visible = amount > 0.001;
    }
    return { points, update, uniforms: u };
  }

  /* ============================================================
     Food items
     Round 11: food that looks real. Each food is procedural geometry, about life size, sitting on the ground at its
     origin. The fine detail (apple skin, fish spots and scales, worm rings and soil, pumpkin, carrot and acorn skins)
     comes from one small canvas skin per food, painted pixel by pixel at load (skinTex). The top band of each skin
     stays white, for parts colored by their vertex colors alone (uv PLAIN). One material per food; the worm (wet worm,
     dry soil) and the berries (glossy blackberry, dusty blueberries) have two.
     ============================================================ */
  const foodCache = {};
  const foodMat = () => mat('food', { std: true, roughness: 0.55 });   // plain vertex colored food (shops and kitchens use it)
  const FDS = THREE.DoubleSide;
  const SKV = 0.86, PLAIN = [0.5, 0.94];
  const mixRGB = (a, b, t) => { t = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const mulRGB = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const fract = (x) => x - Math.floor(x);
  const hash2 = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
  const WHITE3 = [255, 255, 255];
  // a skin canvas: fn(u, v) -> [r, g, b] (0..255, sRGB) with u, v in 0..1 (v up, as the uvs); post(c, W, H, r) draws on top
  function skinTex(key, W, H, fn, post) {
    return canvasTex(key, W, H, (c, w, h, r) => {
      const img = c.createImageData(W, H), d = img.data;
      for (let y = 0; y < H; y++) {
        const v = 1 - (y + 0.5) / H;
        for (let x = 0; x < W; x++) {
          const k = (y * W + x) * 4, col = v > 0.885 ? WHITE3 : fn((x + 0.5) / W, v);
          d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
      if (post) { c.save(); c.beginPath(); c.rect(0, H * 0.12, W, H); c.clip(); post(c, W, H, r); c.restore(); }
    }, { srgb: true });
  }
  // an ellipse at (u, v) on a skin canvas, repeated across the u seam
  function dotAt(c, W, H, u, v, rx, ry, fill, rot = 0) {
    c.fillStyle = fill;
    for (const o of [-1, 0, 1]) {
      const x = (u + o) * W;
      if (x < -rx * 3 || x > W + rx * 3) continue;
      c.beginPath(); c.ellipse(x, (1 - v) * H, rx, ry, rot, 0, TAU); c.fill();
    }
  }
  // set the uvs of g: fn(u, v, x, y, z) -> [u, v]
  function mapUV(g, fn) {
    g = prep(g);
    const p = g.attributes.position.array, a = g.attributes.uv.array, n = g.attributes.position.count;
    for (let i = 0; i < n; i++) { const o = fn(a[i * 2], a[i * 2 + 1], p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); a[i * 2] = o[0]; a[i * 2 + 1] = o[1]; }
    g.attributes.uv.needsUpdate = true;
    return g;
  }
  const plainUV = (g) => mapUV(g, () => PLAIN);
  /* lathe around y through the profile prof [[r, y], ...]: bottom to top makes the faces point out. uv: u around (0..1),
     v = v0 + s * (v1 - v0) with s the fraction of the profile's length. o.shape(p, a, s) moves a vertex (keep it periodic
     in a), o.col(a, s, p) colors it (linear, default white) */
  function latheF(prof, seg, o = {}) {
    const n = prof.length, len = [0];
    for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    const tot = len[n - 1] || 1, v0 = o.v0 == null ? 0.01 : o.v0, v1 = o.v1 == null ? SKV : o.v1, S = soup(), rows = [];
    for (let i = 0; i < n; i++) {
      const s = len[i] / tot, row = [];
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * TAU, p = new V3(Math.cos(a) * prof[i][0], prof[i][1], Math.sin(a) * prof[i][0]);
        if (o.shape) o.shape(p, a, s);
        row.push({ p, c: o.col ? o.col(a, s, p) : [1, 1, 1], uv: [j / seg, v0 + s * (v1 - v0)] });
      }
      rows.push(row);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
      const A = rows[i][j], B = rows[i + 1][j], C = rows[i + 1][j + 1], D = rows[i][j + 1];
      S.quad(A.p, B.p, C.p, D.p, A.c, B.c, C.c, D.c, A.uv, B.uv, C.uv, D.uv);
    }
    return S.geo(!o.flat);
  }
  const profPts = (P, n) => path(P.map(([x, y]) => new V3(x, y, 0)), n).map((p) => [Math.max(0, p.x), p.y]);
  const toGround = (g) => { g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0); return g; };

  function ico(r, d, x, y, z, sx, sy, sz, col) {
    const g = prep(new THREE.IcosahedronGeometry(r, d));
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return paint(smoothNormals(g), col);
  }

  /* ---------- apple: a big red apple streaked over a yellow green ground color, with pale lenticel dots, a deep stem
     cavity with russet, the calyx basin underneath and a thin woody stem (10.5 cm across) ---------- */
  const appleTex = () => skinTex('fApple', 256, 256, (u, v) => {
    const s = v / SKV, ca = Math.cos(u * TAU), sa = Math.sin(u * TAU);
    const broad = fbm(ca * 1.1 + 4.2, s * 1.6, sa * 1.1 - 2.6, 3);
    const streak = fbm(ca * 8 + 1.3, s * 0.8, sa * 8 - 4.1, 3);   // long streaks along the meridians
    const fine = fbm(ca * 30, s * 4, sa * 30, 2);
    let blush = smooth(-0.6, 0.3, Math.cos(u * TAU - 0.7) * 0.5 + broad * 1.5 + 0.2);
    blush = clamp(blush * (0.7 + 0.7 * smooth(-0.2, 0.3, streak)) + 0.12 * smooth(0.05, 0.35, streak), 0, 1);
    let c = mixRGB([196, 194, 86], [218, 182, 72], smooth(-0.2, 0.3, broad));
    c = mixRGB(c, [184, 34, 34], smooth(0.08, 0.55, blush));
    c = mixRGB(c, [122, 16, 26], smooth(0.5, 1.0, blush) * (0.5 + 0.5 * smooth(-0.15, 0.25, fine + streak * 0.6)));
    c = mulRGB(c, 0.93 + 0.14 * fine);
    // the stem cavity: greener deep in, russet streaks radiating out over the shoulder; the calyx basin underneath
    const top = smooth(0.8, 0.98, s), bot = smooth(0.14, 0.0, s), rus = smooth(0.0, 0.3, fbm(ca * 40, s * 3, sa * 40, 2));
    c = mixRGB(c, mixRGB([150, 152, 72], [136, 100, 56], rus), top * 0.8);
    c = mixRGB(c, mixRGB([150, 140, 76], [110, 90, 52], rus), bot * 0.6);
    return c;
  }, (c, W, H, r) => {
    // lenticels: pale dots, a bit bigger and closer toward the stem
    for (let i = 0; i < 600; i++) {
      const u = r(), s = 0.06 + r() * 0.88, rad = (0.35 + r() * 0.5) * (0.8 + 0.6 * s);
      dotAt(c, W, H, u, s * SKV, rad * 0.6, rad, `rgba(226,206,150,${0.12 + r() * 0.25})`);
    }
  });
  function foodApple() {
    const P = [[0, 0.013], [0.005, 0.0115], [0.01, 0.0065], [0.016, 0.0025], [0.024, 0.0006], [0.033, 0.003], [0.041, 0.0095],
      [0.048, 0.021], [0.0525, 0.036], [0.0538, 0.051], [0.052, 0.065], [0.0465, 0.077], [0.0385, 0.0855], [0.029, 0.0905],
      [0.0195, 0.0915], [0.0125, 0.0885], [0.0075, 0.081], [0.0035, 0.0735], [0, 0.0705]];
    const g = latheF(profPts(P, 22), 24, {
      shape: (p, a, s) => {
        // five soft lobes round the calyx and the shoulders, a little lopsided, one side a bit taller
        const lobe = 1 + Math.cos(5 * a + 0.4) * (0.04 * smooth(0.0, 0.08, s) * smooth(0.45, 0.15, s) + 0.015 * smooth(0.6, 0.85, s));
        const k = lobe * (1 + 0.025 * Math.cos(a - 0.5)) * (1 + 0.012 * fbm(p.x * 60, p.y * 60, p.z * 60, 2));
        p.x *= k; p.z *= k;
        p.y *= 1 + 0.035 * Math.cos(a + 1.1) * smooth(0.4, 0.9, s) * smooth(1.0, 0.9, s);
      },
      col: (a, s) => { const ao = 1 - 0.32 * smooth(0.86, 1, s) - 0.25 * smooth(0.1, 0, s); return [ao, ao, ao]; },
    });
    const stem = plainUV(tube(path([new V3(0, 0.068, 0), new V3(0.001, 0.084, 0.0005), new V3(0.0045, 0.097, 0.001), new V3(0.0095, 0.1045, 0.002)], 6),
      (i, t) => 0.0019 * (1 - 0.2 * t) * (t > 0.9 ? 1.15 : 1), { radial: 5, cap: 'end', capColor: L(0x9a8462), color: (t) => mixc(L(0x6a6030), L(0x4a3018), smooth(0.15, 0.7, t)) }));
    return [{ geo: merge([g, stem]), mat: mat('fApple', { std: true, roughness: 0.44, map: appleTex() }) }];
  }

  /* ---------- worm: an earthworm half out of its burrow in a little heap of loose crumbly soil. Ringed segments, the
     swollen saddle (clitellum) a third of the way back from the head, darker on the back, a wet sheen ---------- */
  const wormTex = () => skinTex('fWorm', 256, 128, (u, v) => {
    if (v < 0.42) {   // soil: dark brown crumbs, a few light grains of sand and dark bits
      const n = fbm(u * 22, v * 22, 3.1, 3), g = hash2(Math.floor(u * 256), Math.floor(v * 128));
      let c = mixRGB([34, 24, 18], [78, 58, 42], smooth(-0.35, 0.45, n));
      if (g > 0.95) c = mixRGB(c, [150, 132, 106], 0.6); else if (g < 0.12) c = mulRGB(c, 0.55);
      return c;
    }
    // the worm: u along the body (tail 0 .. head 1), w around it
    const w = (v - 0.45) / (SKV - 0.45), segs = u * 90, ring = Math.pow(Math.abs(Math.cos(segs * Math.PI)), 8);
    const cl = smooth(0.66, 0.69, u) * smooth(0.79, 0.76, u);
    let c = mixRGB([170, 92, 86], [132, 52, 60], smooth(0.75, 0.95, u));    // the head end darker and redder
    c = mixRGB(c, [190, 128, 114], smooth(0.25, 0.05, u) * 0.6);                // the tail end paler
    c = mixRGB(c, [196, 112, 84], cl * 0.85);                                    // the saddle, orange pink
    return mulRGB(c, (1 - ring * (0.45 - cl * 0.25)) * (1 + 0.1 * Math.sin(segs * TAU + 1.2)) * (0.95 + 0.08 * fbm(u * 60, w * 6, 1, 2)));
  });
  function foodWorm() {
    const rr = rng(4606), soil = [];
    const heapY = (d) => 0.014 * Math.pow(Math.max(0, 1 - d / 0.058), 1.5);
    // the patch of loose soil: low and uneven, ragged at the edge, the burrow dark in the middle (edge to center = up)
    const disc = latheF(profPts([[0.066, -0.002], [0.05, 0.0012], [0.036, 0.0055], [0.022, 0.0095], [0.012, 0.0115], [0.007, 0.008], [0.0035, 0.001], [0, -0.004]], 9), 22, {
      flat: true,
      shape: (p, a, s) => {
        const e = 1 + 0.35 * fbm(Math.cos(a) * 3 + 7, Math.sin(a) * 3, 1.3, 2) * smooth(0.5, 0.0, s);
        p.x *= e; p.z *= e * 1.1;
        p.y += 0.0025 * fbm(p.x * 140, 2.2, p.z * 140, 2) * smooth(0.05, 0.3, s) * smooth(1, 0.8, s);
      },
      col: (a, s) => { const k = (1 - 0.65 * smooth(0.8, 1, s)) * (1 + 0.15 * smooth(0.25, 0, s)); return [k, k, k]; },
    });
    soil.push(mapUV(disc, (u, v, x, y, z) => [x * 0.9 + 0.5, 0.21 + z * 1.8]));
    // crumbs piled round the burrow, angular, some big, most small
    for (let i = 0; i < 64; i++) {
      const a = rr() * TAU, d = 0.009 + Math.pow(rr(), 1.4) * 0.062, cr = 0.0018 + rr() * rr() * 0.0055;
      const x = Math.cos(a) * d, z = Math.sin(a) * d * 1.1, y = heapY(d) + cr * 0.15, o = rr() * 50;
      const g = prep(new THREE.IcosahedronGeometry(cr, 0));
      eachVertex(g, (p) => { p.multiplyScalar(1 + 0.3 * fbm(p.x / cr * 2.2 + o, p.y / cr * 2.2, p.z / cr * 2.2, 1)); p.y *= 0.65; });
      g.rotateY(rr() * TAU); g.translate(x, y, z); g.computeVertexNormals();
      const tone = 0.7 + rr() * 0.5;
      paint(g, [tone, tone * 0.96, tone * 0.93]);
      soil.push(mapUV(g, (u, v, px, py, pz) => [px * 6 + o * 0.37, 0.21 + (pz - z) * 12 + (py - y) * 8]));
    }
    // the worm, from inside the burrow (tail end) out over the soil to its lifted head; its own pivot is the burrow
    const W = [[0, -0.03, 0], [0, -0.008, 0], [0.003, 0.009, 0.001], [0.012, 0.019, 0.004], [0.025, 0.02, 0.009], [0.039, 0.0145, 0.012],
      [0.054, 0.0092, 0.004], [0.072, 0.0068, -0.012], [0.092, 0.0064, -0.02], [0.112, 0.0064, -0.01], [0.13, 0.0072, 0.008], [0.145, 0.0125, 0.024]];
    const pts = path(W.map((a) => new V3(a[0], a[1], a[2])), 44);
    let tot = 0;
    for (let i = 1; i < pts.length; i++) tot += pts[i].distanceTo(pts[i - 1]);
    const body = tube(pts, (i, t) => {
      let k = 1 + 0.15 * smooth(0.66, 0.7, t) * smooth(0.79, 0.75, t);     // the saddle
      if (t < 0.25) k *= 0.8 + 0.2 * t / 0.25;                              // thinner toward the tail
      if (t > 0.9) k *= Math.sqrt(Math.max(0.02, 1 - Math.pow((t - 0.9) / 0.1, 2)));   // rounded head
      return 0.006 * k;
    }, { radial: 8, vLen: tot });
    paint(body, (x, y, z, nx, ny) => mixc([1.06, 1.02, 1.0], [0.72, 0.6, 0.64], smooth(-0.25, 0.75, ny)));   // paler belly, darker back
    mapUV(body, (u, v) => [v, 0.45 + u * (SKV - 0.45)]);
    const tx = wormTex();
    return [{ geo: merge(soil), mat: mat('fWormSoil', { std: true, roughness: 0.95, map: tx }) }, { geo: body, mat: mat('fWorm', { std: true, roughness: 0.22, map: tx }), name: 'worm' }];
  }

  /* ---------- fish: a body of revolution along +z (nose at +z, centered on y = 0), flattened sideways, with fins made
     as fans of rays. The skin canvas: the body (u along it, nose 0 .. tail 1; v from the belly up the side to the back,
     both sides alike) over three fin panels (u across the fin from its leading edge, v from its base out to its edge):
     the lower fins, the dorsal fin and the tail ---------- */
  const BODY_V0 = 0.31, FIN_PANEL = [[0, 0.33], [0.335, 0.665], [0.67, 1]];
  const finUV = (k, x, y) => { const p = FIN_PANEL[k]; return [p[0] + 0.01 + clamp(x, 0, 1) * (p[1] - p[0] - 0.02), 0.012 + clamp(y, 0, 1) * 0.27]; };
  const tabF = (xs, ys) => (t) => {
    if (t <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) if (t <= xs[i]) return lerp(ys[i - 1], ys[i], (t - xs[i - 1]) / (xs[i] - xs[i - 1]));
    return ys[ys.length - 1];
  };
  // fish skin: o.body(t, b) with t along the body and b around (0 belly .. 1 back), o.fin(k, x, y), o.post(c, W, H, r, at)
  function fishSkin(key, W, H, o) {
    return skinTex(key, W, H, (u, v) => {
      if (v >= BODY_V0 - 0.004) return o.body(u, clamp((v - BODY_V0) / (SKV - BODY_V0), 0, 1));
      const k = u < 0.333 ? 0 : u < 0.667 ? 1 : 2, p = FIN_PANEL[k];
      return o.fin(k, clamp((u - p[0] - 0.01) / (p[1] - p[0] - 0.02), 0, 1), clamp((v - 0.012) / 0.27, 0, 1));
    }, o.post ? (c, W, H, r) => o.post(c, W, H, r, (t, b) => [t, BODY_V0 + b * (SKV - BODY_V0)]) : null);
  }
  // rays: a membrane with fine ray lines, n rays across
  const finRays = (x, n) => Math.pow(Math.abs(Math.cos(x * n * Math.PI)), 6);
  function fishGeo(len, o) {
    const N = 24, R = 16, bodyLen = len * 0.82, z0 = len * 0.5, tCut = 0.9;
    const T = (i) => 0.5 - 0.5 * Math.cos(Math.PI * i / N);
    const zAt = (t) => z0 - t * bodyLen;
    const surf = (t, a) => {
      const s = Math.sin(a), w = o.w(t) * len * (1 - 0.16 * s), h = (s > 0 ? o.hu(t) : o.hl(t)) * len;
      return new V3(Math.cos(a) * w, s * h, zAt(t));
    };
    const uvAt = (t, a) => [t, BODY_V0 + (Math.atan2(Math.sin(a), Math.abs(Math.cos(a))) / Math.PI + 0.5) * (SKV - BODY_V0)];
    const tube2 = (S, t0, t1, n, dz, cap) => {
      const rows = [];
      for (let i = 0; i <= n; i++) {
        const t = t0 === 0 ? T(i) * t1 : t0 + (t1 - t0) * i / n, row = [];
        for (let j = 0; j <= R; j++) { const a = (j / R) * TAU - Math.PI / 2, p = surf(t, a); p.z -= dz; row.push({ p, uv: uvAt(t, a) }); }
        rows.push(row);
      }
      const c = [1, 1, 1];
      for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) {
        const A = rows[i][j], B = rows[i + 1][j], C = rows[i + 1][j + 1], D = rows[i][j + 1];
        S.quad(A.p, B.p, C.p, D.p, c, c, c, c, A.uv, B.uv, C.uv, D.uv);
      }
      if (cap) {   // close the cut end
        const last = rows[n], m = new V3();
        for (const q of last) m.add(q.p);
        m.multiplyScalar(1 / last.length);
        for (let j = 0; j < R; j++) S.tri(m, last[j + 1].p, last[j].p, c, c, c, last[j].uv, last[j + 1].uv, last[j].uv);
      }
    };
    // a fin: rays from base points along b0 -> b1 out to the edge points E (leading edge first)
    const fin = (S, b0, b1, E, k) => {
      const m = E.length - 1, c = [1, 1, 1];
      for (let i = 0; i < m; i++) {
        const x0 = i / m, x1 = (i + 1) / m, B0 = new V3().lerpVectors(b0, b1, x0), B1 = new V3().lerpVectors(b0, b1, x1);
        S.quad(B0, E[i], E[i + 1], B1, c, c, c, c, finUV(k, x0, 0), finUV(k, x0, 1), finUV(k, x1, 1), finUV(k, x1, 0));
      }
    };
    // a fin standing out from the body: base from t0 to t1 at angle a (sunk a little into the body); each ray goes out
    // along dir by h(x) and sweeps back by back(x) (fractions of the length)
    const finOut = (S, t0, t1, a, dir, h, back, k, m = 7) => {
      const b0 = surf(t0, a).multiplyScalar(0.92), b1 = surf(t1, a).multiplyScalar(0.92);
      b0.z = zAt(t0); b1.z = zAt(t1);
      const E = [];
      for (let i = 0; i <= m; i++) { const x = i / m, B = new V3().lerpVectors(b0, b1, x); E.push(B.addScaledVector(dir, h(x) * len).add(new V3(0, 0, -back(x) * len))); }
      fin(S, b0, b1, E, k);
    };
    const B = soup(), F = soup(), TL = soup();
    tube2(B, 0, tCut + 0.02, N, 0);
    // fins: dorsal, adipose (trout), anal, the pelvic pair and the pectoral pair
    const up = new V3(0, 1, 0), dn = new V3(0, -1, 0);
    finOut(F, o.dorsal[0], o.dorsal[1], Math.PI / 2, up, (x) => o.dorsal[2] * (1 - 0.62 * x) * (1 - 0.15 * Math.pow(Math.sin(x * Math.PI), 2)), (x) => o.dorsal[2] * 0.45 * (1 - 0.4 * x), 1, 8);
    if (o.adipose) finOut(F, o.adipose[0], o.adipose[1], Math.PI / 2, up, (x) => o.adipose[2] * Math.sin(Math.PI * (0.15 + 0.7 * x)), () => o.adipose[2] * 0.6, 1, 4);
    finOut(F, o.anal[0], o.anal[1], -Math.PI / 2, dn, (x) => o.anal[2] * (1 - 0.6 * x), () => o.anal[2] * 0.4, 0, 7);
    for (const s of [-1, 1]) {
      const pa = -Math.PI / 2 + s * 0.45, pd = new V3(s * 0.45, -0.85, 0).normalize();
      finOut(F, o.pelvic[0], o.pelvic[1], pa, pd, (x) => o.pelvic[2] * (1 - 0.55 * x), () => o.pelvic[2] * 0.55, 0, 5);
      const qa = -Math.PI / 2 + s * 1.05, qd = new V3(s * 0.75, -0.55, 0).normalize();
      finOut(F, o.pect[0], o.pect[1], qa, qd, (x) => o.pect[2] * (1 - 0.5 * x), () => o.pect[2] * 0.75, 0, 6);
    }
    // the tail: the narrow end of the body (its own pivot at tCut) and the caudal fin
    const zc = zAt(tCut);
    tube2(TL, tCut, 1, 2, zc, true);
    const ze = zAt(1) - zc, hu = o.hu(1) * len * 0.9, hl = o.hl(1) * len * 0.9, Ht = o.tail[0] * len, Lt = o.tail[1] * len, fork = o.tail[2];
    const E = [], m = 10;
    for (let i = 0; i <= m; i++) {
      const x = i / m, yy = lerp(Ht, -Ht, x), mid = 1 - Math.abs(x * 2 - 1);
      E.push(new V3(0, yy, ze - Lt * (1 - fork * Math.pow(mid, 1.4)) * (1 - 0.12 * Math.pow(1 - mid, 6))));
    }
    fin(TL, new V3(0, hu, ze + len * 0.01), new V3(0, -hl, ze + len * 0.01), E, 2);
    // eyes: a bronze or silver iris and a black pupil, a little proud of the head
    const eyes = [];
    for (const s of [-1, 1]) {
      const p = surf(o.eye[0], 0.32), er = o.eye[1] * len;
      p.x *= s;
      eyes.push(plainUV(ico(er, 1, p.x - s * er * 0.12, p.y, p.z, 0.5, 1, 1, o.eye[2])));
      eyes.push(plainUV(ico(er * 0.55, 1, p.x + s * er * 0.16, p.y, p.z, 0.45, 1, 1, [0.008, 0.008, 0.01])));
    }
    return { body: merge([B.geo(true), F.geo(false), ...eyes]), tail: merge([TL.geo(true)]), tailZ: zc };
  }
  /* brook trout: dark olive back with pale wormlike markings, yellow spots and red spots in blue halos on the sides,
     cream belly with an orange flush, lower fins orange red with a white leading edge and a black stripe */
  const troutTex = () => fishSkin('fTrout', 512, 256, {
    body: (t, b) => {
      let c = mixRGB([238, 230, 210], [226, 146, 96], smooth(0.08, 0.2, b) * smooth(0.36, 0.24, b) * 0.85);
      c = mixRGB(c, [140, 134, 84], smooth(0.26, 0.42, b));
      c = mixRGB(c, [66, 74, 44], smooth(0.55, 0.8, b));
      c = mixRGB(c, [40, 48, 30], smooth(0.86, 1.0, b));
      const ver = Math.abs(fbm(t * 30 + 3.1, b * 10, 1.7, 2));
      c = mixRGB(c, [200, 192, 124], smooth(0.07, 0.025, ver) * smooth(0.6, 0.8, b) * 0.85);
      const ll = 0.52 + 0.03 * Math.sin(t * 3);
      c = mixRGB(c, [206, 200, 150], smooth(0.012, 0.0, Math.abs(b - ll)) * smooth(0.18, 0.26, t) * 0.5);
      // the head: plainer, olive brass cheeks, the gill cover edge and the mouth
      const head = smooth(0.25, 0.16, t);
      c = mixRGB(c, mixRGB([176, 168, 118], [76, 82, 48], smooth(0.5, 0.85, b)), head * 0.65);
      const tg = 0.205 - 0.06 * Math.pow(b * 2 - 1, 2);
      if (b > 0.14 && b < 0.82) { c = mixRGB(c, [36, 34, 26], smooth(0.005, 0.0, Math.abs(t - tg)) * 0.85); c = mixRGB(c, [210, 200, 160], smooth(0.012, 0.0, Math.abs(t - tg - 0.008)) * 0.35); }
      if (t < 0.095) c = mixRGB(c, [40, 30, 26], smooth(0.016, 0.004, Math.abs(b - (0.4 + t * 0.6))) * smooth(0.095, 0.07, t));
      // fine scales
      const su = t * 150, sv = b * 34 + (Math.floor(su) % 2) * 0.5;
      const se = Math.max(Math.abs(fract(su) - 0.5), Math.abs(fract(sv) - 0.5));
      return mulRGB(c, (1 - 0.07 * smooth(0.36, 0.5, se) * smooth(0.18, 0.3, t)) * (0.95 + 0.08 * fbm(t * 40, b * 12, 5, 2)));
    },
    fin: (k, x, y) => {
      const ray = finRays(x, 15);
      if (k === 0) {
        let c = mixRGB([214, 92, 46], [236, 150, 100], y * 0.5);
        c = mixRGB(c, [26, 22, 22], smooth(0.1, 0.13, x) * smooth(0.25, 0.22, x));
        c = mixRGB(c, [246, 244, 236], smooth(0.12, 0.09, x));
        return mulRGB(mixRGB(c, [150, 120, 70], smooth(0.18, 0.0, y) * 0.6), 1 - ray * 0.18);
      }
      if (k === 1) {
        const band = Math.abs(fbm(x * 5 + 2, y * 7, 3.3, 2));
        return mulRGB(mixRGB(mixRGB([172, 162, 104], [52, 48, 32], smooth(0.05, 0.02, band) * 0.85), [80, 80, 50], smooth(0.2, 0.0, y) * 0.5), 1 - ray * 0.2);
      }
      const sp = fbm(x * 9, y * 9, 7.7, 2);
      let c = mixRGB([118, 116, 70], [52, 52, 34], smooth(0.15, 0.3, sp) * 0.8);
      c = mixRGB(c, [210, 110, 60], smooth(0.85, 1, x) * 0.6);
      return mulRGB(c, 1 - ray * 0.22);
    },
    post: (c, W, H, r, at) => {
      for (let i = 0; i < 95; i++) {   // pale yellow spots over the back and sides
        const t = 0.2 + r() * 0.76, b = 0.4 + r() * 0.48, [u, v] = at(t, b), rad = 2.2 + r() * 1.6;
        dotAt(c, W, H, u, v, rad, rad * 0.75, `rgba(222,206,128,${0.65 + r() * 0.3})`);
      }
      for (let i = 0; i < 20; i++) {   // red spots with blue halos low on the sides
        const t = 0.24 + r() * 0.66, b = 0.4 + r() * 0.2, [u, v] = at(t, b), rad = 2.0 + r() * 1.0;
        dotAt(c, W, H, u, v, rad * 1.55, rad * 1.2, 'rgba(150,176,226,0.8)');
        dotAt(c, W, H, u, v, rad * 1.05, rad * 0.8, 'rgba(214,30,26,1)');
      }
    },
  });
  /* common shiner: silver sides, olive back darkest down the middle, big dark edged scales, a dipping lateral line,
     pale fins with a pink flush */
  const shinerTex = () => fishSkin('fShiner', 256, 128, {
    body: (t, b) => {
      let c = mixRGB([236, 238, 240], [196, 202, 208], smooth(0.12, 0.32, b));
      c = mixRGB(c, [214, 192, 204], smooth(0.36, 0.46, b) * smooth(0.6, 0.5, b) * 0.6);
      c = mixRGB(c, [138, 146, 116], smooth(0.58, 0.75, b));
      c = mixRGB(c, [72, 82, 58], smooth(0.84, 0.97, b));
      const su = t * 38, row = Math.floor(b * 13), sv = b * 13, cu = su + (row % 2) * 0.5;
      const se = Math.abs(fract(cu) - 0.5) + Math.abs(fract(sv) - 0.5);
      c = mulRGB(c, 1 - smooth(0.38, 0.5, se) * (0.06 + 0.2 * smooth(0.5, 0.8, b)) * smooth(0.18, 0.26, t));
      const ll = 0.5 - 0.09 * Math.sin(Math.PI * clamp((t - 0.2) / 0.75, 0, 1));
      c = mixRGB(c, [70, 74, 70], smooth(0.016, 0.0, Math.abs(b - ll)) * smooth(0.2, 0.26, t) * (0.4 + 0.4 * Math.pow(Math.abs(Math.cos(cu * Math.PI)), 4)));
      const head = smooth(0.25, 0.17, t);
      c = mixRGB(c, mixRGB([216, 220, 224], [96, 104, 80], smooth(0.55, 0.9, b)), head * 0.7);
      const tg = 0.215 - 0.055 * Math.pow(b * 2 - 1, 2);
      if (b > 0.14 && b < 0.84) c = mixRGB(c, [70, 70, 66], smooth(0.008, 0.0, Math.abs(t - tg)) * 0.8);
      if (t < 0.07) c = mixRGB(c, [60, 56, 54], smooth(0.02, 0.006, Math.abs(b - (0.52 + t))) * smooth(0.07, 0.05, t));
      return mulRGB(c, 0.96 + 0.06 * fbm(t * 30, b * 8, 2, 2));
    },
    fin: (k, x, y) => {
      const ray = finRays(x, 11);
      let c = mixRGB([214, 206, 196], [226, 178, 170], smooth(0.5, 0.0, y) * (k === 0 ? 0.6 : 0.25));
      if (k === 2) c = mixRGB(c, [120, 120, 110], smooth(0.7, 1, y) * 0.5);
      if (k === 1) c = mixRGB(c, [120, 124, 100], smooth(0.4, 0.0, y) * 0.5);
      return mulRGB(c, 1 - ray * 0.25);
    },
  });
  function foodFish(small) {
    const len = small ? 0.14 : 0.3, T12 = [0, 0.02, 0.06, 0.12, 0.2, 0.3, 0.42, 0.55, 0.68, 0.8, 0.9, 1];
    const g = fishGeo(len, small ? {
      hu: tabF(T12, [0, 0.034, 0.062, 0.084, 0.1, 0.108, 0.11, 0.098, 0.078, 0.057, 0.044, 0.04]),
      hl: tabF(T12, [0, 0.026, 0.052, 0.074, 0.09, 0.098, 0.1, 0.09, 0.07, 0.05, 0.04, 0.036]),
      w: tabF(T12, [0, 0.016, 0.028, 0.036, 0.04, 0.042, 0.042, 0.038, 0.03, 0.02, 0.013, 0.01]),
      dorsal: [0.42, 0.56, 0.12], anal: [0.66, 0.8, 0.08], pelvic: [0.44, 0.5, 0.07], pect: [0.21, 0.25, 0.09],
      tail: [0.11, 0.18, 0.5], eye: [0.1, 0.032, L(0xd8d0b0)],
    } : {
      hu: tabF(T12, [0, 0.032, 0.056, 0.072, 0.085, 0.094, 0.097, 0.088, 0.071, 0.054, 0.045, 0.042]),
      hl: tabF(T12, [0, 0.024, 0.05, 0.066, 0.077, 0.086, 0.088, 0.081, 0.064, 0.048, 0.04, 0.038]),
      w: tabF(T12, [0, 0.024, 0.04, 0.048, 0.054, 0.057, 0.057, 0.051, 0.039, 0.026, 0.017, 0.013]),
      dorsal: [0.38, 0.53, 0.1], adipose: [0.8, 0.86, 0.025], anal: [0.68, 0.78, 0.075], pelvic: [0.5, 0.56, 0.065], pect: [0.2, 0.25, 0.085],
      tail: [0.1, 0.17, 0.16], eye: [0.075, 0.021, L(0x9a7428)],
    });
    // body and tail are separate meshes so Env.foodUpdate can wag the tail around its base
    const fm = small ? mat('fShiner', { std: true, roughness: 0.28, metalness: 0.12, side: FDS, map: shinerTex() }) : mat('fTrout', { std: true, roughness: 0.32, metalness: 0.05, side: FDS, map: troutTex() });
    return [{ geo: g.body, mat: fm, name: 'fish' }, { geo: g.tail, mat: fm, name: 'tail', z: g.tailZ }];
  }

  function foodGrass() {
    const S = soup(), r = rng(57);
    const baseC = L(0x1e5a12), tipC = L(0x6aa83a);   // (round 19: a natural green, it was lime)
    for (let b = 0; b < 22; b++) {
      const a = r() * TAU, off = r() * 0.04;
      const ox = Math.cos(a) * off, oz = Math.sin(a) * off;
      const h = 0.22 + r() * 0.15, lean = 0.08 + r() * 0.15, w = 0.011 + r() * 0.005;
      const d = new V3(Math.cos(a), 0, Math.sin(a)), side = new V3(-d.z, 0, d.x);
      const seg = 4, P = (t) => new V3(ox + d.x * lean * t * t * 1.4, h * t, oz + d.z * lean * t * t * 1.4);
      for (let i = 0; i < seg; i++) {
        const t0 = i / seg, t1 = (i + 1) / seg, w0 = w * (1 - t0 * 0.8), w1 = i === seg - 1 ? 0 : w * (1 - t1 * 0.8);
        const p0 = P(t0), p1 = P(t1), c0 = mixc(baseC, tipC, t0), c1 = mixc(baseC, tipC, t1);
        if (i === seg - 1) S.tri(p0.clone().addScaledVector(side, -w0), p0.clone().addScaledVector(side, w0), p1, c0, c0, c1);
        else S.quad(p0.clone().addScaledVector(side, -w0), p0.clone().addScaledVector(side, w0), p1.clone().addScaledVector(side, w1), p1.clone().addScaledVector(side, -w1), c0, c0, c1, c1);
      }
    }
    // a little clover underneath to make it read as tasty
    const clover = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      clover.push(ico(0.022, 1, Math.cos(a) * 0.05, 0.03, Math.sin(a) * 0.05, 1, 0.25, 1, L(0x5aa83a)));
    }
    return [{ geo: merge([upNormals(S.geo(false), 0.55), ...clover]), mat: mat('juicy', { std: true, roughness: 0.92, side: THREE.DoubleSide, sway: 2.0, flutter: 0.003 }) }];   // (round 19: matte: it shone white against the sun)
  }

  // a triangle turned to face along dir
  function triFace(S, a, b, c, dir, ca, cb, cc) {
    const n = new V3().subVectors(b, a).cross(new V3().subVectors(c, a));
    if (n.dot(dir) >= 0) S.tri(a, b, c, ca, cb, cc, PLAIN, PLAIN, PLAIN); else S.tri(a, c, b, ca, cc, cb, PLAIN, PLAIN, PLAIN);
  }

  /* ---------- berries: blueberries with their dusty bloom and a five pointed crown in a little dimple, a glossy
     blackberry and a raspberry built of single drupelets, on a bramble leaflet ---------- */
  function foodBerries() {
    const r = rng(4729), gloss = [], dusty = [], GA = Math.PI * (3 - Math.sqrt(5));
    // the leaflet underneath, lying flat: serrated edge, pale midrib
    const S = soup();
    leafStrip(S, new V3(-0.05, 0.0012, -0.022), new V3(1, 0, 0.42), 0.09, (t) => (0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0.75) + 0.01) * (1 - 0.1 * (Math.floor(t * 18) % 2)), r,
      { seg: 9, lift: 0.04, droop: 0.07, fold: 0.1, vein: 0.1, color: (t, e) => mixc(mixc(L(0x7a9a52), L(0x2c561c), smooth(0, 0.2, e)), L(0x3c6a26), smooth(0.6, 1, e) * 0.4) });
    dusty.push(plainUV(upNormals(S.geo(false), 0.3)));
    // blueberries
    const blue = (x, z, rad, tilt, yaw, onLeaf) => {
      const g = prep(new THREE.SphereGeometry(rad, 10, 9));
      eachVertex(g, (p) => { const k = p.y / rad; if (k > 0.85) p.y -= ((k - 0.85) / 0.15) * rad * 0.3; p.y *= 0.9; });
      smoothNormals(g);
      const o = r() * 9;
      paint(g, (px, py, pz) => {
        const n = fbm(px / rad * 1.4 + o, py / rad * 1.4, pz / rad * 1.4, 2);
        let c = mixc(L(0x46557e), L(0x6c7ca6), smooth(-0.25, 0.4, n));        // the waxy bloom
        c = mixc(c, L(0x161c3c), smooth(0.15, 0.4, -n) * 0.9);                     // rubbed patches, deep blue
        return mixc(c, L(0x2a2036), smooth(0.55, 0.75, py / rad) * 0.75);          // dark round the crown
      });
      const cs = soup();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + 0.3, b0 = a - 0.5, b1 = a + 0.5, y0 = rad * 0.66, rr0 = rad * 0.27;
        const P0 = new V3(Math.cos(b0) * rr0, y0, Math.sin(b0) * rr0), P1 = new V3(Math.cos(b1) * rr0, y0, Math.sin(b1) * rr0);
        const tip = new V3(Math.cos(a) * rad * 0.47, rad * 0.8, Math.sin(a) * rad * 0.47);
        triFace(cs, P0, tip, P1, new V3(0, 1, 0), L(0x3a2c42), L(0x6a6a82), L(0x3a2c42));
      }
      const all = merge([plainUV(g), upNormals(cs.geo(false), 0.5)]);
      all.rotateX(tilt); all.rotateY(yaw); toGround(all); all.translate(x, onLeaf ? 0.0015 : 0, z);
      dusty.push(all);
    };
    // drupelet berries: drupelets set round an ellipsoid core (axis y), the stalk end at -y
    const drupes = (Lh, Rr, n, dr, colTop, colBase, hollow) => {
      const parts = [];
      const core = prep(new THREE.IcosahedronGeometry(1, 1));
      core.scale(Rr * 0.82, Lh * 0.82, Rr * 0.82);
      parts.push(paint(smoothNormals(core), colBase));
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n, yy = 1 - 2 * f * (hollow ? 0.84 : 0.92), q = Math.sqrt(Math.max(0, 1 - yy * yy)), ph = i * GA;
        const dir = new V3(Math.cos(ph) * q, yy, Math.sin(ph) * q), nrm = new V3(dir.x / Rr, dir.y / Lh, dir.z / Rr).normalize();
        const rad = dr * (0.88 + 0.24 * r()), c0 = new V3(dir.x * Rr, dir.y * Lh, dir.z * Rr).addScaledVector(nrm, rad * 0.05);
        const g = prep(new THREE.SphereGeometry(rad, 6, 4));
        g.rotateX(r() * 3); g.rotateY(r() * 3);
        smoothNormals(g);
        const tone = 0.8 + 0.4 * r();
        paint(g, (x, y, z) => mulc(mixc(colBase, colTop, smooth(-0.6, 0.7, (x * nrm.x + y * nrm.y + z * nrm.z) / rad)), tone));
        g.translate(c0.x, c0.y, c0.z);
        parts.push(g);
      }
      const cs = soup();
      if (hollow) {   // the open end where it came off its core
        const m = new V3(0, -Lh * 0.9, 0);
        for (let k = 0; k < 8; k++) {
          const a0 = (k / 8) * TAU, a1 = ((k + 1) / 8) * TAU, rr0 = Rr * 0.5;
          triFace(cs, m, new V3(Math.cos(a0) * rr0, -Lh * 0.8, Math.sin(a0) * rr0), new V3(Math.cos(a1) * rr0, -Lh * 0.8, Math.sin(a1) * rr0), new V3(0, -1, 0), L(0x3a0610), L(0x8a2a34), L(0x8a2a34));
        }
      } else {        // the calyx: five sepals folded back, and the stalk
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU, rr0 = Rr * 0.32, y0 = -Lh * 0.95;
          const P0 = new V3(Math.cos(a - 0.5) * rr0, y0, Math.sin(a - 0.5) * rr0), P1 = new V3(Math.cos(a + 0.5) * rr0, y0, Math.sin(a + 0.5) * rr0);
          const tip = new V3(Math.cos(a) * Rr * 0.75, -Lh * 0.72, Math.sin(a) * Rr * 0.75);
          triFace(cs, P0, P1, tip, new V3(Math.cos(a), -0.6, Math.sin(a)), L(0x4a5a26), L(0x4a5a26), L(0x7a7040));
        }
        parts.push(plainUV(tube([new V3(0, -Lh * 0.9, 0), new V3(0.0008, -Lh * 1.3, 0.0004)], 0.0012, { radial: 4, cap: 'end', color: () => L(0x5a6a2e) })));
      }
      parts.push(cs.geo(false));
      return plainUV(merge(parts));
    };
    const bb = drupes(0.0125, 0.0088, 30, 0.0047, L(0x2c1230), L(0x0a0308), false);
    bb.rotateZ(Math.PI / 2 - 0.15); bb.rotateY(0.5); toGround(bb); bb.translate(0.012, 0.0012, -0.008);
    gloss.push(bb);
    const rb = drupes(0.0106, 0.0094, 27, 0.0047, L(0xc8203a), L(0x6a0618), true);
    rb.rotateZ(-Math.PI / 2 + 0.3); rb.rotateY(-0.6); toGround(rb); rb.translate(-0.024, 0, 0.018);
    gloss.push(rb);
    blue(0.034, 0.02, 0.0075, 0.4, 0.3, false);
    blue(-0.002, 0.03, 0.0072, 1.9, 1.1, false);
    blue(0.04, -0.014, 0.0078, 0.9, 2.2, true);
    blue(0.016, 0.044, 0.007, 1.2, 2.9, false);
    // (a little over life size, so the berries still show from the game camera)
    return [{ geo: merge(gloss).scale(1.35, 1.35, 1.35), mat: mat('fBerryGloss', { std: true, roughness: 0.26 }) }, { geo: merge(dusty).scale(1.35, 1.35, 1.35), mat: mat('fBerryDusty', { std: true, roughness: 0.88, side: FDS }) }];   // (round 19: the leaf and the blueberries' bloom are matte)
  }

  /* ---------- carrots: two pulled carrots lying on the ground with their feathery tops. Fine rings of little scars
     across the root, a green shoulder, a few root hairs ---------- */
  const carrotTex = () => skinTex('fCarrot', 128, 128, (u, v) => {
    const s = v / SKV, ca = Math.cos(u * TAU), sa = Math.sin(u * TAU);
    let c = mixRGB([226, 104, 22], [246, 146, 52], smooth(-0.3, 0.4, fbm(ca * 2, s * 14, sa * 2, 3)));
    c = mulRGB(c, 0.94 + 0.1 * fbm(ca * 6, s * 60, sa * 6, 2));
    c = mixRGB(c, [150, 136, 48], smooth(0.9, 0.97, s) * 0.8);
    return mixRGB(c, [176, 176, 96], smooth(0.97, 1.0, s));
  }, (c, W, H, r) => {
    for (let i = 0; i < 170; i++) {
      const s = 0.04 + r() * 0.86, u = r(), l = 0.05 + r() * 0.22, y = (1 - s * SKV) * H, a = 0.35 + r() * 0.35;
      for (const o of [-1, 0]) {
        c.lineWidth = 0.8 + r() * 0.6;
        c.strokeStyle = `rgba(140,58,14,${a})`; c.beginPath(); c.moveTo((u + o) * W, y); c.lineTo((u + o + l) * W, y + (r() - 0.5)); c.stroke();
        c.strokeStyle = `rgba(255,196,130,${a * 0.5})`; c.beginPath(); c.moveTo((u + o) * W, y - 1.2); c.lineTo((u + o + l) * W, y - 1.2); c.stroke();
      }
    }
  });
  function foodCarrotGeo(r, k) {
    const P = [[0, 0], [0.0014, 0.005], [0.0036, 0.025], [0.0066, 0.055], [0.0096, 0.085], [0.0126, 0.115], [0.015, 0.14], [0.0163, 0.156], [0.0153, 0.165], [0.011, 0.1705], [0.005, 0.1725], [0, 0.173]];
    const bend = (s) => 0.006 * Math.sin(s * Math.PI * 0.9);
    const root = latheF(profPts(P, 16), 12, {
      shape: (p, a, s) => { const q = 1 + 0.07 * fbm(Math.cos(a) * 1.5 + k, s * 9, Math.sin(a) * 1.5, 2); p.x *= q; p.z = p.z * q + bend(s); },
    });
    const parts = [root];
    // root hairs
    for (let i = 0; i < 6; i++) {
      const s = 0.15 + r() * 0.6, y = 0.173 * s * 1.02, a = r() * TAU, rr0 = 0.015 * Math.pow(s * 1.05, 0.9);
      const p0 = new V3(Math.cos(a) * rr0 * 0.95, y, Math.sin(a) * rr0 * 0.95 + bend(s)), d = new V3(Math.cos(a), -0.6, Math.sin(a));
      parts.push(plainUV(tube([p0, p0.clone().addScaledVector(d, 0.006), p0.clone().addScaledVector(d, 0.012).add(new V3(0, -0.004, 0))], 0.00035, { radial: 3, color: () => L(0xe8c090) })));
    }
    const g = merge(parts);
    g.rotateZ(-Math.PI / 2);   // lying along +x, the tip at x = 0
    // the tops: three or four stalks flopping onto the ground, each with pairs of finely cut leaflets
    const S = soup(), base = new V3(0.172, 0, 0), stems = [];
    const nS = 4;
    for (let i = 0; i < nS; i++) {
      const ang = (i - (nS - 1) / 2) * 0.34 + (r() - 0.5) * 0.15, d = new V3(Math.cos(ang), 0, Math.sin(ang)), L0 = 0.15 + r() * 0.05;
      const pts = path([base.clone(), base.clone().addScaledVector(d, 0.035).add(new V3(0, 0.008, 0)), base.clone().addScaledVector(d, L0 * 0.6).add(new V3(0, -0.004, 0)), base.clone().addScaledVector(d, L0).add(new V3(0, -0.0115, 0))], 7);
      stems.push(plainUV(tube(pts, (j, t) => 0.0016 * (1 - 0.45 * t), { radial: 3, color: (t) => mixc(L(0x8aa458), L(0x4a7a2c), t) })));
      for (let q = 0; q < 6; q++) {
        const t = 0.3 + q * 0.13, f = t * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(f)), p = new V3().lerpVectors(pts[j], pts[j + 1], f - j);
        for (const sd of q === 5 ? [0] : [-1, 1]) {
          const la = ang + sd * (0.7 + r() * 0.3), ld = new V3(Math.cos(la), 0, Math.sin(la)), len = 0.038 * (1.25 - t * 0.5);
          leafStrip(S, p, ld, len, (u) => 0.24 * Math.sin(Math.PI * u) * (0.3 + 0.7 * Math.abs(Math.sin(u * Math.PI * 2))), r,
            { seg: 4, lift: 0.18, droop: 0.55, fold: 0.15, color: (u, e) => mixc(L(0x28521a), L(0x4a7c2e), u * 0.4 + e * 0.25) });
        }
      }
    }
    return merge([g, ...stems, plainUV(upNormals(S.geo(false), 0.45))]);
  }
  function foodCarrot() {
    const r = rng(4756);
    const a = foodCarrotGeo(r, 0), b = foodCarrotGeo(r, 1);
    b.scale(0.86, 0.86, 0.86); b.rotateY(-0.42); b.translate(0.012, 0, 0.042);
    a.rotateY(0.12);
    const g = toGround(merge([a, b])), bx = g.boundingBox;
    g.translate(-(bx.min.x + bx.max.x) / 2, 0, -(bx.min.z + bx.max.z) / 2);
    return [{ geo: g, mat: mat('fCarrot', { std: true, roughness: 0.9, side: FDS, map: carrotTex() }) }];   // (round 19: matte, the tops shone white)
  }

  /* ---------- pine cone: an open cone lying on its side. Woody scales on a spiral, spread wide at the base and closing
     toward the tip, each thickening to a grey brown end face (the apophysis) with a dark point (the umbo) ---------- */
  function foodPinecone() {
    const S = soup(), r = rng(4789), H = 0.095, N = 84, GA = Math.PI * (3 - Math.sqrt(5));
    const deep = L(0x2e1a0e), brown = L(0x6a3c1c), tan = L(0xae7a44), under = L(0x4a2a16), grey = L(0x9a8466), umbo = L(0x34261a);
    for (let i = 0; i < N; i++) {
      const f = (i + 0.5) / N, y = H * (0.03 + 0.9 * f), ph = i * GA;
      const env = Math.pow(Math.sin(Math.PI * clamp(0.12 + f * 0.92, 0, 1)), 0.6);
      const Ls = 0.011 + 0.022 * env * (1 - 0.2 * f), w = Ls * 0.66, th = lerp(-0.25, 1.1, Math.pow(f, 1.35)) + (r() - 0.5) * 0.12;
      const rad = new V3(Math.cos(ph), 0, Math.sin(ph)), side = new V3(-Math.sin(ph), 0, Math.cos(ph));
      const d = rad.clone().multiplyScalar(Math.cos(th)).add(new V3(0, Math.sin(th), 0)), n = new V3().crossVectors(side, d).normalize(), dn = n.clone().negate();
      const B = rad.clone().multiplyScalar(0.0055 * (1 - 0.5 * f)).add(new V3(0, y, 0)), tone = 0.82 + 0.36 * r();
      // a woody scale: thin at its base, thickening to a broad end whose face (the apophysis) looks out, with the umbo
      // in its middle. Rows along it (l) across it (e); the upper face cups a little
      const ls = [0, 0.45, 0.88], hw = [0.34, 0.86, 1.0], thick = [0, 0.0015, 0.26 * w];
      const U = (k, e) => B.clone().addScaledVector(d, ls[k] * Ls).addScaledVector(side, e * hw[k] * w * 0.5).addScaledVector(n, 0.1 * w * e * e - 0.06 * Ls * ls[k] * ls[k]);
      const D = (k, e) => U(k, e * 0.92).addScaledVector(n, -thick[k] - 0.0004);
      const cu = (k) => mulc(k === 0 ? deep : k === 1 ? brown : tan, tone), cd = (k) => mulc(k === 2 ? mixc(under, grey, 0.4) : under, tone);
      for (let k = 0; k < 2; k++) for (const [e0, e1] of [[-1, 0], [0, 1]]) {
        triFace(S, U(k, e0), U(k + 1, e0), U(k + 1, e1), n, cu(k), cu(k + 1), cu(k + 1));
        triFace(S, U(k, e0), U(k + 1, e1), U(k, e1), n, cu(k), cu(k + 1), cu(k));
      }
      for (const [e0, e1] of [[-1, 0], [0, 1]]) {
        triFace(S, D(1, e0), D(2, e0), D(2, e1), dn, cd(1), cd(2), cd(2));
        triFace(S, D(1, e0), D(2, e1), D(1, e1), dn, cd(1), cd(2), cd(1));
      }
      for (const e of [-1, 1]) {   // the sides of the thick end
        const sd = side.clone().multiplyScalar(e);
        triFace(S, U(1, e), U(2, e), D(2, e), sd, cu(1), cu(2), cd(2));
        triFace(S, U(1, e), D(2, e), D(1, e), sd, cu(1), cd(2), cd(1));
      }
      // the end face: grey brown, weathered, the umbo standing a little proud in its middle
      const rim = [U(2, -1), U(2, 0), U(2, 1), D(2, 1), D(2, 0), D(2, -1)], um = U(2, 0).lerp(D(2, 0), 0.5).addScaledVector(d, 0.07 * Ls);
      const gc = mulc(grey, tone);
      for (let k = 0; k < 6; k++) triFace(S, um, rim[k], rim[(k + 1) % 6], d, umbo, gc, gc);
    }
    const core = plainUV(tube([new V3(0, -0.012, 0), new V3(0, 0, 0), new V3(0, H * 0.5, 0), new V3(0, H * 0.95, 0)], (i, t) => [0.0028, 0.0058, 0.004, 0.0015][i], { radial: 6, color: (t) => mixc(L(0x4a3420), deep, smooth(0.1, 0.2, t)) }));
    const g = merge([S.geo(false), core]);
    g.rotateZ(Math.PI / 2 - 0.08); g.rotateY(0.4);
    return [{ geo: toGround(g), mat: mat('fPinecone', { std: true, roughness: 0.85, side: FDS }) }];
  }

  /* ---------- acorns: two acorns lying in the leaf litter, one still in its scaly cap, and a loose cap upside down
     showing its pale inside (a little bigger than life, so they read in the game) ---------- */
  const acornTex = () => skinTex('fAcorn', 128, 128, (u, v) => {
    const ca = Math.cos(u * TAU), sa = Math.sin(u * TAU);
    if (v < 0.42) {   // the nut: u around, s from the point (0) to the base under the cap (1)
      const s = v / 0.41;
      let c = mixRGB([160, 104, 46], [110, 64, 28], smooth(-0.15, 0.3, fbm(ca * 4 + 2, s * 0.7, sa * 4, 2)));
      c = mulRGB(c, 0.9 + 0.14 * fbm(ca * 16, s * 5, sa * 16, 2));
      c = mixRGB(c, [206, 180, 122], smooth(0.8, 0.95, s));
      return mixRGB(c, [70, 52, 34], smooth(0.07, 0.0, s));
    }
    // the cap: rows of small overlapping scales, s from the rim (0) to the stalk (1); each scale's free tip points to the rim
    const s = clamp((v - 0.45) / (SKV - 0.45), 0, 1), rf = s * 7, row = Math.floor(rf), cy = rf - row, fu = u * 26 + (row % 2) * 0.5, cx = fract(fu);
    const inside = 1 - (1 - cy) * 0.9 - Math.abs(cx - 0.5) * 1.6;
    let c = mixRGB([78, 64, 46], [132, 114, 86], smooth(-0.1, 0.25, inside + 0.15 * fbm(u * 60, s * 14, 2.2, 2)));
    c = mixRGB(c, [178, 160, 126], smooth(0.55, 0.1, cy) * smooth(0.0, 0.15, inside) * 0.55);
    return mulRGB(c, (0.88 + 0.2 * hash2(Math.floor(fu), row)) * (1 - 0.35 * smooth(0.08, 0.0, s)));
  });
  function foodAcorn() {
    const nutP = [[0, -0.0012], [0.0009, 0.0004], [0.0035, 0.003], [0.0072, 0.0075], [0.0096, 0.013], [0.0105, 0.018], [0.0103, 0.0225], [0.0093, 0.0265], [0.0068, 0.0292], [0.0032, 0.0303], [0, 0.0305]];
    const capO = [[0.0104, 0.0205], [0.0114, 0.0203], [0.012, 0.0222], [0.0123, 0.025], [0.0118, 0.0282], [0.0099, 0.0313], [0.0062, 0.0338], [0.0025, 0.0347], [0, 0.0349]];
    const capI = [[0, 0.0318], [0.0045, 0.0312], [0.0078, 0.029], [0.0098, 0.0255], [0.0104, 0.0205]];
    const nut = (k) => latheF(profPts(nutP, 12), 14, { v0: 0.01, v1: 0.41, shape: (p, a, s) => { const q = k * (1 + 0.03 * Math.cos(a + 1) * Math.sin(s * Math.PI)); p.x *= q; p.z *= q; p.y *= k; } });
    const cap = (stalk) => {
      const o = latheF(profPts(capO, 10), 16, { v0: 0.45, v1: SKV, shape: (p, a) => { const q = 1 + 0.035 * fbm(Math.cos(a) * 4, p.y * 400, Math.sin(a) * 4, 1); p.x *= q; p.z *= q; } });
      const i = latheF(profPts(capI, 6), 16, { v0: PLAIN[1], v1: PLAIN[1], col: (a, s) => mixc(L(0x4a3a28), L(0xb89a6a), smooth(0, 0.4, s)) });
      const parts = [o, i];
      if (stalk) parts.push(plainUV(tube([new V3(0, 0.0345, 0), new V3(0.0004, 0.037, 0), new V3(0.0012, 0.0395, 0.0004)], 0.0013, { radial: 5, cap: 'end', color: () => L(0x5a4630) })));
      return merge(parts);
    };
    const A = merge([nut(1), cap(true)]);
    A.scale(1.25, 1.25, 1.25); A.rotateZ(Math.PI / 2 + 0.1); A.rotateY(0.5); toGround(A); A.translate(-0.014, 0, -0.008);
    const Bn = nut(0.94);
    Bn.scale(1.25, 1.25, 1.25); Bn.rotateZ(-Math.PI / 2 + 0.06); Bn.rotateY(2.3); toGround(Bn); Bn.translate(0.018, 0, 0.018);
    const C = cap(false);
    C.scale(1.25, 1.25, 1.25); C.rotateX(Math.PI - 0.25); C.rotateY(1.2); toGround(C); C.translate(0.034, 0, -0.02);
    return [{ geo: merge([A, Bn, C]), mat: mat('fAcorn', { std: true, roughness: 0.42, map: acornTex() }) }];
  }

  /* ---------- pumpkin: a small pie pumpkin, ten ribs with sharp grooves, streaked and speckled skin, greenish round the
     thick ridged woody stem ---------- */
  const pumpkinTex = () => skinTex('fPumpkin', 256, 128, (u, v) => {
    const s = v / SKV, a = u * TAU, ca = Math.cos(a), sa = Math.sin(a), rib = Math.sqrt(Math.abs(Math.cos(a * 5)));
    const streak = fbm(ca * 12, s * 1.4, sa * 12, 3), fine = fbm(ca * 40, s * 10, sa * 40, 2);
    let c = mixRGB([202, 88, 20], [238, 134, 38], clamp(rib * 0.7 + streak * 0.6, 0, 1));
    c = mixRGB(c, [150, 58, 14], smooth(0.35, 0.0, rib) * 0.6);
    c = mulRGB(c, 0.92 + 0.12 * fine);
    c = mixRGB(c, [168, 140, 60], smooth(0.84, 0.97, s) * 0.55);
    return mixRGB(c, [110, 84, 46], smooth(0.1, 0.0, s) * 0.7);
  }, (c, W, H, r) => {
    for (let i = 0; i < 260; i++) dotAt(c, W, H, r(), (0.08 + r() * 0.8) * SKV, 0.6 + r() * 0.6, 0.6 + r() * 0.6, `rgba(250,200,120,${0.25 + r() * 0.35})`);
    for (let i = 0; i < 5; i++) dotAt(c, W, H, r(), (0.2 + r() * 0.6) * SKV, 2 + r() * 3, 1 + r() * 2, 'rgba(176,150,104,0.55)', r() * 3);
  });
  function foodPumpkin() {
    const P = [[0, 0.011], [0.012, 0.008], [0.03, 0.003], [0.05, 0.002], [0.072, 0.009], [0.092, 0.026], [0.105, 0.05], [0.11, 0.075], [0.106, 0.1], [0.093, 0.121], [0.07, 0.137], [0.045, 0.1445], [0.024, 0.1435], [0.011, 0.137], [0, 0.133]];
    const g = latheF(profPts(P, 16), 40, {
      shape: (p, a, s) => {
        const rib = Math.sqrt(Math.abs(Math.cos(a * 5))), depth = 0.11 * smooth(0.02, 0.2, s) * smooth(0.98, 0.8, s);
        const k = (1 - depth * (1 - rib)) * (1 + 0.03 * Math.sin(a * 2 + 1)) * (1 + 0.02 * fbm(p.x * 30, p.y * 30, p.z * 30, 2));
        p.x *= k; p.z *= k;
        p.y -= 0.006 * (1 - rib) * smooth(0.6, 0.9, s) * smooth(1, 0.9, s);
      },
      col: (a, s) => { const k = (0.8 + 0.2 * Math.sqrt(Math.abs(Math.cos(a * 5)))) * (1 - 0.3 * smooth(0.88, 1, s)); return [k, k, k]; },
    });
    const sp = path([new V3(0, 0.128, 0), new V3(0.002, 0.145, 0.001), new V3(0.007, 0.16, 0.003), new V3(0.016, 0.168, 0.006)], 7);
    const stem = plainUV(tube(sp, (i, t, a) => 0.0105 * (1 - 0.3 * t) * (1 + 0.13 * Math.cos(a * 6)) * (1 + 0.7 * smooth(0.25, 0.0, t)),
      { radial: 12, cap: 'end', capColor: L(0xc0b080), color: (t, a) => mixc(mixc(L(0x56602e), L(0x9a8e5c), smooth(0.1, 0.8, t)), L(0x2e3418), (0.5 - 0.5 * Math.cos(a * 6)) * 0.4) }));
    return [{ geo: merge([g, stem]), mat: mat('fPumpkin', { std: true, roughness: 0.62, map: pumpkinTex() }) }];
  }
  function foodCandy() {
    // a round wrapped candy with twisted wrapper ends, lying on the ground (about 8 cm long)
    const gs = [];
    const body = prep(new THREE.SphereGeometry(0.022, 12, 8));
    body.scale(1.35, 1, 1); body.translate(0, 0.022, 0);
    gs.push(paint(smoothNormals(body), (x, y, z) => (Math.sin((x * 1.0 + y * 0.6) * 260) > 0.2 ? L(0xf2f0ea) : L(0xe8304a))));
    for (const s of [-1, 1]) {
      const fan = prep(new THREE.ConeGeometry(0.018, 0.022, 8, 1, true));
      fan.rotateZ(s * Math.PI / 2); fan.translate(s * 0.036, 0.022, 0);
      const tip = prep(new THREE.CylinderGeometry(0.004, 0.007, 0.01, 6)).rotateZ(Math.PI / 2).translate(s * 0.028, 0.022, 0);
      gs.push(paint(fan, (x, y, z) => mixc(L(0xf04060), L(0xffd040), 0.5 + 0.5 * Math.sin(Math.atan2(z, y - 0.022) * 4))), paint(tip, L(0xe8304a)));
    }
    const g = merge(gs);
    g.scale(1.5, 1.5, 1.5);
    return [{ geo: g, mat: mat('candy', { std: true, roughness: 0.25, side: THREE.DoubleSide }) }];
  }

  const FOODS = { pumpkin: foodPumpkin, candy: foodCandy, apple: foodApple, worm: foodWorm, smallfish: () => foodFish(true), fish: () => foodFish(false), grass: foodGrass, berries: foodBerries, carrot: foodCarrot, pinecone: foodPinecone, acorn: foodAcorn };
  // more foods from later modules (38_food): make() returns parts like the ones above ([{ geo, mat, name }]);
  // o.setup(root) runs on each new food group, o.update(root, t) runs from foodUpdate
  const FOOD_EXT = {};
  function addFood(type, make, o = {}) { FOODS[type] = make; FOOD_EXT[type] = o; delete foodCache[type]; }
  function food(type) {
    const make = FOODS[type];
    if (!make) throw new Error('Env.food: unknown type ' + type);
    if (!foodCache[type]) foodCache[type] = make();
    const root = new THREE.Group();
    root.name = 'food-' + type;
    root.userData.foodType = type;
    for (const p of foodCache[type]) {
      const m = new THREE.Mesh(p.geo, p.mat);
      m.castShadow = true; m.receiveShadow = true;
      if (p.name) m.name = p.name;
      if (p.name === 'tail') { m.position.z = p.z; root.userData.fish.add(m); root.userData.tail = m; continue; }
      root.add(m);
      if (p.name === 'worm') root.userData.worm = m;
      if (p.name === 'fish') root.userData.fish = m;
    }
    root.userData.phase = Math.random() * TAU;
    if (FOOD_EXT[type] && FOOD_EXT[type].setup) FOOD_EXT[type].setup(root);
    return root;
  }
  function foodUpdate(obj, t) {
    const u = obj.userData, ph = u.phase || 0;
    if (u.worm) {
      const w = u.worm;
      w.rotation.z = Math.sin(t * 3.1 + ph) * 0.18;
      w.rotation.x = Math.sin(t * 2.3 + ph * 1.7) * 0.15;
      w.rotation.y = Math.sin(t * 0.7 + ph) * 1.2;
      w.scale.set(1 + Math.sin(t * 4.3 + ph) * 0.06, 1 - Math.sin(t * 4.3 + ph) * 0.06, 1);
    }
    if (u.fish) {
      const f = u.fish, w = Math.sin(t * 8.0 + ph);
      f.rotation.y = w * 0.07;
      f.position.y = Math.sin(t * 1.3 + ph) * 0.01;
      if (u.tail) u.tail.rotation.y = -Math.sin(t * 8.0 + ph - 0.9) * 0.5;
    }
    const ext = FOOD_EXT[u.foodType];
    if (ext && ext.update) ext.update(obj, t);
  }


  /* ============================================================
     Eggs and nests
     ============================================================ */
  let nestGrp = null;
  function nest() {
    if (!nestGrp) {
      const r = rng(7272), gs = [];
      const twig = () => mixc(L(0x5a4430), L(0x8a7454), r());
      // woven rim: a flattened torus plus twigs wound around it
      const rim = prep(new THREE.TorusGeometry(0.17, 0.075, 6, 18));
      rim.rotateX(Math.PI / 2); rim.scale(1, 0.75, 1); rim.translate(0, 0.07, 0);
      eachVertex(rim, (p) => { p.x *= 1 + fbm(p.x * 20, p.y * 20, p.z * 20, 1) * 0.08; p.z *= 1 + fbm(p.z * 20, p.x * 20, 3, 1) * 0.08; });
      gs.push(paint(smoothNormals(rim), (x, y, z) => mixc(L(0x6a5238), L(0x9a8258), fbm(x * 40, y * 40, z * 40, 2) + 0.5)));
      // soft lining in the cup
      const cup = prep(new THREE.SphereGeometry(0.16, 14, 6, 0, TAU, Math.PI * 0.55, Math.PI * 0.45));
      cup.scale(1, 0.5, 1); cup.translate(0, 0.1, 0);
      gs.push(paint(cup, (x, y, z) => mixc(L(0xb89a6a), L(0xd8c49a), fbm(x * 50, 1, z * 50, 2) + 0.5)));
      for (let i = 0; i < 26; i++) {
        const a0 = r() * TAU, span = 0.9 + r() * 1.4, rr = 0.15 + r() * 0.07, y0 = 0.03 + r() * 0.1;
        const pts = [];
        for (let k = 0; k <= 4; k++) { const a = a0 + span * (k / 4); pts.push(new V3(Math.cos(a) * rr, y0 + Math.sin(k * 1.3 + i) * 0.02, Math.sin(a) * rr)); }
        const c = twig();
        gs.push(tube(pts, 0.006 + r() * 0.004, { radial: 3, color: () => c }));
      }
      for (let i = 0; i < 8; i++) {
        const a = r() * TAU, c = twig();
        const p0 = new V3(Math.cos(a) * 0.18, 0.06 + r() * 0.06, Math.sin(a) * 0.18);
        gs.push(tube([p0, p0.clone().add(new V3(Math.cos(a + 0.4) * 0.12, 0.02 + r() * 0.05, Math.sin(a + 0.4) * 0.12))], 0.005, { radial: 3, cap: 'end', color: () => c }));
      }
      const g = merge(gs);
      boxUV(g, 8);
      nestGrp = new THREE.Group();
      nestGrp.name = 'nest';
      nestGrp.add(meshOf(g, mat('nest', { map: TX.straw() })));
      nestGrp.userData = { r: 0.25, eggSpots: [{ x: -0.045, y: 0.07, z: 0.02 }, { x: 0.05, y: 0.07, z: 0.035 }, { x: 0.005, y: 0.07, z: -0.05 }] };
    }
    const g = nestGrp.clone();
    g.userData = JSON.parse(JSON.stringify(nestGrp.userData));
    return g;
  }

  /* egg: about 1 unit tall, two halves split along a zigzag crack line, shared shader draws cracks */
  const EGG_Y = 0.56, EGG_A = 0.045, EGG_TEETH = 9, EGG_COLS = 36;
  const eggR = (y) => { const s = clamp(2 * y - 1, -1, 1); return 0.37 * Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.12 * s); };
  const eggCrackY = (phi) => { const u = phi / TAU * EGG_TEETH; return EGG_Y + EGG_A * (4 * Math.abs(u - Math.floor(u) - 0.5) - 1); };
  let eggGeo = null;
  function buildEggGeo() {
    const half = (lo) => {
      const rows = lo ? 12 : 9, S = soup();
      const grid = [];
      for (let i = 0; i <= rows; i++) {
        const row = [];
        for (let j = 0; j <= EGG_COLS; j++) {
          const phi = (j / EGG_COLS) * TAU, yc = eggCrackY(phi);
          const t = i / rows;
          // denser rows toward the poles for a smooth outline
          const y = lo ? yc * (1 - Math.cos(t * Math.PI / 2)) : yc + (1 - yc) * Math.sin(t * Math.PI / 2);
          const rr = eggR(y);
          row.push(new V3(Math.cos(phi) * rr, y, Math.sin(phi) * rr));
        }
        grid.push(row);
      }
      for (let i = 0; i < rows; i++) for (let j = 0; j < EGG_COLS; j++) {
        const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
        S.quad(a, d, c, b);
      }
      const g = S.geo(true);
      // analytic normals of the egg surface (keeps the seam invisible)
      const P = g.attributes.position.array, N = g.attributes.normal.array;
      for (let k = 0; k < P.length; k += 3) {
        const y = P[k + 1], e = 0.002, dr = (eggR(Math.min(1, y + e)) - eggR(Math.max(0, y - e))) / (2 * e);
        const rr = Math.hypot(P[k], P[k + 2]) || 1e-6;
        const nx = P[k] / rr, nz = P[k + 2] / rr;
        const n = new V3(nx, -dr, nz).normalize();
        if (y < 0.003) n.set(0, -1, 0); if (y > 0.997) n.set(0, 1, 0);
        N[k] = n.x; N[k + 1] = n.y; N[k + 2] = n.z;
      }
      return g;
    };
    return { bottom: half(true), top: half(false) };
  }
  function eggMaterial(colorHex, speckled, speckC) {
    const m = new THREE.MeshStandardMaterial({ color: lcol(colorHex), roughness: 0.42, metalness: 0, side: THREE.DoubleSide, fog: true });
    // speckC: what the speckles multiply the shell color by (gray by default, reddish brown for a chickadee's egg)
    const u = { uCrack: { value: 0 }, uSpeck: { value: speckled ? 1 : 0 }, uSeed: { value: Math.random() * 100 }, uSpeckC: { value: new THREE.Vector3().fromArray(speckC || [0.38, 0.38, 0.38]) } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vEgg;\nvoid main() {\n  vEgg = position;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform float uCrack, uSpeck, uSeed;
uniform vec3 uSpeckC;
varying vec3 vEgg;
float eh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
float en(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(eh(i), eh(i + vec3(1,0,0)), f.x), mix(eh(i + vec3(0,1,0)), eh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(eh(i + vec3(0,0,1)), eh(i + vec3(1,0,1)), f.x), mix(eh(i + vec3(0,1,1)), eh(i + vec3(1,1,1)), f.x), f.y), f.z); }
float eggCrack(vec3 p) {
  if (uCrack <= 0.001) return 0.0;
  float phi = atan(p.z, p.x);
  float u = phi / 6.2831853 * ${EGG_TEETH.toFixed(1)};
  float yc = ${EGG_Y.toFixed(3)} + ${EGG_A.toFixed(3)} * (4.0 * abs(fract(u) - 0.5) - 1.0);
  float da = abs(mod(phi - 1.5708 + 3.14159, 6.28318) - 3.14159);
  float m = smoothstep(0.011, 0.004, abs(p.y - yc)) * step(da, uCrack * 3.3);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    float thr = 0.12 + fk * 0.13;
    float len = clamp((uCrack - thr) * 0.5, 0.0, 0.2);
    if (len <= 0.0) continue;
    float pk = 1.5708 + (fk - 2.5) * 0.62 + sin(fk * 3.7 + uSeed) * 0.15;
    float uk = pk / 6.2831853 * ${EGG_TEETH.toFixed(1)};
    float y0 = ${EGG_Y.toFixed(3)} + ${EGG_A.toFixed(3)} * (4.0 * abs(fract(uk) - 0.5) - 1.0);
    float dir = mod(fk, 2.0) < 0.5 ? 1.0 : -1.0;
    float dy = (p.y - y0) * dir;
    if (dy < 0.0 || dy > len) continue;
    float wig = sin(dy * 55.0 + fk * 2.0) * 0.06 + dy * 0.8 * (mod(fk, 3.0) - 1.0);
    float dphi = abs(mod(phi - (pk + wig) + 3.14159, 6.28318) - 3.14159);
    m = max(m, smoothstep(0.03, 0.012, dphi) * (1.0 - smoothstep(len * 0.7, len, dy)));
  }
  return m;
}
void main() {`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.86, 0.84, 0.78);
    else {
      float sp = en(vEgg * 46.0 + uSeed) * 0.7 + en(vEgg * 110.0 - uSeed) * 0.3;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uSpeckC, uSpeck * smoothstep(0.62, 0.7, sp));
      diffuseColor.rgb *= 0.94 + 0.06 * en(vEgg * 9.0 + uSeed);
    }
    float ck = eggCrack(vEgg);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.06, 0.05), ck * 0.9);
  }`);
    };
    m.customProgramCacheKey = () => 'env-egg';
    return { m, u };
  }
  function egg(colorHex = 0xf4efe2, speckled = false, speckC = null) {
    if (!eggGeo) eggGeo = buildEggGeo();
    const { m, u } = eggMaterial(colorHex, speckled, speckC);
    const grp = new THREE.Group();
    grp.name = 'egg';
    const bottom = new THREE.Mesh(eggGeo.bottom, m);
    const topPivot = new THREE.Group();
    topPivot.position.set(0, EGG_Y, 0);
    const topMesh = new THREE.Mesh(eggGeo.top, m);
    topMesh.position.set(0, -EGG_Y, 0);
    topPivot.add(topMesh);
    for (const mm of [bottom, topMesh]) { mm.castShadow = true; mm.receiveShadow = true; }
    grp.add(bottom, topPivot);
    grp.userData = {
      top: topPivot, bottom, topMesh, material: m, crack: 0,
      setCrack(v) { u.uCrack.value = clamp(+v || 0, 0, 1); grp.userData.crack = u.uCrack.value; },
    };
    return grp;
  }

  /* ============================================================
     Doors that open. A group with doors has userData.doors = [{ name, kind, open, closed, obj }]:
     'swing' sets obj.rotation.y = closed + open * t (positive opens away from someone coming in from +Z),
     'slide' sets obj.position.x = closed + open * t (meters).
     Cached source groups keep plain data only; every clone looks its door objects up by name.
     ============================================================ */
  const doorRec = (name, kind, open, closed = 0) => ({ name, kind, open, closed });
  function resolveDoors(g) {
    const ds = g.userData && g.userData.doors;
    if (Array.isArray(ds)) g.userData.doors = ds.map((d) => Object.assign({}, d, { obj: g.getObjectByName(d.name) || null }));
    return g;
  }
  // t: 0 closed .. 1 open (no easing); which: only that door index
  function setDoors(group, t, which) {
    const ds = group && group.userData && group.userData.doors;
    if (!Array.isArray(ds)) return;
    t = clamp(+t || 0, 0, 1);
    for (let i = 0; i < ds.length; i++) {
      if (which != null && i !== which) continue;
      const d = ds[i], o = d && d.obj;
      if (!o) continue;
      if (d.kind === 'slide') o.position.x = (d.closed || 0) + d.open * t;
      else o.rotation.y = (d.closed || 0) + d.open * t;
    }
  }
  const cachedDoors = (key, build) => resolveDoors(cachedGroup(key, build));
  // a named pivot group for a door (hinge or slide origin)
  function pivot(name, x, y, z, ry = 0) {
    const p = new THREE.Group();
    p.name = name; p.position.set(x, y, z); p.rotation.y = ry;
    return p;
  }

  /* ---------- shared bits: textures, materials, small geometry helpers ---------- */
  // chain link (alpha): diagonal wires, 2 x 2 diamonds per tile
  TX.chain = () => canvasTex('chain', 64, 64, (c) => {
    c.clearRect(0, 0, 64, 64);
    c.lineWidth = 4.5;
    for (let k = -2; k <= 2; k++) {
      c.strokeStyle = gray(0.95); c.beginPath(); c.moveTo(k * 32 - 4, -4); c.lineTo(k * 32 + 68, 68); c.stroke();
      c.strokeStyle = gray(0.8); c.beginPath(); c.moveTo(k * 32 - 4, 68); c.lineTo(k * 32 + 68, -4); c.stroke();
    }
  });
  // chicken wire (alpha): pointy hexagons, twisted (thicker) vertical pairs
  TX.hexwire = () => canvasTex('hexwire', 64, 64, (c) => {
    c.clearRect(0, 0, 64, 64);
    c.strokeStyle = gray(0.92); c.lineJoin = 'round';
    const hh = 64 / 3;
    for (let row = -1; row <= 4; row++) for (let col = -1; col <= 4; col++) {
      const cx = col * 16 + (row % 2 ? 8 : 0), cy = row * 16;
      c.lineWidth = 2.6; c.beginPath(); c.moveTo(cx - 8, cy - hh / 4); c.lineTo(cx, cy - hh / 2); c.lineTo(cx + 8, cy - hh / 4); c.stroke();
      c.lineWidth = 3.6; c.beginPath(); c.moveTo(cx - 8, cy - hh / 4); c.lineTo(cx - 8, cy + hh / 4); c.stroke();
    }
  });
  // glass: faint everywhere, a few soft diagonal reflection streaks
  TX.glass = () => canvasTex('glassStreak', 128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.13)'; c.fillRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2); c.rotate(-0.7);
    for (const [x, wd, a] of [[-40, 18, 0.34], [-16, 6, 0.24], [24, 30, 0.16]]) {
      const g = c.createLinearGradient(x, 0, x + wd, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(x, -h, wd, h * 2);
    }
    c.restore();
  }, { clamp: true });
  // galvanized steel: mottled crystal spangle
  TX.galv = () => canvasTex('galv', 128, 128, (c, w, h, r) => {
    c.fillStyle = gray(0.84); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      const x = r() * w, y = r() * h, s = 5 + r() * 14, n = 5 + Math.floor(r() * 3), rot = r() * TAU;
      c.fillStyle = gray(0.72 + r() * 0.28, 0.55);
      wrapDraw(w, h, x, y, s + 2, (X, Y) => {
        c.beginPath();
        for (let k = 0; k < n; k++) { const a = rot + (k / n) * TAU, rr = s * (0.6 + 0.1 * (k % 4)); if (k) c.lineTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr); else c.moveTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr); }
        c.closePath(); c.fill();
      });
    }
    for (let i = 0; i < 400; i++) { c.fillStyle = gray(0.6 + r() * 0.4, 0.3); c.fillRect(r() * w, r() * h, 1, 1); }
  });
  const CHAIN_UV = 1 / 0.16;
  const chainMat = () => mat('chainLink', { map: TX.chain(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xd4d8dc, std: true, metalness: 0.45, roughness: 0.4 });
  const hexMat = () => mat('chickenWire', { map: TX.hexwire(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xd0d4d8, std: true, metalness: 0.35, roughness: 0.45 });
  const wireMat = () => mat('wire', { map: TX.wire(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xc8ccd0, std: true, metalness: 0.5, roughness: 0.4 });
  const galvMat = () => mat('galv', { map: TX.galv(), std: true, roughness: 0.42, metalness: 0.35 });
  const waterMat = () => mat('stillWater', { std: true, roughness: 0.06, metalness: 0.1 });
  const glowMat = () => mat('bulbGlow', { basic: true });
  const metalMat = () => mat('metal', { std: true, roughness: 0.35, metalness: 0.6 });
  const darkMat = () => mat('plainStd', { std: true, roughness: 0.7 });
  const ceramicMat = () => mat('ceramic', { std: true, roughness: 0.35 });
  function glassMat() {
    if (!matCache.glassPane) matCache.glassPane = new THREE.MeshStandardMaterial({ map: TX.glass(), color: lcol(0xe6f2f0), transparent: true, depthWrite: false, roughness: 0.05, metalness: 0, side: THREE.DoubleSide });
    return matCache.glassPane;
  }
  // depth material that draws nothing: glass casts no shadow even when the game turns castShadow on
  function noShadowDepth() {
    if (!matCache.noShadowDepth) {
      const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'void main() {\n  discard;'); };
      m.customProgramCacheKey = () => 'env-noshadow';
      matCache.noShadowDepth = m;
    }
    return matCache.noShadowDepth;
  }
  function glassMesh(geo) {
    const m = meshOf(geo, glassMat(), false, false);
    m.customDepthMaterial = noShadowDepth();
    m.renderOrder = 2;
    return m;
  }
  // quad with its front face turned toward n (per vertex colors)
  function quadTo(S, a, b, c, d, n, ca, cb = ca, cc = cb, cd = cc) {
    const f = new V3().subVectors(b, a).cross(new V3().subVectors(c, a));
    if (f.dot(n) >= 0) S.quad(a, b, c, d, ca, cb, cc, cd);
    else S.quad(a, d, c, b, ca, cd, cc, cb);
  }
  // round pipe from a to b
  function pipeGeo(ax, ay, az, bx, by, bz, rad = 0.02, col = [1, 1, 1], radial = 6) {
    const a = new V3(ax, ay, az), b = new V3(bx, by, bz), len = Math.max(1e-4, a.distanceTo(b));
    const g = prep(new THREE.CylinderGeometry(rad, rad, len, radial, 1));
    g.applyMatrix4(mat4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()), new V3(1, 1, 1)));
    return paint(g, col);
  }
  // vertical panel between two floor points, uv 0..1 (wire, chain link, glass)
  function vPanel(ax, az, bx, bz, y0, y1, col = [1, 1, 1]) {
    const len = Math.hypot(bx - ax, bz - az), g = prep(new THREE.PlaneGeometry(len, y1 - y0));
    g.rotateY(-Math.atan2(bz - az, bx - ax));
    g.translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2);
    return paint(g, col);
  }
  // lumpy straw bedding over a floor rectangle (thin at the edges)
  function strawBed(x0, x1, z0, z1, seed, hgt = 0.05) {
    const S = soup(), xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1), off = seed * 1.7;
    const nx = Math.max(3, Math.round((xb - xa) / 0.35)), nz = Math.max(3, Math.round((zb - za) / 0.35)), up = new V3(0, 1, 0);
    const P = (i, j) => {
      const x = lerp(xa, xb, i / nx), z = lerp(za, zb, j / nz), e = Math.min(i, nx - i, j, nz - j) === 0 ? 0.2 : 1;
      return new V3(x, 0.008 + hgt * e * (0.55 + 0.45 * fbm(x * 1.7 + off, 0, z * 1.7, 2)), z);
    };
    const col = (p) => mixc(L(0xa88a4a), L(0xe0c47a), clamp(0.5 + fbm(p.x * 3 + off, 1, p.z * 3, 2) * 1.2, 0, 1));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      quadTo(S, a, b, c, d, up, col(a), col(b), col(c), col(d));
    }
    return boxUV(S.geo(true), 1.4);
  }
  // loose hay scattered on the ground: an irregular low patch around (cx, cz)
  function strawPatch(cx, cz, rad, seed) {
    const S = soup(), rings = 3, seg = 14, up = new V3(0, 1, 0);
    const P = (k, i) => {
      const a = (i / seg) * TAU, t = k / rings, e = rad * (0.6 + 0.55 * fbm(Math.cos(a) * 1.4 + seed, Math.sin(a) * 1.4, seed, 2)) * t;
      const x = cx + Math.cos(a) * e * 1.3, z = cz + Math.sin(a) * e;
      return new V3(x, 0.004 + (1 - t) * 0.04 * (0.5 + 0.5 * fbm(x * 9 + seed, 0, z * 9, 2)) + (k === rings ? 0 : 0.006), z);
    };
    for (let k = 0; k < rings; k++) for (let i = 0; i < seg; i++) {
      const a = P(k, i), b = P(k + 1, i), c = P(k + 1, i + 1), d = P(k, i + 1);
      if (k === 0) quadTo(S, a, b, c, c, up); else quadTo(S, a, b, c, d, up);
    }
    return S.geo(true);
  }
  // small leafy plant (no pot) at (x, y, z)
  function tuftGeo(x, y, z, size, r, leafC, n = 7, o = {}) {
    const S = soup();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 0.6;
      leafStrip(S, new V3(x, y, z), new V3(Math.cos(a), 0, Math.sin(a)), (0.6 + r() * 0.5) * size, (t) => Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI), 0.7) * (o.wide || 0.2), r, {
        seg: 4, lift: o.lift == null ? 1.7 : o.lift, droop: o.droop == null ? 2.4 : o.droop, fold: 0.3,
        color: (t, e) => (e === 0 ? mixc(mulc(leafC, 0.55), leafC, 0.4 + t * 0.6) : mixc(leafC, mulc(leafC, 0.65), e === 1 ? 0.6 : 0.2)),
      });
    }
    return upNormals(S.geo(false), 0.35);
  }

  /* dim hallway behind an exterior door, seen through the doorway: floor, side walls, ceiling and back facing inward
     (no front), darker deeper in, an inner doorway and a runner. Uses the 'glow' attribute: warm at night (windowGlow). */
  function hallGeo(x0, x1, y0, y1, zf, depth, o = {}) {
    const S = soup(), zb = zf - depth, P = (x, y, z) => new V3(x, y, z);
    const wc = L(o.wall || 0x3a2c22), fc = L(o.floor || 0x4e3a28), cc = mulc(wc, 0.7), bc = mulc(wc, 0.62), dk = (c) => mulc(c, 0.45);
    // floor sits a hair above y0 so it never fights with a foundation top at the same height
    const yf = y0 + 0.006;
    quadTo(S, P(x0, yf, zf), P(x1, yf, zf), P(x1, yf, zb), P(x0, yf, zb), new V3(0, 1, 0), fc, fc, dk(fc), dk(fc));
    quadTo(S, P(x0, y1, zf), P(x1, y1, zf), P(x1, y1, zb), P(x0, y1, zb), new V3(0, -1, 0), cc, cc, dk(cc), dk(cc));
    quadTo(S, P(x0, y0, zf), P(x0, y1, zf), P(x0, y1, zb), P(x0, y0, zb), new V3(1, 0, 0), wc, wc, dk(wc), dk(wc));
    quadTo(S, P(x1, y0, zf), P(x1, y1, zf), P(x1, y1, zb), P(x1, y0, zb), new V3(-1, 0, 0), wc, wc, dk(wc), dk(wc));
    quadTo(S, P(x0, y0, zb), P(x1, y0, zb), P(x1, y1, zb), P(x0, y1, zb), new V3(0, 0, 1), dk(bc));
    const xm = (x0 + x1) / 2;
    if (o.inner !== false) {
      const iw = Math.min(0.85, (x1 - x0) * 0.5) / 2, ih = Math.min(2.0, (y1 - y0) * 0.9);
      quadTo(S, P(xm - iw, y0, zb + 0.01), P(xm + iw, y0, zb + 0.01), P(xm + iw, y0 + ih, zb + 0.01), P(xm - iw, y0 + ih, zb + 0.01), new V3(0, 0, 1), L(0x0e0a08));
    }
    if (o.rug !== false) {
      const rc = L(o.rug || 0x5a2a20), rw = Math.min(0.32, (x1 - x0) * 0.3);
      quadTo(S, P(xm - rw, yf + 0.005, zf - 0.08), P(xm + rw, yf + 0.005, zf - 0.08), P(xm + rw, yf + 0.005, zb + 0.15), P(xm - rw, yf + 0.005, zb + 0.15), new V3(0, 1, 0), rc, rc, dk(rc), dk(rc));
    }
    if (o.extra) o.extra(S, P, zb);
    const g = S.geo(false);
    const p = g.attributes.position.array, n = p.length / 3, gl = new Float32Array(n), g0 = o.glow == null ? 0.8 : o.glow;
    for (let i = 0; i < n; i++) gl[i] = g0 * (1 - 0.6 * clamp((zf - p[i * 3 + 2]) / depth, 0, 1));
    g.setAttribute('glow', new THREE.BufferAttribute(gl, 1));
    return g;
  }
  // wedge ramp along +z: flat landing of length land at height h from z0, then a slope of length len down to the ground
  function rampGeo(w, h, z0, land, len) {
    const S = soup(), x0 = -w / 2, x1 = w / 2, z1 = z0 + land, z2 = z1 + len, yb = -0.35, c = [1, 1, 1], P = (x, y, z) => new V3(x, y, z);
    quadTo(S, P(x0, h, z0), P(x1, h, z0), P(x1, h, z1), P(x0, h, z1), new V3(0, 1, 0), c);
    quadTo(S, P(x0, h, z1), P(x1, h, z1), P(x1, -0.04, z2), P(x0, -0.04, z2), new V3(0, len, h).normalize(), c);
    const side = [[z0, yb], [z0, h], [z1, h], [z2, -0.04], [z2, yb]];
    return merge([S.geo(false), polyX(side, x0, -1, c), polyX(side, x1, 1, c)]);
  }
  /* one sliding barn door leaf, lw x lh, base at y = 0, centered on x. Frame, mid rail and an X in each half on the
     face side (face 1 = +z, -1 = -z), handle at handleX, hanger straps and rollers above the top edge. */
  function barnLeaf(lw, lh, boardC, trimC, face, handleX) {
    const boards = boxG(lw, lh, 0.07, 0, lh / 2, 0, boardC, 0.5);
    const t = [], fz = face * 0.06, m = 0.17;
    t.push(boxG(lw, m, 0.05, 0, lh - m / 2, fz, trimC), boxG(lw, m, 0.05, 0, m / 2, fz, trimC), boxG(lw - 2 * m, 0.14, 0.05, 0, lh / 2, fz, trimC));
    for (const s of [-1, 1]) t.push(boxG(m, lh, 0.05, s * (lw / 2 - m / 2), lh / 2, fz, trimC));
    for (const half of [0, 1]) {
      const yb = half ? lh / 2 + 0.07 : m, yt = half ? lh - m : lh / 2 - 0.07, iw = lw - 2 * m, ih = yt - yb;
      const len = Math.hypot(iw, ih) - 0.05, ang = Math.atan2(ih, iw);
      for (const k of [-1, 1]) {
        const g = prep(new THREE.BoxGeometry(len, 0.13, 0.04));
        g.rotateZ(ang * k); g.translate(0, (yb + yt) / 2, face * 0.055);
        t.push(paint(g, trimC));
      }
    }
    const d = [], dk = L(0x26241f);
    d.push(boxG(0.045, 0.45, 0.05, handleX, lh * 0.45, face * 0.1, dk));
    for (const s of [-1, 1]) {
      d.push(boxG(0.08, 0.32, 0.02, s * lw * 0.3, lh + 0.1, face * 0.045, dk));
      d.push(paint(prep(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8)).rotateX(Math.PI / 2).translate(s * lw * 0.3, lh + 0.24, 0), dk));
    }
    return { boards, trim: merge(t), dark: merge(d) };
  }

  /* ============================================================
     Barn interior: open-top room (no ceiling), big doors on the +Z wall, a center aisle along z,
     two horse stalls on each side, hay, tack, feed, lanterns, a loft ledge and a chicken corner
     ============================================================ */
  let barnInGrp = null;
  function buildBarnInterior() {
    const W = 9.6, D = 13.6, H = 4.4, T = 0.2, hw = W / 2, hd = D / 2, dw = 3.6, dh = 3.4, AX = 1.6;
    const r = rng(9191);
    const B = { wall: [], wood: [], straw: [], soil: [], metal: [], dark: [], glass: [], lamp: [], fabric: [], ceramic: [], galv: [], water: [], twine: [] };
    const plank = L(0x8a7660), plankDk = L(0x5a4838), beamC = L(0x6a5642), trimW = L(0xd8d2c4), iron = L(0x2a2826);
    const weather = (x, y, z) => mulc(mixc(plankDk, plank, clamp(0.55 + fbm(x * 0.7, y * 1.8, z * 0.7, 2) * 0.9, 0, 1)), 0.75 + 0.25 * smooth(0, 1.4, y));
    const wbox = (w, h, d, x, y, z) => boxUV(paint(prep(new THREE.BoxGeometry(w, h, d)).translate(x, y, z), weather), 0.5);
    const barnB = mat('barnBoards', { map: TX.boards() }), woodM = mat('fenceWood', { map: TX.wood() });
    const colliders = [], doors = [], doorObjs = [], stalls = [];
    // walls (boxes outside the room), dirt floor
    B.wall.push(wbox(W + T * 2, H, T, 0, H / 2, -hd - T / 2), wbox(T, H, D, -hw - T / 2, H / 2, 0), wbox(T, H, D, hw + T / 2, H / 2, 0));
    B.wall.push(wbox(hw - dw / 2 + T, H, T, -(hw + T + dw / 2) / 2, H / 2, hd + T / 2), wbox(hw - dw / 2 + T, H, T, (hw + T + dw / 2) / 2, H / 2, hd + T / 2));
    B.wall.push(wbox(dw, H - dh, T, 0, dh + (H - dh) / 2, hd + T / 2));
    B.soil.push(boxUV(paint(prep(new THREE.BoxGeometry(W + T * 2, 0.1, D + T * 2)).translate(0, -0.05, 0), (x, y, z) => mixc(L(0x6a5440), L(0x9a8262), clamp(0.5 + fbm(x * 0.8, 0, z * 0.8, 3) * 1.2 - (Math.abs(x) < AX ? 0 : 0.12), 0, 1))), 0.8));
    colliders.push(
      { box: true, x: 0, z: -hd - T / 2, hw: hw + T, hd: T / 2 + 0.05 }, { box: true, x: -hw - T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: hw + T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: -(hw + T + dw / 2) / 2, z: hd + T / 2, hw: (hw + T - dw / 2) / 2, hd: T / 2 + 0.05 },
      { box: true, x: (hw + T + dw / 2) / 2, z: hd + T / 2, hw: (hw + T - dw / 2) / 2, hd: T / 2 + 0.05 },
    );
    // timber frame: wall posts, girts, top plates, door posts and header, tie beams on the aisle posts, knee braces
    const PZ = [-4.0, -0.8, 2.4];
    const post = (x, z, s = 0.2, h = H) => B.wood.push(boxG(s, h, s, x, h / 2, z, beamC, 1.2));
    for (const z of [...PZ, -hd + 0.1, hd - 0.1]) for (const sx of [-1, 1]) post(sx * (hw - 0.1), z);
    for (const sx of [-1, 1]) { post(sx * (dw / 2 + 0.12), hd - 0.11, 0.22); post(sx * AX, -hd + 0.1); }
    B.wood.push(boxG(dw + 0.7, 0.3, 0.22, 0, dh + 0.15, hd - 0.11, beamC, 1.2));
    B.wood.push(boxG(W, 0.2, 0.2, 0, H - 0.1, -hd + 0.1, beamC, 1.2));
    for (const sx of [-1, 1]) {
      B.wood.push(boxG(0.2, 0.2, D, sx * (hw - 0.1), H - 0.1, 0, beamC, 1.2));
      for (const y of [1.7, 3.0]) B.wood.push(boxG(0.08, 0.14, D, sx * (hw - 0.04), y, 0, beamC, 1.2));
    }
    for (const z of PZ) {
      B.wood.push(boxG(W, 0.24, 0.2, 0, H - 0.32, z, beamC, 1.2));
      for (const sx of [-1, 1]) {
        post(sx * AX, z, 0.18);
        for (const [ax, bx] of [[AX, AX - 0.8], [AX, AX + 0.8], [hw - 0.2, hw - 1.0]]) B.wood.push(boxUV(beam(sx * ax, H - 1.25, sx * bx, H - 0.44, z, 0.12, 0.12, beamC), 1.2));
      }
    }
    // daylight beyond the big doors
    const outP = prep(new THREE.PlaneGeometry(dw, dh, 1, 6)).rotateY(Math.PI).translate(0, dh / 2, hd + T + 0.32);
    B.glass.push(setGlow(paint(outP, (x, y) => (y > 1.0 ? mixc(L(0x8aa4b4), L(0x5a7ca0), smooth(1.0, dh, y)) : mixc(L(0x3a5a2a), L(0x6a8a4a), smooth(0, 1.0, y)))), 0.35));
    // the big doors: two leaves on the outside of the front wall, sliding apart behind it
    const leafW = dw / 2 + 0.06, leafH = dh + 0.08;
    for (const side of [-1, 1]) {
      const lf = barnLeaf(leafW, leafH, mulc(plank, 0.95), mulc(plank, 0.78), -1, -side * (leafW / 2 - 0.12));
      const pv = pivot(side < 0 ? 'barnDoorL' : 'barnDoorR', side * leafW / 2, 0, hd + T + 0.1);
      pv.add(meshOf(lf.boards, barnB), meshOf(lf.trim, woodM), meshOf(lf.dark, darkMat()));
      doorObjs.push(pv);
      doors.push(doorRec(pv.name, 'slide', side * (leafW + 0.08), pv.position.x));
    }
    // ----- stalls: plank kick wall, two rails, a door each that swings into the stall -----
    const KICK = 0.62, RAIL = [[0.86, 1.0], [1.2, 1.34]], SZ = [[-0.8, 2.4], [-4.0, -0.8]];
    const stallWall = (ax, az, bx, bz) => {
      const alongX = Math.abs(bz - az) < 1e-3, len = alongX ? Math.abs(bx - ax) : Math.abs(bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
      B.wall.push(alongX ? wbox(len, KICK, 0.06, cx, KICK / 2, cz) : wbox(0.06, KICK, len, cx, KICK / 2, cz));
      for (const [y0, y1] of RAIL) B.wood.push(alongX ? boxG(len, y1 - y0, 0.06, cx, (y0 + y1) / 2, cz, plank, 1.2) : boxG(0.06, y1 - y0, len, cx, (y0 + y1) / 2, cz, plank, 1.2));
    };
    // stall door, hinge at local x = 0, panel along +x (rotated to run along z)
    const sdW = 1.22, sdT = [];
    const sdBoards = boxUV(paint(prep(new THREE.BoxGeometry(sdW, KICK - 0.05, 0.05)).translate(0.04 + sdW / 2, 0.05 + (KICK - 0.05) / 2, 0), (x) => mulc(plank, 0.88 + 0.08 * Math.sin(x * 7))), 0.5);
    for (const [y0, y1] of RAIL) sdT.push(boxG(sdW, y1 - y0, 0.05, 0.04 + sdW / 2, (y0 + y1) / 2, 0, plank, 1.2));
    for (const x of [0.075, sdW + 0.005]) sdT.push(boxG(0.07, RAIL[1][1] - 0.05, 0.06, x, 0.05 + (RAIL[1][1] - 0.05) / 2, 0, mulc(plank, 0.85), 1.2));
    const kb = Math.hypot(sdW - 0.18, KICK - 0.22), ka = Math.atan2(KICK - 0.22, sdW - 0.18);
    for (const fz of [-0.04, 0.04]) sdT.push(paint(prep(new THREE.BoxGeometry(kb, 0.1, 0.03)).rotateZ(ka).translate(0.04 + sdW / 2, 0.05 + (KICK - 0.05) / 2, fz), mulc(plank, 0.78)));
    for (const fz of [-1, 1]) sdT.push(boxG(0.16, 0.04, 0.02, sdW - 0.05, 1.1, fz * 0.04, iron), boxG(0.22, 0.05, 0.02, 0.13, 0.3, fz * 0.035, iron), boxG(0.22, 0.05, 0.02, 0.13, 1.1, fz * 0.035, iron));
    const sdTrim = boxUV(merge(sdT), 1.2);
    let si = 0;
    for (const s of [1, -1]) for (const [za, zb] of SZ) {
      const zc = (za + zb) / 2, x = s * AX, d0 = zc - 0.65, d1 = zc + 0.65;
      stallWall(x, za, x, d0); stallWall(x, d1, x, zb);
      for (const z of [d0, d1]) B.wood.push(boxG(0.1, 1.45, 0.1, x, 0.725, z, beamC, 1.2));
      colliders.push({ box: true, x, z: (za + d0) / 2, hw: 0.07, hd: (d0 - za) / 2 }, { box: true, x, z: (d1 + zb) / 2, hw: 0.07, hd: (zb - d1) / 2 });
      B.straw.push(strawBed(s * (AX + 0.05), s * (hw - 0.06), za + 0.05, zb - 0.05, 900 + si));
      const pv = pivot('stallDoor' + si, x, 0, d0, -Math.PI / 2);
      pv.add(meshOf(sdBoards, barnB), meshOf(sdTrim, woodM));
      doorObjs.push(pv);
      const rd = (v) => Math.round(v * 1000) / 1000;
      stalls.push({ x: rd(s * (AX + hw) / 2), z: rd(zc), w: rd(hw - AX), d: rd(zb - za), yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2, door: doors.length, entry: { x: rd(s * (AX - 0.7)), z: rd(zc) } });
      doors.push(doorRec(pv.name, 'swing', s > 0 ? 1.45 : -1.45, -Math.PI / 2));
      si++;
    }
    for (const s of [1, -1]) for (const z of PZ) {
      stallWall(s * AX, z, s * (hw - 0.02), z);
      colliders.push({ box: true, x: s * (AX + hw) / 2, z, hw: (hw - AX) / 2, hd: 0.07 });
    }
    // straw nest (pet bed) and a rubber feed pan in the front right stall
    const pet = { x: 3.5, z: 1.5 }, bowl = { x: 2.3, z: -0.4 };
    const nest = prep(new THREE.TorusGeometry(0.42, 0.15, 6, 14));
    nest.rotateX(Math.PI / 2); nest.scale(1, 0.55, 1); nest.translate(pet.x, 0.075, pet.z);
    eachVertex(nest, (p) => { p.y += fbm(p.x * 6, p.y * 6, p.z * 6, 2) * 0.03; });
    smoothNormals(nest);
    B.straw.push(boxUV(paint(nest, (x, y, z) => mixc(L(0xb8964e), L(0xeacc86), clamp(0.5 + fbm(x * 5, y * 5, z * 5, 2), 0, 1))), 1.6));
    B.straw.push(boxUV(paint(prep(new THREE.CircleGeometry(0.4, 12)).rotateX(-Math.PI / 2).translate(pet.x, 0.07, pet.z), L(0xd2b26a)), 1.6));
    B.dark.push(lathe([[0, 0], [0.2, 0], [0.24, 0.075], [0.26, 0.08], [0.25, 0.085], [0.215, 0.022], [0, 0.022]], 16, L(0x262626)).translate(bowl.x, 0, bowl.z));
    // water trough in the front right corner
    const water = { x: 3.6, z: 3.15 }, tp = troughParts(1.8);
    B.galv.push(tp.galv.translate(water.x, 0, water.z)); B.water.push(tp.water.translate(water.x, 0, water.z));
    colliders.push({ box: true, x: water.x, z: water.z, hw: 0.93, hd: 0.34 });
    // saddle on a wall rack, blanket under it, stirrups, and two bridles on pegs (right wall)
    const sz0 = 4.65, sy = 1.15, sx = hw - 0.42;
    B.wood.push(boxG(0.7, 0.1, 0.1, hw - 0.35, sy, sz0, beamC, 1.2), boxUV(beam(hw - 0.02, sy - 0.5, hw - 0.52, sy - 0.04, sz0, 0.08, 0.08, beamC), 1.2));
    const blanket = prep(new THREE.BoxGeometry(0.74, 0.025, 0.66, 6, 1, 6));
    eachVertex(blanket, (p) => { const v = p.z / 0.33; p.y -= v * v * 0.28; });
    paintTris(blanket, (x) => (Math.floor((x + 1) * 9) % 3 === 0 ? L(0xc8463a) : L(0x2e4a72)));
    B.fabric.push(smoothNormals(blanket).translate(sx, sy + 0.07, sz0));
    const sad = prep(new THREE.BoxGeometry(0.6, 0.08, 0.5, 8, 1, 6));
    eachVertex(sad, (p) => { const u = p.x / 0.3, v = p.z / 0.25; p.y += -v * v * 0.2 + Math.pow(Math.abs(u), 3) * 0.06 + (u > 0.55 ? (u - 0.55) * 0.3 : 0); p.z *= 1 - 0.18 * (1 - Math.abs(u)); });
    smoothNormals(sad);
    B.ceramic.push(paint(sad, (x, y) => mixc(L(0x5a3014), L(0x9a5a2a), clamp(0.4 + y * 4, 0, 1))).translate(sx, sy + 0.13, sz0));
    B.ceramic.push(pipeGeo(sx - 0.25, sy + 0.18, sz0, sx - 0.25, sy + 0.3, sz0, 0.025, L(0x6a3a1a), 8), paint(prep(new THREE.CylinderGeometry(0.05, 0.04, 0.025, 10)).translate(sx - 0.25, sy + 0.31, sz0), L(0x6a3a1a)));
    for (const s of [-1, 1]) {
      B.ceramic.push(boxG(0.05, 0.42, 0.012, sx + 0.02, sy - 0.2, sz0 + s * 0.29, L(0x5a3014)));
      const st = prep(new THREE.TorusGeometry(0.06, 0.012, 4, 10)); st.translate(sx + 0.02, sy - 0.45, sz0 + s * 0.29);
      B.metal.push(paint(st, L(0xa8a8a0)));
    }
    for (const [pz, lc] of [[5.35, L(0x6a3a1a)], [5.85, L(0xb8322a)]]) {
      B.wood.push(boxG(0.18, 0.04, 0.04, hw - 0.09, 1.55, pz, beamC));
      const loop = prep(new THREE.TorusGeometry(0.13, 0.012, 4, 14)); loop.rotateY(Math.PI / 2); loop.scale(1, 1.6, 1); loop.translate(hw - 0.12, 1.55 - 0.2, pz);
      const rein = prep(new THREE.TorusGeometry(0.19, 0.009, 4, 16)); rein.rotateY(Math.PI / 2); rein.scale(1, 2.0, 1); rein.translate(hw - 0.1, 1.55 - 0.37, pz + 0.03);
      B.ceramic.push(paint(loop, lc), paint(rein, mulc(lc, 0.85)));
      const bit = prep(new THREE.TorusGeometry(0.03, 0.006, 4, 8)); bit.rotateY(Math.PI / 2); bit.translate(hw - 0.12, 1.55 - 0.41, pz);
      B.metal.push(paint(bit, L(0xc0c0b8)));
    }
    // hay bales stacked in the front left corner, one more by the ladder
    const bale = (x, y, z, ry = 0) => {
      const g = roundBox(0.9, 0.4, 0.46, 0.05, null), tw = r() * 0.15 - 0.05;
      paint(g, (px, py, pz) => mixc(L(0xb0904a), L(0xe2c67e), clamp(0.55 + fbm(px * 4 + x * 3, py * 4, pz * 4 + z, 2) * 1.1 + tw, 0, 1)));
      B.straw.push(boxUV(g, 1.6).rotateY(ry).translate(x, y + 0.2, z));
      for (const s of [-1, 1]) B.twine.push(boxG(0.02, 0.408, 0.468, s * 0.24, 0, 0, L(0x9a6a3a)).rotateY(ry).translate(x, y + 0.2, z));
    };
    for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) bale(-4.32 + i * 0.93 + (r() - 0.5) * 0.04, 0, 4.95 + j * 0.47, (r() - 0.5) * 0.05);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) bale(-4.3 + i * 0.93, 0.4, 5.2 + j * 0.47 + (r() - 0.5) * 0.04, (r() - 0.5) * 0.08);
    bale(-4.3, 0.8, 5.7, Math.PI / 2 + 0.06); bale(-3.82, 0.8, 5.95, 0.1);
    colliders.push({ box: true, x: -3.85, z: 5.8, hw: 0.97, hd: 1.0 });
    // pitchfork leaning on the hay
    const pf = [pipeGeo(0, 0, 0, 0, 1.25, 0, 0.017, L(0xa07a4a), 5), boxG(0.26, 0.03, 0.03, 0, 1.27, 0, L(0x8a8a86)), boxG(0.04, 0.08, 0.04, 0, 1.22, 0, L(0x8a8a86))];
    for (let i = 0; i < 4; i++) pf.push(boxG(0.012, 0.32, 0.012, -0.11 + i * 0.073, 1.44, 0.01, L(0x9a9a96)));
    for (const g of pf) B.metal.push(g.rotateZ(0.2).rotateY(0.3).translate(-2.7, 0, 4.85));
    // feed bins on the left wall, one lid propped open with grain and a scoop
    for (const [bz, open] of [[3.05, false], [3.8, true]]) {
      const bx = -hw + 0.36, bc = L(0x4a6a50);
      B.wood.push(boxG(0.62, 0.7, 0.68, bx, 0.35, bz, bc, 1.2), boxG(0.64, 0.05, 0.7, bx, 0.03, bz, mulc(bc, 0.7), 1.2));
      for (const s of [-1, 1]) B.dark.push(boxG(0.03, 0.06, 0.12, bx + s * 0.31, 0.6, bz + 0.2, iron));
      if (!open) B.wood.push(boxG(0.68, 0.05, 0.74, bx, 0.725, bz, mulc(bc, 1.1), 1.2));
      else {
        B.wood.push(boxG(0.05, 0.74, 0.74, -hw + 0.06, 0.72 + 0.37, bz, mulc(bc, 1.1), 1.2));
        B.straw.push(boxUV(paint(prep(new THREE.BoxGeometry(0.56, 0.02, 0.62)).translate(bx, 0.62, bz), (x, y, z) => mixc(L(0x9a7a3a), L(0xd8b868), clamp(0.5 + fbm(x * 30, 0, z * 30, 1), 0, 1))), 3));
        B.metal.push(lathe([[0, 0], [0.06, 0], [0.065, 0.08], [0.06, 0.08], [0.055, 0.005], [0, 0.005]], 10, L(0xc0c4c8)).rotateZ(1.2).translate(bx + 0.1, 0.66, bz - 0.1));
      }
    }
    colliders.push({ box: true, x: -hw + 0.36, z: 3.42, hw: 0.36, hd: 0.76 });
    // barn cat's wicker bed with a cushion, front right corner
    const cat = { x: 4.2, z: 6.15 };
    B.straw.push(boxUV(lathe([[0.27, 0], [0.31, 0.02], [0.33, 0.15], [0.31, 0.18], [0.28, 0.16], [0.26, 0.05], [0, 0.05]], 14, L(0xb88a4a)).translate(cat.x, 0, cat.z), 2.5));
    const cush = roundBox(0.48, 0.07, 0.48, 0.03, L(0xa83a32));
    eachVertex(cush, (p) => { const dd = Math.hypot(p.x, p.z); if (dd > 0.24) { p.x *= 0.24 / dd; p.z *= 0.24 / dd; } });
    B.fabric.push(smoothNormals(cush).translate(cat.x, 0.08, cat.z));
    // loft ledge across the back wall with hay on it, and a ladder up to it
    const ly = 2.8, lz0 = -hd, lz1 = -hd + 1.2;
    B.wood.push(boxG(W, 0.08, 1.2, 0, ly + 0.04, (lz0 + lz1) / 2, mulc(beamC, 1.12), 1.2), boxG(W, 0.24, 0.16, 0, ly - 0.12, lz1 - 0.08, beamC, 1.2));
    for (let x = -hw + 0.6; x < hw; x += 1.2) B.wood.push(boxG(0.08, 0.16, 1.1, x, ly - 0.08, (lz0 + lz1) / 2, beamC, 1.2));
    for (const sx of [-1, 1]) post(sx * 2.0, lz1 - 0.08, 0.16, ly - 0.24);
    colliders.push({ x: -2.0, z: lz1 - 0.08, r: 0.13 }, { x: 2.0, z: lz1 - 0.08, r: 0.13 });
    for (const x of [-3.7, -2.75, 1.0, 2.9, 3.85]) bale(x, ly + 0.08, -hd + 0.4 + r() * 0.2, (r() - 0.5) * 0.2);
    bale(3.4, ly + 0.48, -hd + 0.45, 0.05);
    const lx = -0.9, lzb = -4.85, ltop = ly + 0.55;
    for (const s of [-1, 1]) B.wood.push(boxUV(beam(lzb, 0, lz1 - 0.02 - 0.12, ltop, 0, 0.07, 0.05, beamC, 'z').translate(lx + s * 0.22, 0, 0), 1.2));
    for (let k = 1; k * 0.3 < ltop - 0.1; k++) { const t = (k * 0.3) / ltop; B.wood.push(boxG(0.44, 0.04, 0.05, lx, k * 0.3, lerp(lzb, lz1 - 0.14, t), beamC, 1.2)); }
    colliders.push({ box: true, x: lx, z: lzb - 0.1, hw: 0.3, hd: 0.14 });
    // chicken corner, back left: shavings, a roost ladder, nest boxes with eggs, a feeder and a waterer
    B.straw.push(strawBed(-hw + 0.03, -2.3, -hd + 0.03, -4.1, 77, 0.03));
    for (const x of [-4.35, -3.15]) B.wood.push(boxUV(beam(-5.25, 0, -hd + 0.05, 1.5, 0, 0.06, 0.05, beamC, 'z').translate(x, 0, 0), 1.2));
    for (const t of [0.22, 0.45, 0.68, 0.9]) B.wood.push(pipeGeo(-4.45, 1.5 * t, lerp(-5.25, -hd + 0.05, t), -3.05, 1.5 * t, lerp(-5.25, -hd + 0.05, t), 0.026, L(0x8a6a48), 6));
    colliders.push({ box: true, x: -3.75, z: -6.05, hw: 0.72, hd: 0.78 });
    const nx0 = -hw, nx1 = -hw + 0.42, ny0 = 0.5, ny1 = 0.95, nz0 = -6.45, nz1 = -5.25;
    B.wood.push(boxG(0.44, 0.04, nz1 - nz0, (nx0 + nx1) / 2, ny0, (nz0 + nz1) / 2, plank, 1.2), boxG(0.5, 0.04, nz1 - nz0 + 0.06, (nx0 + nx1) / 2 + 0.03, ny1 + 0.02, (nz0 + nz1) / 2, plank, 1.2));
    for (let k = 0; k <= 3; k++) B.wood.push(boxG(0.42, ny1 - ny0, 0.03, (nx0 + nx1) / 2, (ny0 + ny1) / 2, lerp(nz0, nz1, k / 3), plank, 1.2));
    B.wood.push(boxG(0.03, 0.09, nz1 - nz0, nx1, ny0 + 0.045, (nz0 + nz1) / 2, plank, 1.2));
    for (const z of [nz0 + 0.03, nz1 - 0.03]) B.wood.push(boxG(0.05, ny0, 0.05, nx1 - 0.03, ny0 / 2, z, beamC, 1.2));
    for (let k = 0; k < 3; k++) {
      const cz = lerp(nz0, nz1, (k + 0.5) / 3);
      B.straw.push(boxUV(paint(blob({ x: (nx0 + nx1) / 2, y: ny0 + 0.02, z: cz, r: 0.15, sx: 1.2, sy: 0.4, sz: 1.1, detail: 1, amp: 0.3, fq: 3, off: k }), L(0xd8b86e)), 2));
      if (k !== 1) for (const [ex, ec] of [[-0.04, 0xf4efe2], [0.05, 0xc89a6a]]) B.ceramic.push(paint(place(new THREE.IcosahedronGeometry(0.03, 1), (nx0 + nx1) / 2 + ex, ny0 + 0.07, cz + ex, 0, 0, 0, new V3(1, 1.3, 1)), L(ec)));
    }
    colliders.push({ box: true, x: (nx0 + nx1) / 2, z: (nz0 + nz1) / 2, hw: 0.24, hd: 0.64 });
    const fx = -2.75, fz = -4.75, wx = -2.65, wz = -6.3;
    B.galv.push(lathe([[0, 0], [0.2, 0], [0.22, 0.05], [0.2, 0.06], [0.12, 0.03], [0.12, 0.38], [0.14, 0.4], [0.02, 0.48], [0, 0.48]], 14, L(0xb8bcc0)).translate(fx, 0, fz));
    B.galv.push(lathe([[0, 0], [0.19, 0], [0.2, 0.04], [0.18, 0.05], [0.15, 0.04], [0.15, 0.3], [0.1, 0.4], [0.02, 0.42], [0, 0.42]], 14, L(0xc0c4c8)).translate(wx, 0, wz));
    B.water.push(paint(prep(new THREE.RingGeometry(0.15, 0.18, 14)).rotateX(-Math.PI / 2).translate(wx, 0.03, wz), L(0x4a7a88)));
    colliders.push({ x: fx, z: fz, r: 0.22 }, { x: wx, z: wz, r: 0.21 });
    // lanterns hanging from the tie beams over the aisle
    for (const z of PZ) {
      const top = H - 0.44, ly0 = 2.62;
      B.dark.push(boxG(0.015, top - (ly0 + 0.42), 0.015, 0, (top + ly0 + 0.42) / 2, z, iron));
      B.dark.push(paint(prep(new THREE.CylinderGeometry(0.1, 0.11, 0.035, 10)).translate(0, ly0 + 0.017, z), iron));
      B.dark.push(paint(prep(new THREE.ConeGeometry(0.115, 0.12, 10)).translate(0, ly0 + 0.36, z), iron));
      const ring = prep(new THREE.TorusGeometry(0.04, 0.008, 4, 10)); ring.translate(0, ly0 + 0.45, z); B.dark.push(paint(ring, iron));
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; B.dark.push(boxG(0.012, 0.27, 0.012, Math.cos(a) * 0.082, ly0 + 0.165, z + Math.sin(a) * 0.082, iron)); }
      B.lamp.push(setGlow(lathe([[0, 0], [0.07, 0], [0.078, 0.06], [0.078, 0.2], [0.06, 0.27], [0, 0.27]], 10, L(0xf2dca0)).translate(0, ly0 + 0.03, z), 1));
    }
    // windows high on the side walls and one in the back gable over the loft
    for (const sx of [-1, 1]) for (const z of [-2.4, 0.8, 4.6]) inWindow(B, sx * hw, 2.55, z, sx < 0 ? Math.PI / 2 : -Math.PI / 2, 0.9, 0.7, trimW, null);
    inWindow(B, 0, 3.75, -hd, 0, 1.0, 0.55, trimW, null);
    // assemble, one mesh per material
    const grp = new THREE.Group();
    grp.name = 'barn-interior';
    const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
    add(B.soil, mat('soil', { map: TX.soil() }), false);
    add(B.wall, barnB);
    add(B.wood, woodM);
    add(B.straw, mat('straw', { map: TX.straw() }));
    add(B.twine, darkMat());
    add(B.dark, darkMat());
    add(B.metal, metalMat());
    add(B.ceramic, ceramicMat());
    add(B.fabric, mat('fabric', { map: TX.fabric() }));
    add([boxUV(merge(B.galv), 2)], galvMat());
    add(B.water, waterMat(), false);
    add(B.glass, mat('windowDay', { emissive: 0xcfe6ff, glow: 'day' }), false);
    add(B.lamp, mat('lampGlow', { emissive: 0xffc070, glow: 'night' }), false);
    for (const o of doorObjs) grp.add(o);
    for (const c of colliders) if (c.box && c.rot === undefined) c.rot = 0;
    grp.userData = {
      w: W, d: D, wallH: H, name: 'barn',
      spawn: { x: 0, z: hd - 1.4, yaw: Math.PI },
      exit: { x: 0, z: hd - 0.35, r: 1.4 },
      light: { x: 0, y: 3.0, z: -0.8 },
      colliders, stalls,
      petBed: pet, bowl, water, cat,
      // clear floor in the back right corner (under the loft) for a cage; its +Z faces the room
      cageSpot: { x: 3.5, z: -hd + 0.65, yaw: 0 },
      doors,
    };
    return grp;
  }
  function barnInterior() {
    if (!barnInGrp) barnInGrp = buildBarnInterior();
    const g = barnInGrp.clone();
    g.userData = JSON.parse(JSON.stringify(barnInGrp.userData));
    return resolveDoors(g);
  }

  /* ============================================================
     Cages for indoor pets: they stand on the room floor (y = 0), door on the +Z side.
     userData = { w, d, h, floorY, inside: { x, z, hw, hd }, entry: { x, z }, doors, colliders, doorCollider }
     colliders are the walls with a gap at the door; doorCollider fills that gap.
     ============================================================ */
  const cageWalls = (hw, hd, gx0, gx1, t) => ({
    colliders: [
      { box: true, x: 0, z: -hd, hw, hd: t, rot: 0 }, { box: true, x: -hw, z: 0, hw: t, hd, rot: 0 }, { box: true, x: hw, z: 0, hw: t, hd, rot: 0 },
      { box: true, x: (-hw + gx0) / 2, z: hd, hw: (gx0 + hw) / 2, hd: t, rot: 0 }, { box: true, x: (gx1 + hw) / 2, z: hd, hw: (hw - gx1) / 2, hd: t, rot: 0 },
    ].filter((c) => c.hw > 0.005),
    doorCollider: { box: true, x: (gx0 + gx1) / 2, z: hd, hw: (gx1 - gx0) / 2, hd: t, rot: 0 },
  });
  /* floor-standing glass terrarium 1.4 x 0.8 x 0.75 m: black frame, glass, mesh lid with a heat lamp and a light,
     bark and sand floor, a climbing branch, a hide rock, a water dish and plants. The front left glass is a door. */
  function terrarium() {
    return cachedDoors('terrarium', () => {
      const W = 1.4, Dd = 0.8, H = 0.75, hw = W / 2, hd = Dd / 2, fr = 0.025, base = 0.035, gin = 0.012, r = rng(5150);
      const blk = L(0x1c1d20), frame = [], glass = [], ground = [], bark = [], rocks = [], plants = [], cer = [], glow = [], wire = [], metal = [];
      frame.push(boxG(W + 0.01, base, Dd + 0.01, 0, base / 2, 0, blk));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) frame.push(boxG(fr, H - base, fr, sx * (hw - fr / 2), base + (H - base) / 2, sz * (hd - fr / 2), blk));
      frame.push(boxG(fr, H - base, fr, 0, base + (H - base) / 2, hd - fr / 2, blk));
      for (const s of [-1, 1]) frame.push(boxG(W, fr, fr, 0, H - fr / 2, s * (hd - fr / 2), blk), boxG(fr, fr, Dd, s * (hw - fr / 2), H - fr / 2, 0, blk));
      const gy0 = base, gy1 = H - fr;
      glass.push(vPanel(-hw + fr, -hd + gin, hw - fr, -hd + gin, gy0, gy1), vPanel(-hw + gin, hd - fr, -hw + gin, -hd + fr, gy0, gy1), vPanel(hw - gin, -hd + fr, hw - gin, hd - fr, gy0, gy1), vPanel(fr / 2, hd - gin, hw - fr, hd - gin, gy0, gy1));
      // rocky background panel inside the back glass
      const bg = prep(new THREE.PlaneGeometry(W - 2 * fr - 0.01, gy1 - gy0 - 0.03, 12, 6));
      eachVertex(bg, (p) => { p.z = 0.022 + 0.02 * fbm(p.x * 6, p.y * 6, 3.3, 2); });
      bg.translate(0, (gy0 + gy1) / 2, -hd + gin + 0.004);
      rocks.push(boxUV(paint(smoothNormals(bg), (x, y, z) => mixc(L(0x4a3a2e), L(0x8a7a66), clamp(0.5 + (z + hd - 0.03) * 22 + fbm(x * 9, y * 9, 1, 2) * 0.5, 0, 1))), 3));
      // substrate: bark chips with sandy patches, higher at the back
      const S = soup(), nx = 14, nz = 8, x0 = -hw + fr, x1 = hw - fr, z0 = -hd + fr, z1 = hd - fr, up = new V3(0, 1, 0);
      const sh = (x, z) => base + 0.01 + 0.035 * smooth(z1, z0, z) + 0.012 * fbm(x * 5, 0, z * 5, 2);
      const sc = (x, z) => mixc(L(0x5a3a22), L(0xc8a46a), smooth(0.05, 0.4, fbm(x * 3 + 7, 0, z * 3, 2) + (x > 0.15 ? 0.18 : 0)));
      const SP = (i, j) => { const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz); return new V3(x, sh(x, z), z); };
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = SP(i, j), b = SP(i + 1, j), c = SP(i + 1, j + 1), d = SP(i, j + 1); quadTo(S, a, b, c, d, up, sc(a.x, a.z), sc(b.x, b.z), sc(c.x, c.z), sc(d.x, d.z)); }
      ground.push(boxUV(S.geo(true), 5));
      // climbing branch from the back left up to the right, with a twig
      const bcol = barkColor(L(0x6a5440), L(0x3a2c20), L(0x8a7458), 3);
      bark.push(tube(path([new V3(-0.36, sh(-0.36, -0.27) - 0.01, -0.27), new V3(-0.1, 0.24, -0.26), new V3(0.2, 0.42, -0.2), new V3(0.55, 0.56, -0.13)], 10), (i, t) => 0.032 - t * 0.014, { radial: 6, cap: 'both', vLen: 0.4, color: bcol }));
      bark.push(tube(path([new V3(0.05, 0.33, -0.235), new V3(0.08, 0.5, -0.28), new V3(0.02, 0.62, -0.3)], 5), (i, t) => 0.016 - t * 0.008, { radial: 5, cap: 'end', vLen: 0.4, color: bcol }));
      // hide rock with a dark opening
      const rk = blob({ x: 0.4, y: base, z: 0.1, r: 0.15, sx: 1.25, sy: 0.75, sz: 1.0, detail: 1, amp: 0.18, fq: 2.2, off: 4 });
      eachVertex(rk, (p) => { if (p.y < base) p.y = base; });
      rocks.push(boxUV(paint(rk, (x, y, z, nx2, ny) => mixc(L(0x6a625a), L(0xa49a8a), clamp(0.5 + fbm(x * 12, y * 12, z * 12, 2) + ny * 0.2, 0, 1))), 4));
      const hole = prep(new THREE.IcosahedronGeometry(1, 1));
      hole.scale(0.06, 0.05, 0.035); hole.rotateY(-0.61); hole.translate(0.4 - 0.55 * 0.19, base + 0.035, 0.1 + 0.78 * 0.15);
      cer.push(paint(hole, L(0x140e0a)));
      // water dish
      const wy = sh(0.05, 0.2) - 0.006;
      cer.push(lathe([[0, 0], [0.1, 0], [0.12, 0.028], [0.11, 0.032], [0.092, 0.01], [0, 0.01]], 14, L(0x7a746a)).translate(0.05, wy, 0.2));
      cer.push(paint(prep(new THREE.CircleGeometry(0.095, 14)).rotateX(-Math.PI / 2).translate(0.05, wy + 0.024, 0.2), L(0x4a7a8a)));
      // plants, kept inside the glass
      plants.push(tuftGeo(-0.52, sh(-0.52, -0.3), -0.3, 0.22, r, L(0x3a8a3a), 8), tuftGeo(0.6, sh(0.6, -0.3), -0.3, 0.26, r, L(0x5a9a2a), 9), tuftGeo(0.62, sh(0.62, 0.3), 0.28, 0.16, r, L(0x2e7a4a), 6, { wide: 0.3, lift: 1.0 }));
      for (const g of plants) eachVertex(g, (p) => { p.x = clamp(p.x, -hw + 0.03, hw - 0.03); p.z = clamp(p.z, -hd + 0.05, hd - 0.03); p.y = Math.min(p.y, H - 0.04); });
      // mesh lid, heat lamp dome with a glowing bulb, light bar with a glowing strip
      wire.push(paint(prep(new THREE.PlaneGeometry(W - 2 * fr, Dd - 2 * fr)).rotateX(-Math.PI / 2).translate(0, H - 0.004, 0), L(0x3a3a3a)));
      metal.push(lathe([[0.13, 0], [0.126, 0.03], [0.11, 0.08], [0.08, 0.12], [0.04, 0.14], [0, 0.145]], 14, L(0xb8bcc0)).translate(0.38, H, -0.1));
      metal.push(paint(prep(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8)).translate(0.38, H + 0.16, -0.1), L(0x2a2a2a)));
      glow.push(paint(prep(new THREE.CircleGeometry(0.1, 14)).rotateX(Math.PI / 2).translate(0.38, H + 0.004, -0.1), L(0xffa850)));
      cer.push(boxG(0.8, 0.03, 0.08, -0.2, H + 0.015, -hd + 0.12, L(0xe8e8e4)));
      glow.push(paint(prep(new THREE.PlaneGeometry(0.72, 0.035)).rotateX(Math.PI / 2).translate(-0.2, H + 0.0015, -hd + 0.12), L(0xe8f2ff)));
      // the glass door (front left), hinged at the left post, swings in
      const dW = hw - fr - fr / 2 - 0.004;
      const dGlass = vPanel(0.004, 0, dW, 0, gy0 + 0.004, gy1 - 0.004);
      const dFrame = merge([boxG(dW, 0.016, 0.018, dW / 2, gy0 + 0.008, 0, blk), boxG(dW, 0.016, 0.018, dW / 2, gy1 - 0.008, 0, blk), boxG(0.016, gy1 - gy0, 0.018, dW - 0.008, (gy0 + gy1) / 2, 0, blk), boxG(0.016, gy1 - gy0, 0.018, 0.008, (gy0 + gy1) / 2, 0, blk), boxG(0.02, 0.09, 0.03, dW - 0.035, 0.4, 0.02, L(0x9a9a9a))]);
      const grp = new THREE.Group();
      grp.name = 'terrarium';
      const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
      add(frame, ceramicMat()); add(ground, mat('soil', { map: TX.soil() }), false); add(bark, barkMat());
      add(rocks, mat('rock', { map: TX.rock() })); add(plants, mat('plantIn', { side: THREE.DoubleSide })); add(cer, ceramicMat()); add(metal, metalMat());
      grp.add(meshOf(boxUV(merge(wire), 1 / 0.1), wireMat()));
      grp.add(meshOf(merge(glow), glowMat(), false, false));
      grp.add(glassMesh(merge(glass)));
      const pv = pivot('terrDoor', -hw + fr, 0, hd - gin);
      pv.add(glassMesh(dGlass), meshOf(dFrame, ceramicMat()));
      grp.add(pv);
      const cw = cageWalls(hw, hd, -hw + fr, 0, 0.03);
      cw.colliders.push({ x: 0.4, z: 0.1, r: 0.17 });
      grp.userData = { w: W, d: Dd, h: H + 0.2, floorY: 0.05, inside: { x: 0, z: 0, hw: hw - 0.05, hd: hd - 0.05 }, entry: { x: -hw / 2, z: hd + 0.35 }, doors: [doorRec('terrDoor', 'swing', 1.4)], colliders: cw.colliders, doorCollider: cw.doorCollider };
      return grp;
    });
  }
  /* tall floor-standing parrot cage 0.9 x 0.75 x 1.7 m on a base tray (inside floor at y = 0.05): thin bars, perches,
     a natural branch, a swing, food and water cups and a hanging toy. The front door swings in. */
  function birdCage() {
    return cachedDoors('birdCage', () => {
      const W = 0.9, Dd = 0.75, hw = W / 2, hd = Dd / 2, yb = 0.12, yt = 1.55, dx0 = -0.225, dx1 = 0.225, dTop = 0.84;
      const barC = L(0x2c2c30), bars = [], tray = [], fab = [], wood = [], metal = [], toy = [], seed = [], water = [];
      tray.push(boxG(W + 0.06, 0.04, Dd + 0.06, 0, 0.02, 0, barC));
      for (const s of [-1, 1]) tray.push(boxG(W + 0.06, yb - 0.04, 0.02, 0, 0.04 + (yb - 0.04) / 2, s * (hd + 0.02), barC), boxG(0.02, yb - 0.04, Dd + 0.06, s * (hw + 0.02), 0.04 + (yb - 0.04) / 2, 0, barC));
      fab.push(boxG(W + 0.02, 0.012, Dd + 0.02, 0, 0.046, 0, L(0xe8dcc0)));
      const bar = (x, z, y0, y1) => bars.push(boxG(0.009, y1 - y0, 0.009, x, (y0 + y1) / 2, z, barC));
      const nF = 20, nS = 16;
      for (let i = 0; i <= nF; i++) {
        const x = -hw + (i / nF) * W;
        bar(x, -hd, yb, yt);
        bar(x, hd, x > dx0 + 0.01 && x < dx1 - 0.01 ? dTop : yb, yt);
      }
      for (let i = 1; i < nS; i++) { const z = -hd + (i / nS) * Dd; bar(-hw, z, yb, yt); bar(hw, z, yb, yt); }
      for (const y of [yb, dTop, 1.22, yt]) for (const s of [-1, 1]) bars.push(boxG(W + 0.012, 0.018, 0.012, 0, y, s * hd, barC), boxG(0.012, 0.018, Dd + 0.012, s * hw, y, 0, barC));
      for (let i = 1; i < nF; i++) bars.push(boxG(0.009, 0.009, Dd, -hw + (i / nF) * W, yt, 0, barC));
      bars.push(boxG(0.03, 0.08, 0.03, 0, yt + 0.04, 0, barC));
      const ring = prep(new THREE.TorusGeometry(0.045, 0.008, 4, 12)); ring.translate(0, yt + 0.125, 0); bars.push(paint(ring, barC));
      // perches: two dowels and a natural branch
      const dowel = L(0xb08a5a);
      wood.push(pipeGeo(0.28, 0.92, -hd + 0.01, 0.28, 0.92, hd - 0.01, 0.014, dowel), pipeGeo(-hw + 0.01, 1.2, -0.24, hw - 0.01, 1.2, -0.24, 0.014, dowel));
      wood.push(tube(path([new V3(-hw + 0.005, 1.36, 0.25), new V3(0.0, 1.42, 0.15), new V3(hw - 0.005, 1.34, 0.28)], 8), 0.018, { radial: 6, cap: 'both', vLen: 0.4, color: barkColor(L(0x7a6046), L(0x4a3a2a), L(0x9a8064), 5) }));
      // swing
      for (const s of [-1, 1]) {
        bars.push(boxG(0.006, yt - 1.26, 0.006, -0.12 + s * 0.1, (yt + 1.26) / 2, -0.02, L(0x8a8a86)));
        for (let k = 0; k < 3; k++) toy.push(paint(place(new THREE.IcosahedronGeometry(0.016, 0), -0.12 + s * 0.1, 1.33 + k * 0.05, -0.02), L([0xe0405a, 0xf2c83a, 0x3a8ad0][k])));
      }
      wood.push(pipeGeo(-0.23, 1.26, -0.02, -0.01, 1.26, -0.02, 0.011, dowel));
      // food and water cups in rings on the side walls
      for (const s of [-1, 1]) {
        const cx = s * (hw - 0.07);
        metal.push(lathe([[0, 0], [0.04, 0], [0.055, 0.05], [0.06, 0.06], [0.055, 0.062], [0.05, 0.012], [0, 0.012]], 12, L(0xd0d4d8)).translate(cx, 0.6, 0.05));
        const hr = prep(new THREE.TorusGeometry(0.062, 0.006, 4, 12)); hr.rotateX(Math.PI / 2); hr.translate(cx, 0.655, 0.05); bars.push(paint(hr, barC));
        if (s < 0) { const sr = rng(77); for (let i = 0; i < 16; i++) { const a = sr() * TAU, dd = sr() * 0.04; seed.push(paint(place(new THREE.IcosahedronGeometry(0.009, 0), cx + Math.cos(a) * dd, 0.645, 0.05 + Math.sin(a) * dd), L([0xd8b860, 0x6a4a2a, 0xe8e0c8, 0xc86a3a][i % 4]))); } }
        else water.push(paint(prep(new THREE.CircleGeometry(0.05, 12)).rotateX(-Math.PI / 2).translate(cx, 0.645, 0.05), L(0x6aa8d8)));
      }
      // hanging toy: chain, wooden blocks, beads and a bell
      bars.push(boxG(0.005, yt - 1.25, 0.005, 0.25, (yt + 1.25) / 2, -0.05, L(0x8a8a86)));
      [[0xd8443a, 1.22], [0xf2c83a, 1.15], [0x3a8ad0, 1.08]].forEach(([c, y], k) => toy.push(boxG(0.05, 0.05, 0.05, 0.25, y, -0.05, L(c), 1, k * 0.5)));
      toy.push(paint(place(new THREE.IcosahedronGeometry(0.02, 0), 0.25, 1.03, -0.05), L(0x5ac06a)));
      metal.push(lathe([[0, 0], [0.022, 0], [0.02, 0.025], [0.008, 0.04], [0, 0.04]], 8, L(0xd8b040)).translate(0.25, 0.97, -0.05));
      // the door
      const dWd = dx1 - dx0, dd = [];
      dd.push(boxG(dWd, 0.016, 0.012, dWd / 2, yb + 0.01, 0, barC), boxG(dWd, 0.016, 0.012, dWd / 2, dTop - 0.02, 0, barC), boxG(0.012, dTop - yb, 0.012, 0.006, (yb + dTop) / 2 - 0.01, 0, barC), boxG(0.012, dTop - yb, 0.012, dWd - 0.006, (yb + dTop) / 2 - 0.01, 0, barC));
      for (let x = 0.045; x < dWd - 0.02; x += 0.045) dd.push(boxG(0.008, dTop - yb - 0.02, 0.008, x, (yb + dTop) / 2 - 0.01, 0, barC));
      dd.push(boxG(0.012, 0.07, 0.035, dWd - 0.012, 0.48, 0.015, L(0xc8a040)));
      const grp = new THREE.Group();
      grp.name = 'birdCage';
      const barM = mat('cageBars', { std: true, roughness: 0.45, metalness: 0.15 });
      const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
      add([...bars, ...tray], barM); add(fab, mat('fabric', { map: TX.fabric() })); add(wood, mat('fenceWood', { map: TX.wood() }));
      add(metal, metalMat()); add([...toy, ...seed], mat('toyBall', { std: true, roughness: 0.45 })); add(water, waterMat(), false);
      const pv = pivot('birdDoor', dx0, 0, hd);
      pv.add(meshOf(merge(dd), barM));
      grp.add(pv);
      const cw = cageWalls(hw, hd, dx0, dx1, 0.02);
      grp.userData = { w: W, d: Dd, h: 1.72, floorY: 0.05, inside: { x: 0, z: 0, hw: hw - 0.04, hd: hd - 0.04 }, entry: { x: 0, z: hd + 0.35 }, doors: [doorRec('birdDoor', 'swing', 1.5)], colliders: cw.colliders, doorCollider: cw.doorCollider };
      return grp;
    });
  }
  /* indoor rabbit / hedgehog play pen 1.5 x 1.1 x 0.6 m: wire panels on a dark frame, fleece liner, a wooden hide house,
     a hay pile, a water bottle, a food dish and a willow chew ball. The front gate panel swings in. */
  function hutch() {
    return cachedDoors('hutch', () => {
      const W = 1.5, Dd = 1.1, H = 0.6, hw = W / 2, hd = Dd / 2, gx0 = -0.25, gx1 = 0.25, r = rng(6262);
      const fc = L(0x34343a), wcl = L(0xa4a8ae), metal = [], wire = [], wood = [], roofs = [], fab = [], straw = [], cer = [], dark = [];
      fab.push(roundBox(W - 0.04, 0.012, Dd - 0.04, 0.005, L(0x8ab0c8)).translate(0, 0.006, 0));
      for (const [x, z] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [gx0, hd], [gx1, hd], [0, -hd], [-hw, 0], [hw, 0]]) metal.push(pipeGeo(x, 0, z, x, H, z, 0.012, fc));
      for (const y of [0.015, H]) {
        metal.push(pipeGeo(-hw, y, -hd, hw, y, -hd, 0.01, fc), pipeGeo(-hw, y, -hd, -hw, y, hd, 0.01, fc), pipeGeo(hw, y, -hd, hw, y, hd, 0.01, fc));
        metal.push(pipeGeo(-hw, y, hd, gx0, y, hd, 0.01, fc), pipeGeo(gx1, y, hd, hw, y, hd, 0.01, fc));
      }
      for (const [ax, az, bx, bz] of [[-hw, -hd, hw, -hd], [-hw, -hd, -hw, hd], [hw, -hd, hw, hd], [-hw, hd, gx0, hd], [gx1, hd, hw, hd]]) wire.push(vPanel(ax, az, bx, bz, 0.015, H, wcl));
      // wooden hide house (back left) with an arched door and a little roof
      const hx = -0.42, hz = -0.27, hW = 0.44, hD = 0.34, hH = 0.26, ow = 0.15, oh = 0.13, wc = L(0xc89a62);
      wood.push(boxG(hW, hH, 0.02, hx, hH / 2, hz - hD / 2 + 0.01, wc, 3), boxG(0.02, hH, hD, hx - hW / 2 + 0.01, hH / 2, hz, wc, 3), boxG(0.02, hH, hD, hx + hW / 2 - 0.01, hH / 2, hz, wc, 3));
      wood.push(boxG((hW - ow) / 2, hH, 0.02, hx - (hW + ow) / 4, hH / 2, hz + hD / 2 - 0.01, wc, 3), boxG((hW - ow) / 2, hH, 0.02, hx + (hW + ow) / 4, hH / 2, hz + hD / 2 - 0.01, wc, 3), boxG(ow, hH - oh, 0.02, hx, oh + (hH - oh) / 2, hz + hD / 2 - 0.01, wc, 3));
      for (const s of [-1, 1]) wood.push(polyZ([[hx - hW / 2, hH], [hx + hW / 2, hH], [hx, hH + 0.12]], hz + s * (hD / 2 - 0.01), s, wc));
      dark.push(boxG(hW - 0.05, hH - 0.02, hD - 0.05, hx, hH / 2, hz, L(0x1a1410)));
      dark.push(paint(prep(new THREE.CircleGeometry(ow / 2, 8, 0, Math.PI)).translate(hx, oh, hz + hD / 2 + 0.001), L(0x1a1410)));
      const ra = Math.atan2(0.13, hD / 2 + 0.04), rl = Math.hypot(hD / 2 + 0.04, 0.13);
      for (const s of [-1, 1]) { const g = prep(new THREE.BoxGeometry(hW + 0.08, 0.018, rl)); g.rotateX(s * ra); g.translate(hx, hH + 0.065 + 0.01, hz + s * rl / 2 * Math.cos(ra)); roofs.push(paint(g, L(0x4a7a5a))); }
      // hay pile with loose strands (back right)
      const hay = blob({ x: 0.45, y: 0, z: -0.28, r: 0.2, sx: 1.3, sy: 0.55, sz: 1.0, detail: 1, amp: 0.3, fq: 3, off: 2 });
      eachVertex(hay, (p) => { if (p.y < 0.012) p.y = 0.012; });
      straw.push(boxUV(paint(hay, (x, y, z) => mixc(L(0x9a9a48), L(0xd8c070), clamp(0.5 + fbm(x * 9, y * 9, z * 9, 2), 0, 1))), 2.5));
      for (let i = 0; i < 26; i++) {
        const a = r() * TAU, d = 0.12 + r() * 0.2, y = 0.02 + r() * 0.08;
        straw.push(paint(prep(new THREE.BoxGeometry(0.004, 0.004, 0.13 + r() * 0.08)).rotateX((r() - 0.5) * 0.6).rotateY(r() * TAU).translate(0.45 + Math.cos(a) * d * 1.3, y, -0.28 + Math.sin(a) * d), mixc(L(0xb0a050), L(0xe0cc80), r())));
      }
      // water bottle on the right panel, spout inside
      const bxw = hw + 0.035, bzw = 0.1;
      cer.push(lathe([[0, 0], [0.032, 0.005], [0.035, 0.03], [0.035, 0.17], [0.025, 0.2], [0.012, 0.21], [0, 0.21]], 10, L(0xb8d8e8)).rotateX(Math.PI).translate(bxw, 0.47, bzw));
      cer.push(paint(prep(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 8)).translate(bxw, 0.25, bzw), L(0x3a8a5a)));
      metal.push(pipeGeo(bxw, 0.24, bzw, hw - 0.06, 0.19, bzw, 0.005, L(0xd0d4d8)));
      const holder = prep(new THREE.TorusGeometry(0.038, 0.004, 4, 12)); holder.rotateX(Math.PI / 2); holder.translate(bxw, 0.4, bzw); metal.push(paint(holder, fc));
      // food dish with pellets (front right) and a willow chew ball
      cer.push(lathe([[0, 0], [0.08, 0], [0.09, 0.05], [0.085, 0.055], [0.07, 0.02], [0, 0.02]], 12, L(0xc8643a)).translate(0.5, 0.012, 0.28));
      for (let i = 0; i < 14; i++) { const a = r() * TAU, d = r() * 0.05; cer.push(paint(place(new THREE.IcosahedronGeometry(0.011, 0), 0.5 + Math.cos(a) * d, 0.045, 0.28 + Math.sin(a) * d, 0, 0, 0, new V3(1, 0.6, 1.6)), L([0x7a8a3a, 0x8a6a3a][i % 2]))); }
      const ball = prep(new THREE.IcosahedronGeometry(0.06, 1)); ball.translate(-0.05, 0.072, -0.08);
      straw.push(boxUV(paint(ball, (x, y, z) => mixc(L(0x9a7040), L(0xd0a868), clamp(0.5 + Math.sin(x * 120 + z * 60) * 0.5, 0, 1))), 6));
      // the gate panel
      const gw = gx1 - gx0, gd = [pipeGeo(0.005, 0.02, 0, 0.005, H - 0.01, 0, 0.01, fc), pipeGeo(gw - 0.005, 0.02, 0, gw - 0.005, H - 0.01, 0, 0.01, fc), pipeGeo(0, 0.025, 0, gw, 0.025, 0, 0.009, fc), pipeGeo(0, H - 0.015, 0, gw, H - 0.015, 0, 0.009, fc), boxG(0.03, 0.05, 0.03, gw - 0.01, H * 0.6, 0.015, L(0x9a9a9a))];
      const gWire = boxUV(vPanel(0.005, 0, gw - 0.005, 0, 0.025, H - 0.015, wcl), 1 / 0.3);
      const grp = new THREE.Group();
      grp.name = 'hutch';
      const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
      add(metal, mat('cageBars', { std: true, roughness: 0.45, metalness: 0.15 })); add(fab, mat('fabric', { map: TX.fabric() }), false);
      add(wood, mat('barnBoards', { map: TX.boards() })); add(roofs, mat('paint', { map: TX.wood() })); add(dark, darkMat());
      add(straw, mat('straw', { map: TX.straw() })); add(cer, ceramicMat());
      grp.add(meshOf(boxUV(merge(wire), 1 / 0.3), wireMat()));
      const pv = pivot('hutchGate', gx0, 0, hd);
      pv.add(meshOf(merge(gd), mat('cageBars', { std: true, roughness: 0.45, metalness: 0.15 })), meshOf(gWire, wireMat()));
      grp.add(pv);
      const cw = cageWalls(hw, hd, gx0, gx1, 0.02);
      cw.colliders.push({ x: hx, z: hz, r: 0.24 });
      grp.userData = { w: W, d: Dd, h: H, floorY: 0.01, inside: { x: 0, z: 0, hw: hw - 0.04, hd: hd - 0.04 }, entry: { x: 0, z: hd + 0.35 }, doors: [doorRec('hutchGate', 'swing', 1.5)], colliders: cw.colliders, doorCollider: cw.doorCollider };
      return grp;
    });
  }

  /* ============================================================
     More fence styles (see fence()) and farm gates. All run along +X from x = 0.
     ============================================================ */
  const fenceWoodC = (r) => mixc(L(0x6e5c48), L(0x9a8a74), r());
  function fenceGroup(name, meshes, ud) {
    const grp = new THREE.Group();
    grp.name = name;
    for (const m of meshes) grp.add(m);
    grp.userData = ud;
    return grp;
  }
  // white painted 3-board horse paddock fence, about 1.35 m
  function buildRailFence(len) {
    const r = rng(strSeed('rail' + len.toFixed(2))), white = L(0xf2f0ea), gs = [];
    const posts = Math.max(2, Math.round(len / 2.4) + 1), step = len / (posts - 1);
    for (let i = 0; i < posts; i++) {
      const x = i * step, c = mulc(white, 0.94 + r() * 0.06);
      gs.push(boxG(0.12, 1.45, 0.12, x, 0.625, 0, c, 1));
      gs.push(paint(place(new THREE.ConeGeometry(0.1, 0.07, 4), x, 1.385, 0, 0, Math.PI / 4, 0), c));
    }
    for (const y of [0.38, 0.78, 1.18]) gs.push(boxG(len, 0.15, 0.035, len / 2, y, 0.078, mulc(white, 0.97 + r() * 0.03), 1));
    return fenceGroup('fence-rail', [meshOf(merge(gs), mat('paint', { map: TX.wood() }))], { len, h: 1.42, thick: 0.2 });
  }
  // wooden posts with chicken wire, a top rail and a kick board, about 1.25 m
  function buildWireFence(len) {
    const r = rng(strSeed('wire' + len.toFixed(2))), gs = [];
    const posts = Math.max(2, Math.round(len / 2.0) + 1), step = len / (posts - 1);
    for (let i = 0; i < posts; i++) {
      const x = i * step, c = fenceWoodC(r), g = prep(new THREE.CylinderGeometry(0.06, 0.07, 1.4, 6, 1));
      place(g, x, 0.6, 0, 0, r() * 3, 0);
      gs.push(paint(g, (px, py, pz) => mulc(c, 0.75 + 0.25 * smooth(0, 0.4, py) + fbm(px * 4, py * 4, pz * 4, 1) * 0.15)));
    }
    gs.push(boxG(len, 0.08, 0.05, len / 2, 1.22, 0.09, fenceWoodC(r), 1), boxG(len, 0.16, 0.035, len / 2, 0.08, 0.085, fenceWoodC(r), 1));
    const wire = paint(prep(new THREE.PlaneGeometry(len, 1.06)).translate(len / 2, 0.68, 0.072), L(0xb8bcc0));
    return fenceGroup('fence-wire', [meshOf(boxUV(merge(gs), 1), mat('fenceWood', { map: TX.wood() })), meshOf(boxUV(wire, 1 / 0.18), hexMat())], { len, h: 1.3, thick: 0.18 });
  }
  // one irregular stone (dodecahedron pushed toward a block, lumpy), centered at the origin
  function stoneGeo(sx, sy, sz, off) {
    const g = prep(new THREE.DodecahedronGeometry(1, 0));
    eachVertex(g, (p) => {
      const k = 1 + 0.2 * noise3(p.x * 1.7 + off, p.y * 1.7, p.z * 1.7 - off), f = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
      p.multiplyScalar(k * lerp(1, 0.9 / f, 0.5));
      p.set(p.x * sx, p.y * sy, p.z * sz);
    });
    g.computeVertexNormals();
    return g;
  }
  // New England dry stone wall: three courses of irregular stones over a dark core, about 0.8 m tall and 0.6 m thick
  function buildStoneWall(len) {
    const r = rng(strSeed('stone' + len.toFixed(2))), gs = [];
    const tints = [0x7c7870, 0x6a665e, 0x8c867c, 0x786e62, 0x827e76, 0x6e6a62, 0x8a7e6e].map(L), lichen = L(0xa8a466), moss = L(0x5a6a32);
    const courses = [{ y: 0.15, h: 0.34, t: 0.64, l: [0.4, 0.66] }, { y: 0.44, h: 0.27, t: 0.58, l: [0.32, 0.56] }, { y: 0.67, h: 0.21, t: 0.52, l: [0.42, 0.74] }];
    courses.forEach((c, ci) => {
      const lens = [];
      let rem = len;
      while (rem > 1e-3) {
        let l = lens.length === 0 && ci === 1 ? c.l[0] * (0.5 + r() * 0.4) : c.l[0] + r() * (c.l[1] - c.l[0]);
        if (rem - l < c.l[0] * 0.6) l = rem;
        lens.push(l); rem -= l;
      }
      let x = 0;
      for (const l of lens) {
        const off = r() * 60, tint = tints[Math.floor(r() * tints.length)];
        const g = stoneGeo(l / 2 * 1.06, c.h / 2 * (0.92 + r() * 0.22), c.t / 2 * (0.9 + r() * 0.14), off);
        g.rotateZ((r() - 0.5) * (ci === 2 ? 0.16 : 0.08)); g.rotateY((r() - 0.5) * 0.12);
        g.translate(x + l / 2, c.y + (r() - 0.5) * 0.04, (r() - 0.5) * 0.05);
        paint(g, (px, py, pz, nx, ny) => {
          const n = fbm(px * 5 + off, py * 5, pz * 5, 2);
          let col = mulc(tint, 0.82 + 0.3 * n);
          col = mixc(col, lichen, smooth(0.15, 0.4, fbm(px * 7, py * 7 + off, pz * 7, 2)) * 0.55);
          col = mixc(col, moss, smooth(0.5, 0.95, ny) * smooth(-0.1, 0.3, n) * 0.5);
          return mulc(col, 0.72 + 0.28 * smooth(0, 0.35, py));
        });
        gs.push(g);
        x += l;
      }
    });
    gs.push(boxG(Math.max(0.1, len - 0.08), 0.62, 0.36, len / 2, 0.3, 0, L(0x3a3834)));
    return fenceGroup('fence-stone', [meshOf(boxUV(merge(gs), 1.4), mat('rock', { map: TX.rock() }))], { len, h: 0.82, thick: 0.62 });
  }
  // round 10: Dino Park's tall concrete walls with an electric fence on top (3.6 m)
  function buildDinoWall(len) {
    const r = rng(strSeed('dino' + len.toFixed(2))), gs = [], metal = [];
    const panels = Math.max(1, Math.round(len / 3)), pl = len / panels;
    for (let i = 0; i < panels; i++) {
      const x0 = i * pl, tint = mulc(L(0x9a958c), 0.9 + r() * 0.16);
      const g = boxG(pl - 0.04, 2.7, 0.42, x0 + pl / 2, 1.35, 0, tint, 2);
      paint(g, (px, py, pz) => {
        let c = mulc(tint, 0.85 + 0.15 * fbm(px * 2.2 + i, py * 2.2, pz * 2.2, 2));
        c = mixc(c, L(0x4a4a3c), smooth(0.7, 0.0, py) * 0.45);                       // grime and moss at the bottom
        c = mixc(c, L(0x5c5650), smooth(0.25, 0.45, fbm(px * 1.4 + 7, py * 4, pz, 2)) * 0.35); // rain streaks
        return c;
      });
      gs.push(g);
      // a yellow and black warning band near the top
      for (let k = 0; k < 4; k++) gs.push(boxG(pl / 8 - 0.02, 0.22, 0.44, x0 + (k * 2 + 0.5) * pl / 8, 2.45, 0, L(0xe0b020), 1));
    }
    gs.push(boxG(len, 0.12, 0.5, len / 2, 2.76, 0, L(0x7c776e), 1));
    // steel posts and the wires of the electric fence
    const posts = Math.max(2, Math.round(len / 3) + 1), step = len / (posts - 1);
    for (let i = 0; i < posts; i++) metal.push(boxG(0.08, 0.95, 0.08, i * step, 3.25, 0, L(0x3a3c40), 1));
    for (const y of [3.0, 3.3, 3.6]) metal.push(boxG(len, 0.025, 0.025, len / 2, y, 0, L(0x8a8c90), 1));
    return fenceGroup('fence-dino', [meshOf(boxUV(merge(gs), 1.4), mat('concrete', { std: true, roughness: 0.9 })), meshOf(merge(metal), mat('steel', { std: true, roughness: 0.4, metalness: 0.6 }))], { len, h: 3.7, thick: 0.5 });
  }
  const FENCE_STYLES = { rail: buildRailFence, wire: buildWireFence, stone: buildStoneWall, dino: buildDinoWall };

  // pentagon picket (pointed board) between z0 and z1, from y = 0.04 to h + tip
  function picketPrism(S, x, w, h, tip, z0, z1, c) {
    const pts = [[x - w, 0.04], [x + w, 0.04], [x + w, h], [x, h + tip], [x - w, h]];
    for (let k = 0; k < 5; k++) {
      const p = pts[k], q = pts[(k + 1) % 5];
      S.quad(new V3(p[0], p[1], z1), new V3(p[0], p[1], z0), new V3(q[0], q[1], z0), new V3(q[0], q[1], z1), c);
    }
    const P = (i, z) => new V3(pts[i][0], pts[i][1], z);
    S.tri(P(0, z1), P(1, z1), P(2, z1), c); S.tri(P(0, z1), P(2, z1), P(4, z1), c); S.tri(P(4, z1), P(2, z1), P(3, z1), c);
    S.tri(P(0, z0), P(2, z0), P(1, z0), c); S.tri(P(0, z0), P(4, z0), P(2, z0), c); S.tri(P(4, z0), P(3, z0), P(2, z0), c);
  }
  /* swinging farm gate, hinge post at x = 0, latch post at x = len. style 'split', 'rail', 'wire' or 'picket'.
     The leaf (named 'gate') swings toward -Z with a positive angle (away from someone coming from +Z).
     userData = { len, h, thick, doors } */
  function gate(len = 1.6, style = 'split') {
    len = Math.max(0.8, Math.round(len * 100) / 100);
    const st = ['split', 'rail', 'wire', 'picket'].includes(style) ? style : 'split';
    return cachedDoors('gate:' + st + ':' + len.toFixed(2), () => buildGate(len, st));
  }
  function buildGate(len, st) {
    const r = rng(strSeed('gate' + st + len.toFixed(2))), posts = [], leaf = [], dark = [], wire = [];
    const white = L(0xf2f0ea), painted = st === 'rail' || st === 'picket', dk = L(0x2a2826);
    const H = st === 'picket' ? 1.0 : st === 'rail' ? 1.3 : 1.2, PW = painted ? 0.06 : 0.075;
    for (const x of [0, len]) {
      if (painted) {
        posts.push(boxG(PW * 2, H + 0.25, PW * 2, x, (H + 0.25) / 2 - 0.1, 0, white, 1));
        posts.push(paint(place(new THREE.ConeGeometry(PW * 1.25, 0.08, 4), x, H + 0.19, 0, 0, Math.PI / 4, 0), white));
      } else {
        const c = fenceWoodC(r), g = prep(new THREE.CylinderGeometry(0.075, 0.09, H + 0.3, 7, 1));
        place(g, x, (H + 0.3) / 2 - 0.1, 0, 0, r() * 3, 0);
        posts.push(paint(g, (px, py, pz) => mulc(c, 0.75 + 0.25 * smooth(0, 0.4, py) + fbm(px * 4, py * 4, pz * 4, 1) * 0.15)));
      }
    }
    // the leaf in pivot space: hinge at local x = 0, latch end at lw
    const lw = len - 2 * PW - 0.05;
    if (st === 'split') {
      const c = fenceWoodC(r);
      const pole = (ax, ay, bx, by, rad) => tube([new V3(ax, ay, 0), new V3(bx, by, 0)], rad, { radial: 5, cap: 'both', vLen: 1.5, color: (t, a, p) => mulc(c, 0.8 + 0.2 * Math.sin(a) + fbm(p.x * 3, p.y * 3, 0, 1) * 0.15) });
      for (const y of [0.3, 0.7, 1.1]) leaf.push(pole(0.0, y, lw, y, 0.04));
      for (const x of [0.05, lw - 0.05]) leaf.push(pole(x, 0.18, x, H, 0.045));
      leaf.push(pole(0.1, 0.3, lw - 0.1, 1.1, 0.035));
    } else if (st === 'rail') {
      for (const y of [0.38, 0.78, 1.18]) leaf.push(boxG(lw, 0.15, 0.03, lw / 2, y, 0.02, white, 1));
      for (const x of [0.05, lw - 0.05]) leaf.push(boxG(0.1, H - 0.25, 0.035, x, 0.25 + (H - 0.25) / 2, -0.01, white, 1));
      leaf.push(beam(0.1, 0.38, lw - 0.1, 1.18, -0.01, 0.12, 0.03, white));
    } else if (st === 'wire') {
      const c = fenceWoodC(r);
      for (const x of [0.04, lw - 0.04]) leaf.push(boxG(0.08, H - 0.12, 0.06, x, 0.12 + (H - 0.12) / 2, 0, c, 1));
      for (const y of [0.16, H - 0.04]) leaf.push(boxG(lw, 0.08, 0.06, lw / 2, y, 0, c, 1));
      leaf.push(beam(0.08, 0.2, lw - 0.08, H - 0.08, 0.035, 0.07, 0.03, c));
      wire.push(paint(prep(new THREE.PlaneGeometry(lw - 0.16, H - 0.28)).translate(lw / 2, 0.16 + (H - 0.12) / 2 - 0.06, -0.035), L(0xb8bcc0)));
    } else {
      leaf.push(boxG(lw, 0.07, 0.04, lw / 2, 0.25, -0.04, white, 1), boxG(lw, 0.07, 0.04, lw / 2, 0.7, -0.04, white, 1));
      leaf.push(beam(0.06, 0.28, lw - 0.06, 0.67, -0.04, 0.06, 0.035, white));
      const S = soup();
      for (let x = 0.045; x < lw - 0.02; x += 0.13) picketPrism(S, x, 0.042, 0.88, 0.08, -0.02, 0.0, mulc(white, 0.95 + 0.05 * Math.sin(x * 37)));
      leaf.push(boxUV(S.geo(false), 1));
    }
    // hinges on the hinge side and a latch at the far end
    for (const y of [0.3, H - 0.2]) dark.push(boxG(0.24, 0.035, 0.012, 0.1, y, 0.045, dk), boxG(0.04, 0.08, 0.06, -0.01, y, 0, dk));
    dark.push(boxG(0.14, 0.04, 0.04, lw + 0.02, H * 0.72, 0.045, dk), boxG(0.03, 0.12, 0.05, lw - 0.03, H * 0.72, 0.04, dk));
    const woodM = painted ? mat('paint', { map: TX.wood() }) : mat('fenceWood', { map: TX.wood() });
    const pv = pivot('gate', PW + 0.01, 0, 0);
    pv.add(meshOf(boxUV(merge(leaf), 1), woodM), meshOf(merge(dark), darkMat()));
    if (wire.length) pv.add(meshOf(boxUV(merge(wire), 1 / 0.18), hexMat()));
    const grp = fenceGroup('gate-' + st, [meshOf(merge(posts), woodM), pv], { len, h: H, thick: 0.18, doors: [doorRec('gate', 'swing', 1.5)] });
    return grp;
  }

  /* ============================================================
     Farm pieces: chicken coop, run-in shelter, water trough, hay rack, goat platform, mud patch
     ============================================================ */
  /* raised red henhouse on legs (about 2.4 x 1.5 m with ramp and nest boxes): shed roof, a screened window,
     nest boxes with a lid on the -X side, a pop door on the +X side (swings in) with a cleated ramp.
     userData = { w, d, h, colliders, doors, door: point at the foot of the ramp } */
  function coop() {
    return cachedDoors('coop', () => {
      const LH = 0.45, bx0 = -0.85, bx1 = 0.65, bz0 = -0.6, bz1 = 0.6, yF = 1.45, yB = 1.22;
      const red = L(0xa8382c), white = L(0xf2efe6), walls = [], trim = [], roof = [], dark = [], wire = [];
      const yTop = (z) => lerp(yB, yF, (z - bz0) / (bz1 - bz0));
      for (const x of [bx0 + 0.05, bx1 - 0.05]) for (const z of [bz0 + 0.05, bz1 - 0.05]) trim.push(boxG(0.08, LH, 0.08, x, LH / 2, z, L(0x8a7a66)));
      walls.push(boxG(bx1 - bx0, 0.06, bz1 - bz0, (bx0 + bx1) / 2, LH - 0.03, 0, mulc(red, 0.75), 0.5));
      walls.push(wallQuadZ(bx0, bx1, LH, yF, bz1, 1, red), wallQuadZ(bx0, bx1, LH, yB, bz0, -1, red));
      walls.push(polyX([[bz1, LH], [bz0, LH], [bz0, yB], [bz1, yF]], bx0, -1, red));
      // +X wall around the pop door
      const pz0 = -0.16, pz1 = 0.16, ph = LH + 0.38;
      walls.push(polyX([[bz1, LH], [pz1, LH], [pz1, yTop(pz1)], [bz1, yF]], bx1, 1, red));
      walls.push(polyX([[pz0, LH], [bz0, LH], [bz0, yB], [pz0, yTop(pz0)]], bx1, 1, red));
      walls.push(polyX([[pz1, ph], [pz0, ph], [pz0, yTop(pz0)], [pz1, yTop(pz1)]], bx1, 1, red));
      for (const x of [bx0, bx1]) for (const z of [bz0, bz1]) trim.push(boxG(0.07, yTop(z) - LH, 0.07, x, (LH + yTop(z)) / 2, z, white));
      trim.push(boxG(0.05, 0.05, pz1 - pz0 + 0.1, bx1 + 0.02, ph + 0.025, 0, white));
      for (const z of [pz0 - 0.025, pz1 + 0.025]) trim.push(boxG(0.05, ph - LH, 0.05, bx1 + 0.02, (LH + ph) / 2, z, white));
      // screened window on the front
      dark.push(boxG(0.36, 0.26, 0.01, -0.3, 1.0, bz1 + 0.002, L(0x1e1a16)));
      wire.push(paint(prep(new THREE.PlaneGeometry(0.36, 0.26)).translate(-0.3, 1.0, bz1 + 0.012), L(0x9a9ea2)));
      trim.push(boxG(0.44, 0.04, 0.04, -0.3, 1.15, bz1 + 0.02, white), boxG(0.44, 0.04, 0.04, -0.3, 0.85, bz1 + 0.02, white), boxG(0.04, 0.3, 0.04, -0.5, 1.0, bz1 + 0.02, white), boxG(0.04, 0.3, 0.04, -0.1, 1.0, bz1 + 0.02, white));
      // shed roof sloping to the back
      const ra = Math.atan2(yF - yB, bz1 - bz0), rl = Math.hypot(yF - yB, bz1 - bz0) + 0.32;
      const rg = prep(new THREE.BoxGeometry(bx1 - bx0 + 0.26, 0.05, rl)); rg.rotateX(-ra); rg.translate((bx0 + bx1) / 2, (yF + yB) / 2 + 0.05, 0);
      roof.push(paint(rg, L(0x4a4a4e)));
      // nest boxes on the -X side with a sloped lid and hinges
      walls.push(boxG(0.36, 0.43, 0.84, bx0 - 0.18, LH + 0.335, 0, red, 0.5));
      const lid = prep(new THREE.BoxGeometry(0.44, 0.04, 0.92)); lid.rotateZ(0.28); lid.translate(bx0 - 0.17, LH + 0.6, 0);
      roof.push(paint(lid, L(0x4a4a4e)));
      for (const z of [-0.25, 0.25]) dark.push(boxG(0.1, 0.02, 0.06, bx0 - 0.02, LH + 0.66, z, L(0x2a2826)));
      for (const z of [-0.36, 0.36]) trim.push(boxUV(beam(bx0, LH + 0.02, bx0 - 0.3, LH + 0.12, z, 0.05, 0.05, L(0x8a7a66)), 1));
      // ramp with cleats down from the pop door
      const rL = Math.hypot(0.62, LH), rA = Math.atan2(LH, 0.62);
      const rp = prep(new THREE.BoxGeometry(rL, 0.03, 0.26)); rp.rotateZ(-rA); rp.translate(bx1 + 0.31, LH / 2 + 0.005, 0);
      trim.push(boxUV(paint(rp, L(0x9a8064)), 1));
      for (let k = 1; k <= 5; k++) { const t = k / 6, g = boxG(0.025, 0.02, 0.24, 0, 0, 0, L(0x8a7058)); g.rotateZ(-rA); trim.push(g.translate(bx1 + 0.62 * t, LH * (1 - t) + 0.03, 0)); }
      // dark inside behind the pop door
      const hall = hallGeo(-(pz1 - pz0) / 2 - 0.06, (pz1 - pz0) / 2 + 0.02, LH, ph, 0, 0.45, { glow: 0, rug: false, inner: false, wall: 0x2a1e16, floor: 0x5a4a2a });
      hall.rotateY(Math.PI / 2); hall.translate(bx1 - 0.003, 0, 0);
      const grp = new THREE.Group();
      grp.name = 'coop';
      grp.add(meshOf(boxUV(merge(walls), 0.5), mat('barnBoards', { map: TX.boards() })));
      grp.add(meshOf(merge(trim), mat('paint', { map: TX.wood() })));
      grp.add(meshOf(boxUV(merge(roof), 1), mat('shingle', { map: TX.shingle() })));
      grp.add(meshOf(merge(dark), darkMat()));
      grp.add(meshOf(boxUV(merge(wire), 1 / 0.2), wireMat()));
      grp.add(meshOf(hall, mat('windowGlow', { emissive: 0xffbb66, glow: 'night' }), false, false));
      // pop door: hinged at its back edge (pz0), panel along +z, swings in (toward -x)
      const pd = [boxG(0.3, 0.37, 0.025, 0.155, 0.185, 0, mulc(red, 0.9), 0.5), beam(0.03, 0.04, 0.28, 0.33, -0.02, 0.04, 0.015, white), boxG(0.3, 0.035, 0.015, 0.155, 0.03, -0.02, white), boxG(0.3, 0.035, 0.015, 0.155, 0.345, -0.02, white), boxG(0.03, 0.03, 0.03, 0.27, 0.19, -0.03, L(0x2a2826))];
      const pv = pivot('coopDoor', bx1 + 0.012, LH + 0.005, pz0, -Math.PI / 2);
      pv.add(meshOf(boxUV(merge(pd), 0.5), mat('barnBoards', { map: TX.boards() })));
      grp.add(pv);
      grp.userData = {
        w: 2.4, d: 1.5, h: yF + 0.1,
        colliders: [{ box: true, x: (bx0 - 0.38 + bx1 + 0.03) / 2, z: 0, hw: (bx1 + 0.03 - bx0 + 0.38) / 2, hd: (bz1 - bz0) / 2 + 0.05, rot: 0 }],
        doors: [doorRec('coopDoor', 'swing', -1.4, -Math.PI / 2)],
        door: { x: bx1 + 0.9, z: 0 },
      };
      return grp;
    });
  }
  /* three-sided run-in shelter for horses, goats or pigs, open on +Z: 4 x 3 m, 2.6 m at the front,
     plank walls, a corrugated metal roof sloping to the back and straw bedding. userData = { w, d, h, colliders, inside } */
  function shelter() {
    return cachedGroup('shelter', () => {
      const W = 4, D = 3, hw = W / 2, hd = D / 2, yF = 2.6, yB = 2.1, t = 0.08;
      const wc = L(0x8a5a3a), kick = L(0x5e4430), post = L(0x6a5442), walls = [], wood = [], top = soup(), under = soup();
      const yAt = (z) => lerp(yB, yF, (z + hd) / D);
      walls.push(boxG(W, yB, t, 0, yB / 2, -hd + t / 2, wc, 0.5));
      for (const s of [-1, 1]) {
        walls.push(boxG(t, yB, D - t, s * (hw - t / 2), yB / 2, t / 2, wc, 0.5));
        for (const o of [1, -1]) walls.push(polyX([[hd, yB], [-hd + t, yB], [-hd + t, yAt(-hd + t)], [hd, yF]], s * (hw - t / 2) + o * t / 2, o, wc));
        // darker kick boards inside
        walls.push(boxG(0.03, 1.0, D - t - 0.2, s * (hw - t - 0.015), 0.5, t / 2 - 0.1, kick, 0.5));
        wood.push(boxG(0.14, yF, 0.14, s * (hw - 0.07), yF / 2, hd - 0.07, post, 1.2));
      }
      walls.push(boxG(W - 2 * t, 1.0, 0.03, 0, 0.5, -hd + t + 0.015, kick, 0.5));
      wood.push(boxG(W, 0.18, 0.12, 0, yF - 0.12, hd - 0.07, post, 1.2), boxG(W, 0.14, 0.1, 0, yB - 0.08, -hd + t + 0.05, post, 1.2));
      for (const s of [-1, 1]) wood.push(boxUV(beam(s * (hw - 0.07), yF - 0.75, s * (hw - 0.6), yF - 0.2, hd - 0.07, 0.1, 0.1, post), 1.2));
      // corrugated roof: zigzag ridges running down the slope
      const rz0 = -hd - 0.3, rz1 = hd + 0.4, ry0 = yAt(rz0) + 0.08, ry1 = yAt(rz1) + 0.08, rx0 = -hw - 0.25, rx1 = hw + 0.25;
      const n = Math.round((rx1 - rx0) / 0.038), dkU = L(0x4a4440);
      for (let i = 0; i < n; i++) {
        const xa = lerp(rx0, rx1, i / n), xb = lerp(rx0, rx1, (i + 1) / n), oa = (i % 2) * 0.025, ob = ((i + 1) % 2) * 0.025;
        const c = (x, z) => mixc(L(0xb0b4b8), L(0x8a5a3a), smooth(0.25, 0.75, fbm(x * 1.5, 0, z * 3, 2) + 0.2) * 0.45);
        const a = new V3(xa, ry1 + oa, rz1), b = new V3(xb, ry1 + ob, rz1), cc = new V3(xb, ry0 + ob, rz0), d = new V3(xa, ry0 + oa, rz0);
        quadTo(top, a, b, cc, d, new V3(0, 1, 0), c(xa, rz1), c(xb, rz1), c(xb, rz0), c(xa, rz0));
        quadTo(under, a, b, cc, d, new V3(0, -1, 0), dkU);
      }
      const grp = new THREE.Group();
      grp.name = 'shelter';
      grp.add(meshOf(boxUV(merge(walls), 0.5), mat('barnBoards', { map: TX.boards() })));
      grp.add(meshOf(merge(wood), mat('fenceWood', { map: TX.wood() })));
      grp.add(meshOf(boxUV(top.geo(true), 1.5), galvMat()));
      grp.add(meshOf(under.geo(false), darkMat()));
      grp.add(meshOf(strawBed(-hw + t + 0.05, hw - t - 0.05, -hd + t + 0.05, hd - 0.25, 33, 0.04), mat('straw', { map: TX.straw() }), true, true));
      grp.userData = {
        w: W, d: D, h: yF + 0.15,
        colliders: [{ box: true, x: 0, z: -hd + t / 2, hw, hd: t / 2 + 0.05, rot: 0 }, { box: true, x: -hw + t / 2, z: 0, hw: t / 2 + 0.05, hd, rot: 0 }, { box: true, x: hw - t / 2, z: 0, hw: t / 2 + 0.05, hd, rot: 0 }],
        inside: { x: 0, z: 0, hw: hw - 0.2, hd: hd - 0.2 },
      };
      return grp;
    });
  }
  /* galvanized oval stock tank, len long (x), 0.62 wide, 0.55 tall, with ribs, a rolled rim and water at y = 0.45.
     Returns fresh geometries { galv, water } (used by trough() and the barn interior). */
  function troughParts(len) {
    const R = 0.31, a = Math.max(0, len / 2 - R), Ht = 0.55, wy = 0.45, seg = 9, inset = 0.014;
    const per = [];
    for (let i = 0; i <= seg; i++) { const t = -Math.PI / 2 + (i / seg) * Math.PI; per.push({ x: a + Math.cos(t) * R, z: Math.sin(t) * R, nx: Math.cos(t), nz: Math.sin(t) }); }
    for (let i = 0; i <= seg; i++) { const t = Math.PI / 2 + (i / seg) * Math.PI; per.push({ x: -a + Math.cos(t) * R, z: Math.sin(t) * R, nx: Math.cos(t), nz: Math.sin(t) }); }
    const rows = [[0, 0], [0.08, 0], [0.1, 0.012], [0.12, 0], [0.26, 0], [0.28, 0.012], [0.3, 0], [0.44, 0], [0.46, 0.01], [0.48, 0], [Ht, 0]];
    const outer = soup(), inner = soup(), N = per.length;
    const col = (x, y, z) => mulc(L(0xc0c4c8), 0.85 + 0.15 * fbm(x * 4, y * 4, z * 4, 2));
    for (let i = 0; i < N; i++) {
      const p = per[i], q = per[(i + 1) % N], nrm = new V3(p.nx + q.nx, 0, p.nz + q.nz).normalize();
      for (let j = 0; j < rows.length - 1; j++) {
        const [y0, b0] = rows[j], [y1, b1] = rows[j + 1];
        const A = new V3(p.x + p.nx * b0, y0, p.z + p.nz * b0), Bv = new V3(q.x + q.nx * b0, y0, q.z + q.nz * b0), Cv = new V3(q.x + q.nx * b1, y1, q.z + q.nz * b1), Dv = new V3(p.x + p.nx * b1, y1, p.z + p.nz * b1);
        quadTo(outer, A, Bv, Cv, Dv, nrm, col(A.x, A.y, A.z), col(Bv.x, Bv.y, Bv.z), col(Cv.x, Cv.y, Cv.z), col(Dv.x, Dv.y, Dv.z));
      }
      const ic = mulc(L(0x8a8e92), 0.9), A = new V3(p.x - p.nx * inset, 0.03, p.z - p.nz * inset), Bv = new V3(q.x - q.nx * inset, 0.03, q.z - q.nz * inset);
      quadTo(inner, A, Bv, new V3(Bv.x, Ht, Bv.z), new V3(A.x, Ht, A.z), nrm.clone().negate(), ic, ic, mulc(ic, 1.15), mulc(ic, 1.15));
    }
    const rimPts = per.map((p) => new V3(p.x - p.nx * inset * 0.5, Ht, p.z - p.nz * inset * 0.5));
    rimPts.push(rimPts[0].clone());
    const rim = tube(rimPts, 0.016, { radial: 5, color: () => L(0xccd0d4) });
    const plug = paint(prep(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8)).rotateZ(Math.PI / 2).translate(len / 2 + 0.01, 0.06, 0), L(0x6a6a66));
    const galv = boxUV(merge([outer.geo(true), inner.geo(true), rim, plug]), 2);
    const W = soup(), up = new V3(0, 1, 0), wc = L(0x40707e), ctr = new V3(0, wy, 0);
    for (let i = 0; i < N; i++) {
      const p = per[i], q = per[(i + 1) % N];
      const A = new V3(p.x - p.nx * inset, wy, p.z - p.nz * inset), Bv = new V3(q.x - q.nx * inset, wy, q.z - q.nz * inset);
      const f = new V3().subVectors(A, ctr).cross(new V3().subVectors(Bv, ctr));
      if (f.dot(up) >= 0) W.tri(ctr, A, Bv, mulc(wc, 0.8), wc, wc); else W.tri(ctr, Bv, A, mulc(wc, 0.8), wc, wc);
    }
    const waterG = W.geo(false);
    const wn = waterG.attributes.normal.array;
    for (let i = 0; i < wn.length; i += 3) { wn[i] = 0; wn[i + 1] = 1; wn[i + 2] = 0; }
    return { galv, water: waterG };
  }
  function trough(len = 1.8) {
    len = Math.max(0.8, Math.round(len * 10) / 10);
    return cachedGroup('trough' + len.toFixed(1), () => {
      const p = troughParts(len), grp = new THREE.Group();
      grp.name = 'trough';
      grp.add(meshOf(p.galv, galvMat()), meshOf(p.water, waterMat(), false, true));
      grp.userData = { len, w: 0.64, h: 0.56, water: { x: 0, z: 0, y: 0.45 }, colliders: [{ box: true, x: 0, z: 0, hw: len / 2 + 0.02, hd: 0.33, rot: 0 }] };
      return grp;
    });
  }
  /* standing wooden V hay feeder (1.7 x 0.9 m) full of hay, with some spilled under it */
  function hayRack() {
    return cachedGroup('hayRack', () => {
      const L2 = 0.8, yb = 0.45, yt = 1.12, zt = 0.42, r = rng(4747), wood = [], hay = [];
      const wc = () => fenceWoodC(r);
      for (const x of [-L2, L2]) for (const z of [-zt, zt]) wood.push(boxG(0.09, yt + 0.08, 0.09, x, (yt + 0.08) / 2, z, wc(), 1.5));
      for (const z of [-zt, zt]) wood.push(boxG(2 * L2, 0.08, 0.06, 0, yt, z, wc(), 1.5), boxG(2 * L2, 0.08, 0.06, 0, 0.22, z, wc(), 1.5));
      for (const x of [-L2, L2]) {
        wood.push(boxG(0.06, 0.08, 2 * zt, x, 0.22, 0, wc(), 1.5));
        const c = wc();
        for (const o of [1, -1]) wood.push(polyX([[-zt, yt], [zt, yt], [0, yb]], x + o * 0.02, o, c));
      }
      wood.push(boxG(2 * L2, 0.06, 0.06, 0, yb, 0, wc(), 1.5));
      for (let x = -L2 + 0.13; x < L2 - 0.06; x += 0.13) for (const s of [-1, 1]) wood.push(beam(0, yb, s * zt, yt, 0, 0.035, 0.03, wc(), 'z').translate(x, 0, 0));
      const hc = (x, y, z) => mixc(L(0xa08a40), L(0xdcc47a), clamp(0.5 + fbm(x * 6, y * 6, z * 6, 2) * 1.2, 0, 1));
      const mound = blob({ x: 0, y: yt - 0.12, z: 0, r: 0.5, sx: 1.55, sy: 0.42, sz: 0.72, detail: 2, amp: 0.25, fq: 2.5, off: 3 });
      hay.push(boxUV(paint(mound, hc), 1.6));
      for (const [x, z, rr] of [[-0.3, 0.6, 0.4], [0.45, -0.6, 0.32]]) hay.push(boxUV(paint(strawPatch(x, z, rr, x * 7 + z), hc), 1.6));
      for (let i = 0; i < 30; i++) {
        const x = (r() - 0.5) * 1.5, s = r() < 0.5 ? -1 : 1, y = yb + 0.15 + r() * (yt - yb), z = s * zt * (y - yb) / (yt - yb);
        hay.push(paint(prep(new THREE.BoxGeometry(0.006, 0.006, 0.12 + r() * 0.1)).rotateX(s * (0.3 + r() * 0.9)).rotateY((r() - 0.5) * 0.8).translate(x, y, z), mixc(L(0xb09a50), L(0xe6d08a), r())));
      }
      const grp = new THREE.Group();
      grp.name = 'hayRack';
      grp.add(meshOf(boxUV(merge(wood), 1.5), mat('fenceWood', { map: TX.wood() })));
      grp.add(meshOf(merge(hay), mat('straw', { map: TX.straw() })));
      grp.userData = { w: 1.7, d: 0.95, h: 1.3, colliders: [{ box: true, x: 0, z: 0, hw: 0.86, hd: 0.47, rot: 0 }] };
      return grp;
    });
  }
  /* goat climbing toy: a big wooden cable spool on end (top at 0.7 m) with a cleated ramp, and a crate step.
     userData = { w, d, h, top: { x, z, y, r }, step: { x, z, y, hw, hd }, ramp: { x0, x1, z, w }, colliders } */
  function goatPlatform() {
    return cachedGroup('goatPlatform', () => {
      const R = 0.62, Hh = 0.7, wood = [], dark = [], ply = L(0xc8a878);
      const disc = (y, h) => boxUV(paint(prep(new THREE.CylinderGeometry(R, R, h, 20, 1)).translate(0, y + h / 2, 0), (x, yy, z) => mulc(ply, 0.85 + 0.15 * fbm(x * 3, yy * 3, z * 3, 2) + 0.05 * Math.sin(Math.hypot(x, z) * 40))), 1.5);
      wood.push(disc(0, 0.07), disc(Hh - 0.07, 0.07));
      wood.push(boxUV(paint(prep(new THREE.CylinderGeometry(0.3, 0.3, Hh - 0.14, 14, 1, true)).translate(0, Hh / 2, 0), mulc(ply, 0.72)), 1.5));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; dark.push(paint(prep(new THREE.CylinderGeometry(0.022, 0.022, 0.015, 6)).translate(Math.cos(a) * 0.45, Hh + 0.007, Math.sin(a) * 0.45), L(0x3a3a3a))); }
      // ramp plank from the top edge down to the ground, with cleats
      const xa = R - 0.15, xb = R + 0.72, rl = Math.hypot(xb - xa, Hh + 0.02), ra = Math.atan2(Hh + 0.02, xb - xa);
      const pl = prep(new THREE.BoxGeometry(rl, 0.04, 0.34)); pl.rotateZ(-ra); pl.translate((xa + xb) / 2, (Hh + 0.02) / 2 + 0.02, 0);
      wood.push(boxUV(paint(pl, L(0x9a7a56)), 1.5));
      for (let k = 1; k <= 5; k++) { const t = k / 6, g = boxG(0.03, 0.025, 0.32, 0, 0, 0, L(0x7a6046)); g.rotateZ(-ra); wood.push(g.translate(lerp(xa, xb, t), (Hh + 0.02) * (1 - t) + 0.05, 0)); }
      // crate step
      const sx = -0.75, sz = 0.45, sh = 0.35;
      wood.push(boxG(0.45, sh, 0.45, sx, sh / 2, sz, L(0xa88a62), 1.5));
      for (let k = 0; k < 3; k++) wood.push(boxG(0.46, 0.012, 0.46, sx, 0.06 + k * 0.12, sz, L(0x7a6046)));
      const grp = new THREE.Group();
      grp.name = 'goatPlatform';
      grp.add(meshOf(merge(wood), mat('fenceWood', { map: TX.wood() })), meshOf(merge(dark), darkMat()));
      grp.userData = {
        w: 2.1, d: 1.3, h: Hh, top: { x: 0, z: 0, y: Hh, r: R - 0.05 }, step: { x: sx, z: sz, y: sh, hw: 0.22, hd: 0.22 },
        ramp: { x0: xb, x1: xa, z: 0, w: 0.34 },
        colliders: [{ x: 0, z: 0, r: R }, { box: true, x: sx, z: sz, hw: 0.23, hd: 0.23, rot: 0 }],
      };
      return grp;
    });
  }
  /* flat muddy patch about r in radius for a pig pen: irregular edge, slight lumps, wet glossy puddles, 1 to 3 cm high */
  function mudPatch(r = 1.5) {
    r = Math.max(0.3, Math.round(r * 10) / 10);
    return cachedGroup('mud' + r.toFixed(1), () => {
      const R = rng(strSeed('mud' + r.toFixed(1))), off = R() * 50, rings = 6, seg = 30, S = soup(), Wp = soup(), up = new V3(0, 1, 0);
      const edge = (a) => r * (0.84 + 0.26 * fbm(Math.cos(a) * 1.3 + off, Math.sin(a) * 1.3, off * 0.3, 2) + 0.05 * Math.sin(a * 3 + off));
      const P = (k, i) => {
        const a = (i / seg) * TAU, t = k / rings, rr = edge(a) * t, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        const lump = fbm(x * 2.5 + off, 0.5, z * 2.5, 2);
        return new V3(x, 0.004 + (1 - t * t) * (0.012 + 0.012 * lump), z);
      };
      const col = (p) => {
        const d = Math.hypot(p.x, p.z) / r, n = fbm(p.x * 3 + off, 1.5, p.z * 3, 2);
        let c = mixc(L(0x3a2818), L(0x6e5234), smooth(0.45, 1.0, d + n * 0.35));
        return mixc(c, L(0x8a7050), smooth(0.25, 0.45, n) * smooth(0.5, 1.0, d) * 0.6);
      };
      for (let k = 0; k < rings; k++) for (let i = 0; i < seg; i++) {
        const a = P(k, i), b = P(k + 1, i), c = P(k + 1, i + 1), d = P(k, i + 1);
        if (k === 0) quadTo(S, a, b, c, c, up, col(a), col(b), col(c), col(c));
        else quadTo(S, a, b, c, d, up, col(a), col(b), col(c), col(d));
      }
      // wet puddles
      const np = 2 + Math.floor(r * 1.5);
      for (let j = 0; j < np; j++) {
        const ang = R() * TAU, dist = R() * r * 0.45, cx = Math.cos(ang) * dist, cz = Math.sin(ang) * dist, pr = r * (0.16 + R() * 0.14), po = R() * 20, ps = 14;
        const ctr = new V3(cx, 0.021, cz), wc = L(0x2a221c);
        for (let i = 0; i < ps; i++) {
          const a0 = (i / ps) * TAU, a1 = ((i + 1) / ps) * TAU, rr0 = pr * (0.75 + 0.4 * fbm(Math.cos(a0) + po, Math.sin(a0), 0, 2)), rr1 = pr * (0.75 + 0.4 * fbm(Math.cos(a1) + po, Math.sin(a1), 0, 2));
          Wp.tri(ctr, new V3(cx + Math.cos(a1) * rr1, 0.021, cz + Math.sin(a1) * rr1), new V3(cx + Math.cos(a0) * rr0, 0.021, cz + Math.sin(a0) * rr0), wc, wc, wc);
        }
      }
      const mudG = boxUV(S.geo(true), 1.2), pud = Wp.geo(false);
      const pn = pud.attributes.normal.array;
      for (let i = 0; i < pn.length; i += 3) { pn[i] = 0; pn[i + 1] = 1; pn[i + 2] = 0; }
      const grp = new THREE.Group();
      grp.name = 'mud';
      grp.add(meshOf(mudG, mat('mud', { map: TX.soil(), std: true, roughness: 0.5 }), false, true), meshOf(pud, mat('puddle', { std: true, roughness: 0.05, metalness: 0.1 }), false, true));
      grp.userData = { r };
      return grp;
    });
  }

  /* ============================================================
     School, playground, traps, adoption fair and things people carry
     ============================================================ */
  const FONT = (n) => `bold ${n}px Grandstander, 'Trebuchet MS', 'Arial Rounded MT Bold', Verdana, sans-serif`;
  const CHALK = (n) => `bold ${n}px 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', 'Trebuchet MS', sans-serif`;
  function rrect(c, x, y, w, h, rad) {
    c.beginPath(); c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad); c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad); c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }
  function heartPath(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y + s * 0.4);
    c.bezierCurveTo(x - s * 0.7, y - s * 0.05, x - s * 0.35, y - s * 0.6, x, y - s * 0.2);
    c.bezierCurveTo(x + s * 0.35, y - s * 0.6, x + s * 0.7, y - s * 0.05, x, y + s * 0.4);
    c.closePath();
  }
  const strokePts = (c, p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  // a color given as 0xRRGGBB or a CSS color string
  function hexOf(c, def) {
    if (typeof c === 'number' && isFinite(c)) return Math.floor(c) & 0xffffff;
    if (typeof c === 'string' && c) return new THREE.Color(c).getHex();
    return def;
  }
  // copy a plain { name } record and look its object up by name on this clone
  const byName = (g, rec) => Object.assign({}, rec, { obj: g.getObjectByName(rec.name) || null });
  const plasticMat = () => mat('plastic', { std: true, roughness: 0.4 });
  const brassMat = () => mat('brass', { std: true, roughness: 0.35, metalness: 0.45 });
  const paintMetalMat = () => mat('paintMetal', { std: true, roughness: 0.45, metalness: 0.15 });
  const carrotMat = () => mat('carrotProp', { std: true, roughness: 0.6, side: THREE.DoubleSide });

  /* ---------- textures: chalkboard, alphabet cards, kids' drawings, gingham, wicker ---------- */
  TX.chalkboard = () => canvasTex('chalkboard', 1024, 342, (c, w, h, r) => {
    c.fillStyle = '#2d4a3b'; c.fillRect(0, 0, w, h);
    // old eraser smudges
    for (let i = 0; i < 30; i++) {
      c.fillStyle = `rgba(215,232,222,${0.02 + r() * 0.045})`;
      c.beginPath(); c.ellipse(r() * w, r() * h, 50 + r() * 150, 12 + r() * 30, (r() - 0.5) * 0.4, 0, TAU); c.fill();
    }
    const chalk = (col, lw) => { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; };
    const ell = (x, y, rx, ry, rot = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.stroke(); };
    const dot = (x, y, rr) => { c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); };
    // big A B C with the small letters under them
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = CHALK(150);
    [['A', '#f6f4ea'], ['B', '#f6e08a'], ['C', '#f6b4c4']].forEach(([ch, col], i) => { c.fillStyle = col; c.fillText(ch, 95 + i * 140, 118); });
    c.font = CHALK(64); c.fillStyle = 'rgba(246,244,234,0.92)'; c.fillText('a    b    c', 235, 250);
    chalk('rgba(246,244,234,0.8)', 4); strokePts(c, [40, 302, 430, 302]);
    // a bunny
    chalk('#f4f2e8', 5);
    ell(560, 252, 46, 36); ell(560, 194, 27, 25); ell(546, 134, 9, 32, -0.12); ell(574, 134, 9, 32, 0.12); ell(609, 268, 10, 10);
    dot(551, 190, 3.5); dot(569, 190, 3.5); dot(560, 201, 3);
    strokePts(c, [540, 204, 516, 200]); strokePts(c, [540, 208, 516, 212]); strokePts(c, [580, 204, 604, 200]); strokePts(c, [580, 208, 604, 212]);
    // a cat
    chalk('#f6e08a', 5);
    ell(712, 254, 40, 46); ell(712, 182, 33, 30);
    strokePts(c, [686, 168, 690, 134, 706, 154]); strokePts(c, [718, 154, 734, 134, 738, 168]);
    dot(701, 178, 3.5); dot(723, 178, 3.5);
    strokePts(c, [684, 192, 656, 186]); strokePts(c, [684, 198, 656, 202]); strokePts(c, [740, 192, 768, 186]); strokePts(c, [740, 198, 768, 202]);
    c.beginPath(); c.moveTo(750, 282); c.quadraticCurveTo(806, 272, 792, 222); c.stroke();
    // a fish with bubbles
    chalk('#a8d8f0', 5);
    ell(872, 112, 50, 26); strokePts(c, [920, 112, 958, 86, 958, 138, 920, 112]); dot(848, 106, 4);
    ell(808, 80, 6, 6); ell(794, 56, 8, 8);
    // a bird
    chalk('#f6b4c4', 5);
    ell(884, 254, 34, 28); ell(916, 222, 17, 16); strokePts(c, [930, 218, 950, 224, 931, 229]); dot(919, 218, 3);
    c.beginPath(); c.arc(876, 252, 18, 0.2, 2.6); c.stroke(); strokePts(c, [874, 282, 870, 304]); strokePts(c, [894, 282, 898, 304]);
    // a sun in the corner
    chalk('#f6e08a', 4);
    ell(990, 40, 20, 20);
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; strokePts(c, [990 + Math.cos(a) * 28, 40 + Math.sin(a) * 28, 990 + Math.cos(a) * 38, 40 + Math.sin(a) * 38]); }
    // chalk grain: tiny board colored specks over everything
    for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(45,74,59,${0.25 + r() * 0.35})`; c.fillRect(r() * w, r() * h, 1 + r() * 1.5, 1 + r()); }
    const g = c.createLinearGradient(0, h - 26, 0, h); g.addColorStop(0, 'rgba(230,240,232,0)'); g.addColorStop(1, 'rgba(230,240,232,0.12)');
    c.fillStyle = g; c.fillRect(0, h - 26, w, 26);
  }, { srgb: true, clamp: true });
  // alphabet cards hanging from a string (alpha cut between the cards)
  TX.alphabet = () => canvasTex('alphabet', 2048, 96, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const cols = ['#e0405a', '#f28a3a', '#e8b830', '#4aa860', '#3a8ad0', '#8a5ac8'], n = 26, cw = w / n;
    c.fillStyle = '#5a4a3a'; c.fillRect(0, 6, w, 3);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const x = i * cw;
      c.fillStyle = cols[i % cols.length]; rrect(c, x + 4, 12, cw - 8, h - 16, 9); c.fill();
      c.fillStyle = '#fffaf0'; c.font = FONT(46); c.fillText(String.fromCharCode(65 + i), x + cw * 0.36, h * 0.56);
      c.font = FONT(28); c.fillText(String.fromCharCode(97 + i), x + cw * 0.77, h * 0.65);
    }
  }, { srgb: true, clamp: true });
  // four crayon drawings (2 x 2 atlas): a house, a flower, a cat, a rainbow
  TX.kidArt = () => canvasTex('kidArt', 256, 256, (c, w, h) => {
    const q = 128;
    [['#fbf8ee', 0, 0], ['#fdf2f4', q, 0], ['#f0f6fb', 0, q], ['#fbf9ec', q, q]].forEach(([bg, x, y]) => { c.fillStyle = bg; c.fillRect(x, y, q, q); });
    c.lineCap = 'round'; c.lineJoin = 'round';
    const cr = (col, lw) => { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw; };
    const disc = (x, y, rr) => { c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); };
    // a house under the sun
    cr('#4aa040', 6); strokePts(c, [6, 112, 122, 112]);
    cr('#f0d080', 2); c.fillRect(30, 62, 50, 48); cr('#c8463a', 4); c.strokeRect(30, 62, 50, 48);
    c.beginPath(); c.moveTo(22, 64); c.lineTo(55, 34); c.lineTo(88, 64); c.closePath(); c.fill();
    cr('#7a4a2a', 2); c.fillRect(50, 84, 13, 26); cr('#4a8ad0', 2); c.fillRect(36, 70, 11, 11);
    cr('#f2c43a', 4); disc(104, 24, 12);
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; strokePts(c, [104 + Math.cos(a) * 16, 24 + Math.sin(a) * 16, 104 + Math.cos(a) * 23, 24 + Math.sin(a) * 23]); }
    // a flower
    cr('#4aa040', 5); strokePts(c, [192, 120, 192, 56]); c.beginPath(); c.ellipse(178, 92, 12, 5, 0.5, 0, TAU); c.fill(); c.beginPath(); c.ellipse(206, 82, 12, 5, -0.5, 0, TAU); c.fill();
    strokePts(c, [140, 122, 146, 108]); strokePts(c, [150, 122, 154, 110]); strokePts(c, [232, 122, 236, 108]); strokePts(c, [244, 122, 246, 110]);
    cr('#e870a0', 2); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; disc(192 + Math.cos(a) * 15, 46 + Math.sin(a) * 15, 10); }
    cr('#f2c43a', 2); disc(192, 46, 8);
    // a cat
    cr('#f0903a', 2); c.beginPath(); c.ellipse(64, 222, 30, 22, 0, 0, TAU); c.fill(); disc(64, 178, 24);
    c.beginPath(); c.moveTo(44, 168); c.lineTo(46, 144); c.lineTo(60, 158); c.fill(); c.beginPath(); c.moveTo(84, 168); c.lineTo(82, 144); c.lineTo(68, 158); c.fill();
    cr('#f0903a', 7); c.beginPath(); c.moveTo(92, 226); c.quadraticCurveTo(118, 220, 108, 196); c.stroke();
    cr('#2a2a2a', 3); disc(56, 176, 3); disc(72, 176, 3); strokePts(c, [40, 184, 24, 180]); strokePts(c, [40, 188, 24, 192]); strokePts(c, [88, 184, 104, 180]); strokePts(c, [88, 188, 104, 192]);
    cr('#8a5ac8', 2); c.font = FONT(18); c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('MY CAT', 6, 134);
    // a rainbow with clouds
    ['#e0405a', '#f28a3a', '#f2c43a', '#4aa860', '#3a8ad0'].forEach((col, k) => { cr(col, 9); c.beginPath(); c.arc(192, 238, 82 - k * 10, Math.PI, TAU); c.stroke(); });
    cr('#c8d8e8', 2); for (const [x, y, rr] of [[136, 234, 14], [150, 238, 12], [234, 234, 14], [248, 238, 12]]) disc(x, y, rr);
  }, { srgb: true, clamp: true });
  // red and white gingham check (colored)
  TX.gingham = () => canvasTex('gingham', 32, 32, (c, w, h) => {
    c.fillStyle = '#fbfaf6'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(204,40,48,0.55)'; c.fillRect(0, 0, w / 2, h); c.fillRect(0, 0, w, h / 2);
  }, { srgb: true });
  // basket weave: over and under strips
  TX.weave = () => canvasTex('weave', 64, 64, (c, w, h, r) => {
    c.fillStyle = gray(0.35); c.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * s, y = j * s, hor = (i + j) % 2 === 0;
      const g = hor ? c.createLinearGradient(0, y, 0, y + s) : c.createLinearGradient(x, 0, x + s, 0);
      g.addColorStop(0, gray(0.55)); g.addColorStop(0.5, gray(0.98)); g.addColorStop(1, gray(0.6));
      c.fillStyle = g;
      if (hor) c.fillRect(x, y + 1.5, s, s - 3); else c.fillRect(x + 1.5, y, s - 3, s);
      for (let k = 0; k < 3; k++) { c.fillStyle = gray(0.7 + r() * 0.2, 0.4); if (hor) c.fillRect(x, y + 3 + r() * (s - 6), s, 1); else c.fillRect(x + 3 + r() * (s - 6), y, 1, s); }
    }
  });

  // a pulled carrot: the root hangs down -Y from its shoulder at the origin, a short leafy top points up
  function carrotGeo(len, r, tops = 3) {
    const rad = len * 0.16, pts = [[0, -len]];
    for (let i = 1; i <= 5; i++) { const t = i / 5; pts.push([rad * Math.pow(t, 0.7), -len * (1 - t)]); }
    pts.push([rad * 0.7, len * 0.035], [0, len * 0.05]);
    const root = paint(lathe(pts, 5), (x, y) => (y > len * 0.02 ? L(0x8a9a3a) : mulc(L(0xe8761c), 0.78 + 0.22 * clamp(1 + y / len, 0, 1))));
    const S = soup(), stalks = [];
    for (let i = 0; i < tops; i++) {
      const a = (i / tops) * TAU + r() * 0.6, d = new V3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize(), tl = len * (0.55 + r() * 0.35);
      const base = new V3(0, len * 0.04, 0), end = base.clone().addScaledVector(d, tl);
      stalks.push(tube([base, end], 0.0025, { radial: 3, color: () => L(0x4a8a2a) }));
      leafStrip(S, base.clone().lerp(end, 0.45), new V3(d.x, 0.6, d.z), tl * 0.55, (u) => (Math.floor(u * 3) % 2 ? 0.14 : 0.3) * Math.sin(u * Math.PI), r, { seg: 3, lift: 0.9, droop: 1.2, color: (u, e) => mixc(L(0x3f8a28), L(0x7ac04a), u * 0.6 + e * 0.1) });
    }
    return merge([root, ...stalks, upNormals(S.geo(false), 0.4)]);
  }
  // paper on a wall: one cell of a 2 x 2 atlas, slightly tilted, with a push pin
  function artSheet(B, x, y, z, ry, w, h, cell, tilt, pinC) {
    const pl = prep(new THREE.PlaneGeometry(w, h));
    const uv = pl.attributes.uv.array, cx = (cell % 2) * 0.5, cy = cell < 2 ? 0.5 : 0;
    for (let i = 0; i < uv.length; i += 2) { uv[i] = cx + 0.01 + uv[i] * 0.48; uv[i + 1] = cy + 0.01 + uv[i + 1] * 0.48; }
    paint(pl, [1, 1, 1]).rotateZ(tilt).translate(0, 0, 0.004);
    const pin = paint(place(new THREE.IcosahedronGeometry(0.014, 0), -Math.sin(tilt) * h * 0.42, Math.cos(tilt) * h * 0.42, 0.012), pinC);
    for (const g of [pl, pin]) g.rotateY(ry).translate(x, y, z);
    B.art.push(pl); B.ceramic.push(pin);
  }

  /* ---------- one-room schoolhouse: red clapboard, white trim, a bell tower, front door on +Z ---------- */
  let schoolGrp = null;
  function buildSchool() {
    const W = 9, D = 7, F = 0.45, wallH = 3.3, rise = 3.0, eave = F + wallH, yr = eave + rise;
    const wallC = L(0xa8322a), trimC = L(0xf8f6f0), roofC = L(0x45474c), dk = L(0x3a3430);
    const out = { siding: [], trim: [], roof: [], glass: [], stone: [], steps: [], dark: [], brass: [] };
    const dw = 1.15, dh = 2.2, doorX = 0;
    out.stone.push(boxUV(paint(prep(new THREE.BoxGeometry(W + 0.16, F + 0.1, D + 0.16)).translate(0, (F + 0.1) / 2 - 0.1, 0), (x, y, z) => mixc(L(0x8a8580), L(0xaaa59c), fbm(x * 2, y * 2, z * 2, 2) + 0.5)), 1.1));
    // walls: long sides, a plain gable at the back, the front gable around the door
    for (const s of [-1, 1]) out.siding.push(wallQuadX(-D / 2, D / 2, F, eave, s * W / 2, s, wallC));
    out.siding.push(polyZ([[W / 2, F], [-W / 2, F], [-W / 2, eave], [0, yr], [W / 2, eave]], -D / 2, -1, wallC));
    out.siding.push(polyZ([[-W / 2, eave], [W / 2, eave], [0, yr]], D / 2, 1, wallC));
    const dl = doorX - dw / 2 - 0.02, dr = doorX + dw / 2 + 0.02, dt = F + dh + 0.02;
    out.siding.push(wallQuadZ(-W / 2, dl, F, eave, D / 2, 1, wallC), wallQuadZ(dr, W / 2, F, eave, D / 2, 1, wallC), wallQuadZ(dl, dr, dt, eave, D / 2, 1, wallC));
    const rp = roofX(D, W, eave, eave, 0, yr, 0.35, 0.4, roofC, trimC);
    for (const k of ['top', 'under']) rp[k].rotateY(Math.PI / 2);
    for (const f of rp.fascia) f.rotateY(Math.PI / 2);
    // dim classroom behind the door: plank floor, a dark green board on the far wall; warm at night
    out.glass.push(hallGeo(doorX - dw / 2 - 0.1, doorX + dw / 2 + 0.03, F, dt, D / 2 - 0.005, 1.8, {
      glow: 0.8, wall: 0x3a3026, floor: 0x4e3a28, rug: false, inner: false,
      extra: (S, P, zb) => quadTo(S, P(-0.55, F + 0.95, zb + 0.01), P(0.55, F + 0.95, zb + 0.01), P(0.55, F + 1.65, zb + 0.01), P(-0.55, F + 1.65, zb + 0.01), new V3(0, 0, 1), L(0x1a3024)),
    }));
    // door casing and cap, corner boards, water table and eave frieze
    out.trim.push(boxG(0.16, dh + 0.1, 0.1, dl - 0.08, F + dh / 2, D / 2 + 0.05, trimC), boxG(0.16, dh + 0.1, 0.1, dr + 0.08, F + dh / 2, D / 2 + 0.05, trimC));
    out.trim.push(boxG(dw + 0.56, 0.18, 0.14, doorX, dt + 0.09, D / 2 + 0.06, trimC));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.trim.push(boxG(0.18, eave - F, 0.18, sx * (W / 2 + 0.02), (F + eave) / 2, sz * (D / 2 + 0.02), trimC));
    for (const sz of [-1, 1]) out.trim.push(boxG(W + 0.1, 0.12, 0.06, 0, F + 0.06, sz * (D / 2 + 0.03), trimC), boxG(W + 0.1, 0.2, 0.06, 0, eave - 0.1, sz * (D / 2 + 0.03), trimC));
    for (const sx of [-1, 1]) out.trim.push(boxG(0.06, 0.12, D + 0.1, sx * (W / 2 + 0.03), F + 0.06, 0, trimC), boxG(0.06, 0.2, D + 0.1, sx * (W / 2 + 0.03), eave - 0.1, 0, trimC));
    // wooden steps with side stringers
    const steps = 3, sr = F / steps, sd = 0.32, sw = 1.9, stepC = L(0x8a7a66);
    for (let k = 0; k < steps; k++) {
      const z = D / 2 + 0.16 + (steps - 1 - k) * sd, y = sr * (k + 1);
      out.steps.push(boxG(sw, 0.05, sd + 0.03, doorX, y - 0.025, z + 0.015, stepC, 1.5), boxG(sw - 0.06, y - 0.05, 0.03, doorX, (y - 0.05) / 2, z + sd / 2 - 0.02, mulc(stepC, 0.8), 1.5));
    }
    for (const s of [-1, 1]) out.steps.push(beam(D / 2, F, D / 2 + 0.16 + steps * sd, 0, 0, 0.18, 0.05, mulc(stepC, 0.85), 'z').translate(doorX + s * (sw / 2 - 0.02), 0, 0));
    const porchD = steps * sd + 0.16;
    // windows: tall six-pane sashes on every side, a round window in the front gable
    const wo = { trim: trimC };
    for (const x of [-2.7, 2.7]) addWindow(out, x, F + 1.75, D / 2, 0.95, 1.7, 'z+', wo);
    for (const s of [-1, 1]) for (const z of [-2.1, 0, 2.1]) addWindow(out, s * W / 2, F + 1.75, z, 0.95, 1.7, s > 0 ? 'x+' : 'x-', wo);
    for (const x of [-2.2, 2.2]) addWindow(out, x, F + 1.75, -D / 2, 0.95, 1.7, 'z-', wo);
    const oy = eave + 1.0;
    out.trim.push(paint(prep(new THREE.TorusGeometry(0.36, 0.06, 6, 20)).translate(0, oy, D / 2 + 0.04), trimC));
    out.trim.push(boxG(0.66, 0.04, 0.04, 0, oy, D / 2 + 0.04, trimC), boxG(0.04, 0.66, 0.04, 0, oy, D / 2 + 0.04, trimC));
    out.glass.push(setGlow(paint(prep(new THREE.CircleGeometry(0.34, 20)).translate(0, oy, D / 2 + 0.012), L(0x2a3a48)), 1));
    // bell tower on the ridge near the front: clapboard base, open belfry with a rail, the bell, a pyramid roof
    const tz = D / 2 - 1.1, tw = 1.3, tb0 = yr - 0.9, tb1 = yr + 0.45, by0 = tb1 + 0.12, by1 = by0 + 1.05, e = tw / 2 - 0.08;
    out.siding.push(paint(prep(new THREE.BoxGeometry(tw, tb1 - tb0, tw)).translate(0, (tb0 + tb1) / 2, tz), wallC));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.trim.push(boxG(0.12, tb1 - yr + 0.4, 0.12, sx * tw / 2, (tb1 + yr - 0.4) / 2, tz + sz * tw / 2, trimC));
    out.trim.push(boxG(tw + 0.16, 0.12, tw + 0.16, 0, tb1 + 0.06, tz, trimC));
    out.dark.push(boxG(tw - 0.04, 0.03, tw - 0.04, 0, tb1 + 0.135, tz, dk));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.trim.push(boxG(0.12, by1 - by0, 0.12, sx * e, (by0 + by1) / 2, tz + sz * e, trimC));
    for (const s of [-1, 1]) {
      out.trim.push(boxG(tw - 0.16, 0.06, 0.06, 0, by0 + 0.35, tz + s * e, trimC), boxG(0.06, 0.06, tw - 0.16, s * e, by0 + 0.35, tz, trimC));
      for (let k = 1; k < 5; k++) { const u = -e + k * (2 * e) / 5; out.trim.push(boxG(0.035, 0.32, 0.035, u, by0 + 0.16, tz + s * e, trimC), boxG(0.035, 0.32, 0.035, s * e, by0 + 0.16, tz + u, trimC)); }
      out.trim.push(boxG(tw + 0.04, 0.16, 0.1, 0, by1 - 0.08, tz + s * (tw / 2 - 0.06), trimC), boxG(0.1, 0.16, tw + 0.04, s * (tw / 2 - 0.06), by1 - 0.08, tz, trimC));
    }
    out.dark.push(boxG(tw - 0.2, 0.09, 0.09, 0, by1 - 0.22, tz, dk));
    const bellG = lathe([[0, 0], [0.19, 0], [0.185, 0.03], [0.15, 0.08], [0.125, 0.17], [0.115, 0.26], [0.09, 0.32], [0.05, 0.35], [0, 0.36]], 14);
    out.brass.push(paintTris(bellG, (x, y) => (y < 0.004 ? L(0x2a1e10) : L(0xc8a040))).translate(0, by1 - 0.62, tz));
    out.brass.push(paint(place(new THREE.IcosahedronGeometry(0.045, 1), 0, by1 - 0.6, tz), L(0x6a5a3a)), boxG(0.06, 0.06, 0.06, 0, by1 - 0.24, tz, L(0x6a5a3a)));
    const pr = prep(new THREE.ConeGeometry((tw + 0.4) / Math.SQRT2, 0.95, 4, 1));
    pr.rotateY(Math.PI / 4); pr.translate(0, by1 + 0.475, tz);
    out.roof.push(boxUV(paint(pr, (x, y, z, nx, ny) => (ny < -0.5 ? mulc(roofC, 0.5) : roofC)), 0.83));
    out.brass.push(paint(place(new THREE.IcosahedronGeometry(0.07, 1), 0, by1 + 1.0, tz), L(0xc8a040)), pipeGeo(0, by1 + 1.0, tz, 0, by1 + 1.35, tz, 0.012, L(0xc8a040), 5));
    const grp = new THREE.Group();
    grp.name = 'school';
    grp.add(meshOf(boxUV(merge(out.siding), 0.96), mat('clapboard', { map: TX.clapboard() })));
    grp.add(meshOf(merge([...out.trim, ...rp.fascia, ...out.dark, rp.under]), mat('paint', { map: TX.wood() })));
    grp.add(meshOf(merge([rp.top, ...out.roof]), mat('shingle', { map: TX.shingle() })));
    grp.add(meshOf(merge(out.glass), mat('windowGlow', { emissive: 0xffbb66, glow: 'night' }), false, false));
    grp.add(meshOf(merge(out.stone), mat('stoneWall', { map: TX.stone() })));
    grp.add(meshOf(boxUV(merge(out.steps), 1.5), mat('fenceWood', { map: TX.wood() })));
    grp.add(meshOf(merge(out.brass), brassMat()));
    // the SCHOOL sign board over the door
    const sy = dt + 0.62;
    const sb = meshOf(boxG(2.5, 0.66, 0.08, 0, 0, 0, L(0x2a2a2a)), mat('paint', { map: TX.wood() }));
    sb.position.set(doorX, sy, D / 2 + 0.06);
    grp.add(sb);
    grp.add(decal(boardTex('schoolSign', 'SCHOOL', { w: 1024, h: 256, size: 0.62, bg: '#f8f4e8', border: '#2a2a2a', ink: '#1e1e1e', paws: false }), 'schoolSignMat', 2.36, 0.56, doorX, sy, D / 2 + 0.102));
    const door = new THREE.Mesh(doorGeo(dw, dh, L(0x2e5a4a), { lite: true }), mat('paint', { map: TX.wood() }));
    door.name = 'door';
    door.position.set(doorX - dw / 2, F, D / 2 + 0.01);
    door.castShadow = true; door.receiveShadow = true;
    grp.add(door);
    grp.userData = { w: W, d: D, h: by1 + 1.35, hw: W / 2 + 0.1, hd: D / 2 + 0.1, outside: { x: doorX, z: D / 2 + porchD + 1.2 }, floorY: F, name: 'school', porchD, doors: [doorRec('door', 'swing', 1.45)], roof: { across: 'x', pos: [[0, yr], [W / 2, eave]] } };
    return grp;
  }
  /* userData = { w, d, h, hw, hd, outside: { x, z }, floorY, name, porchD, doors, door } */
  function school() {
    if (!schoolGrp) schoolGrp = buildSchool();
    const g = schoolGrp.clone();
    g.userData = JSON.parse(JSON.stringify(schoolGrp.userData));
    g.userData.door = g.getObjectByName('door');
    return resolveDoors(g);
  }

  /* ---------- classroom: open-top room 10 x 8 m, door on +Z, chalkboard on -Z ---------- */
  let schoolInGrp = null;
  function buildSchoolInterior() {
    const W = 10, D = 8, H = 3.0, T = 0.16, hw = W / 2, hd = D / 2, r = rng(7171);
    const B = { wood: [], fabric: [], ceramic: [], plant: [], glass: [], floor: [], wall: [], metal: [], brass: [], food: [], art: [], board: [] };
    const trimC = L(0xfbfaf4), wood = L(0xa8743c), wallC = L(0xf0e6c8), wains = L(0xb98a52), steel = L(0x4a525a);
    const doorX = 3.2, dw = 1.1, dh = 2.2;
    // floor, walls (boxes outside the room so the inner faces sit on the room edges), daylight beyond the door
    B.floor.push(boxUV(paint(prep(new THREE.BoxGeometry(W + T * 2, 0.1, D + T * 2)).translate(0, -0.05, 0), L(0xc8945a)), 0.75));
    B.wall.push(boxG(W + T * 2, H, T, 0, H / 2, -hd - T / 2, wallC, 1.3), boxG(T, H, D, -hw - T / 2, H / 2, 0, wallC, 1.3), boxG(T, H, D, hw + T / 2, H / 2, 0, wallC, 1.3));
    B.wall.push(boxG(doorX - dw / 2 + hw + T, H, T, (-hw - T + doorX - dw / 2) / 2, H / 2, hd + T / 2, wallC, 1.3));
    B.wall.push(boxG(hw + T - (doorX + dw / 2), H, T, (doorX + dw / 2 + hw + T) / 2, H / 2, hd + T / 2, wallC, 1.3));
    B.wall.push(boxG(dw, H - dh, T, doorX, dh + (H - dh) / 2, hd + T / 2, wallC, 1.3));
    B.glass.push(setGlow(paint(prep(new THREE.PlaneGeometry(dw, dh)).rotateY(Math.PI).translate(doorX, dh / 2, hd + T + 0.02), L(0x6a7a6a)), 1));
    const capC = mulc(trimC, 0.95);
    B.wood.push(boxG(W + T * 2 + 0.04, 0.04, T + 0.04, 0, H + 0.02, -hd - T / 2, capC), boxG(T + 0.04, 0.04, D + T * 2, -hw - T / 2, H + 0.02, 0, capC), boxG(T + 0.04, 0.04, D + T * 2, hw + T / 2, H + 0.02, 0, capC));
    B.wood.push(boxG(doorX - dw / 2 + hw + T, 0.04, T + 0.04, (-hw - T + doorX - dw / 2) / 2, H + 0.02, hd + T / 2, capC), boxG(hw + T - (doorX - dw / 2), 0.04, T + 0.04, (doorX - dw / 2 + hw + T) / 2, H + 0.02, hd + T / 2, capC));
    // wood wainscot with a chair rail all around
    const wh = 1.0, aL = doorX - dw / 2 - 0.1 + hw, aR = hw - doorX - dw / 2 - 0.1;
    B.wood.push(boxG(W, wh, 0.03, 0, wh / 2, -hd + 0.015, wains, 2), boxG(0.03, wh, D, -hw + 0.015, wh / 2, 0, wains, 2), boxG(0.03, wh, D, hw - 0.015, wh / 2, 0, wains, 2));
    B.wood.push(boxG(aL, wh, 0.03, -hw + aL / 2, wh / 2, hd - 0.015, wains, 2), boxG(aR, wh, 0.03, hw - aR / 2, wh / 2, hd - 0.015, wains, 2));
    B.wood.push(boxG(W, 0.05, 0.05, 0, wh, -hd + 0.03, trimC), boxG(0.05, 0.05, D, -hw + 0.03, wh, 0, trimC), boxG(0.05, 0.05, D, hw - 0.03, wh, 0, trimC));
    B.wood.push(boxG(aL, 0.05, 0.05, -hw + aL / 2, wh, hd - 0.03, trimC), boxG(aR, 0.05, 0.05, hw - aR / 2, wh, hd - 0.03, trimC));
    B.wood.push(boxG(0.12, dh + 0.1, 0.05, doorX - dw / 2 - 0.06, (dh + 0.1) / 2, hd - 0.02, trimC), boxG(0.12, dh + 0.1, 0.05, doorX + dw / 2 + 0.06, (dh + 0.1) / 2, hd - 0.02, trimC), boxG(dw + 0.34, 0.12, 0.06, doorX, dh + 0.06, hd - 0.02, trimC));
    // windows
    for (const z of [0.4, -2.6]) inWindow(B, -hw, 1.65, z, Math.PI / 2, 1.0, 1.3, trimC, null);
    for (const z of [1.7, -2.6]) inWindow(B, hw, 1.65, z, -Math.PI / 2, 1.0, 1.3, trimC, null);
    // ----- the chalkboard on the front (-Z) wall: frame, board, chalk tray with chalk and an eraser -----
    const bw = 3.6, bh = 1.2, by = 1.55, bz = -hd, ty = by - bh / 2 - 0.07;
    B.wood.push(boxG(bw + 0.18, bh + 0.18, 0.04, 0, by, bz + 0.02, wood, 2));
    B.board.push(paint(prep(new THREE.PlaneGeometry(bw, bh)).translate(0, by, bz + 0.042), [1, 1, 1]));
    B.wood.push(boxG(bw + 0.1, 0.035, 0.1, 0, ty, bz + 0.07, wood, 2), boxG(bw + 0.1, 0.05, 0.02, 0, ty + 0.025, bz + 0.12, wood, 2));
    for (const [x, col] of [[-1.2, 0xf8f8f0], [-1.08, 0xf8e080], [0.85, 0xf8b0c0], [0.97, 0xf8f8f0]]) B.ceramic.push(paint(prep(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 5)).rotateZ(Math.PI / 2).translate(x, ty + 0.024, bz + 0.08), L(col)));
    B.fabric.push(boxG(0.14, 0.02, 0.05, 1.4, ty + 0.028, bz + 0.08, L(0x3a3a3a)));
    B.wood.push(boxG(0.14, 0.025, 0.05, 1.4, ty + 0.05, bz + 0.08, L(0xc8a070)));
    // ----- the teacher's desk (front right): drawers on the teacher's side, an apple, books, a pencil cup and a hand bell -----
    const tdx = 2.9, tdz = -2.75;
    sub(B, (t) => {
      t.wood.push(boxG(1.35, 0.05, 0.7, 0, 0.745, 0, wood, 2), boxG(1.25, 0.55, 0.03, 0, 0.44, 0.31, mulc(wood, 0.9), 2));
      t.wood.push(boxG(0.42, 0.72, 0.62, 0.42, 0.36, -0.02, mulc(wood, 0.95), 2), boxG(0.05, 0.72, 0.6, -0.6, 0.36, 0, mulc(wood, 0.95), 2));
      for (const y of [0.18, 0.42, 0.62]) t.wood.push(boxG(0.36, 0.17, 0.02, 0.42, y, -0.335, mulc(wood, 1.08), 2), boxG(0.1, 0.02, 0.02, 0.42, y, -0.35, L(0xc8a040)));
      const apple = foodApple()[0].geo;
      t.food.push(apple.scale(0.48, 0.48, 0.48).translate(-0.4, 0.77, 0.16));
      [[0x2e5a8a, 0.05], [0xa83232, 0.04], [0x3a7a4a, 0.045]].forEach(([c, hh], k) => t.wood.push(boxG(0.24, hh, 0.17, 0.12 + (k % 2) * 0.02, 0.77 + hh / 2 + [0, 0.05, 0.09][k], 0.12, L(c), 2, k * 0.12)));
      t.wood.push(boxG(0.3, 0.004, 0.22, -0.05, 0.772, -0.12, L(0xf6f4ee), 2, -0.2));
      t.ceramic.push(lathe([[0, 0], [0.04, 0], [0.042, 0.11], [0.036, 0.11], [0.034, 0.01], [0, 0.01]], 10, L(0x3a8ad0)).translate(0.48, 0.77, -0.15));
      for (const [dx, dz, c] of [[-0.012, 0.004, 0xf2c43a], [0.012, -0.006, 0xd8443a], [0.002, 0.014, 0xf2c43a]]) t.wood.push(boxG(0.008, 0.17, 0.008, 0.48 + dx, 0.85, -0.15 + dz, L(c)));
      t.brass.push(lathe([[0, 0], [0.045, 0], [0.04, 0.012], [0.03, 0.04], [0.025, 0.065], [0.012, 0.075], [0, 0.077]], 10, L(0xd0a848)).translate(-0.12, 0.77, 0.14));
      t.wood.push(pipeGeo(-0.12, 0.845, 0.14, -0.12, 0.93, 0.14, 0.01, L(0x3a2418), 6));
      const ch = { wood: [], fabric: [] };
      chairGeo(ch, wood, L(0x2e5a4a));
      for (const k in ch) for (const g of ch[k]) t[k].push(g.rotateY(Math.PI).translate(-0.15, 0, -0.62));
    }, tdx, tdz);
    B.ceramic.push(lathe([[0, 0], [0.12, 0], [0.15, 0.32], [0.14, 0.32], [0.11, 0.012], [0, 0.012]], 12, L(0x3a6a8a)).translate(2.0, 0, -3.5));
    // ----- nine kid desks in three rows facing the board, each with its own little chair -----
    const seats = [], deskC = L(0xd2a468), chairCols = [0xe0603a, 0x3a8ad0, 0x4aa860, 0xf0c040, 0x9a6ac8].map(L), bookCols = [0xd8443a, 0x3a7ac8, 0x4aa860, 0xf2a03a, 0x8a5ac8].map(L);
    const deskCols = [];
    let si = 0;
    for (const z of [-0.9, 0.5, 1.9]) for (const x of [-1.7, 0, 1.7]) {
      const dz = z - 0.44, sc = chairCols[si % chairCols.length];
      B.wood.push(boxG(0.68, 0.03, 0.46, x, 0.6, dz, deskC, 2), boxG(0.62, 0.1, 0.4, x, 0.53, dz - 0.01, mulc(deskC, 0.78), 2));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.metal.push(pipeGeo(x + sx * 0.29, 0, dz + sz * 0.18, x + sx * 0.29, 0.585, dz + sz * 0.18, 0.014, steel, 5));
      for (const sx of [-1, 1]) B.metal.push(pipeGeo(x + sx * 0.29, 0.1, dz - 0.18, x + sx * 0.29, 0.1, dz + 0.18, 0.01, steel, 5));
      B.wood.push(boxG(0.34, 0.025, 0.34, x, 0.36, z, sc, 2), boxG(0.34, 0.16, 0.025, x, 0.6, z + 0.17, sc, 2));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.metal.push(pipeGeo(x + sx * 0.15, 0, z + sz * 0.15, x + sx * 0.15, 0.35, z + sz * 0.15, 0.011, steel, 5));
      for (const sx of [-1, 1]) B.metal.push(pipeGeo(x + sx * 0.15, 0.35, z + 0.16, x + sx * 0.15, 0.68, z + 0.17, 0.011, steel, 5));
      // a notebook, and on some desks a pencil or a box of crayons
      const nb = bookCols[Math.floor(r() * bookCols.length)], a = (r() - 0.5) * 0.5;
      B.wood.push(boxG(0.2, 0.01, 0.26, x - 0.1, 0.62, dz + 0.02, nb, 2, a), boxG(0.19, 0.008, 0.25, x - 0.1, 0.627, dz + 0.02, L(0xf8f6ee), 2, a));
      const k = r();
      if (k < 0.45) B.wood.push(boxG(0.012, 0.012, 0.17, x + 0.16, 0.621, dz + 0.04, L(0xf2c43a), 2, r() * 0.8), boxG(0.013, 0.013, 0.02, x + 0.16 + Math.sin(0.3) * 0.08, 0.621, dz + 0.04 + 0.085, L(0xe8a0a0)));
      else if (k < 0.75) B.wood.push(boxG(0.1, 0.02, 0.07, x + 0.18, 0.625, dz - 0.05, L(0x3a8a4a), 2, r()), boxG(0.1, 0.021, 0.025, x + 0.18, 0.625, dz - 0.05, L(0xf2c43a), 2, 0));
      seats.push({ x, z, yaw: Math.PI });
      deskCols.push({ box: true, x, z: (dz - 0.24 + z + 0.2) / 2, hw: 0.36, hd: (z + 0.2 - dz + 0.24) / 2, rot: 0 });
      si++;
    }
    // ----- cubbies on the back wall with backpacks, hooks with more backpacks above -----
    const cx0 = -2.5, cn = 7, cwid = 0.6, cdep = 0.4, chh = 1.05, cz = hd - cdep / 2 - 0.01, cub = L(0xe8d8b0);
    B.wood.push(boxG(cn * cwid + 0.03, chh, 0.02, cx0 + cn * cwid / 2, chh / 2, hd - 0.02, mulc(cub, 0.8), 2));
    for (let i = 0; i <= cn; i++) B.wood.push(boxG(0.03, chh, cdep, cx0 + i * cwid, chh / 2, cz, cub, 2));
    for (const y of [0.04, 0.52, chh - 0.015]) B.wood.push(boxG(cn * cwid + 0.03, 0.03, cdep, cx0 + cn * cwid / 2, y, cz, cub, 2));
    const packCols = [0xd8443a, 0x3a7ac8, 0x4aa860, 0xf0b030, 0x9a5ac8, 0xe86a9a, 0x2ab0b0, 0xf07a30];
    const backpack = (x, y, z, col) => {
      const c = L(col);
      B.fabric.push(roundBox(0.3, 0.33, 0.16, 0.06, c).translate(x, y + 0.165, z), roundBox(0.22, 0.13, 0.06, 0.03, mulc(c, 0.82)).translate(x, y + 0.1, z - 0.09));
      B.fabric.push(boxG(0.2, 0.012, 0.01, x, y + 0.26, z - 0.082, mulc(c, 0.55)));
      B.fabric.push(paint(prep(new THREE.TorusGeometry(0.04, 0.01, 4, 8, Math.PI)).translate(x, y + 0.325, z + 0.02), mulc(c, 0.7)));
    };
    let pk = 0;
    for (let i = 0; i < cn; i++) for (const y of [0.055, 0.535]) {
      const xc = cx0 + (i + 0.5) * cwid, roll = r();
      if (roll < 0.62) backpack(xc, y, cz - 0.02, packCols[pk++ % packCols.length]);
      else if (roll < 0.8) B.ceramic.push(roundBox(0.24, 0.16, 0.12, 0.025, L(packCols[(pk + 3) % packCols.length])).translate(xc, y + 0.08, cz), boxG(0.1, 0.02, 0.02, xc, y + 0.17, cz, L(0x2a2a2a)));
    }
    for (let i = 0; i < cn; i++) B.wood.push(boxG(0.3, 0.06, 0.006, cx0 + (i + 0.5) * cwid, chh - 0.06, hd - cdep - 0.012, L(0xfbfaf4)));
    B.wood.push(boxG(cn * cwid, 0.09, 0.025, cx0 + cn * cwid / 2, 1.62, hd - 0.0125, wood, 2));
    for (let i = 0; i < cn; i++) {
      const xc = cx0 + (i + 0.5) * cwid;
      B.metal.push(boxG(0.02, 0.02, 0.07, xc, 1.6, hd - 0.06, L(0x2a2a2a)));
      if (i % 2 === 1) backpack(xc, 1.24, hd - 0.12, packCols[(pk++ + 2) % packCols.length]);
    }
    // ----- reading corner (back left): a braided rug, floor cushions, a beanbag and picture books -----
    rugGeo(B, 1.1, 0.85, [0x3a8ad0, 0xf0c040, 0xe0603a, 0x5ab06a]);
    B.fabric.push(B.fabric.pop().translate(-3.75, 0, 2.7));
    for (const [x, z, c, a] of [[-4.35, 3.3, 0xe86a9a, 0.3], [-3.25, 3.35, 0x5ab06a, -0.2], [-4.4, 2.15, 0xf0c040, 0.6]]) B.fabric.push(roundBox(0.5, 0.12, 0.5, 0.05, L(c)).rotateY(a).translate(x, 0.075, z));
    const bean = blob({ x: -3.15, y: 0.2, z: 2.25, r: 0.33, sx: 1.1, sy: 0.7, sz: 1.0, detail: 2, amp: 0.06, fq: 2, off: 3 });
    eachVertex(bean, (p) => { if (p.y < 0.015) p.y = 0.015; if (p.y > 0.3 && p.x > -3.2) p.y -= (p.y - 0.3) * 0.5; });
    B.fabric.push(paint(smoothNormals(bean), L(0x8a5ac8)));
    for (const [x, z, a, c] of [[-3.9, 2.55, 0.4, 0xd8443a], [-3.6, 2.95, -0.7, 0x3a7ac8], [-4.05, 2.95, 1.2, 0xf2a03a]]) B.wood.push(boxG(0.22, 0.012, 0.18, x, 0.018, z, L(c), 2, a), boxG(0.21, 0.008, 0.17, x, 0.027, z, L(0xf8f6ee), 2, a));
    // bookshelf on the left wall
    const bs = { wood: [], ceramic: [] };
    bookshelfGeo(bs, 1.2, 1.8, 0.34, wood, r);
    for (const k in bs) for (const g of bs[k]) B[k].push(g.rotateY(Math.PI / 2).translate(-hw + 0.18, 0, -1.0));
    // a globe on a little table (front left)
    const gx = -4.0, gz = -3.25, gR = 0.17, gy = 0.68 + 0.12 + gR;
    sub(B, (t) => tableGeo(t, 0.5, 0.5, 0.68, wood), gx, gz);
    B.brass.push(lathe([[0, 0], [0.09, 0], [0.08, 0.025], [0.02, 0.04], [0.015, 0.12], [0, 0.12]], 10, L(0xc8a048)).translate(gx, 0.68, gz));
    const globe = prep(new THREE.SphereGeometry(gR, 20, 14));
    paint(globe, (x, y, z) => {
      const n = fbm(x * 9 + 3.1, y * 9, z * 9 - 1.7, 3), pole = Math.abs(y) > gR * 0.86;
      if (pole) return L(0xf2f4f6);
      return n > 0.06 ? mixc(L(0x5aa04a), L(0xc8b070), clamp((n - 0.06) * 4, 0, 1)) : mixc(L(0x245ea8), L(0x4a8ad0), clamp(n + 0.5, 0, 1));
    });
    B.ceramic.push(globe.rotateZ(0.41).translate(gx, gy, gz));
    const mer = prep(new THREE.TorusGeometry(gR + 0.02, 0.007, 4, 20, Math.PI)).rotateZ(-Math.PI / 2 + 0.41).translate(gx, gy, gz);
    B.brass.push(paint(mer, L(0xc8a048)));
    // a clock over the cubbies
    const ck = { x: -0.4, y: 2.3, z: hd - 0.03 };
    B.ceramic.push(paint(prep(new THREE.CircleGeometry(0.17, 18)).rotateY(Math.PI).translate(ck.x, ck.y, ck.z - 0.012), L(0xfbfaf4)));
    B.wood.push(paint(prep(new THREE.TorusGeometry(0.175, 0.02, 5, 18)).translate(ck.x, ck.y, ck.z - 0.01), L(0x3a3430)));
    for (const [len, a] of [[0.09, 1.05], [0.13, -1.3]]) B.wood.push(paint(prep(new THREE.BoxGeometry(0.012, len, 0.005)).translate(0, len / 2, 0).rotateZ(a).translate(ck.x, ck.y, ck.z - 0.02), L(0x1e1e1e)));
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; B.wood.push(boxG(0.012, 0.025, 0.004, ck.x + Math.sin(a) * 0.145, ck.y + Math.cos(a) * 0.145, ck.z - 0.016, L(0x2a2a2a), 1, 0)); }
    // kids' drawings pinned over the reading corner
    [[1.55, 0, 0.06], [2.15, 1, -0.05], [2.75, 2, 0.04], [3.35, 3, -0.07]].forEach(([z, cell, tilt], i) => artSheet(B, -hw + 0.012, 1.78 + (i % 2) * 0.06, z, Math.PI / 2, 0.42, 0.42, cell, tilt, L([0xd8443a, 0x3a7ac8, 0xf2c43a, 0x4aa860][i])));
    // a plant in the back right corner
    sub(B, (t) => plantGeo(t, 1.3, r, L(0x3a7a32)), hw - 0.4, hd - 0.4);
    // ----- class pet corner (right wall): the cage spot stays clear; a supply cabinet with a food jar next to it -----
    const px = hw - 0.3, pz = 0.75;
    B.wood.push(boxG(0.5, 0.8, 0.5, px, 0.4, pz, L(0x5a8aa0), 2), boxG(0.56, 0.03, 0.56, px, 0.815, pz, wood, 2));
    B.wood.push(boxG(0.02, 0.6, 0.42, px - 0.255, 0.42, pz, L(0x6a9ab0), 2), boxG(0.02, 0.1, 0.02, px - 0.27, 0.5, pz + 0.12, L(0xc8a040)));
    B.ceramic.push(lathe([[0, 0], [0.07, 0], [0.075, 0.03], [0.075, 0.15], [0.05, 0.17], [0.05, 0.19], [0, 0.19]], 10, L(0xe8f0f2)).translate(px, 0.83, pz - 0.1));
    B.ceramic.push(lathe([[0, 0], [0.055, 0], [0.055, 0.03], [0, 0.03]], 10, L(0xd8443a)).translate(px, 1.0, pz - 0.1));
    for (let i = 0; i < 12; i++) B.food.push(paint(place(new THREE.IcosahedronGeometry(0.012, 0), px + (r() - 0.5) * 0.08, 0.86 + r() * 0.08, pz - 0.1 + (r() - 0.5) * 0.08), L([0x8a6a3a, 0x6a8a3a, 0xc8a050][i % 3])));
    B.wood.push(boxG(0.18, 0.012, 0.24, px + 0.05, 0.836, pz + 0.12, L(0xf2c43a), 2, 0.2), boxG(0.17, 0.01, 0.23, px + 0.05, 0.846, pz + 0.12, L(0xf8f6ee), 2, 0.2));
    // keep the plant inside the walls
    for (const g of B.plant) eachVertex(g, (p) => { p.x = clamp(p.x, -hw + 0.04, hw - 0.04); p.z = clamp(p.z, -hd + 0.04, hd - 0.04); });
    // assemble, one mesh per material
    const grp = new THREE.Group();
    grp.name = 'school-interior';
    const add = (list, m, cast = true) => { if (list.length) grp.add(meshOf(merge(list), m, cast, true)); };
    add(B.floor, mat('floorPlanks', { map: TX.planks() }), false);
    add(B.wall, mat('wallPlaster', { map: TX.plaster() }));
    add(B.wood, mat('paint', { map: TX.wood() }));
    add(B.fabric, mat('fabric', { map: TX.fabric() }));
    add(B.ceramic, ceramicMat());
    add(B.metal, metalMat());
    add(B.brass, brassMat());
    add(B.food, foodMat());
    add(B.plant, mat('plantIn', { side: THREE.DoubleSide }));
    add(B.glass, mat('windowDay', { emissive: 0xcfe6ff, glow: 'day' }), false);
    add(B.art, mat('kidArt', { map: TX.kidArt() }), false);
    add(B.board, mat('chalkboard', { map: TX.chalkboard() }), false);
    grp.add(decal(TX.alphabet(), 'alphabetMat', 7.6, 0.356, 0, 2.62, -hd + 0.012, 0, true));
    grp.add(decal(boardTex('classPetSign', 'Class Pet', { w: 1024, h: 200, size: 0.62, bg: '#fff6d8', border: '#e07a3a', ink: '#c8463a', paw: '#e07a3a' }), 'classPetMat', 1.4, 0.273, hw - 0.012, 2.2, -0.6, -Math.PI / 2));
    // the door: panel faces into the room, hinge at its left edge, opens inward with positive rotation.y
    const door = new THREE.Mesh(mirrorX(doorGeo(dw, dh, L(0x2e5a4a), { lite: false })).rotateY(Math.PI), mat('paint', { map: TX.wood() }));
    door.name = 'door';
    door.position.set(doorX - dw / 2, 0, hd - 0.04);
    door.castShadow = true;
    grp.add(door);
    const colliders = [
      { box: true, x: 0, z: -hd - T / 2, hw: hw + T, hd: T / 2 + 0.05 }, { box: true, x: -hw - T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: hw + T / 2, z: 0, hw: T / 2 + 0.05, hd: hd + T },
      { box: true, x: (-hw - T + doorX - dw / 2) / 2, z: hd + T / 2, hw: (doorX - dw / 2 + hw + T) / 2, hd: T / 2 + 0.05 },
      { box: true, x: (doorX + dw / 2 + hw + T) / 2, z: hd + T / 2, hw: (hw + T - doorX - dw / 2) / 2, hd: T / 2 + 0.05 },
      { box: true, x: tdx, z: tdz, hw: 0.7, hd: 0.37 }, { x: tdx - 0.15, z: tdz - 0.62, r: 0.26 }, { x: 2.0, z: -3.5, r: 0.17 },
      { x: gx, z: gz, r: 0.33 }, { box: true, x: -hw + 0.18, z: -1.0, hw: 0.2, hd: 0.62 },
      { box: true, x: cx0 + cn * cwid / 2, z: cz, hw: cn * cwid / 2 + 0.03, hd: cdep / 2 + 0.03 },
      { box: true, x: px, z: pz, hw: 0.3, hd: 0.28 }, { x: hw - 0.4, z: hd - 0.4, r: 0.3 },
      ...deskCols,
    ];
    for (const c of colliders) if (c.box && c.rot === undefined) c.rot = 0;
    grp.userData = {
      w: W, d: D, wallH: H, name: 'school',
      spawn: { x: doorX, z: hd - 1.1, yaw: Math.PI },
      exit: { x: doorX, z: hd - 0.3, r: 0.6 },
      light: { x: 0, y: 2.7, z: 0 },
      colliders,
      doors: [doorRec('door', 'swing', 1.45)],
      // where a seated kid goes (on the chair, facing the board); the chair seat is at seatY
      seats, seatY: 0.37,
      teacher: { x: 0.5, z: -3.1, yaw: 0 },
      // clear 1.6 x 1.2 m floor on the right wall; its +Z faces the room (toward -X)
      cageSpot: { x: hw - 0.62, z: -0.6, yaw: -Math.PI / 2 },
    };
    return grp;
  }
  /* userData = { w, d, wallH, name, spawn, exit, light, colliders, doors, seats, seatY, teacher, cageSpot, door } */
  function schoolInterior() {
    if (!schoolInGrp) schoolInGrp = buildSchoolInterior();
    const g = schoolInGrp.clone();
    g.userData = JSON.parse(JSON.stringify(schoolInGrp.userData));
    g.userData.door = g.getObjectByName('door');
    return resolveDoors(g);
  }

  /* ---------- playground, about 14 x 10 m ---------- */
  // wood chips under the play pieces: a low irregular patch
  function chipPatch(cx, cz, rx, rz, seed, c0, c1) {
    const S = soup(), rings = 4, seg = 22, up = new V3(0, 1, 0);
    const P = (k, i) => {
      const a = (i / seg) * TAU, t = k / rings, e = (0.88 + 0.22 * fbm(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3, seed, 2)) * t;
      return new V3(cx + Math.cos(a) * rx * e, 0.008 + (1 - t * t) * 0.022, cz + Math.sin(a) * rz * e);
    };
    const col = (p) => mixc(c0, c1, clamp(0.5 + fbm(p.x * 2.5 + seed, 0.3, p.z * 2.5, 2) * 1.2, 0, 1));
    for (let k = 0; k < rings; k++) for (let i = 0; i < seg; i++) {
      const a = P(k, i), b = P(k + 1, i), c = P(k + 1, i + 1), d = P(k, i + 1);
      if (k === 0) quadTo(S, a, b, c, c, up, col(a), col(b), col(c)); else quadTo(S, a, b, c, d, up, col(a), col(b), col(c), col(d));
    }
    return boxUV(S.geo(true), 1.6);
  }
  function buildPlayground() {
    const r = rng(3131), metal = [], wood = [], plastic = [], ground = [], dark = [];
    const colliders = [], spots = [], swings = [];
    const grp = new THREE.Group();
    grp.name = 'playground';
    const blue = L(0x2f6ab0), red = L(0xd8443a), yellow = L(0xf2c43a), green = L(0x4aa860), woodC = L(0x9a7a56);
    const chip0 = L(0x8a6440), chip1 = L(0xc49a6a);
    // ----- swing set: an A-frame with a top bar along x; two swings hang from it -----
    const SX = -3.8, SZ = -2.2, TOP = 2.3, HL = 1.6, LS = 0.2, LD = 0.95;
    const legAt = (s, k, y) => new V3(SX + s * (HL + LS * (1 - y / TOP)), y, SZ + k * LD * (1 - y / TOP));
    ground.push(chipPatch(SX, SZ, 2.5, 2.3, 1.3, chip0, chip1));
    metal.push(pipeGeo(SX - HL - 0.08, TOP, SZ, SX + HL + 0.08, TOP, SZ, 0.045, red, 8));
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        const a = legAt(s, k, TOP + 0.03), b = legAt(s, k, 0);
        metal.push(pipeGeo(a.x, a.y, a.z, b.x, b.y, b.z, 0.04, blue, 8));
        colliders.push({ x: b.x, z: b.z, r: 0.1 });
      }
      const p = legAt(s, -1, 0.7), q = legAt(s, 1, 0.7);
      metal.push(pipeGeo(p.x, p.y, p.z, q.x, q.y, q.z, 0.025, blue, 6));
      metal.push(boxG(0.12, 0.12, 0.14, SX + s * HL, TOP, SZ, blue));
    }
    const chainC = L(0xa8acb0), seatC = L(0x26282a);
    [-0.6, 0.6].forEach((dx, i) => {
      const pv = pivot('swing' + i, SX + dx, TOP, SZ), ch = [];
      for (const s of [-1, 1]) {
        ch.push(pipeGeo(s * 0.22, -0.04, 0, s * 0.22, -1.83, 0, 0.007, chainC, 4));
        ch.push(paint(prep(new THREE.TorusGeometry(0.03, 0.008, 4, 8)).rotateY(Math.PI / 2).translate(s * 0.22, -0.02, 0), chainC));
      }
      const seat = prep(new THREE.BoxGeometry(0.5, 0.025, 0.17, 6, 1, 1));
      eachVertex(seat, (p) => { p.y += p.x * p.x * 0.5 - 1.86; });
      pv.add(meshOf(merge(ch), metalMat()), meshOf(paint(seat, seatC), mat('rubber', { std: true, roughness: 0.75 })));
      grp.add(pv);
      swings.push({ name: pv.name, pivot: { x: SX + dx, y: TOP, z: SZ } });
      spots.push({ x: SX + dx, z: SZ, yaw: 0, kind: 'swing' });
    });
    // ----- slide: a deck on four posts with a little roof, a ladder up the -X side, a yellow chute down toward +X -----
    const LX = 2.0, LZ = -2.6, PH = 1.4, PW = 0.7, CL = 2.9, CW = 0.5, WH = 0.14, cx0 = LX + PW;
    ground.push(chipPatch(LX + 1.6, LZ, 3.2, 1.3, 4.1, chip0, chip1));
    for (const x of [LX, LX + PW]) for (const z of [LZ - PW / 2, LZ + PW / 2]) metal.push(pipeGeo(x, 0, z, x, PH + 0.78, z, 0.035, green, 8));
    wood.push(boxG(PW + 0.04, 0.05, PW + 0.04, LX + PW / 2, PH - 0.025, LZ, woodC, 1.5));
    for (const s of [-1, 1]) for (const y of [PH + 0.32, PH + 0.62]) metal.push(pipeGeo(LX, y, LZ + s * PW / 2, LX + PW, y, LZ + s * PW / 2, 0.02, yellow, 6));
    for (const s of [-1, 1]) wood.push(boxG(PW, 0.28, 0.03, LX + PW / 2, PH + 0.17, LZ + s * (PW / 2 + 0.02), red, 1.5));
    const roofG = prep(new THREE.ConeGeometry((PW + 0.3) / Math.SQRT2, 0.45, 4, 1));
    roofG.rotateY(Math.PI / 4); roofG.translate(LX + PW / 2, PH + 0.78 + 0.225, LZ);
    plastic.push(paint(roofG, (x, y, z, nx, ny) => (ny < -0.5 ? mulc(red, 0.55) : red)));
    // ladder leaning on the deck, flat treads
    const lx0 = LX - 0.62, ltop = PH + 0.55;
    for (const s of [-1, 1]) metal.push(pipeGeo(lx0, 0, LZ + s * 0.25, LX - 0.02, ltop, LZ + s * 0.25, 0.022, green, 6));
    for (let k = 1; k * 0.28 < PH; k++) { const y = k * 0.28; wood.push(boxG(0.1, 0.03, 0.48, lerp(lx0, LX - 0.02, y / ltop), y, LZ, woodC, 1.5)); }
    // chute: a smooth curve, flat at both ends, with side walls
    const cy = (t) => 0.32 + (PH + 0.01 - 0.32) * (1 - smooth(0.04, 0.96, t));
    const CS = soup(), up = new V3(0, 1, 0), dn = new V3(0, -1, 0), slideC = yellow, underC = mulc(yellow, 0.6), P = (x, y, z) => new V3(x, y, z);
    const N = 16;
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, xa = cx0 + t0 * CL, xb = cx0 + t1 * CL, ya = cy(t0), yb = cy(t1), zA = LZ - CW / 2, zB = LZ + CW / 2;
      quadTo(CS, P(xa, ya, zA), P(xb, yb, zA), P(xb, yb, zB), P(xa, ya, zB), up, slideC);
      quadTo(CS, P(xa, ya - 0.03, zA - 0.025), P(xb, yb - 0.03, zA - 0.025), P(xb, yb - 0.03, zB + 0.025), P(xa, ya - 0.03, zB + 0.025), dn, underC);
      for (const s of [-1, 1]) {
        const z = LZ + s * CW / 2, zo = z + s * 0.025;
        quadTo(CS, P(xa, ya, z), P(xb, yb, z), P(xb, yb + WH, z), P(xa, ya + WH, z), new V3(0, 0, -s), mulc(slideC, 0.9));
        quadTo(CS, P(xa, ya - 0.03, zo), P(xb, yb - 0.03, zo), P(xb, yb + WH, zo), P(xa, ya + WH, zo), new V3(0, 0, s), mulc(slideC, 0.85));
        quadTo(CS, P(xa, ya + WH, z), P(xb, yb + WH, z), P(xb, yb + WH, zo), P(xa, ya + WH, zo), up, slideC);
      }
    }
    const xe = cx0 + CL, ye = cy(1);
    quadTo(CS, P(xe, ye - 0.03, LZ - CW / 2 - 0.025), P(xe, ye - 0.03, LZ + CW / 2 + 0.025), P(xe, ye + WH, LZ + CW / 2 + 0.025), P(xe, ye + WH, LZ - CW / 2 - 0.025), new V3(1, 0, 0), mulc(slideC, 0.8));
    plastic.push(CS.geo(false));
    for (const s of [-1, 1]) metal.push(pipeGeo(xe - 0.35, cy(0.88) - 0.03, LZ + s * 0.2, xe - 0.35, 0, LZ + s * 0.3, 0.025, green, 6));
    colliders.push({ box: true, x: LX + PW / 2 - 0.3, z: LZ, hw: PW / 2 + 0.36, hd: PW / 2 + 0.06 }, { box: true, x: cx0 + CL / 2, z: LZ, hw: CL / 2, hd: CW / 2 + 0.05 });
    spots.push({ x: lx0 - 0.4, z: LZ, yaw: Math.PI / 2, kind: 'slide' }, { x: xe + 0.45, z: LZ, yaw: Math.PI / 2, kind: 'slide' });
    // ----- sandbox with a bucket, a spade and a sand castle -----
    const BX = -3.6, BZ = 2.4, BS = 2.2, bt = 0.08, bh = 0.22, sY = 0.1, hb = BS / 2;
    for (const s of [-1, 1]) wood.push(boxG(BS, bh, bt, BX, bh / 2, BZ + s * (hb - bt / 2), woodC, 1.5), boxG(bt, bh, BS - 2 * bt, BX + s * (hb - bt / 2), bh / 2, BZ, woodC, 1.5));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const g = prep(new THREE.BoxGeometry(0.42, 0.04, 0.42)).translate(BX + sx * (hb - 0.21), bh + 0.02, BZ + sz * (hb - 0.21));
      wood.push(boxUV(paint(g, mulc(woodC, 1.1)), 1.5));
    }
    const SS = soup(), sx0 = BX - hb + bt, sx1 = BX + hb - bt, sz0 = BZ - hb + bt, sz1 = BZ + hb - bt, sn = 10;
    const sandH = (x, z) => sY + 0.025 * fbm(x * 2 + 5, 0, z * 2, 2);
    const sandC = (x, z) => mixc(L(0xd8bc84), L(0xf0dcaa), clamp(0.5 + fbm(x * 3, 1, z * 3, 2) * 1.2, 0, 1));
    for (let i = 0; i < sn; i++) for (let j = 0; j < sn; j++) {
      const xa = lerp(sx0, sx1, i / sn), xb = lerp(sx0, sx1, (i + 1) / sn), za = lerp(sz0, sz1, j / sn), zb = lerp(sz0, sz1, (j + 1) / sn);
      quadTo(SS, P(xa, sandH(xa, za), za), P(xb, sandH(xb, za), za), P(xb, sandH(xb, zb), zb), P(xa, sandH(xa, zb), zb), up, sandC(xa, za), sandC(xb, za), sandC(xb, zb), sandC(xa, zb));
    }
    ground.push(boxUV(SS.geo(true), 2.5));
    const castle = [lathe([[0, 0], [0.16, 0], [0.13, 0.14], [0, 0.14]], 10), lathe([[0, 0], [0.09, 0], [0.075, 0.1], [0, 0.1]], 8).translate(0, 0.14, 0), lathe([[0, 0], [0.06, 0], [0, 0.09]], 8).translate(0, 0.24, 0)];
    for (const g of castle) ground.push(boxUV(paint(g.translate(BX + 0.4, sY + 0.01, BZ - 0.35), L(0xd8bc84)), 2.5));
    for (const [dx, dz] of [[0.22, 0.1], [-0.2, 0.12]]) ground.push(boxUV(paint(lathe([[0, 0], [0.07, 0], [0.058, 0.09], [0, 0.09]], 8).translate(BX + 0.4 + dx, sY + 0.01, BZ - 0.35 + dz), L(0xd8bc84)), 2.5));
    metal.push(pipeGeo(BX + 0.4, sY + 0.32, BZ - 0.35, BX + 0.4, sY + 0.48, BZ - 0.35, 0.004, L(0x6a5a4a), 4));
    plastic.push(paint(prep(new THREE.PlaneGeometry(0.08, 0.05)).translate(BX + 0.44, sY + 0.455, BZ - 0.35), red));
    plastic.push(lathe([[0, 0], [0.07, 0], [0.09, 0.15], [0.095, 0.155], [0.085, 0.155], [0.065, 0.012], [0, 0.012]], 12, red).translate(BX - 0.35, sY, BZ - 0.45));
    plastic.push(paint(prep(new THREE.TorusGeometry(0.09, 0.006, 4, 10, Math.PI)).translate(BX - 0.35, sY + 0.155, BZ - 0.45), yellow));
    plastic.push(boxG(0.1, 0.012, 0.12, BX + 0.1, sY + 0.02, BZ + 0.35, blue, 1, 0.5), pipeGeo(BX + 0.1 + 0.05, sY + 0.03, BZ + 0.35 - 0.07, BX + 0.1 + 0.16, sY + 0.06, BZ + 0.35 - 0.24, 0.012, blue, 5));
    for (const [x, z] of [[BX - 0.5, BZ + 0.35], [BX + 0.55, BZ + 0.25]]) spots.push({ x, z, yaw: Math.atan2(BX + 0.1 - x, BZ - 0.3 - z), kind: 'sand' });
    // ----- seesaw: a plank on a pivot stand; the named plank tilts with rotation.z -----
    const QX = 3.5, QZ = 2.2, QH = 0.5, QL = 3.0;
    for (const s of [-1, 1]) for (const k of [-1, 1]) metal.push(pipeGeo(QX + k * 0.38, 0, QZ + s * 0.15, QX, QH - 0.02, QZ + s * 0.15, 0.03, red, 6));
    metal.push(pipeGeo(QX, QH, QZ - 0.2, QX, QH, QZ + 0.2, 0.03, yellow, 8));
    const sw = pivot('seesaw', QX, QH, QZ), sp = [], spl = [];
    sp.push(boxG(QL, 0.05, 0.24, 0, 0.055, 0, woodC, 1.5));
    for (const s of [-1, 1]) {
      const hx = s * (QL / 2 - 0.45);
      for (const z of [-0.09, 0.09]) spl.push(pipeGeo(hx, 0.08, z, hx, 0.34, z, 0.016, blue, 6));
      spl.push(pipeGeo(hx, 0.34, -0.12, hx, 0.34, 0.12, 0.018, blue, 6));
      spl.push(roundBox(0.34, 0.045, 0.26, 0.018, s < 0 ? red : green).translate(s * (QL / 2 - 0.2), 0.1, 0));
      spl.push(boxG(0.14, 0.06, 0.16, s * (QL / 2 - 0.2), 0.0, 0, L(0x2a2a2a)));
    }
    spl.push(boxG(0.22, 0.07, 0.3, 0, 0.0, 0, yellow));
    sw.add(meshOf(boxUV(merge(sp), 1.5), mat('fenceWood', { map: TX.wood() })), meshOf(merge(spl), plasticMat()));
    grp.add(sw);
    colliders.push({ x: QX, z: QZ, r: 0.42 }, { box: true, x: QX, z: QZ, hw: QL / 2, hd: 0.16 });
    spots.push({ x: QX - (QL / 2 - 0.22), z: QZ, yaw: Math.PI / 2, kind: 'seesaw' }, { x: QX + (QL / 2 - 0.22), z: QZ, yaw: -Math.PI / 2, kind: 'seesaw' });
    // ----- park bench facing the play area (-Z) -----
    const NX = 0, NZ = 4.2, iron = L(0x26282a);
    for (let k = 0; k < 4; k++) wood.push(boxG(1.6, 0.035, 0.085, NX, 0.45, NZ - 0.17 + k * 0.105, woodC, 1.5));
    for (const [y, z] of [[0.62, 0.2], [0.76, 0.23]]) wood.push(boxG(1.6, 0.09, 0.03, NX, y, NZ + z, woodC, 1.5));
    for (const s of [-1, 1]) {
      const x = NX + s * 0.68;
      dark.push(boxG(0.05, 0.43, 0.05, x, 0.215, NZ - 0.17, iron), boxG(0.05, 0.85, 0.05, x, 0.425, NZ + 0.2, iron), boxG(0.05, 0.05, 0.42, x, 0.42, NZ, iron));
      dark.push(boxG(0.05, 0.04, 0.4, x, 0.66, NZ - 0.02, iron), boxG(0.04, 0.24, 0.04, x, 0.54, NZ - 0.2, iron));
    }
    colliders.push({ box: true, x: NX, z: NZ, hw: 0.84, hd: 0.3 });
    spots.push({ x: NX - 0.4, z: NZ - 0.04, yaw: Math.PI, kind: 'bench' }, { x: NX + 0.4, z: NZ - 0.04, yaw: Math.PI, kind: 'bench' });
    // assemble
    grp.add(meshOf(merge(metal), paintMetalMat()));
    grp.add(meshOf(boxUV(merge(wood), 1.5), mat('fenceWood', { map: TX.wood() })));
    grp.add(meshOf(merge(plastic), plasticMat()));
    grp.add(meshOf(merge(dark), darkMat()));
    grp.add(meshOf(merge(ground), mat('soil', { map: TX.soil() }), false, true));
    for (const c of colliders) if (c.box && c.rot === undefined) c.rot = 0;
    grp.userData = { w: 14, d: 10, colliders, spots, swings, seesaw: { name: 'seesaw', pivot: { x: QX, y: QH, z: QZ } } };
    return grp;
  }
  /* userData = { w, d, colliders, spots: [{ x, z, yaw, kind }], swings: [{ name, obj, pivot }], seesaw: { name, obj, pivot } }
     swings swing with obj.rotation.x (seat 1.86 m below the pivot); the seesaw tilts with obj.rotation.z (about +-0.3) */
  function playground() {
    const g = cachedGroup('playground', buildPlayground), ud = g.userData;
    ud.swings = ud.swings.map((s) => byName(g, s));
    ud.seesaw = byName(g, ud.seesaw);
    return g;
  }

  /* ---------- traps ---------- */
  /* humane wire live trap 1.0 x 0.34 x 0.38 m along z: galvanized mesh, a door at +Z hinged at its top edge that swings up
     inside when set (t = 1) and drops shut (t = 0), a trigger plate with a carrot near -Z, a carry handle on top */
  function boxTrap() {
    return cachedDoors('boxTrap', () => {
      const LEN = 1.0, Wd = 0.34, Ht = 0.38, hl = LEN / 2, hw = Wd / 2, y0 = 0.012, galv = L(0xb8bec4), r = rng(2626);
      const rods = [], mesh = [], plates = [], grip = [];
      const rod = (ax, ay, az, bx, by, bz, rad = 0.005) => rods.push(pipeGeo(ax, ay, az, bx, by, bz, rad, galv, 4));
      for (const y of [y0, Ht]) { rod(-hw, y, -hl, hw, y, -hl); rod(-hw, y, hl, hw, y, hl); rod(-hw, y, -hl, -hw, y, hl); rod(hw, y, -hl, hw, y, hl); }
      for (const x of [-hw, hw]) for (const z of [-hl, hl]) rod(x, y0, z, x, Ht, z);
      for (const z of [-0.17, 0.17]) { rod(-hw, Ht, z, hw, Ht, z, 0.004); rod(-hw, y0, z, -hw, Ht, z, 0.004); rod(hw, y0, z, hw, Ht, z, 0.004); }
      mesh.push(vPanel(-hw, -hl, -hw, hl, y0, Ht), vPanel(hw, -hl, hw, hl, y0, Ht), vPanel(-hw, -hl, hw, -hl, y0, Ht));
      for (const y of [y0, Ht]) mesh.push(paint(prep(new THREE.PlaneGeometry(Wd, LEN)).rotateX(-Math.PI / 2).translate(0, y, 0), [1, 1, 1]));
      // trigger plate and the rod up to the door latch
      plates.push(boxG(0.24, 0.005, 0.2, 0, y0 + 0.012, -hl + 0.2, galv));
      rod(0.08, y0 + 0.015, -hl + 0.2, 0.08, Ht - 0.01, -hl + 0.2, 0.003); rod(0.08, Ht - 0.01, -hl + 0.2, 0.08, Ht - 0.01, hl - 0.04, 0.003);
      // carry handle with a hand guard plate
      plates.push(boxG(0.22, 0.004, 0.3, 0, Ht + 0.005, 0, galv));
      rod(0, Ht, -0.09, 0, Ht + 0.075, -0.07, 0.005); rod(0, Ht, 0.09, 0, Ht + 0.075, 0.07, 0.005);
      grip.push(pipeGeo(0, Ht + 0.078, -0.075, 0, Ht + 0.078, 0.075, 0.014, L(0x2a2a2a), 6));
      // a carrot for bait, lying on the trigger plate
      const bait = carrotGeo(0.16, r, 3).rotateZ(Math.PI / 2 - 0.15).rotateY(0.4).translate(0.04, y0 + 0.04, -hl + 0.2);
      // the door, hinged at the top front edge. Its parent turns the hinge axis so the door's local y is world +x:
      // positive rotation.y swings the bottom in toward -Z and up under the top (set); 0 hangs it shut.
      const dW = Wd - 0.03, dH = Ht - 0.03;
      const dMesh = boxUV(paint(prep(new THREE.PlaneGeometry(dW, dH)).translate(0, -dH / 2, 0), [1, 1, 1]), 5);
      const dRods = merge([pipeGeo(-dW / 2, -0.005, 0, dW / 2, -0.005, 0, 0.005, galv, 4), pipeGeo(-dW / 2, -dH, 0, dW / 2, -dH, 0, 0.006, galv, 4), pipeGeo(-dW / 2, 0, 0, -dW / 2, -dH, 0, 0.005, galv, 4), pipeGeo(dW / 2, 0, 0, dW / 2, -dH, 0, 0.005, galv, 4)]);
      for (const g of [dMesh, dRods]) g.rotateZ(Math.PI / 2);
      const hinge = new THREE.Group();
      hinge.position.set(0, Ht - 0.012, hl - 0.012); hinge.rotation.z = -Math.PI / 2;
      const dv = pivot('trapDoor', 0, 0, 0);
      dv.add(meshOf(dMesh, wireMat()), meshOf(dRods, metalMat()));
      hinge.add(dv);
      const grp = new THREE.Group();
      grp.name = 'boxTrap';
      grp.add(meshOf(boxUV(merge(mesh), 5), wireMat()));
      grp.add(meshOf(merge(rods), metalMat()), meshOf(merge(plates), galvMat()), meshOf(merge(grip), darkMat()), meshOf(bait, carrotMat()));
      grp.add(hinge);
      const t = 0.02;
      grp.userData = {
        len: LEN, w: Wd, h: Ht,
        inside: { x: 0, z: 0, hw: hw - 0.03, hd: hl - 0.05 }, entry: { x: 0, z: hl + 0.35 },
        doors: [doorRec('trapDoor', 'swing', 1.5)],
        colliders: [{ box: true, x: -hw, z: 0, hw: t, hd: hl, rot: 0 }, { box: true, x: hw, z: 0, hw: t, hd: hl, rot: 0 }, { box: true, x: 0, z: -hl, hw, hd: t, rot: 0 }],
        doorCollider: { box: true, x: 0, z: hl, hw, hd: t, rot: 0 },
      };
      return grp;
    });
  }
  /* wire funnel fish trap: a 0.8 m mesh cylinder along z (0.35 m across) with funnels at both ends, on a rope to a float.
     Origin at the trap center. 'buoy' (origin at its waterline) and 'rope' (unit length up +Y from its origin, stretch with
     scale.y = buoy.position.y - rope.position.y) are children looked up by name. slots: where the game shows fish. */
  function buildFishTrap() {
    const LEN = 0.8, R = 0.175, hl = LEN / 2, FD = 0.2, FR = 0.05, TILE = 0.12, galv = L(0xa8b0b4), ropeC = L(0xc8a870);
    const mesh = [], hoops = [];
    const scaleUV = (g, su, sv) => { const uv = g.attributes.uv.array; for (let i = 0; i < uv.length; i += 2) { uv[i] *= su; uv[i + 1] *= sv; } return g; };
    mesh.push(scaleUV(paint(prep(new THREE.CylinderGeometry(R, R, LEN, 16, 1, true)).rotateX(Math.PI / 2), [1, 1, 1]), TAU * R / TILE, LEN / TILE));
    const slant = Math.hypot(FD, R - FR);
    for (const s of [-1, 1]) {
      const cone = paint(prep(new THREE.CylinderGeometry(FR, R, FD, 16, 1, true)).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(0, 0, s * (hl - FD / 2)), [1, 1, 1]);
      mesh.push(scaleUV(cone, TAU * (R + FR) / 2 / TILE, slant / TILE));
      hoops.push(paint(prep(new THREE.TorusGeometry(FR, 0.004, 4, 10)).translate(0, 0, s * (hl - FD)), galv));
    }
    for (const z of [-hl, -hl / 3, hl / 3, hl]) hoops.push(paint(prep(new THREE.TorusGeometry(R, 0.006, 4, 18)).translate(0, 0, z), galv));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + 0.26; hoops.push(pipeGeo(Math.cos(a) * R, Math.sin(a) * R, -hl, Math.cos(a) * R, Math.sin(a) * R, hl, 0.004, galv, 4)); }
    // bridle: two short lines from the top of the hoops to the knot where the rope starts
    const ky = R + 0.08, bridle = [];
    for (const s of [-1, 1]) bridle.push(pipeGeo(0, R, s * hl / 3, 0, ky, 0, 0.005, ropeC, 4));
    bridle.push(paint(place(new THREE.IcosahedronGeometry(0.012, 0), 0, ky, 0), ropeC));
    const grp = new THREE.Group();
    grp.name = 'fishTrap';
    grp.add(meshOf(merge(mesh), wireMat()), meshOf(merge(hoops), metalMat()), meshOf(merge(bridle), mat('plain', {})));
    const BY = 1.0;
    const rope = meshOf(paint(prep(new THREE.CylinderGeometry(0.006, 0.006, 1, 5, 1, true)).translate(0, 0.5, 0), ropeC), mat('plain', {}));
    rope.name = 'rope';
    rope.position.set(0, ky, 0); rope.scale.y = BY - ky;
    grp.add(rope);
    // float: an orange ball with a white band, an eye under it and a little red flag on a stick
    const buoy = new THREE.Group();
    buoy.name = 'buoy'; buoy.position.set(0, BY, 0);
    const fl = [];
    const ball = prep(new THREE.SphereGeometry(0.1, 14, 10));
    fl.push(paint(ball.scale(1, 0.85, 1).translate(0, 0.025, 0), (x, y) => (Math.abs(y - 0.03) < 0.018 ? L(0xf6f4ee) : L(0xf06a1e))));
    fl.push(paint(prep(new THREE.TorusGeometry(0.012, 0.004, 4, 8)).translate(0, -0.065, 0), L(0x3a3a3a)));
    fl.push(pipeGeo(0, 0.1, 0, 0, 0.36, 0, 0.006, L(0x3a3a3a), 4));
    fl.push(paint(prep(new THREE.BufferGeometry().setFromPoints([new V3(0, 0.36, 0), new V3(0, 0.29, 0), new V3(0.09, 0.325, 0)])), L(0xd8283a)));
    const flM = meshOf(merge(fl), mat('plasticDS', { std: true, roughness: 0.4, side: THREE.DoubleSide }));
    buoy.add(flM);
    grp.add(buoy);
    grp.userData = {
      len: LEN, r: R,
      slots: [{ x: -0.06, y: -0.08, z: -0.06, yaw: 0.15 }, { x: 0.07, y: -0.07, z: 0.08, yaw: Math.PI - 0.2 }, { x: 0.0, y: 0.03, z: -0.01, yaw: 0.3 }],
      ropeTop: { x: 0, y: ky, z: 0 },
    };
    return grp;
  }
  /* userData = { len, r, slots: [{ x, y, z, yaw }], ropeTop, buoy, rope } */
  function fishTrap() {
    const g = cachedGroup('fishTrap', buildFishTrap);
    g.userData.buoy = g.getObjectByName('buoy');
    g.userData.rope = g.getObjectByName('rope');
    return g;
  }

  /* ---------- adoption fair ---------- */
  // open-sided canopy tent 3 x 3 m: striped peaked top and a scalloped valance in the given color with white
  function fairTent(color = 0xd8443a) {
    const hex = hexOf(color, 0xd8443a);
    return cachedGroup('fairTent:' + hex.toString(16), () => {
      const S3 = 3, hs = S3 / 2, LH = 2.25, PK = 3.0, VH = 0.3, n = 8, col = L(hex), white = L(0xfbfaf6), silver = L(0xd0d4d8);
      const frame = [], cloth = soup(), bags = [];
      const corners = [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]];
      for (const [x, z] of corners) {
        frame.push(pipeGeo(x, 0, z, x, LH, z, 0.025, silver, 6), boxG(0.16, 0.012, 0.16, x, 0.006, z, silver));
        frame.push(pipeGeo(x, LH, z, 0, PK - 0.06, 0, 0.016, silver, 5));
        bags.push(roundBox(0.18, 0.08, 0.12, 0.03, L(0x3a3a3a)).rotateY(Math.atan2(x, z)).translate(x * 0.94, 0.05, z * 0.94));
      }
      for (let i = 0; i < 4; i++) { const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4]; frame.push(pipeGeo(ax, LH, az, bx, LH, bz, 0.018, silver, 5)); }
      // canopy: each side is a fan of stripes up to the peak
      const peak = new V3(0, PK, 0);
      for (let f = 0; f < 4; f++) {
        const [ax, az] = corners[f], [bx, bz] = corners[(f + 1) % 4], out = new V3((ax + bx) / 2, 0, (az + bz) / 2).normalize(), nrm = out.clone().multiplyScalar(PK - LH).add(new V3(0, hs, 0));
        for (let i = 0; i < n; i++) {
          const p0 = new V3(lerp(ax, bx, i / n) * 1.04, LH + 0.02, lerp(az, bz, i / n) * 1.04), p1 = new V3(lerp(ax, bx, (i + 1) / n) * 1.04, LH + 0.02, lerp(az, bz, (i + 1) / n) * 1.04);
          const c = i % 2 ? white : col, fc = new V3().subVectors(p1, p0).cross(new V3().subVectors(peak, p0));
          if (fc.dot(nrm) >= 0) cloth.tri(p0, p1, peak, c, c, c); else cloth.tri(p0, peak, p1, c, c, c);
        }
        // scalloped valance hanging from the canopy edge
        const K = 5;
        for (let i = 0; i < n; i++) {
          const c = i % 2 ? white : col;
          for (let k = 0; k < K; k++) {
            const u0 = (i + k / K) / n, u1 = (i + (k + 1) / K) / n;
            const P0 = (u, y) => new V3(lerp(ax, bx, u) * 1.04, y, lerp(az, bz, u) * 1.04);
            const b0 = LH + 0.02 - VH * 0.6 - VH * 0.4 * Math.sin(Math.PI * (k / K)), b1 = LH + 0.02 - VH * 0.6 - VH * 0.4 * Math.sin(Math.PI * ((k + 1) / K));
            quadTo(cloth, P0(u0, b0), P0(u1, b1), P0(u1, LH + 0.02), P0(u0, LH + 0.02), out, c);
          }
        }
      }
      const grp = new THREE.Group();
      grp.name = 'fairTent';
      grp.add(meshOf(merge(frame), metalMat()), meshOf(merge(bags), mat('fabric', { map: TX.fabric() })));
      grp.add(meshOf(boxUV(cloth.geo(false), 6), mat('tentFabric', { map: TX.fabric(), side: THREE.DoubleSide })));
      grp.userData = { w: S3, d: S3, h: PK, colliders: corners.map(([x, z]) => ({ x, z, r: 0.07 })) };
      return grp;
    });
  }
  // painted cloth: colorful letters, bunting edges, paw prints and hearts
  const fairBannerTex = (text) => canvasTex('fairBanner:' + text, 1536, 288, (c, w, h) => {
    const cols = ['#e0405a', '#f28a3a', '#e8b830', '#4aa860', '#3a8ad0', '#8a5ac8'];
    c.fillStyle = '#fff4dc'; c.fillRect(0, 0, w, h);
    const n = 32, tw = w / n;
    for (let i = 0; i < n; i++) {
      c.fillStyle = cols[i % cols.length];
      c.beginPath(); c.moveTo(i * tw, 0); c.lineTo((i + 1) * tw, 0); c.lineTo((i + 0.5) * tw, h * 0.13); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(i * tw, h); c.lineTo((i + 1) * tw, h); c.lineTo((i + 0.5) * tw, h * 0.87); c.closePath(); c.fill();
    }
    const room = w - h * 2.4;
    let fs = Math.round(h * 0.46);
    c.font = FONT(fs);
    while (fs > 12 && c.measureText(text).width + text.length * fs * 0.04 > room) { fs -= 2; c.font = FONT(fs); }
    const sp = fs * 0.04, tot = c.measureText(text).width + sp * (text.length - 1);
    let x = (w - tot) / 2;
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    let ci = 0;
    for (const ch of text) {
      const cw = c.measureText(ch).width;
      if (ch !== ' ') {
        c.lineWidth = fs * 0.14; c.strokeStyle = '#ffffff'; c.strokeText(ch, x, h * 0.53);
        c.fillStyle = cols[ci++ % cols.length]; c.fillText(ch, x, h * 0.53);
      }
      x += cw + sp;
    }
    c.fillStyle = '#c8643a'; pawPath(c, h * 0.62, h * 0.52, h * 0.34); pawPath(c, w - h * 0.62, h * 0.52, h * 0.34);
    c.fillStyle = '#e05a7a'; heartPath(c, h * 1.12, h * 0.3, h * 0.16); c.fill(); heartPath(c, w - h * 1.12, h * 0.3, h * 0.16); c.fill();
  }, { srgb: true, clamp: true });
  // a long cloth banner (about 5 m) on two poles. userData = { w, h, colliders }
  function fairBanner(text = 'ADOPTION FAIR') {
    text = String(text == null ? 'ADOPTION FAIR' : text).slice(0, 40);
    return cachedGroup('fairBanner:' + text, () => {
      const BW = 5.0, BH = 0.94, PX = 2.62, PH = 2.75, by = 2.12, white = L(0xf6f4ee), ropeC = L(0xe8e0d0);
      const poles = [], ropes = [];
      for (const s of [-1, 1]) {
        const x = s * PX;
        poles.push(pipeGeo(x, 0, 0, x, PH, 0, 0.035, white, 8), paint(place(new THREE.IcosahedronGeometry(0.06, 1), x, PH + 0.04, 0), L(0xd8b040)));
        poles.push(paint(prep(new THREE.CylinderGeometry(0.2, 0.23, 0.06, 12)).translate(x, 0.03, 0), L(0x3a3a3a)));
        for (const y of [by + BH / 2 - 0.03, by - BH / 2 + 0.03]) ropes.push(pipeGeo(s * (BW / 2 - 0.01), y, 0, x - s * 0.03, y + 0.03, 0, 0.006, ropeC, 4));
      }
      const cloth = (back) => {
        const g = prep(new THREE.PlaneGeometry(BW, BH, 20, 2));
        eachVertex(g, (p) => { p.z = 0.035 * Math.sin(p.x * 1.9); p.y -= 0.035 * (1 - Math.pow(2 * p.x / BW, 2)); });
        if (back) g.rotateY(Math.PI);
        return paint(g.translate(0, by, 0), [1, 1, 1]);
      };
      const tm = mat('fairBanner:' + text, { map: fairBannerTex(text) });
      const grp = new THREE.Group();
      grp.name = 'fairBanner';
      grp.add(meshOf(merge(poles), paintMetalMat()), meshOf(merge(ropes), mat('plain', {})), meshOf(cloth(false), tm), meshOf(cloth(true), tm));
      grp.userData = { w: 2 * PX + 0.1, h: PH + 0.1, text, colliders: [{ x: -PX, z: 0, r: 0.12 }, { x: PX, z: 0, r: 0.12 }] };
      return grp;
    });
  }
  // a bunch of six helium balloons tied to a small weight; they sway in the shared wind. userData = {}
  function balloons() {
    return cachedGroup('balloons', () => {
      const cols = [0xe8404a, 0xf2c43a, 0x4a9ae0, 0x5ac06a, 0xe870b0, 0xf28a3a], wy = 0.07, parts = [];
      const prof = [[0, 0], [0.025, 0.012], [0.075, 0.06], [0.115, 0.14], [0.13, 0.21], [0.12, 0.28], [0.09, 0.33], [0.045, 0.36], [0, 0.368]];
      const spotsB = [[0, 1.98, 0], [0.24, 1.82, 0.1], [-0.22, 1.8, 0.12], [0.1, 1.7, -0.22], [-0.14, 1.64, -0.16], [0.03, 1.52, 0.24]];
      spotsB.forEach(([x, y, z], i) => {
        const c = L(cols[i]);
        const b = paint(lathe(prof, 10), (px, py) => mixc(mulc(c, 0.8), c, smooth(0.0, 0.25, py)));
        const knot = paint(lathe([[0, -0.02], [0.012, -0.012], [0.006, 0.004], [0, 0.006]], 6), mulc(c, 0.7));
        for (const g of [b, knot]) { g.rotateZ(-x * 0.8).rotateX(z * 0.8).translate(x, y, z); parts.push(g); }
        parts.push(tube(path([new V3(0, wy, 0), new V3(x * 0.3, y * 0.45, z * 0.3), new V3(x * 0.85, y * 0.85, z * 0.85), new V3(x, y - 0.02, z)], 8), 0.0016, { radial: 3, color: () => L(0xf4f4f4) }));
      });
      parts.push(roundBox(0.07, 0.06, 0.07, 0.015, L(0xd84a8a)).translate(0, 0.03, 0));
      parts.push(tube(path([new V3(0, wy - 0.01, 0), new V3(0.03, 0.04, 0.02), new V3(0.05, 0.02, -0.01)], 6), 0.003, { radial: 3, color: () => L(0xf2c43a) }));
      const grp = new THREE.Group();
      grp.name = 'balloons';
      grp.add(meshOf(merge(parts), mat('balloon', { std: true, roughness: 0.28, sway: 0.25 })));
      grp.userData = {};
      return grp;
    });
  }
  /* low portable exercise pen (0.7 m) of pastel panels with a gate on +Z, a soft mat, a water bowl and toys.
     userData = { w, d, h, inside, entry, doors, colliders, doorCollider } like the pound kennels */
  function playPen(w = 2.2, d = 1.8) {
    w = clamp(Math.round((+w || 2.2) * 100) / 100, 1.2, 5); d = clamp(Math.round((+d || 1.8) * 100) / 100, 1.0, 5);
    return cachedDoors('playPen:' + w.toFixed(2) + 'x' + d.toFixed(2), () => {
      const H = 0.7, hw = w / 2, hd = d / 2, GW = 0.6, gx0 = -GW / 2, gx1 = GW / 2;
      const cols = [0xec7e9a, 0x6cc4a2, 0x7cb0e6, 0xf0c850].map(L), white = L(0xf6f4ee), panels = [], posts = [], soft = [], bowl = [], toys = [];
      const panelParts = (len, c) => {
        const g = [boxG(len, 0.05, 0.03, len / 2, H - 0.025, 0, c), boxG(len, 0.04, 0.03, len / 2, 0.06, 0, c)];
        const ns = Math.max(2, Math.round(len / 0.095));
        for (let k = 1; k < ns; k++) g.push(boxG(0.022, H - 0.13, 0.018, (k / ns) * len, H / 2 + 0.005, 0, c));
        return g;
      };
      const segs = [], pts = new Map();
      const edge = (ax, az, bx, bz) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.7)); for (let i = 0; i < n; i++) segs.push([lerp(ax, bx, i / n), lerp(az, bz, i / n), lerp(ax, bx, (i + 1) / n), lerp(az, bz, (i + 1) / n)]); };
      edge(-hw, hd, -hw, -hd); edge(-hw, -hd, hw, -hd); edge(hw, -hd, hw, hd); edge(hw, hd, gx1, hd); edge(gx0, hd, -hw, hd);
      segs.forEach(([ax, az, bx, bz], i) => {
        const ang = Math.atan2(bz - az, bx - ax);
        for (const g of panelParts(Math.hypot(bx - ax, bz - az), cols[i % cols.length])) panels.push(g.rotateY(-ang).translate(ax, 0, az));
        for (const [x, z] of [[ax, az], [bx, bz]]) pts.set(x.toFixed(3) + ',' + z.toFixed(3), [x, z]);
      });
      for (const [x, z] of pts.values()) posts.push(pipeGeo(x, 0, z, x, H + 0.02, z, 0.02, white, 6), paint(place(new THREE.IcosahedronGeometry(0.03, 0), x, H + 0.03, z), white));
      // soft mat, steel water bowl, a bone and a ball
      soft.push(roundBox(w - 0.12, 0.035, d - 0.12, 0.015, L(0xb8a0d8)).translate(0, 0.0175, 0));
      const bx = hw - 0.3, bz = -hd + 0.3;
      bowl.push(lathe([[0, 0], [0.09, 0], [0.12, 0.01], [0.14, 0.06], [0.15, 0.065], [0.14, 0.067], [0.11, 0.024], [0, 0.024]], 14, L(0xd8dde2)).translate(bx, 0.035, bz));
      const water = paint(prep(new THREE.CircleGeometry(0.115, 14)).rotateX(-Math.PI / 2).translate(bx, 0.085, bz), L(0x6aa8d8));
      const bone = merge([boxG(0.16, 0.035, 0.035, 0, 0, 0, L(0xf6ecd2)), ...[[-0.085, 0.018], [-0.085, -0.018], [0.085, 0.018], [0.085, -0.018]].map(([x, z]) => paint(place(new THREE.IcosahedronGeometry(0.028, 0), x, 0, z), L(0xf6ecd2)))]);
      toys.push(bone.rotateY(0.7).translate(-hw * 0.4, 0.055, hd * 0.25), ballGeo().scale(0.7, 0.7, 0.7).translate(hw * 0.3, 0.035 + 0.063, hd * 0.35));
      const grp = new THREE.Group();
      grp.name = 'playPen';
      grp.add(meshOf(merge(panels), plasticMat()), meshOf(merge(posts), plasticMat()), meshOf(merge(soft), mat('fabric', { map: TX.fabric() }), false, true));
      grp.add(meshOf(merge(bowl), metalMat()), meshOf(water, waterMat(), false, true), meshOf(merge(toys), mat('toyBall', { std: true, roughness: 0.45 })));
      // the gate: hinged at gx0, panel along +x, swings in (toward -Z) with positive rotation.y
      const pv = pivot('penGate', gx0, 0, hd);
      pv.add(meshOf(merge([...panelParts(GW - 0.03, white), boxG(0.04, 0.08, 0.05, GW - 0.06, H * 0.62, 0.02, L(0xe8a040))]), plasticMat()));
      grp.add(pv);
      const cw = cageWalls(hw, hd, gx0, gx1, 0.03);
      grp.userData = { w, d, h: H, inside: { x: 0, z: 0, hw: hw - 0.05, hd: hd - 0.05 }, entry: { x: 0, z: hd + 0.35 }, doors: [doorRec('penGate', 'swing', 1.5)], colliders: cw.colliders, doorCollider: cw.doorCollider };
      return grp;
    });
  }
  // folding table 1.8 x 0.75 m with a gingham cloth, adoption papers, a jar of treats and an ADOPT ME card. userData = { w, d, h, colliders }
  function fairTable() {
    return cachedGroup('fairTable', () => {
      const TW = 1.8, TD = 0.75, TH = 0.74, drop = 0.32, hw = TW / 2, hd = TD / 2, gray6 = L(0x6a6e74), r = rng(1818);
      const metal = [], cloth = [], paper = [], cer = [], treats = [], glassG = [];
      for (const s of [-1, 1]) {
        const x = s * (hw - 0.16);
        for (const z of [-hd + 0.08, hd - 0.08]) metal.push(pipeGeo(x, 0, z, x, TH - 0.04, z, 0.014, gray6, 6), paint(prep(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 6)).translate(x, 0.01, z), L(0x2a2a2a)));
        metal.push(pipeGeo(x, 0.14, -hd + 0.08, x, 0.14, hd - 0.08, 0.011, gray6, 6));
      }
      cer.push(boxG(TW, 0.035, TD, 0, TH - 0.0175, 0, L(0xf0f0ee)));
      // the cloth: top and four hanging sides with soft folds
      cloth.push(paint(prep(new THREE.PlaneGeometry(TW + 0.04, TD + 0.04)).rotateX(-Math.PI / 2).translate(0, TH + 0.003, 0), [1, 1, 1]));
      const side = (len, ry, off) => {
        const g = prep(new THREE.PlaneGeometry(len, drop, 14, 2));
        eachVertex(g, (p) => { const k = (drop / 2 - p.y) / drop; p.z = (0.012 * Math.sin(p.x * 16) + 0.015) * k; });
        return paint(g.translate(0, TH + 0.003 - drop / 2, off).rotateY(ry), [1, 1, 1]);
      };
      cloth.push(side(TW + 0.04, 0, hd + 0.02), side(TW + 0.04, Math.PI, hd + 0.02), side(TD + 0.04, Math.PI / 2, hw + 0.02), side(TD + 0.04, -Math.PI / 2, hw + 0.02));
      // adoption forms in a little stack, a pen
      for (let k = 0; k < 4; k++) paper.push(boxG(0.21, 0.003, 0.297, -0.45 + (r() - 0.5) * 0.02, TH + 0.006 + k * 0.003, 0.05 + (r() - 0.5) * 0.02, L(0xfbfaf6), 1, (r() - 0.5) * 0.15));
      for (let k = 0; k < 5; k++) paper.push(boxG(0.15, 0.001, 0.008, -0.45, TH + 0.019, -0.04 + k * 0.035, L(0x9aa0a8), 1, 0));
      paper.push(paint(place(new THREE.IcosahedronGeometry(0.03, 0), -0.45, TH + 0.02, 0.13, 0, 0, 0, new V3(1, 0.1, 1)), L(0xc8643a)));
      cer.push(pipeGeo(-0.3, TH + 0.012, 0.0, -0.28, TH + 0.012, 0.14, 0.006, L(0x2e5a9a), 6));
      // a glass jar of treats with a red lid
      const jx = 0.48, jz = -0.08, jp = [[0, 0], [0.07, 0], [0.075, 0.01], [0.075, 0.16], [0.06, 0.18], [0.055, 0.19], [0, 0.19]];
      glassG.push(lathe(jp, 14, [1, 1, 1]).translate(jx, TH, jz));
      cer.push(lathe([[0, 0], [0.06, 0], [0.062, 0.035], [0, 0.035]], 14, L(0xd8443a)).translate(jx, TH + 0.185, jz));
      for (let i = 0; i < 14; i++) {
        const a = r() * TAU, dd = r() * 0.045, y = TH + 0.02 + (i / 14) * 0.1, tx = jx + Math.cos(a) * dd, tz = jz + Math.sin(a) * dd;
        if (i % 2) treats.push(paint(prep(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 7)).rotateX(r() * 1.4).translate(tx, y, tz), L(0xb07a3a)));
        else treats.push(merge([boxG(0.05, 0.014, 0.014, 0, 0, 0, L(0xd8b07a)), ...[[-0.026, 0.008], [-0.026, -0.008], [0.026, 0.008], [0.026, -0.008]].map(([x, z]) => paint(place(new THREE.IcosahedronGeometry(0.011, 0), x, 0, z), L(0xd8b07a)))]).rotateY(r() * 3).rotateZ(r() - 0.5).translate(tx, y, tz));
      }
      const grp = new THREE.Group();
      grp.name = 'fairTable';
      grp.add(meshOf(merge(metal), metalMat()), meshOf(boxUV(merge(cloth), 10), mat('gingham', { map: TX.gingham(), side: THREE.DoubleSide })));
      grp.add(meshOf(merge(paper), mat('fabric', { map: TX.fabric() })), meshOf(merge(cer), ceramicMat()), meshOf(merge(treats), foodMat()), glassMesh(merge(glassG)));
      // the ADOPT ME tent card, readable from both sides of the table
      const tex = boardTex('adoptMe', 'ADOPT ME', { w: 1024, h: 224, size: 0.56, bg: '#fff6e0', border: '#e05a7a', ink: '#c8364a', paw: '#e05a7a' });
      const cwid = 0.52, chh = 0.114, tilt = 0.32, cx = 0.02, cz = 0.18, ry = chh * Math.cos(tilt);
      const fA = decal(tex, 'adoptMeMat', cwid, chh, cx, TH + ry / 2, cz + (chh / 2) * Math.sin(tilt));
      fA.rotation.set(-tilt, 0, 0);
      const fB = decal(tex, 'adoptMeMat', cwid, chh, cx, TH + ry / 2, cz - (chh / 2) * Math.sin(tilt));
      fB.rotation.set(tilt, Math.PI, 0);
      grp.add(fA, fB);
      grp.userData = { w: TW, d: TD, h: TH, colliders: [{ box: true, x: 0, z: 0, hw: hw + 0.03, hd: hd + 0.03, rot: 0 }] };
      return grp;
    });
  }

  /* ---------- things people carry: origin at the hand grip, the thing hangs below (+Y up), forward is +Z ---------- */
  // plastic pet carrier 0.5 (z) x 0.32 x 0.32 m: the top handle is the grip; a wire door on +Z swings out (negative angle)
  function petCarrier() {
    return cachedDoors('petCarrier', () => {
      const CL = 0.5, CW = 0.32, CH = 0.32, hl = CL / 2, hw = CW / 2, yT = -0.06, yB = yT - CH, ym = (yT + yB) / 2;
      const shellC = L(0x8ec8d8), baseC = L(0x6a6e74), shell = [], dark = [], rods = [];
      const body = roundBox(CW, CH, CL - 0.03, 0.04, null).translate(0, ym, -0.015);
      shell.push(paint(body, (x, y) => (y > ym + 0.01 ? shellC : baseC)));
      shell.push(roundBox(CW + 0.016, 0.02, CL - 0.014, 0.008, mulc(baseC, 0.85)).translate(0, ym + 0.01, -0.015));
      // front bezel around the door opening, dark inside
      const ow = 0.23, oh = 0.22, fz = hl - 0.03;
      shell.push(boxG(CW, (CH - oh) / 2, 0.04, 0, yT - (CH - oh) / 4, fz, shellC), boxG(CW, (CH - oh) / 2, 0.04, 0, yB + (CH - oh) / 4, fz, baseC));
      for (const s of [-1, 1]) shell.push(boxG((CW - ow) / 2, oh, 0.04, s * (ow / 2 + (CW - ow) / 4), ym, fz, shellC));
      dark.push(paint(prep(new THREE.PlaneGeometry(ow, oh)).translate(0, ym, hl - 0.045), L(0x16181a)));
      // vents along both sides of the top shell
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) dark.push(boxG(0.004, 0.06, 0.03, s * (hw + 0.001), ym + 0.07, -0.15 + k * 0.09, L(0x2a2c30)));
      // handle on top
      for (const z of [-0.075, 0.075]) shell.push(boxG(0.035, 0.06, 0.03, 0, yT + 0.022, z, baseC));
      shell.push(roundBox(0.03, 0.026, 0.19, 0.012, baseC).translate(0, 0, 0));
      const grp = new THREE.Group();
      grp.name = 'petCarrier';
      grp.add(meshOf(merge(shell), plasticMat()), meshOf(merge(dark), darkMat(), false, true));
      // wire door, hinged at its -X edge
      const dW = ow - 0.01, dH = oh - 0.01, chrome = L(0xd0d4d8);
      rods.push(pipeGeo(0, -dH / 2, 0, dW, -dH / 2, 0, 0.004, chrome, 4), pipeGeo(0, dH / 2, 0, dW, dH / 2, 0, 0.004, chrome, 4), pipeGeo(0.002, -dH / 2, 0, 0.002, dH / 2, 0, 0.004, chrome, 4), pipeGeo(dW, -dH / 2, 0, dW, dH / 2, 0, 0.004, chrome, 4));
      for (let k = 1; k < 7; k++) rods.push(pipeGeo(k * dW / 7, -dH / 2, 0, k * dW / 7, dH / 2, 0, 0.0025, chrome, 4));
      rods.push(pipeGeo(0, 0, 0, dW, 0, 0, 0.0025, chrome, 4), boxG(0.03, 0.05, 0.015, dW - 0.01, 0, 0.01, chrome));
      const pv = pivot('carrierDoor', -dW / 2, ym, hl - 0.005);
      pv.add(meshOf(merge(rods), metalMat()));
      grp.add(pv);
      // roll: suggested outward tilt so the wide box clears the leg (rotation.z = -roll in the right hand, +roll in the left)
      grp.userData = { len: CL, w: CW, h: CH + 0.06, roll: 0.22, doors: [doorRec('carrierDoor', 'swing', -1.6)] };
      return grp;
    });
  }
  // animal control net: a 1.5 m pole gripped a third of the way up, pointing up and a little forward, a 0.45 m hoop and a net bag
  function catchNet() {
    return cachedGroup('catchNet', () => {
      const tilt = 0.32, y0 = -0.5, y1 = 1.0, HR = 0.225, hc = new V3(0, y1 + 0.03 + HR, 0);
      const metal = [], grip = [], netS = soup();
      metal.push(pipeGeo(0, y0, 0, 0, y1 + 0.035, 0, 0.014, L(0xc8ccd0), 8));
      grip.push(pipeGeo(0, -0.15, 0, 0, 0.17, 0, 0.02, L(0x2a2a2a), 8), pipeGeo(0, y0 - 0.01, 0, 0, y0 + 0.04, 0, 0.017, L(0x2a2a2a), 8));
      metal.push(paint(prep(new THREE.TorusGeometry(HR, 0.008, 5, 24)).translate(hc.x, hc.y, hc.z), L(0xd8dce0)));
      // the bag hangs back from the hoop and droops under its own weight (gravity in the pole frame)
      const gp = new V3(0, -Math.cos(tilt), Math.sin(tilt)), depth = 0.42, NR = 8, NS = 16, ring = [];
      for (let i = 0; i <= NR; i++) {
        const t = i / NR, ctr = hc.clone().add(new V3(0, 0, -depth * t)).addScaledVector(gp, 0.2 * t * t), s = Math.max(0.06, Math.pow(1 - t, 0.75));
        const row = [];
        for (let j = 0; j <= NS; j++) { const a = (j / NS) * TAU; row.push(new V3(ctr.x + Math.cos(a) * HR * s, ctr.y + Math.sin(a) * HR * s, ctr.z)); }
        ring.push(row);
      }
      const nc = [1, 1, 1];
      for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
        const uA = (j / NS) * TAU * HR / 0.1, uB = ((j + 1) / NS) * TAU * HR / 0.1, vA = (i / NR) * 0.5 / 0.1, vB = ((i + 1) / NR) * 0.5 / 0.1;
        netS.quad(ring[i][j], ring[i + 1][j], ring[i + 1][j + 1], ring[i][j + 1], nc, nc, nc, nc, [uA, vA], [uA, vB], [uB, vB], [uB, vA]);
      }
      const net = netS.geo(true);
      const all = [...metal, ...grip, net];
      for (const g of all) g.rotateX(tilt);
      const grp = new THREE.Group();
      grp.name = 'catchNet';
      grp.add(meshOf(merge(metal), metalMat()), meshOf(merge(grip), darkMat()));
      grp.add(meshOf(net, mat('netting', { map: TX.chain(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0x34382f, std: true, roughness: 0.85 })));
      grp.userData = { len: 1.5 };
      return grp;
    });
  }
  // woven basket full of carrots; the arched handle (running along z) is the grip
  function carrotBasket() {
    return cachedGroup('carrotBasket', () => {
      const r = rng(5353), rimY = -0.24, bh = 0.2, sz = 1.25, by0 = rimY - bh + 0.005;
      const wick = [], carrots = [], fill = [];
      const prof = [[0, 0], [0.12, 0], [0.145, 0.025], [0.158, 0.11], [0.168, 0.195], [0.178, 0.205], [0.17, 0.218], [0.155, 0.205], [0.148, 0.11], [0.13, 0.03], [0, 0.02]];
      const basket = lathe(prof, 12, L(0xc89a5a));
      const uv = basket.attributes.uv.array;
      for (let i = 0; i < uv.length; i += 2) { uv[i] *= 16; uv[i + 1] *= 6; }
      wick.push(basket.scale(1, 1, sz).translate(0, by0, 0));
      wick.push(paint(prep(new THREE.TorusGeometry(0.172, 0.013, 4, 18)).rotateX(Math.PI / 2).scale(1, 1, sz).translate(0, rimY + 0.012, 0), L(0xb08448)));
      const hp = [];
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; hp.push(new V3(0, rimY + 0.01 + (0 - rimY - 0.01) * Math.sin(a), -Math.cos(a) * 0.205)); }
      wick.push(tube(hp, 0.012, { radial: 5, color: () => L(0xb08448), vLen: 0.05, uRep: 1 }));
      fill.push(paint(prep(new THREE.CircleGeometry(0.15, 12)).rotateX(-Math.PI / 2).scale(1, 1, sz).translate(0, rimY - 0.05, 0), L(0x5a3a20)));
      // carrots standing in the basket, leaning out so the leaves miss the handle
      [[-0.09, -0.1, -0.35], [0.09, -0.09, 0.35], [-0.08, 0.06, -0.3], [0.08, 0.08, 0.3], [-0.03, 0.15, -0.2], [0.03, -0.17, 0.25], [0.1, 0.0, 0.45]].forEach(([x, z, lean]) => {
        const len = 0.15 + r() * 0.05;
        carrots.push(carrotGeo(len, r, 3).rotateY(r() * TAU).rotateZ(lean).rotateX((r() - 0.5) * 0.3).translate(x, rimY + 0.02 + r() * 0.04, z));
      });
      const grp = new THREE.Group();
      grp.name = 'carrotBasket';
      grp.add(meshOf(merge(wick), mat('wicker', { map: TX.weave() })), meshOf(merge(fill), darkMat(), false, false), meshOf(merge(carrots), carrotMat()));
      grp.userData = { roll: 0.14 };
      return grp;
    });
  }
  // closed cloth-bound hardcover book (0.24 tall, 0.17 wide, 0.035 thick) held by its spine: spine on top along z, pages below
  function book() {
    return cachedGroup('book', () => {
      const BH = 0.24, BW = 0.17, BT = 0.035, cv = 0.004, top = 0.012, coverC = L(0x2e5a8a), gold = L(0xd8b048), gs = [];
      for (const s of [-1, 1]) gs.push(boxG(cv, BW, BH, s * (BT / 2 - cv / 2), top - BW / 2, 0, coverC));
      const sp = prep(new THREE.CylinderGeometry(BT / 2, BT / 2, BH, 8, 1, false, 0, Math.PI)).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
      gs.push(paint(sp.translate(0, top - 0.004, 0), mulc(coverC, 0.9)));
      gs.push(boxG(BT - 2 * cv, BW - 0.01, BH - 0.012, 0, top - BW / 2 - 0.004, 0, L(0xf4eedc)));
      for (const s of [-1, 1]) gs.push(boxG(0.002, 0.03, BH * 0.7, s * (BT / 2 + 0.001), top - 0.06, 0, gold), boxG(0.002, 0.008, BH * 0.7, s * (BT / 2 + 0.001), top - 0.1, 0, gold));
      for (const z of [-BH * 0.32, BH * 0.32]) gs.push(boxG(BT + 0.004, 0.004, 0.012, 0, top + BT / 2 - 0.006, z, gold));
      const grp = new THREE.Group();
      grp.name = 'book';
      grp.add(meshOf(merge(gs), mat('fabric', { map: TX.fabric() })));
      grp.userData = { w: BT, h: BW, len: BH };
      return grp;
    });
  }

  /* ============================================================
     Public API
     ============================================================ */
  // the building blocks, for the modules that add more scenery after this one (36_city, 37_street): Env._k
  const KIT = {
    TAU, V3, clamp, lerp, smooth, rng, strSeed, noise3, fbm, s2l, L, lcol, mixc, mulc, prep, paint, setAttr1, setGlow, setTint,
    merge, smoothNormals, boxUV, eachVertex, place, soup, path, tube, canvasTex, wrapDraw, gray, mat, depthMat, TX, PROPS, VARIANTS,
    propCache, boxG, meshOf, wallQuadZ, wallQuadX, polyFan, polyX, polyZ, beam, roofX, roofHip, windowParts, addWindow, doorGeo,
    chimneyGeo, roundBox, doorRec, resolveDoors, setDoors, cachedDoors, cachedGroup, pivot, glassMat, glassMesh, quadTo, pipeGeo,
    vPanel, rrect, hexOf, sign, nightU, autumnU, windU,
    // round 14: for the Arctic Ocean and the look under the water (39_arctic)
    displayColor, waterUniforms, ico, profPts, leafStrip, upNormals, makeRock,
    // round 11: the tree parts, for 39_savanna's trees
    crown, leafPart, trunkPts, branch, barkColor, flareRad, climbInfo, frond, FALL, C,
    // round 19: the bark material (bump mapped) and the far version of a tree (fewer leaf cards)
    barkMat, treeLod,
    // round 11: the food skin helpers, for the foods in 38_food
    skinTex, mapUV, PLAIN, SKV, mixRGB, mulRGB, latheF,
  };
  return {
    _k: KIT,
    prop, barn, fence, garden, grass, grassFine, water, waterUniforms, sky, clouds, cloudSea, rainbow, fireflies,
    glowTexture, leafTexture, food, foodUpdate, addFood,
    wind: windU,
    get propTypes() { return Object.keys(PROPS); },
    propVariants: (type) => VARIANTS[type] || 1,
    autumn: (a) => { if (a !== undefined) autumnU.value = clamp(+a || 0, 0, 1); return autumnU.value; },
    setNight: (n) => { if (n !== undefined) nightU.value = clamp(+n || 0, 0, 1); return nightU.value; },
    autumnUniform: autumnU, nightUniform: nightU,
    house, interior, pound, poundInterior,
    picket, pen, kennel, sign,
    jackolantern, scarecrow, fallingLeaves,
    nest, egg,
    setDoors, barnInterior, terrarium, birdCage, hutch,
    gate, coop, shelter, trough, hayRack, goatPlatform, mudPatch,
    school, schoolInterior, playground, boxTrap, fishTrap,
    fairTent, fairBanner, balloons, playPen, fairTable,
    petCarrier, catchNet, carrotBasket, book,
  };
})();
