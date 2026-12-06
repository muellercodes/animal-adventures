/* ---------- core: constants, game data, math helpers ---------- */
const TAU = Math.PI * 2;
const DAY_LEN = 12 * 60, NIGHT_LEN = 10 * 60, CYCLE = DAY_LEN + NIGHT_LEN;
const WATER = 0;
const GRAV = 14;
const SAVE_KEY = 'animal-adventures-v1';
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function hash2(x, z, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// 2D gradient noise, roughly -1..1
function makeNoise(seed) {
  const r = rng(seed), p = new Uint16Array(512), gx = new Float32Array(256), gz = new Float32Array(256);
  const perm = []; for (let i = 0; i < 256; i++) perm.push(i);
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * TAU; gx[i] = Math.cos(a); gz[i] = Math.sin(a); }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, X = xi & 255, Z = zi & 255;
    const u = fade(xf), v = fade(zf);
    const aa = p[X + p[Z]], ab = p[X + p[Z + 1]], ba = p[X + 1 + p[Z]], bb = p[X + 1 + p[Z + 1]];
    const d00 = gx[aa] * xf + gz[aa] * zf, d10 = gx[ba] * (xf - 1) + gz[ba] * zf;
    const d01 = gx[ab] * xf + gz[ab] * (zf - 1), d11 = gx[bb] * (xf - 1) + gz[bb] * (zf - 1);
    return (d00 + (d10 - d00) * u + ((d01 + (d11 - d01) * u) - (d00 + (d10 - d00) * u)) * v) * 1.41;
  };
}
function fbm(n, x, z, oct = 4) { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oct; i++) { s += a * n(x * f + i * 31.7, z * f - i * 17.1); t += a; f *= 2.03; a *= 0.5; } return s / t; }
const linear = (hex) => new THREE.Color(hex).convertSRGBToLinear();

/* ---------- game data ---------- */
const FOODS = {
  apple: { name: 'Apples' }, worm: { name: 'Worms' }, smallfish: { name: 'Small fish', water: true }, fish: { name: 'Fish', water: true },
  grass: { name: 'Grass' }, berries: { name: 'Berries' }, carrot: { name: 'Carrots' }, pinecone: { name: 'Pine cones' }, acorn: { name: 'Acorns' },
  pumpkin: { name: 'Pumpkins' },
  // round 7: more kinds of food (where they show up: 50_world foodPoint)
  seeds: { name: 'Seeds' }, corn: { name: 'Corn' }, lettuce: { name: 'Lettuce' }, mushroom: { name: 'Mushrooms' }, bugs: { name: 'Bugs' },
  twigs: { name: 'Leafy twigs' }, watermelon: { name: 'Watermelon' }, banana: { name: 'Bananas' }, bread: { name: 'Bread' },
  hotdog: { name: 'Hot dogs' }, petfood: { name: 'Pet food' }, hay: { name: 'Hay' },
  // round 10: nectar, a wildflower bloom (for butterflies; 38_food draws it)
  nectar: { name: 'Nectar' },
  // round 11: meat for the big cats, bamboo for pandas, dates for camels (38_food draws them)
  meat: { name: 'Meat' }, bamboo: { name: 'Bamboo' }, dates: { name: 'Dates' },
  // round 14: squid in the Arctic Ocean (38_food draws it)
  squid: { name: 'Squid', water: true },
};
// swim/fly/hop/climb are what the animal can do; swimSpeed and flySpeed are m/s (round 17: swimWild: false, only the
// player's animal of that kind swims; see the cats after the round 16 birds)
// egg: hatches from an egg (shell color); outdoor: when adopted it lives in a pen in the yard instead of inside the house
const SPECIES = {
  duck: { name: 'Duck', many: 'Ducks', eats: ['worm', 'smallfish', 'grass', 'berries', 'bread', 'seeds', 'bugs', 'corn', 'lettuce'], fav: 'smallfish', fly: true, swim: true, swimSpeed: 2.4, flySpeed: 10, egg: 0xdfe8d8, outdoor: true, baby: 'Duckling' },
  swan: { name: 'Swan', many: 'Swans', eats: ['grass', 'smallfish', 'berries', 'bread', 'lettuce', 'corn'], fav: 'grass', fly: true, swim: true, swimSpeed: 2.4, flySpeed: 9, egg: 0xe8e4da, outdoor: true, baby: 'Cygnet' },
  chicken: { name: 'Chicken', many: 'Chickens', eats: ['worm', 'berries', 'acorn', 'grass', 'carrot', 'pumpkin', 'seeds', 'corn', 'bugs', 'bread', 'lettuce', 'watermelon'], fav: 'worm', egg: 0xc8946a, outdoor: true, baby: 'Chick' },
  frog: { name: 'Tree frog', many: 'Tree frogs', eats: ['worm', 'smallfish', 'bugs'], fav: 'worm', swim: true, hop: true, climb: true, swimSpeed: 1.8, hopV: 3.0, baby: 'Froglet' },
  lizard: { name: 'Lizard', many: 'Lizards', eats: ['worm', 'berries', 'apple', 'bugs', 'lettuce', 'banana'], fav: 'worm', climb: true, egg: 0xf0ece0, baby: 'Baby lizard' },
  snake: { name: 'Garter snake', many: 'Garter snakes', eats: ['worm', 'smallfish', 'fish', 'bugs'], fav: 'fish', swim: true, swimSpeed: 1.8, noJump: true, baby: 'Baby snake' },
  bunny: { name: 'Bunny', many: 'Bunnies', eats: ['grass', 'carrot', 'apple', 'berries', 'lettuce', 'hay', 'corn'], fav: 'carrot', hop: true, hopV: 3.3, baby: 'Baby bunny' },
  squirrel: { name: 'Squirrel', many: 'Squirrels', eats: ['acorn', 'pinecone', 'berries', 'apple', 'pumpkin', 'seeds', 'corn', 'mushroom'], fav: 'acorn', hop: true, climb: true, hopV: 2.9, price: 150, baby: 'Baby squirrel' },
  hedgehog: { name: 'Hedgehog', many: 'Hedgehogs', eats: ['worm', 'berries', 'apple', 'bugs', 'petfood', 'mushroom'], fav: 'worm', noJump: true, price: 200, baby: 'Hoglet' },
  turtle: { name: 'Turtle', many: 'Turtles', eats: ['grass', 'berries', 'worm', 'smallfish', 'lettuce', 'mushroom', 'watermelon', 'bugs', 'banana'], fav: 'berries', swim: true, swimSpeed: 2.2, noJump: true, price: 250, egg: 0xf2efe6, baby: 'Baby turtle' },
  pig: { name: 'Pig', many: 'Pigs', eats: ['apple', 'carrot', 'acorn', 'grass', 'pumpkin', 'worm', 'corn', 'bread', 'watermelon', 'mushroom', 'lettuce', 'banana'], fav: 'pumpkin', price: 300, outdoor: true, baby: 'Piglet' },
  goat: { name: 'Goat', many: 'Goats', eats: ['grass', 'apple', 'carrot', 'berries', 'pumpkin', 'hay', 'twigs', 'corn', 'lettuce', 'banana', 'bread'], fav: 'apple', price: 350, outdoor: true, baby: 'Kid goat' },
  fox: { name: 'Fox', many: 'Foxes', eats: ['worm', 'berries', 'apple', 'smallfish', 'bugs', 'hotdog', 'bread'], fav: 'berries', price: 400, hunter: true, baby: 'Fox kit' },
  weasel: { name: 'Weasel', many: 'Weasels', eats: ['worm', 'carrot', 'smallfish', 'berries', 'bugs'], fav: 'carrot', price: 250, baby: 'Weasel kit' },
  otter: { name: 'Otter', many: 'Otters', eats: ['fish', 'smallfish', 'worm', 'bugs'], fav: 'fish', swim: true, swimSpeed: 4.2, price: 450, baby: 'Otter pup' },
  raccoon: { name: 'Raccoon', many: 'Raccoons', eats: ['berries', 'apple', 'worm', 'smallfish', 'acorn', 'pumpkin', 'corn', 'bread', 'hotdog', 'petfood', 'watermelon', 'banana', 'bugs', 'mushroom'], fav: 'apple', climb: true, price: 500, baby: 'Raccoon kit' },
  owl: { name: 'Owl', many: 'Owls', eats: ['worm', 'smallfish', 'bugs'], fav: 'worm', fly: true, nightEyes: true, flySpeed: 8, price: 600, hunter: true, egg: 0xf4f2ee, baby: 'Owlet' },
  deer: { name: 'Deer', many: 'Deer', eats: ['grass', 'acorn', 'apple', 'carrot', 'pumpkin', 'twigs', 'corn', 'mushroom', 'lettuce', 'hay'], fav: 'apple', price: 800, outdoor: true, baby: 'Fawn' },
  parrot: { name: 'Parrot', many: 'Parrots', eats: ['berries', 'apple', 'acorn', 'seeds', 'banana', 'corn', 'watermelon'], fav: 'berries', fly: true, flySpeed: 10, price: 1000, egg: 0xf6f3ec, baby: 'Parrot chick' },
  horse: { name: 'Horse', many: 'Horses', eats: ['grass', 'apple', 'carrot', 'pumpkin', 'hay', 'corn', 'watermelon'], fav: 'carrot', price: 1200, outdoor: true, baby: 'Foal' },
  moose: { name: 'Moose', many: 'Moose', eats: ['grass', 'apple', 'carrot', 'twigs', 'lettuce'], fav: 'grass', swim: true, swimSpeed: 2.2, price: 1500, outdoor: true, baby: 'Moose calf' },
  dog: { name: 'Golden retriever', many: 'Golden retrievers', eats: ['fish', 'apple', 'carrot', 'worm', 'pumpkin', 'petfood', 'hotdog', 'bread', 'watermelon'], fav: 'fish', swim: true, swimSpeed: 2.0, price: 350, baby: 'Puppy' },
  cat: { name: 'Tabby cat', many: 'Tabby cats', eats: ['smallfish', 'fish', 'worm', 'bugs', 'petfood'], fav: 'smallfish', climb: true, price: 300, baby: 'Kitten' },
  // round 7: dog breeds
  lab: { name: 'Black Lab', many: 'Black Labs', eats: ['petfood', 'fish', 'apple', 'carrot', 'worm', 'bread', 'hotdog', 'watermelon'], fav: 'fish', swim: true, swimSpeed: 2.0, price: 350, baby: 'Puppy' },
  dalmatian: { name: 'Dalmatian', many: 'Dalmatians', eats: ['petfood', 'apple', 'carrot', 'worm', 'bread', 'hotdog'], fav: 'petfood', swim: true, swimSpeed: 2.0, price: 450, baby: 'Puppy' },
  husky: { name: 'Husky', many: 'Huskies', eats: ['fish', 'petfood', 'worm', 'apple', 'carrot'], fav: 'fish', swim: true, swimSpeed: 2.0, price: 500, baby: 'Puppy' },
  beagle: { name: 'Beagle', many: 'Beagles', eats: ['petfood', 'hotdog', 'bread', 'apple', 'carrot', 'worm'], fav: 'hotdog', price: 400, baby: 'Puppy' },
  chihuahua: { name: 'Chihuahua', many: 'Chihuahuas', eats: ['petfood', 'apple', 'carrot', 'worm', 'bread'], fav: 'petfood', price: 400, baby: 'Puppy' },
  // round 7: eagle, chickadee, rhino
  // grab: catches fish at the water surface in flight (needs Player.tryEat to allow it while flying low; see the round 7 notes)
  eagle: { name: 'Bald eagle', many: 'Bald eagles', eats: ['fish', 'smallfish', 'hotdog'], fav: 'fish', fly: true, flySpeed: 13, price: 1100, hunter: true, grab: true, egg: 0xf1eee4, outdoor: true, baby: 'Eaglet' },
  chickadee: { name: 'Chickadee', many: 'Chickadees', eats: ['seeds', 'bugs', 'berries', 'worm'], fav: 'seeds', fly: true, flySpeed: 9, hop: true, hopV: 1.5, price: 180, egg: 0xf6f1ec, baby: 'Chickadee chick' },
  rhino: { name: 'Rhino', many: 'Rhinos', eats: ['grass', 'twigs', 'hay', 'lettuce', 'watermelon', 'banana', 'apple'], fav: 'twigs', price: 1600, outdoor: true, baby: 'Rhino calf' },
  // round 7: cats and a hamster
  blackcat: { name: 'Black cat', many: 'Black cats', eats: ['smallfish', 'fish', 'worm', 'bugs', 'petfood'], fav: 'fish', climb: true, price: 300, baby: 'Kitten' },
  orangecat: { name: 'Orange cat', many: 'Orange cats', eats: ['smallfish', 'fish', 'worm', 'bugs', 'petfood'], fav: 'petfood', climb: true, price: 300, baby: 'Kitten' },
  calico: { name: 'Calico cat', many: 'Calico cats', eats: ['smallfish', 'fish', 'worm', 'bugs', 'petfood'], fav: 'smallfish', climb: true, price: 350, baby: 'Kitten' },
  siamese: { name: 'Siamese cat', many: 'Siamese cats', eats: ['smallfish', 'fish', 'worm', 'petfood'], fav: 'smallfish', climb: true, price: 400, baby: 'Kitten' },
  whitecat: { name: 'Fluffy cat', many: 'Fluffy cats', eats: ['fish', 'smallfish', 'petfood', 'worm'], fav: 'fish', climb: true, price: 450, baby: 'Kitten' },
  hamster: { name: 'Hamster', many: 'Hamsters', eats: ['seeds', 'corn', 'carrot', 'lettuce', 'apple', 'berries'], fav: 'seeds', price: 120, baby: 'Hamster pup' },
  // round 7: cockatiel and crocodile
  cockatiel: { name: 'Cockatiel', many: 'Cockatiels', eats: ['seeds', 'berries', 'apple', 'corn', 'lettuce', 'banana'], fav: 'seeds', fly: true, flySpeed: 9, price: 250, egg: 0xf6f3ec, baby: 'Cockatiel chick' },
  crocodile: { name: 'Crocodile', many: 'Crocodiles', eats: ['fish', 'smallfish', 'worm', 'bugs', 'hotdog'], fav: 'fish', swim: true, swimSpeed: 3, noJump: true, outdoor: true, hunter: true, price: 1300, egg: 0xf2efe6, baby: 'Baby crocodile' },
  // round 8: brachiosaurus
  brachiosaurus: { name: 'Brachiosaurus', many: 'Brachiosauruses', eats: ['twigs', 'apple', 'banana', 'pinecone', 'lettuce', 'hay'], fav: 'twigs', outdoor: true, noJump: true, price: 2000, egg: 0xe9e2cf, baby: 'Baby brachiosaurus' },
  // round 10: t. rex
  trex: { name: 'T. rex', many: 'T. rexes', eats: ['hotdog', 'fish', 'smallfish', 'worm', 'bugs'], fav: 'hotdog', outdoor: true, hunter: true, noJump: true, price: 2100, egg: 0xeee8da, baby: 'Baby T. rex' },
  // round 10: giraffe
  giraffe: { name: 'Giraffe', many: 'Giraffes', eats: ['twigs', 'lettuce', 'apple', 'banana', 'hay', 'watermelon'], fav: 'twigs', outdoor: true, noJump: true, price: 1700, baby: 'Giraffe calf' },
  // round 10: polar bear
  polarbear: { name: 'Polar bear', many: 'Polar bears', eats: ['fish', 'smallfish', 'berries', 'hotdog'], fav: 'fish', swim: true, swimSpeed: 2.5, outdoor: true, hunter: true, price: 1400, baby: 'Polar bear cub' },
  // round 10: snow leopard
  snowleopard: { name: 'Snow leopard', many: 'Snow leopards', eats: ['fish', 'smallfish', 'worm', 'hotdog', 'petfood'], fav: 'fish', climb: true, outdoor: true, hunter: true, price: 1200, baby: 'Snow leopard cub' },
  // round 10: saber-toothed cat
  smilodon: { name: 'Saber-toothed cat', many: 'Saber-toothed cats', eats: ['hotdog', 'fish', 'smallfish', 'worm'], fav: 'hotdog', outdoor: true, hunter: true, price: 1500, baby: 'Saber-toothed kitten' },
  // round 10: fruit bat
  bat: { name: 'Fruit bat', many: 'Fruit bats', eats: ['apple', 'banana', 'berries', 'watermelon'], fav: 'banana', fly: true, flySpeed: 8, nightEyes: true, price: 500, baby: 'Bat pup' },
  // round 10: monarch butterfly; its baby is the caterpillar, a hidden species of its own (not in the shop)
  butterfly: { name: 'Monarch butterfly', many: 'Monarch butterflies', eats: ['nectar', 'watermelon', 'banana', 'berries'], fav: 'nectar', fly: true, flySpeed: 4, price: 150, egg: 0xf2ecd2, baby: 'Caterpillar' },
  caterpillar: { name: 'Monarch caterpillar', many: 'Monarch caterpillars', eats: ['lettuce', 'grass', 'twigs'], fav: 'lettuce', noJump: true, hidden: true, price: 150, baby: 'Caterpillar' },
  // round 11: cow
  cow: { name: 'Cow', many: 'Cows', eats: ['grass', 'hay', 'corn', 'apple', 'lettuce', 'carrot'], fav: 'grass', outdoor: true, price: 700, baby: 'Calf' },
  // round 11: camel
  camel: { name: 'Camel', many: 'Camels', eats: ['dates', 'hay', 'grass', 'twigs', 'apple'], fav: 'dates', outdoor: true, price: 1300, baby: 'Camel calf' },
  // round 11: leopard gecko
  gecko: { name: 'Leopard gecko', many: 'Leopard geckos', eats: ['bugs', 'worm'], fav: 'bugs', price: 300, egg: 0xF4F1EA, camNear: 0.8, baby: 'Baby gecko' },
  // round 11: winged cat (round 17: Rosemary renamed it the Flying lava, and it is orange now; the id stays wingcat,
  // which saves, the server's species list and the wild placements use)
  wingcat: { name: 'Flying lava', many: 'Flying lavas', eats: ['smallfish', 'fish', 'worm', 'bugs', 'petfood'], fav: 'smallfish', fly: true, flySpeed: 10, climb: true, price: 900, baby: 'Flying lava kitten' },
  // round 11: unicorn
  unicorn: { name: 'Unicorn', many: 'Unicorns', eats: ['apple', 'carrot', 'grass', 'hay', 'berries'], fav: 'apple', fly: true, flySpeed: 11, outdoor: true, price: 2000, baby: 'Baby unicorn' },
  // round 11: lion
  lion: { name: 'Lion', many: 'Lions', eats: ['meat', 'fish', 'hotdog'], fav: 'meat', outdoor: true, hunter: true, price: 1600, baby: 'Lion cub' },
  // round 11: tiger
  tiger: { name: 'Tiger', many: 'Tigers', eats: ['meat', 'fish', 'hotdog'], fav: 'meat', swim: true, swimSpeed: 2.2, outdoor: true, hunter: true, price: 1700, baby: 'Tiger cub' },
  // round 11: leopard
  leopard: { name: 'Leopard', many: 'Leopards', eats: ['meat', 'fish', 'smallfish', 'hotdog'], fav: 'meat', climb: true, outdoor: true, hunter: true, price: 1300, baby: 'Leopard cub' },
  // round 11: bearded dragon
  beardeddragon: { name: 'Bearded dragon', many: 'Bearded dragons', eats: ['bugs', 'worm', 'lettuce', 'carrot', 'berries'], fav: 'bugs', price: 400, egg: 0xEDE6D2, camNear: 0.8, baby: 'Baby bearded dragon' },
  // round 11: green iguana
  iguana: { name: 'Green iguana', many: 'Green iguanas', eats: ['lettuce', 'berries', 'banana', 'apple', 'twigs'], fav: 'lettuce', climb: true, swim: true, swimSpeed: 2.0, price: 500, egg: 0xF0EBD8, camNear: 0.6, baby: 'Baby iguana' },
  // round 11: chameleon
  chameleon: { name: 'Chameleon', many: 'Chameleons', eats: ['bugs', 'worm'], fav: 'bugs', climb: true, price: 450, egg: 0xEFEADA, camNear: 0.85, baby: 'Baby chameleon' },
  // round 11: komodo dragon (climbBaby: hatchlings live in trees; the game's climbing only reads climb, per species)
  komodo: { name: 'Komodo dragon', many: 'Komodo dragons', eats: ['meat', 'fish', 'hotdog'], fav: 'meat', swim: true, swimSpeed: 1.8, outdoor: true, hunter: true, climbBaby: true, price: 1500, egg: 0xEDE6D4, baby: 'Baby Komodo dragon' },
  // round 11: cheetah
  cheetah: { name: 'Cheetah', many: 'Cheetahs', eats: ['meat', 'fish', 'hotdog'], fav: 'meat', outdoor: true, hunter: true, price: 1400, baby: 'Cheetah cub' },
  // round 11: ocelot
  ocelot: { name: 'Ocelot', many: 'Ocelots', eats: ['meat', 'smallfish', 'fish', 'bugs', 'petfood'], fav: 'smallfish', climb: true, swim: true, swimSpeed: 1.8, price: 600, baby: 'Ocelot kitten' },
  // round 11: giant panda
  panda: { name: 'Giant panda', many: 'Giant pandas', eats: ['bamboo', 'apple', 'carrot', 'lettuce'], fav: 'bamboo', climb: true, outdoor: true, price: 1500, baby: 'Panda cub' },
  // round 13: griffin
  griffin: { name: 'Griffin', many: 'Griffins', eats: ['meat', 'smallfish', 'fish'], fav: 'meat', fly: true, flySpeed: 11, outdoor: true, hunter: true, price: 1800, baby: 'Baby griffin' },
  // round 13: winged lion
  wingedlion: { name: 'Winged lion', many: 'Winged lions', eats: ['meat', 'fish', 'smallfish'], fav: 'meat', fly: true, flySpeed: 11, outdoor: true, hunter: true, price: 1800, baby: 'Winged lion cub' },
  // round 14: narwhal (dive: it can go under the water; aquatic: it never leaves the water and lives only in a sea world;
  // camNear: it is long and low, so the camera comes a little closer)
  narwhal: { name: 'Narwhal', many: 'Narwhals', eats: ['fish', 'smallfish', 'squid'], fav: 'fish', swim: true, dive: true, aquatic: true, noJump: true, swimSpeed: 4.5, price: 1600, camNear: 0.85, baby: 'Narwhal calf' },
  // round 15: zebra (a plains zebra; it grazes like a horse)
  zebra: { name: 'Zebra', many: 'Zebras', eats: ['grass', 'hay', 'apple', 'carrot', 'twigs'], fav: 'grass', outdoor: true, price: 1200, baby: 'Zebra foal' },
};
const STARTERS = ['duck', 'swan', 'chicken', 'frog', 'lizard', 'snake', 'bunny'];
const SHOP = ['squirrel', 'hedgehog', 'weasel', 'turtle', 'pig', 'cat', 'goat', 'dog', 'fox', 'otter', 'raccoon', 'owl', 'deer', 'parrot', 'horse', 'moose'];
// round 7: dog breeds
SHOP.push('lab', 'beagle', 'chihuahua', 'dalmatian', 'husky');
// round 7: cats and a hamster (the hamster is the cheapest animal in the shop); the shop stays in price order
SHOP.push('hamster', 'blackcat', 'orangecat', 'calico', 'siamese', 'whitecat');
SHOP.sort((a, b) => SPECIES[a].price - SPECIES[b].price);
const SMALL_PREY = ['chicken', 'frog', 'lizard', 'bunny', 'squirrel', 'duck', 'hedgehog', 'weasel'];
// round 7: cockatiel and crocodile
SHOP.push('cockatiel', 'crocodile');
SMALL_PREY.push('cockatiel');
// round 7: eagle, chickadee, rhino: each goes into the shop list by its price (the list runs from cheap to dear)
for (const id of ['chickadee', 'eagle', 'rhino']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
SMALL_PREY.push('chickadee', 'hamster');
SMALL_PREY.push('gecko', 'beardeddragon', 'chameleon');   // round 11
SPECIES.chickadee.eggSpeck = [0.72, 0.4, 0.28];   // reddish brown speckles
// round 10: polar bear
SHOP.push('polarbear');
// round 10: snow leopard
SHOP.push('snowleopard');
// round 10: saber-toothed cat
SHOP.push('smilodon');
// round 11: winged cat (round 17: the Flying lava)
SHOP.push('wingcat');
// round 11: unicorn
SHOP.push('unicorn');
// round 11: lion
SHOP.push('lion');
// round 11: tiger
SHOP.push('tiger');
// round 11: leopard
SHOP.push('leopard');
// round 11: bearded dragon
SHOP.push('beardeddragon');
// round 11: green iguana
SHOP.push('iguana');
// round 11: chameleon
SHOP.push('chameleon');
// round 11: komodo dragon
SHOP.push('komodo');
// round 11: cheetah
SHOP.push('cheetah');
// round 11: ocelot
SHOP.push('ocelot');
// round 11: giant panda
SHOP.push('panda');
// round 13: griffin
SHOP.push('griffin');
// round 13: winged lion
SHOP.push('wingedlion');
// round 7: the shop runs from cheap to dear
SHOP.sort((a, b) => SPECIES[a].price - SPECIES[b].price);
// round 8: brachiosaurus (the dearest animal, so it goes last)
SHOP.push('brachiosaurus');
// round 10: fruit bat and monarch butterfly (into the shop list by price)
for (const id of ['bat', 'butterfly']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
// round 10: t. rex
SHOP.push('trex');
// round 10: giraffe (after the price sort, so it sits at the end with the other round 10 animals)
SHOP.push('giraffe');
// round 11: cow
SHOP.push('cow');
// round 11: camel
SHOP.push('camel');
// round 11: leopard gecko
SHOP.push('gecko');
// round 14: narwhal
SHOP.push('narwhal');
// round 15: manatee
// An Amazonian manatee: a slow diver that lives only in the Jungle's river (waters: the world it lives in, instead of
// the sea world; blow: false, it comes up with a quiet breath and no puff of mist). Water plants are its favorite: water
// lettuce floating in mats and eelgrass on the river bottom (38_food draws them; plant: they grow in one place and do
// not swim about like fish).
FOODS.waterplants = { name: 'Water plants', water: true, plant: true };
SPECIES.manatee = { name: 'Manatee', many: 'Manatees', eats: ['lettuce', 'grass', 'waterplants'], fav: 'waterplants', swim: true, dive: true, aquatic: true, noJump: true, swimSpeed: 2.2, price: 1400, camNear: 0.85, baby: 'Manatee calf', waters: 'jungle', blow: false };
SHOP.push('manatee');
// round 15: manatee (end)
// round 15: zebra
SHOP.push('zebra');
// round 16: small and tree birds (a northern cardinal, a blue jay, a ruby-throated hummingbird, a toco toucan and a
// snowy owl). hover: the hummingbird can hang still in the air, fly backwards and drink nectar while hovering (only it
// has the flag; see moveBody and Player in 60_actors and anim.hover in 40_animals). camNear: tiny, so the camera
// comes closer.
Object.assign(SPECIES, {
  cardinal: { name: 'Cardinal', many: 'Cardinals', eats: ['seeds', 'berries', 'bugs', 'corn'], fav: 'seeds', fly: true, flySpeed: 9, hop: true, hopV: 1.7, price: 220, egg: 0xE4E2D6, baby: 'Cardinal chick' },
  bluejay: { name: 'Blue jay', many: 'Blue jays', eats: ['acorn', 'seeds', 'berries', 'bugs', 'corn'], fav: 'acorn', fly: true, flySpeed: 10, hop: true, hopV: 1.9, price: 260, egg: 0xC4D0BA, baby: 'Blue jay chick' },
  hummingbird: { name: 'Hummingbird', many: 'Hummingbirds', eats: ['nectar', 'bugs'], fav: 'nectar', fly: true, hover: true, flySpeed: 7, price: 160, egg: 0xFBFAF6, camNear: 0.8, baby: 'Hummingbird chick' },
  toucan: { name: 'Toucan', many: 'Toucans', eats: ['banana', 'berries', 'apple', 'watermelon', 'bugs'], fav: 'banana', fly: true, flySpeed: 9, hop: true, hopV: 2.2, price: 900, egg: 0xF6F3EC, baby: 'Toucan chick' },
  // (a snowy owl hunts by day as well as at night: it sees well in the dark but is not one of the night animals)
  snowyowl: { name: 'Snowy owl', many: 'Snowy owls', eats: ['meat', 'smallfish', 'fish'], fav: 'meat', fly: true, nightEyes: true, flySpeed: 9, hunter: true, outdoor: true, price: 700, egg: 0xF4F2EA, baby: 'Snowy owlet' },
});
SPECIES.cardinal.eggSpeck = [0.62, 0.5, 0.42];   // gray-brown speckles
SPECIES.bluejay.eggSpeck = [0.55, 0.42, 0.3];    // brown spots
for (const id of ['hummingbird', 'cardinal', 'bluejay', 'snowyowl', 'toucan']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
SMALL_PREY.push('cardinal', 'bluejay', 'hummingbird');
// round 16: small and tree birds (end)
// round 16: big and water birds (flamingo, peafowl, ostrich, penguin, puffin)
// The American flamingo wades in shallow water (no swim: it walks in up to its belly) and flies.
SPECIES.flamingo = { name: 'Flamingo', many: 'Flamingos', eats: ['smallfish', 'waterplants', 'worm', 'seeds'], fav: 'smallfish', fly: true, flySpeed: 11, price: 900, egg: 0xF3F0EA, outdoor: true, baby: 'Flamingo chick' };
SHOP.push('flamingo');
// The emperor penguin swims and dives (dive) but is not aquatic: it walks on land, and a bought one can go anywhere. It
// comes up with no puff of mist (blow: false), and slides on its belly on snow and ice (slide). Wild ones live only in
// the City Zoo's penguin pen (real ones live in Antarctica, which the game does not have).
SPECIES.penguin = { name: 'Emperor penguin', many: 'Emperor penguins', eats: ['fish', 'smallfish', 'squid'], fav: 'fish', swim: true, dive: true, swimSpeed: 3.6, slide: true, blow: false, price: 1200, egg: 0xF1EEE4, outdoor: true, baby: 'Penguin chick' };
SHOP.push('penguin');
// The Atlantic puffin flies, swims and dives (dive, not aquatic, no puff of mist when it comes up).
SPECIES.puffin = { name: 'Atlantic puffin', many: 'Atlantic puffins', eats: ['smallfish', 'fish', 'squid'], fav: 'smallfish', fly: true, swim: true, dive: true, swimSpeed: 2.4, flySpeed: 12, blow: false, price: 400, egg: 0xF4F1EA, eggSpeck: [0.62, 0.55, 0.48], outdoor: true, baby: 'Puffling' };
SHOP.push('puffin');
// The common ostrich cannot fly; it runs very fast (a little under the cheetah) and lives in groups in the Savanna.
SPECIES.ostrich = { name: 'Ostrich', many: 'Ostriches', eats: ['grass', 'seeds', 'berries', 'bugs', 'lettuce'], fav: 'grass', price: 1500, egg: 0xF2EAD2, outdoor: true, noJump: true, baby: 'Ostrich chick' };
SHOP.push('ostrich');
// The Indian peafowl: a boy is a peacock, a girl a peahen (SEX_LOOK). It walks a lot and flies only short hops.
SPECIES.peafowl = { name: 'Peacock', many: 'Peacocks', eats: ['seeds', 'bugs', 'berries', 'corn', 'grass'], fav: 'seeds', fly: true, flySpeed: 7, price: 800, egg: 0xEADCC2, outdoor: true, baby: 'Peachick' };
SHOP.push('peafowl');
// round 16: big and water birds (end)
// round 17: birds (an American robin, a barn owl, a common raven, a robot eagle, a brown kiwi and a dodo). New flags,
// each only on these: silent (the barn owl's wingbeats make no sound), noSick (the robot eagle never gets sick) and
// servo (the robot eagle's wings whir like servos when it flaps; 65_audio).
Object.assign(SPECIES, {
  robin: { name: 'Robin', many: 'Robins', eats: ['worm', 'berries', 'bugs'], fav: 'worm', fly: true, flySpeed: 9, price: 220, egg: 0x9CCFD8, baby: 'Robin chick' },
  barnowl: { name: 'Barn owl', many: 'Barn owls', eats: ['meat', 'bugs', 'worm'], fav: 'meat', fly: true, nightEyes: true, silent: true, flySpeed: 8, hunter: true, outdoor: true, price: 600, egg: 0xF6F4EE, baby: 'Barn owlet' },
  raven: { name: 'Raven', many: 'Ravens', eats: ['meat', 'berries', 'bugs', 'apple', 'hotdog'], fav: 'meat', fly: true, flySpeed: 11, outdoor: true, price: 650, egg: 0xA8C2AE, eggSpeck: [0.42, 0.36, 0.28], baby: 'Raven chick' },
  roboteagle: { name: 'Robot eagle', many: 'Robot eagles', eats: ['fish', 'smallfish', 'hotdog'], fav: 'fish', fly: true, flySpeed: 13, hunter: true, grab: true, noSick: true, servo: true, outdoor: true, price: 1500, egg: 0xC4CAD0, baby: 'Robot eaglet' },
  kiwi: { name: 'Kiwi', many: 'Kiwis', eats: ['worm', 'bugs', 'berries', 'seeds'], fav: 'worm', outdoor: true, price: 400, egg: 0xF4F2EC, baby: 'Kiwi chick' },
  dodo: { name: 'Dodo', many: 'Dodos', eats: ['apple', 'berries', 'seeds', 'banana'], fav: 'apple', outdoor: true, price: 800, egg: 0xF0ECE0, baby: 'Dodo chick' },
});
for (const id of ['robin', 'kiwi', 'barnowl', 'raven', 'dodo', 'roboteagle']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
SMALL_PREY.push('robin', 'kiwi');
// round 17: birds (end)
// round 17: the Chinese dragon (Rosemary: "purple in the middle, blue on top, and pink on the bottom"). A magic animal
// like the unicorn and the griffin: it flies once half grown (with no wings: it swims through the air in waves), swims,
// and hatches from a pearly egg. roam: wild ones now and then fly off on a long flight across their home ground
// (between the Sky Lands' islands, up and down the Jungle river); only the dragon has it (Wild.update in 60_actors).
SPECIES.chinesedragon = { name: 'Chinese dragon', many: 'Chinese dragons', eats: ['fish', 'smallfish', 'apple', 'berries', 'banana'], fav: 'fish', fly: true, flySpeed: 11, swim: true, swimSpeed: 2.6, outdoor: true, roam: true, price: 2000, egg: 0xE6DCF2, eggSpeck: [0.62, 0.5, 0.86], baby: 'Baby dragon' };
SHOP.push('chinesedragon');
// round 17: the Chinese dragon (end)
// round 17: every cat can swim (Rosemary: "want cats to be able to swim"). Real cats do: house cats paddle slowly, big
// cats swim well (the tiger and the ocelot already did, and keep their own numbers). swimWild: false means only your
// own animal swims: wild, zoo and tag-along cats of these kinds keep out of deep water and live and move where they did
// before (60_actors canSwim), so a house cat never wanders into a river by itself.
for (const [id, v] of Object.entries({ cat: 1.4, blackcat: 1.4, orangecat: 1.4, calico: 1.4, siamese: 1.3, whitecat: 1.2, wingcat: 1.5,
  lion: 1.9, leopard: 2.0, cheetah: 1.8, snowleopard: 1.9, smilodon: 1.8, wingedlion: 1.9 })) Object.assign(SPECIES[id], { swim: true, swimSpeed: v, swimWild: false });
// round 17: three more snakes and a wild cat. display: the king cobra rears up and spreads its hood ('rear'), the
// rattlesnake coils and rattles ('rattle'), when it is happy, when it calls and when something big comes near (60_actors
// Wild and poseBody, anim.rear and anim.rattle in 40_animals). newborn: a newborn's size as a part of the grown-up's
// (the game's babies are 0.42 of it; these snakes are born or hatch much smaller). The king cobra hatches from an egg;
// the rattlesnake and the anaconda are born live, like the garter snake. The anaconda swims and dives (not aquatic, no
// puff of mist when it comes up).
Object.assign(SPECIES, {
  kingcobra: { name: 'King cobra', many: 'King cobras', eats: ['meat', 'fish', 'smallfish'], fav: 'meat', swim: true, swimSpeed: 2.0, noJump: true, hunter: true, display: 'rear', newborn: 0.16, price: 900, egg: 0xEEEADC, camNear: 0.75, baby: 'King cobra hatchling' },
  rattlesnake: { name: 'Rattlesnake', many: 'Rattlesnakes', eats: ['meat', 'bugs', 'worm'], fav: 'meat', swim: true, swimSpeed: 1.4, noJump: true, hunter: true, display: 'rattle', newborn: 0.22, price: 500, baby: 'Baby rattlesnake' },
  anaconda: { name: 'Green anaconda', many: 'Green anacondas', eats: ['meat', 'fish', 'smallfish'], fav: 'meat', swim: true, dive: true, swimSpeed: 2.2, noJump: true, blow: false, newborn: 0.16, price: 1300, outdoor: true, hunter: true, camNear: 0.7, baby: 'Baby anaconda' },
  pallascat: { name: "Pallas's cat", many: "Pallas's cats", eats: ['meat', 'bugs', 'worm'], fav: 'meat', climb: true, hunter: true, price: 600, baby: "Pallas's cat kitten" },
});
for (const id of ['rattlesnake', 'pallascat', 'kingcobra', 'anaconda']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
// round 17: the Pallas's cat swims like the other cats (only as your own animal; wild ones keep out of deep water)
Object.assign(SPECIES.pallascat, { swim: true, swimSpeed: 1.4, swimWild: false });
// round 17 (end)
// round 17: prehistoric animals. Dinosaurs hatch from big eggs, like the brachiosaurus and the T. rex. The velociraptor
// is the real one, the size of a big turkey. The pterodactyl (a Pteranodon)
// flies and soars, snatches fish from the water surface in flight (grab), and walks on all fours on the ground;
// soars: a wild one takes off now and then for a short flight over where it lives (60_actors Wild).
Object.assign(SPECIES, {
  triceratops: { name: 'Triceratops', many: 'Triceratops', eats: ['twigs', 'grass', 'hay', 'lettuce', 'apple'], fav: 'twigs', outdoor: true, noJump: true, price: 1900, egg: 0xE6DCC6, baby: 'Baby triceratops' },
  stegosaurus: { name: 'Stegosaurus', many: 'Stegosauruses', eats: ['grass', 'twigs', 'lettuce', 'hay'], fav: 'grass', outdoor: true, noJump: true, price: 1800, egg: 0xE4DDC8, baby: 'Baby stegosaurus' },
  velociraptor: { name: 'Velociraptor', many: 'Velociraptors', eats: ['meat', 'bugs', 'worm', 'smallfish'], fav: 'meat', hunter: true, outdoor: true, price: 1000, egg: 0xEDE6D6, eggSpeck: [0.62, 0.55, 0.46], baby: 'Velociraptor chick' },
  pterodactyl: { name: 'Pterodactyl', many: 'Pterodactyls', eats: ['fish', 'smallfish', 'squid'], fav: 'fish', fly: true, flySpeed: 12, grab: true, soars: true, outdoor: true, price: 1700, egg: 0xEFE9DA, baby: 'Baby pterodactyl' },
});
SHOP.push('triceratops', 'stegosaurus', 'velociraptor', 'pterodactyl');
// round 17: prehistoric animals (end)
const WORLD_ORDER = ['land', 'sky', 'forest', 'swamp', 'jungle', 'meadow', 'snow', 'savanna', 'arctic', 'reef'];   // (round 18: the Coral Reef)
// round 18: with a second sea (the Coral Reef) the narwhal keeps to its own, the Arctic Ocean (waters, as the manatee's)
SPECIES.narwhal.waters = 'arctic';
const PEOPLE_NAMES = ['Maya', 'Leo', 'Nora', 'Sam', 'Ivy', 'Ben', 'Ruth', 'Omar', 'June', 'Eli', 'Hazel', 'Theo', 'Ada', 'Finn'];
const SKIN = ['#F3D3B8', '#E6B691', '#C98E66', '#9A6544', '#6B4430'];
const HAIR = ['#2B1E16', '#5A3A22', '#A8692E', '#D9B66A', '#8B2E1F', '#1E1E1E', '#B8B2A8'];
const SHIRT = ['#3F6FB8', '#C9533A', '#D9A43A', '#7A55A8', '#3E8E6E', '#C9577F', '#E8E2D4', '#55606B'];
const PANTS = ['#2F3E5E', '#4A4A4A', '#6B4A2B', '#2E5A7A', '#6E6A5A'];
const SHOES = ['#2A2A2A', '#5A3A22', '#E8E8E8', '#7A2E2E'];

/* ---------- save state ---------- */
// ages: species -> 0 (newborn) .. 1 (grown up). names: nicknames. homes: species -> the person who adopted it.
const fresh = () => ({ v: 1, d3: true, saved: 0, leaves: 0, owned: [], animal: 'duck', world: 'land', visited: [], time: 120, hunger: 100, x: null, z: null, started: false,
  ages: {}, names: {}, sex: {}, homes: {}, sick: 0, ills: {}, hatched: [], treats: {}, found: [], sound: true, music: true });
const ADULT_AT = 1, FLY_AGE = 0.6;
// round 11: animals cost leaves again (Drew, Nov 2026: earned by playing only, no store, no math), at a fifth of the
// old list prices (SPECIES price) so a new animal takes a play session or two
const priceOf = (id) => Math.max(20, Math.round((SPECIES[id].price || 100) / 50) * 10);
// leaves you earn: per food (more for your favorite and for candy), for finding a world or a place, for growing up and
// for being adopted
const LEAVES = { food: 2, fav: 4, candy: 5, world: 25, place: 15, grown: 50, adopted: 20, treat: 5 };
// round 12: boys and girls. Every animal is a boy ('m') or a girl ('f'), kept in S.sex[id] and switched in the Animals
// menu. Where real animals look different, so do they: for each sex, name (the grown-up's own name), model (its own
// sculpt, game/models/<id><m|f>.json, used when that file is there), horns (antlers or horns, 1 full, 0 none) and size
// (body scale). base is the one the species' own sculpt shows (a new or old save starts with it). Not listed: boys and
// girls look the same.
const SEX_LOOK = {
  lion: { base: 'm', f: { name: 'Lioness', model: true, size: 0.88 } },
  tiger: { base: 'm', f: { name: 'Tigress', size: 0.86 } },
  leopard: { base: 'm', f: { size: 0.86 } }, snowleopard: { base: 'm', f: { size: 0.88 } }, cheetah: { base: 'm', f: { size: 0.93 } },
  ocelot: { base: 'm', f: { size: 0.9 } }, smilodon: { base: 'm', f: { size: 0.9 } }, polarbear: { base: 'm', f: { size: 0.82 } },
  deer: { base: 'm', m: { name: 'Buck' }, f: { name: 'Doe', horns: 0, size: 0.88 } },
  moose: { base: 'm', f: { horns: 0, size: 0.86 } },
  goat: { base: 'm', m: { name: 'Billy goat' }, f: { name: 'Nanny goat', horns: 0.55, size: 0.92 } },
  cow: { base: 'f', m: { name: 'Bull', model: true, size: 1.08 } },
  chicken: { base: 'f', m: { name: 'Rooster', model: true, size: 1.1 }, f: { name: 'Hen' } },
  duck: { base: 'm', f: { model: true } },
  cockatiel: { base: 'm', f: { model: true } },
  chameleon: { base: 'm', f: { model: true, size: 0.82 } },
  swan: { base: 'm', f: { size: 0.92 } },
  eagle: { base: 'f', m: { size: 0.86 } }, owl: { base: 'f', m: { size: 0.88 } },
  giraffe: { base: 'm', f: { size: 0.86 } }, camel: { base: 'm', f: { size: 0.92 } }, panda: { base: 'm', f: { size: 0.9 } },
  crocodile: { base: 'm', f: { size: 0.78 } }, komodo: { base: 'm', f: { size: 0.85 } }, iguana: { base: 'm', f: { size: 0.85 } },
  rhino: { base: 'm', f: { size: 0.94 } },
  // round 13: winged lion (the girl is a winged lioness, the lioness with the same wings)
  wingedlion: { base: 'm', m: { name: 'Winged lion' }, f: { name: 'Winged lioness', model: true, size: 0.88 } },
  // round 14: narwhal (the tusk is the boy's: a girl's tusk bone, the species' horn bone, scales to nothing)
  narwhal: { base: 'm', f: { horns: 0, size: 0.86 } },
  // round 15: zebra (a stallion is a little bigger than a mare; otherwise they look alike)
  zebra: { base: 'm', f: { size: 0.94 } },
  // round 16: a girl cardinal is tan-brown with red tinges (her own colors on the same sculpt); a boy hummingbird has
  // the ruby throat and the forked tail (the girl is the species' own sculpt)
  cardinal: { base: 'm', f: { model: true, size: 0.96 } },
  hummingbird: { base: 'f', m: { model: true, size: 0.92 } },
  // round 16: a girl snowy owl is barred dark brown and bigger; a boy nearly pure white (his own colors on her sculpt)
  snowyowl: { base: 'f', m: { model: true, size: 0.88 } }, toucan: { base: 'm', f: { size: 0.92 } },
  // round 16: a girl flamingo is smaller than a boy; an ostrich hen is gray-brown (her own colors) and a little smaller;
  // a peahen has her own colors, a small crest and no train (the train bones are the species' horn bones)
  flamingo: { base: 'm', f: { size: 0.88 } },
  ostrich: { base: 'm', f: { model: true, size: 0.9 } },
  peafowl: { base: 'm', m: { name: 'Peacock' }, f: { name: 'Peahen', model: true, horns: 0, size: 0.9 } },
  // round 17: a boy king cobra and rattlesnake are bigger than a girl; a girl anaconda is much bigger than a boy
  kingcobra: { base: 'm', f: { size: 0.85 } }, rattlesnake: { base: 'm', f: { size: 0.9 } }, anaconda: { base: 'f', m: { size: 0.7 } },
  pallascat: { base: 'm', f: { size: 0.92 } },
  // round 17: a girl pterodactyl (Pteranodon) is smaller with a much smaller crest (the crest is its horn bone)
  pterodactyl: { base: 'm', f: { horns: 0.45, size: 0.8 } },
};
// round 17: a girl robin is paler (her own colors on the boy's sculpt); a girl barn owl and a girl kiwi are bigger (the
// kiwi's bill longer with her), a boy raven and a boy dodo a little bigger. (The robot eagle: boys and girls alike.)
Object.assign(SEX_LOOK, {
  robin: { base: 'm', f: { model: true } }, barnowl: { base: 'f', m: { size: 0.94 } }, raven: { base: 'm', f: { size: 0.93 } },
  kiwi: { base: 'f', m: { size: 0.85 } }, dodo: { base: 'm', f: { size: 0.9 } },
});
// round 18: new sea foods (Rosemary: "more sea food for manatee and other sea animals"; 38_food draws them, 50_world
// foodPoint says where they turn up). water: they count with the fish (and no one hands them out as a snack or puts
// them in a bowl). plant: it grows in one place (seagrass on the sand, water hyacinth floating). New flags, each only on
// these: floor (on the sea floor or a river bottom: seagrass, shrimp, clams; lift: how high over it, a range in meters),
// float (always floating at the surface: water hyacinth), shore (on a beach by the water line, else in a sea world on
// the sea floor of the shallows: crabs), stay (it stays where it is, no swimming round in circles like a fish; its own
// model moves a little).
Object.assign(FOODS, {
  seagrass: { name: 'Seagrass', water: true, plant: true, floor: true },
  shrimp: { name: 'Shrimp', water: true, floor: true, lift: [0.08, 0.3], stay: true },
  crab: { name: 'Crabs', water: true, shore: true, stay: true },
  clam: { name: 'Clams', water: true, floor: true, stay: true },
  hyacinth: { name: 'Water hyacinth', water: true, plant: true, float: true },
});
// round 18: who eats them, where it is real (each animal keeps its favorite): the manatee water hyacinth and seagrass,
// the narwhal shrimp, the otter crabs, clams and shrimp (sea otters crack clams), the penguin, the puffin and the
// flamingo shrimp, the crocodile and the raccoon crabs
for (const [id, add] of Object.entries({ manatee: ['hyacinth', 'seagrass'], narwhal: ['shrimp'], otter: ['crab', 'clam', 'shrimp'], penguin: ['shrimp'],
  puffin: ['shrimp'], flamingo: ['shrimp'], crocodile: ['crab'], raccoon: ['crab'] })) SPECIES[id].eats.push(...add);
// round 18: the common bottlenose dolphin. A sea animal like the narwhal (aquatic, dive), but quicker. Two new flags,
// each only on it: puff (a smaller, quicker puff of mist than the narwhal's when it blows) and leap (swimming fast at
// the surface, when it is happy after a Call, or on Jump at the surface, it leaps clean out of the water in an arc and
// dives back in with a splash; wild ones leap and porpoise now and then, and come to ride alongside other swimmers:
// 60_actors Leap and Wild). Boys and girls look alike, boys a little bigger. It is last in SPECIES (the pixel check
// builds every species in order).
SPECIES.dolphin = { name: 'Dolphin', many: 'Dolphins', eats: ['fish', 'smallfish', 'squid', 'shrimp'], fav: 'fish', swim: true, dive: true, aquatic: true, noJump: true, leap: true, puff: 0.6, swimSpeed: 6.5, price: 1600, camNear: 0.9, baby: 'Dolphin calf' };
SPECIES.dolphin.waters = 'reef';   // round 18: the dolphin's home world is the Coral Reef
SEX_LOOK.dolphin = { base: 'm', f: { size: 0.93 } };
SHOP.push('dolphin');
// round 18 (end)
// ===== round 20: water birds =====
// A Canada goose, a mandarin duck, a common loon, a great blue heron and a brown pelican (Rosemary: "There should be 100
// different types of birds"). The loon swims and dives like the puffin (dive, no puff of mist when it comes up); the
// heron wades in shallow water like the flamingo (no swim). The goose's display is 'hiss' (when something big comes near,
// it stretches its neck out low and hisses, as the king cobra rears: 60_actors Wild, anim.hiss in 40_animals).
Object.assign(SPECIES, {
  goose: { name: 'Canada goose', many: 'Canada geese', eats: ['grass', 'waterplants', 'seeds', 'corn', 'lettuce'], fav: 'grass', fly: true, swim: true, swimSpeed: 2.4, flySpeed: 12, display: 'hiss', price: 500, egg: 0xF2EEE2, outdoor: true, baby: 'Gosling' },
  mandarin: { name: 'Mandarin duck', many: 'Mandarin ducks', eats: ['waterplants', 'seeds', 'acorn', 'bugs', 'corn'], fav: 'waterplants', fly: true, swim: true, swimSpeed: 2.2, flySpeed: 12, price: 450, egg: 0xF0E8D6, outdoor: true, baby: 'Mandarin duckling' },
  loon: { name: 'Common loon', many: 'Common loons', eats: ['fish', 'smallfish', 'shrimp', 'crab'], fav: 'fish', fly: true, swim: true, dive: true, swimSpeed: 3.0, flySpeed: 13, blow: false, price: 700, egg: 0x7A6A4E, eggSpeck: [0.3, 0.26, 0.2], outdoor: true, baby: 'Loon chick' },
  heron: { name: 'Great blue heron', many: 'Great blue herons', eats: ['fish', 'smallfish', 'worm', 'bugs'], fav: 'fish', fly: true, flySpeed: 9, price: 850, egg: 0xB8D4D2, outdoor: true, baby: 'Heron chick' },
  pelican: { name: 'Brown pelican', many: 'Brown pelicans', eats: ['fish', 'smallfish'], fav: 'fish', fly: true, soars: true, swim: true, swimSpeed: 2.2, flySpeed: 11, price: 950, egg: 0xF2F0EA, outdoor: true, baby: 'Pelican chick' },
});
// round 20 lead: sorted into the Shop by price, as the small birds are
for (const id of ['mandarin', 'goose', 'loon', 'heron', 'pelican']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
SMALL_PREY.push('mandarin');
// a girl mandarin is gray-brown with a white eye ring and no sails or orange whiskers (her own colors on his sculpt;
// the game leaves out his sail and whisker feathers); the others look alike, the boys a little bigger
Object.assign(SEX_LOOK, {
  goose: { base: 'm', f: { size: 0.92 } }, mandarin: { base: 'm', f: { model: true, size: 0.96 } }, loon: { base: 'm', f: { size: 0.9 } },
  heron: { base: 'm', f: { size: 0.93 } }, pelican: { base: 'm', f: { size: 0.9 } },
});
// the wild geese in the Land and the Meadow (built when the game starts, so they shift every later rig's idle pose;
// off only in the pixel check's copy of the build)
const R20_WILD = true;
// round 20: water birds (end)
// ===== round 20: small and pet birds =====
// A house sparrow, an American goldfinch, an eastern bluebird, a pileated woodpecker, a budgerigar and a sulphur-crested
// cockatoo. New flag, only on the woodpecker: trunk (it climbs tree trunks clinging upright, propped on its tail, and
// drums on them; wild ones go to a trunk now and then by themselves: 60_actors Wild, anim.trunk in 40_animals). A girl
// sparrow, goldfinch, bluebird, woodpecker and budgie has her own colors (her coat on the boy's sculpt), a girl cockatoo
// her reddish brown eyes.
Object.assign(SPECIES, {
  sparrow: { name: 'Sparrow', many: 'Sparrows', eats: ['seeds', 'bugs', 'berries', 'bread'], fav: 'seeds', fly: true, flySpeed: 9, hop: true, hopV: 1.6, price: 150, egg: 0xE6E8DC, eggSpeck: [0.5, 0.44, 0.36], baby: 'Sparrow chick' },
  goldfinch: { name: 'Goldfinch', many: 'Goldfinches', eats: ['seeds', 'berries'], fav: 'seeds', fly: true, flySpeed: 9, hop: true, hopV: 1.5, price: 190, egg: 0xDDE8EC, baby: 'Goldfinch chick' },
  bluebird: { name: 'Bluebird', many: 'Bluebirds', eats: ['bugs', 'berries', 'worm'], fav: 'bugs', fly: true, flySpeed: 9, hop: true, hopV: 1.7, price: 230, egg: 0xA8CCE2, baby: 'Bluebird chick' },
  woodpecker: { name: 'Woodpecker', many: 'Woodpeckers', eats: ['bugs', 'berries', 'acorn', 'worm'], fav: 'bugs', fly: true, flySpeed: 10, hop: true, hopV: 2.0, climb: true, trunk: true, outdoor: true, price: 450, egg: 0xF6F4EE, baby: 'Woodpecker chick' },
  budgie: { name: 'Budgie', many: 'Budgies', eats: ['seeds', 'lettuce', 'apple', 'corn'], fav: 'seeds', fly: true, flySpeed: 10, hop: true, hopV: 1.6, price: 200, egg: 0xF6F4EE, baby: 'Budgie chick' },
  cockatoo: { name: 'Cockatoo', many: 'Cockatoos', eats: ['seeds', 'acorn', 'apple', 'berries', 'corn'], fav: 'seeds', fly: true, flySpeed: 10, price: 900, egg: 0xF6F4EE, baby: 'Cockatoo chick' },
});
for (const id of ['sparrow', 'goldfinch', 'budgie', 'bluebird', 'woodpecker', 'cockatoo']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
SMALL_PREY.push('sparrow', 'goldfinch', 'bluebird', 'budgie');
Object.assign(SEX_LOOK, {
  sparrow: { base: 'm', f: { model: true, size: 0.97 } }, goldfinch: { base: 'm', f: { model: true } }, bluebird: { base: 'm', f: { model: true } },
  woodpecker: { base: 'm', f: { model: true, size: 0.94 } }, budgie: { base: 'm', f: { model: true } }, cockatoo: { base: 'm', f: { model: true } },
});
// ===== round 20: small and pet birds (end) =====
// ===== round 20: farm, field and big birds (wild turkey, ring-necked pheasant, California quail, rock pigeon, emu) =====
// The turkey, the pheasant and the quail walk and run and fly only in short bursts of fast beats with glides; the
// pigeon walks with a bobbing head and flies fast; the emu runs fast and cannot fly or jump. New flag, only on these:
// takeoff (a sound as they take off from the ground: 'clap', a pigeon's wings clapping; 'whirr', the whirring wings of
// a flushing turkey, pheasant or quail; 65_audio). A tom turkey fans his tail when he is happy (40_animals).
Object.assign(SPECIES, {
  turkey: { name: 'Wild turkey', many: 'Wild turkeys', eats: ['acorn', 'seeds', 'corn', 'berries', 'bugs'], fav: 'acorn', fly: true, flySpeed: 9, outdoor: true, price: 700, egg: 0xE8D8BC, eggSpeck: [0.55, 0.42, 0.3], takeoff: 'whirr', baby: 'Poult' },
  pheasant: { name: 'Pheasant', many: 'Pheasants', eats: ['seeds', 'corn', 'berries', 'bugs', 'worm'], fav: 'seeds', fly: true, flySpeed: 11, outdoor: true, price: 500, egg: 0xB4A27C, takeoff: 'whirr', baby: 'Pheasant chick' },
  quail: { name: 'California quail', many: 'California quail', eats: ['seeds', 'berries', 'bugs'], fav: 'seeds', fly: true, flySpeed: 9, outdoor: true, price: 220, egg: 0xEEE6D2, eggSpeck: [0.45, 0.35, 0.25], takeoff: 'whirr', baby: 'Quail chick' },
  pigeon: { name: 'Pigeon', many: 'Pigeons', eats: ['seeds', 'corn', 'bread'], fav: 'seeds', fly: true, flySpeed: 13, price: 180, egg: 0xF6F4EE, takeoff: 'clap', baby: 'Squab' },
  emu: { name: 'Emu', many: 'Emus', eats: ['berries', 'seeds', 'grass', 'bugs'], fav: 'berries', outdoor: true, noJump: true, price: 1300, egg: 0x2E4A3A, baby: 'Emu chick' },
});
for (const id of ['pigeon', 'quail', 'pheasant', 'turkey', 'emu']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
SMALL_PREY.push('quail', 'pigeon');
// a turkey hen is smaller and brown (her own colors on the tom's sculpt), with no beard and no display; a pheasant hen
// is mottled buff-brown with a shorter tail; a quail hen has a plainer face and a smaller plume. Pigeons and emus: boys
// and girls alike.
Object.assign(SEX_LOOK, {
  turkey: { base: 'm', m: { name: 'Wild turkey' }, f: { name: 'Turkey hen', model: true, size: 0.7 } },
  pheasant: { base: 'm', f: { name: 'Pheasant hen', model: true, size: 0.85 } },
  quail: { base: 'm', f: { model: true, size: 0.97 } },
});
// ===== round 20: farm, field and big birds (end) =====
// ===== round 20: special birds (a phoenix, an Archaeopteryx, a peregrine falcon and a herring gull) =====
// New flag, only on the falcon: stoop (flying high and holding Down it folds its wings and dives steeply, much faster
// than any other flier: stoopWant, moveBody and poseBody in 60_actors, anim.stoop in 40_animals).
Object.assign(SPECIES, {
  falcon: { name: 'Peregrine falcon', many: 'Peregrine falcons', eats: ['meat', 'fish', 'smallfish'], fav: 'meat', fly: true, flySpeed: 14, hunter: true, stoop: true, outdoor: true, price: 900, egg: 0xD9A88A, eggSpeck: [0.55, 0.22, 0.12], baby: 'Eyass' },
  gull: { name: 'Herring gull', many: 'Herring gulls', eats: ['fish', 'smallfish', 'crab', 'clam', 'shrimp', 'bread', 'hotdog', 'apple'], fav: 'fish', fly: true, swim: true, swimSpeed: 2.2, flySpeed: 11, outdoor: true, price: 300, egg: 0xA89E78, eggSpeck: [0.25, 0.2, 0.15], baby: 'Gull chick' },
});
// (a girl peregrine is bigger than a boy and looks the same)
Object.assign(SEX_LOOK, { falcon: { base: 'm', f: { size: 1.15 } } });
// The phoenix (Rosemary loves fiery animals): a magic bird of fire like the griffin; it hatches from a golden egg. The
// Archaeopteryx, the "dinosaur bird": a clumsy flier that climbs tree trunks with its wing claws (climb).
Object.assign(SPECIES, {
  phoenix: { name: 'Phoenix', many: 'Phoenixes', eats: ['berries', 'apple', 'seeds', 'nectar'], fav: 'berries', fly: true, flySpeed: 13, outdoor: true, price: 1800, egg: 0xF0B040, eggSpeck: [0.85, 0.3, 0.1], baby: 'Phoenix chick' },
  archaeopteryx: { name: 'Archaeopteryx', many: 'Archaeopteryxes', eats: ['bugs', 'meat', 'worm'], fav: 'bugs', fly: true, flySpeed: 8, climb: true, outdoor: true, price: 1200, egg: 0xEDE6D6, eggSpeck: [0.6, 0.55, 0.46], baby: 'Archaeopteryx chick' },
});
// round 20 lead: sorted into the Shop by price, as the other round 20 birds are
for (const id of ['gull', 'falcon', 'archaeopteryx', 'phoenix']) { let i = SHOP.length; while (i > 0 && SPECIES[SHOP[i - 1]].price > SPECIES[id].price) i--; SHOP.splice(i, 0, id); }
// ===== round 20: special birds (end) =====
// round 20: the Shop's Birds filter. Every bird in the game (the 24 from before round 20 and round 20's twenty, listed
// here so the four round 20 helpers need no flag of their own); a later bird can also say bird: true in its SPECIES entry.
const BIRD_IDS = ['duck', 'swan', 'chicken', 'owl', 'parrot', 'eagle', 'chickadee', 'cockatiel', 'cardinal', 'bluejay', 'hummingbird', 'toucan',
  'snowyowl', 'flamingo', 'penguin', 'puffin', 'ostrich', 'peafowl', 'robin', 'barnowl', 'raven', 'roboteagle', 'kiwi', 'dodo',
  'turkey', 'pheasant', 'quail', 'pigeon', 'emu', 'goose', 'mandarin', 'loon', 'heron', 'pelican',
  'sparrow', 'goldfinch', 'bluebird', 'woodpecker', 'budgie', 'cockatoo', 'phoenix', 'archaeopteryx', 'falcon', 'gull'];
const isBird = (id) => BIRD_IDS.includes(id) || !!(SPECIES[id] && SPECIES[id].bird);
const sexLook =(id, sex) => (SEX_LOOK[id] && SEX_LOOK[id][sex]) || null;
const sexOf = (id) => (S.sex && (S.sex[id] === 'm' || S.sex[id] === 'f') ? S.sex[id] : (SEX_LOOK[id] && SEX_LOOK[id].base) || 'f');
// the grown-up's name for a boy or a girl ("Lioness", "Rooster"), else the species' own name
const sexName = (id, sex) => { const L = sexLook(id, sex); return (L && L.name) || SPECIES[id].name; };
const sexSize = (id, sex) => { const L = sexLook(id, sex); return (L && L.size) || 1; };
const ageOf = (sp) => (S.ages[sp] === undefined ? 1 : S.ages[sp]);
const nameOf = (sp) => S.names[sp] || SPECIES[sp].name;
const stageName = (sp) => {
  const a = ageOf(sp);
  // round 10: a butterfly is a caterpillar until it makes its chrysalis (at FLY_AGE), then a grown butterfly
  if (sp === 'butterfly') return a < FLY_AGE ? SPECIES[sp].baby : SPECIES[sp].name;
  return a < 0.4 ? SPECIES[sp].baby : a < 1 ? 'Young ' + SPECIES[sp].name.toLowerCase() : SPECIES[sp].name;
};
// what day of the year is it (for holidays)
const TODAY = (() => { const m = /date=(\d{4}-\d{2}-\d{2})/.exec(location.hash); return m ? new Date(m[1] + 'T12:00:00') : /assets/.test(location.hash) ? new Date(2026, 6, 1, 12) : new Date(); })();
const HOLIDAY = (() => { const m = TODAY.getMonth() + 1, d = TODAY.getDate(); if (m === 10 || (m === 11 && d <= 2)) return 'halloween'; return null; })();
const AUTUMN = (() => { const m = TODAY.getMonth() + 1, d = TODAY.getDate(); return (m === 9 && d >= 20) || m === 10 || (m === 11 && d <= 20); })();
const S = fresh();
