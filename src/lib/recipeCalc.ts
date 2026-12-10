import { Recipe, PriceMap, MaterialInfo, MaterialTreeNode } from "./types";
import { ENCHANTING_ROD_SPELL_IDS, ENCHANTING_ROD_PRODUCT_ITEM_IDS } from "./rodConstants";
import { getExpectedDisenchantValue, resolveDisenchantItem } from "./disenchant";

/**
 * Effective min skill to use a recipe.
 * A stored min skill above 0 is explicit and wins.
 * Wowhead stores 0 for recipes learned with the profession. That stays 0
 * unless the highest difficulty that is actually set — orange, then yellow,
 * then green, then grey — is above 50. That skill stands in for the missing minimum.
 */
/** Bind-on-pickup recipe whose only practical source is a mob drop. */
export function isBopMobDropRecipe(recipe: Recipe, materialInfo: Record<number, MaterialInfo>): boolean {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return false;
  const info = materialInfo[recipe.source.recipeItemId];
  return info?.bop === true && info?.mobDrop === true;
}

/** The recipe is learned by using an item that binds when picked up. */
export function isBopRecipeItem(recipe: Recipe, materialInfo: Record<number, MaterialInfo>): boolean {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return false;
  return materialInfo[recipe.source.recipeItemId]?.bop === true;
}

/** Recipe items with no drop, vendor, quest, or container are not obtainable. */
export function isRecipeObtainable(recipe: Recipe, materialInfo: Record<number, MaterialInfo>): boolean {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return true;
  return materialInfo[recipe.source.recipeItemId]?.hasSource !== false;
}

/** Recipe item is bought with a token, such as Merchant's Favor, rather than gold. */
export function isCurrencyRecipe(recipe: Recipe, materialInfo: Record<number, MaterialInfo>): boolean {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return false;
  const cost = materialInfo[recipe.source.recipeItemId]?.currencyCost;
  return Array.isArray(cost) && cost.length > 0;
}

/** Recipe item is rewarded by a quest that only Alliance or only Horde can complete. */
export function isWrongFactionRecipe(recipe: Recipe, materialInfo: Record<number, MaterialInfo>, faction: string): boolean {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return false;
  const itemFaction = materialInfo[recipe.source.recipeItemId]?.faction;
  if (itemFaction !== 'Alliance' && itemFaction !== 'Horde') return false;
  return itemFaction !== faction;
}

export function currencyCostLabel(recipe: Recipe, materialInfo: Record<number, MaterialInfo>): string | null {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return null;
  const cost = materialInfo[recipe.source.recipeItemId]?.currencyCost;
  if (!cost?.length) return null;
  return cost.map((entry) => `${entry.quantity} ${entry.name || `item ${entry.id}`}`).join(', ');
}

export function getEffectiveMinSkill(recipe: Recipe): number {
  if (recipe.minSkill > 0) return recipe.minSkill;
  const { orange, yellow, green, gray } = recipe.difficulty;
  const highest = [orange, yellow, green, gray].find((value) => typeof value === 'number' && value > 0);
  if (highest != null && highest > 50) return highest;
  return recipe.minSkill;
}

function getAverageOutput(minCount?: number, maxCount?: number): number {
  const min = (minCount ?? 0) + 1;
  const max = (maxCount ?? 0) + 1;
  return (min + max) / 2 || 1;
}

/** Calculate the cost of acquiring a recipe */
export function getRecipeCost(
  recipe: Recipe,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  useMarketValue: boolean = false
): {
  vendorPrice: number | null;
  ahPrice: number | null;
  isLimitedStock: boolean;
  type: 'free' | 'trainer' | 'item';
} {
  // Handle free recipes (including those with no source)
  if (!recipe.source || recipe.source.type === 'free') {
    return {
      vendorPrice: 0,  // Free recipes should cost 0, not null
      ahPrice: null,
      isLimitedStock: false,
      type: 'free'
    };
  }
  
  // Handle trainer recipes
  if (recipe.source.type === 'trainer') {
    return {
      vendorPrice: Math.max(0, recipe.source.cost ?? 0),
      ahPrice: null,
      isLimitedStock: false,
      type: 'trainer'
    };
  } 
  
  // Handle item-based recipes
  if (recipe.source.type === 'item' && recipe.source.recipeItemId) {
    const recipeItemId = recipe.source.recipeItemId;
    const override = RECIPE_COST_MATERIAL_OVERRIDES[recipeItemId];
    if (override) {
      // Cost is paid in materials (e.g. Thorium Brotherhood turn-in)
      const materialCost = getItemCost(
        override.materialId,
        prices,
        materialInfo,
        new Map(),
        false,
        useMarketValue,
        true
      );
      const totalCost = override.quantity * materialCost;
      return {
        vendorPrice: totalCost < Infinity ? totalCost : null,
        ahPrice: null,
        isLimitedStock: false,
        type: 'item'
      };
    }

    const recipeInfo = materialInfo[recipeItemId];
    if (recipeInfo?.currencyCost?.length) {
      return {
        vendorPrice: 0,
        ahPrice: null,
        isLimitedStock: false,
        type: 'item'
      };
    }
    const priceData = prices[recipeItemId];
    
    // Vendor price takes precedence: BoP items sold by vendors (e.g. faction vendors) have a buyPrice
    const vendorPrice = recipeInfo?.buyPrice != null && recipeInfo.buyPrice > 0
      ? recipeInfo.buyPrice
      : null;
    
    // Get AH price from either minBuyout or marketValue based on toggle
    const minBuyout = priceData?.minBuyout ?? 0;
    const marketValue = priceData?.marketValue ?? 0;
    const ahPrice = useMarketValue ?
      (marketValue > 0 ? marketValue : (minBuyout > 0 ? minBuyout : null)) :
      (minBuyout > 0 ? minBuyout : (marketValue > 0 ? marketValue : null));
    
    // If we have vendor or AH price, use it (vendor takes precedence for BoP items sold by vendors)
    if (vendorPrice != null || ahPrice != null) {
      return {
        vendorPrice,
        ahPrice,
        isLimitedStock: recipeInfo?.limitedStock ?? false,
        type: 'item'
      };
    }
    
    // No vendor/AH price: BoP drops or missing recipeInfo → treat as free
    if (recipeInfo?.bop || !recipeInfo) {
      return {
        vendorPrice: 0,
        ahPrice: null,
        isLimitedStock: false,
        type: 'item'
      };
    }
    
    return {
      vendorPrice: null,
      ahPrice: null,
      isLimitedStock: recipeInfo?.limitedStock ?? false,
      type: 'item'
    };
  }

  // Fallback case (should never happen with valid data)
  return {
    vendorPrice: null,
    ahPrice: null,
    isLimitedStock: false,
    type: 'free'
  };
}

/** The item and count to obtain in order to learn this recipe. Trainer and free recipes return nothing. */
export function recipePurchase(recipe: Recipe): { itemId: number; quantity: number } | null {
  if (recipe.source?.type !== 'item' || !recipe.source.recipeItemId) return null;
  const recipeItemId = recipe.source.recipeItemId;
  const override = RECIPE_COST_MATERIAL_OVERRIDES[recipeItemId];
  if (override) {
    if (!(override.quantity > 0)) return null;
    return { itemId: override.materialId, quantity: override.quantity };
  }
  return { itemId: recipeItemId, quantity: 1 };
}

/** 'disenchant-salvager' is Disenchant mode with the Arcane Salvager buff. The planner never shows it as a separate mode. */
export type PriceSourcing = 'cost' | 'cost-vendor' | 'disenchant' | 'disenchant-salvager' | 'auction-house';

export function isDisenchantSourcing(priceSourcing: PriceSourcing | string): boolean {
  return priceSourcing === 'disenchant' || priceSourcing === 'disenchant-salvager';
}

/** Total copper cost to craft the recipe once */
export function craftCost(
  recipe: Recipe,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  includeRecipeCost: boolean = false,
  recipeOnly: boolean = false,
  useMarketValue: boolean = false,
  allowSubCrafting: boolean = true,
  currentProfessionRecipeIds?: Set<number>,
  priceSourcing: PriceSourcing = 'cost',
  profession?: string
): number {
  // If we only want the recipe cost
  if (recipeOnly) {
    const recipeCost = getRecipeCost(recipe, prices, materialInfo, useMarketValue);
    // For recipe-only cost, prefer AH price for limited stock items
    if (recipeCost.isLimitedStock && recipeCost.ahPrice !== null) {
      return recipeCost.ahPrice;
    }
    // If neither vendor nor AH price exists, the recipe is unavailable
    if (recipeCost.vendorPrice === null && recipeCost.ahPrice === null) {
      return Infinity;
    }
    return recipeCost.ahPrice ?? recipeCost.vendorPrice ?? Infinity;
  }

  // Calculate base material costs
  const baseCost = Object.entries(recipe.materials).reduce((sum, [id, qty]) => {
    const itemId = parseInt(id);
    const matInfo = materialInfo[itemId];

    // For rod recipes: exclude rod products (e.g. Runed Truesilver Rod when making Runed Arcanite Rod)
    // They're made in the previous rod step, not bought
    if (ENCHANTING_ROD_SPELL_IDS.has(recipe.id) && ENCHANTING_ROD_PRODUCT_ITEM_IDS.has(itemId)) {
      return sum;
    }

    // Use getItemCost which handles sub-crafting optimization
    const itemCost = getItemCost(itemId, prices, materialInfo, new Map(), false, useMarketValue, allowSubCrafting, currentProfessionRecipeIds);

    // For enchanting rods, include their recipe cost (always allow crafting rods)
    // Only for non-rod materials (rod products are excluded above)
    if (matInfo?.createdBy && ENCHANTING_ROD_SPELL_IDS.has(recipe.id)) {
      const rodRecipe = {
        id: matInfo.createdBy?.spellId ?? 0,
        name: matInfo.createdBy?.spellName ?? `Unknown Rod Recipe`,
        materials: matInfo.createdBy.reagents,
        source: { type: 'trainer' as const, cost: 0 },
        quality: 1,
        minSkill: 0,
        difficulty: { orange: 0, yellow: 0, green: 0, gray: 0 },
        icon: matInfo.icon || ''
      };
      const rodCraftCost = craftCost(rodRecipe, prices, materialInfo, true, false, useMarketValue, true, currentProfessionRecipeIds, priceSourcing, profession);
      return sum + (Math.min(itemCost, rodCraftCost) * qty);
    }

    return sum + (itemCost * qty);
  }, 0);

  // Add recipe cost if requested
  let totalCost = baseCost;
  if (includeRecipeCost) {
    const recipeCost = getRecipeCost(recipe, prices, materialInfo, useMarketValue);
    if (recipeCost.vendorPrice === null && recipeCost.ahPrice === null) {
      return Infinity;
    }
    const recipePrice = recipeCost.isLimitedStock && recipeCost.ahPrice !== null
      ? recipeCost.ahPrice
      : (recipeCost.ahPrice ?? recipeCost.vendorPrice ?? Infinity);
    totalCost += recipePrice;
  }

  // cost-vendor: subtract vendor sell value of crafted output (can be negative = profit)
  // Enchanting outputs (scrolls, rods, etc.) cannot be vendored or disenchanted
  if (priceSourcing === 'cost-vendor' && recipe.produces?.id && profession !== 'Enchanting') {
    const outputItemId = recipe.produces.id;
    const outputQty = recipe.produces?.quantity ?? 1;
    const outputSellPrice = materialInfo[outputItemId]?.sellPrice ?? 0;
    totalCost -= outputSellPrice * outputQty;
  }

  // disenchant: subtract expected disenchant value of crafted output (can be negative = profit)
  // Fall back to vendor sell price for items that cannot be disenchanted
  // Enchanting outputs cannot be disenchanted
  if (isDisenchantSourcing(priceSourcing) && recipe.produces?.id && profession !== 'Enchanting') {
    const outputItemId = recipe.produces.id;
    const outputQty = recipe.produces?.quantity ?? 1;
    const info = materialInfo[outputItemId];
    const disenchantItem = resolveDisenchantItem(outputItemId, materialInfo);
    const quality = recipe.quality ?? info?.quality ?? 1;
    const isWeapon = disenchantItem.itemClass === '2';
    const deValuePerItem = getExpectedDisenchantValue(disenchantItem.itemLevel, quality, isWeapon, prices, materialInfo, useMarketValue, disenchantItem.itemClass, disenchantItem.slot, outputItemId, priceSourcing === 'disenchant-salvager');
    const outputSellPrice = materialInfo[outputItemId]?.sellPrice ?? 0;
    const valuePerItem = deValuePerItem > 0 ? deValuePerItem : outputSellPrice;
    totalCost -= valuePerItem * outputQty;
  }

  // auction-house: subtract expected AH returns from selling crafted output (can be negative = profit)
  if (priceSourcing === 'auction-house' && recipe.produces?.id) {
    const outputItemId = recipe.produces.id;
    const outputQty = recipe.produces?.quantity ?? 1;
    const priceData = prices[outputItemId];
    const ahPricePerItem = useMarketValue
      ? (priceData?.marketValue ?? priceData?.minBuyout ?? 0)
      : (priceData?.minBuyout ?? priceData?.marketValue ?? 0);
    totalCost -= ahPricePerItem * outputQty;
  }

  return totalCost;
}

export function costPerSkillUp(
  r: Recipe,
  currentSkill: number,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  includeRecipeCost: boolean = false,
  useMarketValue: boolean = false,
  allowSubCrafting: boolean = true,
  currentProfessionRecipeIds?: Set<number>,
  priceSourcing: PriceSourcing = 'cost',
  profession?: string
): {
  cost: number;
  isLimitedStock?: boolean;
  vendorPrice?: number;
  ahPrice?: number;
} {
  const chance = expectedSkillUps(r, currentSkill);
  if (chance <= 0) {
    return { cost: Infinity };
  }

  const baseCost = craftCost(r, prices, materialInfo, includeRecipeCost, false, useMarketValue, allowSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
  const recipeCost = getRecipeCost(r, prices, materialInfo, useMarketValue);

  return {
    cost: baseCost / chance,
    isLimitedStock: recipeCost.isLimitedStock,
    vendorPrice: recipeCost.vendorPrice ?? undefined,
    ahPrice: recipeCost.ahPrice ?? undefined
  };
}

export const skipCraftingUnlessTopLevel = new Set<number>([
  // Add item IDs you want to treat as "do not craft unless direct"
  2318, // Light Leather
  2319, // Medium Leather
  4234, // Heavy Leather
  4304, // Thick Leather
  8170, // Rugged Leather
  11371, // Dark Iron bar
  234003, // Obsidian-Infused Thorium Bar
  17771, // Elementium Bar
  6037, // Truesilver Bar
  12359, // Thorium Bar
  3860, // Mithril Bar
  3575, // Iron Bar
  3577, // Gold Bar
  3859, // Steel Bar
  2840, // Copper Bar
  2842, // Silver Bar
  3576, // Tin Bar
  2841, // Bronze Bar
  7068, // Elemental Fire
  // Add more if needed
]);

/** Recipe items whose cost is paid in materials (e.g. Thorium Brotherhood turn-ins) */
const RECIPE_COST_MATERIAL_OVERRIDES: Record<number, { materialId: number; quantity: number }> = {
  12690: { materialId: 12359, quantity: 10 }, // Plans: Imperial Plate Bracers = 10 Thorium Bars
  12700: { materialId: 12359, quantity: 20 }, // Plans: Imperial Plate Boots = 20 Thorium Bars
};

/** Vendor goods the planner should buy from an NPC even when the auction house is cheaper. */
export const forceVendorItems = new Set<number>([
  2880, // Weak Flux
  3466, // Strong Flux
  18567, // Elemental Flux
  3371, // Empty Vial
  3372, // Leaded Vial
  8925, // Crystal Vial
  18256, // Imbued Vial
]);

export const forceAhOnlyItems = new Set<number>([
  765, // Silverleaf
  785, // Mageroyal
  2447, // Peacebloom
  2449, // Earthroot
  2453, // Bruiseweed
  3355, // Wild Steelbloom
  3356, // Kingsblood
  3357, // Liferoot
  3358, // Khadgar's Whisker
  8845, // Ghost Mushroom
  8846, // Gromsblood
  13463, // Dreamfoil
  13464, // Golden Sansam
  13468, // Black Lotus
  248822, // Death Lotus
  249274, // Stranglevine
  249399, // Frilled Lichen
  249424, // Rosecap
  12360, // Arcanite Bar
  12808, // Essence of Undeath
  12803, // Living Essence
  7080, // Essence of Water
  7082, // Essence of Air
  7076, // Essence of Earth
  7078, // Essence of Fire
  15409, // Refined Deeprock Salt
  22572, // Mote of Air
  22573, // Mote of Earth
  22574, // Mote of Fire
  22575, // Mote of Life
  22576, // Mote of Mana
  22577, // Mote of Shadow
  22578, // Mote of Water
  23782, // Fel Iron Casing
  23783, // Handful of Fel Iron Bolts
  23781, // Elemental Blasting Powder
  23787, // Felsteel Stabilizer
  23784, // Adamantite Frame
  23786, // Khorium Power Core
  23785, // Hardened Adamantite Tube
  // Add more as needed
]);

/** Per-item vendor price. Only items an NPC actually sells have a buy price stored. */
function unitVendorPrice(itemData: MaterialInfo | undefined): number {
  if (!itemData) return Infinity;
  const raw = itemData.buyPrice;
  if (typeof raw !== 'number' || raw <= 0) return Infinity;
  if (itemData.vendorStack && itemData.vendorStack > 1) return raw / itemData.vendorStack;
  return raw;
}

/** Cheapest buy price. Limited-stock vendors cannot supply a leveling route, so those stay on the auction house. */
function cheapestBuyPrice(
  itemId: number,
  ahPrice: number,
  vendorPrice: number,
  itemData: MaterialInfo | undefined
): number {
  if (forceAhOnlyItems.has(itemId)) return ahPrice;
  if (forceVendorItems.has(itemId) && vendorPrice < Infinity) return vendorPrice;
  if (itemData?.limitedStock) return ahPrice < Infinity ? ahPrice : Infinity;
  return Math.min(ahPrice, vendorPrice);
}

export type MaterialBuySource = 'vendor' | 'auction';

/** Which listing the buy cost came from. Vendor wins ties, since the auction house is no cheaper. */
export function materialBuySourceFromPrices(
  itemId: number,
  ahPrice: number,
  vendorPrice: number,
  itemData: MaterialInfo | undefined
): MaterialBuySource | null {
  if (!(cheapestBuyPrice(itemId, ahPrice, vendorPrice, itemData) < Infinity)) return null;
  if (forceVendorItems.has(itemId) && vendorPrice < Infinity) return 'vendor';
  if (!forceAhOnlyItems.has(itemId) && !itemData?.limitedStock && vendorPrice < Infinity && vendorPrice <= ahPrice) {
    return 'vendor';
  }
  return ahPrice < Infinity ? 'auction' : 'vendor';
}

/** Copper to buy one of the item from the source `materialBuySource` would pick. */
export function materialUnitCost(
  itemId: number,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  useMarketValue = false
): number {
  const itemData = materialInfo[itemId];
  const vendorPrice = unitVendorPrice(itemData);
  const ahEntry = prices[itemId];
  const ahRaw = useMarketValue
    ? (ahEntry?.marketValue ?? ahEntry?.minBuyout)
    : (ahEntry?.minBuyout ?? ahEntry?.marketValue);
  const ahPrice = ahRaw && ahRaw > 0 ? ahRaw : Infinity;
  const source = materialBuySourceFromPrices(itemId, ahPrice, vendorPrice, itemData);
  const chosen = source === 'vendor' ? vendorPrice : source === 'auction' ? ahPrice : Infinity;
  if (!(chosen < Infinity)) return 0;
  return Math.max(0, Math.round(chosen));
}

export function materialBuySource(
  itemId: number,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  useMarketValue = false
): MaterialBuySource | null {
  const itemData = materialInfo[itemId];
  const vendorPrice = unitVendorPrice(itemData);
  const ahEntry = prices[itemId];
  const ahRaw = useMarketValue
    ? (ahEntry?.marketValue ?? ahEntry?.minBuyout)
    : (ahEntry?.minBuyout ?? ahEntry?.marketValue);
  const ahPrice = ahRaw && ahRaw > 0 ? ahRaw : Infinity;
  return materialBuySourceFromPrices(itemId, ahPrice, vendorPrice, itemData);
}

export function getItemCost(
  itemId: number,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  memo = new Map<number, number>(),
  isTopLevel: boolean = false,
  useMarketValue: boolean = false,
  allowSubCrafting: boolean = true,
  currentProfessionRecipeIds?: Set<number>
): number {
  // Use cached result if already computed
  if (memo.has(itemId)) return memo.get(itemId)!;

  const itemData = materialInfo[itemId];
  
  // First check AH price
  const ahPriceRaw = useMarketValue ?
    (prices[itemId]?.marketValue ?? prices[itemId]?.minBuyout) :
    (prices[itemId]?.minBuyout ?? prices[itemId]?.marketValue);
  const ahPrice = ahPriceRaw && ahPriceRaw > 0 ? ahPriceRaw : Infinity;
  
  const vendorPrice = unitVendorPrice(itemData);

  // Force AH-only items to use auction house price only (ignore vendor)
  if (forceAhOnlyItems.has(itemId)) {
    memo.set(itemId, ahPrice);
    return ahPrice;
  }

  let directPrice = cheapestBuyPrice(itemId, ahPrice, vendorPrice, itemData);

  // Don't allow zero unless it's a vendor item
  if (directPrice === Infinity && itemData?.createdBy) {
    directPrice = Infinity;
  }

  const createdSpellId = itemData?.createdBy?.spellId;
  const allowedSpell = !!createdSpellId && !!currentProfessionRecipeIds?.has(createdSpellId);
  const shouldBlockCrafting = skipCraftingUnlessTopLevel.has(itemId) && !allowedSpell;

  let craftCost = Infinity;

  // Prevent cycles early
  memo.set(itemId, Infinity);

  // If allowSubCrafting is false, only use buy prices (AH/vendor)
  if (!allowSubCrafting) {
    memo.set(itemId, directPrice);
    return directPrice;
  }

  // Only consider crafting if:
  // 1. allowSubCrafting is true
  // 2. Item can be crafted (has createdBy)
  // 3. Not blocked by tedious items
  // 4. If currentProfessionRecipeIds is provided, the spellId must be in that set (same profession)
  const canCraft = itemData?.createdBy && !shouldBlockCrafting;
  const isSameProfession = !currentProfessionRecipeIds || 
    (itemData?.createdBy?.spellId && currentProfessionRecipeIds.has(itemData.createdBy.spellId));
  
  if (canCraft && isSameProfession && itemData.createdBy) {
    const { reagents, maxCount = 0 } = itemData.createdBy;
    const outputCount = maxCount > 0 ? maxCount : 1;

    const totalReagentCost = Object.entries(reagents).reduce((sum, [idStr, qty]) => {
      const id = parseInt(idStr);
      const qtyNum = typeof qty === 'number' ? qty : 0;
      const cost = getItemCost(id, prices, materialInfo, memo, false, useMarketValue, allowSubCrafting, currentProfessionRecipeIds);
      return sum + cost * qtyNum;
    }, 0);

    craftCost = totalReagentCost / outputCount;
  }

  const finalCost = Math.min(directPrice, craftCost);

  memo.set(itemId, finalCost);
  return finalCost;
}


/**
 * Expected skill-ups from one craft at the current skill, using
 * Blizzard's linear formula:
 *
 *   chance = (G − X) / (G − Y)
 *
 * Working Overtime ranks 1–5 multiply that chance by 1.04–1.20. The result stays
 * at most 1, so a craft never grants more than one skill point.
 */
export const WORKING_OVERTIME_BONUS_PER_RANK = 0.04;
export const WORKING_OVERTIME_MAX_RANK = 5;

export function applyWorkingOvertime(chance: number, rank = 0): number {
  if (chance <= 0 || rank <= 0) return chance;
  const steps = Math.min(WORKING_OVERTIME_MAX_RANK, Math.max(0, Math.round(rank)));
  return Math.min(1, chance * (1 + WORKING_OVERTIME_BONUS_PER_RANK * steps));
}

export function expectedSkillUps(r: Recipe, skill: number, workingOvertime = 0): number {
  const Y = r.difficulty.yellow ?? 0;
  const G = r.difficulty.gray ?? Infinity;
  const chance = skill < Y ? 1 : skill >= G ? 0 : (G - skill) / (G - Y);
  return applyWorkingOvertime(chance, workingOvertime);
}

/**
 * Calculate the expected number of crafts needed to go from low to high skill level
 * Uses sum-of-reciprocals method: sum(1/p for each level), then round once
 * This is mathematically correct - using average success rate becomes asymptotically wrong as rates approach 0%
 */
export function expectedCraftsBetween(
  low: number,
  high: number,
  d: Recipe['difficulty'],
  workingOvertime = 0,
  successMargin = 0
): number {
  const totalSkillUps = high - low;
  if (totalSkillUps <= 0) return 0;

  const margin = normalizeSuccessMargin(successMargin);
  const uncertainFactor = margin > 0 ? 1 + margin / 100 : 1;

  // Sum up the reciprocals (1/p for each level)
  // This is the correct way to calculate expected crafts when success rates vary.
  // A guaranteed skill-up stays at one craft. Margin only pads levels below 100%.
  let sumOfReciprocals = 0;
  for (let lvl = low; lvl < high; lvl++) {
    const Y = d.yellow ?? 0;
    const G = d.gray ?? Infinity;
    const base = (lvl < Y) ? 1 : (lvl >= G) ? 0 : (G - lvl) / (G - Y);
    const p = applyWorkingOvertime(base, workingOvertime);

    if (p <= 0) return Infinity;
    if (p >= 1) sumOfReciprocals += 1;
    else sumOfReciprocals += (1 / p) * uncertainFactor;
  }

  // Round once at the end
  return Math.ceil(sumOfReciprocals);
}

/** Extra crafts bought as a buffer. The slider only offers these four steps. */
export const SUCCESS_MARGIN_PERCENTS = [0, 10, 20, 30] as const;
export type SuccessMarginPercent = (typeof SUCCESS_MARGIN_PERCENTS)[number];

export function normalizeSuccessMargin(percent: number): SuccessMarginPercent {
  const rounded = Math.round(percent);
  if (rounded === 10 || rounded === 20 || rounded === 30) return rounded;
  return 0;
}

/**
 * Extra crafts for a count that is already known to come from uncertain skill-ups.
 * Guaranteed skill-ups are left alone in expectedCraftsBetween.
 */
export function applySuccessMargin(crafts: number, percent: number): number {
  if (!Number.isFinite(crafts)) return crafts;
  const margin = normalizeSuccessMargin(percent);
  if (margin <= 0 || crafts <= 0) return crafts;
  return Math.ceil(crafts * (1 + margin / 100));
}

export function buildMaterialTree(
  itemId: number,
  quantity: number,
  prices: PriceMap,
  materialInfo: Record<number, MaterialInfo>,
  isTopLevel: boolean = true,
  visited: Set<number> = new Set(),
  useMarketValue: boolean = false,
  allowSubCrafting: boolean = true,
  currentProfessionRecipeIds?: Set<number>
): MaterialTreeNode {
  const info = materialInfo[itemId];
  const vendorPrice = unitVendorPrice(info);
  const ahEntry = prices[itemId];
  const isListed = !!(ahEntry && (useMarketValue ? ahEntry.marketValue : ahEntry.minBuyout) && (useMarketValue ? ahEntry.marketValue! : ahEntry.minBuyout!) > 0);
  const isVendorItem = vendorPrice < Infinity && !info?.auctionhouse && !forceAhOnlyItems.has(itemId);

  const ahPrice = isListed ? (useMarketValue ? ahEntry.marketValue! : ahEntry.minBuyout!) : Infinity;
  // Limited stock + no AH: treat as "no AH" so we show craft cost (vendor can't supply enough)
  const usedCrafting = (!isListed && !isVendorItem) || (info?.limitedStock && !isListed);

  const buyCost = cheapestBuyPrice(itemId, ahPrice, vendorPrice, info);
  const buySource = materialBuySourceFromPrices(itemId, ahPrice, vendorPrice, info);
  const ahCost = isListed ? ahPrice * quantity : null;
  const vendorCost = isVendorItem ? vendorPrice * quantity : null;
  const createdSpellId = info?.createdBy?.spellId;
  const allowedSpell = !!createdSpellId && !!currentProfessionRecipeIds?.has(createdSpellId);
  const isTedious = skipCraftingUnlessTopLevel.has(itemId) && !allowedSpell;

  let craftCost = Infinity;
  let children: MaterialTreeNode[] = [];

  // Prevent infinite loop
  if (visited.has(itemId)) {
    return {
      id: itemId,
      name: info?.name ?? `Item ${itemId}`,
      quantity,
      buyCost: buyCost * quantity,
      craftCost: Infinity,
      totalCost: buyCost * quantity,
      children: [],
      noAhPrice: usedCrafting,
      buySource,
      ahCost,
      vendorCost,
    };
  }

  // Mark as visited
  visited.add(itemId);

  const canCraft = info?.createdBy && !isTedious;
  const isSameProfession = !currentProfessionRecipeIds || 
    (info?.createdBy?.spellId && currentProfessionRecipeIds.has(info.createdBy.spellId));
  
  if (canCraft && allowSubCrafting && isSameProfession && info.createdBy) {
    const { reagents, maxCount = 0 } = info.createdBy;
    const outputCount = maxCount > 0 ? maxCount : 1;
    const craftsNeeded = quantity / outputCount;

    children = Object.entries(reagents).map(([idStr, qty]) => {
      const childId = parseInt(idStr);
      const qtyNum = typeof qty === 'number' ? qty : 0;
      return buildMaterialTree(
        childId,
        qtyNum * craftsNeeded,
        prices,
        materialInfo,
        false,
        new Set(visited), // Pass a copy to avoid corrupting sibling paths
        useMarketValue,
        allowSubCrafting,
        currentProfessionRecipeIds
      );
    });

    craftCost = children.reduce((sum, c) => sum + c.totalCost, 0);
  }

  const totalCost = Math.min(buyCost * quantity, craftCost);

  return {
    id: itemId,
    name: info?.name ?? `Item ${itemId}`,
    quantity,
    buyCost: buyCost * quantity,
    craftCost,
    totalCost,
    children,
    noAhPrice: usedCrafting,
    buySource,
    ahCost,
    vendorCost,
  };
}

/** Materials to buy. A same-profession reagent is replaced by its materials when crafting it costs less. */
export function purchasedLeaves(node: MaterialTreeNode): { id: number; quantity: number }[] {
  if (node.children.length > 0 && Number.isFinite(node.craftCost) && node.craftCost < node.buyCost) {
    return node.children.flatMap(purchasedLeaves);
  }
  return [{ id: node.id, quantity: node.quantity }];
}