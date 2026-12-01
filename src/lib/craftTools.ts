/** Skill required to make or use the workstation named on a Wowhead craft page. */
const CRAFT_TOOL_SKILL: Record<string, number> = {
  Anvil: 0,
  'Cooking Fire': 0,
  Forge: 0,
  'Black Forge': 0,
  Moonwell: 0,
  'Spinning Wheel': 140,
  'Tanning Rack': 140,
  Fermenter: 140,
  "Anarchist's Workbench": 300,
  'Radiant Forge': 250,
  'Black Anvil': 275,
  "Crusader's Loom": 280,
  'Master Forge': 300,
  Loom: 300,
  'Sewing Machine': 300,
  'Iron Oven': 300,
  'Alchemy Lab': 300,
  'Arcane Forge': 300,
  'Icebellow Anvil': 300,
};

export function craftToolSkill(tool: string): number {
  return CRAFT_TOOL_SKILL[tool] ?? 0;
}

/** Same orange, yellow, green, and gray skill colors, chosen from the station's required skill. */
export function craftToolTone(level: number): { text: string; badge: string } {
  if (level >= 225) return { text: 'text-orange-400', badge: 'bg-orange-500/15' };
  if (level >= 150) return { text: 'text-yellow-300', badge: 'bg-yellow-400/15' };
  if (level >= 75) return { text: 'text-green-400', badge: 'bg-green-500/15' };
  return { text: 'text-neutral-300', badge: 'bg-neutral-500/20' };
}
