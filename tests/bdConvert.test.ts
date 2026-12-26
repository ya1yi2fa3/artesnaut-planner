import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { Catalog } from "../frontend/src/calc/catalog.ts";
import { resolveMember } from "../frontend/src/calc/statsLoadout.ts";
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
    assert.equal(first.info.history_type, 15);
    assert.equal(first.monster, 276);
    assert.equal(second.info.artifact, true);
    assert.equal((m.equipment as Record<string, {stars: number}>)["武器2"].stars, 3);
    assert.equal(second.monster, 999999);
    assert.match(warnings.join(" "), /入手元モンスター #999999/);
    assert.match(warnings.join(" "), /刻銘/);
    assert.match(warnings.join(" "), /★3/);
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
      { raceId: undefined }, { jobId: { integerValue: false } }, { skillIds: undefined },
      { skillIds: { arrayValue: { values: null } } }, { exp: int(-1) }, { exp: { integerValue: "1.0" } },
      { exp: { integerValue: "9007199254740993" } }, { raceId: { ...int(1), doubleValue: 1 } },
      { subJobIds: list(int(2), int(2)) }, { mainJobLevelSkills: list(map({})) },
      { items: list(map({ itemId: int(1), isRelic: int(1) })) },
      { items: list(map({ itemId: int(1), options: list(map({ key: int(1), level: int(0) })) })) }
    ]) assert.throws(() => convertBuild(c, { ...base, ...patch }, 1), /不正/);
  });
}
