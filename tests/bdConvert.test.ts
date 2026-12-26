import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { Catalog } from "../frontend/src/calc/catalog.ts";
import { editEquipment, equipmentBonuses, readEquipment } from "../frontend/src/lib/slots.ts";
import { readTeam } from "../frontend/src/lib/team.ts";
import { computeGear, resolveMember } from "../frontend/src/calc/statsLoadout.ts";
import { convertBuild } from "../frontend/src/lib/bdConvert.ts";

const db = new DatabaseSync(new URL("../frontend/public.sqlite", import.meta.url), { readOnly: true });
const catalogs = db.prepare("select payload from catalog").all().map(row => JSON.parse(String(row.payload)) as Catalog);
db.close();
assert.ok(catalogs.length >= 2);

const int = (n: number) => ({ integerValue: String(n) });
const list = (...values: unknown[]) => ({ arrayValue: { values } });
const map = (fields: Record<string, unknown>) => ({ mapValue: { fields } });
const base = { raceId: int(1), jobId: int(1), skillIds: { arrayValue: {} }, exp: int(0) };

for (const c of catalogs) {
  const version = c.menu.game_version;
  test(version + " reconstructs the exact active skill set without copying names", () => {
    const fields = {
      ...base, characterName: { stringValue: "ignored" }, subJobIds: list(int(7), int(2)),
      nickNamePrefixId: int(1), nickNameSuffixId: { nullValue: null },
      raceLearnedLevelSkills: list(map({ skillId: int(0) })),
      mainJobLevelSkills: list(map({ skillId: int(1) })),
      subJobLevelSkills: list(map({ skillId: int(2) })),
      skinLearnedLevelSkills: list(map({ costumeType: int(0), skillId: int(3) })),
      skillIds: list(...[60001, 0, 2, 3, 4, 4].map(int))
    };
    const before = structuredClone(fields);
    const { team } = convertBuild(c, fields);
    assert.deepEqual(fields, before);
    assert.equal(team.game_version, version);
    const [m] = team.members;
    assert.equal(m.name, undefined);
    assert.deepEqual(m.nicknames, { prefix: 1, suffix: null });
    assert.deepEqual(m.primary_jobs, [2]);
    assert.deepEqual(m.sub_jobs, [7]);
    assert.deepEqual(m.mastered_jobs, [1]);
    assert.equal(m.skin, 0);
    assert.deepEqual(m.skills, { race: [0], main_job: [1], sub_job: [2], skin: [3] });
    assert.deepEqual(m.extra_skills, [4]);
    assert.ok((m.skills_off as number[]).includes(10279));
    assert.deepEqual(new Set(resolveMember(c, m, 0).on.keys()), new Set([60001, 0, 2, 3, 4]));
  });

  test(version + " keeps duplicate equipment slots, title zero, OP levels, flags and history", () => {
    const itemId = int(1);
    const { team, warnings } = convertBuild(c, { ...base, items: list(
      map({ itemId, nickNameId: int(0), options: list(map({ key: int(117), level: int(10) })),
        hasSameOptionDropBonus: { booleanValue: true }, hasNickNameDropBonus: { booleanValue: true },
        isEngraved: { booleanValue: true }, historyTypeValue: int(15), historyMonsterId: int(276) }),
      map({ itemId, isRelic: { booleanValue: true }, historyMonsterId: int(999999) })
    ) });
    const [m] = team.members;
    assert.deepEqual(Object.keys(m.equipment as object), ["武器1", "武器2"]);
    const resolved = resolveMember(c, m, 0);
    assert.equal(resolved.on.size, 0);
    const [first, second] = resolved.gear;
    assert.equal(first.title?.id, 0);
    assert.equal(first.options[0].ability.id, 117);
    assert.equal(first.options[0].level, 10);
    assert.equal(first.info.same_option_count, 3);
    assert.equal(first.info.option_drop_bonus, true);
    assert.equal(first.info.title_drop_bonus, true);
    assert.equal(first.info.engraved, undefined);
    assert.equal(readEquipment(m.equipment)[0].entry.engraved, true);
    assert.equal(first.info.history_type, 15);
    assert.equal(first.monster, 276);
    assert.equal(second.info.artifact, true);
    assert.equal((m.equipment as Record<string, {stars: number}>)["武器2"].stars, 3);
    assert.equal(second.monster, 999999);
    assert.match(warnings.join(" "), /入手元モンスター #999999/);
    assert.match(warnings.join(" "), /刻銘/);
    assert.match(warnings.join(" "), /★3/);
  });

  test(version + " resolves engraving before reconciling enabled and disabled skills", () => {
    const items = list(map({ itemId: int(1), nickNameId: int(1109), isEngraved: { booleanValue: true } }));
    const { team, warnings } = convertBuild(c, { ...base, items, skillIds: list(int(10592)) });
    const [member] = team.members;
    assert.deepEqual(member.extra_skills, []);
    assert.ok((member.skills_off as number[]).includes(70450));
    assert.ok(!warnings.some(w => w.includes("刻銘")));
    const r = resolveMember(c, member, 0);
    assert.equal(r.gear[0].info.engraved, true);
    assert.match(r.on.get(10592)!.sources[0], /^title:/);
    assert.ok(!r.on.has(70450));
    assert.ok(!resolveMember(c, { ...member, equipment: {} }, 0).on.has(10592));
    const both = { ...member, extra_skills: [10592] };
    assert.equal(resolveMember(c, both, 0).on.get(10592)!.sources.length, 2);
    assert.deepEqual(resolveMember(c, { ...both, equipment: {} }, 0).on.get(10592)!.sources, ["extra"]);
    assert.throws(() => readTeam({ members: [{ equipment: { 武器1: { item: 1, engraved: 1 } } }] }));
  });

  test(version + " engraving grants title skills without multiplying title stats", () => {
    for (const stars of [0, 1, 2, 3]) {
      const gear = (flags: object) => {
        const entry = { item: 1, title: 1109, stars, option_drop_bonus: true, ...flags };
        const owner = resolveMember(c, { equipment: { 武器1: entry } }, 0);
        const item = computeGear(c, owner, owner.gear[0], false, c.menu.options);
        return { owner, item };
      };
      const plain = gear({});
      const engraved = gear({ engraved: true });
      assert.ok(!plain.owner.has(10592));
      assert.ok(engraved.owner.has(10592) && engraved.owner.has(70450));
      assert.deepEqual(engraved.item.raw, plain.item.raw);
      assert.equal(engraved.item.info.option_drop_bonus, true);
      assert.equal(engraved.item.info.title_drop_bonus, false);
      const full = gear({ engraved: true, title_drop_bonus: true });
      assert.equal(full.item.info.engraved, undefined);
      assert.equal(full.owner.on.get(10592)!.sources.length, 1);
      assert.notDeepEqual(full.item.raw, plain.item.raw);
      const artifact = gear({ engraved: true, artifact: true });
      assert.equal(artifact.item.info.same_option_count, 3);
      assert.equal(artifact.item.info.title_drop_bonus, true);
      assert.equal(artifact.item.info.engraved, undefined);
    }
  });

  test(version + " keeps manual bonuses and lets users remove inactive settings", () => {
    const rows = readEquipment({ 武器1: { item: 1, title: 0, stars: 1, option_drop_bonus: true } });
    const edit = (r: typeof rows, k: string, v: unknown) => editEquipment(c.menu, r, 0, k, v);
    const engraved = edit(rows, "engraved", true);
    assert.equal(engraved[0].entry.engraved, true);
    const artifact = edit(engraved, "stars", "artifact");
    assert.equal(artifact[0].entry.engraved, false);
    assert.equal(equipmentBonuses(c.menu, artifact[0].entry).titleDrop, true);
    assert.strictEqual(edit(artifact, "engraved", true), artifact);
    assert.strictEqual(edit(artifact, "option_drop_bonus", false), artifact);
    const normal = edit(artifact, "artifact", false);
    assert.equal(normal[0].entry.stars, 1);
    assert.equal(equipmentBonuses(c.menu, normal[0].entry).titleDrop, false);
    assert.equal(edit(engraved, "title", null)[0].entry.engraved, false);
    const full = edit(engraved, "title_drop_bonus", true);
    assert.equal(full[0].entry.engraved, false);
    assert.equal(edit(full, "title", null)[0].entry.title_drop_bonus, false);
    const imported = readEquipment({ 武器1: { item: 1, engraved: true, title_drop_bonus: true } });
    assert.ok(equipmentBonuses(c.menu, imported[0].entry).inactiveTitleDrop);
    assert.equal(edit(imported, "engraved", false)[0].entry.engraved, false);
    assert.equal(edit(imported, "title_drop_bonus", false)[0].entry.title_drop_bonus, false);
    assert.equal(imported[0].entry.engraved, true);
  });

  test(version + " preserves unknown IDs and reports omissions", () => {
    const { team, warnings } = convertBuild(c, {
      ...base, raceId: int(900001), subJobIds: list(int(900002)), items: list(map({ itemId: int(900003) })),
      raceLearnedLevelSkills: list(map({ skillId: int(900004) })), skillIds: list(int(900004)),
      skinLearnedLevelSkills: list(map({ skillId: int(900005) }))
    });
    const [m] = team.members;
    assert.equal(m.race, 900001);
    assert.deepEqual(m.sub_jobs, [900002]);
    assert.deepEqual(m.extra_skills, [900004]);
    assert.ok((m.skills_off as number[]).includes(900005));
    assert.equal(m.skin, undefined);
    assert.match(JSON.stringify(m.equipment), /900003/);
    for (const id of [900001, 900002, 900003, 900004, 900005]) assert.ok(warnings.join(" ").includes(String(id)));
  });

  test(version + " retains ambiguous costume sources without equipping an inferred skin", () => {
    for (const other of [null, 0]) {
      const { team, warnings } = convertBuild(c, { ...base, skinLearnedLevelSkills: list(
        map({ skillId: int(1), costumeType: int(999999) }),
        map({ skillId: int(2), ...(other === null ? {} : { costumeType: int(other) }) })
      ) });
      assert.equal(team.members[0].skin, undefined);
      assert.deepEqual(team.members[0].imported_skin_sources, [{ skill: 1, costume: 999999 }, { skill: 2, costume: other }]);
      assert.match(warnings.join(" "), /衣装 #999999/);
    }
  });

  test(version + " imports capped jobs and basic actions without routine warnings", () => {
    const fields = { ...base, exp: int(104108920), jobId: int(7), jobExp: int(1473073),
      subJobIds: list(int(1), int(2)), subJobExps: map({ 1: int(273412), 2: int(273411), 7: int(1473073) }),
      skillIds: list(int(0), int(60001)) };
    const { team, warnings } = convertBuild(c, fields);
    assert.deepEqual(warnings, []);
    const [m] = team.members;
    assert.equal(m.level, 110);
    assert.deepEqual(m.mastered_jobs, [7, 1]);
    assert.deepEqual(m.extra_skills, []);
    const r = resolveMember(c, m, 0);
    assert.deepEqual(new Set(r.on.keys()), new Set([0, 60001]));
    assert.deepEqual(r.on.get(0)?.sources, ["基本動作"]);
    assert.deepEqual(r.off.find(s => s.id === 1)?.sources, ["基本動作"]);
    assert.ok(r.off.some(s => s.id === 60008));
    assert.ok(!r.off.some(s => s.id === 60002));
    assert.deepEqual(convertBuild(c, fields, 110).warnings, []);
    assert.match(convertBuild(c, fields, 90).warnings.join(" "), /Lv.110.*Lv.90/);
    const conflict = convertBuild(c, { ...fields, jobExp: int(1473072) });
    assert.deepEqual(conflict.team.members[0].mastered_jobs, [1]);
    assert.match(conflict.warnings.join(" "), /経験値が一致/);
    assert.deepEqual(convertBuild(c, { ...fields, jobExp: undefined }).warnings, []);
  });

  test(version + " keeps missing experience and unlinked skills visible", () => {
    const { team, warnings } = convertBuild(c, { ...base, skillIds: list(int(1), int(60001), int(4)) });
    const [m] = team.members;
    assert.deepEqual(m.mastered_jobs, [1]);
    assert.deepEqual(m.extra_skills, [4]);
    assert.match(warnings.join(" "), /極意は有効スキルから推定/);
    assert.match(warnings.join(" "), /取得元を確認できないスキル 1 件/);
    const r = resolveMember(c, m, 0);
    assert.deepEqual(r.on.get(1)?.sources, ["基本動作"]);
    assert.ok(!r.on.has(0) && r.off.some(s => s.id === 0));
    assert.equal(resolveMember(c, {}, 0).has(0), false);
    assert.throws(() => readTeam({members: [{include_basic_actions: 1}]}));
  });

  test(version + " derives levels at thresholds and accepts an explicit override", () => {
    for (const [exp, level] of [[0, 1], [99, 1], [100, 2], [104108920, 110], [999999999, 110]]) {
      assert.equal(convertBuild(c, { ...base, exp: int(exp) }).team.members[0].level, level);
    }
    const missing = { ...base, exp: undefined };
    assert.throws(() => convertBuild(c, missing), /レベルを指定/);
    assert.equal(convertBuild(c, missing, 110).team.members[0].level, 110);
    assert.equal(convertBuild(c, base, 10).team.members[0].level, 10);
    for (const level of [0, 1.5, 111]) assert.throws(() => convertBuild(c, base, level));
  });

  test(version + " rejects missing fields and corrupt typed values", () => {
    for (const patch of [
      { jobExp: int(-1) }, { subJobExps: map({ 1: int(-1) }) }, { subJobExps: map({ "01": int(3) }) },
      { subJobExps: { mapValue: { fields: null } } }, { subJobExps: list(int(1)) },
      { raceId: undefined }, { jobId: { integerValue: false } }, { skillIds: undefined },
      { skillIds: { arrayValue: { values: null } } }, { exp: int(-1) }, { exp: { integerValue: "1.0" } },
      { exp: { integerValue: "9007199254740993" } }, { raceId: { ...int(1), doubleValue: 1 } },
      { subJobIds: list(int(2), int(2)) }, { mainJobLevelSkills: list(map({})) },
      { items: list(map({ itemId: int(1), isRelic: int(1) })) },
      { items: list(map({ itemId: int(1), isEngraved: int(1) })) },
      { items: list(map({ itemId: int(1), options: list(map({ key: int(1), level: int(0) })) })) }
    ]) assert.throws(() => convertBuild(c, { ...base, ...patch }, 1), /不正/);
  });
}
