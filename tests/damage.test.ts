import test from "node:test";
import { targetSearch } from "../frontend/src/lib/targets.ts";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { strike, reactions, summon } from "../frontend/src/calc/damage.ts";
import { panels } from "../frontend/src/calc/stats.ts";
import type { Catalog, Panel, Scenario } from "../frontend/src/calc/catalog.ts";

const db = new DatabaseSync(new URL("../frontend/public.sqlite", import.meta.url), {readOnly:true});
const catalogs = db.prepare("SELECT version,payload FROM catalog").all();
db.close();
assert.ok(catalogs.length);

function close(x: number, y: number) {
  assert.ok(Math.abs(x - y) < 1e-8, `${x} ≠ ${y}`);
}

for (const {version,payload} of catalogs) {
  const catalog = JSON.parse(String(payload)) as Catalog;
  const team = {members:[{...catalog.menu.defaults.member, level:110}]};
  const base = panels(catalog, team)[0];
  test(version + " selects exact and unique strike targets while typing", () => {
    const rows = [{id:0,name:"ゴブリン"},{id:1,name:"ゴブリン王"}];
    assert.equal(targetSearch(rows, "ゴブリン").selected?.id, 0);
    assert.equal(targetSearch(rows, "王").selected?.id, 1);
    for (const q of ["", "ゴブ", "xxx"]) assert.equal(targetSearch(rows, q).selected, undefined);
    assert.equal(targetSearch(rows.slice(0, 1), " ").selected, undefined);
    assert.equal(targetSearch([...rows, {id:2,name:"ゴブリン"}], "ゴブリン").selected, undefined);
    assert.deepEqual(targetSearch(rows, "ゴブ").matches, rows);
    assert.equal(targetSearch(catalog.enemies, "0").selected?.id, 0);
    assert.equal(targetSearch(catalog.enemies, " 4 ").selected?.name, "クラブ");
    assert.equal(targetSearch(catalog.enemies, "492").selected?.name, "チーズボム");
  });
  const goblin = catalog.enemies.find(e => e.name === "ゴブリン")!;
  const req: Scenario = {team,member_index:0,skill_id:0,monster:goblin.id,difficulty:"通常"};
  const hit = (p: Panel, options: Partial<Scenario> = {}, c = catalog) => {
    const result = strike(c, p, {...req, ...options});
    assert.ok("normal" in result, JSON.stringify(result));
    return result;
  };
  function enable(...ids:number[]):Panel {
    return {...base, skills_on:ids.map(id => ({id,name:catalog.actions[id].name,sources:["テスト"]})), skills_off:[]};
  }
  function target(stats:Record<string, number>):Catalog {
    return {...catalog,enemies:[{...goblin, stats:{"通常":{...goblin.stats.通常,...stats}}}]};
  }

  test(version + " armor, critical branch, ranges, hit chain and rounding", () => {
    const p = {...enable(),values:{...base.values, 攻撃力:300, 命中:1000, 攻撃回数:2, 致命打率:50, 固定ダメージ:0}};
    const c = target({防御力:300, 回避:100, 物理ブロック率:20, 物理回避率:10, 致命打率耐性:20});
    const result = hit(p,{},c);
    close(result.damage_source!.normal.base,100);
    close(result.damage_source!.critical.defense,150);
    close(result.damage_source!.critical.element_total,150 * 2 ** .25);
    close(result.crit_pct,40);
    close(result.hit_pct!, .8 * .9 * 95);
    const average = result.average_hit!;
    close(average.weighted, .6 * average.normal + .4 * average.critical);
    const multi = result.multi_hit!;
    assert.ok("expected_hits" in multi);
    close(multi.expected_hits, .8 * .9 * (.95 + .95 ** 2));
    assert.ok(multi.expected_damage > average.weighted * result.hit_pct! / 100);
    const sure = hit(p,{skill_id:296},c);
    close(sure.hit_pct!,90);
  });

  test(version + " offers chapter five targets across floors and difficulties", () => {
    const chapter = {
      "新大陸の海": [457, 458, 459],
      "古代の水葬場": [460, 461, 462, 463],
      "フイユルージュワイナリー": [464, 465, 466, 475, 477, 512],
      "いかずち大海溝": [467, 468, 469, 470, 471],
      "リヴァイアサンの胃袋": [459, 461, 472, 473],
      "占星帝国ガガリオン": [464, 465, 475, 476, 477, 478, 479, 480],
      "星崩しの古塔": [481, 482, 483, 484, 485, 486],
      "熱風のキノコ谷": [487, 488, 489, 490, 491],
      "美食帝国パレドフラム・厨房": [492, 493, 494, 495],
      "隔絶修行山": [496, 497, 498, 499, 500],
      "エンジェルスワンプ": [501, 502, 503, 504, 505],
      "美食帝国パレドフラム・謁見室": [506, 507, 508, 509, 510, 511],
    };
    const ids = new Set(Object.values(chapter).flat());
    const targets = new Map(catalog.enemies.map(e => [e.id, e]));
    assert.equal(targets.size, catalog.enemies.length);
    assert.equal(targets.get(495)?.name, "ジャックオランタン");
    assert.equal(targets.get(511)?.name, "美食帝ショコリーヌ");
    assert.equal(targets.get(511)?.boss, true);
    assert.equal(targets.get(501)?.name, "幻のブルーローズ");
    for (const monster of ids) {
      const enemy = targets.get(monster);
      assert.ok(enemy, "Missing target #" + monster);
      for (const difficulty of catalog.difficulties) {
        assert.ok(enemy.stats[difficulty].HP > 0);
        const result = hit(base, { monster, difficulty });
        assert.ok(Number.isFinite(result.average_hit?.weighted));
      }
    }
  });

  test(version + " element groups, dynamic power, endpoint conservation and magic", () => {
    const p = {...enable(10120,10790), elements:["斬","壊","火"], weapons:["斧"]};
    const result = hit(p);
    const terms = result.damage_source!.normal.elements;
    assert.equal(terms.find(t => t.name === "斬")?.weight,.85);
    assert.equal(terms.find(t => t.name === "火")?.weight,1);
    assert.equal(terms.find(t => t.name === "火")?.power,30);
    assert.equal(terms.find(t => t.name === "壊")?.power,40);
    for (const branch of ["normal","critical"] as const) {
      const columns = Object.values(result.damage_source![branch].columns!);
      for (const end of ["min","max"] as const) assert.equal(columns.reduce((s,t) => s + t[end],0),result[branch][end]);
    }
    const magical = hit(p,{skill_id:3,difficulty:"狂気"});
    assert.equal(magical.kind,"magic");
    assert.equal(magical.damage_source!.normal.attack,p.values.魔力);
    assert.equal(magical.damage_source!.normal.difficulty_factor,.64);
    assert.equal(magical.multi_hit,undefined);
    const breath = hit(p,{skill_id:53});
    assert.equal(breath.kind,"breath");
    assert.equal(breath.damage_source!.normal.attack,Math.max(.75 * p.values.攻撃力,p.values.魔力));
  });

  test(version + " conditional probabilities are independent of the landed damage", () => {
    const p = enable(10003,10454,10452,10069,10098,10149);
    p.values = {...p.values, 貫通攻撃:200, 攻撃回数:1, 反撃発動率:5, 支援発動率:5, 再行動発動率:5};
    const {rates} = reactions(catalog,p,req);
    assert.equal(rates[10003].pct,25);
    assert.equal(rates[10454].pct,10);
    assert.equal(rates[10452].pct,25);
    const attack = hit(p);
    const [alive,killed] = attack.again!.scenarios;
    close(alive.pct,100 * (1 - .8 * .75));
    close(alive.next_pct!,100 * (1 - .86 * .825));
    close(killed.pct,100 * (1 - .8 * .75 * .75));
    const follow = hit(p,{skill_id:10452,trigger_id:10452});
    assert.equal(follow.again,undefined);
    assert.equal(follow.damage_source!.normal.attack,p.values.行動速度 * .75);
    const invalid = strike(catalog,p,{...req,skill_id:10452,trigger_id:10003});
    assert.ok("unavailable" in invalid);
    assert.ok("unavailable" in strike(catalog,enable(),{...req,skill_id:10003,trigger_id:10003}));
    const rune = enable(10295);
    rune.elements = ["斬"];
    assert.equal(reactions(catalog,rune,req).rates[10295].pct,null);
    rune.elements.push("火");
    assert.deepEqual(hit(rune,{skill_id:10295,trigger_id:10295}).damage_source!.normal.elements.map(e => e.name),["火"]);
    rune.elements.push("水");
    const ambiguous = strike(catalog,rune,{...req,skill_id:10295,trigger_id:10295});
    assert.ok("unavailable" in ambiguous && !("normal" in ambiguous));
    assert.deepEqual(catalog.actions[10295].elements,[]);
  });

  test(version + " poison, trap and distinct conditional effects", () => {
    const p = enable(10966,10185,10186,11005);
    p.values = {...p.values, 毒攻撃:100, 毒威力:7};
    const c = target({HP:10000, 毒耐性:50});
    const trap = hit(p,{skill_id:210},c);
    assert.ok(trap.trap);
    const poison = trap.poison!;
    close(poison.normal_pct!,32.5);
    assert.equal(poison.tick,500);
    assert.equal(poison.immediate,500);
    assert.equal(poison.repeat,250);
    assert.equal(poison.bleed,125);
    const direct = strike(c,p,{...req,skill_id:327});
    assert.ok("kind" in direct && direct.kind === "poison");
    close(direct.poison.normal_pct!,75);
    const field = strike(c,p,{...req,skill_id:182});
    assert.ok("kind" in field && field.kind === "poison");
    assert.equal(field.poison.normal_pct,undefined);
    assert.ok(field.poison.field! > 0);
  });

  test(version + " every public summon pair, threshold, owner isolation and projected attack", () => {
    const sources = catalog.skills.filter(s => s.summons?.length);
    assert.ok(sources.length);
    for (const source of sources) {
      const owner = enable(source.id);
      const snapshot = structuredClone(owner);
      for (const option of source.summons!) {
        const selection = {source_id:source.id, monster_id:option.monster_id};
        const profile = catalog.rules.summons[option.monster_id];
        for (const {threshold} of profile.tiers) {
          const magic = Math.max(1,threshold);
          const args = {...req,summon:{...selection,magic}};
          const child = summon(catalog,owner,args);
          assert.equal(child.magic,magic);
          assert.equal(child.member.values.攻撃回数,Math.max(1,Math.trunc(profile.correction.攻撃回数)));
          for (const tier of child.tiers) for (const id of tier.skill_ids) {
            if (tier.threshold <= magic) assert.ok(child.member.skills_on?.some(s => s.id === id));
          }
          assert.deepEqual(hit(owner,args).normal,hit(child.member).normal);
        }
      }
      assert.deepEqual(owner,snapshot);
    }
    const args = {...req,summon:{source_id:74,monster_id:116,magic:7000}};
    const golem = summon(catalog,enable(74,10937),args);
    assert.equal(golem.member.values.HP,Math.trunc(2 * 7000 * 6 / 14));
    assert.equal(golem.member.values.攻撃力,Math.trunc(7000 * 6 / 15));
    const pirate = { ...req,summon:{source_id:11024,monster_id:186,magic:7000} };
    const day = summon(catalog,enable(11024),pirate);
    const night = summon(catalog,{...enable(11024),conditions:{night:true}},pirate);
    assert.ok(day.member.skills_on?.some(s => s.id === 10013));
    const attack = day.member.stats!.find(s => s.ability_id === 2)!;
    assert.equal(night.member.values.攻撃力,Math.floor(Number(attack.base) * ((100 + Number(attack.P) + 15) / 100)));
    assert.throws(() => summon(catalog,enable(),args));
    assert.throws(() => summon(catalog,enable(74),{...args,summon:{...args.summon,magic:-1}}));
  });
}
