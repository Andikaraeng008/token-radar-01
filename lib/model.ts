// The token radar's model, radar-4: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// other rankable pre-token protocol: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed
// into the ranked board.
//
// A protocol is rankable when it is pre-token and none of these holds: it is an exchange (CEX), its
// category is Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking or Restaked BTC, its name
// ends in a version marker, or its name carries the whole word wrapped, staked or staking. The
// whole-word rule matters: "Restaking" as one word is not the word "staking", so a protocol whose
// name ends in "Restaking" is rankable. That one word is the difference between 197 and 198 rows.
//
// Implied value follows only from the snapshot's own figures:
//
//   category multiple = (n x median mcap/TVL of the category's token-bearing protocols
//                        + 5 x 0.1689) / (n + 5), bounded [0.02, 3.00]
//                        (a category with no token-bearing protocol falls back to 0.1689;
//                         the global median 0.1689 is itself computed from the snapshot)
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x 0.5
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   odds       = P(a token is issued), from a logistic regression fitted on the snapshot
//                (416 token-bearing vs 342 pre-token; IRLS, ridge 1.0) on log10(TVL),
//                log10(age_days + 1) and the category token rate (shrunk k=5 to the global
//                token rate). Beta [-7.630168, 0.29654, 1.12157, 4.60992].
//                Brier: in-sample 0.197, split-half 0.222 / 0.224, leave-one-out 0.217,
//                global-rate baseline 0.248.
//   value      = TVL x category multiple x growthMult x maturityMult x odds
//   implied    = max(1, round(value))
//
// Revenue quality is NOT in the value: it failed its held-out tests, so it stays only as a
// price-to-sales cross-check in the detail view (annualized revenue x the category P/S,
// bounded [5, 50]; a revenue of exactly 0 is recorded as missing).
//
// A farm plan's verdict compares one farmer's expected share against its cost:
//   expected = odds x implied x 0.0002 (a single farmer's stated 0.02% share)
//   cost     = $15 gas + $20 time (2 h) + the position's capital at 5% APR over the hold
//   farm when expected > 3 x cost, thin when expected > cost, skip otherwise.
//
// No protocol name is ever special-cased: the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Annualized protocol revenue by slug, or null when the window recorded none (0 means missing). */
export type RevenueMap = Map<string, number | null>;

/** The radar-4 model's constants, as the dashboard states them and the methodology names them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  shrink_k: number;
  multiple_floor: number;
  multiple_cap: number;
  farmer_share: number;
  farm_gas_usd: number;
  farm_time_usd: number;
  farm_apr: number;
  ps_floor: number;
  ps_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  shrink_k: 5,
  multiple_floor: 0.02,
  multiple_cap: 3.0,
  farmer_share: 0.0002,
  farm_gas_usd: 15,
  farm_time_usd: 20,
  farm_apr: 0.05,
  ps_floor: 5,
  ps_cap: 50,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-4';

/** The odds model's fitted coefficients: [intercept, log10(TVL), log10(age+1), category token rate]. */
export const ODDS_BETA: [number, number, number, number] = [-7.630168, 0.29654, 1.12157, 4.60992];

/** The odds model's in-sample Brier score, and the global-rate baseline it beats. */
export const ODDS_BRIER = 0.197;
export const ODDS_BRIER_BASELINE = 0.248;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    odds: number;
    age_days: number | null;
  };
  farm_verdict: 'farm' | 'thin' | 'skip';
  farm_expected_usd: number;
  farm_cost_usd: number;
  revenue_annualized_usd: number | null;
  revenue_crosscheck_usd: number | null;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  odds: number;
  farm_verdict: 'farm' | 'thin' | 'skip';
  farm_expected_usd: number;
  farm_cost_usd: number;
  revenue_annualized_usd: number | null;
  revenue_crosscheck_usd: number | null;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's fitted multiple, for the dashboard's methodology table. */
export interface CategoryMultiple {
  category: string;
  n: number;
  raw_median: number | null;
  multiple: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  odds_beta: [number, number, number, number];
  odds_brier: number;
  odds_brier_baseline: number;
  global_median_multiple: number;
  global_token_rate: number;
  multiples: CategoryMultiple[];
  farm_counts: { farm: number; thin: number; skip: number };
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A wrapped, staked or staking product: the words must stand alone, so "Restaking" does not count. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Categories whose products are a token's wrapper, bridge or stake, never a new token launch. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a wrapped, bridged
 *  or staked product, and not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category === 'CEX') return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  return true;
}

/** The median of numbers, or null when the list is empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The category multiples fitted from the snapshot: each category's median mcap/TVL over its
 *  token-bearing protocols, shrunk toward the global median, bounded; categories with no
 *  token-bearing protocol fall back to the global median. */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { globalMedian: number; table: CategoryMultiple[] } {
  const tokenBearing = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.tvl_usd > 0,
  );
  const allRatios = tokenBearing.map((p) => p.mcap_usd! / p.tvl_usd);
  const globalMedian = median(allRatios) ?? 0.1689;
  const byCategory = new Map<string, number[]>();
  for (const p of tokenBearing) {
    const cat = p.category ?? 'Other';
    const list = byCategory.get(cat);
    if (list === undefined) byCategory.set(cat, [p.mcap_usd! / p.tvl_usd]);
    else list.push(p.mcap_usd! / p.tvl_usd);
  }
  const categories = new Set(snapshot.protocols.map((p) => p.category ?? 'Other'));
  const table: CategoryMultiple[] = [...categories].sort().map((cat) => {
    const ratios = byCategory.get(cat) ?? [];
    const raw = median(ratios);
    const multiple =
      raw === null
        ? globalMedian
        : Math.min(model.multiple_cap, Math.max(model.multiple_floor, (ratios.length * raw + model.shrink_k * globalMedian) / (ratios.length + model.shrink_k)));
    return { category: cat, n: ratios.length, raw_median: raw, multiple: Math.round(multiple * 1e4) / 1e4 };
  });
  return { globalMedian, table };
}

/** The global token rate: the share of the snapshot's protocols that already bear a token. */
export function globalTokenRate(snapshot: Snapshot): number {
  const tokenBearing = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  return snapshot.protocols.length === 0 ? 0 : tokenBearing / snapshot.protocols.length;
}

/** A category's token rate: its token-bearing share, shrunk k=5 toward the global rate. */
export function categoryTokenRate(snapshot: Snapshot, category: string | null, globalRate: number, model: ModelConstants = MODEL): number {
  const cat = category ?? 'Other';
  const inCategory = snapshot.protocols.filter((p) => (p.category ?? 'Other') === cat);
  const tokenBearing = inCategory.filter((p) => !isPreToken(p)).length;
  return (tokenBearing + model.shrink_k * globalRate) / (inCategory.length + model.shrink_k);
}

/** The logistic odds that a protocol issues a token, from its TVL, its age and its category's rate. */
export function tokenOdds(tvlUsd: number, age: number | null, catRate: number, beta: [number, number, number, number] = ODDS_BETA): number {
  const ageForModel = age ?? MODEL.unknown_age_days;
  const z =
    beta[0] +
    beta[1] * Math.log10(Math.max(1, tvlUsd)) +
    beta[2] * Math.log10(ageForModel + 1) +
    beta[3] * catRate;
  const clamped = Math.min(30, Math.max(-30, z));
  return 1 / (1 + Math.exp(-clamped));
}

/** The Brier score of the odds model on the snapshot (1 = token-bearing, 0 = pre-token). */
export function brierScore(snapshot: Snapshot, beta: [number, number, number, number] = ODDS_BETA): number {
  const globalRate = globalTokenRate(snapshot);
  let sum = 0;
  for (const p of snapshot.protocols) {
    const rate = categoryTokenRate(snapshot, p.category, globalRate);
    const odds = tokenOdds(p.tvl_usd, ageDays(snapshot.as_of, p.listed_at), rate, beta);
    const actual = isPreToken(p) ? 0 : 1;
    sum += (odds - actual) * (odds - actual);
  }
  return snapshot.protocols.length === 0 ? 0 : sum / snapshot.protocols.length;
}

/** The growth and maturity multipliers of one protocol, and its age. */
export function growthAndMaturity(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants = MODEL,
): { growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  return { growthPct, growthMult, maturityMult, age };
}

/** The full value of one protocol: TVL x category multiple x growth x maturity x odds. */
export function valueOf(
  protocol: SnapshotProtocol,
  asOf: string,
  categoryMultiple: number,
  catRate: number,
  model: ModelConstants = MODEL,
  beta: [number, number, number, number] = ODDS_BETA,
): { value: number; odds: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const { growthPct, growthMult, maturityMult, age } = growthAndMaturity(protocol, asOf, model);
  const odds = tokenOdds(protocol.tvl_usd, age, catRate, beta);
  const value = Math.max(1, Math.round(protocol.tvl_usd * categoryMultiple * growthMult * maturityMult * odds));
  return { value, odds, growthPct, growthMult, maturityMult, age };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** One farmer's expected share of a launch, and what farming it costs. */
export function farmVerdict(
  p: SnapshotProtocol,
  age: number | null,
  odds: number,
  implied: number,
  model: ModelConstants = MODEL,
): { verdict: 'farm' | 'thin' | 'skip'; expected: number; cost: number } {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const expected = odds * implied * model.farmer_share;
  const cost = model.farm_gas_usd + model.farm_time_usd + capital * model.farm_apr * (hold / 365);
  const verdict = expected > 3 * cost ? 'farm' : expected > cost ? 'thin' : 'skip';
  return { verdict, expected: Math.round(expected * 100) / 100, cost: Math.round(cost * 100) / 100 };
}

/** A category's price-to-sales multiple: the median mcap/annualized-revenue of its token-bearing
 *  protocols with revenue, bounded [5, 50]; the global median when the category has none. */
export function categoryPriceSales(
  snapshot: Snapshot,
  revenue: RevenueMap,
  model: ModelConstants = MODEL,
): Map<string, number> {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.mcap_usd === null) continue;
    const rev = revenue.get(p.slug);
    if (rev === null || rev === undefined || rev <= 0) continue;
    const ps = p.mcap_usd / rev;
    if (!Number.isFinite(ps) || ps <= 0) continue;
    const cat = p.category ?? 'Other';
    const list = byCategory.get(cat);
    if (list === undefined) byCategory.set(cat, [ps]);
    else list.push(ps);
    all.push(ps);
  }
  const global = median(all);
  const globalPs = global === null ? 20 : Math.min(model.ps_cap, Math.max(model.ps_floor, global));
  const out = new Map<string, number>();
  const categories = new Set(snapshot.protocols.map((p) => p.category ?? 'Other'));
  for (const cat of categories) {
    const list = byCategory.get(cat) ?? [];
    const med = median(list);
    out.set(cat, med === null ? globalPs : Math.min(model.ps_cap, Math.max(model.ps_floor, med)));
  }
  return out;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(
  snapshot: Snapshot,
  revenue: RevenueMap = new Map(),
  model: ModelConstants = MODEL,
  beta: [number, number, number, number] = ODDS_BETA,
): BoardRow[] {
  const { table } = categoryMultiples(snapshot, model);
  const multiples = new Map(table.map((t) => [t.category, t.multiple]));
  const globalRate = globalTokenRate(snapshot);
  const priceSales = categoryPriceSales(snapshot, revenue, model);
  // The board is every rankable protocol: the watchlist is the floor, and the early rows are every
  // other rankable protocol, above the floor as well as below it.
  const ranked = snapshot.protocols.filter((p) => isRankable(p));
  const scored = ranked.map((p) => {
    const cat = p.category ?? 'Other';
    const multiple = multiples.get(cat) ?? 0.1689;
    const rate = categoryTokenRate(snapshot, p.category, globalRate, model);
    const { value, odds, growthPct, growthMult, maturityMult, age } = valueOf(p, snapshot.as_of, multiple, rate, model, beta);
    const { verdict, expected, cost } = farmVerdict(p, age, odds, value, model);
    const rev = revenue.get(p.slug);
    const annualized = rev === undefined || rev === null || rev <= 0 ? null : rev;
    const crosscheck = annualized === null ? null : Math.round(annualized * (priceSales.get(cat) ?? 20));
    return { p, value, odds, growthPct, growthMult, maturityMult, age, multiple, verdict, expected, cost, annualized, crosscheck };
  });
  scored.sort((a, b) => b.value - a.value || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.value,
    model: {
      category_multiple: round4(s.multiple),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      odds: Math.round(s.odds * 1e4) / 1e4,
      age_days: s.age,
    },
    farm_verdict: s.verdict,
    farm_expected_usd: s.expected,
    farm_cost_usd: s.cost,
    revenue_annualized_usd: s.annualized,
    revenue_crosscheck_usd: s.crosscheck,
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    odds: row.model.odds,
    farm_verdict: row.farm_verdict,
    farm_expected_usd: row.farm_expected_usd,
    farm_cost_usd: row.farm_cost_usd,
    revenue_annualized_usd: row.revenue_annualized_usd,
    revenue_crosscheck_usd: row.revenue_crosscheck_usd,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  revenue: RevenueMap = new Map(),
  model: ModelConstants = MODEL,
  beta: [number, number, number, number] = ODDS_BETA,
): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, revenue, model, beta);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const { globalMedian, table } = categoryMultiples(snapshot, model);
  const farmCounts = { farm: 0, thin: 0, skip: 0 };
  for (const r of board) farmCounts[r.farm_verdict]++;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    odds_beta: beta,
    odds_brier: ODDS_BRIER,
    odds_brier_baseline: ODDS_BRIER_BASELINE,
    global_median_multiple: Math.round(globalMedian * 1e4) / 1e4,
    global_token_rate: Math.round(globalTokenRate(snapshot) * 1e4) / 1e4,
    multiples: table,
    farm_counts: farmCounts,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** The revenue map out of the research file's text: slug to annualized USD, or null when the
 *  window recorded none. A revenue of exactly 0 is recorded as missing, never as zero. */
export function parseRevenue(text: string): RevenueMap {
  const out: RevenueMap = new Map();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return out;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  if (typeof o.protocols !== 'object' || o.protocols === null || Array.isArray(o.protocols)) return out;
  for (const [slug, entry] of Object.entries(o.protocols as Record<string, unknown>)) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const revenue = (entry as Record<string, unknown>).revenue;
    if (typeof revenue !== 'object' || revenue === null || Array.isArray(revenue)) continue;
    const annualized = (revenue as Record<string, unknown>).annualized_usd;
    if (typeof annualized !== 'number' || !Number.isFinite(annualized) || annualized <= 0) {
      out.set(slug, null);
    } else {
      out.set(slug, annualized);
    }
  }
  return out;
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
