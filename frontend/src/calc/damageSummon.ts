import type { Catalog, Numbers, Panel, Scenario } from "./catalog.ts";
import type { SummonPanel } from "../lib/summon.ts";
import type { StatRow } from "../lib/types.ts";
import { count, has } from "./damageReactions.ts";

type Profile = {
  slots: number; features: number[]; tiers: SummonPanel["tiers"]; correction: Numbers;
  skills: number[]; elements: string[]; stats?: Numbers;
};

const basic = ["HP", "攻撃力", "防御力", "魔力", "魔防", "攻撃回数", "行動速度", "命中", "回避"];

export function summon(c: Catalog, owner: Panel, req: Scenario): SummonPanel & {member: Panel} {
  const selected = req.summon;
  if (!selected || !has(owner, selected.source_id)) throw new Error("有効な召喚スキルを指定してください。");
  const { source_id: sid, monster_id: mid } = selected;
  const source = c.skills.find(s => s.id === sid);
  const option = source?.summons?.find(s => s.monster_id === mid);
  const profile: Profile | undefined = c.rules.summons?.[mid];
  if (!option || !profile) throw new Error("この召喚物のデータがありません。");
  const { slots, features, correction, tiers } = profile;
  const castId = [10151, 10759].includes(sid) ? 71 : sid;
  const magicCast = (c.actions[castId]?.tags ?? c.modifiers["skill:" + castId]?.tags)?.includes(1);
  const magic = selected.magic ?? owner.values.魔力 * (has(owner, 10386) && magicCast ? .75 : 1);
  if (!Number.isFinite(magic) || magic <= 0 || (selected.magic != null && !Number.isSafeInteger(magic))) {
    throw new Error("召喚魔力には正の整数を指定してください。");
  }
  const capacity = Math.max(0, Math.trunc(owner.values.召喚枠 ?? 1));
  const notes = ["召喚直後の1体を推定。公開情報で確認できる補正のみ使用し、出現率や戦闘中の変化を除きます。"];
  if (slots > capacity) notes.push(`召喚枠が不足しています（必要 ${slots}、上限 ${capacity}）。`);
  if (sid === 316 && count(owner, "集中") < 7) notes.push("実際の召喚には集中が7必要です。");
  if (selected.magic != null) notes.push("指定した魔力を補正後の値として使用します。");
  const unlocked = tiers.filter(t => t.threshold <= magic);
  const tier = Math.max(0, unlocked.length - 1);
  const skills = [...new Set([...profile.skills, ...unlocked.flatMap(t => t.skill_ids)])];
  const modifiers = [...skills.map(id => c.modifiers["skill:" + id]), ...(owner.skills_on ?? [])
    .filter(({id}) => has(owner, id) && (id !== 17231 || [116, 237].includes(mid)))
    .map(({id}) => c.modifiers["skill:" + id]).filter(m => m?.tags?.includes(15))].filter(Boolean);
  const values: Numbers = {};
  const stats: StatRow[] = [];
  const names = new Map(c.menu.options.map(o => [o.name, o.id]));
  for (const [id, name] of Object.entries<string>(c.rules.abilities ?? {})) names.set(name, Number(id));
  basic.forEach((name, i) => names.set(name, i + 1));
  for (const [name, ability_id] of names) {
    const main = ability_id >= 1 && ability_id <= 9;
    const factor = correction[name] ?? correction[ability_id] ?? 0;
    const divisor = has(owner, 10937) && features.includes(ability_id) ? [15, 14, 12][tier] ?? 15 : 15;
    const initial = main ? Math.trunc(ability_id === 6 ? factor : magic * (ability_id === 1 ? 2 : 1) * factor / divisor)
      : profile.stats?.[name] ?? 0;
    const flat = initial + modifiers.reduce((v,m) => v + (m.flat?.[name] ?? 0), 0);
    const percent = modifiers.reduce((v,m) => {
      if (main && m.tags?.includes(owner.conditions?.night ? 86 : 87)) return v;
      return v + (m.percent?.[name] ?? 0);
    }, 0);
    const computed = flat * Math.max(0, (100 + percent) / 100);
    const shown = main ? Math.max(1, Math.floor(computed)) : /^[斬突壊火水風地雷]耐性$/.test(name)
      ? Math.min(99.9, computed) : computed;
    values[name] = shown;
    stats.push({ ability_id, name, kind: main ? "basic" : "other", display: shown.toLocaleString("ja-JP", {maximumFractionDigits: 4}),
      listed: !!shown, computed, shown_value: shown, ...(main ? {base: flat, P: percent, final: shown} : {flat, p: percent}),
      breakdown: [{source: option.name, value: initial}, ...(flat === initial ? [] : [{source: "スキル補正", value: flat - initial}])] });
  }
  const member: Panel = {
    name: option.name, values, elements: [...profile.elements], weapons: [], stats,
    skills_on: skills.flatMap(id => {
      const name = c.actions[id]?.name ?? c.skills.find(s => s.id === id)?.name;
      return name ? [{id, name, sources:[option.name]}] : [];
    }), skills_off: [], conditions: {row_index: 0, fields: owner.conditions?.fields, night: owner.conditions?.night},
    preview_counts: {}, notes,
  };
  return { member, slots, capacity, magic, tiers, notes };
}
