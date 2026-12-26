import type { SummonSelection } from "./summon.ts";
import { elements } from "./statSheet.ts";
import type { StatRow, Team } from "./types.ts";

export type StrikeTarget = { monster: number; difficulty: string };
export type ReactionRates = { rates: Record<string, { pct: number | null; note: string }> };
export type HitRange = { min: number; max: number };
export type DamageBranch = "normal" | "critical";
type DamagePath = {
  columns?: Record<string, HitRange>;
  inputs: { name: string; value: number; weight: number }[];
  source: string;
  attack: number;
  defense_name: string;
  defense: number;
  reduction: number | null;
  base: number;
  skill_power: number;
  power: number;
  scaled: number;
  elements: { name: string; power: number; resistance: number | null; resistance_element: string; weight: number; excluded: boolean;
    power_sources?: { skill_id: number; name: string; value: number }[] }[];
  none_term: number;
  extra: number;
  element_total: number;
  difficulty_factor: number;
  before_roll: number;
  multiplier: [number, number];
  fixed: number;
  fixed_multiplier: number;
};
type MultiHit = { budget: number } & (
  | { expected_hits: number; expected_damage: number }
  | { unavailable: string }
);
export type Poison = {
  normal_pct?: number;
  critical_pct?: number;
  tick?: number;
  heal?: number;
  immediate?: number;
  repeat?: number;
  bleed?: number;
  bleed_pct?: number;
  field?: number;
  warning?: string;
  notice?: string;
  healing?: boolean;
  notes: string[];
  unavailable?: string;
};
export type AgainEstimate = {
  scenarios: {
    label: string;
    pct: number;
    next_pct: number | null;
    sources: { skill_id: number; name: string; pct: number; condition: string; details: string[]; blocked?: string }[];
  }[];
  notes: string[];
};
export type StrikeResult = { skill_id: number; trigger_id?: number } & (
  | { unavailable: string }
  | { kind: "reaction"; notes: string[] }
  | { kind: "poison"; poison: Poison; notes: string[] }
  | {
      kind: "physical" | "magic" | "breath";
      average_hit?: { normal: number; critical: number; weighted: number };
      damage_source?: Record<DamageBranch, DamagePath>;
      normal: HitRange;
      critical: HitRange;
      crit_pct: number;
      hit_pct?: number;
      hit_note?: string;
      multi_hit?: MultiHit;
      again?: AgainEstimate;
      accuracy_pct?: number;
      block_pct?: number;
      evade_pct?: number;
      notes: string[];
      trap?: { skill_id: number; name: string; condition: string; warning?: string };
      poison?: Poison;
    }
);

export type SheetHit = {
  skill: string;
  enemy: string;
  hit: Extract<StrikeResult, { normal: HitRange }>;
};

const damageNumber = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 4 }).format;

const extraLabels = new Map([["skill_extra", "スキル追加"], ["fixed", "固定加算"], ["adjustment", "最終補正"]]);

export function damageColumns({ hit }: SheetHit) {
  const normal = hit.damage_source?.normal;
  const critical = hit.crit_pct > 0 ? hit.damage_source?.critical : undefined;
  if (!normal?.columns) return [];
  const keys = new Set([...Object.keys(normal.columns), ...Object.keys(critical?.columns ?? {})]);
  const ordered = [...keys].filter(key => !extraLabels.has(key));
  for (const key of extraLabels.keys()) if (keys.has(key)) ordered.push(key);
  return ordered.map(key => {
    const terms = normal.elements.filter(row => row.name === key);
    const term = terms.length === 1 ? terms[0] : undefined;
    const range = (value?: HitRange) => {
      if (!value) return "—";
      return value.min > value.max ? `${damageNumber(value.min)} → ${damageNumber(value.max)}` : damageRange(value);
    };
    return {
      key, label: extraLabels.get(key) ?? key, element: !extraLabels.has(key),
      power: term ? damageNumber(term.power) + "%" : "—",
      resistance: term && term.resistance !== null
        ? (term.resistance_element === key ? "" : term.resistance_element) + damageNumber(term.resistance) + "%" : "—",
      weight: term ? term.excluded ? "加算なし" : "×" + damageNumber(term.weight) : "—",
      normal: range(normal.columns?.[key]), critical: range(critical?.columns?.[key]),
    };
  });
}

export type PowerAddition = { element: string; display: string; steps: [string, string][] };

function signedPower(value: number) {
  return Math.abs(value) < 0.00005 ? "0%" : (value > 0 ? "+" : "") + damageNumber(value) + "%";
}

function powerAddition(term: DamagePath["elements"][number], base: unknown): PowerAddition | null {
  if (typeof base !== "number" || !Number.isFinite(base)) return null;
  const total = term.power - base;
  const steps: [string, string][] = [["表示威力", damageNumber(base) + "%"]];
  let remainder = total;
  for (const source of term.power_sources ?? []) {
    steps.push([source.name, signedPower(source.value)]);
    remainder -= source.value;
  }
  if (Math.abs(remainder) >= 0.00005) steps.push(["その他の差分", signedPower(remainder)]);
  steps.push(["攻撃時威力", damageNumber(term.power) + "%"]);
  return { element: term.name, display: signedPower(total), steps };
}

export function powerMatrix(strike: SheetHit, rows: StatRow[], allStats = rows) {
  const damage = damageColumns(strike);
  const keys: string[] = elements.filter(([, id]) => rows.some(row => row.ability_id === id)).map(([key]) => key);
  const columns = [...new Set([...keys, ...damage.map(col => col.key)])].map(key => {
    const id = elements.find(([name]) => name === key)?.[1];
    const panel = rows.find(row => row.ability_id === id);
    const hit = damage.find(col => col.key === key);
    const terms = strike.hit.damage_source?.normal.elements.filter(row => row.name === key) ?? [];
    const base = allStats.find(row => row.ability_id === id)?.shown_value;
    const addition = terms.length === 1 ? powerAddition(terms[0], base) : null;
    return { key, panel, hit, addition };
  });
  return { columns, hasDamage: damage.length > 0 };
}

export function attackElements({ hit }: SheetHit) {
  const path = hit.damage_source?.normal;
  if (!path) return [];
  const names = new Set(path.elements.map(row => row.name));
  if (path.none_term) names.add("無");
  return [...names];
}

export function powerFormula(path: DamagePath) {
  return `${damageNumber(path.base)} × ${damageNumber(path.power / 100)} ≈ ${damageNumber(path.scaled)}`;
}

export function damageSteps({ hit }: SheetHit, branch: DamageBranch) {
  const path = hit.damage_source?.[branch];
  if (!path) return [];
  const inputs = path.inputs.map(({ name, value, weight }) =>
    `${name} ${damageNumber(value)} × ${damageNumber(weight)}`).join(" + ");
  return [
    ["攻撃基礎", inputs ? `${path.source} · ${inputs} ≈ ${damageNumber(path.attack)}` : `${path.source} ${damageNumber(path.attack)}`],
    ["相手の実効防御", `${path.defense_name} ${damageNumber(path.defense)}` +
      (path.reduction === null ? "" : ` · 軽減 ${damageNumber(path.reduction * 100)}%`)],
    ["防御補正後", path.reduction === null ? damageNumber(path.base) :
      `${damageNumber(path.attack)} × (1 − ${damageNumber(path.reduction * 100)}%) ≈ ${damageNumber(path.base)}`],
    ["スキル威力", damageNumber(path.skill_power)],
    ["適用威力", `${damageNumber(path.power)} ÷ 100 ≈ ${damageNumber(path.power / 100)}`],
    ["防御補正後 × 威力", powerFormula(path)],
    ...path.elements.flatMap(({ name, power, resistance, resistance_element, weight, excluded, power_sources }) => [
      ...(power_sources ?? []).map(source => [name + " · " + source.name,
        (source.value > 0 ? "+" : "") + damageNumber(source.value) + "%"]),
      [
        name, `威力 ${damageNumber(power)}% · ${resistance_element === name ? "" : resistance_element}耐性 ${resistance === null ? "—" : damageNumber(resistance) + "%"}` +
          (excluded ? " · 加算なし" : ` · ×${damageNumber(weight)}`),
      ],
    ]),
    ...(path.none_term ? [["無属性分", damageNumber(path.none_term)]] : []),
    ...(path.extra ? [["スキル追加分", damageNumber(path.extra)]] : []),
    ["属性ダメージ合計", damageNumber(path.element_total)],
    ...(path.difficulty_factor === 1 ? [] : [["難易度補正", "×" + damageNumber(path.difficulty_factor)]]),
    ["各種補正後・乱数前", damageNumber(path.before_roll)],
    ...(path.fixed === 0 ? [] : [["固定加算（倍率前）",
      `${damageNumber(path.fixed)} × ${damageNumber(path.fixed_multiplier)} ≈ ${damageNumber(path.fixed * path.fixed_multiplier)}`]]),
    ["倍率", path.multiplier.map(value => "×" + damageNumber(value)).join("～")],
    ["最終ダメージ", damageRange(hit[branch])],
  ];
}

export function averageSteps({ hit }: SheetHit) {
  const average = hit.average_hit;
  if (!average) return [];
  const p = hit.crit_pct / 100;
  const rate = p.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 10 });
  return [
    ["通常", `${expectation(average.normal)} × (1 − ${rate})`],
    ["致命打", `+ ${expectation(average.critical)} × ${rate}`],
    ["命中時平均", `≈ ${expectation(average.weighted)}`]
  ];
}

export function reactionRequest(team: Team | null, memberIndex: number, target: StrikeTarget, summon?: SummonSelection) {
  if (!team?.members[memberIndex]) return null;
  return { team, member_index: memberIndex, monster: target.monster, difficulty: target.difficulty, ...(summon && { summon }) };
}

export function reactionLabel(family: "counter" | "support" | "follow", pct: number | null | undefined) {
  const value = pct === undefined ? "計算中…" : pct === null ? "算出不可" : criticalPercent(pct);
  return (family === "counter" ? "反撃率 " : family === "follow" ? "追撃率 " : "支援率 ") + value;
}

export function strikeRequest(team: Team | null, memberIndex: number, skillId: number, target: StrikeTarget, triggerId?: number, summon?: SummonSelection) {
  const request = reactionRequest(team, memberIndex, target, summon);
  return request && { ...request, skill_id: skillId, ...(triggerId === undefined ? {} : { trigger_id: triggerId }) };
}

export function matchesStrike(result: StrikeResult, skillId: number, triggerId?: number) {
  return result.skill_id === skillId && result.trigger_id === triggerId;
}

export function damageRange({ min, max }: HitRange) {
  return min === max ? min.toLocaleString("ja-JP") : `${min.toLocaleString("ja-JP")}～${max.toLocaleString("ja-JP")}`;
}

export function criticalPercent(percent: number, minimumFractionDigits = 0) {
  if (percent > 0 && percent < 0.01) return "<0.01%";
  if (percent > 99.99 && percent < 100) return ">99.99%";
  return percent.toLocaleString("ja-JP", { minimumFractionDigits, maximumFractionDigits: 2 }) + "%";
}

export function againDisplay({ scenarios }: AgainEstimate) {
  return scenarios.map(({ label, pct, next_pct, sources }) => ({
    label, total: criticalPercent(pct, 2), next: next_pct === null ? "—" : criticalPercent(next_pct, 2),
    sources: sources.map(source => ({ ...source, rate: criticalPercent(source.pct, 2) })),
  }));
}

export function hitDisplay(hit: Extract<StrikeResult, { normal: HitRange }>) {
  const { hit_pct, block_pct, evade_pct, accuracy_pct } = hit;
  const detail = block_pct !== undefined && evade_pct !== undefined && accuracy_pct !== undefined
    ? `ブロック率 ${criticalPercent(block_pct)} · 回避率 ${criticalPercent(evade_pct)} · ブロック・回避を除いた命中判定の成功率 ${criticalPercent(accuracy_pct)}`
    : null;
  return { rate: hit_pct === undefined ? "算出不可" : criticalPercent(hit_pct), detail };
}

export function expectation(value: number) {
  if (value > 0 && value < 0.01) return "<0.01";
  return value.toLocaleString("ja-JP", { maximumFractionDigits: 2 });
}

export function multiHitDisplay(multi?: MultiHit) {
  if (!multi) return null;
  const budget = multi.budget.toLocaleString("ja-JP") + "回";
  if ("unavailable" in multi) return { budget, unavailable: multi.unavailable };
  return { budget, hits: expectation(multi.expected_hits) + "回", damage: expectation(multi.expected_damage) };
}

export function poisonRows(poison: Poison, hit: boolean) {
  const rows: { key: string; label: string; value: string }[] = [];
  if (poison.unavailable) return rows;
  function amount(key: string, label: string, value?: number) {
    if (value !== undefined) rows.push({ key, label, value: value.toLocaleString("ja-JP") });
  }
  function chance(key: string, label: string, value?: number) {
    if (value !== undefined) rows.push({ key, label, value: criticalPercent(value) });
  }
  chance("normal", hit ? "初回付与率（通常）" : "初回付与率", poison.normal_pct);
  if (hit) chance("critical", "初回付与率（致命打）", poison.critical_pct);
  if (poison.heal !== undefined) amount("heal", "毒による回復（1回）", poison.heal);
  else amount("tick", "毒ダメージ（1回）", poison.tick);
  amount("immediate", "即効毒（初回付与時）", poison.immediate);
  amount("repeat", "ポイズンショック（再付与時）", poison.repeat);
  amount("bleed", "出血毒（毒状態に物理命中時）", poison.bleed);
  chance("bleed-rate", "出血毒の発動率", poison.bleed_pct);
  amount("field", "瘴気（毒状態の敵）", poison.field);
  return rows;
}
