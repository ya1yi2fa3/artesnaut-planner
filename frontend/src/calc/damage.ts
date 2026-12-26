import type { Poison, ReactionRates, StrikeResult } from "../lib/strike.ts";
import type { Action, Catalog, Panel, Scenario, Target } from "./catalog.ts";
import { calculate } from "./damageFormula.ts";
import { againEstimate, clamp, condition, has, reactionRates } from "./damageReactions.ts";
import { summon } from "./damageSummon.ts";

export { summon };

function attacker(c: Catalog, owner: Panel, req: Scenario) {
  return req.summon ? summon(c, owner, req).member : owner;
}

export function reactions(c: Catalog, owner: Panel, req: Scenario): ReactionRates {
  return reactionRates(c, attacker(c, owner, req), !req.summon && req.team.members.length === 1);
}

function poisonPreview(p: Panel, a: Action, enemy: Target, difficulty: string): Poison | undefined {
  const t = enemy.stats[difficulty];
  const field = a.id === 182;
  const direct = field || a.id === 327;
  const base = a.poison ?? a.own?.[100] ?? 0;
  const inherited = !has(p, 10409) && (base > 0 || a.kind === "physical") ? Math.max(0, p.values.毒攻撃 ?? 0) : 0;
  if (!direct && base + inherited <= 0) return;
  const notes = ["未中毒の対象が生存している場合の試算です。各効果は発生条件が異なるため合算しません。"];
  const resist = t.毒耐性 ?? 0;
  if (resist >= 200) return { unavailable:"毒耐性により無効です。", notes };
  if (has(p, 11245) && (a.kind === "physical" || !condition(p, "ailments", "毒"))) {
    return { unavailable:"現在の状態では毒を付与できません。", notes };
  }
  if (!(t.HP > 0)) return {unavailable:"対象の最大HPが不明です。", notes};
  const tags = a.tags ?? [];
  const pierce = (has(p, 10006) ? 3 : 0) + (p.conditions?.unarmed && has(p, 10473) ? 10 : 0)
    + (has(p, 10928) ? 50 : 0) + (tags.includes(25) && has(p, 10910) ? 15 : 0)
    + (tags.includes(12) && has(p, 10966) ? 15 : 0);
  let raw = (base + inherited) * (1 + (p.values.状態異常付与 ?? 0) / 100);
  if (tags.some(id => [12, 25, 34, 36, 89].includes(id))) raw *= .5;
  if (condition(p, "fields", "抑魔") && !has(p, 10513)) raw *= .5;
  const normal_pct = clamp(raw * (100 - resist + pierce) / 100);
  const bonus = p.values.毒威力 ?? 0;
  const power = field ? Math.max(3, bonus * .5) : Math.max(0, 3 + bonus);
  const initial = Math.ceil(power * t.HP / 100 * Math.max(.25, (100 - resist) / 100));
  const amount = initial * (difficulty === "狂気" && enemy.boss ? .5 : 1);
  const tick = Math.ceil(amount);
  if (field) notes.push("瘴気の初回付与率は戦闘条件で変わるため省略します。");
  if (!field && !direct) notes.push("付与率は命中後の判定です。");
  if (!field && !normal_pct) return {normal_pct, notes, warning:"この条件で初回付与は見込めません。"};
  return {
    notes, tick,
    ...(field ? { field:Math.ceil(amount / 4) } : {normal_pct}),
    ...(!direct && a.id !== 236 ? {critical_pct:normal_pct} : {}),
    ...(has(p, 10186) ? {immediate:tick} : {}),
    ...(has(p, 11005) ? {repeat:Math.ceil(amount / 2)} : {}),
    ...(has(p, 10185) ? {bleed:Math.ceil(amount / 4), bleed_pct:25} : {}),
  };
}

export function strike(c: Catalog, owner: Panel, req: Scenario): StrikeResult {
  const ids = {skill_id:req.skill_id, trigger_id:req.trigger_id};
  const unavailable = (reason: string) => ({...ids, unavailable:reason});
  const enemy = c.enemies.find(e => e.id === req.monster);
  if (!enemy?.stats[req.difficulty]) return unavailable("対象と難易度を選び直してください。");
  const p = attacker(c, owner, req);
  const selected = c.actions[req.skill_id];
  if (!selected) return unavailable("選択したスキルのデータがありません。");
  const notes = ["敵1体・初撃命中時の推定です。敵の固有技能、戦闘中の変化や一部の条件付き補正は含みません。"];
  if (req.trigger_id != null) {
    const source = c.actions[req.trigger_id];
    if (!source || !has(p, source.id) || (source.child ?? source.id) !== selected.id) {
      return unavailable("発動元とスキルの組み合わせを確認してください。");
    }
    const rate = reactionRates(c, p, !req.summon && req.team.members.length === 1).rates[source.id];
    if (rate?.pct === null) return unavailable(rate.note);
    if (rate) notes.push(rate.note);
    else if (source.condition) notes.push(source.condition);
    if (source.family && !["physical", "magic", "breath"].includes(selected.kind)) {
      return {...ids, kind:"reaction", notes:[rate?.note ?? source.condition ?? "発動条件を満たす場合の試算です。", "固定の攻撃がないため、ダメージは表示しません。"]};
    }
  }
  const trap = c.skills.find(s => s.id === selected.id)?.indirect_kind === "trap";
  const release = trap && selected.child != null ? c.actions[selected.child] : selected;
  if (!release) return unavailable("罠の発動データがありません。");
  const a = {...release};
  if (a.id === 218) a.elements = p.elements;
  if (a.id === 10295) {
    a.elements = [...new Set(p.elements.filter(e => ["火", "水", "風", "地", "雷"].includes(e)))];
    if (a.elements.length > 1) return unavailable("追撃のルーンは候補のうち1属性で発動します。属性を特定できないためダメージは表示しません。");
  }
  if (a.id === 11181 && has(p, 11240)) a.elements = ["無"];
  if ([182,327].includes(a.id)) {
    const poison = poisonPreview(p, a, enemy, req.difficulty);
    return poison ? {...ids,kind:"poison",poison,notes:[]} : unavailable("毒効果の情報が不足しています。");
  }
  const { kind } = a;
  if ((kind !== "physical" && kind !== "magic" && kind !== "breath") || !(a.power > 0)) {
    return unavailable("このスキルの直接ダメージは試算できません。");
  }
  if (kind !== "physical" && !a.elements.length) return unavailable("攻撃時に決まる属性を特定できません。");
  if (a.tags?.includes(59)) return unavailable("即死専用の攻撃は対象外です。");
  if ([230,10728].includes(a.id)) return unavailable("戦闘中の消費HP・被ダメージが必要です。");
  if ([84,176,228,287].includes(a.id)) notes.push("現在HPは最大HPと仮定します。");
  const hit = calculate(p, a, enemy, req.difficulty, trap);
  if (!Number.isFinite(hit.normal.max + hit.critical.max + hit.average_hit.weighted)) {
    return unavailable("攻撃・防御の能力値が不足しています。");
  }
  if (hit.multi_hit) notes.push("単体物理の初段のみ。未命中を含み、発動率は掛けません。");
  return {...ids,kind, ...hit, notes, poison:poisonPreview(p, a, enemy, req.difficulty),
    ...(trap && {trap:{ skill_id:a.id, name:a.name, condition:selected.condition ?? selected.description ?? "設置した罠が初めて発動した時。" }}),
    ...(!trap && req.trigger_id == null && {again:againEstimate(c, p, a)})};
}
