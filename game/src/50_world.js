/* ---------- worlds: endless terrain in tiles, water, plants, farms, colliders, houses, ground cover ---------- */
const World = (() => {
  const TILE = 64, TSEG = 32;   // terrain and plants are made in 64 m tiles around the player
  const RS = 256;               // landmark regions: away from the middle each one may hold a lake, a pond, a farm...
  const CORE = 200;             // the hand-made middle of each world (its own lakes, farm and village)
  const ROOM_X = 50000;         // the insides of houses and barns live far away at x >= ROOM_X
  const DYN_X = ROOM_X + 4000;  // the inside of a building out in the wilds (one at a time)
  const SHADOW_R = 48;          // plants closer than this cast shadows
  const SMALL = { rock: 1, fern: 1, mushroom: 1, stump: 1, log: 1, cattail: 1, lily: 1, pumpkin: 1, cornstalk: 1, hay: 1,
    // street things you only notice up close
    hydrant: 1, trashcan: 1, newsbox: 1, bikerack: 1, bollard: 1, mailbox: 1, parkingmeter: 1, cone: 1, barrier: 1, sandwichboard: 1, cafetable: 1, trashbags: 1,
    recycling: 1, pallet: 1, crates: 1, acunit: 1, gaspipe: 1, wheelstop: 1, treegrate: 1, bicycle: 1, drinking: 1, flowerbed: 1, planter: 1, noparking: 1, parkingsign: 1,
    // round 7 food plants
    mushrooms: 1, melonpatch: 1, lettucebed: 1, birdfeeder: 1,
    // round 14: the Arctic Ocean's sea floor and bits of ice
    urchins: 1, anemones: 1, sponge: 1, seaweed: 1, brash: 1,
    // round 18: the Coral Reef's corals and the things on its sand (the reef's own fish are Env.reef.life)
    crestcoral: 1, slopecoral: 1, wallcoral: 1, bommie: 1, staghorn: 1, reefbits: 1, barrelsponge: 1, giantclam: 1, starfish: 1, diadema: 1, beachgrass: 1 };
  // drawn out to a middle distance (parked cars, signs and the like)
  const MID = { parked: 1, stopsign: 1, streetsign2: 1, oneway: 1, speedlimit: 1, busstopsign: 1, crosswalksign: 1, dumpster: 1, fence8: 1, foodcart: 1, phonebooth: 1,
    streetclock: 1, planterbox: 1, parkbooth: 1, bench: 1, parkbench: 1, picnic: 1, busstop: 1, statue: 1, trafficpole: 1,
    sunflower: 1, cornrow: 1, kelp: 1, driftwood: 1, icerubble: 1 };
  const LOD_D = 120;            // towers farther than this are drawn with their simple version
  // rules and placements for props that may not exist yet (made by the food kit in 38_food)
  const HASP = (t) => !!(Env._k && Env._k.PROPS[t]);
  const R7 = (list) => list.filter((o) => HASP(o.type));
  // round 7 animals, only when they are in the game
  const SP7 = (list) => list.filter((o) => typeof SPECIES !== 'undefined' && SPECIES[o.sp]);
  // round 20: the wild birds of all three bird sets (the Land, the Meadow, the Forest, the Savanna) go through
  // this one switch (off: a check build without them, where every older animal is built as before; round 20 lead: the
  // one R20_WILD in 00_core now switches every round 20 helper's wild birds)
  const SP20 = (list) => (R20_WILD ? SP7(list) : []);
  const BIG = { apartment: 1, office: 1, midrise: 1, storefront: 1 };   // city buildings: one draw each, always with shadows
  const dummy = new THREE.Object3D();
  // round 19: a touch device (a phone or tablet) gets less of the fine detail that is only seen close up
  const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;

  /* ---- shape helpers ---- */
  function segDist(px, pz, ax, az, bx, bz) {
    const vx = bx - ax, vz = bz - az, t = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz), 0, 1);
    return Math.hypot(px - ax - vx * t, pz - az - vz * t);
  }
  function pathDist(px, pz, pts) { let d = 1e9; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])); return d; }
  function mix(o, c, t) { if (t <= 0) return o; if (t > 1) t = 1; o.r += (c.r - o.r) * t; o.g += (c.g - o.g) * t; o.b += (c.b - o.b) * t; return o; }
  function shore(o, h, sand, mud) { if (h < 0.4) mix(o, sand, smooth((0.4 - h) / 0.45)); if (h < -0.2) mix(o, mud, smooth((-0.2 - h) / 1.3)); }
  const P = linear;
  const gauss = (u, w) => Math.exp(-(u / w) * (u / w));
  // a pond or lake with a wobbly shoreline: blends h toward depth inside radius r
  function water(n, h, x, z, L, depth) {
    const dx = x - L.x, dz = z - L.z, a = Math.atan2(dz, dx);
    const r = L.r * (1 + 0.17 * n(Math.cos(a) * 1.4 + L.x * 0.01, Math.sin(a) * 1.4 + L.z * 0.01));
    return lerp(h, depth, smooth((1 - Math.hypot(dx, dz) / r) / 0.5));
  }
  // local coordinates inside a rotated rectangle (same rotation sense as object.rotation.y)
  const toLocal = (R, x, z) => { const dx = x - R.x, dz = z - R.z, c = Math.cos(R.rot || 0), s = Math.sin(R.rot || 0); return [dx * c - dz * s, dx * s + dz * c]; };
  const toWorld = (hx, hz, rot, lx, lz) => [hx + lx * Math.cos(rot) + lz * Math.sin(rot), hz - lx * Math.sin(rot) + lz * Math.cos(rot)];
  // flatten a (rotated) rectangle to height y with a soft edge
  function flatRect(h, x, z, R, y) {
    const [lx, lz] = R.rot ? toLocal(R, x, z) : [x - R.x, z - R.z];
    const d = Math.max(Math.abs(lx) - R.hw, Math.abs(lz) - R.hd, 0);
    return lerp(h, y, 1 - smooth(d / (R.soft || 12)));
  }
  const inRect = (R, x, z, pad = 0) => { const [lx, lz] = toLocal(R, x, z); return Math.abs(lx) < R.hw + pad && Math.abs(lz) < R.hd + pad; };
  const ring = (x, z) => Math.max(Math.abs(x), Math.abs(z));          // square distance from the middle
  const outer = (x, z, a, b) => smooth((ring(x, z) - a) / (b - a));     // 0 in the middle, 1 far out
  // is there water a few meters away? (for willows and reeds)
  const nearWater = (x, z, h, H) => H(x + 7, z) < 0 || H(x - 7, z) < 0 || H(x, z + 7) < 0 || H(x, z - 7) < 0;

  /* ---- world definitions ----
     H: the ground height (landmarks out in the wilds are added on top by build())
     build(w): the hand-made middle (structures and placed plants)
     rules: plants scattered everywhere, tile by tile ("per" = how many per 64 m tile at full strength)
     landmarks: what each 256 m region away from the middle may hold
     ambient: wild animals that show up around you out in the wilds */
  /* ---------- round 10: the zoos (their layout is in 49_plan ZOOS) ---------- */
  const PEN_NAMES = { giraffe: 'Giraffes and zebras', rhino: 'Rhinos', croc: 'Crocodiles', polar: 'Polar bears', leopard: 'Snow leopards', aviary: 'Birds', otter: 'Otters',
    deer: 'Deer', moose: 'Moose', bats: 'Fruit bats', fox: 'Foxes', goats: 'Goats', pigs: 'Pigs', bunnies: 'Bunnies', hens: 'Chickens',
    brachio: 'Brachiosaurus', trex: 'T. rex', saber: 'Saber-toothed cats',
    // round 11: Safari Park, and the petting zoo's cows
    lions: 'Lions', tigers: 'Tigers', cheetahs: 'Cheetahs', camels: 'Camels', leopards: 'Leopards', ocelots: 'Ocelots', komodo: 'Komodo dragons', pandas: 'Giant pandas',
    reptiles: 'Lizards', cows: 'Cows',
    // round 15: the zebras' pen in Safari Park (in the City Zoo they share the giraffes' paddock)
    zebras: 'Zebras',
    // round 16: the City Zoo's flamingos and penguins
    flamingos: 'Flamingos', penguins: 'Penguins',
    // round 17: Dino Park's velociraptors and pterodactyls
    raptors: 'Velociraptors', ptero: 'Pterodactyls' };
  // round 17: the plant eaters' paddock in Dino Park (it was the brachiosauruses' alone)
  PEN_NAMES.brachio = 'Plant-eating dinosaurs';
  const SIDE_ROT = { n: 0, s: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
  function buildZoo(w, Z) {
    const H = w.H, hw = Z.hw, hd = Z.hd, at = (lx, lz) => [Z.x + lx, Z.z + lz];
    // the outer fence, open at the gate
    const gw = Z.id === 'dino' ? 9 : 6;
    const side = (a, b, open) => {
      if (!open) { w.fenceLine([at(a[0], a[1]), at(b[0], b[1])], Z.wall); return; }
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
      w.fenceLine([at(a[0], a[1]), at(mx - ux * gw / 2, mz - uz * gw / 2)], Z.wall);
      w.fenceLine([at(mx + ux * gw / 2, mz + uz * gw / 2), at(b[0], b[1])], Z.wall);
    };
    side([-hw, -hd], [hw, -hd], Z.gate === 's'); side([hw, -hd], [hw, hd], Z.gate === 'e'); side([hw, hd], [-hw, hd], Z.gate === 'n'); side([-hw, hd], [-hw, -hd], Z.gate === 'w');
    // the entrance arch with the zoo's name
    const [gx, gz] = Plan.zooGate(Z, 0), rot = SIDE_ROT[Z.gate];
    if (Env.zooArch) {
      const look = { cityzoo: { bg: '#2f6b3a' }, petting: { bg: '#b8572e', stone: 0x9a7c5c }, dino: { bg: '#3a3a30', ink: '#f2c23a', stone: 0x6a665e, h: 6.4 },
        safari: { bg: '#6a4a24', ink: '#f6e2a8', stone: 0x8a7a5c } }[Z.id] || {};
      const a = Env.zooArch(Z.name, Object.assign({ w: gw }, look)); a.userData.bake = 1; w.addObj(a, gx, gz, rot);
      for (const c of a.userData.colliders) { const [x, z] = toWorld(gx, gz, rot, c.x, c.z); w.addCollider({ x, z, r: c.r }); }
    }
    // the pens, each with its name on a sign by its gate
    for (const p of Z.pens) {
      const big = p.hw > 15;
      w.addEnclosure({ x: p.wx, z: p.wz, hw: p.hw, hd: p.hd, rot: 0, style: p.style, gate: p.gate, gateLen: big ? 3 : 2, mud: p.mud, platform: p.platform, coop: p.coop, trough: !p.pool && !p.coop && Z.id !== 'dino' });
      const out = { n: [0, p.hd + 1.3], s: [0, -p.hd - 1.3], e: [p.hw + 1.3, 0], w: [-p.hw - 1.3, 0] }[p.gate], along = p.gate === 'n' || p.gate === 's' ? [3.2, 0] : [0, 3.2];
      if (PEN_NAMES[p.id]) w.addSign(PEN_NAMES[p.id], p.wx + out[0] + along[0], p.wz + out[1] + along[1], SIDE_ROT[p.gate]);
      const inPen = (m) => (r) => [p.wx + (r() * 2 - 1) * (p.hw - m), p.wz + (r() * 2 - 1) * (p.hd - m)];
      const dry = (x, z) => !p.pool || Math.hypot(x - p.pool.wx, z - p.pool.wz) > p.pool.r + 2.5;
      // the whole pen counts as taken (addEnclosure), so its plants and rocks only keep apart from each other
      const free = [];
      if (p.trees) w.scatter({ type: p.treeType || (p.id === 'giraffe' ? 'oak' : 'birch'), variants: [0, 1], n: p.trees, tries: p.trees * 12, free, sample: inPen(4), test: dry, gap: 7, scale: [1.0, 1.3] });
      // round 11: acacias for the big cats, bamboo for the pandas, date palms for the camels
      if (p.acacia) w.scatter({ type: 'acacia', variants: [0, 1, 2], n: p.acacia, tries: p.acacia * 12, free, sample: inPen(6), test: dry, gap: 12, scale: [0.9, 1.15] });
      if (p.bamboo) w.scatter({ type: 'bamboo', variants: [0, 1], n: p.bamboo, tries: p.bamboo * 12, free, sample: inPen(3), test: dry, gap: 5, scale: [0.9, 1.1] });
      if (p.palms) w.scatter({ type: 'datepalm', variants: [0, 1], n: p.palms, tries: p.palms * 12, free, sample: inPen(4), test: dry, gap: 8, scale: [0.9, 1.1] });
      if (p.rocks) w.scatter({ type: p.id === 'polar' || p.snowy ? 'snowrock' : 'rock', variants: [0, 1, 2], n: p.rocks, free, sample: inPen(2), test: dry, gap: 3, scale: [1.2, 2.4] });
      if (p.jungle) {
        w.scatter({ type: 'palm', variants: [0, 1], n: p.jungle, free, sample: inPen(5), test: dry, gap: 9, scale: [1.1, 1.5] });
        w.scatter({ type: 'bigleaf', n: Math.round(p.jungle * 0.8), free, sample: inPen(3), test: dry, gap: 4, scale: [1.2, 1.8] });
        w.scatter({ type: 'fern', n: p.jungle * 2, free, sample: inPen(2), test: dry, gap: 2, scale: [1.2, 1.8] });
      }
    }
    // benches, lamps and trash cans along the paths (not on Dino Park's narrow walkway between the pens)
    for (const [ax, az, bx, bz, wd] of Z.wpaths) {
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
      const inside = (x, z) => Math.abs(x - Z.x) < hw - 2 && Math.abs(z - Z.z) < hd - 2;
      for (let s = 9, k = 0; s < len - 6; s += 15, k++) {
        const sd = k % 2 ? 1 : -1, x = ax + ux * s + nx * sd * (wd / 2 + 0.9), z = az + uz * s + nz * sd * (wd / 2 + 0.9);
        if (!inside(x, z) || Plan.zooPathD(Z, x, z) < 0.3) continue;
        const face = Math.atan2(-nx * sd, -nz * sd);
        if (Z.id !== 'dino' && k % 3 !== 2) w.putProp('parkbench', 0, x, z, face);
        else w.putProp('parklamp', 0, x, z, face);
        if (k % 4 === 1) w.putProp('trashcan', 0, x + ux * 1.4, z + uz * 1.4, face);
      }
    }
    // shade trees and flower beds between the pens and the paths
    const free = (x, z) => !Z.pens.some((p) => Math.abs(x - p.wx) < p.hw + 2.5 && Math.abs(z - p.wz) < p.hd + 2.5) && Plan.zooPathD(Z, x, z) > 2.5 && Math.abs(x - Z.x) < hw - 3 && Math.abs(z - Z.z) < hd - 3;
    const inZoo = (r) => [Z.x + (r() * 2 - 1) * (hw - 3), Z.z + (r() * 2 - 1) * (hd - 3)];
    const shade = { cityzoo: [['oak', 16], ['maple', 12], ['birch', 10], ['bush', 14]], petting: [['oak', 3], ['apple', 2], ['bush', 4]], dino: [['palm', 18], ['bigleaf', 14], ['fern', 20]],
      safari: [['acacia', 12], ['bush', 12], ['termite', 4]] }[Z.id] || [];
    for (const [type, n] of shade) w.scatter({ type, variants: type === 'bigleaf' || type === 'fern' ? [0] : [0, 1], n, sample: inZoo, test: free, gap: type === 'bigleaf' || type === 'bush' ? 4 : type === 'fern' ? 2 : 8, scale: [1.0, 1.35], spot: type === 'apple' ? 'apple' : type === 'bush' ? 'berries' : null, spotR: type === 'bush' ? 1.1 : 2.6 });
    if (Z.id !== 'dino') w.scatter({ type: 'flowerbed', variants: [0, 1], n: Z.id === 'cityzoo' ? 10 : 4, sample: inZoo, test: free, gap: 5 });
    // the things each kind of zoo has by its gate
    const [ix, iz] = Plan.zooGate(Z, -9), inward = rot + Math.PI;
    const off = (d, s) => toWorld(ix, iz, rot, s, d);
    if (Z.props === 'city') {
      w.putProp('parkbooth', 0, ...off(2, 7), inward);
      w.putProp('foodcart', 0, Z.x - hw + 14, Z.z - 8, Math.PI / 2);
      for (let i = 0; i < 4; i++) w.putProp('picnic', 0, Z.x - hw + 9 + (i % 2) * 7, Z.z + 6 + Math.floor(i / 2) * 8, 0);
      w.putProp('drinking', 0, ...off(-2, -6), inward);
    } else if (Z.props === 'farm') {
      w.scatter({ type: 'hay', n: 3, sample: (r) => [Z.x + (r() * 2 - 1) * 4, Z.z - hd + 3 + r() * 2], gap: 2.5, spot: 'hay', spotR: 1 });
      w.putProp('picnic', 0, Z.x + 18, Z.z - hd + 4, 0);
    } else if (Z.props === 'dino') {
      w.putProp('kiosk', 0, ...off(2, 9), inward);
      w.putProp('foodcart', 1, ...off(-1, -10), inward);
      for (let i = 0; i < 3; i++) w.putProp('picnic', 0, Z.x - 30 - i * 9, Z.z + hd - 12, 0);
      w.scatter({ type: 'palm', variants: [0, 1], n: 8, sample: (r) => [Z.x + (r() < 0.5 ? -1 : 1) * (8 + r() * 70), Z.z + hd - 4 - r() * 8], gap: 7, scale: [1.0, 1.3] });
    }
  }
  function buildZoos(w) { for (const Z of Plan.ZOOS || []) buildZoo(w, Z); }
  // the animals in the zoo pens (only species that are in the game)
  const ZOO_ANIMALS = () => {
    const out = [];
    for (const Z of Plan.ZOOS || []) for (const p of Z.pens) for (const [sp, n, kids] of p.sp) out.push({ sp, n, kids, pen: { x: p.wx, z: p.wz, hw: p.hw - 1.5, hd: p.hd - 1.5, rot: 0 }, zoo: Z.id });
    return SP7(out);
  };

  // round 19: the wildflowers of the Land and the Meadow (35_envkit makeWild): variant, tries per 4 m cell, how big the
  // drifts are (noise frequency), how much of the ground they cover (noise threshold), plant size, colors (the tint of
  // the flower heads: white or pink clover; purple, blue, pink or white lupines)
  const WILD_LAND = [
    { v: 0, n: 8, f: 0.05, th: 0.05, s: [0.9, 1.25], cols: [[1, 1, 1]] },
    { v: 1, n: 9, f: 0.08, th: -0.12, s: [0.8, 1.25], cols: [[1, 1, 1], [1, 1, 1], [0.95, 0.5, 0.72]] },
    { v: 2, n: 2, f: 0.035, th: 0.28, s: [1.0, 1.35], cols: [[0.3, 0.12, 0.75], [0.3, 0.12, 0.75], [0.2, 0.25, 0.85], [0.9, 0.3, 0.6], [0.95, 0.93, 0.97]] },
  ];
  const DEFS = {
    land(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3), n5 = makeNoise(seed + 4);
      const BARN = { x: -52, z: -40, rot: 0.4 }, GARDEN = { x: -24, z: -62, w: 10, d: 8, rot: 0.4 };
      const POND = { x: 55, z: 55, r: 19 }, LAKE = { x: -105, z: 100, r: 42 }, PATCH = { x: -36, z: -88, r: 8 };
      const VILLAGE = { x: 100, z: -55, hw: 52, hd: 28, soft: 14 };
      // the farmyard: animals live in fenced pens around the barn
      const PADDOCK = { x: -75, z: -33, hw: 8, hd: 11, rot: 0 }, PIGPEN = { x: -64, z: -61, hw: 5, hd: 4, rot: 0.15 };
      const GOATPEN = { x: -30, z: -41, hw: 6, hd: 5, rot: 0.4 }, COOP = { x: -46, z: -64, hw: 4.5, hd: 3.5, rot: 0.4 };
      // round 11: a cow pasture west of the pig pen
      const COWPEN = { x: -94, z: -60, hw: 11, hd: 8, rot: 0.15 };
      const PENS = [PADDOCK, PIGPEN, GOATPEN, COOP, COWPEN];
      // the school and its playground behind the north side of Maple Street, and the adoption fair near the meadow path
      const SCHOOLYARD = { x: 98, z: -103, hw: 24, hd: 11, soft: 10 }, SCHOOL = { x: 86, z: -105, rot: 0 }, PLAY = { x: 110, z: -103, rot: 0 };
      const FAIR = { x: 38, z: 4, hw: 12, hd: 9, rot: 0 };
      const SCHOOLPATH = [[78, -57], [78, -93]];
      const STREET = [[48, -55], [134, -55]];
      const PATH = [[-48, -25], [-30, -12], [-8, -4], [18, 16], [42, 40]];
      const ROAD = [[-8, -4], [20, -28], [48, -55], [134, -55]];
      const LAKEPATH = [[-30, -12], [-60, 30], [-78, 62]];
      const c = { g1: P(0x557f2e), g2: P(0x77a442), dry: P(0x9aa553), dirt: P(0x7d6345), gravel: P(0x8d8169), sand: P(0xae986a), mud: P(0x3b3524), pave: P(0x8f8b84) };
      const gc = Math.cos(GARDEN.rot), gs = Math.sin(GARDEN.rot);
      const inGarden = (x, z, pad) => { const dx = x - GARDEN.x, dz = z - GARDEN.z, lx = dx * gc - dz * gs, lz = dx * gs + dz * gc; return Math.abs(lx) < GARDEN.w / 2 + pad && Math.abs(lz) < GARDEN.d / 2 + pad; };
      const inVillage = (x, z, pad) => Math.abs(x - VILLAGE.x) < VILLAGE.hw + pad && Math.abs(z - VILLAGE.z) < VILLAGE.hd + pad;
      const inPen = (x, z, pad) => PENS.some((R) => inRect(R, x, z, pad));
      const roadD = (x, z) => Math.min(pathDist(x, z, ROAD), pathDist(x, z, STREET), pathDist(x, z, SCHOOLPATH));
      const woods = (x, z) => outer(x, z, 110, 200) * smooth((fbm(n5, x * 0.006, z * 0.006, 3) + 0.05) / 0.3);
      const baseH = (x, z) => 1.3 + 3.2 * (fbm(n1, x * 0.009, z * 0.009, 3) * 0.5 + 0.5) + 0.3 * n2(x * 0.06, z * 0.06);
      const FAIR_Y = Math.max(1.4, baseH(FAIR.x, FAIR.z));
      // Maple Town, the city, the small towns and the roads between them (49_plan)
      Plan.init(baseH);
      const TOWN = Plan.TOWN;
      function H(x, z) {
        let h = Plan.H(baseH(x, z), x, z);
        if (ring(x, z) < CORE + 20) {
          h = flatRect(h, x, z, SCHOOLYARD, 2.4);
          h = flatRect(h, x, z, { x: FAIR.x, z: FAIR.z, hw: FAIR.hw, hd: FAIR.hd, soft: 10 }, FAIR_Y);
          h = lerp(h, 2.3, smooth(1 - (Math.hypot(x - BARN.x, z - BARN.z) - 24) / 18));
          h = lerp(h, 2.3, smooth(1 - (Math.hypot(x - GARDEN.x, z - GARDEN.z) - 9) / 10));
          for (const R of PENS) h = flatRect(h, x, z, { x: R.x, z: R.z, hw: R.hw, hd: R.hd, rot: R.rot, soft: 8 }, 2.3);
          h = flatRect(h, x, z, VILLAGE, 2.4);
          h = water(n3, h, x, z, POND, -2.0);
          h = water(n4, h, x, z, LAKE, -3.2);
        }
        return h;
      }
      // town lots are kept clear of wild plants (the town plants its own street trees)
      const inLots = (x, z, pad) => x > 40 && x < 270 && z > -90 && z < 90 && TOWN.flats.some((R) => inRect(R, x, z, pad - 8));
      const away = (x, z, d = 3) => Math.hypot(x - BARN.x, z - BARN.z) > 28 && !inGarden(x, z, 4) && !inPen(x, z, 3) && pathDist(x, z, PATH) > d && roadD(x, z) > d + 1 && !inVillage(x, z, 3) && pathDist(x, z, LAKEPATH) > d
        && !inRect(SCHOOLYARD, x, z, 3) && !inRect(FAIR, x, z, 4) && !inLots(x, z, 0) && !Plan.busy(x, z, 2);
      return {
        name: 'Land', blurb: 'A farm, Maple Town, a big city with a park, cars and buses, small towns, ponds and lakes, and it goes on and on.', spawn: [10, -2],
        H, fog: [60, 260], water: {}, people: 8, village: true,
        places: Plan.PLACES, reserved: Plan.reserved, busy: Plan.busy,
        grassH: [0.09, 0.22], grassTint: [0.2, 0.3, 0.55, 0.85], flowerColors: [0xffffff, 0xffe066, 0xc9a0ff, 0xff9ec4, 0xffffff],
        paint(o, x, z, h) {
          o.copy(c.g1); mix(o, c.g2, fbm(n4, x * 0.03, z * 0.03, 2) * 0.8 + 0.5); mix(o, c.dry, (n2(x * 0.012 + 9, z * 0.012) * 0.5 + 0.2) * 0.6);
          if (ring(x, z) < CORE + 20) {
            mix(o, c.dirt, (1 - smooth((Math.min(pathDist(x, z, PATH), pathDist(x, z, LAKEPATH)) - 0.35) / 0.9)) * 0.7);
            mix(o, c.gravel, (1 - smooth((roadD(x, z) - 1.6) / 1.1)) * 0.85);
            mix(o, c.dirt, smooth(1 - Math.hypot(x - BARN.x, z - BARN.z) / 13) * (0.55 + 0.3 * n4(x * 0.2, z * 0.2)));
            if (inGarden(x, z, 0.6)) mix(o, c.dirt, 0.8);
            if (inRect(PIGPEN, x, z, -0.5)) mix(o, c.mud, 0.55);
            if (inRect(COOP, x, z, -0.3)) mix(o, c.dirt, 0.6);
          }
          Plan.paint(o, x, z, c);
          shore(o, h, c.sand, c.mud);
        },
        grassAt(x, z, h) {
          if (h < 0.3) return 0;
          const pg = Plan.grass(x, z); if (pg <= 0) return 0;
          if (ring(x, z) > CORE + 20) return pg * (0.75 + 0.25 * n3(x * 0.05, z * 0.05));
          if (inGarden(x, z, 0.8) || inRect(PIGPEN, x, z, 0) || inRect(COOP, x, z, 0)) return 0;
          let g = smooth((Math.min(pathDist(x, z, PATH), pathDist(x, z, LAKEPATH)) - 0.5) / 0.8) * smooth((roadD(x, z) - 1.8) / 0.8);
          g *= 0.25 + 0.75 * smooth((Math.hypot(x - BARN.x, z - BARN.z) - 9) / 10);
          return pg * g * (0.75 + 0.25 * n3(x * 0.05, z * 0.05));
        },
        flowersAt(x, z, h) { return h < 0.5 || (ring(x, z) < CORE + 20 && roadD(x, z) < 3) || Plan.busy(x, z, 1) || inLots(x, z, -2) ? 0 : smooth((n3(x * 0.035 + 4, z * 0.035) - 0.15) / 0.3) * 0.55; },
        // round 19: real wildflowers in drifts (each kind: variant, tries per 4 m cell, patch size, patch threshold, size, colors)
        wildAt(x, z, h) { return h < 0.5 || (ring(x, z) < CORE + 20 && roadD(x, z) < 3) || Plan.busy(x, z, 1) || inLots(x, z, -2) ? 0 : smooth((this.grassAt(x, z, h) - 0.3) / 0.4); },
        wild: WILD_LAND,
        build(w) {
          w.addBarn(BARN);
          w.addGarden(GARDEN);
          w.addEnclosure(Object.assign({ style: 'rail', gate: 'e', trough: true, shelter: true }, PADDOCK));
          w.addEnclosure(Object.assign({ style: 'split', gate: 'n', mud: true, shelter: true, trough: true }, PIGPEN));
          w.addEnclosure(Object.assign({ style: 'split', gate: 'w', platform: true, hay: true }, GOATPEN));
          w.addEnclosure(Object.assign({ style: 'wire', gate: 'n', coop: true }, COOP));
          w.addEnclosure(Object.assign({ style: 'rail', gate: 'e', trough: true, shelter: true }, COWPEN));
          // Maple Town: houses, shops on Maple Street, the town green, the pound on Birch Street (49_plan)
          for (const L of TOWN.lots) w.addHouse(L);
          w.addTown(TOWN);
          if (Env.school) w.addHouse({ kind: 'school', x: SCHOOL.x, z: SCHOOL.z, rot: SCHOOL.rot });
          if (Env.playground) w.addPlayground(PLAY);
          w.addFair(FAIR);
          // box traps around the garden keep weasels and other pests off the farmer's carrots
          for (const [lx, lz] of [[-7.3, -1.5], [7.3, 1.8], [1.5, -6.4]]) { const [x, z] = toWorld(GARDEN.x, GARDEN.z, GARDEN.rot, lx, lz); w.addBoxTrap(x, z, Math.atan2(x - GARDEN.x, z - GARDEN.z)); }
          // fish traps in the pond and the lake
          for (const [L, a, d] of [[POND, 0.6, 0.45], [POND, 3.4, 0.5], [LAKE, 1.2, 0.5], [LAKE, 4.3, 0.55]]) w.addFishTrap(L.x + Math.cos(a) * L.r * d, L.z + Math.sin(a) * L.r * d);
          w.scatter({ type: 'hay', n: 6, sample: (r) => { const a = r() * TAU, d = 11 + r() * 8; return [BARN.x + Math.cos(a) * d, BARN.z + Math.sin(a) * d]; }, test: (x, z) => pathDist(x, z, PATH) > 2.5 && !inGarden(x, z, 2) && !inPen(x, z, 1.5), gap: 3 });
          // round 7: a cornfield and a melon patch by the pumpkin patch, lettuce beds by the garden, sunflowers and a bird feeder
          const farmOK = (x, z) => pathDist(x, z, PATH) > 2.5 && !inGarden(x, z, 2) && !inRect(PIGPEN, x, z, 2) && !inRect(COOP, x, z, 2) && !inRect(PADDOCK, x, z, 2) && !inRect(COWPEN, x, z, 2) && Math.hypot(x - BARN.x, z - BARN.z) > 12;
          if (HASP('cornrow')) w.scatter({ type: 'cornrow', n: 5, near: PATCH, nearR: PATCH.r + 9, gap: 3.5, test: (x, z) => farmOK(x, z) && Math.hypot(x - PATCH.x, z - PATCH.z) > PATCH.r + 1 });
          if (HASP('melonpatch')) w.scatter({ type: 'melonpatch', n: 2, near: PATCH, nearR: PATCH.r + 12, gap: 5, test: (x, z) => farmOK(x, z) && Math.hypot(x - PATCH.x, z - PATCH.z) > PATCH.r + 2 });
          if (HASP('lettucebed')) w.scatter({ type: 'lettucebed', n: 2, near: GARDEN, nearR: 11, gap: 4, test: (x, z) => farmOK(x, z) && !inGarden(x, z, 2.5) });
          if (HASP('sunflower')) w.scatter({ type: 'sunflower', variants: [0, 1], n: 4, near: PATCH, nearR: PATCH.r + 14, gap: 3, test: farmOK });
          if (HASP('birdfeeder')) w.scatter({ type: 'birdfeeder', n: 1, near: BARN, nearR: 16, gap: 4, test: farmOK });
          const orchard = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) orchard.push([22 + (i - 1) * 10, -92 + j * 10]);
          w.scatter({ type: 'apple', variants: [0, 1], n: orchard.length, sample: (r, k) => [orchard[k][0] + (r() - 0.5) * 2, orchard[k][1] + (r() - 0.5) * 2], gap: 3, spot: 'apple', spotR: 2.6, scale: [1.05, 1.3] });
          const street = []; for (let x = 56; x <= 128; x += 12) street.push([x, -61.5], [x + 6, -48.5]);
          w.scatter({ type: 'maple', variants: [0, 1, 2], n: street.length, sample: (r, k) => [street[k][0] + (r() - 0.5), street[k][1] + (r() - 0.5) * 0.6], gap: 4, minH: 0, spot: 'acorn', spotR: 3, scale: [0.9, 1.05] });
          w.scatter({ type: 'giant', n: 1, sample: () => [-18, 34], gap: 16, spot: 'acorn', spotR: 9 });
          if (AUTUMN) {
            w.scatter({ type: 'pumpkin', variants: [0, 1, 2], n: 26, near: PATCH, nearR: PATCH.r, gap: 1.2, spot: 'pumpkin', spotR: 0.5, scale: [0.85, 1.15], sink: 0.02 });
            w.scatter({ type: 'cornstalk', n: 6, near: PATCH, nearR: PATCH.r + 3, gap: 2.2 });
            w.addScarecrow(PATCH.x + 2, PATCH.z - 2, 0.6);
            w.addScarecrow(GARDEN.x + 3, GARDEN.z + 1, 2.4);
          }
          // round 10: the City Zoo, the petting zoo and Dino Park
          buildZoos(w);
        },
        rules: [
          { type: 'oak', variants: [0, 1, 2], per: 1.2, test: away, gap: 11, spot: 'acorn', spotR: 4, minH: 0.7, scale: [1.1, 1.5], mask: (x, z) => 0.6 + 0.4 * woods(x, z) },
          { type: 'maple', variants: [0, 1, 2], per: 0.8, test: away, gap: 10, minH: 0.7, scale: [1.0, 1.3], mask: (x, z) => 0.6 + 0.4 * woods(x, z) },
          { type: 'birch', variants: [0, 1], per: 0.7, test: away, gap: 7, minH: 0.7, scale: [0.95, 1.2] },
          { type: 'pine', variants: [0, 1], per: 10, test: away, gap: 6, spot: 'pinecone', spotR: 2.4, minH: 0.6, scale: [1.0, 1.4], mask: woods },
          { type: 'apple', variants: [0, 1], per: 0.12, test: away, gap: 10, spot: 'apple', spotR: 2.6, minH: 0.7, scale: [1.05, 1.3] },
          { type: 'bush', variants: [0, 1, 2], per: 2.1, test: away, gap: 3.5, spot: 'berries', spotR: 1.1, scale: [1.2, 1.6] },
          { type: 'rock', variants: [0, 1, 2], per: 1.1, test: away, gap: 3, scale: [0.9, 1.5] },
          { type: 'stump', per: 0.25, test: away, gap: 4 },
          { type: 'log', per: 0.25, test: away, gap: 5 },
          { type: 'fern', per: 7, test: away, gap: 2, mask: woods },
          { type: 'willow', variants: [0, 1], per: 0.6, minH: 0.3, maxH: 1.6, gap: 12, test: nearWater, tries: 6 },
          { type: 'cattail', per: 26, minH: -0.35, maxH: 0.22, gap: 1.5, scale: [0.8, 1.25], tries: 4 },
          { type: 'lily', variants: [0, 0, 1], per: 10, minH: -9, maxH: -0.7, water: true, gap: 1.3, scale: [0.9, 1.6], tries: 2 },
          // round 7: where the new foods grow (only when the street kit has the prop)
          ...R7([{ type: 'sunflower', variants: [0, 1], per: 0.25, test: away, gap: 6, minH: 0.7 }, { type: 'mushrooms', per: 0.35, test: away, gap: 6, minH: 0.6, mask: woods }]),
        ],
        landmarks: { lake: 3, pond: 3, farm: 4, orchard: 1, giant: 1, none: 3 },
        wildlife: [
          { sp: 'chicken', n: 4, kids: 2, pen: COOP },
          { sp: 'duck', n: 3, kids: 3, home: [POND.x, POND.z], range: 12, water: true },
          { sp: 'swan', n: 2, kids: 2, home: [LAKE.x, LAKE.z], range: 24, water: true },
          { sp: 'bunny', n: 4, kids: 1, home: [10, 50], range: 40 },
          { sp: 'deer', n: 3, kids: 1, home: [-100, -100], range: 40 },
          { sp: 'squirrel', n: 3, home: [22, -76], range: 18 },
          { sp: 'horse', n: 2, kids: 1, pen: PADDOCK },
          { sp: 'pig', n: 2, kids: 2, pen: PIGPEN },
          { sp: 'goat', n: 2, kids: 1, pen: GOATPEN },
          { sp: 'otter', n: 2, home: [LAKE.x, LAKE.z], range: 30, water: true },
          { sp: 'raccoon', n: 1, home: [80, 20], range: 30 },
          { sp: 'hedgehog', n: 2, home: [30, -40], range: 30 },
          // the city park: ducks on the pond, squirrels and bunnies in the trees and lawns
          { sp: 'duck', n: 3, kids: 3, home: [Plan.CITY.x + Plan.CITY.pond.x, Plan.CITY.z + Plan.CITY.pond.z], range: 10, water: true },
          { sp: 'squirrel', n: 3, home: [Plan.CITY.x + 45, Plan.CITY.z - 15], range: 28 },
          { sp: 'bunny', n: 2, kids: 1, home: [Plan.CITY.x + 75, Plan.CITY.z - 25], range: 18 },
          // pests that sneak into the farmer's garden for carrots
          { sp: 'weasel', n: 2, home: [-8, -84], range: 22 },
          { sp: 'bunny', n: 2, home: [-2, -66], range: 18 },
          // round 7: a farm dog and a barn cat, chickadees in the orchard and the park, an eagle over the lake
          ...SP7([{ sp: 'dog', n: 1, home: [BARN.x + 12, BARN.z + 10], range: 14 }, { sp: 'cat', n: 1, home: [BARN.x - 6, BARN.z + 8], range: 10 },
            { sp: 'chickadee', n: 4, home: [22, -76], range: 24 }, { sp: 'chickadee', n: 3, home: [Plan.CITY.x + 45, Plan.CITY.z - 15], range: 26 },
            { sp: 'eagle', n: 1, home: [LAKE.x, LAKE.z], range: 40 }]),
          // round 20: a flock of Canada geese on the lake, grazing on the shore and out on the water
          ...(R20_WILD ? SP7([{ sp: 'goose', n: 3, kids: 2, home: [LAKE.x + 34, LAKE.z - 30], range: 18 }, { sp: 'goose', n: 3, home: [LAKE.x + 10, LAKE.z - 8], range: 22, water: true }]) : []),
          // round 10: butterflies by the farm's flowers
          ...SP7([{ sp: 'butterfly', n: 5, home: [-20, -60], range: 30 }]),
          // round 16: cardinals in the orchard, round the Maple Town green and in the city park, blue jays by the farm,
          // hummingbirds at the farm's flowers and in the town's gardens
          ...SP7([{ sp: 'cardinal', n: 2, home: [22, -76], range: 24 }, { sp: 'cardinal', n: 3, kids: 1, home: [226, -26], range: 30 },
            { sp: 'cardinal', n: 2, home: [Plan.CITY.x + 45, Plan.CITY.z - 15], range: 26 }, { sp: 'bluejay', n: 3, home: [-30, -40], range: 30 },
            { sp: 'hummingbird', n: 3, home: [-20, -60], range: 22 }, { sp: 'hummingbird', n: 2, home: [226, -10], range: 24 }]),
          // round 20: house sparrows round the Maple Town green and in the city park
          ...SP20([{ sp: 'sparrow', n: 5, kids: 1, home: [226, -26], range: 30 }, { sp: 'sparrow', n: 5, kids: 1, home: [Plan.CITY.x + 45, Plan.CITY.z - 15], range: 28 }]),
          // round 20: a flock of pigeons in the city park and one on the Maple Town green
          ...SP20([{ sp: 'pigeon', n: 7, kids: 1, home: [Plan.CITY.x + 45, Plan.CITY.z - 15], range: 22 }, { sp: 'pigeon', n: 5, home: [226, -26], range: 20 }]),
          // round 11: cows in their pasture
          ...SP7([{ sp: 'cow', n: 3, kids: 1, pen: COWPEN }]),
          // round 16: peafowl roaming the paths of the City Zoo and Safari Park, as they do in real zoos, and by the farm
          ...SP7((() => {
            const C = Plan.ZOOS.find((Z) => Z.id === 'cityzoo'), F = Plan.ZOOS.find((Z) => Z.id === 'safari');
            return [
              ...(C ? [{ sp: 'peafowl', n: 3, kids: 1, home: [C.x - 48, C.z + 10], range: 14 }, { sp: 'peafowl', n: 2, home: [C.x + 10, C.z + 36], range: 12 }] : []),
              ...(F ? [{ sp: 'peafowl', n: 3, home: [F.x - 20, F.z - 26], range: 18 }] : []),
              { sp: 'peafowl', n: 3, kids: 2, home: [BARN.x - 14, BARN.z - 14], range: 16 },
            ];
          })()),
          // round 10: the zoo animals in their pens
          ...ZOO_ANIMALS(),
        ],
        ambient: [{ sp: 'bunny', w: 3, kids: 1 }, { sp: 'deer', w: 2, kids: 1 }, { sp: 'squirrel', w: 2 }, { sp: 'fox', w: 1 }, { sp: 'raccoon', w: 1 }, { sp: 'hedgehog', w: 1 }, { sp: 'weasel', w: 1 }, { sp: 'duck', w: 2, water: true, kids: 3 }, { sp: 'swan', w: 1, water: true }, { sp: 'otter', w: 1, water: true }],
        foods: { grass: 4, worm: 3, apple: 3, carrot: 3, berries: 3, acorn: 2, pinecone: 1, smallfish: 3, fish: 2, pumpkin: AUTUMN ? 2 : 0,
          seeds: 2, corn: 2, lettuce: 2, mushroom: 1, bugs: 3, twigs: 2, watermelon: 1, hay: 2, bread: 2, hotdog: 2, petfood: 2, nectar: 2, meat: 1 },
        walk: [[10, -2], [-30, -12], [18, 16], [25, -70], [-50, -12], [70, -55], [100, -55], [126, -55], [40, 10], [-20, 30], [60, -30], [-60, 40]],
        villageWalk: [[60, -55], [80, -55], [100, -55], [120, -55], [130, -55], [160, -55], [200, -55], [240, -55], [100, 2], [150, 2], [210, 2], [150, 54], [210, 54], [135, -20], [195, 30], [226, -26]],
        // places for town life (jobs, school, the fair)
        town: {
          schoolRoute: [[78, -57], [78, -92]], schoolyard: SCHOOLYARD, commute: [-48, -25], commuteFar: [-150, -12], barn: [BARN.x, BARN.z], garden: GARDEN,
          pens: { horse: [PADDOCK, 'e'], pig: [PIGPEN, 'n'], goat: [GOATPEN, 'w'], chicken: [COOP, 'n'], cow: [COWPEN, 'e'] }, pond: POND, lake: LAKE, fair: FAIR, village: TOWN.area,
          fairFrom: [[20, -28], [-8, -4], [18, 16], [42, 40], [48, -55]],
          scoutSpots: [[-110, -110], [-140, 20], [120, 90], [10, 120], [150, 20], [10, 50], [22, -76], [80, 20], [30, -40], [-8, -84]],
        },
      };
    },

    forest(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3);
      const c = { moss: P(0x4a6a2c), deep: P(0x34501f), needle: P(0x66543a), rock: P(0x6f6c62), sand: P(0x8a7a58), mud: P(0x332d20) };
      const zc = (x) => 26 * Math.sin(x * 0.012 + 1) + 10 * Math.sin(x * 0.033) - 35;
      // shallow fords every 130 m along the stream
      const ford = (x) => { const u = ((x - 60) % 130 + 130) % 130; return gauss(Math.min(u, 130 - u), 8); };
      const LAKE = { x: 70, z: 95, r: 32 };
      function H(x, z) {
        let h = 2 + 10 * (fbm(n1, x * 0.007, z * 0.007, 4) * 0.5 + 0.5) + 1.2 * n2(x * 0.05, z * 0.05);
        const d = Math.abs(z - zc(x)), deep = lerp(-1.4, 0.3, ford(x));
        h = lerp(h, deep, 1 - smooth((d - 4) / 9));
        if (ring(x, z) < CORE + 20) h = water(n4, h, x, z, LAKE, -3);
        return h;
      }
      const clear = (x, z) => Math.hypot(x, z - 16) > 10;
      const stream = (x, z) => Math.abs(z - zc(x)) < 9;
      return {
        name: 'Forest', blurb: 'Tall pines, birches, mushrooms, a long stream and quiet lakes.', spawn: [0, 16],
        H, fog: [34, 170], water: { color: 0x3e6e7e, deep: 0x15303c }, people: 0,
        grassH: [0.07, 0.16], grassTint: [0.22, 0.3, 0.4, 0.7], flowerColors: [0xffffff, 0xd8c8ff],
        paint(o, x, z, h) {
          o.copy(c.moss); mix(o, c.needle, n2(x * 0.04, z * 0.04) * 0.6 + 0.45); mix(o, c.deep, n3(x * 0.1, z * 0.1) * 0.5 + 0.2);
          shore(o, h, c.sand, c.mud);
        },
        grassAt(x, z, h) { return h < 0.35 ? 0 : 0.35 * smooth(n3(x * 0.03, z * 0.03) + 0.3); },
        flowersAt() { return 0.03; },
        // round 11: a bamboo grove where the pandas live
        build(w) { w.scatter({ type: 'bamboo', variants: [0, 1], n: 9, sample: (r) => { const a = r() * TAU, d = Math.sqrt(r()) * 16; return [70 + Math.cos(a) * d, -40 + Math.sin(a) * d]; }, gap: 5, scale: [0.9, 1.2] }); },
        rules: [
          { type: 'pine', variants: [0, 1, 2], per: 14, test: clear, gap: 4.8, spot: 'pinecone', spotR: 2.4, minH: 0.6, scale: [1.0, 1.4] },
          { type: 'birch', variants: [0, 1], per: 1.2, test: clear, gap: 6, minH: 0.6 },
          { type: 'maple', variants: [0, 1, 2], per: 0.65, test: clear, gap: 9, minH: 0.6, scale: [1.0, 1.3] },
          { type: 'oak', variants: [0, 2], per: 0.8, test: clear, gap: 9, spot: 'acorn', spotR: 4, minH: 0.6, scale: [1.1, 1.5] },
          { type: 'willow', variants: [0, 1], per: 0.4, minH: 0.3, maxH: 1.6, gap: 12, test: (x, z, h, H2) => !stream(x, z) && nearWater(x, z, h, H2), tries: 6 },
          { type: 'bush', variants: [0, 1, 2], per: 1.6, gap: 3.5, spot: 'berries', spotR: 1.1, scale: [1.2, 1.6] },
          { type: 'fern', per: 11, gap: 1.4, scale: [0.8, 1.4] },
          { type: 'mushroom', per: 3, gap: 1.5 },
          { type: 'stump', per: 1.1, test: clear, gap: 4 },
          { type: 'log', per: 1, test: clear, gap: 5 },
          { type: 'rock', variants: [0, 1, 2], per: 2.4, test: clear, gap: 3, scale: [0.8, 1.8] },
          { type: 'rock', variants: [0, 1], per: 5, minH: -0.6, maxH: 0.3, gap: 2, scale: [0.6, 1.0], test: stream, tries: 3 },
          { type: 'cattail', per: 18, minH: -0.35, maxH: 0.22, gap: 1.6, test: (x, z) => !stream(x, z), tries: 4 },
          { type: 'lily', variants: [0, 1], per: 8, minH: -9, maxH: -0.7, water: true, gap: 1.3, scale: [0.9, 1.5], test: (x, z) => !stream(x, z), tries: 2 },
          // round 7: where the new foods grow (only when the street kit has the prop)
          ...R7([{ type: 'mushrooms', per: 2.2, test: clear, gap: 5, minH: 0.6 }]),
        ],
        landmarks: { lake: 3, pond: 3, giant: 1, none: 4 },
        wildlife: [
          { sp: 'squirrel', n: 6, home: [10, 30], range: 50 },
          { sp: 'deer', n: 4, kids: 1, home: [-60, 60], range: 50 },
          { sp: 'fox', n: 2, kids: 2, home: [60, 50], range: 50 },
          { sp: 'owl', n: 3, home: [-30, 30], range: 50 },
          { sp: 'frog', n: 3, home: [-70, zc(-70)], range: 10 },
          { sp: 'bunny', n: 3, kids: 1, home: [-50, 90], range: 30 },
          { sp: 'raccoon', n: 2, home: [30, -10], range: 40 },
          { sp: 'hedgehog', n: 2, home: [-20, 50], range: 30 },
          { sp: 'otter', n: 2, home: [LAKE.x, LAKE.z], range: 24, water: true },
          { sp: 'moose', n: 1, home: [LAKE.x - 30, LAKE.z - 20], range: 30 },
          // round 7
          ...SP7([{ sp: 'chickadee', n: 6, home: [0, 20], range: 50 }, { sp: 'eagle', n: 2, home: [LAKE.x, LAKE.z], range: 45 }]),
          // round 20: a pair of common loons with a chick out on the lake, mandarin ducks by its wooded shore
          ...SP7([{ sp: 'loon', n: 2, kids: 1, home: [LAKE.x + 4, LAKE.z + 6], range: 16, water: true }, { sp: 'mandarin', n: 4, kids: 2, home: [LAKE.x - 22, LAKE.z - 12], range: 9, water: true }]),
          // round 10: fruit bats in the woods
          ...SP7([{ sp: 'bat', n: 4, home: [-20, 40], range: 40 }]),
          // round 11: pandas in the bamboo grove
          ...SP7([{ sp: 'panda', n: 2, kids: 1, home: [70, -40], range: 22 }]),
          // round 16: cardinals and blue jays in the woods (the jays where the oaks drop their acorns)
          ...SP7([{ sp: 'cardinal', n: 3, kids: 1, home: [10, 0], range: 40 }, { sp: 'bluejay', n: 4, kids: 1, home: [20, 30], range: 50 }]),
          // round 17: robins in the clearings, barn owls and ravens in the woods, kiwis on the forest floor
          ...SP7([{ sp: 'robin', n: 4, kids: 1, home: [0, 12], range: 35 }, { sp: 'barnowl', n: 2, home: [-35, 45], range: 40 },
            { sp: 'raven', n: 3, kids: 1, home: [45, -25], range: 45 }, { sp: 'kiwi', n: 4, kids: 1, home: [-45, 5], range: 30 }]),
          // round 20: pileated woodpeckers in the woods (they go to the trunks to cling and drum)
          ...SP20([{ sp: 'woodpecker', n: 4, kids: 1, home: [-15, -20], range: 45 }]),
          // round 20: a flock of wild turkeys along the edge of the woods by the clearing
          ...SP20([{ sp: 'turkey', n: 6, kids: 2, home: [-30, 30], range: 28 }]),
        ],
        ambient: [{ sp: 'squirrel', w: 3 }, { sp: 'deer', w: 2, kids: 1 }, { sp: 'fox', w: 2 }, { sp: 'owl', w: 2 }, { sp: 'bunny', w: 2 }, { sp: 'raccoon', w: 1 }, { sp: 'hedgehog', w: 1 }, { sp: 'moose', w: 1 }, { sp: 'otter', w: 1, water: true }],
        foods: { pinecone: 4, acorn: 2, berries: 3, worm: 3, grass: 1, smallfish: 2, fish: 2, mushroom: 4, bugs: 3, twigs: 3, seeds: 1, bamboo: 1 },
        walk: [],
      };
    },

    swamp(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2);
      const c = { mud: P(0x5a5130), moss: P(0x4c5b2a), sedge: P(0x75803c), wet: P(0x37331f), sand: P(0x5c5236), deep: P(0x221f14) };
      function H(x, z) {
        let h = 0.6 + 0.45 * fbm(n1, x * 0.016, z * 0.016, 3) + 0.25 * n2(x * 0.08, z * 0.08);
        const p = fbm(n3, x * 0.012 + 3, z * 0.012 - 2, 3);
        h = lerp(h, -1.1 - 0.6 * p, smooth((p - 0.04) / 0.16));
        const k = smooth(1 - (Math.hypot(x, z) - 9) / 10);
        h = lerp(h, Math.max(h, 0.6), k);
        return h;
      }
      const clear = (x, z) => Math.hypot(x, z) > 9;
      return {
        name: 'Swamp', blurb: 'Muddy pools, willows, lily pads, turtles, and lots of fish.', spawn: [0, 0],
        H, fog: [26, 140], water: { swampy: true }, people: 0,
        grassH: [0.16, 0.38], grassTint: [0.13, 0.2, 0.35, 0.7], flowerColors: [0xffffff, 0xfff2a0],
        paint(o, x, z, h) {
          o.copy(c.mud); mix(o, c.moss, n2(x * 0.05, z * 0.05) * 0.6 + 0.5); mix(o, c.sedge, n1(x * 0.11, z * 0.11) * 0.5 + 0.1);
          if (h < 0.5) mix(o, c.wet, smooth((0.5 - h) / 0.4));
          shore(o, h, c.sand, c.deep);
        },
        grassAt(x, z, h) { return h < 0.2 ? 0 : 0.75; },
        flowersAt() { return 0.02; },
        build() {},
        rules: [
          { type: 'dead', variants: [0, 1], per: 2.7, test: clear, gap: 6, minH: -0.6 },
          { type: 'willow', variants: [0, 1], per: 0.9, test: clear, gap: 10, minH: 0.3 },
          { type: 'oak', variants: [1, 2], per: 0.45, test: clear, gap: 12, spot: 'acorn', spotR: 4, minH: 0.5, scale: [1.1, 1.4] },
          { type: 'cattail', per: 12, minH: -0.45, maxH: 0.25, gap: 1.4, scale: [0.8, 1.3], tries: 3 },
          { type: 'lily', variants: [0, 0, 0, 1], per: 7, minH: -9, maxH: -0.6, water: true, gap: 1.1, scale: [0.8, 1.6], tries: 2 },
          { type: 'log', per: 1.45, test: clear, gap: 4, minH: -0.5 },
          { type: 'bush', variants: [0, 1, 2], per: 1.1, gap: 3.5, spot: 'berries', spotR: 1.1, scale: [1.2, 1.6] },
          { type: 'mushroom', per: 1.6, gap: 1.5 },
          { type: 'fern', per: 1.9, gap: 2 },
          { type: 'stump', per: 0.6, test: clear, gap: 4 },
          // round 7: where the new foods grow (only when the street kit has the prop)
          ...R7([{ type: 'mushrooms', per: 1.0, test: clear, gap: 5, minH: 0.3 }]),
        ],
        landmarks: { none: 1 },
        wildlife: [
          { sp: 'frog', n: 9, home: [0, 0], range: 60 },
          { sp: 'turtle', n: 6, home: [30, -30], range: 60, water: true },
          { sp: 'snake', n: 4, home: [-30, 30], range: 50 },
          { sp: 'duck', n: 4, kids: 3, home: [40, 40], range: 50, water: true },
          { sp: 'otter', n: 2, home: [-40, -40], range: 50, water: true },
          { sp: 'raccoon', n: 2, home: [20, 50], range: 40 },
          // round 7: crocodiles in the swamp water
          ...SP7([{ sp: 'crocodile', n: 3, kids: 1, home: [30, -30], range: 45, water: true }]),
          // round 16: a flock of flamingos wading in the shallows round the pools (wade: they keep to shallow water)
          ...SP7([{ sp: 'flamingo', n: 8, kids: 2, home: [-50, -60], range: 30, wade: true }]),
          // round 20: great blue herons wading and fishing in the shallows
          ...SP7([{ sp: 'heron', n: 3, kids: 1, home: [35, -45], range: 35, wade: true }]),
          // round 17: green anacondas in the swamp water
          ...SP7([{ sp: 'anaconda', n: 2, kids: 1, home: [-30, -20], range: 40, water: true }]),
        ],
        ambient: [{ sp: 'frog', w: 4 }, { sp: 'turtle', w: 3, water: true }, { sp: 'snake', w: 2 }, { sp: 'duck', w: 2, water: true, kids: 3 }, { sp: 'otter', w: 1, water: true }, { sp: 'raccoon', w: 1 }],
        foods: { worm: 4, grass: 2, berries: 1, acorn: 1, smallfish: 4, fish: 3, bugs: 4, mushroom: 2, twigs: 1 },
        walk: [],
      };
    },

    jungle(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3);
      const c = { g1: P(0x34582a), g2: P(0x46703a), soil: P(0x6b4a2c), litter: P(0x5a3a20), sand: P(0xc0a66a), mud: P(0x3a2e1e) };
      const xc = (z) => 30 * Math.sin(z * 0.013) + 12 * Math.sin(z * 0.035 + 2) + 48;
      // round 15: manatee. The dry fords that land animals cross by are 240 m apart (they were 120), so a manatee has
      // long stretches of river to swim in
      const ford = (z) => { const u = ((z + 50) % 240 + 240) % 240; return gauss(Math.min(u, 240 - u), 8); };
      const LAG = { x: -50, z: 45, r: 17 };
      // round 15: manatee. The river and the lagoon are deeper in the middle (about 3.3 m), for a manatee to dive in:
      // the bed below 0.6 m under the water sinks further, smoothly, so the banks, the shallows and everything above
      // the water stay as they were (soft: the extra depth, 0 at 0.6 m and rising smoothly from there)
      const soft = (u) => u + 0.3 * (1 - Math.exp(u / 0.3));
      function H(x, z) {
        let h = 2 + 9 * (fbm(n1, x * 0.008, z * 0.008, 4) * 0.5 + 0.5) + 1.5 * n2(x * 0.04, z * 0.04);
        const d = Math.abs(x - xc(z)), deep = lerp(-1.8, 0.3, ford(z));
        h = lerp(h, deep, 1 - smooth((d - 6) / 10));
        if (ring(x, z) < CORE + 20) h = water(n4, h, x, z, LAG, -2.2);
        if (h < -0.6) { const lag = Math.hypot(x - LAG.x, z - LAG.z) < LAG.r * 1.6; h += (lag ? 1.2 / 1.3015 : 1.5 / 0.9055) * soft(h + 0.6); }
        return h;
      }
      const clear = (x, z) => Math.hypot(x + 8, z + 8) > 10;
      return {
        name: 'Jungle', blurb: 'Giant leaves, palm trees, parrots, a long river and lagoons.', spawn: [-8, -8],
        seaSpawn: [xc(10), 10],   // round 15: manatee: where an animal of the river starts, in deep water near the spawn
        // (round 15: manatee: under the water the river is a murky brown green, under, underDeep and clarity)
        H, fog: [24, 140], water: { color: 0x4a7a6a, deep: 0x16322a, under: 0x5e6c42, underDeep: 0x2a2c16, clarity: 0.3 }, people: 0,
        grassH: [0.12, 0.28], grassTint: [0.25, 0.33, 0.5, 0.8], flowerColors: [0xff3b6b, 0xffb020, 0xb44cf0, 0xff6a3d, 0xffffff],
        // round 11: a real jungle floor: brown leaf litter with mossy green patches and undergrowth
        paint(o, x, z, h) { o.copy(c.g1); mix(o, c.g2, n2(x * 0.05, z * 0.05) * 0.6 + 0.5); mix(o, c.soil, smooth(n3(x * 0.07, z * 0.07) * 1.2 + 0.45) * 0.8); mix(o, c.litter, smooth(n4(x * 0.11, z * 0.11) * 1.5 + 0.2) * 0.5); shore(o, h, c.sand, c.mud); },
        grassAt(x, z, h) { return h < 0.35 ? 0 : 0.55; },
        flowersAt(x, z, h) { return h < 0.5 ? 0 : 0.2 * smooth(n3(x * 0.05, z * 0.05) + 0.2); },
        build(w) {
          w.scatter({ type: 'giant', n: 2, sample: (r, k) => [[24, -30], [-70, -60]][k], gap: 16 });
        },
        rules: [
          { type: 'palm', variants: [0, 1], per: 7, test: clear, gap: 5, spot: 'apple', spotR: 3, minH: 0.5, scale: [1.0, 1.35] },
          { type: 'bigleaf', per: 12.8, test: clear, gap: 2.2, scale: [0.9, 1.6] },
          { type: 'fern', per: 7.5, gap: 1.8, scale: [0.9, 1.5] },
          { type: 'bush', variants: [0, 1, 2], per: 1.9, gap: 3.5, spot: 'berries', spotR: 1.1, scale: [1.2, 1.6] },
          { type: 'rock', variants: [0, 1, 2], per: 1.3, test: clear, gap: 3 },
          { type: 'log', per: 0.6, test: clear, gap: 5 },
          { type: 'mushroom', per: 0.8, gap: 2 },
          { type: 'lily', variants: [0, 1], per: 5, minH: -9, maxH: -0.6, water: true, gap: 1.2, scale: [1, 1.6], tries: 2 },
          // round 7: where the new foods grow (only when the street kit has the prop)
          ...R7([{ type: 'bananaplant', per: 2.5, test: clear, gap: 6, minH: 0.5 }, { type: 'melonpatch', per: 0.15, test: clear, gap: 10, minH: 0.6 }]),
        ],
        landmarks: { lake: 2, giant: 2, none: 4 },
        wildlife: [
          { sp: 'parrot', n: 7, home: [-10, 10], range: 60 },
          { sp: 'lizard', n: 6, home: [0, -30], range: 50 },
          { sp: 'frog', n: 5, home: [LAG.x, LAG.z], range: 16 },
          { sp: 'turtle', n: 3, home: [LAG.x, LAG.z], range: 14, water: true },
          { sp: 'snake', n: 3, home: [20, 40], range: 40 },
          { sp: 'otter', n: 2, home: [xc(0), 0], range: 40, water: true },
          // round 7: a crocodile in the lagoon
          ...SP7([{ sp: 'crocodile', n: 1, home: [LAG.x, LAG.z], range: 14, water: true }]),
          // round 20: a great blue heron fishing in the river's shallows
          ...SP7([{ sp: 'heron', n: 1, home: [xc(-60), -60], range: 25, wade: true }]),
          // round 8: a herd of brachiosauruses with a baby
          ...SP7([{ sp: 'brachiosaurus', n: 2, kids: 1, home: [45, 35], range: 45 }]),
          // round 10: a T. rex in the far jungle
          ...SP7([{ sp: 'trex', n: 1, home: [-110, -90], range: 40 }]),
          // round 11: tigers and ocelots, iguanas by the river, chameleons in the trees, Komodo dragons by the lagoon
          ...SP7([{ sp: 'tiger', n: 2, kids: 1, home: [-40, -60], range: 45 }, { sp: 'ocelot', n: 2, home: [10, 60], range: 35 },
            { sp: 'iguana', n: 3, home: [xc(20) - 10, 20], range: 25 }, { sp: 'chameleon', n: 3, home: [-20, 10], range: 30 },
            { sp: 'komodo', n: 2, kids: 1, home: [LAG.x - 10, LAG.z + 25], range: 30 }]),
          // round 15: manatee. A mother with her calf in the river by the spawn, another one in the next stretch up the
          // river, and two in the lagoon (they keep to deep water, divers' code in 60_actors)
          ...SP7([{ sp: 'manatee', n: 1, kids: 1, home: [xc(75), 75], range: 45, water: true }, { sp: 'manatee', n: 1, home: [xc(-170), -170], range: 45, water: true },
            { sp: 'manatee', n: 2, home: [LAG.x, LAG.z], range: 12, water: true }]),
          // round 16: toco toucans in the trees by the spawn and out by the lagoon (they hop about and swoop between trees)
          ...SP7([{ sp: 'toucan', n: 4, kids: 1, home: [-15, 15], range: 45 }, { sp: 'toucan', n: 3, home: [LAG.x + 15, LAG.z - 15], range: 30 }]),
          // round 17: a flock of dodos on the forest floor by the spawn, where the fruit falls
          ...SP7([{ sp: 'dodo', n: 4, kids: 2, home: [12, -18], range: 30 }]),
          // round 17: two Chinese dragons along the river: they fly up and down it, swim and rest on its banks
          ...SP7([{ sp: 'chinesedragon', n: 2, home: [xc(-40), -40], range: 90, water: true }]),
          // round 17: king cobras on the forest floor (one with a hatchling), green anacondas in the lagoon (a mother with
          // her baby) and in the river (they keep to the water, divers' code in 60_actors)
          ...SP7([{ sp: 'kingcobra', n: 2, kids: 1, home: [-30, -25], range: 35 }, { sp: 'kingcobra', n: 1, home: [25, -55], range: 30 },
            { sp: 'anaconda', n: 1, kids: 1, home: [LAG.x, LAG.z], range: 12, water: true }, { sp: 'anaconda', n: 1, home: [xc(-90), -90], range: 40, water: true }]),
          // round 17: more dinosaurs out in the jungle with the brachiosauruses and the T. rex (the Land, where Dino
          // Park is, is the heaviest world on a phone, so the wild herds live here): a herd of triceratops with a baby,
          // a pair of stegosauruses with a baby and a pack of velociraptors
          ...SP7([{ sp: 'triceratops', n: 3, kids: 1, home: [70, -40], range: 40 }, { sp: 'stegosaurus', n: 2, kids: 1, home: [-70, 50], range: 40 },
            { sp: 'velociraptor', n: 4, kids: 1, home: [-60, -20], range: 35 }]),
          // round 20: Archaeopteryxes in the trees near the dinosaurs
          ...SP7([{ sp: 'archaeopteryx', n: 4, kids: 1, home: [-40, 10], range: 30 }]),
        ],
        ambient: [{ sp: 'parrot', w: 4 }, { sp: 'lizard', w: 3 }, { sp: 'frog', w: 2 }, { sp: 'snake', w: 2 }, { sp: 'turtle', w: 1, water: true }, { sp: 'otter', w: 1, water: true }],
        foods: { berries: 4, apple: 3, worm: 3, grass: 1, smallfish: 2, fish: 2, banana: 4, bugs: 3, twigs: 2, watermelon: 1, mushroom: 1, meat: 1, lettuce: 1, waterplants: 2, hyacinth: 2 },   // (round 15: manatee: water plants in the river and the lagoon; round 18: water hyacinth floating there too)
        walk: [],
      };
    },

    meadow(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3), n5 = makeNoise(seed + 4);
      const LAKE = { x: -70, z: -65, r: 34 }, POND = { x: 88, z: 72, r: 13 }, GIANT = [32, 34];
      const c = { g1: P(0x587e34), g2: P(0x6e9642), dry: P(0x93a252), sand: P(0xb3a070), mud: P(0x3d3826), dirt: P(0x7d6a48) };   // round 11: deeper greens
      const PATH = [[-170, 30], [-80, 18], [-20, 6], [40, 12], [100, -8], [170, -20]];
      const woods = (x, z) => outer(x, z, 120, 210) * smooth((fbm(n5, x * 0.005, z * 0.005, 3) + 0.1) / 0.3);
      function H(x, z) {
        let h = 1.5 + 6 * (fbm(n1, x * 0.0065, z * 0.0065, 3) * 0.5 + 0.5) + 0.8 * n2(x * 0.03, z * 0.03);
        if (ring(x, z) < CORE + 20) { h = water(n3, h, x, z, LAKE, -2.6); h = water(n4, h, x, z, POND, -1.8); }
        return h;
      }
      const pathD = (x, z) => (Math.abs(x) < 175 ? pathDist(x, z, PATH) : 99);
      const off = (x, z) => pathD(x, z) > 3 && Math.hypot(x - 8, z - 14) > 10 && Math.hypot(x - GIANT[0], z - GIANT[1]) > 16;
      return {
        name: 'Meadow', blurb: 'Flowers everywhere, giant trees, lakes, farms, and people out for walks.', spawn: [8, 14],
        H, fog: [60, 260], water: {}, people: 3,
        grassH: [0.12, 0.3], grassTint: [0.2, 0.28, 0.42, 0.72], flowerColors: [0xffffff, 0xffe066, 0xc9a0ff, 0xff9ec4, 0xff7b5a, 0x8fb8ff],
        paint(o, x, z, h) {
          o.copy(c.g1); mix(o, c.g2, fbm(n2, x * 0.02, z * 0.02, 2) * 0.8 + 0.5); mix(o, c.dry, n3(x * 0.01, z * 0.01) * 0.5 + 0.15);
          mix(o, c.dirt, 1 - smooth((pathD(x, z) - 0.6) / 1.0));
          shore(o, h, c.sand, c.mud);
        },
        grassAt(x, z, h) { return h < 0.3 ? 0 : smooth((pathD(x, z) - 0.7) / 0.8); },
        flowersAt(x, z, h) { return h < 0.5 ? 0 : (0.35 + 0.65 * smooth((n3(x * 0.03, z * 0.03) + 0.1) / 0.4)) * smooth((pathD(x, z) - 0.7) / 0.8); },
        // round 19: real wildflowers, more of them than in the Land
        wildAt(x, z, h) { return h < 0.5 ? 0 : smooth((pathD(x, z) - 0.7) / 0.8); },
        wild: WILD_LAND.map((o) => Object.assign({}, o, { n: Math.round(o.n * 2.2), th: o.th - 0.15 })),
        build(w) {
          w.scatter({ type: 'giant', n: 1, sample: () => GIANT, gap: 20, spot: 'acorn', spotR: 9 });
        },
        rules: [
          { type: 'oak', variants: [0, 1, 2], per: 1.0, test: off, gap: 14, spot: 'acorn', spotR: 4, minH: 0.7, scale: [1.1, 1.5] },
          { type: 'maple', variants: [0, 1, 2], per: 0.55, test: off, gap: 12, minH: 0.7, scale: [1.0, 1.3] },
          { type: 'birch', variants: [0, 1], per: 0.7, test: off, gap: 8, minH: 0.7 },
          { type: 'apple', variants: [0, 1], per: 0.32, test: off, gap: 10, spot: 'apple', spotR: 2.6, minH: 0.7, scale: [1.05, 1.3] },
          { type: 'pine', variants: [0, 1], per: 8, test: off, gap: 6, spot: 'pinecone', spotR: 2.4, scale: [1.0, 1.4], mask: woods },
          { type: 'bush', variants: [0, 1, 2], per: 2.1, test: off, gap: 3.5, spot: 'berries', spotR: 1.1, scale: [1.2, 1.6] },
          { type: 'rock', variants: [0, 1, 2], per: 0.8, test: off, gap: 4 },
          { type: 'hay', per: 0.21, test: off, gap: 6 },
          { type: 'willow', variants: [0, 1], per: 0.5, minH: 0.3, maxH: 1.6, gap: 12, test: nearWater, tries: 6 },
          { type: 'cattail', per: 22, minH: -0.35, maxH: 0.22, gap: 1.5, tries: 4 },
          { type: 'lily', variants: [0, 0, 1], per: 9, minH: -9, maxH: -0.7, water: true, gap: 1.2, scale: [0.9, 1.5], tries: 2 },
          { type: 'pumpkin', variants: [0, 1, 2], per: AUTUMN ? 0.27 : 0, test: off, gap: 6, spot: 'pumpkin', spotR: 0.5, sink: 0.02 },
          // round 7: where the new foods grow (only when the street kit has the prop)
          ...R7([{ type: 'sunflower', variants: [0, 1], per: 1.6, test: off, gap: 5, minH: 0.7 }, { type: 'melonpatch', per: 0.25, test: off, gap: 10, minH: 0.7 }, { type: 'cornrow', per: 0.2, test: off, gap: 10, minH: 0.7 }, { type: 'birdfeeder', per: 0.1, test: off, gap: 12, minH: 0.7 }]),
        ],
        landmarks: { lake: 2, pond: 3, farm: 3, giant: 2, none: 3 },
        wildlife: [
          { sp: 'bunny', n: 6, kids: 2, home: [20, 40], range: 50 },
          { sp: 'deer', n: 4, kids: 1, home: [60, -60], range: 50 },
          { sp: 'fox', n: 2, home: [-40, 70], range: 50 },
          { sp: 'swan', n: 2, kids: 2, home: [LAKE.x, LAKE.z], range: 18, water: true },
          { sp: 'duck', n: 3, kids: 3, home: [POND.x, POND.z], range: 8, water: true },
          // round 20: Canada geese at the pond, grazing round it and swimming
          ...(R20_WILD ? SP7([{ sp: 'goose', n: 3, kids: 1, home: [POND.x - 4, POND.z - 19], range: 12 }, { sp: 'goose', n: 2, home: [POND.x, POND.z], range: 8, water: true }]) : []),
          { sp: 'squirrel', n: 3, home: [GIANT[0], GIANT[1]], range: 30 },
          { sp: 'goat', n: 3, kids: 1, home: [-30, 60], range: 30 },
          { sp: 'hedgehog', n: 2, home: [50, 10], range: 30 },
          // round 7: rhinos on the open grass, hamsters in the fields, chickadees by the big tree
          ...SP7([{ sp: 'rhino', n: 2, kids: 1, home: [-40, 80], range: 40 }, { sp: 'hamster', n: 3, home: [30, -20], range: 30 },
            { sp: 'chickadee', n: 4, home: [GIANT[0], GIANT[1]], range: 24 }, { sp: 'cockatiel', n: 5, home: [70, 10], range: 35 }]),
          // round 10: giraffes near the rhinos, butterflies over the flowers
          ...SP7([{ sp: 'giraffe', n: 3, kids: 1, home: [-10, 95], range: 40 }, { sp: 'butterfly', n: 8, home: [10, 30], range: 45 }]),
          // round 11: a pair of unicorns and their foal graze out in the flowers (and fly off if you come at them fast)
          ...SP7([{ sp: 'unicorn', n: 2, kids: 1, home: [70, 55], range: 30 }]),
          // round 16: hummingbirds over the flowers, cardinals by the big tree
          ...SP7([{ sp: 'hummingbird', n: 6, kids: 1, home: [10, 30], range: 40 }, { sp: 'cardinal', n: 2, home: [GIANT[0], GIANT[1]], range: 28 }]),
          // round 17: robins running about on the grass, a pair of barn owls by the big tree
          ...SP7([{ sp: 'robin', n: 4, kids: 1, home: [-10, 20], range: 40 }, { sp: 'barnowl', n: 2, home: [GIANT[0], GIANT[1]], range: 30 }]),
          // round 20: goldfinches in the flowers, bluebirds out on the open grass
          ...SP20([{ sp: 'goldfinch', n: 6, kids: 1, home: [35, 35], range: 40 }, { sp: 'bluebird', n: 4, kids: 1, home: [-45, 20], range: 40 }]),
          // round 20: ring-necked pheasants in the long grass and a covey of California quail that runs about together
          ...SP20([{ sp: 'pheasant', n: 4, kids: 1, home: [-45, 40], range: 35 }, { sp: 'quail', n: 8, kids: 2, home: [35, -25], range: 14 }]),
        ],
        ambient: [{ sp: 'bunny', w: 3, kids: 2 }, { sp: 'deer', w: 2, kids: 1 }, { sp: 'fox', w: 1 }, { sp: 'goat', w: 1 }, { sp: 'hedgehog', w: 1 }, { sp: 'squirrel', w: 1 }, { sp: 'swan', w: 1, water: true }, { sp: 'duck', w: 1, water: true, kids: 3 }],
        foods: { grass: 4, berries: 3, apple: 2, acorn: 2, worm: 2, smallfish: 2, pumpkin: AUTUMN ? 1 : 0, seeds: 3, bugs: 3, corn: 2, watermelon: 2, lettuce: 1, hay: 2, twigs: 1, nectar: 3 },
        walk: [[8, 14], [-40, 14], [0, 4], [40, 12], [80, -4], [-30, 50], [30, -40], [-90, -10], [GIANT[0] + 12, GIANT[1]]],
      };
    },

    sky(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1);
      const ISL = [
        { x: 0, z: 0, r: 30, top: 0 }, { x: 64, z: -30, r: 17, top: 6 }, { x: -62, z: 32, r: 20, top: -3 },
        { x: 22, z: 74, r: 15, top: 10 }, { x: -36, z: -72, r: 16, top: 4 }, { x: 100, z: 40, r: 14, top: 15 },
        { x: -106, z: -18, r: 13, top: 9 }, { x: -8, z: -120, r: 14, top: 18 }, { x: 110, z: -96, r: 12, top: 22 }, { x: -96, z: 104, r: 15, top: 12 },
      ];
      const c = { g1: P(0x79b84f), g2: P(0x9bd06a), rock: P(0x8a7d6b), dark: P(0x5e5446) };
      // height on one island at distance d from its middle
      const islandH = (I, x, z, d) => I.top + 1.4 * smooth(1 - d / I.r) + 0.5 * n1(x * 0.07, z * 0.07) - smooth((d - (I.r - 3)) / 3) * 1.2;
      function H(x, z) {
        for (const I of ISL) { const d = Math.hypot(x - I.x, z - I.z); if (d < I.r) return islandH(I, x, z, d); }
        return -1000;
      }
      return {
        name: 'Sky Lands', blurb: 'Islands in the clouds that go on forever. Only grown-up animals that fly can go.', spawn: [0, 4], needsFly: true,
        H, islands: ISL, islandH, fog: [90, 420], water: null, people: 0,
        grassH: [0.1, 0.22], grassTint: [0.22, 0.32, 0.5, 0.95], flowerColors: [0xffffff, 0xffb6d9, 0xc9b6f7, 0xa8ebd8, 0xffe3a3],
        paint(o, x, z, h, under) {
          if (under) { o.copy(c.rock); mix(o, c.dark, under); return; }
          o.copy(c.g1); mix(o, c.g2, n2(x * 0.05, z * 0.05) * 0.6 + 0.5);
        },
        grassAt(x, z, h) { return h < -100 ? 0 : 0.85; },
        flowersAt(x, z, h) { return h < -100 ? 0 : 0.45; },
        build() {},
        rules: [
          { type: 'puff', variants: [0, 1, 2, 3], per: 24, test: (x, z, h, H2, w) => w.onIsland(x, z, 3) && Math.hypot(x, z - 4) > 8, gap: 6, minH: -100, spot: 'apple', spotR: 2.8, scale: [1.0, 1.4], tries: 2 },
          { type: 'bush', variants: [0, 1, 2], per: 13, test: (x, z, h, H2, w) => w.onIsland(x, z, 3), gap: 3.5, minH: -100, spot: 'berries', spotR: 1.1, scale: [1.2, 1.6], tries: 2 },
          { type: 'rock', variants: [0, 1], per: 7, test: (x, z, h, H2, w) => w.onIsland(x, z, 3), gap: 3, minH: -100, tries: 1 },
        ],
        landmarks: { none: 1 },
        wildlife: [
          { sp: 'parrot', n: 6, home: [0, 0], range: 24 },
          { sp: 'swan', n: 2, home: [64, -30], range: 9 },
          { sp: 'owl', n: 2, home: [-62, 32], range: 12 },
          // round 7
          ...SP7([{ sp: 'eagle', n: 2, home: [0, 0], range: 30 }]),
          // round 11: winged cats and unicorns live up in the sky
          ...SP7([{ sp: 'wingcat', n: 3, home: [0, 0], range: 26 }, { sp: 'unicorn', n: 2, kids: 1, home: [64, -30], range: 14 }]),
          // round 13: griffins nest on the highest island, winged lions on another
          ...SP7([{ sp: 'griffin', n: 2, kids: 1, home: [110, -96], range: 9 }, { sp: 'wingedlion', n: 2, kids: 1, home: [-96, 104], range: 12 }]),
          // round 17: robot eagles soar over the islands
          ...SP7([{ sp: 'roboteagle', n: 3, kids: 1, home: [0, 0], range: 34 }]),
          // round 17: Chinese dragons: two that fly from island to island, and a pair with their baby on an island of their own
          ...SP7([{ sp: 'chinesedragon', n: 2, home: [22, 74], range: 120 }, { sp: 'chinesedragon', n: 2, kids: 1, home: [22, 74], range: 9 }]),
          // round 17: a few pterodactyls on a high island (they soar off now and then and glide back)
          ...SP7([{ sp: 'pterodactyl', n: 3, home: [100, 40], range: 12 }]),
          // round 20: a pair of phoenixes and their chick on the highest island but one
          ...SP7([{ sp: 'phoenix', n: 2, kids: 1, home: [-8, -120], range: 10 }]),
        ],
        ambient: [{ sp: 'parrot', w: 3 }, { sp: 'owl', w: 1 }, { sp: 'swan', w: 1 }],
        foods: { berries: 5, apple: 3, acorn: 1, worm: 1, grass: 2, seeds: 2, bugs: 2, carrot: 1, smallfish: 1 },
        walk: [],
      };
    },

    // round 10: snowy mountains to the north, pine woods and a frozen lake in the middle, an icy sea to the south
    snow(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3);
      const c = { snow: P(0xb9c3cf), shade: P(0x8e9fb3), blue: P(0x7f96b1), rock: P(0x3c3936), rockLt: P(0x5c5853), ice: P(0x5f93b0), iceDk: P(0x356c8c),
        gravel: P(0x7c7a76), dark: P(0x3a3c3e) };
      const SEA = (x) => 84 + 14 * Math.sin(x * 0.017 + 0.6) + 7 * Math.sin(x * 0.051);      // the shore: the sea lies south of it
      const MTN = (x) => -62 + 16 * Math.sin(x * 0.013) + 8 * Math.sin(x * 0.041 + 2);    // the mountains rise north of it
      const LAKE = { x: -62, z: 8, r: 24 };                                                   // frozen: flat ice just above the water
      const ICE_W = 230;                                                                      // round 11: how far the sea ice runs out
      function H(x, z) {
        let h = 1.8 + 5 * (fbm(n1, x * 0.008, z * 0.008, 4) * 0.5 + 0.5) + 0.6 * n2(x * 0.04, z * 0.04);
        const m = smooth((MTN(x) - z) / 150);
        if (m > 0) { const rid = 1 - Math.abs(fbm(n3, x * 0.011, z * 0.011, 4)); h += m * (6 + 44 * rid * rid) + m * m * 20 * (fbm(n4, x * 0.004, z * 0.004, 2) * 0.5 + 0.5); }
        h = lerp(h, -3.4 + 0.8 * n2(x * 0.02, z * 0.02), smooth((z - SEA(x) + 4) / 24));
        // round 11: sea ice. Past the beach a flat plain of pack ice runs out about 230 m (more land for the polar
        // bears): snow-covered ice just above the water, crossed by pressure ridges of piled-up blocks and by
        // leads of open water, ending at a ragged edge with open sea beyond
        const sz = z - SEA(x);
        if (sz > 2) {
          const shelf = smooth((sz - 3) / 9) * (1 - smooth((sz - ICE_W - 30 * n3(x * 0.01, 3.3)) / 6));
          if (shelf > 0) {
            let ih = 0.3 + 0.1 * n2(x * 0.05, z * 0.05);
            ih += (1 - smooth(Math.abs(n3(x * 0.012, z * 0.012)) / 0.035)) * (0.8 + 0.7 * Math.abs(n1(x * 0.35, z * 0.35)));
            ih = lerp(ih, -1.4, 1 - smooth((Math.abs(n4(x * 0.006 + 7, z * 0.006)) - 0.018) / 0.018));
            h = lerp(h, ih, shelf);
          }
        }
        if (ring(x, z) < CORE + 20) {
          const dx = x - LAKE.x, dz = z - LAKE.z, a = Math.atan2(dz, dx), r = LAKE.r * (1 + 0.15 * n4(Math.cos(a) * 1.4, Math.sin(a) * 1.4));
          h = lerp(h, 0.08, 1 - smooth((Math.hypot(dx, dz) / r - 0.82) / 0.3));
        }
        return h;
      }
      const inLake = (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.25;
      const clear = (x, z) => Math.hypot(x, z - 20) > 10 && !inLake(x, z) && z - SEA(x) < 2;   // (round 11: and not out on the sea ice)
      const woods = (x, z) => smooth((fbm(n4, x * 0.009, z * 0.009, 3) + 0.2) / 0.45);
      return {
        name: 'Snowy Mountains', blurb: 'Snowy peaks, pine woods, a frozen lake and an icy sea. Polar bears and snow leopards live here.', spawn: [0, 20],
        H, fog: [45, 230], water: { color: 0x3f7088, deep: 0x13293a }, people: 0,
        grassH: [0.05, 0.1], grassTint: [0.2, 0.3, 0.4, 0.7], flowerColors: [0xffffff],
        paint(o, x, z, h) {
          // drifts: soft blue-gray hollows between brighter wind-packed ridges, and long wind ripples
          o.copy(c.snow); mix(o, c.shade, (n2(x * 0.05, z * 0.05) * 0.5 + 0.5) * 0.6); mix(o, c.blue, smooth(n3(x * 0.018, z * 0.018) + 0.15) * 0.45);
          mix(o, c.shade, smooth(Math.sin(x * 0.9 + z * 0.35 + 3 * n4(x * 0.03, z * 0.03)) * 0.5 + 0.2) * 0.18);
          // bare rock where the slope is too steep for snow to stay
          const sl = Math.abs(H(x + 1.5, z) - H(x - 1.5, z)) + Math.abs(H(x, z + 1.5) - H(x, z - 1.5));
          const rk = smooth((sl - 2.6) / 1.8) * (0.7 + 0.3 * n4(x * 0.2, z * 0.2));
          if (rk > 0) { mix(o, c.rockLt, rk); mix(o, c.rock, rk * (0.5 + 0.5 * n2(x * 0.3, z * 0.3))); }
          // the sea shore: wet gravel and dark stones under the water (not on the frozen lake or the sea ice)
          const iceAt = z - SEA(x) > 4 && h > -0.3;
          if (!inLake(x, z) && !iceAt) shore(o, h, c.gravel, c.dark);
          // round 11: the sea ice: wind-packed snow, blue ice showing on the ridges, wet gray ice by the open leads
          if (iceAt) {
            mix(o, c.ice, smooth((h - 0.55) / 0.4) * 0.65);
            mix(o, c.iceDk, smooth((0.2 - h) / 0.25) * 0.6);
          }
          // the frozen lake: blue ice with darker cracks and wind-swept snow
          if (inLake(x, z) && h < 0.2) { const k = smooth((0.2 - h) / 0.1); mix(o, c.ice, k); mix(o, c.iceDk, k * (Math.abs(n3(x * 0.15, z * 0.15)) < 0.05 ? 0.7 : 0)); mix(o, c.snow, k * smooth(n1(x * 0.09, z * 0.09) * 1.5 - 0.3) * 0.6); }
        },
        grassAt() { return 0; },
        flowersAt() { return 0; },
        build(w) {
          // a few floes of sea ice close to the shore by the start
          w.scatter({ type: 'icefloe', variants: [0, 1, 2], n: 7, sample: (r) => [-40 + r() * 80, SEA(0) + 12 + r() * 26], water: true, gap: 6 });
        },
        rules: [
          { type: 'snowpine', variants: [0, 1, 2], per: 9, test: clear, gap: 5, spot: 'pinecone', spotR: 2.4, minH: 0.5, maxH: 36, scale: [0.9, 1.35], mask: woods },
          { type: 'snowpine', variants: [0, 1], per: 1.2, test: clear, gap: 7, spot: 'pinecone', spotR: 2.4, minH: 0.5, maxH: 30, scale: [0.8, 1.1] },
          { type: 'snowrock', variants: [0, 1, 2], per: 2.4, test: clear, gap: 3, scale: [0.9, 2.2], minH: 0.3 },
          { type: 'snowrock', variants: [0, 1, 2], per: 5, gap: 5, scale: [1.8, 4.2], minH: 9 },
          { type: 'snowbush', variants: [0, 1, 2], per: 0.9, test: clear, gap: 4, spot: 'berries', spotR: 1.1, scale: [1.0, 1.3], minH: 0.5, maxH: 14 },
          { type: 'dead', variants: [0, 1], per: 0.35, test: clear, gap: 10, minH: 0.5, maxH: 20 },
          { type: 'log', per: 0.3, test: clear, gap: 5, minH: 0.5, maxH: 12 },
          { type: 'rock', variants: [0, 1], per: 3, minH: -1.2, maxH: 0.25, gap: 2.5, scale: [0.6, 1.3], test: (x, z) => !inLake(x, z), tries: 3 },
          { type: 'icefloe', variants: [0, 0, 1, 1, 2], per: 5, minH: -9, maxH: -1.6, water: true, gap: 7, tries: 3 },
        ],
        landmarks: { lake: 2, pond: 2, none: 6 },
        wildlife: [
          { sp: 'fox', n: 2, kids: 1, home: [40, 0], range: 50 },
          { sp: 'owl', n: 2, home: [-30, -20], range: 40 },
          { sp: 'moose', n: 1, home: [-70, -30], range: 30 },
          { sp: 'squirrel', n: 2, home: [24, -24], range: 30 },
          ...SP7([{ sp: 'eagle', n: 1, home: [0, 90], range: 50 }, { sp: 'polarbear', n: 3, kids: 1, home: [10, 80], range: 45 }, { sp: 'polarbear', n: 3, kids: 2, home: [-40, 190], range: 80 }, { sp: 'snowleopard', n: 2, kids: 1, home: [-20, -120], range: 50 }, { sp: 'smilodon', n: 2, home: [90, -60], range: 45 }]),
          // round 13: a pair of griffins and their chick-cub keep to the high rocks up in the mountains
          ...SP7([{ sp: 'griffin', n: 2, kids: 1, home: [70, -115], range: 35 }]),
          // round 16: snowy owls out on the open snow and down by the shore
          ...SP7([{ sp: 'snowyowl', n: 2, home: [-50, 40], range: 45 }, { sp: 'snowyowl', n: 2, kids: 1, home: [30, 70], range: 40 }]),
          // round 17: ravens in the pine woods
          ...SP7([{ sp: 'raven', n: 4, kids: 1, home: [-25, -45], range: 50 }]),
          // round 20: peregrine falcons on the high cliffs
          ...SP7([{ sp: 'falcon', n: 2, kids: 1, home: [80, -176], range: 22 }]),
          // round 17: Pallas's cats on the rocky lower slopes of the mountains, a mother with her kitten among them
          ...SP7([{ sp: 'pallascat', n: 3, kids: 1, home: [35, -85], range: 35 }]),
        ],
        ambient: [{ sp: 'fox', w: 2 }, { sp: 'owl', w: 1 }, { sp: 'moose', w: 1 }, ...SP7([{ sp: 'polarbear', w: 2 }, { sp: 'snowleopard', w: 1 }])],
        foods: { fish: 4, smallfish: 3, berries: 2, pinecone: 3, twigs: 2, seeds: 1, meat: 1 },
        walk: [],
      };
    },
    // round 11: the Savanna: rolling golden grassland with flat-topped acacias, termite mounds, granite kopjes and a
    // watering hole, and to the west a desert of sand dunes with a palm oasis. Lions, cheetahs, leopards, giraffes,
    // rhinos and camels live here (and since round 15, zebras).
    savanna(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3), n5 = makeNoise(seed + 4);
      const c = { gold: P(0x86703a), straw: P(0x9a8452), olive: P(0x58582c), green: P(0x4a5a26), red: P(0x7a4628), sand: P(0xc2a272), sandDk: P(0xa08458),
        mud: P(0x4e3e2a), rock: P(0x6a6258), rockLt: P(0x8a8072) };
      const HOLE = { x: 34, z: 26, r: 15 }, OASIS = { x: -205, z: -10, r: 9 };
      const DUNE_X = -130;                                                     // the desert starts west of here
      const KOPJES = [[78, -56, 16], [-44, 96, 13], [140, 70, 18]];             // granite hills: x, z, size
      const desert = (x) => smooth((DUNE_X + 25 - x) / 45);
      const kop = (x, z) => { let k = 0; for (const [kx, kz, ks] of KOPJES) k = Math.max(k, Math.exp(-((x - kx) ** 2 + (z - kz) ** 2) / (ks * ks))); return k; };
      function H(x, z) {
        let h = 1.4 + 3.2 * (fbm(n1, x * 0.0055, z * 0.0055, 3) * 0.5 + 0.5) + 0.35 * n2(x * 0.03, z * 0.03);
        const d = smooth((DUNE_X - x) / 70);
        if (d > 0) {
          // dunes: long crests running north-south with a gentle windward side and a steeper lee
          const u = x * 0.05 + 1.6 * n3(x * 0.006, z * 0.006) + z * 0.012, s = u - Math.floor(u);
          h += d * (2 + 6 * (s < 0.7 ? s / 0.7 : (1 - s) / 0.3) * (0.6 + 0.4 * (fbm(n4, x * 0.01, z * 0.01, 2) * 0.5 + 0.5)));
        }
        h += 5 * kop(x, z) + 1.2 * kop(x, z) * n5(x * 0.2, z * 0.2);
        if (ring(x, z) < CORE + 20) h = water(n4, h, x, z, HOLE, -1.3);
        if (Math.abs(x - OASIS.x) < 40 && Math.abs(z - OASIS.z) < 40) h = water(n5, lerp(h, 2, smooth(1 - Math.hypot(x - OASIS.x, z - OASIS.z) / 30)), x, z, OASIS, -1.0);
        return h;
      }
      const nearHole = (x, z) => Math.hypot(x - HOLE.x, z - HOLE.z) < HOLE.r + 8;
      const nearOasis = (x, z) => Math.hypot(x - OASIS.x, z - OASIS.z) < OASIS.r + 12;
      const open = (x, z) => Math.hypot(x - 6, z - 6) > 10 && !nearHole(x, z) && kop(x, z) < 0.35;
      return {
        name: 'Savanna', blurb: 'Golden grass, acacia trees, a watering hole and desert dunes. Lions, cheetahs, giraffes, zebras and camels live here.', spawn: [6, 6],
        H, fog: [70, 300], water: { color: 0x6a7a52, deep: 0x2e3a24 }, people: 0, dryGrass: true,
        grassH: [0.3, 0.65], grassTint: [0.1, 0.15, 0.62, 0.95],
        // golden grass on the plains, sand in the desert, bare red earth, granite on the kopjes, mud by the water
        surface(x, z, h) {
          const ds = desert(x), k = smooth((kop(x, z) - 0.35) / 0.3), wet = h < 0.3 ? smooth((0.3 - h) / 0.5) : 0;
          const red = smooth((n5(x * 0.03, z * 0.03) - 0.3) / 0.25) * 0.7;
          const grass = Math.max(0, (1 - ds) * (1 - k) * (1 - red * 0.7) * (1 - wet));
          return [grass, Math.max(0, 1 - grass - k), k, 0];
        }, flowerColors: [0xf2e6a0, 0xffffff, 0xd88a4a],
        paint(o, x, z, h) {
          o.copy(c.gold); mix(o, c.straw, fbm(n2, x * 0.02, z * 0.02, 2) * 0.8 + 0.5); mix(o, c.olive, smooth(n3(x * 0.012, z * 0.012) + 0.1) * 0.55);
          // bare red earth showing through in patches and along game trails
          mix(o, c.red, smooth((n5(x * 0.03, z * 0.03) - 0.3) / 0.25) * 0.7);
          mix(o, c.red, smooth(1 - Math.abs(n4(x * 0.008, z * 0.008)) * 30) * 0.5);
          // greener around the watering hole, sand in the desert, granite on the kopjes
          const wet = smooth(1 - (Math.hypot(x - HOLE.x, z - HOLE.z) - HOLE.r) / 18); mix(o, c.green, wet * 0.6);
          const ds = desert(x); if (ds > 0) { mix(o, c.sand, ds); mix(o, c.sandDk, ds * smooth(n2(x * 0.05, z * 0.05) + 0.3) * 0.35); }
          const oas = smooth(1 - (Math.hypot(x - OASIS.x, z - OASIS.z) - OASIS.r) / 10); mix(o, c.green, oas * 0.7);
          const k = smooth((kop(x, z) - 0.35) / 0.3); if (k > 0) { mix(o, c.rockLt, k); mix(o, c.rock, k * (0.5 + 0.5 * n1(x * 0.25, z * 0.25))); }
          shore(o, h, c.mud, c.mud);
        },
        grassAt(x, z, h) { return h < 0.25 ? 0 : (1 - desert(x)) * (1 - smooth((kop(x, z) - 0.3) / 0.3)) * (0.22 + 0.3 * smooth(n3(x * 0.05, z * 0.05) + 0.5)); },
        flowersAt(x, z, h) { return h < 0.5 ? 0 : 0.12 * (1 - desert(x)); },
        build(w) {
          // the kopjes: piles of big rounded granite boulders
          for (const [kx, kz, ks] of KOPJES) {
            w.scatter({ type: 'rock', variants: [0, 1, 2], n: 9, sample: (r) => { const a = r() * TAU, d = Math.sqrt(r()) * ks * 0.55; return [kx + Math.cos(a) * d, kz + Math.sin(a) * d]; }, gap: 4, scale: [2.6, 5.5] });
            w.scatter({ type: 'rock', variants: [0, 1, 2], n: 12, sample: (r) => { const a = r() * TAU, d = ks * (0.5 + r() * 0.5); return [kx + Math.cos(a) * d, kz + Math.sin(a) * d]; }, gap: 3, scale: [0.9, 2.2] });
          }
          // the oasis: date palms round the pool
          w.scatter({ type: 'datepalm', variants: [0, 1], n: 7, sample: (r) => { const a = r() * TAU, d = OASIS.r + 2 + r() * 6; return [OASIS.x + Math.cos(a) * d, OASIS.z + Math.sin(a) * d]; }, gap: 4, scale: [0.9, 1.15] });
          // a big acacia by the watering hole
          w.scatter({ type: 'acacia', variants: [2], n: 1, sample: () => [HOLE.x - HOLE.r - 9, HOLE.z + 6], gap: 10, scale: [1.3, 1.3] });
        },
        rules: [
          { type: 'acacia', variants: [0, 1, 2], per: 0.55, test: (x, z) => open(x, z) && desert(x) < 0.5, gap: 20, minH: 0.5, scale: [0.9, 1.3] },
          { type: 'termite', variants: [0, 1], per: 0.35, test: (x, z) => open(x, z) && desert(x) < 0.3, gap: 14, minH: 0.5, scale: [0.8, 1.2] },
          { type: 'bush', variants: [0, 1, 2], per: 1.0, test: (x, z) => open(x, z) && desert(x) < 0.6, gap: 5, spot: 'berries', spotR: 1.1, scale: [0.9, 1.3] },
          { type: 'dead', variants: [0, 1], per: 0.18, test: open, gap: 14, minH: 0.5, scale: [0.6, 0.9] },
          { type: 'rock', variants: [0, 1, 2], per: 0.7, test: open, gap: 5, scale: [0.6, 1.6] },
          { type: 'cattail', per: 10, minH: -0.35, maxH: 0.2, gap: 1.6, tries: 4 },
          ...R7([{ type: 'melonpatch', per: 0.15, test: (x, z) => desert(x) > 0.3 && desert(x) < 0.9, gap: 12, minH: 0.7 }]),
        ],
        landmarks: { pond: 1, none: 9 },
        wildlife: [
          { sp: 'eagle', n: 1, home: [HOLE.x, HOLE.z], range: 60 },
          ...SP7([
            { sp: 'lion', n: 3, kids: 2, home: [KOPJES[0][0], KOPJES[0][1]], range: 40 },
            { sp: 'cheetah', n: 2, kids: 1, home: [-60, -40], range: 60 },
            { sp: 'leopard', n: 1, kids: 1, home: [KOPJES[1][0], KOPJES[1][1]], range: 30 },
            { sp: 'giraffe', n: 4, kids: 1, home: [-10, 60], range: 50 },
            { sp: 'rhino', n: 2, kids: 1, home: [HOLE.x + 30, HOLE.z - 20], range: 40 },
            { sp: 'camel', n: 3, kids: 1, home: [-180, 20], range: 45 },
            { sp: 'beardeddragon', n: 3, home: [-160, -40], range: 30 },
            { sp: 'gecko', n: 2, home: [-150, 40], range: 25 },
            { sp: 'crocodile', n: 1, home: [HOLE.x, HOLE.z], range: 8, water: true },
          ]),
          // round 13: a pride of winged lions on the far kopje
          ...SP7([{ sp: 'wingedlion', n: 2, kids: 1, home: [KOPJES[2][0], KOPJES[2][1]], range: 40 }]),
          // round 15: a herd of zebras with foals grazing near the giraffes, and a few more down at the watering hole
          ...SP7([
            { sp: 'zebra', n: 6, kids: 2, home: [6, 62], range: 40 },
            { sp: 'zebra', n: 4, kids: 1, home: [HOLE.x - 4, HOLE.z + HOLE.r + 7], range: 14 },
          ]),
          // round 16: ostriches in groups on the open grass, a family with chicks and a few more near the watering hole
          ...SP7([
            { sp: 'ostrich', n: 5, kids: 3, home: [70, 70], range: 45 },
            { sp: 'ostrich', n: 3, home: [HOLE.x + 28, HOLE.z + 24], range: 25 },
          ]),
          // round 17: western diamondback rattlesnakes in the desert of dunes (one with her baby) and on the near kopje's
          // rocks
          ...SP7([{ sp: 'rattlesnake', n: 2, kids: 1, home: [-165, 0], range: 35 }, { sp: 'rattlesnake', n: 2, home: [KOPJES[0][0] + 6, KOPJES[0][1] - 4], range: 16 }]),
          // round 20: the outback corner at the desert's edge (with the emus): a flock of wild budgies, a few cockatoos
          ...SP20([{ sp: 'budgie', n: 10, kids: 2, home: [-118, 30], range: 30 }, { sp: 'cockatoo', n: 5, kids: 1, home: [-112, -12], range: 28 }]),
          // round 20: a small outback group of emus at the western desert edge, among the last berry bushes (round 20's
          // budgies and cockatoos live near them)
          ...SP20([{ sp: 'emu', n: 4, kids: 2, home: [-125, 30], range: 30 }]),
        ],
        ambient: [{ sp: 'giraffe', w: 2 }, { sp: 'rhino', w: 1 }, ...SP7([{ sp: 'lion', w: 1, kids: 1 }, { sp: 'cheetah', w: 1 }, { sp: 'zebra', w: 2, kids: 1 }, { sp: 'ostrich', w: 1, kids: 1 }])],
        foods: { grass: 4, seeds: 3, bugs: 3, meat: 2, twigs: 2, berries: 1, watermelon: 1, dates: 1, hay: 1 },
        walk: [],
      };
    },
    // round 14: the Arctic Ocean. Mostly open sea: a small rocky island with a snowy shore and a gravel beach (where
    // land animals arrive), fast ice frozen to the island from its north side round by the east, a broken field of
    // drifting floes beyond with open leads between them, a few big icebergs, and open water to the west where the
    // narwhals live. The sea floor goes from gravel, boulders and kelp in the shallows down to sand, mud and rock
    // outcrops 30 to 40 m deep. The ice is not part of the ground: def.ice(x, z) gives the ice column anywhere (what
    // you stand on and what a diver swims under) and def.tileMeshes draws it, tile by tile (39_arctic).
    arctic(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3), n5 = makeNoise(seed + 4), nC = makeNoise(seed + 5);
      const c = { snow: P(0xc6ced8), shade: P(0x98a6b8), rock: P(0x3e3a36), rockLt: P(0x605a54), gravel: P(0x6c6862), gravelDk: P(0x46433f),
        moss: P(0x585a3a), sand: P(0x8a8574), mud: P(0x6c6a5e), deep: P(0x5c5b52), wet: P(0x37352f) };
      const ISL = { x: 0, z: -6, r: 46 };
      const BEACH = Math.PI / 2;                  // the beach faces south (+z)
      const shoreR = (a) => ISL.r * (1 + 0.15 * n1(Math.cos(a) * 1.2, Math.sin(a) * 1.2) + 0.06 * n2(Math.cos(a) * 3, Math.sin(a) * 3));
      const beachK = (a) => smooth(1 - Math.abs(angDiff(a, BEACH)) / 0.55);
      // how far out the fast ice reaches at an angle round the island: about 105 m from the north round by the east
      // to the end of the beach, none on the west
      const fastW = (a) => 105 * smooth((1.75 - Math.abs(angDiff(-0.4, a))) / 0.35) * (1 + 0.25 * n2(Math.cos(a) * 2 + 9, Math.sin(a) * 2));
      const feat = (x, z) => { const dx = x - ISL.x, dz = z - ISL.z, a = Math.atan2(dz, dx); return [a, Math.hypot(dx, dz) - shoreR(a)]; };
      const outcrop = (x, z) => { const v = Math.max(0, 1 - Math.abs(fbm(n4, x * 0.009, z * 0.009, 3)) / 0.11); return v * v; };
      const ridge = (x, z) => Math.max(0, 1 - Math.abs(fbm(n3, x * 0.035 + 2, z * 0.035, 3)) * 1.6);
      function H(x, z) {
        const [a, s] = feat(x, z);
        // the sea floor: a shallow shelf by the island, then down to 30 to 40 m
        let floor = -1.2 - 5 * smooth(s / 40) - 16 * smooth((s - 30) / 110) - 14 * smooth((s - 120) / 160);
        floor += 1.6 * fbm(n3, x * 0.012, z * 0.012, 3) * smooth(s / 60) + outcrop(x, z) * 6 * smooth((s - 50) / 80);
        floor += 0.8 * Math.max(0, n5(x * 0.15, z * 0.15)) * (1 - smooth((s - 20) / 40)) * smooth(s / 6);   // boulders and ledges in the shallows
        if (s > 8) return floor;
        // the island: a gravel beach on the south side, low rocky bluffs elsewhere, snowy hills inland
        const bk = beachK(a), inl = Math.max(0, -s), rg = ridge(x, z);
        let land = 0.45 + inl * lerp(0.13, 0.055, bk);
        land += (1 - bk * 0.75) * smooth((inl - 4) / 28) * (7.5 * (fbm(n1, x * 0.02, z * 0.02, 3) * 0.5 + 0.6) + 7 * rg * rg * rg);
        land += (1 - bk) * 2.4 * smooth(inl / 3.5) * (0.6 + 0.4 * n2(x * 0.1, z * 0.1));
        const crag = Math.max(0, n5(x * 0.05 + 3, z * 0.05)); land += crag * crag * 7 * smooth((inl - 8) / 15);
        return lerp(land, floor, smooth((s + 3) / 11));
      }
      // what the ground is made of: snow and gravel on the island, sand and mud under the water, rock on the outcrops
      function cover(x, z, h) {
        const [a, s] = feat(x, z), bk = beachK(a);
        // (snow lies in the hollows and higher up; the wind keeps the ridges bare)
        const sn = h > 0.3 ? smooth((h - 1.3) / 3 + 0.6 * n4(x * 0.03, z * 0.03) + 0.3 * n1(x * 0.12, z * 0.12) - 0.9 * smooth((ridge(x, z) - 0.55) / 0.3)) * (1 - bk * smooth((3.2 - h) / 2)) : 0;
        const rk = h < -2 ? smooth((outcrop(x, z) - 0.25) / 0.3) : 0;
        return [sn, rk, s];
      }
      const conc = (x, z) => {
        const [a, s] = feat(x, z);
        const far = 0.38 + 0.47 * smooth(fbm(nC, x * 0.0025, z * 0.0025, 2) * 1.4 + 0.5);
        const pol = smooth((1.1 - Math.abs(angDiff(2.6, a))) / 0.4) * (1 - smooth((s - 190) / 110));   // the open water to the west
        return lerp(lerp(0.84, far, smooth((s - 260) / 360)), 0, pol);
      };
      const kind = (x, z) => {
        const [a, s] = feat(x, z);
        if (s < -28) return 'none';
        const fw = fastW(a);
        if (fw > 1 && s < fw) return 'fast';
        return s < 30 ? 'none' : 'pack';
      };
      // icebergs: three by the island (one frozen into the fast ice, its low side toward the beach, so you can walk up
      // it), and out in the endless sea about one in every other 256 m square
      const SPAWN = [ISL.x + 4, ISL.z + shoreR(BEACH) - 9];
      const CORE_BERGS = [
        { x: 92, z: 40, r: 15, h: 10, kind: 'wedge', rot: 0, low: Math.atan2(SPAWN[1] - 40, SPAWN[0] - 92), seed: 7 },
        { x: -84, z: 118, r: 14, h: 21, kind: 'dome', rot: 1.1, seed: 5 },
        { x: 168, z: 92, r: 21, h: 13, kind: 'tab', rot: 0.4, seed: 3 },
      ];
      let bergs0 = null, iceF = null;
      const bergCache = new Map();
      const coreBergs = () => bergs0 || (bergs0 = CORE_BERGS.map((b) => Env.arctic.berg(b)));
      function regionBergs(i, j) {
        const k = (i + 4096) * 8192 + (j + 4096);
        let Lb = bergCache.get(k);
        if (Lb) return Lb;
        Lb = [];
        if (Math.hypot((i + 0.5) * RS, (j + 0.5) * RS) > 430) {
          const rr = rng(hash2(i, j, seed * 3 + 333) * 4294967296);
          if (rr() < 0.45) {
            const kinds = ['tab', 'dome', 'tab', 'wedge'];
            Lb.push(Env.arctic.berg({ x: (i + 0.2 + rr() * 0.6) * RS, z: (j + 0.2 + rr() * 0.6) * RS, r: 10 + rr() * 13, h: 7 + rr() * 12, kind: kinds[(rr() * 4) | 0], rot: rr() * TAU, low: rr() * TAU, seed: 11 + ((rr() * 1e5) | 0) }));
          }
        }
        if (bergCache.size > 400) bergCache.clear();
        bergCache.set(k, Lb);
        return Lb;
      }
      const near = [];
      function bergsNear(x, z) {
        near.length = 0;
        for (const b of coreBergs()) if (Math.abs(x - b.x) < b.bound + 40 && Math.abs(z - b.z) < b.bound + 40) near.push(b);
        const i0 = Math.floor(x / RS), j0 = Math.floor(z / RS);
        for (let a = -1; a <= 1; a++) for (let b2 = -1; b2 <= 1; b2++) for (const b of regionBergs(i0 + a, j0 + b2)) if (Math.abs(x - b.x) < b.bound + 40 && Math.abs(z - b.z) < b.bound + 40) near.push(b);
        return near;
      }
      function bergAt(x, z) { for (const b of bergsNear(x, z)) { const cb = b.column(x, z); if (cb) return cb; } return null; }
      // no floes where a berg is
      const blocked = (x, z) => { for (const b of bergsNear(x, z)) if (Math.hypot(x - b.x, z - b.z) < b.r * 1.05) return true; return false; };
      const field = () => iceF || (iceF = Env.arctic.iceField({ seed: seed * 5 + 1, kind, conc, blocked }));
      const both = { top: 0, bot: 0, kind: 0 };
      function ice(x, z) {
        const b = bergAt(x, z), f = field().column(x, z);
        if (!b) return f;
        if (!f) return b;
        // a floe pressed against a berg's underwater part: one column from the lowest to the highest
        both.top = Math.max(b.top, f.top); both.bot = Math.min(b.bot, f.bot); both.kind = 9;
        return both;
      }
      const onIsland = (x, z) => feat(x, z)[1] < -3;
      const kelpBeds = (x, z) => smooth((n3(x * 0.03 + 4, z * 0.03) + 0.35) / 0.3);
      const rocky = (x, z) => 0.25 + 0.75 * smooth((outcrop(x, z) - 0.15) / 0.3);
      // brash collects in the leads, against the floes
      const inLead = (x, z, h, H2, w) => !w.iceAt(x, z) && (!!w.iceAt(x + 2.6, z) || !!w.iceAt(x - 2.6, z) || !!w.iceAt(x, z + 2.6) || !!w.iceAt(x, z - 2.6));
      return {
        name: 'Arctic Ocean', blurb: 'A cold sea with floating ice, giant icebergs and a little rocky island. Narwhals and polar bears live here.',
        spawn: SPAWN, sea: true, seaSpawn: [-62, 92],
        H, fog: [26, 185], water: { color: 0x2c5c6a, deep: 0x0a2530, clarity: 0.62 }, people: 0,
        // a pale polar sky, a low sun all day, and now and then a little snow
        sky: { dayZ: 0x7ea2c2, dayH: 0xd3dde5 }, sunHigh: 0.42, snow: 0.3,
        ice, tileMeshes(x0, z0, size, ctx) {
          const out = [], me = field().mesh(x0, z0, size, Env.arctic.iceMaterial(ctx.groundTex));
          if (me) out.push(me);
          for (const b of coreBergs().concat(regionBergs(Math.floor((x0 + 1) / RS), Math.floor((z0 + 1) / RS))))
            if (b.x >= x0 && b.x < x0 + size && b.z >= z0 && b.z < z0 + size) out.push(b.mesh(ctx.groundTex));
          return out;
        },
        grassH: [0.05, 0.1], grassTint: [0.2, 0.3, 0.4, 0.7], flowerColors: [0xffffff],
        surface(x, z, h) {
          const [sn, rk] = cover(x, z, h);
          return [0, Math.max(0, (1 - sn) * (1 - rk)), rk, sn];
        },
        paint(o, x, z, h) {
          const [sn, rk, s] = cover(x, z, h);
          if (h > -0.4) {
            // gravel and stones, darker where wet, moss and lichen on the tundra, snow lying over it all higher up
            o.copy(c.gravel); mix(o, c.gravelDk, (n2(x * 0.3, z * 0.3) * 0.5 + 0.5) * 0.45);
            mix(o, c.moss, smooth(n3(x * 0.04, z * 0.04) + 0.1) * 0.45 * smooth((h - 1.2) / 2));
            mix(o, c.wet, smooth((0.35 - h) / 0.45) * 0.7);
            if (sn > 0) { mix(o, c.snow, sn); mix(o, c.shade, sn * (n2(x * 0.05, z * 0.05) * 0.5 + 0.5) * 0.4); }
            const sl = Math.abs(H(x + 1.5, z) - H(x - 1.5, z)) + Math.abs(H(x, z + 1.5) - H(x, z - 1.5));
            const rkL = Math.max(smooth((sl - 1.6) / 1.6), smooth((ridge(x, z) - 0.62) / 0.25) * smooth((h - 2) / 2) * 0.8) * (0.7 + 0.3 * n4(x * 0.2, z * 0.2));
            if (rkL > 0) { mix(o, c.rockLt, rkL); mix(o, c.rock, rkL * (0.5 + 0.5 * n2(x * 0.3, z * 0.3))); }
          } else {
            // under the water: stones and gravel by the shore, then sand, then mud in the deep; rock on the outcrops
            o.copy(c.gravelDk); mix(o, c.sand, smooth((s - 10) / 50)); mix(o, c.mud, smooth((-h - 14) / 14)); mix(o, c.deep, smooth((-h - 28) / 10) * 0.6);
            mix(o, c.sand, (n2(x * 0.06, z * 0.06) * 0.5 + 0.5) * 0.25 * smooth((s - 10) / 50));
            if (rk > 0) { mix(o, c.rockLt, rk * 0.8); mix(o, c.rock, rk * (0.4 + 0.4 * n5(x * 0.2, z * 0.2))); }
          }
        },
        grassAt() { return 0; },
        flowersAt() { return 0; },
        build(w) {
          // driftwood and a few big stones on the beach by where you arrive
          w.scatter({ type: 'driftwood', variants: [0, 1], n: 3, sample: (r) => [SPAWN[0] - 14 + r() * 28, SPAWN[1] + 1 + r() * 4], gap: 5, minH: 0.3, maxH: 1.4, scale: [0.9, 1.2], tries: 20 });
          w.scatter({ type: 'snowrock', variants: [0, 1, 2], n: 4, sample: (r) => [SPAWN[0] - 18 + r() * 36, SPAWN[1] - 6 - r() * 8], gap: 4, minH: 0.8, scale: [1.4, 2.6], tries: 30 });
        },
        rules: [
          { type: 'snowrock', variants: [0, 1, 2], per: 7, test: onIsland, gap: 3.5, minH: 0.7, scale: [0.8, 2.6] },
          { type: 'rock', variants: [0, 1, 2], per: 5, test: (x, z) => feat(x, z)[1] > -6, gap: 2.2, minH: -0.6, maxH: 1.3, scale: [0.4, 1.1] },
          { type: 'driftwood', variants: [0, 1], per: 0.6, test: (x, z) => beachK(feat(x, z)[0]) > 0.4, gap: 7, minH: 0.35, maxH: 1.3, scale: [0.8, 1.2] },
          // the sea floor
          { type: 'rock', variants: [0, 1, 2], per: 6, minH: -9, maxH: -0.8, gap: 3, scale: [1.0, 3.2], tries: 2 },
          { type: 'kelp', variants: [0, 1, 2], per: 26, minH: -13, maxH: -2.2, gap: 1.3, mask: kelpBeds, scale: [0.8, 1.3] },
          { type: 'seaweed', variants: [0, 1], per: 10, minH: -16, maxH: -0.9, gap: 1.0, scale: [0.8, 1.4] },
          { type: 'urchins', per: 4, minH: -18, maxH: -1.5, gap: 1.6, scale: [0.9, 1.3] },
          { type: 'anemones', variants: [0, 1], per: 7, minH: -42, maxH: -5, gap: 1.6, mask: rocky, scale: [0.9, 1.6] },
          { type: 'sponge', variants: [0, 1], per: 4, minH: -42, maxH: -7, gap: 2, mask: rocky, scale: [0.9, 1.5] },
          { type: 'rock', variants: [0, 1, 2], per: 1.5, minH: -42, maxH: -14, gap: 6, mask: rocky, scale: [2, 4.5] },
          // on the ice and in the leads
          { type: 'icerubble', variants: [0, 1, 2], per: 1.4, onIce: true, gap: 9, minH: 0.1, maxH: 1, scale: [0.8, 1.6] },
          { type: 'brash', variants: [0, 1, 2], per: 6, water: true, minH: -60, maxH: -2, gap: 4, test: inLead, tries: 4 },
        ],
        landmarks: { none: 1 },
        wildlife: [
          // polar bears on the island, out on the fast ice and on the pack; narwhal pods with calves in the open water
          ...SP7([{ sp: 'polarbear', n: 2, kids: 1, home: [10, -10], range: 35 }, { sp: 'polarbear', n: 2, kids: 2, home: [110, -20], range: 70, ice: true }, { sp: 'polarbear', n: 1, home: [190, 40], range: 90, ice: true }]),
          ...SP7([{ sp: 'narwhal', n: 4, kids: 2, home: [-90, 100], range: 60, water: true, depth: [2, 20] }, { sp: 'narwhal', n: 3, kids: 1, home: [-170, -10], range: 70, water: true, depth: [2, 30] }]),
          // round 16: a pair of snowy owls on the island
          ...SP7([{ sp: 'snowyowl', n: 2, home: [-5, 5], range: 25 }]),
          // round 16: a puffin colony on the island's west bluffs (pufflings among them), and more out on the water below
          ...SP7([{ sp: 'puffin', n: 8, kids: 2, home: [-30, -10], range: 12 }, { sp: 'puffin', n: 5, home: [-64, -8], range: 16, water: true }]),
          // round 20: herring gulls on the island and out on the water
          ...SP7([{ sp: 'gull', n: 4, kids: 1, home: [-12, 10], range: 18 }, { sp: 'gull', n: 2, home: [-50, 20], range: 16, water: true }]),
        ],
        ambient: [...SP7([{ sp: 'polarbear', w: 2, ice: true }, { sp: 'narwhal', w: 3, water: true, kids: 1 }, { sp: 'puffin', w: 2, water: true }])],
        foods: { fish: 5, smallfish: 4, squid: 3, berries: 1, meat: 1, shrimp: 2, clam: 2, crab: 1 },   // (round 18: shrimp and clams on the sea floor, crabs on the beach)
        walk: [],
        // (for tests: the shapes behind the world)
        _dbg: { feat, fastW, conc, kind, bergsNear, field: () => field() },
      };
    },
    // round 18: the Coral Reef. A warm, clear tropical sea round a small low sandy island: a white beach all round
    // (land animals arrive on its south side), coconut palms leaning out over the water and beach grass inland; a
    // shallow sandy lagoon (0.5 to 3 m deep) with seagrass meadows and coral heads; a fringing reef crest that nearly
    // breaks the surface, cut by two channels; then the fore reef: spurs and grooves of coral down to 5 m, a wall to 20 m
    // and a sandy slope to 30 m. Past the hand-made part: open blue sea 30 to 35 m deep with a patch reef rising to 5 m
    // now and then. The reef fish, the sea turtles and the anemones with clownfish are Env.reef.life (39_reef), made
    // around you as you swim.
    reef(seed) {
      const n1 = makeNoise(seed), n2 = makeNoise(seed + 1), n3 = makeNoise(seed + 2), n4 = makeNoise(seed + 3), n5 = makeNoise(seed + 4), n6 = makeNoise(seed + 5), n7 = makeNoise(seed + 6);
      const c = { sand: P(0xeee4d0), dry: P(0xe6d9bc), wet: P(0xcfc2a2), scrub: P(0x8e9452), duff: P(0x9a8a62),
        lagoon: P(0xdcd4c0), bed: P(0x6c7a3a), bedDk: P(0x3e4c22), rubble: P(0xbcae8e), reef: P(0x3a3024), reefDk: P(0x221c14), algae: P(0x56562e), pinkish: P(0x9a7a76), deep: P(0xcfc6ae),
        turf: P(0x3e3a18), coral1: P(0x7a2e6e), coral2: P(0x8e4a80) };
      const ISL = { x: 0, z: -12, r: 30 };
      const shoreR = (a) => ISL.r * (1 + 0.16 * n1(Math.cos(a) * 1.1, Math.sin(a) * 1.1) + 0.06 * n2(Math.cos(a) * 3, Math.sin(a) * 3)) * (1 + 0.2 * Math.cos(2 * (a - 0.35)));
      // how far out from the shore the reef crest runs, round the island
      const crestS = (a) => 50 + 22 * (0.5 + 0.5 * n3(Math.cos(a) * 1.3 + 5, Math.sin(a) * 1.3));
      // two channels through the reef, where the lagoon's water goes out: south east and north west (angle, half width)
      const CH = [[0.95, 7], [-2.25, 8]];
      // where a spot is: its angle round the island, s (m out from the shore), u (m out past the reef crest), the crest's
      // radius R, and ch (1 in a channel)
      const Q = { a: 0, s: 0, u: 0, R: 0, ch: 0 };
      function geo(x, z) {
        const dx = x - ISL.x, dz = z - ISL.z, a = Math.atan2(dz, dx), sr = shoreR(a), cs = crestS(a);
        Q.a = a; Q.s = Math.hypot(dx, dz) - sr; Q.u = Q.s - cs; Q.R = sr + cs;
        let ch = 0; for (const [ca, cw] of CH) ch = Math.max(ch, smooth(1 - Math.abs(angDiff(a, ca)) * Q.R / cw));
        Q.ch = ch * (1 - smooth((Q.u - 14) / 8)) * smooth((Q.u + 26) / 8);
        return Q;
      }
      // spurs and grooves: ridges of coral running out to sea, about 13 m apart, with sand in the grooves between them
      const groove = (x, z, g) => Math.sin(g.a * g.R * TAU / 13 + 1.6 * n6(x * 0.04, z * 0.04));
      // patch reefs out in the open sea (0..1)
      const patchK = (x, z) => smooth((fbm(n2, x * 0.0045 + 7, z * 0.0045, 3) - 0.16) / 0.14);
      function H(x, z) {
        const g = geo(x, z), s = g.s, u = g.u;
        // the lagoon: from the beach down to 0.5 to 3 m of sand, shallower over the seagrass flats; the back reef rising
        // to the crest, its top 0.3 to 1.3 m under the surface
        const lag = -0.3 - 1.9 * smooth(s / 16) - 1.0 * smooth((n4(x * 0.035, z * 0.035) + 0.3) / 0.8) * smooth((s - 6) / 14);
        const top = -0.45 - 1.1 * (0.5 + 0.5 * n5(x * 0.06, z * 0.06));
        let fl = lerp(lag, top, smooth((u + 14) / 13));
        if (u > 1) {
          // the fore reef: spurs and grooves down to about 5 m, the wall to 20 m, the sandy slope to 30 m
          const sg = groove(x, z, g) * 1.3 * smooth((u - 2) / 6) * (1 - smooth((u - 18) / 10));
          fl += sg - 4.2 * smooth((u - 2) / 13) - 14 * smooth((u - 13) / 15) - 9.5 * smooth((u - 26) / 32);
          fl += 1.4 * fbm(n7, x * 0.02, z * 0.02, 3) * smooth((u - 30) / 30);
        }
        // the reef's own rough framework: lumps and hollows of old coral rock under the living corals
        fl += 0.55 * fbm(n6, x * 0.22 + 3, z * 0.22, 2) * smooth((u + 12) / 6) * (1 - smooth((u - 26) / 8));
        // the channels: sand 3.5 m deep going out to 5.5 m, through the crest
        if (g.ch > 0) fl = lerp(fl, Math.min(fl, -3.5 - 2 * smooth((u + 4) / 14)), g.ch);
        // the reef never comes out of the water: its highest points stay about 0.3 m under the surface
        if (u > -16 && fl > -0.6) fl = lerp(fl, -0.6 + 0.3 * (1 - Math.exp(-(fl + 0.6) / 0.3)), smooth((u + 16) / 4));
        // far out: open sea 30 to 35 m deep, and now and then a patch reef rising to 5 m
        const far = smooth((s - 170) / 120);
        if (far > 0) {
          const deep = -31.5 - 3 * fbm(n3, x * 0.004, z * 0.004, 2), pk = patchK(x, z);
          const ptop = -4.5 - 3 * (0.5 + 0.5 * n5(x * 0.03, z * 0.03)) + 0.8 * n6(x * 0.2, z * 0.2);
          fl = lerp(fl, lerp(deep, ptop, pk), far);
        }
        if (s > 4) return fl;
        // the island: a gentle white beach all round, low sandy ground with little dunes inland
        const inl = Math.max(0, -s);
        let land = 0.28 + inl * 0.07 + 0.9 * smooth((inl - 9) / 14) * (0.6 + 0.4 * fbm(n1, x * 0.05, z * 0.05, 2));
        land += 0.3 * n2(x * 0.13, z * 0.13) * smooth((inl - 3) / 6);
        return lerp(land, fl, smooth((s + 2) / 6));
      }
      // what covers the sea floor (0..1): seagrass meadows in the lagoon, reef rock from the back reef down the wall
      // (sand in the grooves and the channels), patch reefs far out
      const bedK = (x, z, h, g) => (h > -0.55 || g.u > -12 || g.s < 5 ? 0 : smooth((fbm(n6, x * 0.03 + 3, z * 0.03, 3) + 0.02) / 0.18) * (1 - smooth((g.u + 16) / 4)) * smooth((g.s - 5) / 6));
      const reefK = (x, z, h, g) => {
        if (h > -0.2) return 0;
        let k = smooth((g.u + 12) / 5) * (1 - smooth((g.u - 24) / 8)) * (1 - g.ch);
        if (g.u > 2) k *= 1 - 0.7 * smooth((-groove(x, z, g) - 0.2) / 0.5) * (1 - smooth((g.u - 16) / 6));
        const far = smooth((g.s - 170) / 120);
        if (far > 0) k = Math.max(k, far * smooth((h + 15) / 5) * smooth((patchK(x, z) - 0.3) / 0.4));
        return clamp(k * (0.75 + 0.5 * n4(x * 0.09, z * 0.09)), 0, 1);
      };
      // where on the reef a spot is, for the reef's fish and turtles: 0 land, 1 lagoon sand, 2 seagrass, 3 back reef and
      // crest, 4 the fore reef's spurs, 5 the wall, 6 the deep sand, 7 a patch reef
      function zone(x, z) {
        const h = H(x, z); if (h > -0.5) return 0;
        const g = geo(x, z), u = g.u;
        if (g.s > 200 && reefK(x, z, h, g) > 0.4) return 7;
        if (u < -12) return bedK(x, z, h, g) > 0.4 ? 2 : 1;
        if (g.ch > 0.6) return 1;
        if (u < 3) return 3;
        if (u < 13) return 4;
        if (u < 28) return 5;
        return 6;
      }
      const SPAWN = [ISL.x + 3, ISL.z + shoreR(Math.PI / 2) - 7];
      const SEA = [ISL.x + 12, ISL.z + shoreR(Math.PI / 2) + crestS(Math.PI / 2) + 19];
      // where the new sea foods turn up (once they exist): seagrass in the meadows, shrimp and crabs on the reef, clams
      // on the sand
      const FOOD_AT = {
        seagrass: (x, z, h, g) => bedK(x, z, h, g) > 0.3,
        shrimp: (x, z, h, g) => reefK(x, z, h, g) > 0.3 && h > -18,
        crab: (x, z, h, g) => (reefK(x, z, h, g) > 0.3 || g.u < -12) && h > -10,
        clam: (x, z, h, g) => reefK(x, z, h, g) < 0.2 && bedK(x, z, h, g) < 0.3 && h > -20,
      };
      const out = (x, z) => -Math.atan2(z - ISL.z, x - ISL.x);   // a prop's rotation that turns its +x out to sea
      // which tiles a rule can put things in: those reaching the reef's ring (d0..d1 m from the island's middle)
      const ringTile = (d0, d1) => (x0, z0, sz) => { const cx = clamp(ISL.x, x0, x0 + sz), cz = clamp(ISL.z, z0, z0 + sz), fx = Math.max(Math.abs(x0 - ISL.x), Math.abs(x0 + sz - ISL.x)), fz = Math.max(Math.abs(z0 - ISL.z), Math.abs(z0 + sz - ISL.z)); return Math.hypot(cx - ISL.x, cz - ISL.z) < d1 && Math.hypot(fx, fz) > d0; };
      const underBand = (lo, hi) => (x, z) => { const u = geo(x, z).u; return u > lo && u < hi; };
      return {
        name: 'Coral Reef', blurb: 'A warm blue sea with a sandy island, palm trees, coral reefs and lots of colorful fish. Sea turtles swim here.',
        spawn: SPAWN, sea: true, seaSpawn: SEA,
        // clear turquoise over the sand, deep blue past the reef (water.depth: the water's own look by how deep it is,
        // 35_envkit), and under the water bright and clear
        H, fog: [90, 380], people: 0, ripple: 1,
        water: { color: 0x1f8fa8, deep: 0x0a3f78, under: 0x2f9cba, underDeep: 0x0b4f88, clarity: 1.15, light: 0xc4e8e8, bright: 0.62,
          depth: { at: H, x0: -300, z0: -310, size: 600, n: 160, shallow: 0x24bab4, mid: 0x1092b0 } },
        sky: { dayZ: 0x2b78d2, dayH: 0xc2e2f0 },
        grassH: [0.22, 0.42], grassTint: [0.19, 0.27, 0.5, 0.85], flowerColors: [0xffffff, 0xd88ac8],
        surface(x, z, h) {
          if (h > -0.25) { const veg = smooth((-geo(x, z).s - 8) / 6); return [veg * 0.45, 1 - veg * 0.45, 0, 0]; }
          const g = geo(x, z), bed = bedK(x, z, h, g), rk = reefK(x, z, h, g);
          return [bed * 0.7, Math.max(0, 1 - bed * 0.7 - rk * 0.45), 0, rk * 0.45];
        },
        paint(o, x, z, h) {
          const g = geo(x, z);
          if (h > -0.25) {
            // white coral sand, damp and darker at the water's edge; sandy soil and scrub in the island's middle
            o.copy(c.sand); mix(o, c.dry, (n2(x * 0.08, z * 0.08) * 0.5 + 0.5) * 0.45);
            mix(o, c.wet, smooth((0.38 - h) / 0.45) * 0.65);
            const veg = smooth((-g.s - 8) / 6);
            if (veg > 0) { mix(o, c.duff, veg * 0.5 * (0.6 + 0.4 * n3(x * 0.1, z * 0.1))); mix(o, c.scrub, veg * 0.4 * smooth(n4(x * 0.06, z * 0.06) + 0.3)); }
            return;
          }
          // under the water: pale sand, seagrass meadows, reef rock with algae and rubble, paler sand far down
          o.copy(c.lagoon); mix(o, c.rubble, (n2(x * 0.05, z * 0.05) * 0.5 + 0.5) * 0.3);
          const bed = bedK(x, z, h, g);
          if (bed > 0) { mix(o, c.bed, bed * 0.85); mix(o, c.bedDk, bed * 0.45 * (n2(x * 0.3, z * 0.3) * 0.5 + 0.5)); }
          const rk = reefK(x, z, h, g);
          if (rk > 0) {
            mix(o, c.reef, rk); mix(o, c.reefDk, rk * 0.45 * (n5(x * 0.25, z * 0.25) * 0.5 + 0.5));
            // living reef rock (round 18 cover pass): olive brown turf algae and pink and mauve coralline algae in patches
            mix(o, c.turf, rk * 0.75 * smooth((n7(x * 0.11, z * 0.11) + 0.05) / 0.35));
            mix(o, c.coral1, rk * 0.65 * smooth((n3(x * 0.17 + 5, z * 0.17) - 0.05) / 0.3));
            mix(o, c.coral2, rk * 0.45 * smooth((n1(x * 0.23, z * 0.23 + 7) - 0.15) / 0.3));
            // (darker the shallower it is, where the light is strongest, so the rock never reads as bare pale stone)
            o.multiplyScalar(1 - rk * 0.45 * (1 - smooth((-h - 1) / 6)));
          }
          mix(o, c.deep, smooth((-h - 16) / 10) * (1 - rk));
        },
        grassAt(x, z, h) {
          if (h > 0.4) return 0.55 * smooth((-geo(x, z).s - 9) / 5) * smooth(n4(x * 0.06, z * 0.06) + 0.45);
          if (h < -0.6) return bedK(x, z, h, geo(x, z)) * 0.9;
          return 0;
        },
        flowersAt(x, z, h) { return h < 0.8 ? 0 : 0.06 * smooth((-geo(x, z).s - 10) / 5); },
        foodPoint(type, cx, cz, r0, r1) {
          const want = FOOD_AT[type]; if (!want) return undefined;
          for (let k = 0; k < 14; k++) {
            const a = Math.random() * TAU, d = r0 + (r1 - r0) * Math.sqrt(Math.random()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, h = H(x, z);
            if (h > WATER - 0.5 || !want(x, z, h, geo(x, z))) continue;
            return { x, z, h, y: type === 'shrimp' ? Math.min(WATER - 0.3, h + 0.2 + Math.random() * 0.5) : h };   // (h: the floor, see w.foodPoint)
          }
          return null;
        },
        build(w) {
          // coconut palms round the shore, leaning out over the water (their lean is along their +x), and a few inland
          w.scatter({ type: 'reefpalm', variants: [0, 1, 2], n: 18, sample: (r, k) => { const a = (k / 18) * TAU + (r() - 0.5) * 0.25, d = shoreR(a) - 4 - r() * 5; return [ISL.x + Math.cos(a) * d, ISL.z + Math.sin(a) * d]; },
            face: (x, z, rot) => out(x, z) + (rot - Math.PI) * 0.12, gap: 3.5, minH: 0.35, scale: [0.85, 1.15], tries: 22, test: (x, z) => Math.hypot(x - SPAWN[0], z - SPAWN[1]) > 4.5 });
          w.scatter({ type: 'reefpalm', variants: [1, 2], n: 7, sample: (r) => { const a = r() * TAU, d = Math.sqrt(r()) * ISL.r * 0.55; return [ISL.x + Math.cos(a) * d, ISL.z + Math.sin(a) * d]; },
            face: (x, z, rot) => out(x, z) + (rot - Math.PI) * 0.6, gap: 5, minH: 1, scale: [0.8, 1.05], tries: 30 });
          // a few dark beach rocks by the water
          w.scatter({ type: 'rock', variants: [0, 1, 2], n: 6, sample: (r) => { const a = r() * TAU, d = shoreR(a) - 1 - r() * 3; return [ISL.x + Math.cos(a) * d, ISL.z + Math.sin(a) * d]; }, gap: 6, minH: -0.4, maxH: 0.9, scale: [0.6, 1.5], tries: 30,
            test: (x, z) => Math.hypot(x - SPAWN[0], z - SPAWN[1]) > 8 });
          // the reef's fish, sea turtles and anemones with clownfish, made around you as you go (39_reef)
          w.life = Env.reef ? Env.reef.life(w, zone) : null;
        },
        rules: [
          // the island
          { type: 'beachgrass', variants: [0, 1], per: 40, minH: 0.45, gap: 1.2, test: (x, z) => geo(x, z).s < -6, scale: [0.7, 1.3] },
          // the lagoon: coral heads, staghorn thickets, giant clams, starfish and urchins on the sand
          { type: 'bommie', variants: [0, 1], per: 4, minH: -4, maxH: -1.9, gap: 9, test: (x, z) => { const g = geo(x, z); return g.u < -15 && g.s > 9; }, scale: [0.8, 1.3], tries: 4 },
          { type: 'staghorn', variants: [0, 1], per: 10, minH: -6, maxH: -1.3, gap: 3, mask: (x, z) => smooth((n5(x * 0.05 + 9, z * 0.05) + 0.1) / 0.3), test: underBand(-22, 6), scale: [0.8, 1.25], tries: 4 },
          { type: 'giantclam', per: 3, minH: -5, maxH: -0.7, gap: 6, test: underBand(-26, 6), scale: [0.8, 1.2], tries: 4 },
          { type: 'starfish', variants: [0, 1], per: 7, minH: -6, maxH: -0.6, gap: 4, test: (x, z, h) => { const g = geo(x, z); return reefK(x, z, h, g) < 0.2 && bedK(x, z, h, g) < 0.3; }, scale: [0.8, 1.3], tries: 3 },
          { type: 'diadema', per: 6, minH: -8, maxH: -0.8, gap: 3, test: underBand(-16, 10), scale: [0.8, 1.2], tries: 3 },
          // the crest, the spurs and the wall, thick with coral
          { type: 'crestcoral', variants: [0, 1], per: 280, minH: -3.5, maxH: -0.85, gap: 1.6, tile: ringTile(50, 130), test: (x, z, h) => { const g = geo(x, z); return g.u > -11 && g.u < 5 && g.ch < 0.3 && reefK(x, z, h, g) > 0.2; }, scale: [0.8, 1.2], tries: 5 },
          { type: 'slopecoral', variants: [0, 1, 2], per: 280, minH: -11, maxH: -1.2, gap: 1.8, tile: ringTile(55, 140), test: (x, z, h) => { const g = geo(x, z); return g.u > 1 && g.u < 18 && reefK(x, z, h, g) > 0.2; }, scale: [0.9, 1.4], tries: 5 },
          { type: 'wallcoral', variants: [0, 1], per: 320, minH: -27, maxH: -3.5, gap: 1.8, tile: ringTile(60, 150), test: (x, z, h) => { const g = geo(x, z); return g.u > 10 && g.u < 31 && reefK(x, z, h, g) > 0.1; }, scale: [1.0, 1.6], tries: 5 },
          // small corals, algae and rubble between the big ones
          { type: 'reefbits', variants: [0, 1, 2], per: 650, minH: -26, maxH: -0.6, gap: 0.85, tile: ringTile(45, 150), test: (x, z, h) => { const g = geo(x, z); return g.u > -13 && g.u < 31 && reefK(x, z, h, g) > 0.12; }, scale: [0.8, 1.3], tries: 3 },
          { type: 'barrelsponge', per: 5, minH: -32, maxH: -10, gap: 6, tile: ringTile(60, 190), test: underBand(16, 60), scale: [0.8, 1.4], tries: 3 },
          // far out: the patch reefs
          { type: 'slopecoral', variants: [0, 1, 2], per: 40, minH: -12, maxH: -2, gap: 3, tile: ringTile(180, 1e9), test: (x, z, h) => geo(x, z).s > 200 && reefK(x, z, h, Q) > 0.3, scale: [0.9, 1.4], tries: 6 },
          { type: 'wallcoral', variants: [0, 1], per: 20, minH: -26, maxH: -5, gap: 3.2, tile: ringTile(180, 1e9), test: (x, z, h) => geo(x, z).s > 200 && reefK(x, z, h, Q) > 0.2, scale: [0.9, 1.4], tries: 5 },
          { type: 'reefbits', variants: [0, 1, 2], per: 50, minH: -14, maxH: -2, gap: 1.8, tile: ringTile(180, 1e9), test: (x, z, h) => geo(x, z).s > 200 && reefK(x, z, h, Q) > 0.2, scale: [0.8, 1.3], tries: 3 },
          { type: 'barrelsponge', per: 2, minH: -34, maxH: -12, gap: 8, tile: ringTile(180, 1e9), test: (x, z) => geo(x, z).s > 200, scale: [0.8, 1.3], tries: 3 },
        ],
        landmarks: { none: 1 },
        wildlife: [
          // a flock of dodos on the island (their real home was a tropical island)
          ...SP7([{ sp: 'dodo', n: 4, kids: 1, home: [ISL.x - 4, ISL.z - 4], range: 16 }]),
          // round 20: brown pelicans resting on the beach and swimming in the lagoon (now and then they take off and
          // glide along the shore: SPECIES soars)
          ...SP7([{ sp: 'pelican', n: 3, kids: 1, home: [ISL.x + 6, ISL.z + 30], range: 9 }, { sp: 'pelican', n: 3, home: [ISL.x - 18, ISL.z + 52], range: 18, water: true }]),
          // round 20: herring gulls along the beach
          ...SP7([{ sp: 'gull', n: 5, kids: 1, home: [ISL.x + 6, ISL.z + 27], range: 12 }]),
          // bottlenose dolphin pods off the reef and by the south east channel (once the dolphin exists)
          ...(SPECIES.dolphin ? SP7([{ sp: 'dolphin', n: 4, kids: 1, home: [SEA[0] + 10, SEA[1] + 15], range: 55, water: true, depth: [2, 16] }, { sp: 'dolphin', n: 3, kids: 1, home: [ISL.x - 95, ISL.z - 90], range: 60, water: true, depth: [2, 20] }]) : []),
        ],
        ambient: SPECIES.dolphin ? SP7([{ sp: 'dolphin', w: 3, water: true, kids: 1 }]) : null,
        // fish at every depth, as in the Arctic Ocean; the new sea foods where they live (once they exist); fruit, seeds
        // and bugs on the island
        foods: Object.assign({ fish: 6, smallfish: 5, berries: 1, seeds: 1, bugs: 1 }, ...[['seagrass', 3], ['shrimp', 3], ['crab', 2], ['clam', 2]].filter(([f]) => FOODS[f]).map(([f, k]) => ({ [f]: k }))),
        walk: [],
        // (for tests: the shapes behind the world)
        _dbg: { geo, zone, bedK, reefK, patchK, ISL, shoreR, crestS, SEA },
      };
    },
  };
  const SEEDS = { land: 11, forest: 23, swamp: 37, jungle: 41, meadow: 53, sky: 67, snow: 79, savanna: 97, arctic: 113, reef: 131 };   // (round 18: reef)
  const META = {}; for (const id of WORLD_ORDER) { const d = DEFS[id](SEEDS[id]); META[id] = { name: d.name, blurb: d.blurb, needsFly: !!d.needsFly, sea: !!d.sea }; }   // (round 14: sea, a world where sea animals live)
  const HOUSE_COLORS = ['white', 'yellow', 'blue', 'brick', 'gray'];
  const SHOP_NAMES = { general: 'general store', bakery: 'bakery', cafe: 'cafe', post: 'post office', library: 'library', icecream: 'ice cream shop', diner: 'diner', hardware: 'hardware store', flower: 'flower shop', toy: 'toy store', pet: 'pet store', books: 'bookstore', vet: 'vet', grocery: 'grocery store', clothes: 'clothes store',
    pizza: 'pizza place', pharmacy: 'pharmacy', music: 'music store', shoes: 'shoe store', barber: 'barber shop', deli: 'deli' };
  const BUILT = { farm: 1, giant: 1, orchard: 1 };   // landmarks that place things (lakes and ponds only shape the ground)

  /* ---- shared textures ---- */
  let detailTex = null;
  function getDetail() {
    if (detailTex) return detailTex;
    const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const x = cv.getContext('2d'), img = x.createImageData(N, N), r = rng(5), n = makeNoise(9);
    for (let i = 0; i < N * N; i++) {
      const px = i % N, py = (i / N) | 0;
      let v = 0.9 + 0.09 * fbm(n, px / 40, py / 40, 3) + 0.07 * n(px / 7, py / 7) + (r() - 0.5) * 0.16;
      if (r() < 0.04) v -= 0.12; else if (r() < 0.03) v += 0.08;
      const k = (v * 255) | 0; img.data[i * 4] = k; img.data[i * 4 + 1] = k; img.data[i * 4 + 2] = Math.min(255, k + 2); img.data[i * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    detailTex = new THREE.CanvasTexture(cv);
    detailTex.wrapS = detailTex.wrapT = THREE.MirroredRepeatWrapping;
    detailTex.anisotropy = 4;
    return detailTex;
  }

  /* ---- round 11: realistic ground ----
     The painted vertex colors (2 m apart) stay the world's colors; the ground shader adds the close-up detail of
     what each spot is made of. Four detail pictures are drawn once when the game loads (no bytes in the page):
     grass seen from above, soil (pebbles, clods, fine grit), rock (grain, cracks, lichen) and snow (soft drifts
     and sparkle). They average out to gray 0.5, so they only add detail around the painted color. The shader tells
     grass from soil, rock and snow by the painted color and by how steep the ground is, samples each picture by
     world position (grass at two scales and rock from the side on slopes, so nothing repeats visibly), and adds a
     slow patchiness on top. */
  let groundTex = null;
  function makeGroundTex() {
    if (groundTex) return groundTex;
    const N = 512, r = rng(4242);
    const canvas = () => { const cv = document.createElement('canvas'); cv.width = cv.height = N; return cv; };
    const tex = (cv, rep = true) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    };
    const rgb = (a, b, c, al = 1) => `rgba(${Math.round(clamp(a, 0, 1) * 255)},${Math.round(clamp(b, 0, 1) * 255)},${Math.round(clamp(c, 0, 1) * 255)},${al})`;
    // draw at a spot and at its wrapped copies, so the picture tiles without seams
    const wrapped = (x, y, m, fn) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const X = x + ox, Y = y + oy; if (X > -m && X < N + m && Y > -m && Y < N + m) fn(X, Y); } };
    // a soft noise layer: blotches of lighter and darker
    const blotches = (c, n, r0, r1, a0, a1, col) => {
      for (let i = 0; i < n; i++) {
        const x = r() * N, y = r() * N, rr = r0 + r() * (r1 - r0), v = col(r());
        wrapped(x, y, rr, (X, Y) => {
          const g = c.createRadialGradient(X, Y, 0, X, Y, rr);
          g.addColorStop(0, v.replace(/[\d.]+\)$/, `${a0 + r() * (a1 - a0)})`)); g.addColorStop(1, v.replace(/[\d.]+\)$/, '0)'));
          c.fillStyle = g; c.fillRect(X - rr, Y - rr, rr * 2, rr * 2);
        });
      }
    };
    // grass from above: thousands of short blades, mostly mid green-gray around 0.5, some lighter and yellower
    // (dry tips), some darker (shade between them) and bits of soil showing through
    const grass = canvas(); {
      const c = grass.getContext('2d');
      c.fillStyle = rgb(0.42, 0.44, 0.40); c.fillRect(0, 0, N, N);
      blotches(c, 70, 20, 70, 0.15, 0.35, (t) => (t < 0.5 ? rgb(0.30, 0.31, 0.29, 1) : rgb(0.56, 0.56, 0.48, 1)));
      for (let i = 0; i < 260; i++) { const x = r() * N, y = r() * N; c.fillStyle = rgb(0.36, 0.32, 0.27, 0.8); wrapped(x, y, 4, (X, Y) => { c.beginPath(); c.ellipse(X, Y, 1 + r() * 2.5, 1 + r() * 2, r() * 3, 0, TAU); c.fill(); }); }
      c.lineCap = 'round';
      for (let i = 0; i < 26000; i++) {
        const x = r() * N, y = r() * N, a = r() * TAU, l = 3 + r() * 9, t = r();
        const v = t < 0.15 ? 0.30 + r() * 0.06 : t < 0.8 ? 0.44 + r() * 0.12 : 0.58 + r() * 0.1;
        const dry = r() < 0.12 ? 0.08 : 0;
        c.strokeStyle = rgb(v + dry, v + dry * 0.8, v - 0.04 - dry * 0.6, 0.85); c.lineWidth = 0.8 + r() * 1.1;
        wrapped(x, y, 12, (X, Y) => { c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + Math.cos(a + 0.4) * l * 0.5, Y + Math.sin(a + 0.4) * l * 0.5, X + Math.cos(a) * l, Y + Math.sin(a) * l); c.stroke(); });
      }
      // little clover and weed leaves here and there
      for (let i = 0; i < 160; i++) {
        const x = r() * N, y = r() * N, v = 0.5 + r() * 0.12;
        wrapped(x, y, 8, (X, Y) => { for (let k = 0; k < 3; k++) { const a = r() * 0.4 + k * 2.1; c.fillStyle = rgb(v - 0.04, v + 0.03, v - 0.08, 0.9); c.beginPath(); c.ellipse(X + Math.cos(a) * 2.6, Y + Math.sin(a) * 2.6, 2.4, 1.8, a, 0, TAU); c.fill(); } });
      }
    }
    // soil: fine grit, clods with a lit top and a shadow below, pebbles, a few twigs
    const soil = canvas(); {
      const c = soil.getContext('2d');
      c.fillStyle = rgb(0.48, 0.47, 0.46); c.fillRect(0, 0, N, N);
      blotches(c, 60, 25, 90, 0.2, 0.4, (t) => (t < 0.5 ? rgb(0.36, 0.35, 0.34, 1) : rgb(0.6, 0.58, 0.55, 1)));
      for (let i = 0; i < 30000; i++) { const x = r() * N, y = r() * N, v = 0.3 + r() * 0.4; c.fillStyle = rgb(v, v * 0.98, v * 0.95, 0.5); c.fillRect(x, y, 1 + r() * 1.5, 1 + r() * 1.5); }
      const lump = (n, s0, s1, vary) => {
        for (let i = 0; i < n; i++) {
          const x = r() * N, y = r() * N, rx = s0 + r() * (s1 - s0), ry = rx * (0.6 + r() * 0.4), a = r() * Math.PI, v = 0.42 + r() * vary;
          wrapped(x, y, rx * 2, (X, Y) => {
            c.fillStyle = rgb(0.2, 0.19, 0.18, 0.45); c.beginPath(); c.ellipse(X + rx * 0.25, Y + rx * 0.3, rx, ry, a, 0, TAU); c.fill();
            const g = c.createRadialGradient(X - rx * 0.3, Y - ry * 0.35, 0, X, Y, rx * 1.1);
            g.addColorStop(0, rgb(v + 0.2, v + 0.19, v + 0.17)); g.addColorStop(1, rgb(v - 0.06, v - 0.07, v - 0.08));
            c.fillStyle = g; c.beginPath(); c.ellipse(X, Y, rx, ry, a, 0, TAU); c.fill();
          });
        }
      };
      lump(500, 2, 5, 0.15); lump(90, 5, 10, 0.2);
      c.lineCap = 'round';
      for (let i = 0; i < 40; i++) { const x = r() * N, y = r() * N, a = r() * TAU, l = 10 + r() * 22; c.strokeStyle = rgb(0.34, 0.3, 0.26, 0.8); c.lineWidth = 1.2 + r(); wrapped(x, y, 30, (X, Y) => { c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); c.stroke(); }); }
    }
    // rock: mottled grain, darker cracks with a lit edge, pale and yellow lichen spots
    const rock = canvas(); {
      const c = rock.getContext('2d');
      c.fillStyle = rgb(0.5, 0.5, 0.5); c.fillRect(0, 0, N, N);
      blotches(c, 90, 15, 80, 0.25, 0.5, (t) => (t < 0.5 ? rgb(0.36, 0.36, 0.37, 1) : rgb(0.64, 0.63, 0.61, 1)));
      for (let i = 0; i < 40000; i++) { const x = r() * N, y = r() * N, v = 0.32 + r() * 0.36; c.fillStyle = rgb(v, v, v * 1.01, 0.45); c.fillRect(x, y, 1.5, 1.5); }
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (let i = 0; i < 34; i++) {
        let x = r() * N, y = r() * N, a = r() * TAU; const pts = [[x, y]];
        for (let k = 0; k < 10; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * (8 + r() * 14); y += Math.sin(a) * (8 + r() * 14); pts.push([x, y]); }
        const w0 = 1 + r() * 2;
        wrapped(pts[0][0], pts[0][1], 200, (X, Y) => {
          const dx = X - pts[0][0], dy = Y - pts[0][1];
          for (const [col, wd, o] of [[rgb(0.66, 0.66, 0.65, 0.6), w0 + 1, -1], [rgb(0.16, 0.16, 0.17, 0.9), w0, 0]]) {
            c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); c.moveTo(pts[0][0] + dx + o, pts[0][1] + dy + o);
            for (const [px, py] of pts) c.lineTo(px + dx + o, py + dy + o); c.stroke();
          }
        });
      }
      for (let i = 0; i < 70; i++) {
        const x = r() * N, y = r() * N, rr = 3 + r() * 10, yel = r() < 0.4;
        wrapped(x, y, rr * 2, (X, Y) => { for (let k = 0; k < 6; k++) { c.fillStyle = yel ? rgb(0.62, 0.6, 0.42, 0.5) : rgb(0.66, 0.68, 0.64, 0.5); c.beginPath(); c.arc(X + (r() - 0.5) * rr, Y + (r() - 0.5) * rr, rr * (0.3 + r() * 0.4), 0, TAU); c.fill(); } });
      }
    }
    // snow: almost even, soft wind ridges and tiny sparkles
    const snow = canvas(); {
      const c = snow.getContext('2d');
      c.fillStyle = rgb(0.5, 0.5, 0.5); c.fillRect(0, 0, N, N);
      blotches(c, 50, 40, 140, 0.2, 0.45, (t) => (t < 0.5 ? rgb(0.44, 0.45, 0.48, 1) : rgb(0.54, 0.54, 0.53, 1)));
      for (let i = 0; i < 26; i++) {
        const y0 = r() * N, amp = 6 + r() * 14, ph = r() * TAU, f = (1 + ((r() * 3) | 0)) * TAU / N;
        c.strokeStyle = rgb(0.43, 0.44, 0.48, 0.35); c.lineWidth = 3 + r() * 4;
        for (const oy of [-N, 0, N]) { c.beginPath(); for (let x = 0; x <= N; x += 8) { const y = y0 + oy + Math.sin(x * f + ph) * amp; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      }
      for (let i = 0; i < 3000; i++) { c.fillStyle = rgb(0.62, 0.62, 0.64, 0.8); c.fillRect(r() * N, r() * N, 1, 1); }
    }
    // patchiness over tens of meters (the shader reads it slowly): drier and greener, lighter and darker patches
    const macro = document.createElement('canvas'); macro.width = macro.height = 256; {
      const c = macro.getContext('2d'), n = makeNoise(77), img = c.createImageData(256, 256);
      for (let i = 0; i < 256 * 256; i++) {
        const x = i % 256, y = (i / 256) | 0;
        // periodic noise (wraps at 256) from four corners blended
        const f = (u, v) => fbm(n, u / 48, v / 48, 4);
        const ux = x / 256, uy = y / 256;
        const v = f(x, y) * (1 - ux) * (1 - uy) + f(x - 256, y) * ux * (1 - uy) + f(x, y - 256) * (1 - ux) * uy + f(x - 256, y - 256) * ux * uy;
        const w2 = fbm(n, x / 23 + 50, y / 23, 2);
        img.data[i * 4] = clamp(128 + v * 170, 0, 255); img.data[i * 4 + 1] = clamp(128 + w2 * 170, 0, 255); img.data[i * 4 + 2] = 128; img.data[i * 4 + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    }
    groundTex = { grass: tex(grass), soil: tex(soil), rock: tex(rock), snow: tex(snow), macro: tex(macro) };
    return groundTex;
  }
  // what the ground is made of at a spot, as weights (grass, soil, rock, snow) written into out at k: the world's own
  // surface(x, z, h) when it has one (the savanna's golden grass is not green), else guessed from the painted color
  function surfaceOf(d, col, x, z, h, out, k) {
    let g, s, r, n;
    if (d && d.surface) [g, s, r, n] = d.surface(x, z, h, col);
    else {
      const lum = 0.299 * col.r + 0.587 * col.g + 0.114 * col.b, mx = Math.max(col.r, col.g, col.b), mn = Math.min(col.r, col.g, col.b);
      const sat = (mx - mn) / Math.max(mx, 1e-4), st = (a, b, v) => smooth((v - a) / (b - a));
      n = st(0.42, 0.62, lum) * (1 - st(0.12, 0.3, sat));
      g = st(-0.005, 0.05, col.g - Math.max(col.r, col.b) * 0.95) * (1 - n);
      r = (1 - st(0.08, 0.2, sat)) * (1 - n) * (1 - g);
      s = Math.max(0, 1 - g - r - n);
    }
    const t = Math.max(1e-3, g + s + r + n);
    out[k] = g / t; out[k + 1] = s / t; out[k + 2] = r / t; out[k + 3] = n / t;
  }
  function groundMaterial(def) {
    const T = makeGroundTex();
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { tGrass: { value: T.grass }, tSoil: { value: T.soil }, tRock: { value: T.rock }, tSnow: { value: T.snow }, tMacro: { value: T.macro } });
      sh.uniforms.uCaust = Env.underwater ? Env.underwater.caust : { value: 0 }; sh.uniforms.uCaustT = Env.waterUniforms.time;   // (round 14)
      sh.uniforms.uRipple = { value: (def && def.ripple) || 0 };   // (round 18: rippled sand under the water, the Coral Reef's)
      sh.vertexShader = 'attribute vec4 surf;\nvarying vec3 vGW;\nvarying vec3 vGN;\nvarying vec4 vSurf;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN = normalize(mat3(modelMatrix) * objectNormal); vSurf = surf;`);
      sh.fragmentShader = 'varying vec3 vGW;\nvarying vec3 vGN;\nvarying vec4 vSurf;\nuniform sampler2D tGrass, tSoil, tRock, tSnow, tMacro;\nuniform float uCaust, uCaustT, uRipple;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
        vec3 vc = vColor;
        vec3 gn = normalize(vGN);
        // steep ground shows rock whatever it is painted
        float steep = 1.0 - smoothstep(0.6, 0.82, gn.y);
        vec4 wt = vSurf * (1.0 - steep) + vec4(0.0, 0.0, steep * (1.0 - vSurf.w * 0.6), steep * vSurf.w * 0.6);
        wt /= max(1e-3, wt.x + wt.y + wt.z + wt.w);
        float leafy = smoothstep(-0.005, 0.05, vc.g - max(vc.r, vc.b) * 0.95);
        vec2 p = vGW.xz;
        vec3 dG = mix(texture2D(tGrass, p / 1.7).rgb, texture2D(tGrass, mat2(0.8, -0.6, 0.6, 0.8) * p / 6.3).rgb, 0.4);
        vec3 dS = mix(texture2D(tSoil, p / 2.1).rgb, texture2D(tSoil, mat2(0.6, 0.8, -0.8, 0.6) * p / 7.7).rgb, 0.3);
        vec3 an = abs(gn); an = an * an; an /= (an.x + an.y + an.z);
        vec3 dR = texture2D(tRock, vGW.zy / 3.1).rgb * an.x + texture2D(tRock, p / 3.1).rgb * an.y + texture2D(tRock, vGW.xy / 3.1).rgb * an.z;
        vec3 dN = texture2D(tSnow, p / 5.0).rgb;
        // the grass detail a bit stronger (blades, shade between them, bare bits) than the others
        vec3 det = ((dG - 0.5) * 1.5 * wt.x + (dS - 0.5) * wt.y + (dR - 0.5) * wt.z + (dN - 0.5) * wt.w) * 2.0 + 1.0;
        vec2 mc = texture2D(tMacro, p / 90.0).rg - 0.5;
        // patches: lighter or darker everywhere, drier (yellower) or lusher only on grass
        vec3 patchy = vec3(1.0 + mc.x * 0.3) * mix(vec3(1.0), vec3(1.0 + mc.y * 0.4, 1.0 + mc.y * 0.12, 1.0 - mc.y * 0.3), wt.x * leafy);
        // real grass is deeper and less yellow than the painted colors read under the bright sun
        // (green grass only: golden savanna grass keeps its color)
        // round 19: and less saturated: a real field is an olive, gray-green mid tone, not a bright lime
        float gl = wt.x * leafy;
        vec3 grade = mix(vec3(0.86), vec3(0.47, 0.5, 0.46), gl);
        // round 19: patches a few meters across on green grass: drier straw-colored grass, darker lush grass,
        // bluish clover, and here and there a worn spot where the soil shows through
        vec2 mm = texture2D(tMacro, p / 19.0 + 0.37).rg - 0.5;
        float dryK = smoothstep(0.08, 0.36, mc.y * 0.8 + mm.x) * gl;
        float lushK = smoothstep(0.04, 0.3, -mm.x * 0.8 - mc.x * 0.5) * gl;
        float clov = smoothstep(0.27, 0.36, texture2D(tMacro, p / 6.7 + 0.71).g - 0.5 + mm.y * 0.3) * gl * (1.0 - dryK);
        float worn = smoothstep(0.34, 0.44, mm.y + mc.x * 0.4) * gl;
        vec3 nat = mix(vec3(1.0), vec3(1.2, 1.04, 0.72), dryK) * mix(vec3(1.0), vec3(0.78, 0.86, 0.8), lushK) * mix(vec3(1.0), vec3(0.85, 1.0, 1.25), clov);
        vec3 soilC = vec3(0.13, 0.095, 0.065) * ((dS - 0.5) * 2.0 + 1.0);
        diffuseColor.rgb *= mix(vc * grade * det * patchy * nat, soilC, worn * 0.55 * smoothstep(0.38, 0.62, dS.r));
        // round 14: caustics on the ground under the water, only while the camera is under it (uCaust is 0 otherwise)
        if (uCaust > 0.0 && vGW.y < -0.1) {
          vec2 cq = vGW.xz * 0.62;
          vec2 ca = cq + vec2(sin(cq.y * 1.3 + uCaustT * 0.7), cos(cq.x * 1.1 - uCaustT * 0.6)) * 0.6;
          vec2 cb = cq * 1.7 + vec2(cos(cq.y * 0.9 - uCaustT * 0.9), sin(cq.x * 1.4 + uCaustT * 0.8)) * 0.7;
          float c1 = abs(sin(ca.x * 2.1) + sin(ca.y * 2.3)), c2 = abs(sin(cb.x * 1.9) + sin(cb.y * 2.2));
          float cs = pow(max(0.0, 1.0 - c1 * 0.6), 5.0) + pow(max(0.0, 1.0 - c2 * 0.6), 5.0) * 0.6;
          diffuseColor.rgb *= 1.0 + cs * uCaust * 1.6 * exp(vGW.y / 9.0) * smoothstep(-0.1, -0.6, vGW.y);
        }
        // round 18: ripples in the sand under the water (a world with def.ripple: the Coral Reef), across the swell
        if (uRipple > 0.0 && vGW.y < -0.5) {
          vec2 rq = vGW.xz;
          float rw = sin(dot(rq, vec2(0.83, 0.56)) * 11.0 + sin(rq.y * 0.7 + rq.x * 0.31) * 2.2 + sin(rq.x * 2.3 - rq.y * 1.1) * 0.35);
          diffuseColor.rgb *= 1.0 + (smoothstep(-0.3, 0.85, rw) - 0.55) * 0.2 * uRipple * wt.y * smoothstep(-0.5, -1.5, vGW.y);
        }
        // round 18: the sea floor seen from above the clear water (the same worlds): the water takes the reds out first,
        // so white sand a meter or two down looks turquoise and deeper down deep blue
        // (the camera's place from the view matrix: a Lambert material is not given cameraPosition)
        vec3 camW = -vec3(dot(viewMatrix[0].xyz, viewMatrix[3].xyz), dot(viewMatrix[1].xyz, viewMatrix[3].xyz), dot(viewMatrix[2].xyz, viewMatrix[3].xyz));
        if (uRipple > 0.0 && vGW.y < 0.0 && camW.y > 0.02) {
          vec3 vd = normalize(camW - vGW);
          diffuseColor.rgb *= exp(vGW.y * (1.0 + 1.0 / max(0.25, vd.y)) * vec3(0.7, 0.14, 0.08));
        }`);
    };
    return m;
  }

  /* ---- build ---- */
  function build(id) {
    const def = DEFS[id](SEEDS[id]), seed = SEEDS[id];
    const group = new THREE.Group(), out = new THREE.Group();   // out holds everything outdoors; rooms sit beside it
    group.add(out);
    const isl = !!def.islands, H0 = def.H, nW = makeNoise(seed + 77);
    const newOwner = (key) => ({ key, items: new Map(), cols: [], trees: [], spots: [], objs: [], meshes: [] });
    const w = {
      id, def, group, out, grid: new Map(), spots: { apple: [], acorn: [], pinecone: [], berries: [], carrot: [], pumpkin: [], seeds: [], corn: [], lettuce: [], mushroom: [], watermelon: [], banana: [], hay: [], bamboo: [], dates: [], meat: [] },
      placed: new Map(), disposables: [], cover: [], treeGrid: new Map(), houses: [], rooms: [], lanterns: [], blockers: [],
      gates: [], enclosures: [], anims: [], events: [], tiles: new Map(), feats: new Map(), own: null, stat: newOwner('static'), room: null,
      traps: [], fishTraps: [], fair: null, playground: null, school: null,
    };
    const r = rng(seed * 7 + 1);
    const spawn = def.spawn;

    /* landmarks out in the wilds: one per 256 m region at most, decided by the region's own random seed */
    const LM = Object.entries(def.landmarks || { none: 1 }), lmSum = LM.reduce((s, [, v]) => s + v, 0);
    const regions = new Map();
    function region(i, j) {
      const k = (i + 4096) * 8192 + (j + 4096);
      let f = regions.get(k); if (f !== undefined) return f;
      f = null;
      const cx = (i + 0.5) * RS, cz = (j + 0.5) * RS;
      if (!isl && ring(cx, cz) - RS / 2 >= CORE + 30) {
        const rr = rng(hash2(i, j, seed * 31 + 7) * 4294967296);
        let pick = rr() * lmSum, kind = 'none';
        for (const [kk, v] of LM) { pick -= v; if (pick <= 0) { kind = kk; break; } }
        const x = cx + (rr() - 0.5) * RS * 0.45, z = cz + (rr() - 0.5) * RS * 0.45, y = H0(x, z);
        if (kind === 'lake') f = { kind, x, z, r: 26 + rr() * 22, depth: -3 };
        else if (kind === 'pond') f = { kind, x, z, r: 11 + rr() * 8, depth: -1.8 };
        else if (kind === 'farm' && y > 0.9 && y < 9) f = { kind, x, z, rot: Math.floor(rr() * 4) * Math.PI / 2 + (rr() - 0.5) * 0.5, y: Math.max(y, 1.2), hw: 32, hd: 26, variant: (rr() * 5) | 0, animal: rr() };
        else if ((kind === 'giant' || kind === 'orchard') && y > 0.8) f = { kind, x, z, rot: rr() * TAU, hw: 14, hd: 17 };
        if (f) { f.key = 'f' + k; f.reach = f.kind === 'lake' || f.kind === 'pond' ? f.r * 1.25 + 2 : f.kind === 'farm' ? Math.hypot(f.hw, f.hd) + 16 : 22; }
        // the towns, the city and the roads between them keep landmarks away
        if (f && def.reserved && def.reserved(f.x, f.z, f.reach)) f = null;
      }
      regions.set(k, f);
      return f;
    }
    const around = [];
    let aroundKey = null;
    function featsAround(x, z) {
      const i = Math.floor(x / RS), j = Math.floor(z / RS), k = i * 100003 + j;
      if (k === aroundKey) return around;
      aroundKey = k; around.length = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const f = region(i + a, j + b); if (f) around.push(f); }
      return around;
    }
    function Hland(x, z) {
      let h = H0(x, z);
      if (ring(x, z) < CORE + 10) return h;
      for (const f of featsAround(x, z)) {
        if (Math.abs(x - f.x) > f.reach || Math.abs(z - f.z) > f.reach) continue;
        if (f.kind === 'lake' || f.kind === 'pond') h = water(nW, h, x, z, f, f.depth);
        else if (f.kind === 'farm') h = flatRect(h, x, z, { x: f.x, z: f.z, hw: f.hw, hd: f.hd, rot: f.rot, soft: 14 }, f.y);
      }
      return h;
    }
    // is (x, z) taken by a building landmark? (plants stay out)
    function blockedAt(x, z) {
      if (def.busy && def.busy(x, z, 1.5)) return true;
      if (isl || ring(x, z) < CORE + 10) return false;
      for (const f of featsAround(x, z)) {
        if (!BUILT[f.kind] || Math.abs(x - f.x) > f.reach || Math.abs(z - f.z) > f.reach) continue;
        if (f.kind === 'giant' ? Math.hypot(x - f.x, z - f.z) < 12 : inRect(f, x, z, 4)) return true;
      }
      return false;
    }

    /* sky islands: the hand-made ones in the middle plus one more in about a third of the tiles further out */
    const tileIsl = new Map();
    function islandsOf(tx, tz) {
      const k = (tx + 4096) * 8192 + (tz + 4096);
      let L = tileIsl.get(k); if (L) return L;
      L = def.islands.filter((I) => Math.floor(I.x / TILE) === tx && Math.floor(I.z / TILE) === tz);
      if (ring((tx + 0.5) * TILE, (tz + 0.5) * TILE) > CORE + 40) {
        const rr = rng(hash2(tx, tz, seed * 17 + 3) * 4294967296);
        if (rr() < 0.34) L.push({ x: (tx + 0.25 + rr() * 0.5) * TILE, z: (tz + 0.25 + rr() * 0.5) * TILE, r: 10 + rr() * 13, top: -8 + rr() * 30 });
      }
      tileIsl.set(k, L);
      return L;
    }
    function islandAt(x, z) {
      const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const I of islandsOf(tx + a, tz + b)) if (Math.hypot(x - I.x, z - I.z) < I.r) return I;
      return null;
    }
    function Hsky(x, z) { const I = islandAt(x, z); return I ? def.islandH(I, x, z, Math.hypot(x - I.x, z - I.z)) : -1000; }
    w.onIsland = (x, z, pad = 0) => { const I = islandAt(x, z); return !!I && Math.hypot(x - I.x, z - I.z) < I.r - pad; };
    const H = isl ? Hsky : Hland;

    /* rooms (house and barn insides) sit far off the map; everything else asks the terrain */
    w.roomAt = (x, z) => {
      if (x < ROOM_X - 20) return null;
      for (const rm of w.rooms) if (Math.abs(x - rm.ox) < rm.w / 2 + 0.6 && Math.abs(z - rm.oz) < rm.d / 2 + 0.6) return rm;
      return null;
    };
    w.H = (x, z) => (x > ROOM_X - 20 ? (w.roomAt(x, z) ? 0 : -1000) : H(x, z));
    w.ground = w.H;
    // keep a body of radius rad inside the room it is in (the outdoors goes on forever)
    w.clampXZ = (v, rad, room) => {
      if (room) { v.x = clamp(v.x, room.ox - room.w / 2 + rad + 0.15, room.ox + room.w / 2 - rad - 0.15); v.z = clamp(v.z, room.oz - room.d / 2 + rad + 0.15, room.oz + room.d / 2 - rad - 0.15); }
      return v;
    };
    // is this height dry land you can stand on?
    w.dry = (h, margin = 0.2) => (def.water ? h > WATER + margin : h > -100);
    w.isWater = (x, z) => !isl && x < ROOM_X - 20 && H(x, z) < WATER;
    w.normal = (x, z, out2) => { const e = 0.6; out2.set(w.H(x - e, z) - w.H(x + e, z), 2 * e, w.H(x, z - e) - w.H(x, z + e)).normalize(); return out2; };

    /* colliders, kept in an 8 m grid. Optional fields: h (height above c.y0, bodies higher up pass over), wild (only stops wild animals), off */
    const gkey = (cx, cz) => (cx + 1048576) * 2097152 + (cz + 1048576);
    function gridCells(c, fn) {
      const R = c.box ? Math.hypot(c.hw, c.hd) : c.r;
      for (let cx = Math.floor((c.x - R) / 8); cx <= Math.floor((c.x + R) / 8); cx++) for (let cz = Math.floor((c.z - R) / 8); cz <= Math.floor((c.z + R) / 8); cz++) fn(gkey(cx, cz));
    }
    function addCollider(c, owner) {
      if (c.box && c.co === undefined) { c.co = Math.cos(c.rot || 0); c.si = Math.sin(c.rot || 0); }
      gridCells(c, (k) => { let a = w.grid.get(k); if (!a) w.grid.set(k, (a = [])); a.push(c); });
      const o = owner || w.own; if (o) o.cols.push(c);
      return c;
    }
    function removeCollider(c) { gridCells(c, (k) => { const a = w.grid.get(k); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); if (!a.length) w.grid.delete(k); } }); }
    w.addCollider = addCollider; w.removeCollider = removeCollider;
    // a box collider's co/si are cos/sin of its rotation.y (local to world: x' = x*co + z*si, z' = -x*si + z*co)
    /* roofs you can stand on: a collider with a roof shape (see roofY) is solid below its roof and walkable on top */
    const lerpProf = (pr, d) => { if (d <= pr[0][0]) return pr[0][1]; for (let i = 1; i < pr.length; i++) if (d <= pr[i][0]) { const t = (d - pr[i - 1][0]) / ((pr[i][0] - pr[i - 1][0]) || 1); return pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * t; } return pr[pr.length - 1][1]; };
    // roof height above the building's base at a local point: a flat deck (with boxes standing on it), or a pitched roof
    // given as a profile of heights by distance from the ridge (across x or z), optionally hipped
    function roofY(r, lx, lz) {
      if (r.flat !== undefined) {
        let y = r.flat;
        for (const q of r.parts || []) if (Math.abs(lx - q.x) <= q.hw && Math.abs(lz - q.z) <= q.hd) y = Math.max(y, q.y);
        return y;
      }
      const a = r.across === 'z' ? lz - (r.c || 0) : lx - (r.c || 0), o = r.across === 'z' ? lx : lz;
      let y = lerpProf(a >= 0 ? r.pos : (r.neg || r.pos), Math.abs(a));
      if (r.hip != null) y = Math.min(y, lerpProf(r.pos, Math.max(0, Math.abs(o) - r.hip)));
      return y;
    }
    w.roofY = roofY;
    const STEP_UP = 0.45;
    // round 14: sea ice (the Arctic Ocean): def.ice(x, z) is the ice column there ({ top, bot }) or null. Its top is
    // ground for anything at most ICE_STEP below it that is not under it (an animal swimming at the surface climbs out
    // onto a floe; a diver under a floe stays under it). w.ceilAt(x, z, y) is the underside of the ice above height y,
    // or Infinity where there is open water above (at or below y when y is inside the ice).
    const ICE_STEP = 1.8;
    if (def.ice) {
      w.iceAt = (x, z) => (x > ROOM_X - 20 ? null : def.ice(x, z));
      w.ceilAt = (x, z, y) => { const c = x > ROOM_X - 20 ? null : def.ice(x, z); return c && y < c.top ? c.bot : Infinity; };
      w.ICE_STEP = ICE_STEP;
    }
    // the ground under (x, z) for something at height y: the terrain, or a roof it is on (or just above)
    w.groundAt = (x, z, y) => {
      let h = H(x, z);
      if (y === undefined || x > ROOM_X - 20) return h;
      if (def.ice) { const c = def.ice(x, z); if (c && c.top > h && c.top <= y + ICE_STEP && y >= c.bot - 0.3) h = c.top; }
      const a = w.grid.get(gkey(Math.floor(x / 8), Math.floor(z / 8)));
      if (a) for (const c of a) {
        if (!c.roof || c.off) continue;
        const dx = x - c.x, dz = z - c.z, lx = dx * c.co - dz * c.si, lz = dx * c.si + dz * c.co;
        if (Math.abs(lx) > c.hw || Math.abs(lz) > c.hd) continue;
        const t = c.y0 + roofY(c.roof, lx, lz);
        if (t > h && t <= y + STEP_UP) h = t;
      }
      return h;
    };
    w.collide = (pos, rad, y, wild, high, under) => {
      const a = w.grid.get(gkey(Math.floor(pos.x / 8), Math.floor(pos.z / 8)));
      let hit = false;
      if (a) for (const c of a) {
        if (c.off || (c.wild && !wild) || (high && !c.roof)) continue;
        if (c.h && y !== undefined && y > c.y0 + c.h) continue;
        // round 14: a diver under the water (under = the top of its body) passes under anything that starts above it,
        // like a floe or a dock on the water
        if (under !== undefined && c.y0 !== undefined && c.y0 > under) continue;
        if (c.box) {
          const dx = pos.x - c.x, dz = pos.z - c.z, lx = dx * c.co - dz * c.si, lz = dx * c.si + dz * c.co;
          const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd), ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
          // up on the roof: no wall here
          if (c.roof && y !== undefined && y > c.y0 + roofY(c.roof, qx, qz) - STEP_UP) continue;
          if (d < rad) {
            let nx, nz, push;
            if (d > 1e-4) { nx = ex / d; nz = ez / d; push = rad - d; }
            else { const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + rad; } else { nx = 0; nz = Math.sign(lz) || 1; push = pz + rad; } }
            pos.x += (nx * c.co + nz * c.si) * push; pos.z += (-nx * c.si + nz * c.co) * push; hit = true;
          }
        } else {
          const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
          if (d < m) { if (d < 1e-4) { pos.x += m; } else { pos.x += (dx / d) * (m - d); pos.z += (dz / d) * (m - d); } hit = true; }
        }
      }
      return hit;
    };
    /* climbable trees */
    function addTree(t, owner) {
      const k = gkey(Math.floor(t.x / 8), Math.floor(t.z / 8)); let a = w.treeGrid.get(k); if (!a) w.treeGrid.set(k, (a = [])); a.push(t);
      const o = owner || w.own; if (o) o.trees.push(t);
    }
    function removeTree(t) { const k = gkey(Math.floor(t.x / 8), Math.floor(t.z / 8)), a = w.treeGrid.get(k); if (a) { const i = a.indexOf(t); if (i >= 0) a.splice(i, 1); } }
    // nearest climbable tree whose trunk surface is within maxD of (x, z)
    w.treeNear = (x, z, maxD) => {
      let best = null, bd = maxD;
      const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const a = w.treeGrid.get(gkey(cx + i, cz + j)); if (!a) continue;
        for (const t of a) { const d = Math.hypot(x - t.x, z - t.z) - t.r; if (d < bd) { bd = d; best = t; } }
      }
      return best;
    };
    function addSpot(type, s, owner) { const o = owner || w.own; s.own = o ? o.key : null; (w.spots[type] || (w.spots[type] = [])).push(s); if (o) o.spots.push(type); }
    // props that food shows up around: the prop's own spot field, or these older props
    const SPOT_OF = { hay: { type: 'hay', r: 1.4 }, mushroom: { type: 'mushroom', r: 0.9 }, cornstalk: { type: 'corn', r: 0.8 } };
    const propSpot = (type, pr) => pr.spot || SPOT_OF[type] || null;

    /* placement bookkeeping for hand-placed things (keeps big props apart) */
    function gapOK(x, z, gap) {
      const R = Math.ceil(gap / 6);
      const cx = Math.floor(x / 6), cz = Math.floor(z / 6);
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
        const a = w.placed.get(gkey(cx + i, cz + j)); if (!a) continue;
        for (const p of a) if (Math.hypot(p.x - x, p.z - z) < (p.gap + gap) * 0.5) return false;
      }
      return true;
    }
    function markPlaced(x, z, gap) { const k = gkey(Math.floor(x / 6), Math.floor(z / 6)); let a = w.placed.get(k); if (!a) w.placed.set(k, (a = [])); a.push({ x, z, gap }); }

    /* plants and props are stored per owner (the middle, a tile, a landmark) as instance matrices */
    // color: an optional [r, g, b] for the parts that take a tint (parked cars)
    function pushInst(owner, type, variant, x, y, z, rot, s, sy, color) {
      const key = type + ':' + variant;
      let e = owner.items.get(key);
      if (!e) owner.items.set(key, (e = { type, variant, small: !!SMALL[type], mid: !!MID[type], xs: [], zs: [], ms: [], cs: null }));
      dummy.position.set(x, y, z); dummy.rotation.set(0, rot, 0); dummy.scale.set(s, sy || s, s); dummy.updateMatrix();
      if (color && !e.cs) { e.cs = []; for (let i = 0; i < e.xs.length; i++) e.cs.push(1, 1, 1); }
      if (e.cs) { if (color) e.cs.push(color[0], color[1], color[2]); else e.cs.push(1, 1, 1); }
      e.xs.push(x); e.zs.push(z);
      const m = dummy.matrix.elements; for (let i = 0; i < 16; i++) e.ms.push(m[i]);
    }
    function finishOwner(o) { for (const e of o.items.values()) { if (!(e.ms instanceof Float32Array)) e.ms = new Float32Array(e.ms); if (e.cs && !(e.cs instanceof Float32Array)) e.cs = new Float32Array(e.cs); } poolDirty = true; }
    function placeProp(owner, o, type, variant, x, z, h, s, rot) {
      const pr = Env.prop(type, variant);
      // how deep it sits: the rule's sink, else the prop's own (the food kit props set one), else 5 cm
      const y = o.water ? WATER + 0.005 : h - (o.sink !== undefined ? o.sink : pr.sink !== undefined ? pr.sink : 0.05) * s;
      pushInst(owner, type, variant, x, y, z, rot, s);
      if (pr.radius > 0) addCollider({ x, z, r: pr.radius * s }, owner);
      if (pr.climbH > 0) {
        const ox = (pr.climbX || 0) * s, oz = (pr.climbZ || 0) * s, co = Math.cos(rot), si = Math.sin(rot);
        addTree({ x: x + ox * co + oz * si, z: z - ox * si + oz * co, r: Math.max(0.06, (pr.trunkR || 0.2) * s), top: y + pr.climbH * s, base: h, type }, owner);
      }
      if (o.spot) addSpot(o.spot, { x, z, r: o.spotR * s, y: h }, owner);
      else { const ps = propSpot(type, pr); if (ps) addSpot(ps.type, { x, z, r: (ps.r || 1) * s, y: h }, owner); }
    }
    // hand-placed scatter for the middle of a world (near a point, or at listed spots)
    // round 10: one prop at an exact spot on the ground
    w.putProp = (type, variant, x, z, rot = 0, s = 1) => putProp(type, variant, x, z, H(x, z), rot, s);
    w.scatter = (o) => {
      const owner = w.own || w.stat;
      const variants = o.variants || [0];
      const [s0, s1] = o.scale || [0.85, 1.15];
      const minH = o.minH !== undefined ? o.minH : 0.35, maxH = o.maxH !== undefined ? o.maxH : 999;
      const gap = o.gap || 2;
      let placed = 0;
      for (let k = 0, tries = 0; placed < o.n && tries < o.n * 40; tries++) {
        let x, z;
        if (o.sample) { [x, z] = o.sample(r, k); k++; }
        else { const a = r() * TAU, d = Math.sqrt(r()) * o.nearR; x = o.near.x + Math.cos(a) * d; z = o.near.z + Math.sin(a) * d; }
        const h = H(x, z);
        // o.free: a list of its own to keep apart from (inside a zoo pen, which is all marked as taken)
        const spaced = o.free ? o.free.every((q) => Math.hypot(q.x - x, q.z - z) >= (q.gap + gap) * 0.5) : gapOK(x, z, gap);
        const ok = h >= minH && h <= maxH && (!o.test || o.test(x, z, h, H, w)) && spaced;
        if (ok) {
          const variant = variants[(r() * variants.length) | 0], s = s0 + r() * (s1 - s0), rot = r() * TAU;
          // (round 18: o.face(x, z, rot): a rotation of its own, for the reef's palms leaning out over the water)
          placeProp(owner, o, o.type, variant, x, z, h, s, o.face ? o.face(x, z, rot) : rot);
          if (o.free) o.free.push({ x, z, gap }); else markPlaced(x, z, gap);
          placed++;
        }
        if (o.sample && k >= (o.tries || o.n)) break;
      }
    };

    /* buildings and fences */
    // static things put in the world: cast and take shadows, and may be hidden past the fog (cullFar)
    const shade = (g) => { g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); g.userData.cull = 1; return g; };
    const addBlocker = (o, x, z, rad) => w.blockers.push({ o, x, z, r: rad, own: w.own });
    // a building's walkable roof from its userData: a pitched roof shape, a flat deck ({ y, ... } and roofParts), or
    // a flat top at most of its height when nothing is known
    const roofOf = (ud) => {
      if (!ud) return null;
      const r = ud.roof;
      if (r && (r.pos || r.flat !== undefined)) return r;
      // a gabled shop: the ridge runs front to back over x = 0 and the roof falls to the eaves slopeHW out
      if (r && r.sloped && r.ridge !== undefined) return { across: 'x', pos: [[0, r.ridge], [r.slopeHW || 1, r.y]] };
      if (r && r.y !== undefined) return { flat: r.y, parts: (ud.roofParts || []).map((q) => ({ x: q.x, z: q.z, hw: q.hw, hd: q.hd, y: q.y })) };
      return ud.h ? { flat: ud.h * 0.9 } : null;
    };
    w.addObj = (g, x, z, rot, y) => { g.position.set(x, y !== undefined ? y : H(x, z), z); g.rotation.y = rot || 0; out.add(shade(g)); g.userData.cull = 1; if (w.own) w.own.objs.push(g); return g; };
    let slot = 0;
    // build an inside for a house, barn or pound record, at room position ox
    function makeRoom(rec, ig, ox) {
      const iu = ig.userData;
      ig.position.set(ox, 0, 0); ig.visible = false; group.add(shade(ig));
      const room = { ox, oz: 0, w: iu.w, d: iu.d, wallH: iu.wallH, group: ig, ud: iu, pound: rec.kind === 'pound', barn: rec.kind === 'barn', house: rec, cols: [] };
      const L = (p) => p && { x: ox + p.x, z: p.z, y: p.y, yaw: p.yaw };
      const k = rec.kind === 'house' ? 0.6 : 1;   // a bit further into small rooms so the camera has space
      room.spawn = { x: ox + iu.spawn.x * (k === 1 ? 1 : 0.8), z: iu.spawn.z * k, yaw: iu.spawn.yaw };
      room.exit = { x: ox + iu.exit.x, z: iu.exit.z, r: iu.exit.r };
      room.petBed = L(iu.petBed); room.bowl = L(iu.bowl); room.water = L(iu.water); room.vet = L(iu.vet); room.desk = L(iu.desk); room.cageSpot = L(iu.cageSpot);
      room.cages = (iu.cages || []).map((c) => ({ x: ox + c.x, z: c.z, yaw: c.yaw, y: c.y || 0 }));
      room.pens = (iu.pens || []).map((p) => ({ x: ox + p.x, z: p.z, w: p.w, d: p.d, door: p.door, entry: p.entry ? { x: ox + p.entry.x, z: p.entry.z } : null, doorCol: null, rawCol: p.doorCollider || null }));
      room.stalls = (iu.stalls || []).map((p) => ({ x: ox + p.x, z: p.z, w: p.w, d: p.d, yaw: p.yaw, door: p.door, entry: p.entry ? { x: ox + p.entry.x, z: p.entry.z } : null }));
      room.light = iu.light ? { x: ox + iu.light.x, y: iu.light.y, z: iu.light.z } : { x: ox, y: 2.2, z: 0 };
      room.ball = iu.ball || null;
      room.store = rec.store || null;
      room.clerk = L(iu.clerk); room.shoppers = (iu.shoppers || []).map(L);
      room.treats = (iu.treats || []).map((t) => ({ x: ox + t.x, y: t.y, z: t.z, type: t.type }));
      room.school = rec.kind === 'school';
      room.seats = (iu.seats || []).map((p) => ({ x: ox + p.x, z: p.z, yaw: p.yaw }));
      room.teacher = iu.teacher ? { x: ox + iu.teacher.x, z: iu.teacher.z, yaw: iu.teacher.yaw } : null;
      const colOf = (c) => (c.box ? { box: true, x: ox + c.x, z: c.z, hw: c.hw, hd: c.hd, rot: c.rot || 0 } : { x: ox + c.x, z: c.z, r: c.r });
      for (const c of iu.colliders || []) room.cols.push(addCollider(colOf(c), null));
      for (const p of room.pens) if (p.rawCol) { p.doorCol = addCollider(colOf(p.rawCol), null); p.doorCol.off = true; room.cols.push(p.doorCol); }
      w.rooms.push(room); rec.room = room;
      return room;
    }
    function dropRoom(room) {
      for (const c of room.cols) removeCollider(c);
      group.remove(room.group);
      w.rooms.splice(w.rooms.indexOf(room), 1);
      if (room.house) room.house.room = null;
      if (room.extra) for (const o of room.extra) o.dispose && o.dispose();
    }
    // insides of buildings out in the wilds are made when you go in
    w.ensureRoom = (rec) => {
      if (rec.room) return rec.room;
      if (!rec.lazy) return null;
      const ig = rec.lazy === 'barn' ? (Env.barnInterior ? Env.barnInterior() : null) : rec.lazy === 'store' ? (Env.storeInterior ? Env.storeInterior(rec.store) : null) : Env.interior(rec.variant || 0);
      if (!ig) return null;
      if (w.dynRoom && w.dynRoom !== w.room) { dropRoom(w.dynRoom); w.dynRoom = null; }
      const room = makeRoom(rec, ig, DYN_X);
      w.dynRoom = room;
      return room;
    };
    w.addBarn = (B) => {
      const g = Env.barn(), y = H(B.x, B.z);
      g.userData.bake = 1;
      g.position.set(B.x, y - 0.05, B.z); g.rotation.y = B.rot; out.add(shade(g)); if (w.own) w.own.objs.push(g);
      const sz = g.userData.size || { w: 10, d: 14 };
      addBlocker(g, B.x, B.z, Math.hypot(sz.w, sz.d) / 2 + 1);
      addCollider({ box: true, x: B.x, z: B.z, hw: sz.w / 2 + 0.1, hd: sz.d / 2 + 0.1, co: Math.cos(B.rot), si: Math.sin(B.rot), y0: y - 0.05, roof: g.userData.roof || null });
      if (!w.own) markPlaced(B.x, B.z, 18);
      const outP = g.userData.outside || { x: 0, z: sz.d / 2 + 1.5 };
      const [dx, dz] = toWorld(B.x, B.z, B.rot, outP.x, outP.z);
      const rec = { id: w.houses.length, kind: 'barn', x: B.x, z: B.z, rot: B.rot, group: g, name: 'the barn', door: { x: dx, z: dz, yaw: B.rot }, room: null, own: w.own };
      if (!w.own) { w.barn = { x: B.x, z: B.z, rot: B.rot, door: [dx, dz] }; if (Env.barnInterior) makeRoom(rec, Env.barnInterior(), ROOM_X + (slot++) * 40); }
      else rec.lazy = 'barn';
      w.houses.push(rec);
      return rec;
    };
    w.addGarden = (Gd) => {
      const g = Env.garden(Gd.w, Gd.d); const y = H(Gd.x, Gd.z);
      g.position.set(Gd.x, y, Gd.z); g.rotation.y = Gd.rot; out.add(shade(g)); if (w.own) w.own.objs.push(g);
      const co = Math.cos(Gd.rot), si = Math.sin(Gd.rot), rh = g.userData.rowHeight || 0.18;
      for (const row of g.userData.rows || []) for (let zz = row.z0 + 0.3; zz <= row.z1 - 0.3; zz += 0.55) {
        const wx = Gd.x + row.x * co + zz * si, wz = Gd.z - row.x * si + zz * co;
        addSpot('carrot', { x: wx, z: wz, y: y + rh * 0.85, r: 0 });
      }
      if (!w.own) markPlaced(Gd.x, Gd.z, Math.max(Gd.w, Gd.d) + 2);
      const hw = Gd.w / 2 + 0.8, hd = Gd.d / 2 + 0.8;
      const corner = (lx, lz) => toWorld(Gd.x, Gd.z, Gd.rot, lx, lz);
      w.fenceLine([corner(-hw, -hd), corner(hw, -hd), corner(hw, hd), corner(1.2, hd)]);
      w.fenceLine([corner(-1.2, hd), corner(-hw, hd), corner(-hw, -hd)]);
    };
    // a fence along a list of points. style: 'split' (default), 'rail', 'wire', 'stone', 'picket' (true also means picket)
    const FENCE_H = { split: 1.25, rail: 1.3, wire: 1.2, stone: 0.8, picket: 0.95, dino: 3.7 };
    w.fenceLine = (pts, style) => {
      if (style === true) style = 'picket';
      style = style || 'split';
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.3) continue;
        const segs = Math.max(1, Math.round(len / 3.2)), sl = len / segs, ang = Math.atan2(bz - az, bx - ax);
        for (let s = 0; s < segs; s++) {
          const x = ax + (bx - ax) * (s / segs), z = az + (bz - az) * (s / segs);
          const f = style === 'picket' ? Env.picket(sl) : (style === 'split' ? Env.fence(sl) : Env.fence(sl, style));
          f.position.set(x, H(x, z) - 0.04, z); f.rotation.y = -ang;
          f.userData.bake = 1; out.add(shade(f)); if (w.own) w.own.objs.push(f);
          const mx = x + (bx - ax) / segs / 2, mz = z + (bz - az) / segs / 2;
          addBlocker(f, mx, mz, sl / 2 + 0.3);
          const fh = (f.userData && f.userData.h) || FENCE_H[style] || 1.2, th = (f.userData && f.userData.thick) || (style === 'stone' ? 0.6 : 0.16);
          addCollider({ box: true, x: mx, z: mz, hw: sl / 2 + 0.05, hd: th / 2 + 0.05, co: Math.cos(ang), si: -Math.sin(ang), h: fh, y0: H(mx, mz) });
        }
      }
    };
    // a swinging gate from (ax, az) along angle ang; opens for the player, never lets penned animals out
    w.addGate = (ax, az, ang, len, style) => {
      const mx = ax + Math.cos(ang) * len / 2, mz = az + Math.sin(ang) * len / 2, y = H(mx, mz);
      let g = null;
      if (Env.gate) { g = Env.gate(len, style === 'stone' ? 'split' : style === 'dino' ? 'rail' : style); g.position.set(ax, H(ax, az) - 0.04, az); g.rotation.y = -ang; out.add(shade(g)); if (w.own) w.own.objs.push(g); addBlocker(g, mx, mz, len / 2 + 0.4); }
      const col = addCollider({ box: true, x: mx, z: mz, hw: len / 2, hd: 0.12, co: Math.cos(ang), si: -Math.sin(ang), h: 1.3, y0: y });
      if (!g) col.off = true;
      addCollider({ box: true, x: mx, z: mz, hw: len / 2, hd: 0.2, co: Math.cos(ang), si: -Math.sin(ang), wild: true });
      const gate = { obj: g, x: mx, z: mz, ang, len, t: 0, target: 0, col, own: w.own };
      w.gates.push(gate);
      return gate;
    };
    // a fenced pen: E = { x, z, hw, hd, rot, style, gate: 'n'|'s'|'e'|'w', and extras: mud, shelter, trough, platform, coop, hay, kennel }
    w.addEnclosure = (E) => {
      const rot = E.rot || 0, Pt = (lx, lz) => toWorld(E.x, E.z, rot, lx, lz);
      const hw = E.hw, hd = E.hd, gl = E.gateLen || Math.min(2, Math.min(hw, hd) * 0.8);
      const sides = { s: [[-hw, -hd], [hw, -hd]], e: [[hw, -hd], [hw, hd]], n: [[hw, hd], [-hw, hd]], w: [[-hw, hd], [-hw, -hd]] };
      let gate = null;
      for (const k of ['s', 'e', 'n', 'w']) {
        const [[ax, az], [bx, bz]] = sides[k];
        if (k !== E.gate) { w.fenceLine([Pt(ax, az), Pt(bx, bz)], E.style); continue; }
        const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, g0 = L / 2 - gl / 2, g1 = L / 2 + gl / 2;
        w.fenceLine([Pt(ax, az), Pt(ax + ux * g0, az + uz * g0)], E.style);
        w.fenceLine([Pt(ax + ux * g1, az + uz * g1), Pt(bx, bz)], E.style);
        const [gx, gz] = Pt(ax + ux * g0, az + uz * g0), [hx, hz] = Pt(ax + ux * g1, az + uz * g1);
        gate = w.addGate(gx, gz, Math.atan2(hz - gz, hx - gx), gl, E.style);
      }
      const put = (obj, lx, lz, r2, colR) => { if (!obj) return; obj.userData.bake = 1; const [x, z] = Pt(lx, lz); w.addObj(obj, x, z, rot + (r2 || 0)); if (colR) addCollider({ x, z, r: colR }); return obj; };
      const mk = (fn, ...a) => (Env[fn] ? Env[fn](...a) : null);
      if (E.mud) { const m = mk('mudPatch', Math.min(hw, hd) * 0.7); if (m) { const [x, z] = Pt(hw * 0.25, hd * 0.1); m.position.set(x, H(x, z) + 0.01, z); m.rotation.y = rot; m.userData.bake = 1; out.add(m); if (w.own) w.own.objs.push(m); } }
      if (E.shelter) { const s = mk('shelter'); if (s) { put(s, 0, -hd + (s.userData.d || 3) / 2 + 0.3); for (const c of s.userData.colliders || []) { const [x, z] = Pt(c.x, -hd + (s.userData.d || 3) / 2 + 0.3 + c.z); addCollider(c.box ? { box: true, x, z, hw: c.hw, hd: c.hd, rot: rot + (c.rot || 0) } : { x, z, r: c.r }); } } }
      if (E.trough) put(mk('trough', 1.8), hw - 1.2, hd * 0.3, Math.PI / 2, 0.45);
      if (E.platform) put(mk('goatPlatform'), -hw * 0.4, -hd * 0.35, 0, 0.7);
      if (E.hay) put(mk('hayRack'), hw - 1, -hd + 1, 0, 0.5);
      if (E.coop) { const c = mk('coop'); if (c) { put(c, -hw + (c.userData.w || 2.4) / 2 + 0.3, -hd + (c.userData.d || 1.8) / 2 + 0.3); const [x, z] = Pt(-hw + (c.userData.w || 2.4) / 2 + 0.3, -hd + (c.userData.d || 1.8) / 2 + 0.3); addCollider({ box: true, x, z, hw: (c.userData.w || 2.4) / 2, hd: (c.userData.d || 1.8) / 2, rot }); } }
      if (!w.own) markPlaced(E.x, E.z, Math.hypot(hw, hd) * 2 + 2);
      const rec = { x: E.x, z: E.z, hw, hd, rot, gate, own: w.own };
      w.enclosures.push(rec);
      return rec;
    };
    w.addSign = (text, x, z, rot) => { const g = w.addObj(Env.sign(text), x, z, rot); g.userData.bake = 1; return g; };
    w.addScarecrow = (x, z, rot) => { w.addObj(Env.scarecrow(), x, z, rot).userData.bake = 1; addCollider({ x, z, r: 0.25 }); };
    w.addHouse = (spec) => {
      const pound = spec.kind === 'pound', school = spec.kind === 'school', shop = spec.kind === 'shop';
      if (shop && !Env.shop) return null;
      const g = pound ? Env.pound() : school ? Env.school() : shop ? Env.shop(spec.shop) : Env.house(spec.variant);
      const ud = g.userData, y = H(spec.x, spec.z);
      ud.bake = 1;
      g.position.set(spec.x, y - 0.03, spec.z); g.rotation.y = spec.rot; out.add(shade(g)); if (w.own) w.own.objs.push(g);
      addCollider({ box: true, x: spec.x, z: spec.z, hw: ud.hw, hd: ud.hd, co: Math.cos(spec.rot), si: Math.sin(spec.rot), y0: y - 0.03, roof: roofOf(ud) });
      addBlocker(g, spec.x, spec.z, Math.hypot(ud.w, ud.d) / 2 + 1);
      if (!w.own) markPlaced(spec.x, spec.z, Math.max(ud.w, ud.d) + 4);
      const [dx, dz] = toWorld(spec.x, spec.z, spec.rot, ud.outside.x, ud.outside.z);
      const rec = {
        id: w.houses.length, kind: spec.kind, pound, variant: spec.variant, village: !!spec.village, x: spec.x, z: spec.z, rot: spec.rot, group: g,
        name: pound ? 'the animal pound' : school ? 'the school' : shop ? 'the ' + (SHOP_NAMES[spec.shop] || spec.shop) : `the ${HOUSE_COLORS[spec.variant]} house`,
        door: { x: dx, z: dz, yaw: spec.rot }, doorMesh: ud.door || null, room: null, own: w.own, street: spec.street || null, town: spec.town || null,
      };
      if (shop) rec.store = spec.shop;
      if (w.own) rec.lazy = shop ? 'store' : 'house';
      else makeRoom(rec, pound ? Env.poundInterior() : school ? Env.schoolInterior() : shop ? Env.storeInterior(spec.shop) : Env.interior(spec.variant), ROOM_X + (slot++) * 40);
      w.houses.push(rec);
      if (school) { w.school = rec; return rec; }
      if (shop) return rec;
      if (!pound) {
        // front yard: picket fence with a gap at the walk; back yard: a pen with a gate for outdoor pets
        const fz = ud.d / 2 + 4.2, fw = ud.w / 2 + 2;
        const pts = (lx, lz) => toWorld(spec.x, spec.z, spec.rot, lx, lz);
        w.fenceLine([pts(-fw, fz), pts(-1.4, fz)], 'picket');
        w.fenceLine([pts(1.4, fz), pts(fw, fz)], 'picket');
        if (spec.pen !== false) {
        const [px, pz] = pts(-ud.w / 2 + 2.6, -ud.d / 2 - 4.8);
        const enc = w.addEnclosure({ x: px, z: pz, hw: 2.6, hd: 2.1, rot: spec.rot, style: 'split', gate: 'n', gateLen: 1.4, trough: true });
        const [kx, kz] = pts(-ud.w / 2 + 3.9, -ud.d / 2 - 5.9);
        w.addObj(Env.kennel(), kx, kz, spec.rot).userData.bake = 1;
        addCollider({ box: true, x: kx, z: kz, hw: 0.55, hd: 0.65, rot: spec.rot });
        rec.pen = { x: px, z: pz, w: 5.2, d: 4.2, rot: spec.rot, kennel: { x: kx, z: kz }, enc };
        }
        // people come in through the gap in the picket fence
        const [wx, wz] = pts(0, fz + 1.3); rec.walk = { x: wx, z: wz }; rec.yard = { x: spec.x, z: spec.z, rot: spec.rot, d0: ud.d / 2, d1: fz, hw: fw };
        if (HOLIDAY === 'halloween') {
          const [jx, jz] = pts(1.1, ud.d / 2 + 1.6), [jx2, jz2] = pts(-1.1, ud.d / 2 + 1.6);
          w.lanterns.push(w.addObj(Env.jackolantern(0.42), jx, jz, spec.rot + 0.2));
          w.lanterns.push(w.addObj(Env.jackolantern(0.34), jx2, jz2, spec.rot - 0.25));
          for (const l of w.lanterns.slice(-2)) l.userData.bake = 1;
          const [ckx, ckz] = pts(ud.w / 2 - 0.6, ud.d / 2 + 0.8);
          pushInst(w.own || w.stat, 'cornstalk', 0, ckx, H(ckx, ckz) - 0.05, ckz, spec.rot, 0.9);
          addSpot('corn', { x: ckx, z: ckz, r: 0.8, y: H(ckx, ckz) });
          const [pkx, pkz] = pts(-ud.w / 2 + 1.2, ud.d / 2 + 2.6);
          pushInst(w.own || w.stat, 'pumpkin', 2, pkx, H(pkx, pkz) - 0.02, pkz, spec.rot + 1, 1);
          rec.treat = true;
        }
      } else {
        const [sx, sz] = toWorld(spec.x, spec.z, spec.rot, ud.w / 2 + 1.5, ud.d / 2 + 2.5);
        w.addSign('Animal Pound and Vet', sx, sz, spec.rot);
      }
      return rec;
    };

    /* town things: playground, adoption fair, traps */
    // things built with their doors open (traps, fair pens) start out held open, so they can swing shut later
    const startOpen = (g) => { w.anims.push({ group: g, which: undefined, t: 1, hold: 1e9, speed: 2.2 }); Env.setDoors(g, 1); };
    const colTo = (x0, z0, rot, c) => { const [x, z] = toWorld(x0, z0, rot, c.x, c.z); return c.box ? { box: true, x, z, hw: c.hw, hd: c.hd, rot: rot + (c.rot || 0) } : { x, z, r: c.r }; };
    w.addPlayground = (P0) => {
      const g = Env.playground(), ud = g.userData;
      w.addObj(g, P0.x, P0.z, P0.rot || 0);
      for (const c of ud.colliders || []) addCollider(colTo(P0.x, P0.z, P0.rot || 0, c));
      if (!w.own) markPlaced(P0.x, P0.z, Math.max(ud.w || 14, ud.d || 10) + 2);
      const spots = (ud.spots || []).map((q) => { const [x, z] = toWorld(P0.x, P0.z, P0.rot || 0, q.x, q.z); return { x, z, yaw: (q.yaw || 0) + (P0.rot || 0), kind: q.kind, busy: null }; });
      const pg = { x: P0.x, z: P0.z, rot: P0.rot || 0, obj: g, spots, swings: ud.swings || [], seesaw: ud.seesaw || null };
      if (!P0.extra) w.playground = pg;   // the school's playground is the one the kids use at recess
      return pg;
    };
    // the adoption fair: a banner, tents, a table, balloons and pens for animals who need a home
    w.addFair = (F) => {
      const rot = F.rot || 0, Pt = (lx, lz) => toWorld(F.x, F.z, rot, lx, lz), y0 = H(F.x, F.z);
      const put = (obj, lx, lz, r2, keepCols = true) => { if (!obj) return null; obj.userData.bake = 1; const [x, z] = Pt(lx, lz); w.addObj(obj, x, z, rot + (r2 || 0)); if (keepCols) for (const c of obj.userData.colliders || []) addCollider(colTo(x, z, rot + (r2 || 0), c)); return obj; };
      const fair = { x: F.x, z: F.z, rot, pens: [], table: null, y: y0 };
      if (Env.fairBanner) put(Env.fairBanner('ADOPTION FAIR'), -F.hw + 0.5, 0, -Math.PI / 2);
      if (Env.fairTent) { put(Env.fairTent(0xd94c5c), 4, -4); put(Env.fairTent(0x3f7fd0), 4, 4); put(Env.fairTent(0xe9a93b), -3.5, -6); }
      if (Env.fairTable) { put(Env.fairTable(), -3.5, -6, Math.PI / 2); const [tx, tz] = Pt(-2.6, -6); fair.table = { x: tx, z: tz }; const [hx, hz] = Pt(-4.6, -6); fair.helper = { x: hx, z: hz, yaw: rot + Math.PI / 2 }; }
      if (Env.balloons) { put(Env.balloons(), -F.hw + 0.4, -2.6, 0, false); put(Env.balloons(), -F.hw + 0.4, 2.6, 0.7, false); put(Env.balloons(), -1.6, -7.4, 1.4, false); }
      if (Env.playPen) {
        const pr = rot - Math.PI / 2;   // the pen gates face the visitors (toward -x of the fair)
        for (const lz of [-5.2, -2.4, 2.4, 5.2]) {
          const g = Env.playPen(2.2, 1.8), ud = g.userData, [x, z] = Pt(4, lz);
          w.addObj(g, x, z, pr);
          for (const c of ud.colliders || []) addCollider(colTo(x, z, pr, c));
          const dc = ud.doorCollider ? addCollider(colTo(x, z, pr, ud.doorCollider)) : null;
          if (dc) dc.off = true;
          startOpen(g);
          const [ex, ez] = toWorld(x, z, pr, ud.entry ? ud.entry.x : 0, ud.entry ? ud.entry.z : 1.4);
          const ins = ud.inside || { x: 0, z: 0, hw: 0.9, hd: 0.7 };
          fair.pens.push({ x, z, rot: pr, obj: g, doorCol: dc, entry: { x: ex, z: ez }, hw: ins.hw, hd: ins.hd, open: true, animal: null, player: false });
        }
      }
      if (!w.own) markPlaced(F.x, F.z, Math.hypot(F.hw, F.hd) * 2);
      w.fair = fair;
      return fair;
    };
    // a humane box trap; set means the door is up and the bait is waiting
    w.addBoxTrap = (x, z, yaw) => {
      if (!Env.boxTrap) return null;
      const g = Env.boxTrap(), ud = g.userData;
      w.addObj(g, x, z, yaw, H(x, z) - 0.01);
      const cols = (ud.colliders || []).map((c) => addCollider(Object.assign(colTo(x, z, yaw, c), { h: (ud.h || 0.38) + 0.05, y0: H(x, z) })));
      const doorCol = ud.doorCollider ? addCollider(Object.assign(colTo(x, z, yaw, ud.doorCollider), { h: (ud.h || 0.38) + 0.05, y0: H(x, z) })) : null;
      if (doorCol) doorCol.off = true;
      startOpen(g);
      const ins = ud.inside || { x: 0, z: 0, hw: 0.14, hd: 0.42 };
      const [cx, cz] = toWorld(x, z, yaw, ins.x, ins.z), [ex, ez] = toWorld(x, z, yaw, ud.entry ? ud.entry.x : 0, ud.entry ? ud.entry.z : 0.7);
      const t = { kind: 'box', obj: g, x, z, yaw, cx, cz, hw: ins.hw, hd: ins.hd, entry: { x: ex, z: ez }, set: true, caught: null, cols, doorCol, own: w.own, h: ud.h || 0.38 };
      w.traps.push(t);
      return t;
    };
    // a wire fish trap on the bottom, with a float on the surface
    w.addFishTrap = (x, z) => {
      if (!Env.fishTrap || !def.water) return null;
      const g = Env.fishTrap(), ud = g.userData, hb = H(x, z);
      if (hb > -0.7) return null;
      const y = hb + (ud.r || 0.18) + 0.02;
      g.position.set(x, y, z); g.rotation.y = hash2(Math.round(x), Math.round(z), 3) * TAU; out.add(shade(g)); if (w.own) w.own.objs.push(g);
      const buoy = ud.buoy || g.getObjectByName('buoy'), rope = ud.rope || g.getObjectByName('rope');
      if (buoy) { buoy.position.set(0, WATER - y + 0.02, 0); buoy.castShadow = false; }
      const ry = ud.ropeTop ? ud.ropeTop.y : (ud.r || 0.18);
      if (rope) { rope.position.y = ry; rope.scale.y = Math.max(0.1, WATER - y + 0.02 - ry); }
      const ft = { obj: g, x, z, y, slots: ud.slots || [], fish: 1, fishObjs: [], own: w.own };
      w.fishTraps.push(ft);
      return ft;
    };

    /* ---- towns, the city and the roads between them (laid out in 49_plan) ---- */
    // street surfaces from 37_street, nudged toward the camera so they never flicker against the ground under them
    let SM = null;
    const streetMats = () => {
      if (SM) return SM;
      SM = Env.streetMaterials ? Env.streetMaterials() : {};
      const off = { road: 2, country: 2, junction: 3, sidewalk: 2, curb: 2, paving: 2, zebra: 5, alley: 2, parking: 3, plaza: 3, puddle: 6 };
      for (const k in SM) { const m = SM[k]; if (!m || m.userData.aaOffset) continue; m.polygonOffset = true; m.polygonOffsetFactor = -(off[k] || 2); m.polygonOffsetUnits = -(off[k] || 2) * 2; m.userData.aaOffset = 1; }
      return SM;
    };
    // flat surfaces are collected per owner and material, then merged (finishSurfaces)
    const _qa = new THREE.Vector3(), _qb = new THREE.Vector3(), _qn = new THREE.Vector3();
    function quad(mat, P, U, want) {
      if (!mat) return;
      const o = w.own || w.stat, S = o.surf || (o.surf = new Map());
      let q = S.get(mat); if (!q) S.set(mat, (q = { pos: [], uv: [], nrm: [] }));
      _qa.set(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]); _qb.set(P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]);
      _qn.crossVectors(_qa, _qb).normalize();
      const wx = want ? want[0] : 0, wy = want ? want[1] : 1, wz = want ? want[2] : 0;
      const order = _qn.x * wx + _qn.y * wy + _qn.z * wz < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      if (order[1] === 2) _qn.negate();
      for (const i of order) { q.pos.push(P[i][0], P[i][1], P[i][2]); q.uv.push(U[i][0], U[i][1]); q.nrm.push(_qn.x, _qn.y, _qn.z); }
    }
    function finishSurfaces(own) {
      const o = own || w.stat; if (!o.surf) return;
      for (const [mat, q] of o.surf) {
        if (!q.pos.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(q.nrm, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2));
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; m.updateMatrix();
        m.userData.cull = 1; out.add(m);
        if (own) own.meshes.push(m); else w.disposables.push(g);
      }
      o.surf = null;
    }
    // an axis aligned flat rectangle; uvf(x, z) gives its uv (world meters by default, s = meters per texture repeat)
    const paveRect = (mat, x0, z0, x1, z1, y, uvf) => {
      const f = uvf || ((x, z) => [x / 1.5, z / 1.5]);
      quad(mat, [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [f(x0, z0), f(x0, z1), f(x1, z1), f(x1, z0)]);
    };
    // a curb: a low edge between a sidewalk and the road, from (ax, az) to (bx, bz), its face toward (ox, oz)
    function curb(ax, az, bx, bz, ox, oz, y0, y1) {
      const M = streetMats(); if (!M.curb) return;
      const t = 0.22, L = Math.hypot(bx - ax, bz - az);
      quad(M.curb, [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [[0, 0], [L, 0], [L, y1 - y0], [0, y1 - y0]], [ox, 0, oz]);
      quad(M.curb, [[ax, y1, az], [bx, y1, bz], [bx - ox * t, y1, bz - oz * t], [ax - ox * t, y1, az - oz * t]], [[0, 0], [L, 0], [L, t], [0, t]]);
    }
    // a road ribbon along a polyline piece: u across (0 on the left), v = meters / 12 along
    function ribbon(mat, samples, width) {
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i], b = samples[i + 1];
        const fx = b.x - a.x, fz = b.z - a.z, L = Math.hypot(fx, fz) || 1, lx = fz / L, lz = -fx / L, hw = width / 2;
        const la = a.lx !== undefined ? [a.lx, a.lz] : [lx, lz], lb = b.lx !== undefined ? [b.lx, b.lz] : [lx, lz];
        quad(mat, [[a.x - la[0] * hw, a.y, a.z - la[1] * hw], [b.x - lb[0] * hw, b.y, b.z - lb[1] * hw], [b.x + lb[0] * hw, b.y, b.z + lb[1] * hw], [a.x + la[0] * hw, a.y, a.z + la[1] * hw]],
          [[1, a.s / 12], [1, b.s / 12], [0, b.s / 12], [0, a.s / 12]]);
      }
    }
    // samples along a straight street from a to b at height y (left normal shared)
    const straight = (ax, az, bx, bz, y, step = 6) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)), out2 = [];
      for (let i = 0; i <= n; i++) out2.push({ x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n, y, s: L * i / n });
      return out2;
    };
    // camera wall test for instanced buildings: a box that is never drawn
    const _box = new THREE.BoxGeometry(1, 1, 1), _boxMat = new THREE.MeshBasicMaterial();
    function blockBox(x, y, z, bw, bh, bd, rot) {
      const m = new THREE.Mesh(_box, _boxMat); m.position.set(x, y + bh / 2, z); m.rotation.y = rot; m.scale.set(bw, bh, bd); m.updateMatrixWorld(true);
      addBlocker(m, x, z, Math.hypot(bw, bd) / 2 + 1);
    }
    // a prop from the instanced kit if it exists (the street kit may be missing pieces)
    const hasProp = (t) => !!(Env._k && Env._k.PROPS[t]);
    function putProp(type, variant, x, z, y, rot, s = 1, col = true) {
      if (!hasProp(type)) return;
      const own = w.own || w.stat, pr = Env.prop(type, variant);
      pushInst(own, type, variant, x, y, z, rot, s);
      { const ps = propSpot(type, pr); if (ps) addSpot(ps.type, { x, z, r: (ps.r || 1) * s, y }, own); }
      if (col && pr.radius > 0) addCollider({ x, z, r: pr.radius * s }, own);
      for (const c of pr.colliders || []) { const [cx, cz] = toWorld(x, z, rot, c.x * s, c.z * s); addCollider({ x: cx, z: cz, r: c.r * s }, own); }
    }
    const putTree = (type, variant, x, z, s, rot) => { const h = H(x, z); placeProp(w.own || w.stat, { spot: type === 'oak' ? 'acorn' : null, spotR: 3, sink: 0.05 }, type, variant, x, z, h, s, rot); };
    const addGroup = (g, x, z, rot, y) => { if (!g) return null; w.addObj(g, x, z, rot, y); g.userData.bake = 1; for (const c of g.userData.colliders || []) addCollider(colTo(x, z, rot, c)); return g; };
    const STORE_NAME = (k) => SHOP_NAMES[k] || k;
    w.signals = []; w.benches = []; w.vendors = [];

    /* the city */
    const CT = Plan.CITY, R7 = CT.road / 2, WK = CT.walk, HB = CT.blk / 2;
    const YR = Plan.CY + 0.03, YS = Plan.CY + 0.07;             // the tops of the roads and the sidewalks
    // texture size of a street kit ground surface (meters per repeat), from the material when it says
    const uvSize = (k, d) => { const m = streetMats()[k]; return (m && m.userData && m.userData.uvSize) || d; };
    const mUV = (S) => (x, z) => [x / S, z / S];
    const cityRng = (a, b, c) => rng(hash2(a, b, c) * 4294967296);
    const FOOD_STORES = { cafe: 1, bakery: 1, pizza: 1, deli: 1, icecream: 1 };
    const DOWNTOWN = { 'Main Street': 1, 'Park Avenue': 1, 'Park Street': 1, 'Garden Street': 1, 'Fifth Avenue': 1, 'Third Avenue': 1 };
    // a flat decal (a puddle) on a surface at height y
    function puddle(M, x, z, y, s, rot) {
      if (!M.puddle) return;
      const c = Math.cos(rot), si = Math.sin(rot), hx = s * 0.5, hz = s * 0.36, P = (u, v) => [x + u * c + v * si, y, z - u * si + v * c];
      quad(M.puddle, [P(-hx, -hz), P(-hx, hz), P(hx, hz), P(hx, -hz)], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    }
    // a cafe table; its chairs become seats people can come and sit on
    function cafeTable(v, x, z, y, rot) {
      if (!hasProp('cafetable')) return;
      putProp('cafetable', v, x, z, y, rot);
      for (const st of Env.prop('cafetable', v).seats || []) { const [sx, sz] = toWorld(x, z, rot, st.x, st.z); w.benches.push({ x: sx, z: sz, rot: rot + (st.ry || 0), own: w.own, busy: null, chair: true }); }
    }
    // a food cart, with a spot for its seller (city life puts someone there)
    function foodCart(v, x, z, y, rot) {
      if (!hasProp('foodcart')) return;
      putProp('foodcart', v, x, z, y, rot);
      const vd = Env.prop('foodcart', v).vendor;
      if (vd) { const [vx, vz] = toWorld(x, z, rot, vd.x, vd.z); w.vendors.push({ x: vx, z: vz, yaw: rot + (vd.ry || 0), own: w.own, p: null }); }
    }
    // a parked car from the street kit (an instanced prop, painted per car): solid, and you can stand on its roof
    function parkCar(x, z, rot, r, y = YR) {
      if (!hasProp('parked')) return;
      const n = Env._k.VARIANTS.parked || 1, v = Math.min(n - 1, (r() * n) | 0), pr = Env.prop('parked', v);
      pushInst(w.own, 'parked', v, x, y, z, rot, 1, 1, pr.paint ? pr.paint(r()) : null);
      addCollider({ box: true, x, z, hw: (pr.wid || 1.85) / 2 + 0.05, hd: (pr.len || 4.6) / 2 + 0.05, rot, y0: y, roof: { flat: (pr.h || 1.45) - 0.04 } });
    }
    function buildCityPart(f) {
      const part = f.part, M = streetMats();
      for (const s of CT.segs) if (s.part === part.key) citySeg(s, M);
      for (const n of CT.nodes) if (n.part === part.key) cityNode(n, M);
      if (part.blocks) for (const b of CT.blocks) if (part.blocks(b)) cityBlock(b, M);
      cityStops(part.key);
    }
    function cityStops(key) { for (const st of Plan.BUS.stops) if (st.part === key) putProp('busstop', 0, st.sx, st.sz, YS, st.rot); }

    /* a street between two crossings: the road with its parking lanes, crosswalks, sidewalks, curbs, and everything on them */
    function citySeg(s, M) {
      const ex = s.dir === 'x', a = ex ? s.ax : s.az, b = ex ? s.bx : s.bz, c = ex ? s.az : s.ax;
      const R = R7, Wk = WK, len = b - a - 2 * R, a0 = a + R;
      // P(along, across, y): along runs from a to b, across is +z on east-west streets and +x on north-south ones
      const P = (al, cr, yy) => (ex ? [CT.x + al, yy, CT.z + cr] : [CT.x + cr, yy, CT.z + al]);
      quad(M.road, [P(a + R, c - R, YR), P(b - R, c - R, YR), P(b - R, c + R, YR), P(a + R, c + R, YR)], [[ex ? 0 : 1, 0], [ex ? 0 : 1, len / 12], [ex ? 1 : 0, len / 12], [ex ? 1 : 0, 0]]);
      for (const [p0, p1] of [[a + R, a + R + 3], [b - R - 3, b - R]]) quad(M.zebra, [P(p0, c - R, YR + 0.004), P(p1, c - R, YR + 0.004), P(p1, c + R, YR + 0.004), P(p0, c + R, YR + 0.004)], [[0, 0], [0, 1], [1, 1], [1, 0]]);
      // sidewalks: the east-west ones run over the corners, the north-south ones stop at them
      const s0 = ex ? a + R : a + R + Wk, s1 = ex ? b - R : b - R - Wk;
      for (const sd of [-1, 1]) {
        const c0 = c + sd * R, c1 = c + sd * (R + Wk);
        const pts = [P(s0, Math.min(c0, c1), YS), P(s1, Math.min(c0, c1), YS), P(s1, Math.max(c0, c1), YS), P(s0, Math.max(c0, c1), YS)];
        quad(M.sidewalk, pts, pts.map((q) => [q[0] / 1.5, q[2] / 1.5]));
        const A = P(a + R, c0, 0), B = P(b - R, c0, 0);
        curb(A[0], A[2], B[0], B[2], ex ? 0 : -sd, ex ? -sd : 0, YR, YS);
      }
      // things along the sidewalks; al is meters from the end of the first crossing (the crosswalk is 0 to 3)
      const at = (al, sd, off) => { const q = P(a0 + al, c + sd * (R + off), 0); return [q[0], q[2]]; };
      const face = (sd) => (ex ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2));   // toward the road
      const drive = (sd) => (ex ? (sd > 0 ? Math.PI / 2 : -Math.PI / 2) : (sd > 0 ? Math.PI : 0));  // the way traffic goes on that side
      const mid = len / 2, down = !!DOWNTOWN[s.name], main = s.name === 'Main Street' && b <= 0;
      const parkSide = (sd) => { const [x, z] = at(mid, sd, Wk + 3); return Plan.inPark(x, z, 0); };
      const stopNear = (al, sd) => { const [x, z] = at(al, sd, Wk - 0.9); return Plan.BUS.stops.some((st) => !st.town && Math.hypot(st.sx - x, st.sz - z) < 9.5); };
      for (const sd of [-1, 1]) {
        const r = cityRng(s.ax * 7 + s.az * 3 + sd, s.bx * 5 + s.bz * 11, 41), pk = parkSide(sd);
        const put = (type, v, al, off, rot, col = true) => { const [x, z] = at(al, sd, off); putProp(type, v, x, z, YS, rot === undefined ? face(sd) : rot, 1, col); };
        // lamps and street trees in iron grates, alternating
        const lamps = sd < 0 ? [8, len - 8] : [mid];
        for (const al of lamps) put('streetlamp', 0, al, 0.7);
        const trees = sd < 0 ? [mid - 6.5] : [len - 12.5];
        for (const al of trees) {
          if (stopNear(al, sd)) continue;
          const [x, z] = at(al, sd, 1.15);
          putProp('treegrate', 0, x, z, YS + 0.002, ex ? 0 : Math.PI / 2, 1, false);
          const mp = r() < 0.65, tv = r();
          putTree(mp ? 'maple' : 'birch', (tv * (mp ? 3 : 2)) | 0, x, z, 0.72 + r() * 0.12, r() * 6);
        }
        // a hydrant near the start, a trash can near the end, a parking sign in the middle
        if (sd > 0) { put('hydrant', 0, 4.6, 0.55); put('noparking', 0, 6.4, 0.35, face(sd) + Math.PI / 2); }
        else put('trashcan', 0, len - 4.2, 0.6);
        if (!pk && r() < 0.6) put('parkingsign', 0, mid + (sd > 0 ? 3.2 : -3.2), 0.35, face(sd) + Math.PI / 2);
        // parked cars along the curb (none by the corners, the hydrant or a bus stop), with meters downtown
        const fill = down ? 0.78 : 0.6;
        let cone = !down && sd > 0 && r() < 0.08;
        for (const al of [9, 15, 21, 27, 33]) {
          if (al + 3 > len - 6 || stopNear(al, sd)) continue;
          if (down) put('parkingmeter', 0, al - 2.9, 0.42, face(sd) + Math.PI);
          if (cone) { cone = false; for (const k of [-1.8, 0, 1.8]) { const [x, z] = at(al + k, sd, -1.8); putProp('cone', 0, x, z, YR, r() * 3, 1, false); } const [bx, bz] = at(al, sd, -0.9); putProp('barrier', 0, bx, bz, YR, drive(sd) + Math.PI / 2); continue; }
          if (r() > fill) continue;
          const [x, z] = at(al + (r() - 0.5) * 0.5, sd, -1.2 + (r() - 0.5) * 0.12);
          parkCar(x, z, drive(sd) + (r() - 0.5) * 0.04, r);
        }
        // benches with their backs to the park, and on Main Street
        if (pk || main) for (const al of [15, len - 15]) { const [x, z] = at(al, sd, Wk - 0.7); putProp('bench', 0, x, z, YS, face(sd)); w.benches.push({ x, z, rot: face(sd), own: w.own, busy: null }); }
        if (main) {
          put('newsbox', (r() * 3) | 0, mid + 4, Wk - 0.5);
          if (sd > 0) { put('bikerack', 0, mid - 9.5, 0.9, face(sd) + Math.PI / 2); for (const k of [-0.8, 0.8]) if (r() < 0.75) put('bicycle', (r() * 2) | 0, mid - 9.5 + k, 1.05, face(sd) + Math.PI / 2 + 0.05, false); }
          else put('mailbox', 0, 3.6, 0.6);
        }
        // a puddle in the gutter now and then, and one on the sidewalk
        if (r() < 0.35) { const [x, z] = at(5 + r() * (len - 10), sd, -0.9); puddle(M, x, z, YR + 0.006, 1.8 + r() * 1.6, ex ? Math.PI / 2 : 0); }
        if (r() < 0.12) { const [x, z] = at(5 + r() * (len - 10), sd, 1.6); puddle(M, x, z, YS + 0.006, 1.4 + r(), r() * 3); }
      }
      // one phone booth and a street clock on Main Street, food carts by the park
      if (main && a === -110) { const [x, z] = at(mid + 2, -1, WK - 0.9); putProp('streetclock', 0, x, z, YS, 0); }
      if (main && a === -165) { const [x, z] = at(mid - 4, 1, WK - 0.8); putProp('phonebooth', 0, x, z, YS, face(1) + Math.PI); }
      for (const sd of [-1, 1]) if (parkSide(sd) && hash2(s.ax, s.az, sd) < 0.5) { const [x, z] = at(mid + 8, sd, WK - 1.3); foodCart((hash2(s.bx, s.bz, 3) * 2) | 0, x, z, YS, face(sd)); }
      // speed limit signs where the country roads come in
      for (const [nx, nz, end] of [[s.ax, s.az, 0], [s.bx, s.bz, 1]]) {
        const n = CT.nodes.find((q) => q.x === nx && q.z === nz && q.exit);
        if (!n) continue;
        const sd = end ? -1 : 1, al = end ? len - 14 : 14, [x, z] = at(al, sd, 0.4);
        putProp('speedlimit', 0, x, z, YS, drive(sd) + Math.PI);
      }
    }

    /* a crossing: the junction square, corner sidewalks, lights or stop signs, a street sign, and where a country road
       leaves the city, the street running out to the edge and narrowing down to the road */
    function cityNode(n, M) {
      const R = R7, Wk = WK, X = CT.x + n.x, Z = CT.z + n.z;
      quad(M.junction, [[X - R, YR, Z - R], [X - R, YR, Z + R], [X + R, YR, Z + R], [X + R, YR, Z - R]], [[(X - R) / 10, (Z - R) / 10], [(X - R) / 10, (Z + R) / 10], [(X + R) / 10, (Z + R) / 10], [(X + R) / 10, (Z - R) / 10]]);
      const dirs = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
      for (const [d, [dx, dz]] of Object.entries(dirs)) {
        if (n.open[d] || n.exit === d) continue;
        const x0 = dx ? X + dx * R : X - R, x1 = dx ? X + dx * (R + Wk) : X + R, z0 = dz ? Z + dz * R : Z - R, z1 = dz ? Z + dz * (R + Wk) : Z + R;
        paveRect(M.sidewalk, Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), YS);
        if (dx) curb(X + dx * R, Z - R, X + dx * R, Z + R, -dx, 0, YR, YS); else curb(X - R, Z + dz * R, X + R, Z + dz * R, 0, -dz, YR, YS);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        if (n.open[sx > 0 ? 'e' : 'w']) continue;   // the east-west sidewalk covers this corner
        const x0 = X + sx * R, x1 = X + sx * (R + Wk), z0 = Z + sz * R, z1 = Z + sz * (R + Wk);
        paveRect(M.sidewalk, Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), YS);
      }
      // the ways cars come in: from each open side, and from a country road
      const ins = Object.entries(dirs).filter(([d]) => n.open[d] || n.exit === d);
      if (n.signal && Env.signalHead) {
        const sig = { x: X, z: Z, heads: [], part: n.part };
        for (const [d, [dx, dz]] of ins) {
          if (!n.open[d]) continue;
          const Fx = -dx, Fz = -dz, Rx = -Fz, Rz = Fx;                       // cars coming in from side d drive along F
          const px = X + Fx * (R + 1.2) + Rx * (R + 1.2), pz = Z + Fz * (R + 1.2) + Rz * (R + 1.2);
          putProp('trafficpole', 0, px, pz, YS, Math.atan2(Rz, -Rx));
          const mt = (hasProp('trafficpole') && Env.prop('trafficpole', 0).mounts) || { arm: [{ x: 4.2, y: 5.3 }] }, am = mt.arm[mt.arm.length - 1];
          const hd = Env.signalHead(); hd.position.set(px - Rx * am.x, YS + am.y, pz - Rz * am.x); hd.rotation.y = Math.atan2(-Fx, -Fz);
          hd.userData.cull = 1; out.add(hd); w.own.objs.push(hd);
          sig.heads.push({ obj: hd, axis: dx ? 'x' : 'z' });
        }
        sig.own = w.own;
        w.signals.push(sig);
      } else if (n.deg + (n.exit ? 1 : 0) >= 3) {
        // an all way stop: a sign on the right before each crosswalk
        for (const [, [dx, dz]] of ins) putProp('stopsign', 0, X + dx * (R + 3.6) + dz * (R + 0.6), Z + dz * (R + 3.6) - dx * (R + 0.6), YS, Math.atan2(dx, dz));
      }
      // the street sign on one corner: with names on Main Street, around the park and where you come in; plain elsewhere
      {
        const ave = CT.lineName('x', n.x), st = CT.lineName('z', n.z), sx = n.open.e || n.exit === 'e' ? 1 : -1, sz = n.open.n || n.exit === 'n' ? -1 : 1;
        const x = X + sx * (R + 0.9), z = Z + sz * (R + 0.9);
        const named = n.z === 0 || n.exit || Math.abs(n.x - (CT.gates.n[0])) <= 55.5 && Math.abs(n.z) <= 55;
        if (named && Env.streetSign) addGroup(Env.streetSign(st, ave), x, z, Math.atan2(sx, sz) + Math.PI);
        else putProp('streetsign2', (Math.abs(n.x + n.z) / 55) % 4, x, z, YS, Math.atan2(sx, sz) + Math.PI);
      }
      // out to the city edge: the street with a crosswalk, then narrowing over 8 m to the two lane country road
      if (n.exit) {
        const [dx, dz] = dirs[n.exit], tx = -dz, tz = dx;
        const Q = (al, cr, y) => [X + dx * al + tx * cr, y, Z + dz * al + tz * cr];
        const e0 = R + Wk, e1 = e0 + 8, yE = H(X + dx * e1, Z + dz * e1) + 0.04;
        quad(M.road, [Q(R, -R, YR), Q(e0, -R, YR), Q(e0, R, YR), Q(R, R, YR)], [[0, 0], [0, Wk / 12], [1, Wk / 12], [1, 0]]);
        quad(M.zebra, [Q(R, -R, YR + 0.004), Q(R + 3, -R, YR + 0.004), Q(R + 3, R, YR + 0.004), Q(R, R, YR + 0.004)], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        const rw = Plan.RW / 2;
        quad(M.country || M.road, [Q(e0, -R, YR), Q(e1, -rw, yE), Q(e1, rw, yE), Q(e0, R, YR)], [[1, 0], [1, 8 / 12], [0, 8 / 12], [0, 0]]);
        for (const sd of [-1, 1]) curb(Q(R, sd * R, 0)[0], Q(R, sd * R, 0)[2], Q(e0, sd * R, 0)[0], Q(e0, sd * R, 0)[2], -tx * sd, -tz * sd, YR, YS);
      }
    }

    /* a block: old concrete between and behind the buildings, then each lot, then the alleys */
    function cityBlock(b, M) {
      const X0 = CT.x + b.x, Z0 = CT.z + b.z, r = cityRng(b.c, b.r, 77), A = M.alley || M.sidewalk;
      // the alleys through the block (the drain line runs down the middle), the corners under and around the buildings plain
      paveRect(A, X0 - 2, Z0 - HB, X0 + 2, Z0 + HB, YS, (x, z) => [(x - X0) / 4 + 0.5, z / 6]);
      for (const sx of [-1, 1]) {
        const xa = sx < 0 ? X0 - HB : X0 + 2, xb = sx < 0 ? X0 - 2 : X0 + HB;
        paveRect(A, xa, Z0 - 2, xb, Z0 + 2, YS, (x, z) => [(z - Z0) / 4 + 0.5, x / 6]);
        for (const sz of [-1, 1]) paveRect(M.sidewalk, xa, sz < 0 ? Z0 - HB : Z0 + 2, xb, sz < 0 ? Z0 - 2 : Z0 + HB, YS);
      }
      for (const lot of b.lots) {
        if (lot.building) cityBuilding(lot, r);
        else if (lot.type === 'parking') parkingLot(lot, M, r);
        else plazaLot(lot, M, r, b);
      }
      cityAlleys(b, M, r);
    }
    function cityBuilding(lot, r) {
      if (!hasProp(lot.type)) return;
      const y0 = Plan.CY, pr = Env.prop(lot.type, lot.variant), x = CT.x + lot.x, z = CT.z + lot.z;
      pushInst(w.own, lot.type, lot.variant, x, y0, z, lot.rot, 1);
      addCollider({ box: true, x, z, hw: (pr.w || 15) / 2 + 0.05, hd: (pr.d || 15) / 2 + 0.05, rot: lot.rot, y0, roof: roofOf({ roof: pr.roof, roofParts: pr.roofParts, h: (pr.h || 20) - 1.5 }) });
      blockBox(x, y0, z, pr.w || 15, pr.h || 20, pr.d || 15, lot.rot);
      if (!lot.store || !hasProp('storefront')) return;
      const sv = (Env.STORE_KINDS || []).indexOf(lot.store);
      if (sv < 0) return;
      const sf = Env.prop('storefront', sv), pc = Env.cityPieces && Env.cityPieces[lot.type] && Env.cityPieces[lot.type][lot.variant];
      const dd = pc && pc.bay ? pc.bay.z : (pr.d || 15) / 2 - 0.6, sx = x + lot.fx * dd, sz = z + lot.fz * dd;
      // each store front is one of a kind, so it is merged with the others nearby instead of drawn instanced
      const sg = new THREE.Group();
      for (const part of sf.parts) { const m = new THREE.Mesh(part.geometry, part.material); m.castShadow = part.castShadow !== false; m.receiveShadow = true; if (part.depthMaterial) m.customDepthMaterial = part.depthMaterial; sg.add(m); }
      sg.userData.bake = 1; w.addObj(sg, sx, sz, lot.rot, y0);
      const [dx, dz] = toWorld(sx, sz, lot.rot, sf.door ? sf.door.x : 0, sf.door ? sf.door.z : 1.8);
      w.houses.push({ id: w.houses.length, kind: 'store', store: lot.store, x: sx, z: sz, rot: lot.rot, group: null, name: 'the ' + STORE_NAME(lot.store), door: { x: dx, z: dz, yaw: lot.rot }, doorMesh: null, room: null, own: w.own, lazy: 'store', city: true, street: lot.street, town: 'the city' });
      // a sign board on the sidewalk, and little tables against the window where they sell food
      const fr = (pr.d || 15) / 2, side = r() < 0.5 ? -1 : 1;
      { const [bx, bz] = toWorld(x, z, lot.rot, side * 3.0, fr + 0.75); putProp('sandwichboard', 0, bx, bz, YS, lot.rot + (r() - 0.5) * 0.6); }
      if (FOOD_STORES[lot.store]) for (const u of [-4.7, 4.7]) { if (Math.sign(u) === side && r() < 0.5) continue; const [tx, tz] = toWorld(x, z, lot.rot, u, fr + 0.95); cafeTable(u > 0 ? 1 : 0, tx, tz, YS, lot.rot + (r() < 0.5 ? 0 : Math.PI / 2)); }
    }

    // a point in a lot: u along its front (to the right looking out), v from its middle toward the street
    const lotP = (lot, u, v) => toWorld(CT.x + lot.x, CT.z + lot.z, lot.rot, u, v);
    const lotHU = (lot) => (lot.fz ? lot.hw : lot.hd), lotHV = (lot) => (lot.fz ? lot.hd : lot.hw);
    /* a parking lot: two rows of stalls with an aisle between, cars, wheel stops, tall lights; a booth on a big one */
    function parkingLot(lot, M, r) {
      const x = CT.x + lot.x, z = CT.z + lot.z, hu = lotHU(lot), hv = lotHV(lot), co = Math.cos(lot.rot), si = Math.sin(lot.rot);
      // the street kit paints stalls 2.6 m wide in modules of four (10.4 m) and 18 m deep (a row, a 7.2 m aisle, a row);
      // the lot is 15 m deep, so the back half and the front half each take their own end of the module
      const SW = 2.6, n = Math.floor((hu * 2 - 0.4) / SW), u0 = -(n - 1) / 2 * SW, uS = u0 - SW / 2;
      const lp = (lu, lv) => [x + lu * co + lv * si, z - lu * si + lv * co];
      const half = (v0, v1, t0, t1) => {
        const P = [[-hu, v0], [hu, v0], [hu, v1], [-hu, v1]].map(([lu, lv]) => { const [px, pz] = lp(lu, lv); return [px, YS + 0.003, pz]; });
        quad(M.parking || M.alley || M.sidewalk, P, [[(-hu - uS) / 10.4, t0], [(hu - uS) / 10.4, t0], [(hu - uS) / 10.4, t1], [(-hu - uS) / 10.4, t1]]);
      };
      half(-hv, 0, 0, hv / 18); half(0, hv, 1 - hv / 18, 1);
      for (const row of [1, -1]) {
        const vc = row * (hv - 2.95);
        for (let i = 0; i < n; i++) {
          const u = u0 + i * SW;
          if (row > 0 && i === 0) continue;                     // the way in from the street
          if (row > 0 && i === 1 && n > 6) { const [bx, bz] = lotP(lot, u, vc + 0.6); putProp('parkbooth', 0, bx, bz, YS, lot.rot + Math.PI / 2); continue; }
          { const [wx, wz] = lotP(lot, u, row * (hv - 0.75)); putProp('wheelstop', (r() * 2) | 0, wx, wz, YS, lot.rot, 1, false); }
          if (r() > 0.68) continue;
          const back = r() < 0.2, [cx, cz] = lotP(lot, u + (r() - 0.5) * 0.2, vc + (r() - 0.5) * 0.2);
          parkCar(cx, cz, lot.rot + (row > 0 ? 0 : Math.PI) + (back ? Math.PI : 0) + (r() - 0.5) * 0.05, r, YS + 0.003);
        }
      }
      for (const u of n > 6 ? [-hu + 0.45, hu - 0.45] : [hu - 0.45]) { const [lx, lz] = lotP(lot, u, 0); putProp('lotlight', n > 6 ? 0 : 1, lx, lz, YS, lot.rot); }
      { const [sx, sz] = lotP(lot, u0 - 1.0, hv - 0.35); putProp('parkingsign', 0, sx, sz, YS, lot.rot); }
      if (r() < 0.5) { const [px, pz] = lotP(lot, (r() - 0.5) * hu, (r() - 0.5) * 2); puddle(M, px, pz, YS + 0.009, 2 + r() * 1.5, r() * 3); }
    }
    /* a small plaza: stone paving, trees in grates, benches, a food cart, cafe tables, a statue or planters */
    function plazaLot(lot, M, r, b) {
      const x = CT.x + lot.x, z = CT.z + lot.z, hu = lotHU(lot), hv = lotHV(lot), y = YS + 0.003;
      paveRect(M.plaza || M.paving || M.sidewalk, x - lot.hw, z - lot.hd, x + lot.hw, z + lot.hd, y, mUV(3.6));
      const put = (type, v, u, vv, rot, col = true) => { const [px, pz] = lotP(lot, u, vv); putProp(type, v, px, pz, y, lot.rot + rot, 1, col); };
      for (const su of [-1, 1]) {
        const [tx, tz] = lotP(lot, su * (hu - 2.6), -(hv - 2.6));
        putProp('treegrate', 0, tx, tz, y + 0.002, lot.rot, 1, false);
        putTree(r() < 0.5 ? 'maple' : 'birch', (r() * 2) | 0, tx, tz, 0.8 + r() * 0.15, r() * 6);
        { const [bx, bz] = lotP(lot, su * (hu - 1.0), 0.6), br = lot.rot + (su > 0 ? -Math.PI / 2 : Math.PI / 2); putProp('bench', 0, bx, bz, y, br); w.benches.push({ x: bx, z: bz, rot: br, own: w.own, busy: null }); }
        put('parklamp', 0, su * (hu - 0.7), hv - 0.9, 0);
      }
      put('bench', 0, 0, -(hv - 1.0), 0);
      if ((b.c + b.r) % 2) put('statue', b.c % 2, 0, -0.6, Math.PI);
      else { put('planterbox', 0, -2.2, -0.8, 0); put('planterbox', 0, 2.2, -0.8, 0); }
      for (const [v, u, vv] of [[0, -3.2, 3.0], [1, 3.0, 3.4]]) { const [tx, tz] = lotP(lot, u, vv); cafeTable(v, tx, tz, y, lot.rot + r() * 3); }
      { const [fx, fz] = lotP(lot, hu - 3.0, hv - 2.4); foodCart((r() * 2) | 0, fx, fz, y, lot.rot + Math.PI / 2); }
      put('trashcan', 0, -(hu - 0.8), hv - 0.9, 0);
      put('drinking', 0, -(hu - 3.6), -(hv - 0.8), 0);
      // where Main Street meets the park: a clock to meet by
      if (lot.street === 'Park Avenue' && b.r === 2) put('streetclock', 0, -(hu - 2.2), hv - 2.0, 0);
    }
    /* the alleys between the quarter lots: dumpsters, bags, bins, pallets and crates against the walls, a puddle or two */
    function cityAlleys(b, M, r) {
      const X0 = CT.x + b.x, Z0 = CT.z + b.z, lotAt = (at) => b.lots.find((q) => q.at === at);
      const arms = { n: [0, -1, 'nw', 'ne'], s: [0, 1, 'sw', 'se'], w: [-1, 0, 'nw', 'sw'], e: [1, 0, 'ne', 'se'] };
      // type, variant, how far its middle stands off the wall, solid (gas meters and the wall unit hang on the wall itself)
      const STUFF = [['dumpster', 0, 1.0, 1], ['dumpster', 1, 1.0, 1], ['trashbags', 0, 0.6, 0], ['trashbags', 1, 0.6, 0], ['recycling', 0, 0.55, 1], ['pallet', 0, 0.3, 0],
        ['crates', 0, 0.6, 1], ['crates', 1, 0.5, 1], ['acunit', 0, 0.55, 1], ['acunit', 1, 0.0, 0], ['gaspipe', 0, 0.0, 0], ['gaspipe', 1, 0.0, 0]];
      let any = false;
      for (const k in arms) {
        if (!b.open[k]) continue;
        any = true;
        const [dx, dz, la, lb] = arms[k], A = lotAt(la), B = lotAt(lb), tx = -dz, tz = dx;
        // along the arm from the middle of the block (t = 2) out to the street (t = 17)
        const pos = (t, side, off) => [X0 + dx * t + tx * side * (2 - off), Z0 + dz * t + tz * side * (2 - off)];
        for (const side of [-1, 1]) {
          const L = [A, B].find((q) => q && Math.sign((q.x - b.x) * tx + (q.z - b.z) * tz) === side);
          if (!L || !L.building) continue;
          let t = 3.2 + r() * 2;
          const yaw = Math.atan2(-tx * side, -tz * side);   // facing out of the wall
          while (t < 15.5) {
            const [type, v, depth, solid] = STUFF[(r() * STUFF.length) | 0];
            const [px, pz] = pos(t, side, depth);
            if (hasProp(type)) putProp(type, v, px, pz, YS, yaw + (type === 'trashbags' ? r() * 2 : type === 'crates' ? (r() - 0.5) * 0.6 : 0), 1, !!solid);
            t += type === 'dumpster' ? 3.4 : 1.6 + r() * 2.4;
          }
        }
        if (r() < 0.45) { const t = 4 + r() * 10; puddle(M, X0 + dx * t, Z0 + dz * t, YS + 0.006, 1.6 + r() * 1.4, dx ? 0 : Math.PI / 2); }
        // now and then a fence across part of the alley mouth
        if (r() < 0.22) { const t = HB - 0.3, [px, pz] = pos(t, r() < 0.5 ? -1 : 1, 1.55); putProp('fence8', (r() * 2) | 0, px, pz, YS, Math.atan2(-dx, -dz)); }
      }
      if (any && r() < 0.5) puddle(M, X0 + (r() - 0.5), Z0 + (r() - 0.5), YS + 0.006, 2.2 + r(), r() * 3);
      // a cat that lives in the alleys of some blocks
      if (typeof SPECIES !== 'undefined' && SPECIES.cat && b.open.n && b.open.s && b.open.w && b.open.e && hash2(b.c, b.r, 31) < 0.6) {
        // round 7: a tabby, a black cat, an orange cat or a calico
        const cats = ['cat', 'blackcat', 'orangecat', 'calico'].filter((s) => SPECIES[s]);
        w.events.push({ kind: 'home', own: w.own.key, sp: cats[(hash2(b.c, b.r, 37) * cats.length) | 0], n: 1, home: [X0, Z0], range: 9 });
      }
    }

    /* the city park: paths, the fountain, the pond, a bandstand, a playground, trees, benches and lamps */
    function buildPark(f) {
      const M = streetMats(), P0 = CT.park, cx = CT.x + (P0.x0 + P0.x1) / 2, cz = CT.z + (P0.z0 + P0.z1) / 2;
      const hw = (P0.x1 - P0.x0) / 2, hd = (P0.z1 - P0.z0) / 2, y0 = Plan.CY + 0.03, yp = Plan.CY + 0.04;
      const pond = { x: CT.x + CT.pond.x, z: CT.z + CT.pond.z, r: CT.pond.r };
      const paths = [];
      const path = (ax, az, bx, bz, wd) => { paths.push([ax, az, bx, bz, wd]); const L = Math.hypot(bx - ax, bz - az), lx = (bz - az) / L * wd / 2, lz = -(bx - ax) / L * wd / 2;
        const pts = [[ax - lx, yp, az - lz], [bx - lx, yp, bz - lz], [bx + lx, yp, bz + lz], [ax + lx, yp, az + lz]]; quad(M.paving, pts, pts.map((q) => [q[0] / 2, q[2] / 2])); };
      // a ring path, and paths in from the four sides to the fountain plaza
      const ri = 9;
      path(cx - hw + ri, cz - hd + ri, cx + hw - ri, cz - hd + ri, 3); path(cx - hw + ri, cz + hd - ri, cx + hw - ri, cz + hd - ri, 3);
      path(cx - hw + ri, cz - hd + ri, cx - hw + ri, cz + hd - ri, 3); path(cx + hw - ri, cz - hd + ri, cx + hw - ri, cz + hd - ri, 3);
      path(cx - hw - 0.5, cz, cx - 9, cz, 4); path(cx + 9, cz, cx + hw + 0.5, cz, 3.5); path(cx, cz - hd - 0.5, cx, cz - 9, 3.5); path(cx, cz + 9, cx, cz + hd + 0.5, 3.5);
      // the plaza: a round paved circle
      { const n = 28, r = 10; for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU; const pts = [[cx, yp + 0.002, cz], [cx + Math.cos(a1) * r, yp + 0.002, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, yp + 0.002, cz + Math.sin(a0) * r], [cx, yp + 0.002, cz]]; quad(M.paving, pts, pts.map((q) => [q[0] / 2, q[2] / 2])); } }
      if (Env.fountain) { const fg = addGroup(Env.fountain(), cx, cz, 0, y0); for (const c of (fg && fg.userData.rim) || []) addCollider({ x: cx + c.x, z: cz + c.z, r: c.r }); }
      const onPath = (x, z, pad) => paths.some(([ax, az, bx, bz, wd]) => segDist(x, z, ax, az, bx, bz) < wd / 2 + pad) || Math.hypot(x - cx, z - cz) < 10 + pad;
      // the bandstand by the pond, the playground in the north west corner, a statue at the Main Street gate
      const gz = { x: CT.x + CT.gazebo.x, z: CT.z + CT.gazebo.z }; putProp('gazebo', 0, gz.x, gz.z, y0, Math.PI / 8);
      if (Env.playground) w.addPlayground({ x: cx - 22, z: cz - 22, rot: 0, extra: true });
      putProp('statue', 0, cx - hw + 4, cz - 6, y0, -Math.PI / 2);
      putProp('statue', 1, cx - hw + 4, cz + 6, y0, -Math.PI / 2);
      for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) putProp('flowerbed', (dx + dz === 0 ? 1 : 0), cx + dx * 1.9, cz + dz * 1.9, y0, 0);
      // benches along the paths, facing them; lamps; picnic tables by the pond
      const benchAt = (x, z, rot) => { putProp('parkbench', 0, x, z, y0, rot); w.benches.push({ x, z, rot, own: w.own, busy: null }); };
      for (const t of [-0.6, -0.2, 0.2, 0.6]) { benchAt(cx + t * hw * 1.6 / 2 * 2 * 0.5, cz - hd + ri - 2.6, 0); benchAt(cx + t * hw * 0.8, cz + hd - ri + 2.6, Math.PI); }
      for (const t of [-0.5, 0.5]) { benchAt(cx - hw + ri - 2.6, cz + t * hd, Math.PI / 2); benchAt(cx + hw - ri + 2.6, cz + t * hd, -Math.PI / 2); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; benchAt(cx + Math.cos(a) * 12, cz + Math.sin(a) * 12, Math.atan2(-Math.cos(a), -Math.sin(a))); }
      for (const [x, z] of [[cx - hw + ri, cz - hd + ri], [cx + hw - ri, cz - hd + ri], [cx - hw + ri, cz + hd - ri], [cx + hw - ri, cz + hd - ri], [cx - 25, cz + 1.8], [cx + 25, cz + 1.8], [cx + 1.8, cz - 25], [cx + 1.8, cz + 25]]) putProp('parklamp', 0, x, z, y0, 0);
      for (const t of [-1, 1]) putProp('picnic', 0, pond.x + t * 6, pond.z - pond.r - 6, y0, 0.3 * t);
      putProp('drinking', 0, cx - 22 + 9, cz - 22 + 7, y0, 0);
      putProp('trashcan', 0, cx + 2.2, cz - 11, y0, 0); putProp('trashcan', 0, cx - 11, cz + 2.2, y0, 0);
      // trees on the lawns, not on paths, the pond, the plaza, the bandstand or the playground
      const rr = rng(4242);
      let n = 0;
      for (let k = 0; k < 500 && n < 60; k++) {
        const x = cx + (rr() * 2 - 1) * (hw - 2), z = cz + (rr() * 2 - 1) * (hd - 2);
        if (onPath(x, z, 3.2) || Math.hypot(x - pond.x, z - pond.z) < pond.r + 4.5 || Math.hypot(x - gz.x, z - gz.z) < 8 || (Math.abs(x - (cx - 22)) < 10 && Math.abs(z - (cz - 22)) < 8)) continue;
        if (!gapOK(x, z, 6)) continue;
        const kind = rr(), sc = 0.9 + rr() * 0.35;
        putTree(kind < 0.4 ? 'oak' : kind < 0.75 ? 'maple' : 'birch', (rr() * (kind < 0.75 ? 3 : 2)) | 0, x, z, sc, rr() * TAU);
        markPlaced(x, z, 6); n++;
      }
      // a willow leaning over the pond
      putTree('willow', 0, pond.x + pond.r + 2.5, pond.z + 3, 1.1, 1.2);
      cityStops('city-park');
    }

    /* Maple Town: paved streets, a downtown sidewalk on Maple Street, lamps, street trees, the town green */
    w.addTown = (T) => {
      const M = streetMats(), y = T.y + 0.035, R = Plan.ST_W / 2;
      for (const s of T.streets) ribbon(M.country, straight(s.a[0], s.a[1], s.b[0], s.b[1], y), Plan.ST_W);
      // crossings: where two streets meet, a plain square on top
      const cross = [];
      for (const s of T.streets) for (const q of T.streets) {
        if (s === q || s.a[1] !== s.b[1] || q.a[0] !== q.b[0]) continue;   // s runs east-west, q north-south
        const x = q.a[0], z = s.a[1];
        if (x >= Math.min(s.a[0], s.b[0]) - 0.1 && x <= Math.max(s.a[0], s.b[0]) + 0.1 && z >= Math.min(q.a[1], q.b[1]) - 0.1 && z <= Math.max(q.a[1], q.b[1]) + 0.1) cross.push([x, z, s.name, q.name]);
      }
      for (const [x, z, a, b] of cross) {
        paveRect(M.junction, x - R, z - R, x + R, z + R, y + 0.003, (u, v) => [u / 10, v / 10]);
        if (Env.streetSign) addGroup(Env.streetSign(a, b), x - R - 1.2, z - R - 1.2, Math.PI / 4);
      }
      // downtown: sidewalks in front of the Maple Street shops
      for (const sd of [-1, 1]) {
        const z0 = -55 + sd * R, z1 = -55 + sd * (R + 4.6);   // up to the shop fronts
        for (const [x0, x1] of [[139, 191.5], [198.5, 252.5]]) {
          if (sd > 0 && x0 > 195) continue;   // the green is there
          paveRect(M.sidewalk, x0, Math.min(z0, z1), x1, Math.max(z0, z1), y + 0.03);
          curb(x0, z0, x1, z0, 0, -sd, y, y + 0.03 + 0.02);
        }
      }
      // lamps along every street, alternating sides; maples along Elm and Birch Streets
      for (const s of T.streets) {
        const ex = s.a[1] === s.b[1], L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
        for (let d = 12, k = 0; d < L - 6; d += 24, k++) {
          const sd = k % 2 ? 1 : -1, t = d / L, x = s.a[0] + (s.b[0] - s.a[0]) * t, z = s.a[1] + (s.b[1] - s.a[1]) * t;
          const px = ex ? x : x + sd * (R + 0.9), pz = ex ? z + sd * (R + 0.9) : z;
          if (cross.some(([cx2, cz2]) => Math.hypot(px - cx2, pz - cz2) < 7)) continue;
          putProp('parklamp', 0, px, pz, T.y + 0.02, 0);
        }
      }
      // street trees on the verge between the houses
      for (const z of [2, 54]) for (const sd of [-1, 1]) {
        const xs = T.lots.filter((q) => q.kind === 'house' && Math.abs(q.z - (z + sd * 13.5)) < 3).map((q) => q.x).sort((p2, q2) => p2 - q2);
        for (let i = 0; i < xs.length - 1; i++) {
          if (xs[i + 1] - xs[i] > 30) continue;
          const px = (xs[i] + xs[i + 1]) / 2, pz = z + sd * (R + 1.3);
          if (Math.abs(px - 135) < 8 || Math.abs(px - 195) < 8) continue;
          putTree('maple', (i + sd + 2) % 3, px, pz, 0.85, px);
        }
      }
      // the town green: paths, a bandstand, benches, flower beds, trees and lamps
      const G0 = T.green, gy = T.y + 0.04;
      for (const [ax, az, bx, bz] of [[G0.x - G0.hw, G0.z, G0.x + G0.hw, G0.z], [G0.x, G0.z - G0.hd, G0.x, G0.z + G0.hd]]) {
        const L = Math.hypot(bx - ax, bz - az), lx = (bz - az) / L * 1.5, lz = -(bx - ax) / L * 1.5;
        const pts = [[ax - lx, gy, az - lz], [bx - lx, gy, bz - lz], [bx + lx, gy, bz + lz], [ax + lx, gy, az + lz]];
        quad(M.paving, pts, pts.map((q) => [q[0] / 2, q[2] / 2]));
      }
      putProp('gazebo', 0, G0.x, G0.z, T.y, 0);
      for (const [dx, dz] of [[-12, -10], [12, -10], [-12, 10], [12, 10]]) putProp('flowerbed', dx > 0 ? 1 : 0, G0.x + dx, G0.z + dz, T.y, 0);
      for (const [dx, dz, r] of [[-8, -3, 0], [8, -3, 0], [-8, 3, Math.PI], [8, 3, Math.PI], [-3, -14, Math.PI / 2], [3, 14, -Math.PI / 2]]) putProp('parkbench', 0, G0.x + dx, G0.z + dz, T.y, r);
      for (const [dx, dz] of [[-19, -17], [19, -17], [-19, 17], [19, 17], [-20, 0], [20, 6]]) putTree(dx < 0 ? 'oak' : 'maple', (dx + dz) & 1, G0.x + dx, G0.z + dz, 1.05, dx);
      for (const [dx, dz] of [[-3, -8], [3, 8], [-16, 2.5], [16, -2.5]]) putProp('parklamp', 0, G0.x + dx, G0.z + dz, T.y + 0.03, 0);
      // welcome signs at the edges of town, and the way to the city
      if (Env.townSign) { addGroup(Env.townSign('Maple Town'), 40, -61, -Math.PI / 2); addGroup(Env.townSign('Maple Town'), 262, -61, Math.PI / 2); }
      if (Env.roadSign) addGroup(Env.roadSign('City', 'up'), 250, -48.8, -Math.PI / 2);
      for (const st of Plan.BUS.stops) if (st.town) putProp('busstop', 0, st.sx, st.sz, T.y + 0.02, st.rot);
      finishSurfaces(null);
    };

    /* small towns around the city */
    function buildSmallTown(t) {
      const M = streetMats(), y = t.y + 0.035, R = Plan.ST_W / 2, ax = t.axis === 'x', hl = t.len / 2;
      ribbon(M.country, straight(t.street.a[0], t.street.a[1], t.street.b[0], t.street.b[1], y), Plan.ST_W);
      // a square where the road comes in
      const jx = ax ? t.x : t.x + t.roadSide * 0, jz = ax ? t.z : t.z;
      paveRect(M.junction, jx - R, jz - R, jx + R, jz + R, y + 0.003, (u, v) => [u / 10, v / 10]);
      for (const L of t.lots) w.addHouse(L);
      const P = (u, c) => (ax ? [t.x + u, t.z + c] : [t.x + c, t.z + u]);
      // lamps, trees between the lots, signs at both ends, a bench and a mailbox by the shops
      for (let u = -hl + 6, k = 0; u <= hl - 6; u += 20, k++) { const sd = k % 2 ? 1 : -1; if (Math.abs(u) < 6 && sd === t.roadSide) continue; const [x, z] = P(u, sd * (R + 0.9)); putProp('parklamp', 0, x, z, t.y + 0.02, 0); }
      for (let u = -50; u <= 50; u += 20) for (const sd of [-1, 1]) { if (Math.abs(u) < 12 && sd === t.roadSide) continue; const [x, z] = P(u, sd * (R + 4)); putTree(u % 40 ? 'maple' : 'oak', (u / 20 + sd + 8) % 2 | 0, x, z, 0.95, u); }
      // the welcome sign stands beside the road coming in, facing the people arriving
      if (Env.townSign) { const [x, z] = P(-7, t.roadSide * (R + 7)); addGroup(Env.townSign(t.name), x, z, ax ? (t.roadSide > 0 ? 0 : Math.PI) : (t.roadSide > 0 ? Math.PI / 2 : -Math.PI / 2)); }
      const shop = t.lots.find((q) => q.kind === 'shop');
      if (shop) { const sd = -t.roadSide; const [x, z] = P(6.5, sd * (R + 1.5)); putProp('bench', 0, x, z, t.y, ax ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2)); const [mx, mz] = P(-6.5, sd * (R + 1.2)); putProp('mailbox', 0, mx, mz, t.y, ax ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2)); }
    }

    /* country roads: a ribbon that follows the smoothed ground, in 100 m pieces */
    function buildRoad(f) {
      const r = f.road, M = streetMats(), n = Math.max(2, Math.ceil((f.s1 - f.s0) / 4) + 1), S = [];
      for (let i = 0; i < n; i++) {
        const s = f.s0 + (f.s1 - f.s0) * i / (n - 1), [x, z] = Plan.roadAt(r, s);
        // the left direction from the road's direction around this point (smooth at bends)
        const [xa, za] = Plan.roadAt(r, Math.max(0, s - 3)), [xb, zb] = Plan.roadAt(r, Math.min(r.len, s + 3)), L = Math.hypot(xb - xa, zb - za) || 1;
        S.push({ x, z, y: Plan.roadY(r, s) + 0.04, s, lx: (zb - za) / L, lz: -(xb - xa) / L });
      }
      ribbon(M.country, S, Plan.RW);
    }

    /* the hand-made middle */
    const col = new THREE.Color();
    const terrMat = groundMaterial(def);
    w.disposables.push(terrMat);
    let poolDirty = true;
    def.build(w);
    finishOwner(w.stat);
    if (def.water) {
      const wm = Env.water(900, def.water); wm.position.y = WATER; out.add(wm);
      w.disposables.push(wm.geometry);
      w.waterMesh = wm;
    }

    /* ---- tiles ---- */
    const tkey = (tx, tz) => (tx + 1048576) * 2097152 + (tz + 1048576);
    const tileCtx = def.tileMeshes ? { groundTex: makeGroundTex() } : null;
    function terrainMesh(t) {
      const N = TSEG, S = TILE / N, W = N + 3, x0 = t.x0, z0 = t.z0;
      const hs = new Float32Array(W * W);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) hs[j * W + i] = H(x0 + (i - 1) * S, z0 + (j - 1) * S);
      const V = (N + 1) * (N + 1), pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), cols = new Float32Array(V * 3), uvs = new Float32Array(V * 2), surf = new Float32Array(V * 4);
      let v = 0;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, v++) {
        const x = x0 + i * S, z = z0 + j * S, h = hs[(j + 1) * W + i + 1];
        pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
        const nx = hs[(j + 1) * W + i] - hs[(j + 1) * W + i + 2], nz = hs[j * W + i + 1] - hs[(j + 2) * W + i + 1], ny = 2 * S, L = Math.hypot(nx, ny, nz);
        nor[v * 3] = nx / L; nor[v * 3 + 1] = ny / L; nor[v * 3 + 2] = nz / L;
        def.paint(col, x, z, h);
        cols[v * 3] = col.r; cols[v * 3 + 1] = col.g; cols[v * 3 + 2] = col.b;
        uvs[v * 2] = x / 3.5; uvs[v * 2 + 1] = z / 3.5;
        surfaceOf(def, col, x, z, h, surf, v * 4);
      }
      const idx = new Uint16Array(N * N * 6); let q = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, c2 = a + N + 1, d = c2 + 1;
        idx[q++] = a; idx[q++] = c2; idx[q++] = b; idx[q++] = b; idx[q++] = c2; idx[q++] = d;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      g.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, terrMat); mesh.receiveShadow = true;
      return mesh;
    }
    function islandMesh(I) {
      const RINGS = 12, SEGS = 56, DEPTH = I.r * 1.1;
      const pos = [], cols = [], uvs = [], idx = [];
      const nU = makeNoise(Math.round(I.x * 13 + I.z));
      const sf = new Float32Array(4), surfs = [];
      const vtx = (x, y, z, under) => { def.paint(col, x, z, y, under); pos.push(x, y, z); cols.push(col.r, col.g, col.b); uvs.push(x / 3.5, z / 3.5); surfaceOf(def, col, x, z, y, sf, 0); surfs.push(sf[0], sf[1], sf[2], sf[3]); return pos.length / 3 - 1; };
      const top = [];
      for (let j = 0; j <= RINGS; j++) {
        const row = [];
        for (let s = 0; s < SEGS; s++) {
          const a = (s / SEGS) * TAU, rr = (j / RINGS) * (I.r - 0.05);
          const x = I.x + Math.cos(a) * rr, z = I.z + Math.sin(a) * rr;
          row.push(vtx(x, def.islandH(I, x, z, rr), z, 0));
        }
        top.push(row);
      }
      const under = [top[RINGS]];
      const UR = 9;
      for (let j = 1; j <= UR; j++) {
        const row = [], t = j / UR;
        for (let s = 0; s < SEGS; s++) {
          const a = (s / SEGS) * TAU, jag = 1 + 0.28 * nU(Math.cos(a) * 2 + j * 0.7, Math.sin(a) * 2);
          const rr = I.r * Math.pow(1 - t, 0.75) * jag * (j === UR ? 0.02 : 1);
          const x = I.x + Math.cos(a) * rr, z = I.z + Math.sin(a) * rr;
          row.push(vtx(x, I.top - 0.6 - t * DEPTH * (0.8 + 0.3 * nU(Math.cos(a) * 3, Math.sin(a) * 3 + j)), z, 0.2 + t * 0.6));
        }
        under.push(row);
      }
      const strip = (rows) => {
        for (let j = 0; j < rows.length - 1; j++) for (let s = 0; s < SEGS; s++) {
          const a = rows[j][s], b = rows[j][(s + 1) % SEGS], c2 = rows[j + 1][s], d = rows[j + 1][(s + 1) % SEGS];
          idx.push(a, b, c2, b, d, c2);
        }
      };
      strip(top); strip(under);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setAttribute('surf', new THREE.Float32BufferAttribute(surfs, 4));
      g.setIndex(idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, terrMat); mesh.receiveShadow = true; mesh.castShadow = true;
      return mesh;
    }
    // plants for one tile, the same every time the tile is made
    function genPlants(t) {
      const rr = rng(hash2(t.tx, t.tz, seed * 13 + 5) * 4294967296);
      const local = [];
      const okGap = (x, z, gap) => { for (const p of local) { const m = (p.gap + gap) * 0.5; if (Math.abs(p.x - x) < m && Math.abs(p.z - z) < m && Math.hypot(p.x - x, p.z - z) < m) return false; } return gapOK(x, z, gap); };
      for (const o of def.rules) {
        const want = o.per || 0, n = Math.floor(want) + (rr() < want - Math.floor(want) ? 1 : 0);
        if (!n) continue;
        if (o.tile && !o.tile(t.x0, t.z0, TILE)) continue;   // (round 18: a rule that only some tiles can hold, the Coral Reef's)
        const tries = Math.ceil(n * (o.tries || 2.5));
        const variants = o.variants || [0], s0 = o.scale ? o.scale[0] : 0.85, s1 = o.scale ? o.scale[1] : 1.15;
        const minH = o.minH !== undefined ? o.minH : 0.35, maxH = o.maxH !== undefined ? o.maxH : 999, gap = o.gap || 2;
        let placed = 0;
        for (let k = 0; k < tries && placed < n; k++) {
          // draw every random number first so one failed test never changes the rest of the tile
          const x = t.x0 + rr() * TILE, z = t.z0 + rr() * TILE, vi = rr(), sr = rr(), rot = rr() * TAU, m = rr();
          // (round 14: onIce: on the sea ice, at its top)
          const h = o.onIce ? ((w.iceAt && w.iceAt(x, z)) || { top: -1000 }).top : H(x, z);
          if (h < minH || h > maxH) continue;
          if (o.mask && m > o.mask(x, z, h)) continue;
          if (!o.water && Math.hypot(x - spawn[0], z - spawn[1]) < 7) continue;
          if (blockedAt(x, z)) continue;
          if (o.test && !o.test(x, z, h, H, w)) continue;
          if (!okGap(x, z, gap)) continue;
          placeProp(t, o, o.type, variants[(vi * variants.length) | 0], x, z, h, s0 + sr * (s1 - s0), rot);
          local.push({ x, z, gap }); placed++;
        }
      }
    }
    function loadTile(tx, tz, k) {
      const t = newOwner('t' + k); t.tx = tx; t.tz = tz; t.x0 = tx * TILE; t.z0 = tz * TILE;
      if (isl) { for (const I of islandsOf(tx, tz)) { const m = islandMesh(I); out.add(m); t.meshes.push(m); } }
      else { const m = terrainMesh(t); out.add(m); t.meshes.push(m); }
      // round 14: a world's own meshes for the tile (the Arctic Ocean's floes and icebergs)
      if (def.tileMeshes) for (const m of def.tileMeshes(t.x0, t.z0, TILE, tileCtx)) { m.userData.cull = 1; out.add(m); t.meshes.push(m); }
      genPlants(t);
      finishOwner(t);
      w.tiles.set(k, t);
    }
    function dropOwner(o) {
      for (const c of o.cols) removeCollider(c);
      for (const t of o.trees) removeTree(t);
      if (o.spots.length) for (const type of new Set(o.spots)) w.spots[type] = w.spots[type].filter((s) => s.own !== o.key);
      for (const m of o.meshes) { out.remove(m); m.geometry.dispose(); }
      for (const g of o.objs) out.remove(g);
      poolDirty = true;
    }
    function unloadTile(t, k) { dropOwner(t); w.tiles.delete(k); }

    /* ---- landmarks with things in them ---- */
    function buildFeature(f) {
      const own = newOwner(f.key); own.f = f; w.feats.set(f.key, own);
      w.own = own;
      if (f.kind === 'giant') placeProp(own, { spot: 'acorn', spotR: 9 }, 'giant', 0, f.x, f.z, H(f.x, f.z), 1, f.rot);
      else if (f.kind === 'orchard') {
        for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
          const [x, z] = toWorld(f.x, f.z, f.rot, (i - 1) * 10, (j - 1.5) * 10), h = H(x, z);
          if (w.dry(h, 0.5)) placeProp(own, { spot: 'apple', spotR: 2.6 }, 'apple', (i + j) % 2, x, z, h, 1.05 + ((i * 7 + j * 3) % 5) * 0.06, i * 1.7 + j);
        }
      } else if (f.kind === 'farm') buildFarm(f, own);
      else if (f.kind === 'city') buildCityPart(f);
      else if (f.kind === 'park') buildPark(f);
      else if (f.kind === 'stown') buildSmallTown(f.town);
      else if (f.kind === 'road') buildRoad(f);
      w.own = null;
      finishSurfaces(own);
      if (w.bakeStatic) w.bakeStatic(own.objs.slice(), own);
      finishOwner(own);
    }
    // a farm out in the wilds: barn, farmhouse, a paddock with animals and a chicken coop
    function buildFarm(f) {
      const Pt = (lx, lz) => toWorld(f.x, f.z, f.rot, lx, lz);
      const [bx, bz] = Pt(-13, -8); w.addBarn({ x: bx, z: bz, rot: f.rot });
      const [hx, hz] = Pt(17, 13); w.addHouse({ kind: 'house', variant: f.variant, x: hx, z: hz, rot: f.rot + Math.PI });
      const pigs = f.animal > 0.75, goats = !pigs && f.animal > 0.45;
      const [px, pz] = Pt(13, -11);
      const pen = w.addEnclosure({ x: px, z: pz, hw: pigs ? 6 : 10, hd: pigs ? 5 : 8, rot: f.rot, style: pigs ? 'split' : 'rail', gate: 'w', trough: true, shelter: true, mud: pigs, platform: goats, hay: goats });
      const [cx, cz] = Pt(-12, 15);
      const coop = w.addEnclosure({ x: cx, z: cz, hw: 4, hd: 3.2, rot: f.rot, style: 'wire', gate: 'e', coop: true });
      for (let i = 0; i < 4; i++) { const [x, z] = Pt(-2 + i * 2.2, -16 - (i % 2)); placeProp(w.own, { sink: 0.05 }, 'hay', 0, x, z, H(x, z), 1, i); addCollider({ x, z, r: 0.7 }); }
      // the farmer's carrot garden, with traps to keep the pests out
      const [gx, gz] = Pt(1, 6); w.addGarden({ x: gx, z: gz, w: 6, d: 4.5, rot: f.rot });
      for (const lx of [-4.6, 4.6]) { const [x, z] = Pt(1 + lx, 6.5); w.addBoxTrap(x, z, Math.atan2(x - gx, z - gz)); }
      w.events.push({ kind: 'pen', own: w.own.key, pen, sp: pigs ? 'pig' : goats ? 'goat' : 'horse', n: pigs ? 2 : goats ? 3 : 2, kids: pigs ? 2 : 1 });
      w.events.push({ kind: 'pen', own: w.own.key, pen: coop, sp: 'chicken', n: 3, kids: 1 });
    }
    function unbuildFeature(own) {
      dropOwner(own);
      w.blockers = w.blockers.filter((b) => b.own !== own);
      w.gates = w.gates.filter((g) => g.own !== own);
      w.enclosures = w.enclosures.filter((e) => e.own !== own);
      const gone = new Set(w.traps.filter((t) => t.own === own).map((t) => t.obj));
      if (gone.size) w.anims = w.anims.filter((a) => !gone.has(a.group));
      w.traps = w.traps.filter((t) => t.own !== own);
      w.fishTraps = w.fishTraps.filter((t) => t.own !== own);
      w.signals = w.signals.filter((q) => q.own !== own);
      w.benches = w.benches.filter((q) => q.own !== own);
      w.vendors = w.vendors.filter((q) => q.own !== own);
      for (const h of w.houses.filter((q) => q.own === own)) { if (h.room && h.room === w.dynRoom) { dropRoom(h.room); w.dynRoom = null; } }
      w.houses = w.houses.filter((h) => h.own !== own);
      w.lanterns = w.lanterns.filter((l) => !own.objs.includes(l));
      w.feats.delete(own.key);
      w.events.push({ kind: 'gone', own: own.key });
    }

    /* ---- what's drawn: one instanced mesh per plant kind and part, near ones cast shadows ---- */
    const pools = new Map();
    let poolX = 1e9, poolZ = 1e9, poolT = 0, poolFX = 0, poolFZ = 1;
    function makeIM(part, cap, shadow) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, cap);
      im.frustumCulled = false; im.count = 0; im.castShadow = shadow && !!part.castShadow; im.receiveShadow = true;
      if (part.depthMaterial) im.customDepthMaterial = part.depthMaterial;
      if (part.tint) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      out.add(im);
      return im;
    }
    const lists = new Map();
    // plants within reach and not behind the camera (a wide cone, so turning around doesn't show gaps before the next rebuild)
    // things past the fog are hidden, so they cost no draws (merged buildings, surfaces, gates and the like)
    const _cb = new THREE.Box3(), _cs = new THREE.Sphere();
    function cullFar(px, pz, far) {
      const lim = far + 40;
      for (const o of out.children) {
        const u = o.userData;
        if (!u.cull) continue;
        if (!u.cs) {
          if (o.isMesh && !o.matrixAutoUpdate && o.geometry.boundingSphere) { o.updateMatrixWorld(true); _cs.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); }
          else { o.updateMatrixWorld(true); _cb.setFromObject(o); if (_cb.isEmpty()) _cs.set(o.getWorldPosition(new THREE.Vector3()), 2); else _cb.getBoundingSphere(_cs); }
          u.cs = [_cs.center.x, _cs.center.z, _cs.radius];
        }
        o.visible = Math.hypot(u.cs[0] - px, u.cs[1] - pz) - u.cs[2] < lim;
      }
    }
    function rebuildPools(px, pz, far, fx, fz) {
      poolX = px; poolZ = pz; poolFX = fx; poolFZ = fz; poolDirty = false; poolT = 0;
      cullFar(px, pz, far);
      const lim = far + 15, limS = 75, limM = Math.min(lim, 150);
      for (const L of lists.values()) { L.near.length = 0; L.far.length = 0; L.lod.length = 0; }
      const add = (o) => {
        for (const [key, e] of o.items) {
          let L = lists.get(key);
          if (!L) { const pr = Env.prop(e.type, e.variant); lists.set(key, (L = { e, near: [], far: [], lod: [], hasLod: !!(pr.lod && pr.lod.parts && (BIG[e.type] || pr.lodD)), lodD: pr.lodD || LOD_D })); }
          const lm = e.small ? limS : e.mid ? limM : lim;
          for (let i = 0; i < e.xs.length; i++) {
            const dx = e.xs[i] - px, dz = e.zs[i] - pz;
            if (Math.abs(dx) > lm || Math.abs(dz) > lm) continue;
            const d = Math.hypot(dx, dz); if (d > lm) continue;
            if (d > 40 && (dx * fx + dz * fz) < -0.3 * d) continue;
            (L.hasLod && d > L.lodD ? L.lod : BIG[e.type] || d < SHADOW_R ? L.near : L.far).push(e, i);
          }
        }
      };
      add(w.stat);
      for (const t of w.tiles.values()) add(t);
      for (const o of w.feats.values()) add(o);
      const fill = (im, arr, tint) => {
        const a = im.instanceMatrix.array, ca = tint && im.instanceColor ? im.instanceColor.array : null;
        for (let i = 0, n = 0; i < arr.length; i += 2, n++) {
          const e = arr[i], j = arr[i + 1];
          a.set(e.ms.subarray(j * 16, j * 16 + 16), n * 16);
          if (ca) { if (e.cs) ca.set(e.cs.subarray(j * 3, j * 3 + 3), n * 3); else ca.fill(1, n * 3, n * 3 + 3); }
        }
        im.count = arr.length / 2; im.instanceMatrix.needsUpdate = true; if (ca) im.instanceColor.needsUpdate = true;
        im.visible = im.count > 0;   // an empty one would still cost a draw
      };
      for (const [key, L] of lists) {
        const nN = L.near.length / 2, nF = L.far.length / 2, nL = L.lod.length / 2;
        let p = pools.get(key);
        if (!p) {
          if (!nN && !nF && !nL) continue;
          const pr = Env.prop(L.e.type, L.e.variant);
          p = { cap: 0, parts: pr.parts.map((part) => ({ part, near: null, far: null })), lod: L.hasLod ? pr.lod.parts.map((part) => ({ part, im: null })) : [] };
          pools.set(key, p);
        }
        const need = Math.max(nN, nF, nL);
        if (need > p.cap) {
          p.cap = Math.ceil(need * 1.4) + 8;
          for (const q of p.parts) { if (q.near) { out.remove(q.near); q.near.dispose(); out.remove(q.far); q.far.dispose(); } q.near = makeIM(q.part, p.cap, true); q.far = makeIM(q.part, p.cap, false); q.near.name = q.far.name = key; }
          for (const q of p.lod) { if (q.im) { out.remove(q.im); q.im.dispose(); } q.im = makeIM(q.part, p.cap, true); q.im.name = key + ':lod'; }
        }
        for (const q of p.parts) { fill(q.near, L.near, q.part.tint); fill(q.far, L.far, q.part.tint); }
        for (const q of p.lod) fill(q.im, L.lod, q.part.tint);
      }
    }

    /* ---- ground cover: grass blades and flowers generated around the viewer ---- */
    const Gr = Env.grass(def.dryGrass ? { dry: true } : {});
    patchGrass(Gr.material);
    w.cover.push(makeCover({
      geo: Gr.geometry, mat: Gr.material, cap: 9000, cell: 2, radius: 22, fade: true,
      gen(cx, cz, outA) {
        if (cx * 2 > ROOM_X - 40) return;
        const rr = rng(hash2(cx, cz, seed) * 4294967296);
        const [h0, h1] = def.grassH, [t0, t1, l0, l1] = def.grassTint;
        for (let i = 0; i < 64; i++) {
          const x = (cx + rr()) * 2, z = (cz + rr()) * 2, y = H(x, z);
          const d = def.grassAt(x, z, y);
          if (rr() > d) continue;
          const s = h0 + rr() * (h1 - h0);
          // round 11: deeper, more varied greens than before (they read as neon under the sun), a few dry ones
          col.setHSL(t0 + rr() * (t1 - t0) - (rr() < 0.15 ? 0.06 : 0), 0.3 + rr() * 0.22, (l0 + rr() * (l1 - l0)) * 0.48);
          outA.push(x, y - 0.02, z, rr() * TAU, s * (0.55 + rr() * 0.35), s, col.r, col.g, col.b);
        }
      },
    }));
    w.cover[0].kind = 'grass';
    // round 19: fine short grass close to the viewer, between the clumps (a phone gets a smaller ring of it)
    const FG = Env.grassFine && Env.grassFine(!!def.dryGrass);
    if (FG) {
      w.cover.push(makeCover({
        geo: FG, mat: Gr.material, cap: TOUCH ? 2600 : 4200, cell: 1, radius: 9, fade: true,
        gen(cx, cz, outA) {
          if (cx > ROOM_X - 40) return;
          const rr = rng(hash2(cx, cz, seed + 19) * 4294967296);
          const [h0, h1] = def.grassH, [t0, t1, l0, l1] = def.grassTint;
          for (let i = 0; i < 9; i++) {
            const x = cx + rr(), z = cz + rr(), y = H(x, z);
            if (rr() > def.grassAt(x, z, y)) continue;
            const s = (h0 + rr() * (h1 - h0)) * 0.62;
            col.setHSL(t0 + rr() * (t1 - t0), 0.26 + rr() * 0.2, (l0 + rr() * (l1 - l0)) * 0.46);
            outA.push(x, y - 0.015, z, rr() * TAU, 0.13 + rr() * 0.07, s, col.r, col.g, col.b);
          }
        },
      }));
      w.cover[w.cover.length - 1].kind = 'fine';
    }
    // round 19: real wildflowers where the world has them (def.wild: the Land and the Meadow): daisies, dandelions,
    // buttercups, clover and lupines, each kind in its own drifts (its own noise), one instanced mesh per kind
    const WILD = def.wild && Env._k && Env._k.PROPS.wild ? def.wild : null;
    if (WILD) WILD.forEach((o, k) => {
      const F = Env.prop('wild', o.v), nP = makeNoise(seed + 300 + k);
      w.cover.push(makeCover({
        geo: F.parts[0].geometry, mat: F.parts[0].material, cap: TOUCH ? 320 : 500, cell: 4, radius: 28, fade: true,
        gen(cx, cz, outA) {
          if (cx * 4 > ROOM_X - 40) return;
          const rr = rng(hash2(cx, cz, seed + 401 + k * 7) * 4294967296);
          for (let i = 0; i < o.n; i++) {
            const x = (cx + rr()) * 4, z = (cz + rr()) * 4, y = H(x, z);
            const d = def.wildAt(x, z, y) * smooth((nP(x * o.f, z * o.f) - o.th) / 0.22);
            if (rr() > d) continue;
            const c = o.cols[(rr() * o.cols.length) | 0]; col.setRGB(c[0], c[1], c[2]);
            const s = o.s[0] + rr() * (o.s[1] - o.s[0]);
            outA.push(x, y - 0.01, z, rr() * TAU, s, s * (0.85 + rr() * 0.3), col.r, col.g, col.b);
          }
        },
      }));
      w.cover[w.cover.length - 1].kind = 'flower';
    });
    const F = Env.prop('flower', 0);
    if (!WILD) for (const part of F.parts) {
      w.cover.push(makeCover({
        geo: part.geometry, mat: part.material, cap: 1100, cell: 4, radius: 28, shadow: false, fade: true,
        gen(cx, cz, outA) {
          if (cx * 4 > ROOM_X - 40) return;
          const rr = rng(hash2(cx, cz, seed + 99) * 4294967296);
          const fc = def.flowerColors;
          for (let i = 0; i < 18; i++) {
            const x = (cx + rr()) * 4, z = (cz + rr()) * 4, y = H(x, z);
            const d = def.flowersAt(x, z, y);
            if (rr() > d) continue;
            col.setHex(fc[(rr() * fc.length) | 0]).convertSRGBToLinear();
            const s = 1.0 + rr() * 0.7;
            outA.push(x, y - 0.02, z, rr() * TAU, s, s * (0.85 + rr() * 0.4), col.r, col.g, col.b);
          }
        },
      }));
    }
    for (const c of w.cover) out.add(c.mesh);

    /* ---- per frame ---- */
    w.setRoom = (room) => { w.room = room; out.visible = !room; for (const rm of w.rooms) rm.group.visible = rm === room; };
    let sx = 1e9, sz = 1e9;
    const loadR = (far) => Math.min(far + 50, 330);
    // make and drop tiles and landmarks around (px, pz); everything at once after a jump
    function stream(px, pz, R, sync) {
      const t0 = performance.now();
      const need = [];
      const a0 = Math.floor((px - R) / TILE), a1 = Math.floor((px + R) / TILE), b0 = Math.floor((pz - R) / TILE), b1 = Math.floor((pz + R) / TILE);
      for (let tx = a0; tx <= a1; tx++) for (let tz = b0; tz <= b1; tz++) {
        const dx = Math.max(tx * TILE - px, 0, px - (tx + 1) * TILE), dz = Math.max(tz * TILE - pz, 0, pz - (tz + 1) * TILE), d = Math.hypot(dx, dz);
        if (d > R) continue;
        const k = tkey(tx, tz);
        if (!w.tiles.has(k)) need.push([d, tx, tz, k]);
      }
      need.sort((p, q) => p[0] - q[0]);
      for (const [, tx, tz, k] of need) { loadTile(tx, tz, k); if (!sync && performance.now() - t0 > 7) break; }
      for (const [k, t] of w.tiles) {
        const dx = Math.max(t.x0 - px, 0, px - (t.x0 + TILE)), dz = Math.max(t.z0 - pz, 0, pz - (t.z0 + TILE));
        if (Math.hypot(dx, dz) > R + TILE * 0.75) unloadTile(t, k);
      }
      if (!isl) {
        const n = Math.ceil((R + 60) / RS), i0 = Math.floor(px / RS), j0 = Math.floor(pz / RS);
        for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) {
          const f = region(i, j);
          if (f && BUILT[f.kind] && !w.feats.has(f.key) && Math.hypot(f.x - px, f.z - pz) < R + 30) buildFeature(f);
        }
        // fixed places (the city, the small towns, the roads)
        for (const f of def.places || []) if (!w.feats.has(f.key) && Math.hypot(f.x - px, f.z - pz) < R + 30 + f.reach * 0.5) buildFeature(f);
        for (const own of [...w.feats.values()]) {
          const f = own.f;
          if (Math.hypot(f.x - px, f.z - pz) > R + 140 + (f.reach || 0) * 0.5 && !(w.room && w.room.house && w.room.house.own === own)) unbuildFeature(own);
        }
      }
    }
    w.updateView = (camPos, px, pz, far, size) => {
      const inside = !!w.room;
      w.coverK = clamp(size || 1, 0.2, 3);
      if (!inside) {
        const R = loadR(far);
        const jump = Math.hypot(px - sx, pz - sz) > R * 0.5;
        if (jump) { sx = px; sz = pz; }
        else if (Math.hypot(px - sx, pz - sz) > 6) { sx = px; sz = pz; }
        stream(px, pz, R, jump || !w.tiles.size);
        poolT++;
        let fx = px - camPos.x, fz = pz - camPos.z; const fl = Math.hypot(fx, fz);
        if (fl > 0.01) { fx /= fl; fz /= fl; } else { fx = poolFX; fz = poolFZ; }
        if (jump || (poolDirty && poolT > 8) || Math.hypot(px - poolX, pz - poolZ) > 8 || (poolT > 5 && fx * poolFX + fz * poolFZ < 0.9)) rebuildPools(px, pz, far, fx, fz);
        // (round 19: each kind of cover has its own ring: the grass clumps, the fine grass near you, the flowers)
        for (const c of w.cover) c.update(px, pz, c.kind === 'grass' ? clamp(8 + w.coverK * 7, 9, 22) : c.kind === 'fine' ? clamp(4 + w.coverK * 3, 4.5, 9) * (TOUCH ? 0.8 : 1) : clamp(13 + w.coverK * 7, 14, 28));
        if (w.waterMesh) { w.waterMesh.position.x = Math.round(px / 32) * 32; w.waterMesh.position.z = Math.round(pz / 32) * 32; }
      }
    };
    w.coverK = 1;
    // gates swing open when you walk up; door animations ease toward their target
    w.tick = (dt, P) => {
      if (w.life) w.life(dt, P);   // round 18: the Coral Reef's fish and sea turtles (39_reef)
      for (const g of w.gates) {
        if (P && !P.room) {
          const d = Math.hypot(P.pos.x - g.x, P.pos.z - g.z);
          if (d < 2.3 + P.m.radius && P.mode !== 'fly') g.target = 1;
          else if (d > 4 + P.m.radius) g.target = 0;
        } else g.target = 0;
        if (g.t !== g.target) {
          const was = g.t;
          g.t = g.target > g.t ? Math.min(g.target, g.t + dt * 1.6) : Math.max(g.target, g.t - dt * 1.2);
          if (g.obj && Env.setDoors) Env.setDoors(g.obj, smooth(g.t));
          if (g.obj) g.col.off = g.t > 0.3;
          if (G.sound && G.sound.creak && ((was === 0 && g.t > 0) || (was === 1 && g.t < 1))) G.sound.creak(g);
        }
      }
      for (let i = w.anims.length - 1; i >= 0; i--) {
        const a = w.anims[i];
        a.hold -= dt;
        const target = a.hold > 0 ? 1 : 0;
        a.t = target > a.t ? Math.min(1, a.t + dt * a.speed) : Math.max(0, a.t - dt * a.speed * 0.7);
        if (Env.setDoors) Env.setDoors(a.group, smooth(a.t), a.which);
        else if (a.group.userData.door) a.group.userData.door.rotation.y = smooth(a.t) * 1.3;
        if (a.hold <= 0 && a.t <= 0) w.anims.splice(i, 1);
      }
    };
    // hold a door open (open = true) or let it close
    w.doorTo = (group, which, open, speed) => {
      if (!group) return;
      let a = w.anims.find((q) => q.group === group && q.which === which);
      if (!a) { if (!open) return; w.anims.push((a = { group, which, t: 0, hold: 0, speed: 2.2 })); }
      a.hold = open ? 1e9 : 0;
      if (speed) a.speed = speed;
      return a;
    };
    // open a building's door for a while (which = door index, or all of them)
    w.openDoor = (group, hold = 1.2, which, speed = 2.6) => {
      if (!group) return;
      let a = w.anims.find((q) => q.group === group && q.which === which);
      if (!a) w.anims.push((a = { group, which, t: 0, hold, speed }));
      a.hold = Math.max(a.hold, hold);
    };
    /* static batching: houses, fences, kennels, signs and the like are merged into a few big meshes per 128 m cell and
       material, instead of one draw per piece (a street of houses was hundreds of draws). The original groups stay out of
       the scene for the camera's wall test; doors that swing keep their own mesh in a holder at the old spot. */
    const _bm = new THREE.Matrix4(), _bn = new THREE.Matrix3(), _bv = new THREE.Vector3(), _bs = new THREE.Sphere();
    const BAKE_ATTR = { position: 3, normal: 3, uv: 2, color: 3, glow: 1, tint: 1 };
    // materials whose vertex shader moves things relative to the object (sway, flutter, cards, hanging, falling) stay unbaked
    const moves = (mt) => { if (!mt || Array.isArray(mt) || !mt.customProgramCacheKey) return false; const k = String(mt.customProgramCacheKey()).split('|'); return k[0] === 'envmat-s' && (k[3] !== '0' || k[4] !== '0' || k[6] === '1' || k[7] === '1' || k[8] === '1'); };
    w.bakeStatic = (objs, own) => {
      const cells = new Map(), skip = new Set();
      let nIn = 0;
      for (const g of objs) {
        if (!g || !g.userData || !g.userData.bake || g.parent !== out) continue;
        g.updateMatrixWorld(true);
        // swinging doors: keep them as they are, under a holder with their parent's world matrix
        for (const d of (g.userData.doors || [])) {
          const o = d && d.obj; if (!o || !o.parent) continue;
          const hold = new THREE.Group(); hold.matrixAutoUpdate = false; hold.matrix.copy(o.parent.matrixWorld);
          hold.matrixWorld.copy(hold.matrix);
          o.parent.remove(o); hold.add(o); hold.userData.cull = 1; out.add(hold); if (own) own.objs.push(hold);
          o.traverse((m) => skip.add(m));
        }
        let ok = true;
        g.traverse((m) => { if (m.isMesh && !skip.has(m) && (m.isInstancedMesh || m.isSkinnedMesh || m.geometry.attributes.card || m.geometry.attributes.hang || moves(m.material) || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender)) ok = false; });
        if (!ok) { for (const d of (g.userData.doors || [])) if (d && d.obj) skip.delete(d.obj); continue; }
        g.traverse((m) => {
          if (!m.isMesh || skip.has(m) || !m.visible) return;
          const geo = m.geometry, A = geo.attributes;
          const names = Object.keys(A).filter((k) => BAKE_ATTR[k] === A[k].itemSize).sort();
          if (!A.position || names.length !== Object.keys(A).length) return;
          if (!geo.boundingSphere) geo.computeBoundingSphere();
          _bs.copy(geo.boundingSphere).applyMatrix4(m.matrixWorld);
          const ck = Math.floor(_bs.center.x / 128) + ',' + Math.floor(_bs.center.z / 128);
          const key = ck + '|' + m.material.uuid + '|' + names.join(',') + '|' + (m.castShadow ? 1 : 0) + (m.receiveShadow ? 1 : 0);
          let c = cells.get(key);
          if (!c) cells.set(key, (c = { mat: m.material, depth: m.customDepthMaterial || null, cast: m.castShadow, recv: m.receiveShadow, names, parts: [] }));
          c.parts.push({ geo, mw: m.matrixWorld.clone() });
          nIn++;
        });
        out.remove(g);
      }
      let nOut = 0;
      for (const c of cells.values()) {
        let n = 0;
        for (const q of c.parts) n += q.geo.index ? q.geo.index.count : q.geo.attributes.position.count;
        const arr = {}; for (const k of c.names) arr[k] = new Float32Array(n * BAKE_ATTR[k]);
        let o = 0;
        for (const q of c.parts) {
          const geo = q.geo, idx = geo.index ? geo.index.array : null, cnt = idx ? idx.length : geo.attributes.position.count;
          _bm.copy(q.mw); _bn.getNormalMatrix(_bm);
          const flip = _bm.determinant() < 0;
          for (const k of c.names) {
            const src = geo.attributes[k], sz = BAKE_ATTR[k], dst = arr[k];
            for (let i = 0; i < cnt; i++) {
              // keep the winding when a mirror transform flips it
              const t = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i;
              const v = idx ? idx[t] : t, j = (o + i) * sz;
              if (k === 'position') { _bv.fromBufferAttribute(src, v).applyMatrix4(_bm); dst[j] = _bv.x; dst[j + 1] = _bv.y; dst[j + 2] = _bv.z; }
              else if (k === 'normal') { _bv.fromBufferAttribute(src, v).applyMatrix3(_bn).normalize(); dst[j] = _bv.x; dst[j + 1] = _bv.y; dst[j + 2] = _bv.z; }
              else for (let e = 0; e < sz; e++) dst[j + e] = src.array[v * sz + e];
            }
          }
          o += cnt;
        }
        const bg = new THREE.BufferGeometry();
        for (const k of c.names) bg.setAttribute(k, new THREE.BufferAttribute(arr[k], BAKE_ATTR[k]));
        bg.computeBoundingSphere(); bg.computeBoundingBox();
        const mesh = new THREE.Mesh(bg, c.mat);
        mesh.castShadow = c.cast; mesh.receiveShadow = c.recv; if (c.depth) mesh.customDepthMaterial = c.depth;
        mesh.matrixAutoUpdate = false; mesh.updateMatrixWorld(true);
        mesh.userData.cull = 1; out.add(mesh);
        if (own) own.meshes.push(mesh); else w.disposables.push(bg);
        nOut++;
      }
      const st = { meshesIn: nIn, meshesOut: nOut };
      if (!own) w.bakeStats = st;
      return st;
    };
    w.dispose = () => {
      for (const t of w.tiles.values()) for (const m of t.meshes) m.geometry.dispose();
      for (const d of w.disposables) d.dispose();
      for (const c of w.cover) c.mesh.dispose();
      for (const p of pools.values()) { for (const q of p.parts) { if (q.near) { q.near.dispose(); q.far.dispose(); } } for (const q of p.lod || []) if (q.im) q.im.dispose(); }
    };

    /* random ground spots for food and wandering */
    // a point on land (or water when water=true) inside a ring around (cx, cz)
    w.ringPoint = (cx, cz, r0, r1, wantWater, rnd = Math.random) => {
      for (let k = 0; k < 24; k++) {
        const a = rnd() * TAU, d = r0 + (r1 - r0) * Math.sqrt(rnd());
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const h = H(x, z);
        if (h < -100) continue;
        if (wantWater && w.iceAt && w.iceAt(x, z)) continue;   // (round 14: open water, not under the ice)
        if (wantWater ? (!!def.water && h < WATER - 0.55) : w.dry(h)) {
          if (!wantWater) { tmpRing.set(x, 0, z); if (w.collide(tmpRing, 0.3)) continue; }
          return { x, z, h };
        }
      }
      return null;
    };
    const tmpRing = new THREE.Vector3();
    // round 14: a spot on the sea ice (not on top of an iceberg) inside a ring around (cx, cz), for polar bears out on
    // the ice and for an animal that fell in the water and can't swim
    w.icePoint = (cx, cz, r0, r1, rnd = Math.random) => {
      if (!w.iceAt) return null;
      for (let k = 0; k < 24; k++) {
        const a = rnd() * TAU, d = r0 + (r1 - r0) * Math.sqrt(rnd()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const c = w.iceAt(x, z);
        if (!c || c.top < WATER + 0.05 || c.top > WATER + 1.5 || H(x, z) > c.top) continue;
        tmpRing.set(x, 0, z); if (w.collide(tmpRing, 0.4)) continue;
        return { x, z, h: c.top };
      }
      return null;
    };
    // food in town and the city: bread by benches and bakeries, hot dogs by the food carts and diners, pet food outside
    // homes and the pet store (and only there)
    const URBAN = {
      bread: (h) => /bakery|cafe|diner|deli|grocery|general/.test(h.store || h.shop || ''),
      hotdog: (h) => /diner|deli|pizza|grocery/.test(h.store || h.shop || ''),
      petfood: (h) => h.kind === 'house' || /pet|vet/.test(h.store || h.shop || ''),
    };
    function urbanPoint(type, cx, cz, r0, r1) {
      const near = (x, z) => { const d = Math.hypot(x - cx, z - cz); return d > r0 && d < r1; };
      const anchors = [];
      for (const h of w.houses) if (h.door && near(h.door.x, h.door.z) && URBAN[type](h)) anchors.push([h.door.x + Math.sin(h.door.yaw || 0) * 1.6, h.door.z + Math.cos(h.door.yaw || 0) * 1.6, 1.4]);
      if (type === 'bread') for (const b of w.benches || []) if (!b.chair && near(b.x, b.z)) anchors.push([b.x + Math.sin(b.rot) * 1.2, b.z + Math.cos(b.rot) * 1.2, 1.6]);
      if (type === 'hotdog') for (const v of w.vendors || []) if (near(v.x, v.z)) anchors.push([v.x, v.z, 2.5]);
      if (!anchors.length) return null;
      for (let k = 0; k < 6; k++) {
        const [ax, az, rr] = anchors[(Math.random() * anchors.length) | 0], a = Math.random() * TAU, d = 0.4 + Math.random() * rr;
        const x = ax + Math.cos(a) * d, z = az + Math.sin(a) * d, h = H(x, z);
        tmpRing.set(x, 0, z);
        if (w.dry(h, 0.15) && !w.collide(tmpRing, 0.15)) return { x, z, y: w.groundAt ? w.groundAt(x, z, h + 0.3) : h };
      }
      return null;
    }
    // where each kind of food comes from: a spot type (food lies around those spots), or nowhere in particular
    const SPOT_FOOD = { apple: 'apple', acorn: 'acorn', pinecone: 'pinecone', berries: 'berries', carrot: 'carrot', pumpkin: 'pumpkin',
      seeds: 'seeds', corn: 'corn', lettuce: 'lettuce', mushroom: 'mushroom', watermelon: 'watermelon', banana: 'banana', hay: 'hay' };
    // these only show up by their spots (a cornfield, a garden bed, a melon patch, a banana plant, a hay bale)
    const ONLY_AT_SPOTS = { carrot: 1, pumpkin: 1, apple: 1, corn: 1, lettuce: 1, watermelon: 1, banana: 1, hay: 1 };
    // round 14: in a sea world (def.sea) a fish in deep water swims at any depth between the sea floor and the surface
    // (or the ice), not only just under the surface; a third of them still swim near the top for animals that can't dive
    const seaFishY = (x, z) => {
      const lo = H(x, z) + 0.35, hi = Math.min(WATER - 0.22, (w.ceilAt ? w.ceilAt(x, z, H(x, z)) : Infinity) - 0.35);
      if (hi < lo) return null;
      return Math.random() < 0.33 ? Math.max(lo, hi - Math.random() * 0.15) : lerp(lo, hi, Math.random());
    };
    // round 18: the new sea foods. floorPoint: a spot on the bottom of open water inside a ring, shallower than maxD if
    // one turns up; shorePoint: a spot on dry ground just above the water line (a beach), or null
    // (a small food on the ground or the bottom sits on the terrain as its mesh draws it, running straight between the
    // grid points, so it is not hidden in it where the ground curves)
    const meshH = (x, z, h) => {
      const g = TILE / TSEG, gx = Math.floor(x / g) * g, gz = Math.floor(z / g) * g, u = (x - gx) / g, v = (z - gz) / g;
      return Math.max(h, lerp(lerp(H(gx, gz), H(gx + g, gz), u), lerp(H(gx, gz + g), H(gx + g, gz + g), u), v)) + 0.004;
    };
    const floorPoint = (cx, cz, r0, r1, maxD) => {
      let first = null;
      for (let k = 0; k < 4; k++) { const p = w.ringPoint(cx, cz, r0, r1, true); if (!p) continue; if (p.h > WATER - maxD) return p; first = first || p; }
      return first;
    };
    const shorePoint = (cx, cz, r0, r1) => {
      if (!def.water) return null;
      for (let k = 0; k < 40; k++) {
        const a = Math.random() * TAU, d = r0 + (r1 - r0) * Math.sqrt(Math.random()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, h = H(x, z);
        if (h < WATER + 0.04 || h > WATER + 0.7 || (w.iceAt && w.iceAt(x, z))) continue;
        tmpRing.set(x, 0, z); if (w.collide(tmpRing, 0.15)) continue;
        return { x, z, y: meshH(x, z, h) };
      }
      return null;
    };
    w.foodPoint = (type, cx, cz, r0, r1) => {
      // round 18: a world can say where a food turns up (the Coral Reef's sea foods), undefined: the usual places
      if (def.foodPoint) {
        const q = def.foodPoint(type, cx, cz, r0, r1);
        // (it sits on the floor as the mesh draws it, like the other small foods below, keeping any height over the floor)
        if (q && q.h !== undefined) q.y = meshH(q.x, q.z, q.h) + (q.y - q.h);
        if (q !== undefined) return q;
      }
      const spotType = SPOT_FOOD[type];
      // round 18: a crab on a beach by the water line, else in a sea world on the bottom of the shallows (under 6 m);
      // water hyacinth floating at the surface; seagrass, shrimp and clams on the bottom (shrimp a little over it)
      const F18 = FOODS[type];
      if (F18.shore) { const b = shorePoint(cx, cz, r0, r1); if (b || !def.sea) return b; const p = floorPoint(cx, cz, r0, r1, 6); return p && p.h > WATER - 6 ? { x: p.x, z: p.z, y: meshH(p.x, p.z, p.h) } : null; }
      if (F18.float) { const p = w.ringPoint(cx, cz, r0, r1, true); return p ? { x: p.x, z: p.z, y: WATER - 0.03 } : null; }
      if (F18.floor) { const p = floorPoint(cx, cz, r0, r1, 20), L18 = F18.lift; return p ? { x: p.x, z: p.z, y: meshH(p.x, p.z, p.h) + (L18 ? L18[0] + (L18[1] - L18[0]) * Math.random() : 0) } : null; }
      // round 15: manatee. Water plants (plant): eelgrass on the bottom of deep water, or a mat of water lettuce floating
      // at the surface (in the Jungle's river and lagoon, the only world that has them)
      if (FOODS[type].plant) { const p = w.ringPoint(cx, cz, r0, r1, true); if (!p) return null; const bed = p.h < WATER - 1.2 && Math.random() < 0.55; return { x: p.x, z: p.z, y: bed ? p.h : WATER - 0.03 }; }
      if (FOODS[type].water && def.sea) { const p = w.ringPoint(cx, cz, r0, r1, true), y = p && seaFishY(p.x, p.z); return y !== null && y !== undefined ? { x: p.x, z: p.z, y } : null; }
      if (FOODS[type].water) { const p = w.ringPoint(cx, cz, r0, r1, true); return p ? { x: p.x, z: p.z, y: WATER - 0.22 - Math.random() * 0.15 } : null; }
      if (URBAN[type]) return urbanPoint(type, cx, cz, r0, r1);
      // leafy twigs lie under trees
      if (type === 'twigs') {
        for (let k = 0; k < 6; k++) {
          const p = w.ringPoint(cx, cz, r0, r1, false); if (!p) break;
          const t = w.treeNear ? w.treeNear(p.x, p.z, 10) : null; if (!t) continue;
          const a = Math.random() * TAU, d = (t.r || 0.3) + 0.6 + Math.random() * 1.8, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, h = H(x, z);
          tmpRing.set(x, 0, z);
          if (w.dry(h, 0.15) && !w.collide(tmpRing, 0.15)) return { x, z, y: h };
        }
        return null;
      }
      if (spotType && w.spots[spotType]) {
        const list = w.spots[spotType].filter((s) => { const d = Math.hypot(s.x - cx, s.z - cz); return d > r0 - s.r && d < r1 + s.r; });
        if (list.length) {
          for (let k = 0; k < 8; k++) {
            const s = list[(Math.random() * list.length) | 0];
            if (spotType === 'carrot') return { x: s.x, z: s.z, y: s.y };
            const a = Math.random() * TAU, d = (spotType === 'berries' ? 0.75 + Math.random() * 0.35 : 0.5 + Math.sqrt(Math.random()) * 0.9) * (s.r || 1);
            const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, h = H(x, z);
            tmpRing.set(x, 0, z);
            if (w.dry(h, 0.15) && !w.collide(tmpRing, 0.15)) return { x, z, y: h };
          }
        }
        if (ONLY_AT_SPOTS[type]) return null;
      } else if (ONLY_AT_SPOTS[type]) return null;
      const p = w.ringPoint(cx, cz, r0, r1, false);
      if (!p) return null;
      if (type === 'grass' && def.grassAt(p.x, p.z, p.h) < 0.2) return null;
      return { x: p.x, z: p.z, y: p.h };
    };
    // a random point inside a pen, away from its fences
    w.penPoint = (E, pad = 0.8) => { const lx = (Math.random() * 2 - 1) * Math.max(0.2, E.hw - pad), lz = (Math.random() * 2 - 1) * Math.max(0.2, E.hd - pad); const [x, z] = toWorld(E.x, E.z, E.rot || 0, lx, lz); return { x, z, h: H(x, z) }; };
    w.inPen = (E, x, z, pad = 0) => inRect(E, x, z, pad);
    w.toWorld = toWorld;
    w.bakeStatic(out.children.slice());
    return w;
  }

  /* trample: grass near the player flattens so small animals stay visible */
  const PUSH = { value: new THREE.Vector4(0, 0, 0.6, 1) };
  const patchedMats = new WeakSet();
  function patchGrass(mat) {
    if (patchedMats.has(mat)) return; patchedMats.add(mat);
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, rr) => {
      prev(sh, rr);
      sh.uniforms.uPush = PUSH;
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform vec4 uPush;\nvoid main() {')
        .replace('transformed.y -= dot(bend, bend) * hh * 0.35;', `transformed.y -= dot(bend, bend) * hh * 0.35;
    { float pd = length(wb.xz - uPush.xy); float pk = (1.0 - smoothstep(uPush.z * 0.45, uPush.z, pd)) * uPush.w; transformed.y *= 1.0 - pk * 0.78; transformed.xz *= 1.0 + pk * 0.9; }`);
    };
    mat.customProgramCacheKey = () => 'env-grass-push';
    mat.needsUpdate = true;
  }

  function makeCover(o) {
    const mesh = new THREE.InstancedMesh(o.geo, o.mat, o.cap);
    mesh.frustumCulled = false; mesh.count = 0; mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(o.cap * 3).fill(1), 3);
    const cache = new Map(); let last = null, lastR = 0;
    // cells sorted by distance, so the cap trims the far edge evenly
    const RM = Math.ceil(o.radius / o.cell), offs = [];
    for (let dz = -RM; dz <= RM; dz++) for (let dx = -RM; dx <= RM; dx++) { const d = Math.hypot(dx, dz); if (d <= RM + 0.3) offs.push([dx, dz, d]); }
    offs.sort((a, b) => a[2] - b[2]);
    function cell(cx, cz) {
      const k = cx * 65536 + cz; let d = cache.get(k);
      if (!d) { const outA = []; o.gen(cx, cz, outA); d = new Float32Array(outA); cache.set(k, d); if (cache.size > 6000) cache.clear(); }
      return d;
    }
    return {
      mesh,
      update(px, pz, radius) {
        const cx = Math.floor(px / o.cell), cz = Math.floor(pz / o.cell), key = cx * 65536 + cz;
        const R = Math.min(RM, (radius || o.radius) / o.cell);
        if (key === last && R === lastR) return; last = key; lastR = R;
        const a = mesh.instanceMatrix.array, ca = mesh.instanceColor.array;
        let n = 0;
        // round 19 (o.fade): thinner and lower toward the edge of the ring, so the cover fades into the ground
        // instead of ending at a line (and the far part, small on the screen, costs fewer triangles)
        const ccx = (cx + 0.5) * o.cell, ccz = (cz + 0.5) * o.cell, Rm = R * o.cell;
        for (const [dx, dz, dd] of offs) {
          if (dd > R + 0.3 || n >= o.cap) break;
          const d = cell(cx + dx, cz + dz);
          const lim = o.fade ? Math.ceil(d.length / 9 * (1 - 0.6 * smooth((dd - R * 0.45) / (R * 0.55)))) * 9 : d.length;
          for (let i = 0; i < lim && n < o.cap; i += 9) {
            const x = d[i], y = d[i + 1], z = d[i + 2], rot = d[i + 3], c = Math.cos(rot), sn = Math.sin(rot), q = n * 16;
            const fk = o.fade ? 1 - 0.5 * smooth((Math.hypot(x - ccx, z - ccz) - Rm * 0.6) / (Rm * 0.4)) : 1;
            const s = d[i + 4] * fk, sy = d[i + 5] * fk;
            a[q] = c * s; a[q + 1] = 0; a[q + 2] = -sn * s; a[q + 3] = 0;
            a[q + 4] = 0; a[q + 5] = sy; a[q + 6] = 0; a[q + 7] = 0;
            a[q + 8] = sn * s; a[q + 9] = 0; a[q + 10] = c * s; a[q + 11] = 0;
            a[q + 12] = x; a[q + 13] = y; a[q + 14] = z; a[q + 15] = 1;
            ca[n * 3] = d[i + 6]; ca[n * 3 + 1] = d[i + 7]; ca[n * 3 + 2] = d[i + 8];
            n++;
          }
        }
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
      },
    };
  }

  return { build, META, PUSH, ROOM_X, TILE, CORE };
})();
