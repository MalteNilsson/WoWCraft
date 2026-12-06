import trainerData from '@/data/trainers/trainers.json';

export type TrainerRank = 'Journeyman' | 'Expert' | 'Artisan';

type Place = {
  zone: string;
  zoneId: number;
  x: number;
  y: number;
  /** In-game map id used by map pin links. */
  uiMapId: number | null;
  /** Whether `public/maps` holds this zone's map. */
  map: boolean;
  /** Dungeon whose entrance the coordinates mark, for a trainer who stands inside it. */
  entrance?: string;
  directions?: string;
};

type TrainerRecord = {
  id: number;
  name: string;
  title: string;
  rank: string | null;
  profession: string;
  /** Wowhead reaction as [Alliance, Horde]: 1 friendly, 0 neutral, -1 or null otherwise. */
  react: (number | null)[];
  places: { forever?: Place; tbc?: Place };
  /** Set when the NPC is how a rank is learned without being its trainer, such as a cookbook vendor. */
  serves?: string;
  directions?: string;
  link?: { label: string; url: string };
};

export type Trainer = {
  id: number;
  name: string;
  title: string;
  rank: string | null;
  /** Item or quest page that goes with this entry. */
  link?: { label: string; url: string };
} & Place;

/**
 * Trainer titles able to teach each rank, nearest title first. A trainer teaches up to one rank below their own title,
 * so a Journeyman trainer only teaches Apprentice and only a Master teaches Artisan.
 * Masters are left out of the lower ranks because they will not talk to a character below skill 200.
 */
export const TITLES_FOR_RANK: Record<TrainerRank, string[]> = {
  Journeyman: ['Expert', 'Artisan'],
  Expert: ['Artisan'],
  Artisan: ['Master'],
};

export type TrainerSide = 'Alliance' | 'Horde' | 'Neutral';

export type TrainerGroup = { side: TrainerSide; trainers: Trainer[] };

/** Who can use a trainer. One both factions can talk to counts as neutral. */
function sideOf([alliance, horde]: (number | null)[]): TrainerSide | null {
  const usable = (reaction: number | null | undefined) => reaction === 1 || reaction === 0;
  if (usable(alliance) && usable(horde)) return 'Neutral';
  if (usable(alliance)) return 'Alliance';
  return usable(horde) ? 'Horde' : null;
}

/** Trainers for a rank grouped by faction: the selected one first, then neutral, then the other. Empty groups are left out. */
export function trainerGroups(profession: string, rank: TrainerRank, faction: string, game: 'forever' | 'tbc'): TrainerGroup[] {
  // Cooking trainers carry no rank in their title.
  const titles: (string | null)[] = profession === 'Cooking' ? (rank === 'Journeyman' ? [null] : []) : TITLES_FOR_RANK[rank];
  const matches = (trainerData as TrainerRecord[])
    .flatMap((record) => {
      const place = record.places[game];
      const side = sideOf(record.react);
      if (!place || !side || record.profession !== profession) return [];
      if (record.serves ? record.serves !== rank : !titles.includes(record.rank)) return [];
      const extra = { ...(record.directions && { directions: record.directions }), ...(record.link && { link: record.link }) };
      return [{ side, order: titles.indexOf(record.rank), trainer: { id: record.id, name: record.name, title: record.title, rank: record.rank, ...place, ...extra } }];
    })
    .sort((a, b) => a.order - b.order || a.trainer.zone.localeCompare(b.trainer.zone) || a.trainer.name.localeCompare(b.trainer.name));
  const sides: TrainerSide[] = faction === 'Horde' ? ['Horde', 'Neutral', 'Alliance'] : ['Alliance', 'Neutral', 'Horde'];
  return sides
    .map((side) => ({ side, trainers: matches.filter((match) => match.side === side).map((match) => match.trainer) }))
    .filter((group) => group.trainers.length > 0);
}

/** Chat command that prints a clickable in-game map pin link. WoW reads `\124` as the `|` of a hyperlink. */
export function mapPinCommand(trainer: Trainer): string | null {
  if (!trainer.uiMapId) return null;
  const point = `${trainer.uiMapId}:${Math.round(trainer.x * 100)}:${Math.round(trainer.y * 100)}`;
  const label = `${waypointName(trainer)} (${trainer.zone}) Map Pin`.replace(/["\\]/g, '');
  return `/script DEFAULT_CHAT_FRAME:AddMessage("\\124cffffff00\\124Hworldmap:${point}\\124h[\\124A:Waypoint-MapPin-ChatIcon:13:13:0:0\\124a ${label}]\\124h\\124r");`;
}

/** TomTom waypoint command. */
export function wayCommand(trainer: Trainer): string {
  return `/way ${trainer.zone} ${trainer.x} ${trainer.y} ${waypointName(trainer)}`;
}

function waypointName(trainer: Trainer): string {
  return trainer.entrance ? `${trainer.entrance} entrance for ${trainer.name}` : trainer.name;
}
