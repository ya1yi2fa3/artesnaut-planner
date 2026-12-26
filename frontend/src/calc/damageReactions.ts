import type { AgainEstimate, ReactionRates } from "../lib/strike.ts";
import type { Action, Catalog, Panel } from "./catalog.ts";

export const clamp = (value: number) => Math.min(100, Math.max(0, value));
export const has = (p: Panel, id: number) =>
  !!p.skills_on?.some(s => s.id === id) && !p.skills_off?.some(s => s.id === id);
const countKeys: Record<string, string> = { "集中": "focus", "怒り": "fury", "忍耐": "fortitude" };
export const count = (p: Panel, name: string) => p.preview_counts?.[countKeys[name]] ?? p.preview_counts?.[name] ?? 0;
export const condition = (p: Panel, key: string, value: string) => {
  const values = p.conditions?.[key];
  return Array.isArray(values) && values.includes(value);
};

export function reach(p: Panel) {
  const base = p.weapons.length
    ? Math.min(...p.weapons.map(w => w === "槍" ? 1 : ["弓", "銃"].includes(w) ? 2 : 0))
    : 0;
  const start = (has(p, 10688) && p.weapons.some(w => ["弓", "銃"].includes(w))) ? 0 : base;
  return Math.min(2, start + Number(has(p, 10586)));
}

const afterAction: Record<number, string> = {
  301: "九首断を使用後",
  10069: "物理スキルで攻撃後", 10098: "攻撃回数1回で物理スキルを使用後",
  10149: "敵を倒した時", 10219: "低HPで撃破なし", 10591: "毒状態の敵を倒した時",
  10956: "即死で敵を倒した時", 11019: "物理スキルで攻撃後",
};

function againRate(p: Panel, source: Action, attack?: Action, killed = false) {
  const { id } = source;
  let base = source.rate;
  if (id === 10098) base += count(p, "集中");
  if (id === 11019) base = Math.min(20, 5 * p.weapons.length);
  if (id === 301 && killed) base += has(p, 11117) ? 5 : 3;
  if (id === 10149 && has(p, 11029)) base += 5;
  if (id === 10956) base = Math.min(50, base + 1);
  const bonus = p.values.再行動発動率 ?? 0;
  const berserk = condition(p, "ailments", "狂化") ? (has(p, 10287) ? .75 : .5) : 1;
  const martial = attack?.tags?.includes(46) ? .5 : 1;
  const details = [`基礎 ${base}%、再行動発動率 ${bonus}%`];
  if (berserk !== 1) details.push(`狂化 ×${berserk}`);
  if (martial !== 1) details.push("体術 ×0.5");
  return { raw: (base + bonus) * berserk * martial, details };
}

function blocked(p: Panel, id: number, attack: Action, killed: boolean, poison: boolean, instant: boolean) {
  if ([10069, 10098, 11019].includes(id) && attack.kind !== "physical") return "物理スキル以外は対象外です。";
  if (id === 10098 && p.values.攻撃回数 !== 1) return "攻撃回数が1回の時に発動します。";
  if (id === 10219 && (!p.conditions?.low_hp || killed)) return "低HPかつ撃破なしの場合に発動します。";
  if ((id === 10149 && !killed) || (id === 10591 && !poison) || (id === 10956 && !instant)) return "撃破条件が異なります。";
}

function combine(rates: number[]) {
  const success = (decay: number) => 100 * (1 - rates.reduce((miss, raw) => miss * (1 - clamp(raw * decay) / 100), 1));
  const pct = success(1);
  return { pct, next_pct: pct ? success(.7) : null };
}

export function againEstimate(c: Catalog, p: Panel, attack: Action): AgainEstimate | undefined {
  const ids = new Set((p.skills_on ?? []).filter(s => has(p, s.id)).map(s => s.id));
  if (attack.id === 301) ids.add(attack.id);
  const candidates = [...ids].filter(id => afterAction[id] && c.actions[id] &&
    (id !== 301 || id === attack.id));
  if (!candidates.length || attack.tags?.some(tag => [11, 12, 89].includes(tag))) return;
  const cases = ["撃破なし"];
  if (candidates.some(id => [10149, 10591, 10956, 301, 10219].includes(id))) cases.push("撃破");
  if (candidates.includes(10591)) cases.push("毒状態の敵を撃破");
  if (candidates.includes(10956)) cases.push("即死で撃破");
  const scenarios = cases.map(label => {
    const killed = label !== cases[0];
    const rates: number[] = [];
    const sources = candidates.map(id => {
      const source = c.actions[id];
      const reason = blocked(p, id, attack, killed, label.startsWith("毒"), label.startsWith("即死"));
      const {raw, details} = againRate(p, source, attack, killed);
      if (!reason) rates.push(raw);
      return { skill_id: id, name: source.name, condition: afterAction[id], details,
        pct: reason ? 0 : clamp(raw), blocked: reason };
    });
    return { label, sources, ...combine(rates) };
  });
  return { scenarios, notes: [
    "初撃時の能力・状態を固定し、上から順に判定します。次回は発動率を0.7倍します。",
    "次の敵と使用可能な技が残る場合の試算です。撃破確率、戦闘中の変化やクールダウンは含みません。",
  ] };
}

function opportunity(p: Panel, a: Action, solo: boolean): ReactionRates["rates"][string] {
  const id = a.id;
  const focus = count(p, "集中");
  const corpse = condition(p, "ailments", "屍") && !has(p, 10015);
  const half = corpse ? .5 : 1;
  const notes = [a.condition ?? afterAction[id], "条件を満たす1回ごとの推定。"];
  const unavailable = (note: string) => ({pct: null, note});
  let pct = a.rate;
  if (a.family === "support") {
    if (id === 10224) return condition(p, "ailments", "狂化") ? unavailable("狂化中は発動できません。")
      : {pct:clamp(pct + (p.values.支援発動率 ?? 0)),note:"ターン開始時の判定です。"};
    if (has(p, 10747)) return unavailable("現在の状態では支援できません。");
    if (id === 11181 && focus < 3) return unavailable("集中が3必要です。");
    if (id === 11181) pct += Math.min(25, 2 * focus);
    pct += p.values.支援発動率 ?? 0;
    notes.push(solo ? "条件を満たす味方1人を仮定。" : "味方の通常行動を仮定。味方固有の補正は含みません。");
    if (id === 10454 && !has(p, Number(p.conditions?.row_index) >= 3 ? 10296 : 11061) && reach(p) !== 2) {
      pct /= 2;
      notes.push("射程補正で半減。");
    }
    pct *= half;
  } else if (a.family === "counter") {
    if ([10134, 10698, 11108].includes(id) && !p.conditions?.fighting) return unavailable("格闘時に発動します。");
    if (id === 10748 && (!p.weapons.includes("弓") || !p.conditions?.low_hp)) return unavailable("弓装備かつ低HPが必要です。");
    if ([10266, 10273].includes(id) && has(p, 10183)) return unavailable("回復を受けられません。");
    if (id === 10748) pct += Math.min(10, .02 * (p.values.呪い攻撃 ?? 0));
    if (id === 10573) pct = Math.min(30, pct + .5 * (p.values.吸収 ?? 0));
    if (id === 10980) pct = Math.min(25, pct + .01 * (p.values.地威力 ?? 0));
    pct += p.values.反撃発動率 ?? 0;
    if (id === 11039 && p.conditions?.low_hp) pct *= 2;
    if (id === 10698 && condition(p, "ailments", "混乱")) pct *= 1.5;
    if (id === 11108) pct *= 1.5;
    pct *= half;
    notes.push("かばう・連鎖・行動後の変化を除く。");
  } else if (a.family === "follow") {
    if (id === 10295 && !p.elements.some(e => ["火", "水", "風", "地", "雷"].includes(e))) {
      return unavailable("魔法属性の攻撃属性が必要です。");
    }
    if (id === 11129 && !p.conditions?.low_hp) { pct = 100; notes.push("HP満タンを仮定。"); }
    if (id === 10955 || id === 10986) pct = 100;
    if (id === 10749 && !p.weapons.includes("弓")) return unavailable("弓装備が必要です。");
    if ([10755, 10774].includes(id) && reach(p) !== 2) return unavailable("遠距離攻撃が必要です。");
    if (id === 10452) pct = Math.min(30, pct + (p.values.貫通攻撃 ?? 0) * .05);
    if (id === 10411 && has(p, 10448)) pct += 15;
    if (id === 10764) pct += 3 * p.weapons.filter(w => w === "短剣").length;
    if (id === 11149 && ["水中", "船上"].some(f => condition(p, "fields", f))) pct += 10;
    if (has(p, 11212) && ["physical", "magic", "breath"].includes(a.kind)) {
      pct = clamp(pct);
      pct += (100 - pct) * clamp(15 + 3 * focus) / 100 * pct / 100;
      notes.push("再判定込み。");
    }
    notes.push("通常行動からの追撃を仮定。連鎖や対象の生存率を除く。");
  } else if (a.family === "again") {
    pct = againRate(p, a).raw;
    notes.push("初回、体術以外を仮定。");
  }
  return { pct: clamp(pct), note: notes.filter(Boolean).join(" ") };
}

export function reactionRates(c: Catalog, p: Panel, solo: boolean): ReactionRates {
  const rates: ReactionRates["rates"] = {};
  for (const {id} of p.skills_on ?? []) {
    const a = c.actions[id];
    if (a?.family && has(p, id)) rates[id] = opportunity(p, a, solo);
  }
  return { rates };
}
