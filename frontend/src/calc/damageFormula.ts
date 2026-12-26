import type { HitRange, StrikeResult } from "../lib/strike.ts";
import type { Action, Numbers, Panel, Target } from "./catalog.ts";
import { clamp, count, has, reach } from "./damageReactions.ts";

type Hit = Extract<StrikeResult, {normal: HitRange}>;
type Path = NonNullable<Hit["damage_source"]>["normal"];
const physical = ["斬", "突", "壊"];
const magic = ["火", "水", "風", "地", "雷"];
const slayers: Numbers = {人型:106, 悪魔:107, 竜:108, 不死:109, 魔獣:110, 幻神:111, 機械:128};
const blocked: Numbers = {斬:10373, 突:10374, 壊:10375, 火:10376, 水:10377, 地:10378, 風:10379, 雷:10380};
const ranges = [[1, .8, .72, .58, .46, .37], [1, 1, 1, .8, .72, .58], [1, 1, 1, 1, 1, .8, .72]];

function attackInputs(p: Panel, a: Action): Path["inputs"] {
  const v = p.values;
  const input = (name: string, weight = 1) => ({name, value: v[name] ?? 0, weight});
  const atk = input("攻撃力");
  const mat = input("魔力");
  if (a.id === 10411) return [input("行動速度", .75 * .75)];
  if (a.kind === "breath") return [atk.value * .75 > mat.value ? input("攻撃力", .75) : mat];
  if (a.kind === "magic") {
    switch (a.id) {
      case 10102: return [mat, input("防御力", .2)];
      case 10404: return [mat, input("防御力", has(p, 11095) && has(p, 11090) ? 1 : .75)];
      default: return [mat];
    }
  }
  switch (a.id) {
    case 19: return [atk, input("行動速度", .5)];
    case 70: return [input("攻撃力", .2), input("防御力", .8)];
    case 171: return [input("防御力", .75)];
    case 176: return [atk, input("HP", .25)];
    case 323: return [input("攻撃力", .5), input("行動速度", .5)];
    case 10452: return [input("行動速度", .75)];
    case 10764: return [input("攻撃力", .5), input("魔力", .5)];
    default: return [atk];
  }
}

function skillPower(p: Panel, a: Action, budget: number) {
  const v = p.values;
  const bonus = (key: string, weight: number, cap = 100) => Math.min(cap, Math.max(0, (v[key] ?? 0) * weight));
  switch (a.id) {
    case 51: return a.power + bonus("拡散攻撃", .5);
    case 61: return a.power + bonus("敵対", .1);
    case 104: return a.power + bonus("竜特攻", .25, 200);
    case 110: case 117: case 125: return a.power + Math.min(100, budget * .5);
    case 111: case 112: case 113: case 114: case 115: return a.power + bonus("火水地風雷"[a.id - 111] + "威力", .5);
    case 172: return a.power + (p.conditions?.state === "透明" ? 50 : 0);
    case 224: return a.power + bonus("吸収", 1, 50);
    case 10367: return a.power + bonus("呪い攻撃", .1);
    default: return a.power;
  }
}

function elementTerms(p: Panel, a: Action, target: Numbers, scaled: number) {
  const phys = a.kind === "physical";
  const names = new Set(a.elements);
  if (phys) for (const name of p.elements) {
    if (!a.elements.length || magic.includes(name)) names.add(name);
  }
  const numberIn = (group: string[]) => group.filter(name => names.has(name)).length;
  const terms: Numbers = {};
  const elements: Path["elements"] = [];
  for (const name of names) {
    const addedMagic = phys && magic.includes(name);
    const n = !phys ? names.size : name === "無" ? 1 : numberIn(addedMagic ? magic : physical);
    const weight = .85 ** (n - 1);
    const power_sources: NonNullable<Path["elements"][number]["power_sources"]> = [];
    if (magic.includes(name) && has(p, 10120) && p.elements.includes(name)) {
      power_sources.push({skill_id:10120, name:"根源との接触", value:30});
    }
    if (physical.includes(name) && has(p, 10790)) {
      power_sources.push({skill_id:10790, name:"マルチウェポン", value:20 * physical.filter(e => p.elements.includes(e)).length});
    }
    const power = (p.values[name + "威力"] ?? 0) + power_sources.reduce((sum, s) => sum + s.value, 0);
    const resistance = name === "無" ? null : Math.min(99.9, target[name + "耐性"] ?? 0);
    const excluded = (addedMagic && power < 0) || (physical.includes(name) && has(p, 10381)) ||
      (magic.includes(name) && (has(p, 10444) || has(p, 10369))) || has(p, blocked[name]);
    let base = scaled;
    if (addedMagic) {
      const m = .5 * (p.values.魔力 ?? 0);
      base = m > 0 && !excluded ? m / (target.魔防 / m + 1) * ((power ** .65 + 60) / 100) : 0;
    }
    terms[name] = excluded ? 0 : base * weight * ((100 + power) / 100) * ((100 - (resistance ?? 0)) / 100);
    elements.push({name, power, resistance, resistance_element:name, weight, excluded, power_sources});
  }
  return {terms, elements};
}

// Allocate indivisible display units after the full calculation, separately for each endpoint.
function columns(terms: Numbers, factor: number, path: Path, range: HitRange) {
  const result: Record<string, HitRange> = {};
  for (const end of ["min", "max"] as const) {
    const multiplier = path.multiplier[end === "min" ? 0 : 1];
    const rows = Object.entries(terms).map(([key,v]) => ({key, value:v * factor * multiplier}));
    if (path.fixed) rows.push({key:"fixed", value:path.fixed * path.fixed_multiplier * multiplier});
    const remainder = (value: number) => value - Math.floor(value);
    const target = Math.ceil(path.before_roll * multiplier + path.fixed * path.fixed_multiplier * multiplier);
    let left = target - rows.reduce((sum, row) => sum + Math.floor(row.value), 0);
    for (const {key} of rows) result[key] ??= {min: 0, max: 0};
    rows.sort((x,y) => remainder(y.value) - remainder(x.value));
    for (const {key, value} of rows) result[key][end] = Math.floor(value) + Number(left-- > 0);
    const delta = range[end] - rows.reduce((sum, {key}) => sum + result[key][end], 0);
    if (delta) (result.adjustment ??= {min:0,max:0})[end] = delta;
  }
  return result;
}

function damageAt(path: Path, m: number, decay = 1, later = 0) {
  const first = Math.max(1, path.before_roll * m);
  return Math.ceil(Math.max(1, first * decay + path.fixed * path.fixed_multiplier * m + path.fixed * later));
}

function mean(path: Path, decay = 1, later = 0) {
  let total = 0;
  const [min, max] = path.multiplier;
  for (let i = 0; i < 64; i++) total += damageAt(path, min + (max - min) * (i + .5) / 64, decay, later);
  return total / 64;
}

function branch(p: Panel, a: Action, enemy: Target, difficulty: string, critical: boolean, budget: number, trap: boolean) {
  const v = p.values;
  const target = enemy.stats[difficulty];
  const inputs = attackInputs(p, a);
  const attack = inputs.reduce((total, x) => total + x.value * x.weight, 0);
  const phys = a.kind === "physical";
  const defense_name = phys && !has(p, 10821) ? "防御力" : "魔防";
  const defense = Math.max(0, target[defense_name] * (critical ? .5 : 1));
  const reduction = attack > 0 ? Math.min(.85, defense / (defense + attack * .5)) : null;
  const base = attack * (1 - (reduction ?? 0));
  const power = skillPower(p, a, budget);
  const scaled = base * power / 100;
  const gate = phys && attack > defense ? Math.min(2, (attack / defense) ** .25) : 1;
  const {terms, elements} = elementTerms(p, a, target, scaled * gate);
  const element_total = Object.values(terms).reduce((sum, t) => sum + t, 0);
  const difficulty_factor = difficulty === "狂気" ? .64 : difficulty === "幻想" ? .8 : 1;
  const rates = ranges[a.range ?? reach(p)] ?? ranges[0];
  const distance = Math.max(0, Math.trunc(Number(p.conditions?.row_index) || 0));
  const factor = difficulty_factor * rates[Math.min(distance, rates.length - 1)];
  const fixed = Math.max(0, (v.固定ダメージ ?? 0) + (a.own?.[10000] ?? 0));
  const races = enemy.races ?? [];
  const slayer = races.reduce((sum, race) => sum + (v[race + "特攻"] ?? 0) + (a.own?.[slayers[race]] ?? 0), 0) / Math.max(1, races.length);
  const bonus = slayer + (critical ? 50 + (v.致命打威力 ?? 0) + (a.own?.[25] ?? 0) : 0)
    + (a.kind === "breath" ? v.ブレス威力 ?? 0 : 0) + (trap ? .05 * (v.解錠 ?? 0) : 0);
  const axe = p.weapons.includes("斧");
  const path: Path = {
    inputs, source: a.kind === "breath" ? "ブレス" : a.kind === "magic" ? "魔法" : "物理",
    attack, defense_name, defense, reduction, base, skill_power:a.power, power, scaled, elements,
    none_term:phys ? terms.無 ?? 0 : 0, extra:0, element_total, difficulty_factor, before_roll:element_total * factor,
    multiplier: [((axe ? 30 : 80) + bonus) / 100, ((axe ? 160 : 100) + bonus) / 100], fixed, fixed_multiplier:factor,
  };
  const range = {min:damageAt(path,path.multiplier[0]), max:damageAt(path,path.multiplier[1])};
  path.columns = columns(terms, factor, path, range);
  return {path, range};
}

function accuracy(p: Panel, a: Action, enemy: Target, target: Numbers) {
  const v = p.values;
  const phys = a.kind === "physical";
  const prefix = phys ? "物理" : a.kind === "magic" ? "魔法" : "ブレス";
  const focus = count(p, "集中");
  const cap = has(p, 10438) ? (has(p, 10483) ? 99 : 98) : 95;
  const min = (v.最低命中率 ?? 0) + focus * (Number(has(p, 10071)) + 5 * Number(has(p, 10897)));
  const x = (v.命中 ?? 0) * Math.max(0, (a.accuracy ?? 100) / 100);
  const y = Math.max(1, target.回避 ?? 1);
  const ordinary = (i: number) => Math.min(cap, Math.max(5, 90 * x * .85 ** i / y + min));
  const sure = !!a.firstGuaranteed || (phys && has(p, 10484));
  const accuracy_pct = sure ? 100 : ordinary(0);
  let block = target[prefix + "ブロック率"] ?? 0;
  let evade = target[prefix + "回避率"] ?? 0;
  if (phys && v.攻撃回数 === 1 && has(p, 10681)) block -= 10 + focus;
  if (sure || a.id === 325) block /= 2;
  if (has(p,11119) && !p.conditions?.row_index) { block /= 2; evade /= 2; }
  const block_pct = clamp(block);
  const evade_pct = sure || has(p, 10439) ? 0 : clamp(evade);
  const immune = enemy.races?.length && ((a.id === 54 && enemy.races.includes("不死")) || (a.id === 133 && !enemy.races.includes("不死")));
  const hit_pct = immune ? 0 : (1 - block_pct / 100) * (1 - evade_pct / 100) * accuracy_pct;
  const focusCrit = has(p,10718) && v.攻撃回数 === 1 && p.weapons.some(w => ["弓", "銃"].includes(w)) ? focus * 10 : 0;
  const crit = has(p,10257) ? 30 : ((v.致命打率 ?? 0) + focusCrit) * (1 - clamp(target.致命打率耐性 ?? 0) / 100);
  const crit_pct = has(p,10086) ? 0 : clamp(crit * (100 + (a.own?.[28] ?? 0)) / 100);
  const hit_note = immune ? "不死の条件により、この対象には攻撃が無効です。" : undefined;
  return { ordinary, rates: { accuracy_pct, block_pct, evade_pct, hit_pct, crit_pct, hit_note } };
}

export function calculate(p: Panel, a: Action, enemy: Target, difficulty: string, trap: boolean) {
  const { ordinary, rates } = accuracy(p, a, enemy, enemy.stats[difficulty]);
  const budget = Math.max(1, Math.min(999, Math.trunc(a.hits ?? (p.values.攻撃回数 ?? 1) * (100 + (a.countPct ?? 0)) / 100)));
  const normal = branch(p, a, enemy, difficulty, false, budget, trap);
  const critical = branch(p, a, enemy, difficulty, true, budget, trap);
  const weighted = (n: number, c: number) => n + (c - n) * rates.crit_pct / 100;
  const avg = {normal:mean(normal.path), critical:mean(critical.path)};
  const average_hit = {...avg, weighted:weighted(avg.normal, avg.critical)};
  let multi_hit: Hit["multi_hit"];
  if (a.kind === "physical" && !a.isArea && budget > 1) {
    const multi = (p.values.多段攻撃 ?? 0) + (a.own?.[105] ?? 0);
    let expected_hits = 0, expected_damage = 0, decay = 1, atLeast = rates.hit_pct / 100;
    for (let k = 1; k <= budget && atLeast > 0; k++) {
      const next = k === budget ? 0 : atLeast * ordinary(k) / 100;
      if (k > 1) decay += (has(p, 10410) ? .5 : .7 * .9 ** (k - 2)) + Math.min(.15, .0015 * multi * .9 ** k);
      expected_hits += atLeast;
      expected_damage += (atLeast - next) * weighted(mean(normal.path, decay, k - 1), mean(critical.path, decay, k - 1));
      atLeast = next;
    }
    multi_hit = {budget, expected_hits, expected_damage};
  }
  return { ...rates, normal:normal.range, critical:critical.range, average_hit, multi_hit,
    damage_source:{ normal:normal.path, critical:critical.path } };
}
