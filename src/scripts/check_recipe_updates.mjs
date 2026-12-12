// src/scripts/check_recipe_updates.mjs
// Compares the saved recipe files with Wowhead's live profession lists, bypassing the page cache.
// Usage: node src/scripts/check_recipe_updates.mjs [--version forever|tbc|vanilla] [--apply]
// Without --apply it only reports. With --apply it rewrites materials, output quantity and skill colors
// of changed recipes in place, so every other field (sources, manual fixes) is kept.
// Station and tool crafts keep their saved skill colors.
// Materials listed in src/data/recipes/overrides/<version>.json are kept while Wowhead still shows the old ones.

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

puppeteer.use(StealthPlugin());

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RECIPES_DIR = path.join(__dirname, '..', 'data', 'recipes');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const versionArg = args[args.indexOf('--version') + 1];
const versionDir = args.includes('--version') ? versionArg : 'forever';
const WOWHEAD_PATH = { forever: 'forever', tbc: 'tbc', vanilla: 'classic' }[versionDir];
const FILTER = versionDir === 'vanilla' ? '?filter=20:21;1:5;0:11400' : '?filter=20;1;0';

function listUrl(profession) {
  const group = profession === 'cooking' ? 'secondary-skills' : 'professions';
  return `https://www.wowhead.com/${WOWHEAD_PATH}/spells/${group}/${profession}${FILTER}`;
}

function extractBalanced(str, start, open, close) {
  let depth = 0;
  for (let i = start; i < str.length; i++) {
    if (str[i] === open) depth++;
    else if (str[i] === close && --depth === 0) return str.slice(start, i + 1);
  }
  return null;
}

function parseSpells(html) {
  const marker = 'var listviewspells = ';
  const idx = html.indexOf(marker);
  if (idx === -1) throw new Error('no listviewspells on page');
  return new Function('return ' + extractBalanced(html, idx + marker.length, '[', ']'))();
}

function live(spell) {
  const materials = {};
  for (const [id, qty] of spell.reagents || []) if (id && qty > 0) materials[String(id)] = qty;
  const c = spell.colors || [];
  return {
    materials,
    quantity: spell.creates?.[0] ? spell.creates[1] ?? 1 : null,
    difficulty: { orange: c[0] ?? null, yellow: c[1] ?? null, green: c[2] ?? null, gray: c[3] ?? null },
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => Number(a) - Number(b)));

async function main() {
  const files = (await fs.readdir(path.join(RECIPES_DIR, versionDir)))
    .filter((f) => f.endsWith('.json') && !f.endsWith('_items.json') && f !== 'craft-tools.json');
  const professions = files.map((f) => f.replace('.json', ''));
  let overrides = {};
  try {
    overrides = JSON.parse(await fs.readFile(path.join(RECIPES_DIR, 'overrides', `${versionDir}.json`), 'utf8')).recipes ?? {};
  } catch {
    // No overrides for this version.
  }
  const waiting = [];

  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const report = {};
  try {
    const page = await browser.newPage();
    await page.goto(listUrl(professions[0]), { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => document.documentElement.innerHTML.includes('listviewspells'), { timeout: 60000 });

    for (const profession of professions) {
      const html = await page.evaluate(async (url) => (await fetch(url, { credentials: 'include', cache: 'no-store' })).text(), listUrl(profession));
      let spells;
      try {
        spells = parseSpells(html);
      } catch (err) {
        console.log(`${profession}: could not read Wowhead (${err.message})`);
        continue;
      }
      const byId = new Map(spells.map((s) => [s.id, s]));
      const filePath = path.join(RECIPES_DIR, versionDir, `${profession}.json`);
      const recipes = JSON.parse(await fs.readFile(filePath, 'utf8'));
      const changes = [];
      for (const recipe of recipes) {
        const spell = byId.get(recipe.id);
        if (!spell) continue;
        const now = live(spell);
        const diff = {};
        const override = overrides[recipe.id];
        if (override && same(sortKeys(override.wowheadBefore), sortKeys(now.materials))) {
          // Wowhead has not caught up with the announced change yet.
          waiting.push(`${recipe.id} ${recipe.name}`);
        } else if (!same(sortKeys(recipe.materials || {}), sortKeys(now.materials))) {
          diff.materials = [recipe.materials, now.materials];
        }
        if (recipe.produces && now.quantity != null && recipe.produces.quantity !== now.quantity) diff.quantity = [recipe.produces.quantity, now.quantity];
        // Crafting stations and tools list green equal to gray on Wowhead; the saved colors for those were set by hand.
        const station = now.difficulty.green != null && now.difficulty.green === now.difficulty.gray;
        if (!station && Object.values(now.difficulty).some((v) => v != null) && !same(recipe.difficulty, now.difficulty)) diff.difficulty = [recipe.difficulty, now.difficulty];
        if (Object.keys(diff).length === 0) continue;
        changes.push({ id: recipe.id, name: recipe.name, ...diff });
        if (apply) {
          if (diff.materials) recipe.materials = now.materials;
          if (diff.quantity) recipe.produces.quantity = now.quantity;
          if (diff.difficulty) {
            recipe.difficulty = now.difficulty;
            recipe.minSkill = now.difficulty.orange ?? recipe.minSkill;
          }
        }
      }
      const saved = new Set(recipes.map((r) => r.id));
      const missing = spells.filter((s) => !saved.has(s.id) && s.colors?.some((v) => v != null)).map((s) => `${s.id} ${s.name}`);
      const gone = recipes.filter((r) => !byId.has(r.id)).map((r) => `${r.id} ${r.name}`);
      report[profession] = { live: spells.length, saved: recipes.length, changes, notSaved: missing, notOnWowhead: gone };
      console.log(`${profession}: ${changes.length} changed, ${missing.length} on Wowhead but not saved, ${gone.length} saved but not on Wowhead`);
      if (apply && changes.length) await fs.writeFile(filePath, JSON.stringify(recipes, null, 2));
    }
  } finally {
    await browser.close();
  }
  if (waiting.length) console.log(`${waiting.length} overridden recipes still show the old materials on Wowhead`);
  const updated = Object.keys(overrides).length - waiting.length;
  if (Object.keys(overrides).length && updated > 0) console.log(`${updated} overridden recipes no longer show the old materials on Wowhead. Remove them from the overrides file once they match.`);
  report.waitingForWowhead = waiting;
  const out = path.join(__dirname, '..', 'data', '.wowhead-cache', `recipe-check-${versionDir}.json`);
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  console.log(`Report: ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
