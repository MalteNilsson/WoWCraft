import { Recipe, PriceMap } from "./types";
import { craftCost, expectedSkillUps, costPerSkillUp, expectedCraftsBetween, getRecipeCost, getEffectiveMinSkill, isRecipeObtainable, isCurrencyRecipe, isWrongFactionRecipe, isBopRecipeItem, type PriceSourcing } from "./recipeCalc";
import type { MaterialInfo } from "./types";
import type { RegionSaleRateMap } from "./regionDataLoader";
import { ENCHANTING_ROD_SPELL_IDS, ENCHANTING_ROD_PRODUCT_ITEM_IDS, ENGINEERING_TOOL_SPELL_IDS, ENGINEERING_TOOL_PRODUCT_ITEM_IDS } from "./rodConstants";
import { craftToolSkill } from "./craftTools";

export { ENCHANTING_ROD_SPELL_IDS, ENCHANTING_ROD_PRODUCT_ITEM_IDS, ENGINEERING_TOOL_SPELL_IDS, ENGINEERING_TOOL_PRODUCT_ITEM_IDS };

/** In profit modes (cost-vendor, disenchant, auction-house), reject recipes below this skill-up chance to avoid "use until exhaustion" */
const MIN_SKILL_UP_CHANCE_PROFIT_MODE = 0.1;

/** The chance floor for a route. The slider can raise it. Profit modes never go below 10%. */
export function skillUpChanceFloor(priceSourcing: PriceSourcing, minimum = 0): number {
  const chosen = Number.isFinite(minimum) ? Math.min(1, Math.max(0, minimum)) : 0;
  const profit = priceSourcing === 'cost' ? 0 : MIN_SKILL_UP_CHANCE_PROFIT_MODE;
  return Math.max(profit, chosen);
}

/** In auction-house mode, reject recipes whose output has fewer than this many auctions (unreliable price data) */
const MIN_NUM_AUCTIONS_AH_MODE = 4;

/** In auction-house mode, reject recipes with profit margin above this (likely outlier data). 5 = 500% */
const MAX_PROFIT_MARGIN_AH_MODE = 5;

/** In auction-house mode, reject crafts whose TSM sale rate is below this. 0.1 is a 10% chance a posted auction sells. */
export const MIN_SALE_RATE_AH_MODE = 0.1;

export function isBelowMinSaleRate(saleRate: number | undefined, minimum = MIN_SALE_RATE_AH_MODE): boolean {
  return saleRate !== undefined && saleRate < minimum;
}

/** A recipe the user chose in place of another. Applied only while both are valid. */
export type RecipePreference = { prefer: number; over: number };

/** Rods and tools learned at skill 0 are crafted at skill 1, the first level a character can be. */
function firstCraftSkill(recipe: Recipe): number {
    return Math.max(1, getEffectiveMinSkill(recipe));
}

function preferRecipeChoice<T extends { recipe: Recipe }>(
    selected: T,
    options: readonly { recipe: Recipe }[],
    preferences: RecipePreference[] | undefined,
): T {
    if (!preferences?.length) return selected;
    const byId = new Map(options.map((option) => [option.recipe.id, option]));
    const seen = new Set<number>();
    let current: T = selected;
    while (!seen.has(current.recipe.id)) {
        seen.add(current.recipe.id);
        const nextId = preferences.find((preference) => preference.over === current.recipe.id && byId.has(preference.prefer))?.prefer;
        if (nextId == null) break;
        const next = byId.get(nextId);
        if (!next) break;
        current = next as T;
    }
    return current;
}

/** Campfires share a cooldown, so they cannot be repeated to gain skill. */
export function isSkillCooldownRecipe(recipe: Recipe): boolean {
  return /\bcampfire\b/i.test(recipe.name);
}

/** A craft needs a station that cannot be placed at this skill. Free stations such as an Anvil are always placeable. */
export function stationNotYetPlaceable(recipe: Recipe, skill: number): boolean {
  return (recipe.tools ?? []).some((tool) => craftToolSkill(tool) > skill);
}

/** Transmutes share a cooldown, so they cannot be repeated to gain skill. */
export function isTransmuteRecipe(recipe: Recipe): boolean {
  return /^transmute\b/i.test(recipe.name);
}

/**
 * Recipes sold only during a world event.
 * "Winter" alone is not enough: Edge of Winter and Robe of Winter Night are available all year.
 */
export function isSeasonalRecipe(recipe: Recipe): boolean {
  const name = recipe.name;
  if (/\bfirework\b/i.test(name)) return true;
  if (/\brocket cluster\b/i.test(name)) return true;
  if (/^(?:small|large) (?:blue|green|red|purple|white|yellow) rocket$/i.test(name)) return true;
  if (/^(?:festival|festive)\b/i.test(name)) return true;
  if (/\bwinter clothes\b/i.test(name)) return true;
  if (/^gingerbread cookie$/i.test(name)) return true;
  if (/^egg nog$/i.test(name)) return true;
  if (/winter's might/i.test(name)) return true;
  if (/^steam tonk controller$/i.test(name)) return true;
  if (/^dress shoes$/i.test(name)) return true;
  return false;
}

export const blacklistedSpellIds = new Set<number>([
    15596, // Smoking Heart of the Mountain
    11480, // Transmutes
    11479,
    17187,
    17563,
    17564,
    17562,
    17561,
    17565,
    17566,
    17559,
    17560,
    25146,
    18560, // Mooncloth
    24266, // Gurubashi Mojo Madness - Requires Blood of Heroes
    23489, // Ultrasafe Transporter - Gadgetzan
    23486, // Dimensional Ripper - Everlook+
    12716, // Goblin Mortar
    22757, // Elemental Sharpening Stone
    28463, // Ironvine Belt
    36122, // Earthforged Leggings
    36128, // Light Emberforged Hammer
    36125, // Light Earthforged Blade
    36124, // Windforged Leggings
    36126, // Light Skyforged Axe
    36129, // Heavy Earthforged Breastplate
    36130, // Stormforged Hauberk
    36131, // Windforged Rapier
    36133, // Stoneforged Claymore
    26011, // Tranquil Mechanical Yeti
    26426, // Rockets
    26423,
    26416,
    26428,
    26427,
    26420,
    26425,
    26424,
    26422,
    26417,
    26421,
    26418,
    15295, // Dark Iron Shoulders
    15293, // Dark Iron Mail
    9980,  // Ornate Mithril Helm
    32765, // Transmutes TBC
    32766, 
    28567,
    28569,
    28566,
    28585,
    28584,
    28582,
    28583,
    28580,
    28581,
    29688,
    28569,
    28568,
    1230564, // Mana Well
    2365, // Draught of Tongues
]);


// Items that should be crafted to cover material needs
const materialCraftItems = new Set([
  // Tailoring
  2963,  // Bolt of Linen Cloth
  2964,  // Bolt of Woolen Cloth
  3865,  // Bolt of Silk Cloth
  3866,  // Bolt of Mageweave
  18401, // Bolt of Runecloth
]);


export type SkillGapReason = 'sale-rate' | 'skill-chance' | 'unpriced' | 'no-recipe' | 'bop';

export type PlanStep =
    | {
        recipe: Recipe;
        crafts: number;
        cost:   number;  // Material cost only (crafts × material cost per craft)
        recipeCost?: number;  // Recipe acquisition cost (one-time, not per craft)
        endSkill: number;
        note?:  string;
    }
    | {
        upgradeName: string;
        /** Skill the following step still starts from. This does not move the route. */
        endSkill:   number;
        /** Profession rank to train before crafting past this skill. */
        skill: number;
        /** Trainer cost in copper. */
        cost: number;
        /** Items bought from the auction house to learn the rank, when it has no trainer. */
        buys?: { itemId: number; name: string; quantity: number }[];
        note?:      string;
    }
    | {
        gap: SkillGapReason;
        endSkill: number;
        note: string;
    };

export function gapExplanation(reason: SkillGapReason, start: number, end: number, minSaleRatePercent: number, minSkillChancePercent = 0): string {
    if (reason === 'sale-rate') {
        return `No craft from ${start} to ${end} meets the ${minSaleRatePercent}% sale rate.`;
    }
    if (reason === 'skill-chance') {
        return `No craft from ${start} to ${end} has at least a ${minSkillChancePercent}% chance to skill up.`;
    }
    if (reason === 'unpriced') {
        return `No craft from ${start} to ${end} can be priced. The auction data does not cover a route through this stretch.`;
    }
    if (reason === 'bop') {
        return `Every craft from ${start} to ${end} is learned from a Bind on Pickup recipe item.`;
    }
    return `No recipe raises skill from ${start} to ${end}.`;
}

// Types for our DP solution
type DPStep = {
    recipe?: Recipe;
    upgradeName?: string;
    crafts?: number;
    cost: number;  // Material cost only
    recipeCost?: number;  // Recipe acquisition cost (one-time)
    endSkill: number;
    note?: string;
};

type DPState = {
    steps: DPStep[];
    totalCost: number;
    finalSkill: number;
};

// Backward DP state with shopping list
type BackwardDPState = {
    steps: DPStep[];
    totalCost: number;
    startSkill: number;
    shoppingList: Map<number, number>; // itemId -> quantity needed
};

type DPResult = {
    steps: DPStep[];
    totalCost: number;
};

/**
 * Build a map of recipe ID -> item ID for recipes that produce craftable items
 * Uses materials.json to find which recipes produce which items
 */
function buildRecipeProducesMap(materialInfo: Record<number, MaterialInfo>): Map<number, number> {
    const recipeProduces = new Map<number, number>();
    
    for (const [itemIdStr, material] of Object.entries(materialInfo)) {
        const itemId = Number(itemIdStr);
        if (material.createdBy?.spellId) {
            // Recipe with spellId produces this item
            recipeProduces.set(material.createdBy.spellId, itemId);
        }
    }
    
    return recipeProduces;
}

export function makeDynamicPlan(
    skill: number,
    target: number,
    recipes: Recipe[],
    prices: PriceMap,
    materialInfo: Record<number, MaterialInfo>,
    profession: string,
    includeRecipeCost: boolean = false,
    skipLimitedStock: boolean = true,
    useMarketValue: boolean = false,
    recalculateForEachLevel: boolean = false,
    optimizeSubCrafting: boolean = true,
    currentProfessionRecipeIds?: Set<number>,
    priceSourcing: PriceSourcing = 'cost',
    regionSaleRate?: RegionSaleRateMap,
    includeCurrencyRecipes: boolean = false,
    faction: string = 'Alliance',
    minSaleRate: number = MIN_SALE_RATE_AH_MODE,
    hideBopRecipeItems: boolean = false,
    workingOvertime: number = 0,
    minSkillUpChance: number = 0,
    preferredRecipes?: RecipePreference[],
    requireCraftingStations: boolean = true
): { steps: PlanStep[]; totalCost: number; finalSkill: number } {
    // Build recipe produces map (static data)
    const recipeProduces = buildRecipeProducesMap(materialInfo);
    
    const startSkill = skill;
    
    const rodRecipes = profession === "Enchanting"
        ? recipes
            .filter(
            r =>
                ENCHANTING_ROD_SPELL_IDS.has(r.id) &&
                firstCraftSkill(r) >= startSkill &&
                firstCraftSkill(r) <= target
            )
            .sort((a, b) => getEffectiveMinSkill(a) - getEffectiveMinSkill(b))
        : [];

    const engineeringToolRecipes = profession === "Engineering"
        ? recipes
            .filter(
            r =>
                ENGINEERING_TOOL_SPELL_IDS.has(r.id) &&
                firstCraftSkill(r) >= startSkill &&
                firstCraftSkill(r) <= target
            )
            .sort((a, b) => getEffectiveMinSkill(a) - getEffectiveMinSkill(b))
        : [];

    // Initialize backward DP table
    const dp: Record<number, BackwardDPState> = {};

    // Base case at target skill
    dp[target] = {
        steps: [],
        totalCost: 0,
        startSkill: target,
        shoppingList: new Map()
    };

    // Use per-level mode for short ranges (target - skill <= 10) to fix empty planner for 1→10
    const range = target - startSkill;
    const usePerLevelForShortRange = range <= 10;
    const effectiveRecalculate = recalculateForEachLevel || usePerLevelForShortRange;

    // Backward DP: work from target down to startSkill
    if (effectiveRecalculate) {
        // Original behavior: recalculate for each skill level
    for (let currentSkill = target; currentSkill >= startSkill; currentSkill--) {
        const currentState = dp[currentSkill];
        if (!currentState) continue;

        // Handle rods if needed (going backward, so check if rod is needed at currentSkill)
        if (rodRecipes.length) {
            const rod = rodRecipes.find(r => firstCraftSkill(r) === currentSkill);
            if (rod && currentSkill === startSkill) {
                const rodMaterialCost = craftCost(rod, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
                const rodRecipeCost = includeRecipeCost ?
                    craftCost(rod, prices, materialInfo, true, true, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession) : 0;
                const skillUpsFromRod = Math.max(1, Math.floor(expectedSkillUps(rod, startSkill, workingOvertime)));
                const kept = new Map(currentState.shoppingList);
                for (const [matId, qty] of Object.entries(rod.materials)) {
                    const itemId = Number(matId);
                    if (ENCHANTING_ROD_PRODUCT_ITEM_IDS.has(itemId)) continue;
                    kept.set(itemId, (kept.get(itemId) || 0) + qty);
                }
                const producesId = recipeProduces.get(rod.id);
                if (producesId) kept.set(producesId, Math.max(0, (kept.get(producesId) || 0) - 1));
                dp[startSkill] = {
                    steps: [{
                        recipe: rod,
                        crafts: 1,
                        cost: rodMaterialCost,
                        recipeCost: rodRecipeCost > 0 ? rodRecipeCost : undefined,
                        endSkill: startSkill + skillUpsFromRod,
                        note: "Required enchanting rod"
                    }, ...currentState.steps],
                    totalCost: currentState.totalCost + rodMaterialCost + rodRecipeCost,
                    startSkill,
                    shoppingList: kept
                };
                break;
            }
            if (rod) {
                const rodMaterialCost = craftCost(rod, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
                const rodRecipeCost = includeRecipeCost ? 
                    craftCost(rod, prices, materialInfo, true, true, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession) : 0;
                // Calculate skill-up from crafting the rod at currentSkill - 1
                const skillBeforeRod = currentSkill - 1;
                const skillUpsFromRod = Math.floor(expectedSkillUps(rod, skillBeforeRod, workingOvertime));
                const endSkillAfterRod = skillBeforeRod + skillUpsFromRod;
                const newState: BackwardDPState = {
                    steps: [{
                    recipe: rod,
                    crafts: 1,
                        cost: rodMaterialCost,  // Material cost only
                        recipeCost: rodRecipeCost > 0 ? rodRecipeCost : undefined,  // Recipe cost separately
                        endSkill: endSkillAfterRod,
                    note: "Required enchanting rod"
                    }, ...currentState.steps],
                    totalCost: currentState.totalCost + rodMaterialCost + rodRecipeCost,
                    startSkill: currentSkill - 1,
                    shoppingList: new Map(currentState.shoppingList)
                };
                
                // Add rod materials to shopping list (exclude rod products - made in previous rod step)
                for (const [matId, qty] of Object.entries(rod.materials)) {
                    const itemId = Number(matId);
                    if (ENCHANTING_ROD_PRODUCT_ITEM_IDS.has(itemId)) continue;
                    const current = newState.shoppingList.get(itemId) || 0;
                    newState.shoppingList.set(itemId, current + qty);
                }
                
                // Consume produced material if rod produces something
                const producesId = recipeProduces.get(rod.id);
                if (producesId) {
                    const current = newState.shoppingList.get(producesId) || 0;
                    newState.shoppingList.set(producesId, Math.max(0, current - 1));
                }
                
                dp[currentSkill - 1] = newState;
                continue;
            }
        }

        // Handle engineering tools if needed (going backward)
        if (engineeringToolRecipes.length) {
            const tool = engineeringToolRecipes.find(r => firstCraftSkill(r) === currentSkill);
            if (tool) {
                const toolMaterialCost = craftCost(tool, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
                const toolRecipeCost = includeRecipeCost ? 
                    craftCost(tool, prices, materialInfo, true, true, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession) : 0;
                const skillBeforeTool = currentSkill - 1;
                const skillUpsFromTool = Math.floor(expectedSkillUps(tool, skillBeforeTool, workingOvertime));
                const endSkillAfterTool = skillBeforeTool + skillUpsFromTool;
                const newState: BackwardDPState = {
                    steps: [{
                        recipe: tool,
                        crafts: 1,
                        cost: toolMaterialCost,
                        recipeCost: toolRecipeCost > 0 ? toolRecipeCost : undefined,
                        endSkill: endSkillAfterTool,
                        note: "Required engineering tool"
                    }, ...currentState.steps],
                    totalCost: currentState.totalCost + toolMaterialCost + toolRecipeCost,
                    startSkill: currentSkill - 1,
                    shoppingList: new Map(currentState.shoppingList)
                };
                
                for (const [matId, qty] of Object.entries(tool.materials)) {
                    const itemId = Number(matId);
                    if (ENGINEERING_TOOL_PRODUCT_ITEM_IDS.has(itemId)) continue;
                    const current = newState.shoppingList.get(itemId) || 0;
                    newState.shoppingList.set(itemId, current + qty);
                }
                
                const producesId = recipeProduces.get(tool.id);
                if (producesId) {
                    const current = newState.shoppingList.get(producesId) || 0;
                    newState.shoppingList.set(producesId, Math.max(0, current - 1));
                }
                
                dp[currentSkill - 1] = newState;
                continue;
            }
        }

        // A rod or tool learned at the starting skill is part of this plan, not a step below it.
        if (currentSkill === startSkill) break;

        // Find all valid recipes for this skill level
        const validRecipes = recipes.filter(r => {
            if (ENCHANTING_ROD_SPELL_IDS.has(r.id) || ENGINEERING_TOOL_SPELL_IDS.has(r.id)) return false;
            const chance = expectedSkillUps(r, currentSkill - 1, workingOvertime);
            if (getEffectiveMinSkill(r) > currentSkill - 1 || 
                chance <= 0 || 
                blacklistedSpellIds.has(r.id) ||
                isTransmuteRecipe(r) ||
                isSkillCooldownRecipe(r) ||
                isSeasonalRecipe(r) ||
                !isRecipeObtainable(r, materialInfo) ||
                (!includeCurrencyRecipes && isCurrencyRecipe(r, materialInfo)) ||
                isWrongFactionRecipe(r, materialInfo, faction) ||
                (hideBopRecipeItems && isBopRecipeItem(r, materialInfo)) ||
                (requireCraftingStations && stationNotYetPlaceable(r, currentSkill - 1))) {
                return false;
            }

            if (chance < skillUpChanceFloor(priceSourcing, minSkillUpChance)) {
                return false;
            }

            // In auction-house mode: exclude recipes whose output has < 4 auctions (unreliable price data)
            if (priceSourcing === 'auction-house' && r.produces?.id) {
                const numAuctions = prices[r.produces.id]?.numAuctions;
                if (typeof numAuctions === 'number' && numAuctions < MIN_NUM_AUCTIONS_AH_MODE) return false;

                // Skip outputs TSM says rarely sell. Items missing from the region file stay eligible.
                if (regionSaleRate && isBelowMinSaleRate(regionSaleRate.get(r.produces.id), minSaleRate)) return false;

                // Exclude recipes with > 500% profit margin (likely outlier data)
                const materialCost = craftCost(r, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, 'cost', profession);
                const priceData = prices[r.produces.id];
                const ahPricePerItem = useMarketValue
                    ? (priceData?.marketValue ?? priceData?.minBuyout ?? 0)
                    : (priceData?.minBuyout ?? priceData?.marketValue ?? 0);
                const ahRevenue = ahPricePerItem * (r.produces.quantity ?? 1);
                if (materialCost > 0 && (ahRevenue - materialCost) / materialCost > MAX_PROFIT_MARGIN_AH_MODE) return false;
                if (materialCost <= 0 && ahRevenue > 0) return false; // infinite profit = outlier
            }

            // Skip recipes with no recipe cost (unavailable BoP seasonal recipes)
            if (r.source) {
                const recipeCostData = getRecipeCost(r, prices, materialInfo, useMarketValue);
                // If both vendorPrice and ahPrice are null, recipe is unavailable
                if (recipeCostData.vendorPrice === null && recipeCostData.ahPrice === null) {
                    return false;
                }
            }

            // Skip limited stock BoP recipes if enabled (can't be acquired reliably)
            // Limited stock recipes that aren't BoP are allowed (can use AH price)
            if (skipLimitedStock && r.source?.type === 'item' && r.source.recipeItemId) {
                const recipeInfo = materialInfo[r.source.recipeItemId];
                if (recipeInfo?.limitedStock && recipeInfo?.bop) {
                    return false;
                }
            }
            
            return true;
        });

        if (validRecipes.length === 0) continue;

        // Calculate cost per skill-up for all valid recipes
        // PHASE 1: Calculate material costs only for initial selection
        const recipeCosts = validRecipes.map(recipe => {
            const chance = expectedSkillUps(recipe, currentSkill - 1, workingOvertime);
            if (chance <= 0) {
                return {
                    recipe,
                    materialCostPerSkillUp: Infinity,
                    recipeCostValue: 0,
                    baseCost: 0
                };
            }
            
            // Material cost only (for selection)
            const materialCostPerCraft = craftCost(recipe, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
            const materialCostPerSkillUp = materialCostPerCraft / chance;
            
            // Recipe cost (for later comparison)
            let recipeCostValue = 0;
            if (includeRecipeCost && recipe.source) {
                const recipeCostData = getRecipeCost(recipe, prices, materialInfo, useMarketValue);
                if (recipeCostData.isLimitedStock && recipeCostData.ahPrice !== null) {
                    recipeCostValue = recipeCostData.ahPrice;
                } else if (recipeCostData.vendorPrice !== null || recipeCostData.ahPrice !== null) {
                    recipeCostValue = recipeCostData.ahPrice ?? recipeCostData.vendorPrice ?? 0;
                }
            }
            
            return {
                recipe,
                materialCostPerSkillUp,
                recipeCostValue,
                baseCost: materialCostPerCraft
            };
        }).filter(r => isFinite(r.materialCostPerSkillUp));

        if (recipeCosts.length === 0) continue;

        // Find cheapest recipe based on material costs only
        recipeCosts.sort((a, b) => a.materialCostPerSkillUp - b.materialCostPerSkillUp);
        const cheapestRecipe = recipeCosts[0];
        const cheapestMaterialCost = cheapestRecipe.materialCostPerSkillUp;

        // Find chain recipes (produce items on shopping list) within 20% threshold
        const chainRecipes = recipeCosts.filter(r => {
            const producesId = recipeProduces.get(r.recipe.id);
            if (!producesId) return false;
            
            const needed = currentState.shoppingList.get(producesId) || 0;
            if (needed <= 0) return false;
            
            // Within 20% threshold (based on material costs)
            return r.materialCostPerSkillUp <= cheapestMaterialCost * 1.2;
        });

        // PHASE 1: Select recipe based on material costs only
        let selectedRecipeData = chainRecipes.length > 0 
            ? chainRecipes[0]  // Cheapest chain recipe
            : cheapestRecipe;   // Cheapest overall

        // PHASE 2: Check if we should switch to an alternative based on total cost
        // This happens when the current recipe is ending or better alternatives exist
        let selectedRecipe = selectedRecipeData.recipe;
        const selectedGray = selectedRecipe.difficulty.gray ?? Infinity;
        
        // Check if recipe is becoming suboptimal
        const isNearGray = currentSkill - 1 >= selectedGray - 1; // At or near gray
        const hasBetterMaterialCost = recipeCosts.length > 1 && recipeCosts[0].recipe.id !== selectedRecipe.id;
        
        // Check if we're currently using a recipe (look at previous step)
        const currentRecipeInUse = currentState.steps.length > 0 && 
            'recipe' in currentState.steps[0] && 
            currentState.steps[0].recipe?.id === selectedRecipe.id;
        
        // Estimate how many skill-ups this recipe will be used for
        // If already in use, estimate remaining usage; otherwise estimate full usage
        let estimatedSkillUpsUsed = 1; // Default to 1 for single-level
        if (currentRecipeInUse) {
            // Recipe already in use - estimate remaining skill-ups until gray
            estimatedSkillUpsUsed = Math.max(1, selectedGray - (currentSkill - 1));
        } else {
            // New recipe - estimate usage from current skill to gray
            estimatedSkillUpsUsed = Math.max(1, selectedGray - (currentSkill - 1));
        }
        
        // If recipe is ending or alternatives exist, compare total costs
        if ((isNearGray || hasBetterMaterialCost || !currentRecipeInUse) && recipeCosts.length > 1) {
            // Calculate total cost for selected recipe (materials + amortized recipe cost)
            const selectedMaterialCostPerSkillUp = selectedRecipeData.materialCostPerSkillUp;
            const selectedRecipeCostAmortized = selectedRecipeData.recipeCostValue / estimatedSkillUpsUsed;
            const selectedTotalCostPerSkillUp = selectedMaterialCostPerSkillUp + selectedRecipeCostAmortized;
            
            // Compare with top alternatives: top 3 by material cost + free recipes (can be cheaper overall)
            const topByMaterial = recipeCosts.slice(0, Math.min(3, recipeCosts.length));
            const freeRecipes = recipeCosts.filter(r => r.recipeCostValue === 0 && !topByMaterial.some(t => t.recipe.id === r.recipe.id));
            const alternativesToConsider = [...topByMaterial, ...freeRecipes]
                .filter(r => r.recipe.id !== selectedRecipe.id)
                .map(alt => {
                    const altGray = alt.recipe.difficulty.gray ?? Infinity;
                    const altEstimatedSkillUps = Math.max(1, altGray - (currentSkill - 1));
                    const altMaterialCostPerSkillUp = alt.materialCostPerSkillUp;
                    const altRecipeCostAmortized = alt.recipeCostValue / altEstimatedSkillUps;
                    const altTotalCostPerSkillUp = altMaterialCostPerSkillUp + altRecipeCostAmortized;
                    
                    return {
                        ...alt,
                        totalCostPerSkillUp: altTotalCostPerSkillUp,
                        savings: selectedTotalCostPerSkillUp - altTotalCostPerSkillUp
                    };
                });
            
            // Find cheapest alternative including recipe costs
            alternativesToConsider.sort((a, b) => a.totalCostPerSkillUp - b.totalCostPerSkillUp);
            const cheapestAlternative = alternativesToConsider[0];
            
            // Switch if alternative is cheaper overall
            if (cheapestAlternative && cheapestAlternative.totalCostPerSkillUp < selectedTotalCostPerSkillUp) {
                selectedRecipeData = cheapestAlternative;
            }
        }
        selectedRecipeData = preferRecipeChoice(selectedRecipeData, recipeCosts, preferredRecipes);
        selectedRecipe = selectedRecipeData.recipe;
        const chance = expectedSkillUps(selectedRecipe, currentSkill - 1, workingOvertime);
            const crafts = Math.ceil(1 / chance);
        const materialCostPerCraft = craftCost(selectedRecipe, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
        const materialCost = materialCostPerCraft * crafts;
        const recipeCost = includeRecipeCost ? 
            craftCost(selectedRecipe, prices, materialInfo, true, true, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession) : 0;
        // Store material cost in step.cost, recipe cost separately
        const totalStepCost = materialCost;

        // Create new state
        const newShoppingList = new Map(currentState.shoppingList);
        
        // Add selected recipe's materials to shopping list
        for (const [matId, qty] of Object.entries(selectedRecipe.materials)) {
            const itemId = Number(matId);
            const needed = qty * crafts;
            const current = newShoppingList.get(itemId) || 0;
            newShoppingList.set(itemId, current + needed);
        }
        
        // Consume produced material from shopping list
        const producesId = recipeProduces.get(selectedRecipe.id);
        if (producesId) {
            const outputQty = selectedRecipe.produces?.quantity ?? 1;
            const produced = crafts * outputQty;
            const current = newShoppingList.get(producesId) || 0;
            newShoppingList.set(producesId, Math.max(0, current - produced));
        }

        const newState: BackwardDPState = {
            steps: [{
                recipe: selectedRecipe,
                crafts,
                cost: materialCost,  // Material cost only
                recipeCost: recipeCost > 0 ? recipeCost : undefined,  // Recipe cost separately
                endSkill: currentSkill,
            }, ...currentState.steps],
            totalCost: currentState.totalCost + materialCost + recipeCost,  // Include recipe cost in total
            startSkill: currentSkill - 1,
            shoppingList: newShoppingList
        };

        // Update DP table (keep best state at each skill level)
        if (!dp[currentSkill - 1] || newState.totalCost < dp[currentSkill - 1].totalCost) {
            dp[currentSkill - 1] = newState;
        }
    }
    } else {
        // New behavior: work in 5-skill batches
        // Process batches backwards, handling rods when we encounter them (same as per-level logic)
        // Track which skill levels we've processed to avoid reprocessing
        const processedSkills = new Set<number>();
        
        // Keep processing until we've covered all skill levels
        const maxIterations = 1000; // Safety limit
        let iteration = 0;
        
        while (iteration < maxIterations) {
            iteration++;
            
            // Find the highest skill level we have a state for that hasn't been processed
            const allStates = Object.keys(dp).map(Number).filter(s => s >= startSkill && s <= target);
            const availableSkills = allStates
                .filter(s => !processedSkills.has(s))
                .sort((a, b) => b - a); // Sort descending
            
            if (availableSkills.length === 0) {
                break;
            }
            
            const batchEnd = availableSkills[0]; // Process highest unprocessed skill
            
            // Align batch boundaries to breakpoints at multiples of 5 (0, 5, 10, 15, ...)
            // Recipe difficulty changes at these breakpoints, so batches should align with them.
            // Example: 1→14 becomes 1→5, 5→10, 10→14 (not 1→4, 4→9, 9→14)
            const breakpointBelow = Math.floor((batchEnd - 1) / 5) * 5;
            const batchStart = Math.max(startSkill, breakpointBelow);
            const currentState = dp[batchEnd];
            
            if (!currentState) {
                processedSkills.add(batchEnd); // Mark as processed even if skipped
                continue;
            }

            // Find all valid recipes for this batch
            // Exclude rods and engineering tools - they are handled separately (ALWAYS exclude, regardless of profession check)
            const validRecipes = recipes.filter(r => {
                // ALWAYS exclude rods - they are handled separately
                if (ENCHANTING_ROD_SPELL_IDS.has(r.id)) {
                    return false;
                }
                // ALWAYS exclude engineering tools - they are handled separately
                if (ENGINEERING_TOOL_SPELL_IDS.has(r.id)) {
                    return false;
                }

                const chance = expectedSkillUps(r, batchEnd - 1, workingOvertime);
                if (getEffectiveMinSkill(r) > batchStart || 
                    chance <= 0 || 
                    blacklistedSpellIds.has(r.id) ||
                    isTransmuteRecipe(r) ||
                    isSkillCooldownRecipe(r) ||
                    isSeasonalRecipe(r) ||
                    !isRecipeObtainable(r, materialInfo) ||
                    (!includeCurrencyRecipes && isCurrencyRecipe(r, materialInfo)) ||
                    isWrongFactionRecipe(r, materialInfo, faction) ||
                    (hideBopRecipeItems && isBopRecipeItem(r, materialInfo)) ||
                    (requireCraftingStations && stationNotYetPlaceable(r, batchStart))) {
                    return false;
                }

                if (chance < skillUpChanceFloor(priceSourcing, minSkillUpChance)) {
                    return false;
                }

                // In auction-house mode: exclude recipes whose output has < 4 auctions (unreliable price data)
                if (priceSourcing === 'auction-house' && r.produces?.id) {
                    const numAuctions = prices[r.produces.id]?.numAuctions;
                    if (typeof numAuctions === 'number' && numAuctions < MIN_NUM_AUCTIONS_AH_MODE) return false;

                    // Skip outputs TSM says rarely sell. Items missing from the region file stay eligible.
                    if (regionSaleRate && isBelowMinSaleRate(regionSaleRate.get(r.produces.id), minSaleRate)) return false;

                    // Exclude recipes with > 500% profit margin (likely outlier data)
                    const materialCost = craftCost(r, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, 'cost', profession);
                    const priceData = prices[r.produces.id];
                    const ahPricePerItem = useMarketValue
                        ? (priceData?.marketValue ?? priceData?.minBuyout ?? 0)
                        : (priceData?.minBuyout ?? priceData?.marketValue ?? 0);
                    const ahRevenue = ahPricePerItem * (r.produces.quantity ?? 1);
                    if (materialCost > 0 && (ahRevenue - materialCost) / materialCost > MAX_PROFIT_MARGIN_AH_MODE) return false;
                    if (materialCost <= 0 && ahRevenue > 0) return false; // infinite profit = outlier
                }

                // Skip recipes with no recipe cost (unavailable BoP seasonal recipes)
                if (r.source) {
                    const recipeCostData = getRecipeCost(r, prices, materialInfo, useMarketValue);
                    // If both vendorPrice and ahPrice are null, recipe is unavailable
                    if (recipeCostData.vendorPrice === null && recipeCostData.ahPrice === null) {
                        return false;
                    }
                }

                // Skip limited stock BoP recipes if enabled (can't be acquired reliably)
                // Limited stock recipes that aren't BoP are allowed (can use AH price)
                if (skipLimitedStock && r.source?.type === 'item' && r.source.recipeItemId) {
                    const recipeInfo = materialInfo[r.source.recipeItemId];
                    if (recipeInfo?.limitedStock && recipeInfo?.bop) {
                        return false;
                    }
                }
                
                return true;
            });

            if (validRecipes.length === 0) {
                processedSkills.add(batchEnd); // Mark as processed even if no recipes
                continue;
            }

            // Calculate cost per skill-up for all valid recipes
            // PHASE 1: Calculate material costs only for initial selection
            const totalSkillUps = batchEnd - batchStart;
            const recipeCosts = validRecipes.map(recipe => {
                // Calculate total crafts needed for the batch using expectedCraftsBetween
                const crafts = expectedCraftsBetween(batchStart, batchEnd, recipe.difficulty, workingOvertime);
                
                if (!isFinite(crafts) || crafts <= 0) {
                    return {
                        recipe,
                        materialCostPerSkillUp: Infinity,
                        recipeCostValue: 0,
                        baseCost: 0,
                        crafts: 0
                    };
                }
                
                // Material cost only (for selection)
                const materialCostPerCraft = craftCost(recipe, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
                const totalMaterialCost = materialCostPerCraft * crafts;
                const materialCostPerSkillUp = totalMaterialCost / totalSkillUps;
                
                // Recipe cost (for later comparison)
                let recipeCostValue = 0;
                if (includeRecipeCost && recipe.source) {
                    const recipeCostData = getRecipeCost(recipe, prices, materialInfo, useMarketValue);
                    if (recipeCostData.isLimitedStock && recipeCostData.ahPrice !== null) {
                        recipeCostValue = recipeCostData.ahPrice;
                    } else if (recipeCostData.vendorPrice !== null || recipeCostData.ahPrice !== null) {
                        recipeCostValue = recipeCostData.ahPrice ?? recipeCostData.vendorPrice ?? 0;
                    }
                }
                
                return {
                    recipe,
                    materialCostPerSkillUp: isFinite(materialCostPerSkillUp) ? materialCostPerSkillUp : Infinity,
                    recipeCostValue,
                    baseCost: materialCostPerCraft,
                    crafts
                };
            }).filter(r => isFinite(r.materialCostPerSkillUp));

            if (recipeCosts.length === 0) continue;

            // Find cheapest recipe based on material costs only
            recipeCosts.sort((a, b) => a.materialCostPerSkillUp - b.materialCostPerSkillUp);
            const cheapestRecipe = recipeCosts[0];
            const cheapestMaterialCost = cheapestRecipe.materialCostPerSkillUp;

            // Find chain recipes (produce items on shopping list) within 20% threshold
            const chainRecipes = recipeCosts.filter(r => {
                const producesId = recipeProduces.get(r.recipe.id);
                if (!producesId) return false;
                
                const needed = currentState.shoppingList.get(producesId) || 0;
                if (needed <= 0) return false;
                
                // Within 20% threshold (based on material costs)
                return r.materialCostPerSkillUp <= cheapestMaterialCost * 1.2;
            });

            // PHASE 1: Select recipe based on material costs only
            let selectedRecipeData = chainRecipes.length > 0 
                ? chainRecipes[0]
                : cheapestRecipe;

            // PHASE 2: Check if we should switch to an alternative based on total cost
            let selectedRecipe = selectedRecipeData.recipe;
            const selectedGray = selectedRecipe.difficulty.gray ?? Infinity;
            
            // Check if recipe is becoming suboptimal
            const isNearGray = batchEnd >= selectedGray - 1; // Batch reaches near gray
            const hasBetterMaterialCost = recipeCosts.length > 1 && recipeCosts[0].recipe.id !== selectedRecipe.id;
            
            // Check if we're currently using a recipe (look at previous step)
            const currentRecipeInUse = currentState.steps.length > 0 && 
                'recipe' in currentState.steps[0] && 
                currentState.steps[0].recipe?.id === selectedRecipe.id;
            
            // Estimate how many skill-ups this recipe will be used for
            let estimatedSkillUpsUsed = totalSkillUps; // Default to batch size
            if (currentRecipeInUse) {
                // Recipe already in use - estimate remaining skill-ups until gray
                estimatedSkillUpsUsed = Math.max(totalSkillUps, selectedGray - batchStart);
            } else {
                // New recipe - estimate usage from batch start to gray
                estimatedSkillUpsUsed = Math.max(totalSkillUps, selectedGray - batchStart);
            }
            
            // If recipe is ending or alternatives exist, compare total costs
            if ((isNearGray || hasBetterMaterialCost || !currentRecipeInUse) && recipeCosts.length > 1) {
                // Calculate total cost for selected recipe (materials + amortized recipe cost)
                const selectedMaterialCostPerSkillUp = selectedRecipeData.materialCostPerSkillUp;
                const selectedRecipeCostAmortized = selectedRecipeData.recipeCostValue / estimatedSkillUpsUsed;
                const selectedTotalCostPerSkillUp = selectedMaterialCostPerSkillUp + selectedRecipeCostAmortized;
                
                // Compare with top alternatives: top 3 by material cost + free recipes (can be cheaper overall)
                const topByMaterial = recipeCosts.slice(0, Math.min(3, recipeCosts.length));
                const freeRecipes = recipeCosts.filter(r => r.recipeCostValue === 0 && !topByMaterial.some(t => t.recipe.id === r.recipe.id));
                const alternativesToConsider = [...topByMaterial, ...freeRecipes]
                    .filter(r => r.recipe.id !== selectedRecipe.id)
                    .map(alt => {
                        const altGray = alt.recipe.difficulty.gray ?? Infinity;
                        const altEstimatedSkillUps = Math.max(totalSkillUps, altGray - batchStart);
                        const altMaterialCostPerSkillUp = alt.materialCostPerSkillUp;
                        const altRecipeCostAmortized = alt.recipeCostValue / altEstimatedSkillUps;
                        const altTotalCostPerSkillUp = altMaterialCostPerSkillUp + altRecipeCostAmortized;
                        
                        return {
                            ...alt,
                            totalCostPerSkillUp: altTotalCostPerSkillUp,
                            savings: selectedTotalCostPerSkillUp - altTotalCostPerSkillUp
                        };
                    });
                
                // Find cheapest alternative including recipe costs
                alternativesToConsider.sort((a, b) => a.totalCostPerSkillUp - b.totalCostPerSkillUp);
                const cheapestAlternative = alternativesToConsider[0];
                
                // Switch if alternative is cheaper overall
                if (cheapestAlternative && cheapestAlternative.totalCostPerSkillUp < selectedTotalCostPerSkillUp) {
                    selectedRecipeData = cheapestAlternative;
                    selectedRecipe = selectedRecipeData.recipe;
                }
            }
            selectedRecipeData = preferRecipeChoice(selectedRecipeData, recipeCosts, preferredRecipes);
            selectedRecipe = selectedRecipeData.recipe;

            // Check if a rod or engineering tool falls within this batch (AFTER selecting the optimal recipe)
            let rod: Recipe | undefined;
            let tool: Recipe | undefined;
            if (rodRecipes.length && profession === "Enchanting") {
                // Check if rod falls within batch range (inclusive on both ends)
                rod = rodRecipes.find(r => firstCraftSkill(r) >= batchStart && firstCraftSkill(r) <= batchEnd);
                
                // The first batch starts at 1 even when its breakpoint is 0, so a skill-1 rod still belongs here.
                if (!rod && batchStart === 1) {
                    rod = rodRecipes.find(r => firstCraftSkill(r) === 1);
                }
            }
            if (engineeringToolRecipes.length && profession === "Engineering") {
                tool = engineeringToolRecipes.find(r => firstCraftSkill(r) >= batchStart && firstCraftSkill(r) <= batchEnd);
            }
            
            // Calculate crafts needed for the batch, split by rod/tool if present
            // If rod/tool exists, we need:
            // 1. Crafts from batchStart to rod/tool effective minSkill (exclusive)
            // 2. Rod/tool step at rod/tool effective minSkill
            // 3. Crafts from endSkillAfterRod to batchEnd (if endSkillAfterRod < batchEnd)
            const requiredRecipe = rod ?? tool;
            let craftsBeforeRod = 0;
            let craftsAfterRod = 0;
            const rodMinSkill = requiredRecipe ? firstCraftSkill(requiredRecipe) : 0;
            
            if (requiredRecipe) {
                // Calculate crafts before rod/tool using sum-of-reciprocals
                const skillUpsBeforeRod = rodMinSkill - batchStart;
                if (skillUpsBeforeRod > 0) {
                    let sumOfReciprocals = 0;
                    for (let lvl = batchStart; lvl < rodMinSkill; lvl++) {
                        const chance = expectedSkillUps(selectedRecipe, lvl, workingOvertime);
                        if (chance > 0) {
                            sumOfReciprocals += 1 / chance;
                        } else {
                            craftsBeforeRod = Infinity;
                            break;
                        }
                    }
                    if (craftsBeforeRod !== Infinity) {
                        craftsBeforeRod = Math.ceil(sumOfReciprocals);
                    }
                }
                
                // Calculate skill-ups from rod/tool and end skill after
                const skillUpsFromRod = Math.floor(expectedSkillUps(requiredRecipe, rodMinSkill, workingOvertime));
                const endSkillAfterRod = rodMinSkill + skillUpsFromRod;
                
                // Calculate crafts after rod using sum-of-reciprocals (if needed)
                if (endSkillAfterRod < batchEnd) {
                    let sumOfReciprocals = 0;
                    for (let lvl = endSkillAfterRod; lvl < batchEnd; lvl++) {
                        const chance = expectedSkillUps(selectedRecipe, lvl, workingOvertime);
                        if (chance > 0) {
                            sumOfReciprocals += 1 / chance;
                        } else {
                            craftsAfterRod = Infinity;
                            break;
                        }
                    }
                    if (craftsAfterRod !== Infinity) {
                        craftsAfterRod = Math.ceil(sumOfReciprocals);
                    }
                }
            } else {
                // No rod, calculate crafts for entire batch using sum-of-reciprocals
                const totalSkillUps = batchEnd - batchStart;
                if (totalSkillUps > 0) {
                    let sumOfReciprocals = 0;
                    for (let lvl = batchStart; lvl < batchEnd; lvl++) {
                        const chance = expectedSkillUps(selectedRecipe, lvl, workingOvertime);
                        if (chance > 0) {
                            sumOfReciprocals += 1 / chance;
                        } else {
                            craftsBeforeRod = Infinity;
                            break;
                        }
                    }
                    if (craftsBeforeRod !== Infinity) {
                        craftsBeforeRod = Math.ceil(sumOfReciprocals);
                    }
                }
            }

            const materialCostPerCraft = craftCost(selectedRecipe, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
            const recipeCost = includeRecipeCost ? 
                craftCost(selectedRecipe, prices, materialInfo, true, true, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession) : 0;

            // Create new state
            const newShoppingList = new Map(currentState.shoppingList);
            const steps: DPStep[] = [];
            
            // If rod/tool exists in this batch, add rod/tool step and regular recipe steps
            if (requiredRecipe) {
                const rodMaterialCost = craftCost(requiredRecipe, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
                const rodRecipeCost = includeRecipeCost ? 
                    craftCost(requiredRecipe, prices, materialInfo, true, true, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession) : 0;
                
                // Calculate skill-ups from rod/tool
                const skillUpsFromRod = Math.floor(expectedSkillUps(requiredRecipe, rodMinSkill, workingOvertime));
                const endSkillAfterRod = rodMinSkill + skillUpsFromRod;
                
                // Add recipe step for levels before rod (if any)
                if (craftsBeforeRod > 0) {
                    const beforeRodCost = materialCostPerCraft * craftsBeforeRod;
                    steps.push({
                        recipe: selectedRecipe,
                        crafts: craftsBeforeRod,
                        cost: beforeRodCost,
                        recipeCost: recipeCost > 0 ? recipeCost : undefined,
                        endSkill: rodMinSkill,
                    });
                    
                    // Add materials for before-rod crafts
                    for (const [matId, qty] of Object.entries(selectedRecipe.materials)) {
                        const itemId = Number(matId);
                        const needed = qty * craftsBeforeRod;
                        const current = newShoppingList.get(itemId) || 0;
                        newShoppingList.set(itemId, current + needed);
                    }
                    
                    // Consume produced material
                    const producesId = recipeProduces.get(selectedRecipe.id);
                    if (producesId) {
                        const outputQty = selectedRecipe.produces?.quantity ?? 1;
                        const produced = craftsBeforeRod * outputQty;
                        const current = newShoppingList.get(producesId) || 0;
                        newShoppingList.set(producesId, Math.max(0, current - produced));
                    }
                }
                
                // Add rod/tool step
                const toolProductIds = rod ? ENCHANTING_ROD_PRODUCT_ITEM_IDS : ENGINEERING_TOOL_PRODUCT_ITEM_IDS;
                const stepNote = rod ? "Required enchanting rod" : "Required engineering tool";
                steps.push({
                    recipe: requiredRecipe,
                        crafts: 1,
                        cost: rodMaterialCost,
                        recipeCost: rodRecipeCost > 0 ? rodRecipeCost : undefined,
                        endSkill: endSkillAfterRod,
                        note: stepNote
                });
                
                // Add rod/tool materials to shopping list (exclude products - made in previous step for rods; tools use basic mats)
                for (const [matId, qty] of Object.entries(requiredRecipe.materials)) {
                    const itemId = Number(matId);
                    if (toolProductIds.has(itemId)) continue;
                    const current = newShoppingList.get(itemId) || 0;
                    newShoppingList.set(itemId, current + qty);
                }
                
                // Consume produced material if rod/tool produces something
                const producesId = recipeProduces.get(requiredRecipe.id);
                if (producesId) {
                    const current = newShoppingList.get(producesId) || 0;
                    newShoppingList.set(producesId, Math.max(0, current - 1));
                }
                
                // Add recipe step for levels after rod/tool (if any)
                if (craftsAfterRod > 0) {
                    const afterRodCost = materialCostPerCraft * craftsAfterRod;
                    steps.push({
                        recipe: selectedRecipe,
                        crafts: craftsAfterRod,
                        cost: afterRodCost,
                        recipeCost: undefined, // Recipe cost already included in first step
                        endSkill: batchEnd,
                    });
                    
                    // Add materials for after-rod crafts
                    for (const [matId, qty] of Object.entries(selectedRecipe.materials)) {
                        const itemId = Number(matId);
                        const needed = qty * craftsAfterRod;
                        const current = newShoppingList.get(itemId) || 0;
                        newShoppingList.set(itemId, current + needed);
                    }
                    
                    // Consume produced material
                    const producesId = recipeProduces.get(selectedRecipe.id);
                    if (producesId) {
                        const outputQty = selectedRecipe.produces?.quantity ?? 1;
                        const produced = craftsAfterRod * outputQty;
                        const current = newShoppingList.get(producesId) || 0;
                        newShoppingList.set(producesId, Math.max(0, current - produced));
                    }
                }
            } else {
                // No rod, add single recipe step for entire batch
                const totalCrafts = craftsBeforeRod;
                const materialCost = materialCostPerCraft * totalCrafts;
                
                if (totalCrafts > 0) {
                    steps.push({
                        recipe: selectedRecipe,
                        crafts: totalCrafts,
                        cost: materialCost,
                        recipeCost: recipeCost > 0 ? recipeCost : undefined,
                        endSkill: batchEnd,
                    });
                    
                    // Add selected recipe's materials to shopping list
                    for (const [matId, qty] of Object.entries(selectedRecipe.materials)) {
                        const itemId = Number(matId);
                        const needed = qty * totalCrafts;
                        const current = newShoppingList.get(itemId) || 0;
                        newShoppingList.set(itemId, current + needed);
                    }
                    
                    // Consume produced material from shopping list
                    const producesId = recipeProduces.get(selectedRecipe.id);
                    if (producesId) {
                        const outputQty = selectedRecipe.produces?.quantity ?? 1;
                        const produced = totalCrafts * outputQty;
                        const current = newShoppingList.get(producesId) || 0;
                        newShoppingList.set(producesId, Math.max(0, current - produced));
                    }
                }
            }

            const totalStepCost = steps.reduce((sum, step) => sum + step.cost + (step.recipeCost || 0), 0);
            const newState: BackwardDPState = {
                steps: [...steps, ...currentState.steps],
                totalCost: currentState.totalCost + totalStepCost,
                startSkill: batchStart,
                shoppingList: newShoppingList
            };

            // Update DP table - store at batchStart (skill level we must reach before crafting this batch)
            const existingState = dp[batchStart];
            if (!existingState || newState.totalCost < existingState.totalCost) {
                dp[batchStart] = newState;
            }
            
            // Mark batchEnd as processed after successfully processing the batch
            processedSkills.add(batchEnd);
        }
        
        if (iteration >= maxIterations) {
            console.warn(`Reached max iterations (${maxIterations}), may not have processed all batches`);
        }
    }


    // Find the best state at startSkill
    let bestState = dp[startSkill];
    if (!bestState) {
        // If we didn't reach the target skill, find the closest state
        const availableSkills = Object.keys(dp).map(Number).filter(s => s >= startSkill);
        if (availableSkills.length > 0) {
            const closestSkill = Math.min(...availableSkills);
            bestState = dp[closestSkill];
        }
    }

    if (!bestState) {
        return { steps: [], totalCost: 0, finalSkill: skill };
    }

    // Convert to PlanStep format
    const planSteps: PlanStep[] = bestState.steps.map(step => {
        if ('recipe' in step && step.recipe && typeof step.crafts === 'number') {
            return {
                recipe: step.recipe,
                crafts: step.crafts,
                cost: step.cost,  // Material cost only
                recipeCost: step.recipeCost,  // Recipe cost separately
                endSkill: step.endSkill,
                note: step.note
            };
        }
        throw new Error('Invalid step type');
    });

    // Merge consecutive steps with same recipe and recalculate crafts to avoid rounding errors
    const mergedSteps: PlanStep[] = (() => {
      const result: PlanStep[] = [];
      let currentStep: PlanStep | null = null;
      let currentStartSkill: number = startSkill;

      for (const step of planSteps) {
        if ('recipe' in step) {
            if (currentStep && 'recipe' in currentStep && currentStep.recipe.id === step.recipe.id) {
                // Merge with current step - recalculate crafts for the combined range
                const combinedEndSkill = step.endSkill;
                let sumOfReciprocals = 0;
                for (let lvl = currentStartSkill; lvl < combinedEndSkill; lvl++) {
                    const chance = expectedSkillUps(currentStep.recipe, lvl, workingOvertime);
                    if (chance > 0) {
                        sumOfReciprocals += 1 / chance;
                    } else {
                        const prevEnd = currentStep.endSkill;
                        result.push(currentStep);
                        currentStep = { ...step };
                        currentStartSkill = prevEnd;
                        continue;
                    }
                }
                const recalculatedCrafts = Math.ceil(sumOfReciprocals);
                const materialCostPerCraft = craftCost(currentStep.recipe, prices, materialInfo, false, false, useMarketValue, optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, profession);
                currentStep.crafts = recalculatedCrafts;
                currentStep.cost = materialCostPerCraft * recalculatedCrafts;
                currentStep.endSkill = combinedEndSkill;
                if (step.recipeCost && !currentStep.recipeCost) {
                    currentStep.recipeCost = step.recipeCost;
                }
            } else {
                if (currentStep) result.push(currentStep);
                currentStep = { ...step };
                currentStartSkill = result.length > 0 && 'endSkill' in result[result.length - 1]
                    ? result[result.length - 1].endSkill
                    : startSkill;
            }
        } else {
            if (currentStep) {
                result.push(currentStep);
                currentStep = null;
            }
            result.push(step);
            currentStartSkill = step.endSkill;
        }
      }
      if (currentStep) result.push(currentStep);
      return result;
    })();

    const totalCost = mergedSteps.reduce((sum, step) => {
        if ('cost' in step) {
            const materialCost = step.cost;
            const recipeCost = 'recipeCost' in step ? (step.recipeCost || 0) : 0;
            return sum + materialCost + recipeCost;
        }
        return sum;
    }, 0);

    if (mergedSteps.length === 0) {
        return { steps: [], totalCost: 0, finalSkill: startSkill };
    }

    return {
        steps: mergedSteps,
        totalCost,
        finalSkill: bestState.startSkill === startSkill ? target : bestState.startSkill
    };
}

type PlanArgs = {
    recipes: Recipe[];
    prices: PriceMap;
    materialInfo: Record<number, MaterialInfo>;
    profession: string;
    includeRecipeCost: boolean;
    skipLimitedStock: boolean;
    useMarketValue: boolean;
    recalculateForEachLevel: boolean;
    optimizeSubCrafting: boolean;
    currentProfessionRecipeIds?: Set<number>;
    priceSourcing: PriceSourcing;
    regionSaleRate?: RegionSaleRateMap;
    includeCurrencyRecipes: boolean;
    faction: string;
    minSaleRate: number;
    hideBopRecipeItems: boolean;
    workingOvertime: number;
    minSkillUpChance: number;
    requireCraftingStations: boolean;
};

/** Why no craft can raise this skill, or null when at least one craft can. */
function skillGapAt(skill: number, args: PlanArgs): SkillGapReason | null {
    let inWindow = false;
    let belowSaleRate = false;
    let aboveSaleRate = false;
    let belowSkillChance = false;
    let sawBop = false;
    const chanceFloor = skillUpChanceFloor(args.priceSourcing, args.minSkillUpChance);
    for (const recipe of args.recipes) {
        if (ENCHANTING_ROD_SPELL_IDS.has(recipe.id) || ENGINEERING_TOOL_SPELL_IDS.has(recipe.id)) continue;
        const chance = expectedSkillUps(recipe, skill, args.workingOvertime);
        if (getEffectiveMinSkill(recipe) > skill ||
            chance <= 0 ||
            blacklistedSpellIds.has(recipe.id) ||
            isTransmuteRecipe(recipe) ||
            isSkillCooldownRecipe(recipe) ||
            isSeasonalRecipe(recipe) ||
            !isRecipeObtainable(recipe, args.materialInfo) ||
            (!args.includeCurrencyRecipes && isCurrencyRecipe(recipe, args.materialInfo)) ||
            isWrongFactionRecipe(recipe, args.materialInfo, args.faction) ||
            (args.requireCraftingStations && stationNotYetPlaceable(recipe, skill))) {
            continue;
        }
        if (args.hideBopRecipeItems && isBopRecipeItem(recipe, args.materialInfo)) {
            sawBop = true;
            continue;
        }
        if (chance < chanceFloor) {
            belowSkillChance = true;
            continue;
        }
        inWindow = true;
        if (args.priceSourcing === 'auction-house' && recipe.produces?.id) {
            const numAuctions = args.prices[recipe.produces.id]?.numAuctions;
            if (typeof numAuctions === 'number' && numAuctions < MIN_NUM_AUCTIONS_AH_MODE) continue;
            if (args.regionSaleRate && isBelowMinSaleRate(args.regionSaleRate.get(recipe.produces.id), args.minSaleRate)) {
                belowSaleRate = true;
                continue;
            }
            aboveSaleRate = true;
        }
        if (recipe.source) {
            const recipeCost = getRecipeCost(recipe, args.prices, args.materialInfo, args.useMarketValue);
            if (recipeCost.vendorPrice === null && recipeCost.ahPrice === null) continue;
        }
        if (args.skipLimitedStock && recipe.source?.type === 'item' && recipe.source.recipeItemId) {
            const info = args.materialInfo[recipe.source.recipeItemId];
            if (info?.limitedStock && info?.bop) continue;
        }
        return null;
    }
    if (!inWindow) return belowSkillChance ? 'skill-chance' : sawBop ? 'bop' : 'no-recipe';
    if (belowSaleRate && !aboveSaleRate) return 'sale-rate';
    return 'unpriced';
}

/** Plan each stretch that has crafts, and leave a gap card where none do. */
export function makeSegmentedPlan(
    skill: number,
    target: number,
    recipes: Recipe[],
    prices: PriceMap,
    materialInfo: Record<number, MaterialInfo>,
    profession: string,
    includeRecipeCost: boolean = false,
    skipLimitedStock: boolean = true,
    useMarketValue: boolean = false,
    recalculateForEachLevel: boolean = false,
    optimizeSubCrafting: boolean = true,
    currentProfessionRecipeIds?: Set<number>,
    priceSourcing: PriceSourcing = 'cost',
    regionSaleRate?: RegionSaleRateMap,
    includeCurrencyRecipes: boolean = false,
    faction: string = 'Alliance',
    minSaleRate: number = MIN_SALE_RATE_AH_MODE,
    hideBopRecipeItems: boolean = false,
    workingOvertime: number = 0,
    minSkillUpChance: number = 0,
    preferredRecipes?: RecipePreference[],
    requireCraftingStations: boolean = true
): { steps: PlanStep[]; totalCost: number; finalSkill: number } {
    const args: PlanArgs = {
        recipes, prices, materialInfo, profession, includeRecipeCost, skipLimitedStock,
        useMarketValue, recalculateForEachLevel, optimizeSubCrafting, currentProfessionRecipeIds,
        priceSourcing, regionSaleRate, includeCurrencyRecipes, faction, minSaleRate, hideBopRecipeItems,
        workingOvertime, minSkillUpChance, requireCraftingStations,
    };
    const runs: { start: number; end: number; reason: SkillGapReason | null }[] = [];
    let cursor = skill;
    while (cursor < target) {
        const reason = skillGapAt(cursor, args);
        let end = cursor + 1;
        while (end < target && skillGapAt(end, args) === reason) end += 1;
        const previous = runs[runs.length - 1];
        if (previous && previous.reason === reason) previous.end = end;
        else runs.push({ start: cursor, end, reason });
        cursor = end;
    }

    const steps: PlanStep[] = [];
    let totalCost = 0;
    const percent = Math.round(minSaleRate * 100);
    const chancePercent = Math.round(skillUpChanceFloor(priceSourcing, minSkillUpChance) * 100);
    for (const run of runs) {
        if (run.reason) {
            steps.push({ gap: run.reason, endSkill: run.end, note: gapExplanation(run.reason, run.start, run.end, percent, chancePercent) });
            continue;
        }
        const planned = makeDynamicPlan(
            run.start, run.end, recipes, prices, materialInfo, profession,
            includeRecipeCost, skipLimitedStock, useMarketValue, recalculateForEachLevel,
            optimizeSubCrafting, currentProfessionRecipeIds, priceSourcing, regionSaleRate,
            includeCurrencyRecipes, faction, minSaleRate, hideBopRecipeItems, workingOvertime, minSkillUpChance,
            preferredRecipes, requireCraftingStations
        );
        const connected = planned.finalSkill >= run.end && planned.steps.some((step) => 'recipe' in step);
        if (connected) {
            steps.push(...planned.steps);
            totalCost += planned.totalCost;
        } else {
            steps.push({ gap: 'unpriced', endSkill: run.end, note: gapExplanation('unpriced', run.start, run.end, percent, chancePercent) });
        }
    }

    return { steps: withProfessionRanks(steps, skill, profession, (rank) => cookingRankPurchase(profession, rank, prices, useMarketValue)), totalCost, finalSkill: target };
}

const PROFESSION_RANKS = [
    { skill: 75, name: 'Journeyman', cost: 500 },
    { skill: 150, name: 'Expert', cost: 5000 },
    { skill: 225, name: 'Artisan', cost: 50000 },
] as const;

/**
 * Cooking has no trainers past Journeyman. Expert comes from the Expert Cookbook and Artisan from the
 * Clamlette Surprise quest, so both are priced at what those items cost on the auction house.
 */
const COOKING_RANK_ITEMS: Record<string, { itemId: number; name: string; quantity: number }[]> = {
    Expert: [{ itemId: 16072, name: 'Expert Cookbook', quantity: 1 }],
    Artisan: [
        { itemId: 12207, name: 'Giant Egg', quantity: 12 },
        { itemId: 7974, name: 'Zesty Clam Meat', quantity: 10 },
        { itemId: 8932, name: 'Alterac Swiss', quantity: 20 },
    ],
};

/** Items bought from the auction house to learn a Cooking rank, or none for other ranks and professions. */
export function cookingRankItems(profession: string, rank: string): { itemId: number; name: string; quantity: number }[] {
    return profession === 'Cooking' ? COOKING_RANK_ITEMS[rank] ?? [] : [];
}

function cookingRankPurchase(profession: string, rank: string, prices: PriceMap, useMarketValue: boolean) {
    const buys = profession === 'Cooking' ? COOKING_RANK_ITEMS[rank] : undefined;
    if (!buys) return null;
    const unit = (itemId: number) => {
        const entry = prices[itemId];
        const price = useMarketValue ? (entry?.marketValue ?? entry?.minBuyout) : (entry?.minBuyout ?? entry?.marketValue);
        return price && price > 0 ? price : 0;
    };
    return { buys, cost: buys.reduce((sum, item) => sum + unit(item.itemId) * item.quantity, 0) };
}

/** Puts each trainer rank at its skill, splitting a craft or gap that runs through it. */
function withProfessionRanks(
    steps: PlanStep[],
    startSkill: number,
    profession: string,
    purchase: (rank: string) => { buys: { itemId: number; name: string; quantity: number }[]; cost: number } | null = () => null
): PlanStep[] {
    const result: PlanStep[] = [];
    let cursor = startSkill;
    for (const step of steps) {
        if (step.endSkill <= cursor) {
            result.push(step);
            continue;
        }
        let pieceStart = cursor;
        let keptRecipeCost = true;
        for (const rank of PROFESSION_RANKS) {
            if (rank.skill < pieceStart || rank.skill >= step.endSkill) continue;
            if (rank.skill > pieceStart) {
                const piece = { ...step, endSkill: rank.skill };
                if (!keptRecipeCost && 'recipeCost' in piece) piece.recipeCost = undefined;
                result.push(piece);
                keptRecipeCost = false;
            }
            const bought = purchase(rank.name);
            result.push({
                upgradeName: `${rank.name} ${profession}`,
                endSkill: rank.skill,
                skill: rank.skill,
                cost: bought ? bought.cost : rank.cost,
                ...(bought && { buys: bought.buys }),
            });
            pieceStart = rank.skill;
        }
        if (pieceStart === cursor) {
            result.push(step);
        } else {
            const remainder = { ...step };
            if ('recipeCost' in remainder) remainder.recipeCost = undefined;
            result.push(remainder);
        }
        cursor = step.endSkill;
    }
    return result;
}

export type MaterialRequirement = {
    itemId: number;
    quantity: number;
    name?: string;  // Optional name for display purposes
    icon?: string;
    quality?: number;
};

export function calculateTotalMaterials(
    steps: PlanStep[],
    materialInfo: Record<number, MaterialInfo>
): MaterialRequirement[] {
    const materialTotals: Record<number, number> = {};

    // Calculate total materials needed
    for (const step of steps) {
        if ('recipe' in step) {
            for (const [itemId, quantity] of Object.entries(step.recipe.materials)) {
                const numItemId = Number(itemId);
                materialTotals[numItemId] = (materialTotals[numItemId] || 0) + quantity * step.crafts;
            }
        }
    }

    // Convert to array and add names
    return Object.entries(materialTotals).map(([itemId, quantity]) => ({
        itemId: Number(itemId),
        quantity,
        name: materialInfo[Number(itemId)]?.name
    })).sort((a, b) => a.itemId - b.itemId);
}