/**
 * Builds src/data/trainers/trainers.json: profession trainers found in the cached Wowhead pages,
 * with zone and coordinates from Wowhead's NPC tooltip service, and downloads the zone maps to public/maps.
 * Usage: node src/scripts/build_trainers.mjs
 */
import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const cacheDir = path.join(root, '.wowhead-cache');

const PROFESSIONS = [
  ['Alchemy', /Alchemist|Alchemy/],
  ['Blacksmithing', /Blacksmith/],
  ['Cooking', /Cook/],
  ['Enchanting', /Enchant/],
  ['Engineering', /Engineer/],
  ['Jewelcrafting', /Jewelcraft/],
  ['Leatherworking', /Leatherwork/],
  ['Tailoring', /Tailor/],
];
/** Titles that name a rank, plus the plain "<Profession> Trainer" titles. Specialization masters are left out. */
const TITLE = /^(?:(Journeyman|Expert|Artisan|Master) (?:Alchemist|Blacksmith(?:ing)?|Leatherwork(?:er|ing)|Tailor|Enchanter|Engineer|Cook|Jewelcrafter)(?: Trainer)?|(?:Alchemy|Blacksmithing|Cooking|Enchanting|Engineering|Jewelcrafting|Leatherworking|Tailoring) Trainer(?: & Supplies)?)$/;

/** The object that encloses `index`, if it parses as JSON. */
function enclosingObject(html, index) {
  let depth = 0;
  let start = index;
  for (; start > 0; start--) {
    if (html[start] === '}') depth++;
    else if (html[start] === '{') {
      if (!depth) break;
      depth--;
    }
  }
  let end = start;
  let open = 0;
  for (; end < html.length; end++) {
    if (html[end] === '{') open++;
    else if (html[end] === '}' && !--open) break;
  }
  try {
    return JSON.parse(html.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** In-game map ids by zone name. The two listed here are not mentioned by the cached pages. */
const uiMapIds = new Map([['Teldrassil', 1438], ['Stonetalon Mountains', 1442]]);
const found = new Map();
for (const file of await readdir(cacheDir)) {
  if (!file.endsWith('.html')) continue;
  const html = await readFile(path.join(cacheDir, file), 'utf8');
  for (const match of html.matchAll(/var g_mapperData = (\{.*?\});/g)) {
    try {
      for (const floors of Object.values(JSON.parse(match[1]))) {
        for (const floor of Object.values(floors)) if (floor.uiMapId) uiMapIds.set(floor.uiMapName, floor.uiMapId);
      }
    } catch {
      // Not every page embeds plain JSON.
    }
  }
  for (const match of html.matchAll(/"tag":"([^"]*)"/g)) {
    const title = TITLE.exec(match[1]);
    if (!title) continue;
    const npc = enclosingObject(html, match.index);
    if (!npc?.id || !npc.name || found.has(npc.id)) continue;
    const profession = PROFESSIONS.find(([, pattern]) => pattern.test(match[1]))?.[0];
    if (profession) found.set(npc.id, { id: npc.id, name: npc.name, title: match[1], rank: title[1] ?? null, profession, react: npc.react ?? [] });
  }
}

/**
 * Cooking has no trainers for its higher ranks. Expert comes from a book and Artisan from a quest.
 * `serves` is the rank the entry is shown for, and `link` is the item or quest page.
 * Vendors and the quest giver per https://www.wowhead.com/forever/item=16072 and https://www.wowhead.com/forever/quest=6610.
 */
const COOKING_RANKS = [
  { id: 3955, name: 'Shandrina', title: 'Sells the Expert Cookbook', react: [1, null], serves: 'Expert', directions: 'Buy the Expert Cookbook and use it. Requires Cooking 125.', link: { label: 'Expert Cookbook', url: 'https://www.wowhead.com/forever/item=16072/expert-cookbook' } },
  { id: 12033, name: 'Wulan', title: 'Sells the Expert Cookbook', react: [null, 1], serves: 'Expert', directions: 'Buy the Expert Cookbook and use it. Requires Cooking 125.', link: { label: 'Expert Cookbook', url: 'https://www.wowhead.com/forever/item=16072/expert-cookbook' } },
  { id: 8125, name: 'Dirge Quikcleave', title: 'Quest giver', react: [0, 0], serves: 'Artisan', directions: 'Complete the quest Clamlette Surprise.', link: { label: 'Clamlette Surprise', url: 'https://www.wowhead.com/forever/quest=6610/clamlette-surprise' } },
];
for (const entry of COOKING_RANKS) found.set(entry.id, { ...entry, rank: null, profession: 'Cooking' });

async function tooltip(game, kind, id) {
  const response = await fetch(`https://nether.wowhead.com/${game}/tooltip/${kind}/${id}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${game} ${kind} ${id}: HTTP ${response.status}`);
  return response.json();
}

const zoneNames = new Map();
async function zoneName(game, id) {
  if (!zoneNames.has(id)) zoneNames.set(id, (await tooltip(game, 'zone', id))?.name ?? null);
  return zoneNames.get(id);
}

/** The zone comes from the map data. The tooltip rows name the NPC's faction, which can differ. */
async function location(game, id) {
  const data = await tooltip(game, 'npc', id);
  const point = Object.values(data?.map?.coords ?? {})[0]?.[0];
  if (!point) return null;
  const zone = await zoneName(game, data.map.zone);
  return zone ? { zone, zoneId: data.map.zone, x: point[0], y: point[1] } : null;
}

/** Trainers inside an instance have no map data, so they point at the entrance instead. */
const ENTRANCES = {
  // Annora, inside Uldaman. Entrance coordinates from zockify.com/classic/dungeons/uldaman.
  11073: {
    zone: 'Badlands',
    zoneId: 3,
    x: 42.6,
    y: 12.2,
    entrance: 'Uldaman',
    directions: 'Annora is inside the Uldaman dungeon',
  },
};
uiMapIds.set('Badlands', 1418);

const trainers = [];
const unplaced = [];
for (const npc of [...found.values()].sort((a, b) => a.id - b.id)) {
  const places = {};
  for (const game of ['forever', 'tbc']) {
    const place = ENTRANCES[npc.id] ? { ...ENTRANCES[npc.id] } : await location(game, npc.id);
    if (place) places[game] = place;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (Object.keys(places).length) trainers.push({ ...npc, places });
  else unplaced.push(`${npc.name} (${npc.id})`);
}

const places = trainers.flatMap((trainer) => Object.values(trainer.places));
for (const place of places) place.uiMapId = uiMapIds.get(place.zone) ?? null;

const mapDir = path.join(root, '..', '..', 'public', 'maps');
await mkdir(mapDir, { recursive: true });
const mapped = new Set();
for (const zoneId of new Set(places.map((place) => place.zoneId))) {
  for (const game of ['classic', 'tbc']) {
    const response = await fetch(`https://wow.zamimg.com/images/wow/${game}/maps/enus/normal/${zoneId}.jpg`);
    if (!response.ok) continue;
    await writeFile(path.join(mapDir, `${zoneId}.jpg`), Buffer.from(await response.arrayBuffer()));
    mapped.add(zoneId);
    break;
  }
}
for (const place of places) place.map = mapped.has(place.zoneId);
const missing = (key) => [...new Set(places.filter((place) => !place[key]).map((place) => place.zone))].join(', ') || 'none';
console.log(`no UiMapID: ${missing('uiMapId')}; no map image: ${missing('map')}`);

await writeFile(path.join(root, 'trainers', 'trainers.json'),`[\n${trainers.map((trainer) => `  ${JSON.stringify(trainer)}`).join(',\n')}\n]\n`);
console.log(`${trainers.length} trainers written; no location for ${unplaced.length}: ${unplaced.join(', ')}`);
