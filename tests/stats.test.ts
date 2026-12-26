import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { Catalog } from "../frontend/src/calc/catalog.ts";
import { panels } from "../frontend/src/calc/stats.ts";

const db = new DatabaseSync(new URL("../frontend/public.sqlite", import.meta.url), { readOnly: true });
const catalogs = db.prepare("select payload from catalog order by version").all()
  .map(row => JSON.parse(String(row.payload)) as Catalog);
db.close();
assert.ok(catalogs.length);

for (const c of catalogs) {
  const version = c.menu.game_version;
  test(version + " uses the supported import bounds", () => {
    assert.deepEqual(c.menu.limits.level, { min: 1, max: 110 });
    assert.deepEqual(c.menu.limits.option_level, { min: 1, max: 10 });
    assert.deepEqual(c.menu.limits.stars, [0, 1, 2, 3, "artifact"]);
    assert.deepEqual(c.menu.environment.hours.map(h => h.hour), Array.from({length:24}, (_,i) => i));
    assert.deepEqual(c.menu.states, ["待機", "探索中"]);
  });

  test(version + " computes basic and non-option abilities for an unarmed warrior", () => {
    const [p] = panels(c, {members:[{level:110, race:"ヒューマン", main_job:"ウォーリアー"}]});
    assert.equal(p.values.HP, 17734);
    assert.equal(p.values.攻撃力, 2958);
    assert.equal(p.values.防御力, 2380);
    assert.equal(p.values.攻撃回数, 7);
    assert.equal(p.values.致命打威力, 0);
    assert.equal(p.values.固定ダメージ, 100);
    assert.deepEqual(p.elements, ["壊"]);
    assert.equal(p.conditions?.unarmed, true);
    assert.equal(p.stats?.length, Object.keys(c.rules.abilities).length);
    assert.ok(p.skills_on?.some(s => s.sources.includes("job_master:ウォーリアー")));
  });

  test(version + " separates artifact, option and title bonuses, including title conversion", () => {
    const gear = { item:"ダガー", title:"慈愛", stars:"artifact",
      options:[{name:"攻", level:10}, {name:117, level:5}] };
    const member = { main_job:1, level:90, equipment:{ 武器:gear } };
    const [p] = panels(c, {members:[member]});
    assert.equal(p.values.攻撃力, 1403);
    assert.equal(p.values.防御力, 1501);
    assert.equal(p.values.魔防, 1894);
    assert.equal(p.values.攻撃回数, 10);
    assert.equal(p.values.致命打率, 10);
    assert.equal(p.values.火威力, 15);
    assert.equal(p.items?.[0].kce, 4);
    assert.equal(p.items?.[0].title_drop_bonus, true);
    assert.deepEqual(p.elements, ["斬","火"]);
    assert.deepEqual(p.weapons, ["短剣"]);
    const [numeric] = panels(c, {members:[{ ...member, equipment:[{...gear, slot:"武器", item:1, title:0}] }]});
    assert.deepEqual(numeric.values, p.values);
  });

  test(version + " preserves duplicate equipment slots and merges disabled skill sources", () => {
    const equipment = [{slot:"武器",item:1,title:0},{slot:"武器",item:1,title:0}];
    const member = { equipment, extra_skills:[10066], skills_off:["かばう"] };
    const before = structuredClone(member);
    const [p] = panels(c, {members:[member]});
    assert.deepEqual(member, before);
    assert.equal(p.items?.length, 2);
    assert.equal(p.skills_on?.some(s => s.id === 10066), false);
    assert.equal(p.skills_off?.find(s => s.id === 10066)?.sources.length, 3);
    assert.ok(p.notes?.some(n => n.includes("上限")));
  });

  test(version + " computes preview count limits, preemptive values and slots", () => {
    const [p] = panels(c, {members:[{level:80, main_job:1, extra_skills:[10173,10592,11145,10171,10068,71],
      preview_counts:{fury:8, fortitude:5, focus:2}}]});
    assert.deepEqual(p.preview_counts, {fury:4, focus:2, fortitude:4});
    assert.equal(p.counts_area?.fury.max, 4);
    assert.equal(p.counts_area?.fury.preemptive, 4);
    assert.deepEqual(p.skill_slots, {race:4, main_job:6, sub_job:7, skin:1});
    assert.equal(p.equipment_slots?.盾, 0);
    assert.equal(p.values.召喚枠, 1);
    assert.equal(p.values.火耐性, 8);
    assert.equal(p.values.攻撃力, 1893);
    assert.equal(p.values.防御力, 1373);
    assert.equal(p.values.回避, 549);
  });

  test(version + " applies party order, skill switches and ailments to the active member", () => {
    const leader = {level:70, main_job:1, extra_skills:[10776], extra_ailments:["麻痺"]};
    const switches = {party_list:"team"};
    const [solo] = panels(c, {switches, members:[leader]});
    const [party, behind] = panels(c, {switches, members:[leader, {}, {alive:false}]});
    assert.equal(behind.conditions?.row_index, 1);
    assert.equal(party.values.防御力, Math.floor(Number(solo.stats?.find(r => r.ability_id === 3)?.base) * 1.13));
    assert.deepEqual(party.conditions?.ailments, ["麻痺"]);
    assert.equal(party.stats?.find(r => r.ability_id === 7)?.P, -50);
    const [off] = panels(c, {switches, members:[{...leader, skills_off:[10776]}, {}]});
    assert.equal(off.values.防御力, solo.values.防御力);
  });

  test(version + " applies day and night triggers, capped values, and resonance skills", () => {
    const member = {
      race:1, level:1, extra_skills:[10013,10268,70289,70239], nicknames:{prefix:"火の"},
      equipment:[10002,10003,10004,10005].map(item => ({
        item, stars:3, options:Array.from({length:3}, () => ({name:"火耐性", level:10})),
      })),
    };
    const byHour = (hour: number) => panels(c, {members:[member], environment:{hour}})[0];
    const day = byHour(12), night = byHour(22);
    assert.equal(day.values.屍耐性, -75);
    assert.equal(night.values.屍耐性, -75);
    assert.ok(day.values.攻撃力 < night.values.攻撃力);
    assert.equal(day.values.攻撃回数, 3);
    assert.equal(day.values.致命打威力, 0);
    const [one] = panels(c, {members:[{...member, extra_skills:[...member.extra_skills,10837]}]});
    assert.equal(one.values.攻撃回数, 1);
    assert.equal(one.values.致命打威力, 50);
    assert.equal(day.values.火耐性, 77);
    assert.equal(day.counts_area?.fury.max, 8);
    assert.ok(day.skills_on?.find(s => s.id === 40002)?.sources.some(source => source.startsWith("resonance:")));
  });
}
