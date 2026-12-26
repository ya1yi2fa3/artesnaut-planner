import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const folder = new URL("./src/generated/", import.meta.url);
const db = new DatabaseSync(fileURLToPath(new URL("./public.sqlite", import.meta.url)), { readOnly: true });
const versions = ["5.7.11+1616", "5.7.5+1609"];
try {
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(x => x.name), ["catalog"]);
  const rows = db.prepare("SELECT version, payload FROM catalog").all();
  assert.deepEqual(rows.map(row => row.version).sort(), versions);
  mkdirSync(folder, { recursive: true });
  for (const { version, payload } of rows) {
    const data = JSON.parse(payload);
    assert.equal(data.menu.game_version, version);
    assert.deepEqual(data.menu.versions.map(v => v.game_version), versions);
    assert.deepEqual(data.difficulties, ["通常", "幻想", "狂気"]);
    for (const enemy of data.enemies) assert.deepEqual(Object.keys(enemy.stats), data.difficulties);
    const skills = new Set(data.skills.map(s => s.id));
    const monsters = new Set(data.enemies.map(m => m.id));
    const items = new Set(data.items.map(i => i.id));
    assert(skills.has(0) && skills.has(1) && monsters.has(0) && items.size > 0);
    assert.equal(skills.size, data.skills.length);
    assert.equal(skills.size, Object.keys(data.actions).length);
    for (const s of data.skills) {
      assert.equal(s.name, data.actions[s.id].name);
      if (s.strike_trigger) assert(skills.has(s.strike_trigger.skill_id));
      for (const option of s.summons ?? []) assert(data.rules.summons[option.monster_id]);
    }
    for (const row of Object.values(data.rules.summons)) {
      for (const id of [...row.skills, ...row.tiers.flatMap(t => t.skill_ids)]) assert(skills.has(id));
    }
    for (const set of data.sets) assert(set.items.every(id => items.has(id)));
    for (const mod of [...Object.values(data.modifiers), ...data.sets.map(s => s.mods)]) {
      for (const id of [...mod.skills, ...(mod.dropSkills ?? [])]) assert(skills.has(id));
    }
    writeFileSync(new URL(version + ".json", folder), payload, "utf8");
  }
  const urls = versions.map((v,i) => 'import file' + i + ' from "./' + v + '.json?url";').join("\n");
  const map = versions.map((v,i) => JSON.stringify(v) + ':file' + i).join(",");
  writeFileSync(new URL("files.ts", folder), urls + '\nexport const files: Record<string,string> = {' + map + '};\n', "utf8");
} finally {
  db.close();
}
