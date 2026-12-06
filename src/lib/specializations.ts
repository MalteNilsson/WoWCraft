import specializationSpells from '@/data/recipes/specializations.json';

export type Specialization = {
  /** Wowhead's `specialization` spell id. */
  id: number;
  name: string;
  /** Hex accent used for the picker. */
  color: string;
  /** Specialization this one builds on. A Swordsmith can also craft Weaponsmith recipes. */
  parent?: number;
};

const SPECIALIZATIONS: Record<string, Specialization[]> = {
  Blacksmithing: [
    { id: 9788, color: '#60a5fa', name: 'Armorsmith' },
    { id: 9787, color: '#ef4444', name: 'Weaponsmith' },
    { id: 17041, color: '#fb923c', name: 'Axesmith', parent: 9787 },
    { id: 17040, color: '#facc15', name: 'Hammersmith', parent: 9787 },
    { id: 17039, color: '#f472b6', name: 'Swordsmith', parent: 9787 },
  ],
  Engineering: [
    { id: 20219, color: '#c084fc', name: 'Gnomish' },
    { id: 20222, color: '#4ade80', name: 'Goblin' },
  ],
  Leatherworking: [
    { id: 10656, color: '#2dd4bf', name: 'Dragonscale' },
    { id: 10658, color: '#f97316', name: 'Elemental' },
    { id: 10660, color: '#a3e635', name: 'Tribal' },
  ],
};

/** Craft spell ids by profession and specialization. Taken from Wowhead's `specialization` field. */
const spellsByProfession: Record<string, Record<string, number[]>> = specializationSpells;

const specializationBySpell = new Map(
  Object.entries(spellsByProfession).map(([profession, groups]) => [
    profession,
    new Map(Object.entries(groups).flatMap(([specialization, ids]) => ids.map((id) => [id, Number(specialization)] as const))),
  ])
);

/** Icon saved under `public/icons/specializations`. */
export function specializationIcon(id: number): string {
  return `/icons/specializations/${id}.jpg`;
}

const NONE: Specialization[] = [];

export function specializationsFor(profession: string): Specialization[] {
  return SPECIALIZATIONS[profession] ?? NONE;
}

/**
 * Whether a craft stays in the guide. Crafts without a specialization always do.
 * A specialization craft needs that specialization chosen, or one built on it.
 */
export function allowsSpecializationRecipe(profession: string, spellId: number, chosen: number): boolean {
  const needed = specializationBySpell.get(profession)?.get(spellId);
  if (needed == null) return true;
  const mine = specializationsFor(profession).find((specialization) => specialization.id === chosen);
  return mine != null && (needed === mine.id || needed === mine.parent);
}
