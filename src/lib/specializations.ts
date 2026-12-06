import specializationSpells from '@/data/recipes/specializations.json';

/** Spell ids of crafts that need a profession specialization, such as Tribal Leatherworking. Taken from Wowhead's `specialization` field. */
const byProfession: Record<string, number[]> = specializationSpells;

const sets = new Map(Object.entries(byProfession).map(([profession, ids]) => [profession, new Set(ids)]));

export function isSpecializationRecipe(profession: string, spellId: number): boolean {
  return sets.get(profession)?.has(spellId) ?? false;
}
