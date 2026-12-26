import { test } from "node:test";
import assert from "node:assert/strict";
import { selectStrikeOption, strikeOptions } from "./character.ts";
import { decodeExport, encodeExport, MAX_INFLATED_BYTES } from "./codec.ts";
import { DRAFT_KEY, readDraft, writeDraft } from "./draft.ts";
import { equipAt, fixedRows, removeRow } from "./slots.ts";
import { againDisplay, reactionLabel, strikeRequest } from "./strike.ts";
import { summonOptions, summonSelection } from "./summon.ts";
import { skillResolver, toggleSkill } from "./team.ts";
import type { MenuSkill } from "./types.ts";

const team = {
  game_version: "sample",
  members: [{ name: "雪", skills: { main_job: ["見本", 900000] } }, { name: "凪" }],
  extra: { label: "追加情報" }
};

test("a local draft and a v2 string preserve names, unknown fields and non-catalog selections", async () => {
  let raw = "";
  assert.ok(writeDraft(team, { setItem(key, value) { assert.equal(key, DRAFT_KEY); raw = value; } }));
  assert.deepEqual(readDraft({ getItem: () => raw }), team);
  const encoded = await encodeExport(team);
  assert.deepEqual(await decodeExport(encoded), { team, converted: false });
});

test("invalid drafts and non-v2 strings fail without a replacement team", async () => {
  assert.throws(() => readDraft({ getItem: () => '{"members":[]}' }));
  assert.throws(() => readDraft({ getItem: () => '{"members":[{}]}' }));
  await assert.rejects(decodeExport("not an export"));
  await assert.rejects(encodeExport({ ...team, extra: "x".repeat(MAX_INFLATED_BYTES) }));
});

test("draft recovery and imports reject invalid fields before replacing a team", async () => {
  for (const data of [
    { members: Array(6).fill({}) },
    { members: [{ current_hp: { toString: null } }] },
    { members: [{ skills: { main_job: [{}] } }] },
    { members: [{ equipment: { 武器1: { item: 0, options: [{ level: {} }] } } }] },
    { environment: { hour: [] }, members: [{}] },
    { environment: { hour: 24 }, members: [{}] },
    ...[0, 111].map(level => ({ members: [{ level }] })),
    ...[{}, { item: null }, { item: "" }, { item: 0, stars: -1 }, { item: 0, stars: 4 },
      ...[{}, { name: null }, { name: " " }, { name: 0, level: 0 }, { name: 0, level: 11 }]
        .map(option => ({ item: 1, options: [option] }))
    ].map(entry => ({ members: [{ equipment: [entry] }] }))
  ]) {
    const invalid = { ...team, ...data };
    assert.throws(() => readDraft({ getItem: () => JSON.stringify(invalid) }));
    await assert.rejects(decodeExport(await encodeExport(invalid)));
  }
  const full = { ...team, environment: { hour: 23 }, members: Array(5).fill({
    race: 0, level: 110, current_hp: 0.5, equipment: [{ item: 999999 }, { item: 0, stars: 3,
      options: [{ name: 0 }, { name: "攻", level: 10 }] }]
  }) };
  assert.deepEqual(readDraft({ getItem: () => JSON.stringify(full) }), full);
  assert.deepEqual((await decodeExport(await encodeExport(full))).team, full);
});

test("removing a name-based selection keeps unrelated selections and order", () => {
  const resolve = skillResolver([{ id: 910001, name: "見本", label: null }], true);
  const selection = ["候補外", "見本", 910002];
  assert.deepEqual(toggleSkill(selection, 910001, true, resolve), selection);
  assert.deepEqual(toggleSkill(selection, 910001, false, resolve), ["候補外", 910002]);
});

test("equipment gaps remain available without moving later gear", () => {
  const part = () => "武器";
  const original = [{ slot: "武器1", entry: { item: 910000 } }, { slot: "武器2", entry: { item: 910001 } }];
  const rows = fixedRows(removeRow(original, 0), part);
  assert.deepEqual(rows, [original[1]]);
  assert.deepEqual(equipAt(rows, "武器1", 910002, part, { 武器: 2 }), [...rows, { slot: "武器1", entry: { item: 910002 } }]);
  assert.deepEqual(equipAt(original, "武器1", 910002, part, { 武器: 1 }), original);
});

test("trigger families stay distinct even for a shared attack, preserving source and summon", () => {
  const families = ["counter", "support", "follow"] as const;
  const sources: MenuSkill[] = families.map((family, i) => ({
    id: 920001 + i, name: "見本", label: null,
    strike_trigger: { skill_id: 920000, condition: "条件", family }
  }));
  const catalog = [...sources, { id: 920000, name: "攻撃例", kind: "active", label: null }];
  const skills_on = sources.map(({ id, name }) => ({ id, name, sources: [] }));
  const options = strikeOptions(catalog, {}, { skills_on });
  assert.equal(options.attacks.length, 0);
  for (const [i, family] of families.entries()) {
    assert.equal(options[family].length, 1);
    assert.equal(selectStrikeOption(options, options[family][0].value)?.source?.id, sources[i].id);
  }
  assert.equal(strikeOptions(catalog, {}, { skills_on, skills_off: [skills_on[2]] }).follow.length, 0);
  assert.equal(reactionLabel("follow", 12.5), "追撃率 12.5%");
  assert.equal(reactionLabel("follow", null), "追撃率 算出不可");
  const [option] = summonOptions([{ ...sources[0], summons: [{ monster_id: 940000, name: "例" }] }], { skills_on });
  const summon = summonSelection(option, "300")!;
  const target = { monster: 930000, difficulty: "通常" };
  assert.deepEqual(strikeRequest(team, 1, 920000, target, 920003, summon), {
    team, member_index: 1, ...target, skill_id: 920000, trigger_id: 920003,
    summon: { source_id: 920001, monster_id: 940000, magic: 300 }
  });
});

test("repeat-action estimates keep next chance separate from the initial chance", () => {
  const [scenario] = againDisplay({ scenarios: [{ label: "通常", pct: 25, next_pct: 0, sources: [] }], notes: [] });
  assert.equal(scenario.total, "25.00%");
  assert.equal(scenario.next, "0.00%");
});
