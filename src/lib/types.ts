/*  Difficulty stays exactly the same  */
export type Difficulty = {
    orange: number | null;
    yellow: number | null;
    green:  number | null;
    gray:   number | null;
  };
  
  /*  NEW – describes the JSON before cleanup.
      Some quantities may be undefined. */
export type RawRecipe = {
    id: number;
    name: string;
    minSkill: number;
    quality: number;
    url: string;
    icon: string;
    difficulty: Difficulty;
    materials: Record<string, number | undefined>;
    produces: {
        id: number;
        name: string;
        quantity: number;
    };
};
  
/*  Your existing clean shape – AFTER you drop undefineds. */
export type Recipe = {
    id:         number;
    name:       string;
    quality:    number;                // ← new
    minSkill:   number;
    difficulty: {
        orange?: number;
        yellow?: number;
        green?: number;
        gray?: number;
    };
    materials:  Record<string, number>;
    icon:       string;
    url?:       string;  // WoWhead link (version-specific: classic or tbc)
    produces?: {
        id: number;
        name: string;
        quantity: number;
    };
    /** Workstation named on the Wowhead craft page, such as Master Forge. Not the profession skill requirement. */
    tools?: string[];
    source?: {
        type: 'trainer' | 'item' | 'free';
        // For trainer recipes
        cost?: number;
        trainers?: Array<{
            id: number;
            name: string;
        }>;
        // For item recipes
        recipeItemId?: number;
        recipeItemName?: string;
    };
};
  
/*  unchanged */
export type PriceMap = Record<
  number,
  {
    minBuyout?: number;
    marketValue?: number;
    vendorPrice?: number;
    numAuctions?: number;
  }
>;


export type MaterialInfo = {
  name?: string;
  icon?: string;
  quality?: number;
  class?: string;
  subclass?: string;
  slot?: string;
  link?: string;
  vendorPrice?: number;
  buyPrice?: number;
  sellPrice?: number;
  auctionhouse?: boolean;
  bop?: boolean;
  /** False when the recipe item has no drop, vendor, quest, or container source. */
  hasSource?: boolean;
  /** Bind-on-pickup recipe learned only by killing a mob for the drop. */
  mobDrop?: boolean;
  /** Token cost, such as Merchant's Favor. The recipe is not bought with gold. */
  currencyCost?: { id: number; name: string; quantity: number }[];
  /** Set when the recipe item comes from a quest that only one faction can complete. */
  faction?: 'Alliance' | 'Horde';
  limitedStock?: boolean;
  vendorStack?: number;
  itemLevel?: number;
  createdBy?: {
    spellId?: number;
    spellName?: string;
    reagents: Record<string, number>;
    minCount?: number;
    maxCount?: number;
  };
};

export type MaterialTreeNode = {
  id: number;
  name: string;
  quantity: number;
  totalCost: number;
  buyCost: number;
  craftCost: number;
  children: MaterialTreeNode[];
  /** Where the buy cost comes from. Null when the item has no vendor or auction price. */
  buySource?: 'vendor' | 'auction' | null;
  /** Total auction-house cost for this quantity. Null when the item is not listed. */
  ahCost?: number | null;
  /** Total vendor cost for this quantity. Null when no NPC sells it. */
  vendorCost?: number | null;
  noAhPrice?: boolean;
};