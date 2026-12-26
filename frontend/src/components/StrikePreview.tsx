import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { againDisplay, type AgainEstimate, type SheetHit } from "../lib/strike.ts";
import { matchingMonsters, type TargetOptions } from "../lib/targets.ts";
import { postJson, requestJson, type FetchLike, type HttpResult } from "../lib/http.ts";
import { criticalPercent, damageRange, hitDisplay, matchesStrike, multiHitDisplay, poisonRows, strikeRequest, type Poison, type StrikeResult, type StrikeTarget } from "../lib/strike.ts";
import type { SummonSelection } from "../lib/summon.ts";
import type { Team } from "../lib/types.ts";
import "./strike.css";

export type StrikeSettings = {
  compact?: boolean;
  onSheetHit?: (value: SheetHit | null) => void;
  team: Team | null;
  summon?: SummonSelection;
  memberIndex: number;
  version: string;
  target: StrikeTarget;
  setTarget: (target: StrikeTarget) => void;
  fetchFn: FetchLike;
};

const kinds: Record<string, string> = { physical: "物理", magic: "魔法", breath: "ブレス" };

function PoisonEstimate({ poison, hit }: { poison: Poison; hit: boolean }) {
  return (
    <div className="strikePoison" data-testid="strike-poison">
      <strong>{poison.healing || poison.heal !== undefined ? "毒 · 対象の回復量" : "毒"}</strong>
      {poison.unavailable ? <p>{poison.unavailable}</p> : <>
        {poison.warning && <p className="warning">{poison.warning}</p>}
        {poison.notice && <p>{poison.notice}</p>}
        {hit && poison.normal_pct !== undefined && <p>初撃が受け流されず、対象が生き残った場合の付与率です。</p>}
        <dl className="strikeValues">
          {poisonRows(poison, hit).map(({ key, label, value }) => (
            <div key={key}><dt>{label}</dt><dd data-testid={`strike-poison-${key}`}>{value}</dd></div>
          ))}
        </dl>
        {(poison.tick !== undefined || poison.heal !== undefined) &&
          <p>毒状態の対象は通常行動後に25%で毒が作用します。各効果は別々の条件で発動します。</p>}
      </>}
    </div>
  );
}

function AgainPreview({ again }: { again: AgainEstimate }) {
  const scenarios = againDisplay(again);
  return (
    <div className="strikeAgain" data-testid="strike-again">
      <strong>再行動</strong>
      {!scenarios.length && <p>算出不可</p>}
      {scenarios.map(({ label, total, next, sources }, i) => {
        const rates = <dl className="strikeValues">
          <div><dt>合計発動率</dt><dd>{total}</dd></div>
          <div><dt>1回成功後の発動率</dt><dd>{next}</dd></div>
        </dl>;
        const breakdown = sources.map(source => (
          <details className="againSource" key={source.skill_id}>
            <summary><span>{source.name}{source.blocked && "（対象外）"}</span><b>{source.rate}</b></summary>
            <p>{source.condition}</p>
            {source.blocked && <p className="warning">{source.blocked}</p>}
            {source.details.map((line, j) => <p key={j}>{line}</p>)}
          </details>
        ));
        return i === 0 ? (
          <div key={label}><p>{label}</p>{rates}{breakdown}</div>
        ) : (
          <details className="againScenario" key={label}>
            <summary>{label} · {total}</summary>
            {rates}{breakdown}
          </details>
        );
      })}
      {again.notes.length > 0 && (scenarios.length ? (
        <details className="strikeNotes">
          <summary>再行動の計算条件</summary>
          {again.notes.map((note, i) => <p key={i}>{note}</p>)}
        </details>
      ) : again.notes.map((note, i) => <p key={i}>{note}</p>))}
    </div>
  );
}

function Estimate({ result, basic }: { result: StrikeResult; basic?: () => void }) {
  if ("unavailable" in result) return (
    <div className="strikeNote" data-testid="strike-unavailable">
      {result.unavailable}
      {basic && <button className="smallButton" type="button" onClick={basic}>基本攻撃で試算</button>}
    </div>
  );
  if (result.kind === "reaction") return (
    <div className="strikeNote" data-testid="strike-reaction">
      {result.notes.map((note, i) => <p key={i}>{note}</p>)}
    </div>
  );
  const hit = result.kind === "poison" ? null : result;
  const chance = hit && hitDisplay(hit);
  const multi = multiHitDisplay(hit?.multi_hit);
  const trap = hit?.trap;
  return (
    <>
      {trap && <div className="strikeTrap" data-testid="strike-trap">
        <strong>罠発動時 · {trap.name}</strong>
        <p>{trap.condition}</p>
        {trap.warning && <p className="warning">{trap.warning}</p>}
      </div>}
      {hit && <strong className="strikeHitTitle">1ヒットのダメージ</strong>}
      {hit?.hit_note && <p className="warning">{hit.hit_note}</p>}
      {hit && chance && <dl className="strikeValues strikeHit">
        <div><dt>初撃の命中率</dt><dd data-testid="strike-hit">{chance.rate}</dd></div>
        <div><dt>通常ダメージ</dt><dd data-testid="strike-normal">{damageRange(hit.normal)}</dd></div>
        <div><dt>致命打ダメージ</dt><dd data-testid="strike-critical">{hit.crit_pct === 0 ? "—" : damageRange(hit.critical)}</dd></div>
        <div><dt>致命打率</dt><dd data-testid="strike-rate">{criticalPercent(hit.crit_pct)}</dd></div>
      </dl>}
      {multi && <div className="strikeMulti" data-testid="strike-multi">
        <strong>連続攻撃 · 敵1体への発動1回分</strong>
        <dl className="strikeValues">
          <div><dt>攻撃回数の上限</dt><dd data-testid="strike-multi-budget">{multi.budget}</dd></div>
          {multi.unavailable === undefined && <>
            <div><dt>命中数の期待値</dt><dd data-testid="strike-multi-hits">{multi.hits}</dd></div>
            <div><dt>合計ダメージの期待値</dt><dd data-testid="strike-multi-damage">{multi.damage}</dd></div>
          </>}
        </dl>
        {multi.unavailable !== undefined
          ? <p className="warning" data-testid="strike-multi-unavailable">算出不可 · {multi.unavailable}</p>
          : <p>初撃を含み、ミスは0として計算します。致命打と連撃による減衰を考慮し、発動率は掛けません。</p>}
      </div>}
      {result.poison && <PoisonEstimate poison={result.poison} hit={!!hit} />}
      {hit?.again && <AgainPreview again={hit.again} />}
      <details className="strikeNotes">
        <summary>{hit && `${kinds[hit.kind]} · `}計算条件</summary>
        {chance?.detail && <p>{chance.detail}</p>}
        {hit && <p>敵は1体で、季節補正はありません。</p>}
        {multi && <p>期待値には拡散・追撃・再発動や毒などの追加ダメージを含みません。</p>}
        {result.notes.map((note, i) => <p key={i}>{note}</p>)}
        {result.poison?.notes.map((note, i) => <p key={`poison-${i}`}>{note}</p>)}
      </details>
    </>
  );
}

function CompactEstimate({ result, basic }: { result: StrikeResult; basic?: () => void }) {
  const estimate = <Estimate result={result} basic={basic} />;
  if (!("normal" in result) || result.trap || result.hit_note) return estimate;
  const again = result.again && againDisplay(result.again)[0];
  return <>
    <dl className="strikeValues plannerEstimate">
      <div><dt>初撃命中率</dt><dd>{hitDisplay(result).rate}</dd></div>
      <div><dt>通常</dt><dd>{damageRange(result.normal)}</dd></div>
      <div><dt>致命打率</dt><dd>{criticalPercent(result.crit_pct)}</dd></div>
      {again && <div><dt>再行動（{again.label}）</dt><dd>{again.total}</dd></div>}
    </dl>
    <details><summary>試算の詳細・条件</summary>{estimate}</details>
  </>;
}

export function StrikePreview({ compact, team, summon, memberIndex, skillId, skillName, triggerId, version, target, setTarget, fetchFn, basic, onSheetHit }:
  StrikeSettings & { skillId?: number; skillName: string; triggerId?: number; basic?: () => void }) {
  const [catalog, setCatalog] = useState<HttpResult<TargetOptions> | null>(null);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ request: ReturnType<typeof strikeRequest>; response: HttpResult<StrikeResult> } | null>(null);
  useEffect(() => {
    let active = true;
    const path = "/api/v2/battle/options?game_version=" + encodeURIComponent(version);
    requestJson<TargetOptions>(fetchFn, path, "試算相手の読み込み")
      .then(response => { if (active) setCatalog(response); });
    return () => { active = false; };
  }, [fetchFn, version, retry]);

  const options = catalog?.ok && catalog.data.game_version === version ? catalog.data : null;
  const enemy = options?.monsters.find(m => m.id === target.monster);
  const available = enemy && options?.difficulties.includes(target.difficulty);
  const request = useMemo(() => available && skillId !== undefined ? strikeRequest(team, memberIndex, skillId, target, triggerId, summon) : null,
    [available, team, memberIndex, skillId, target, triggerId, summon]);
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(async () => {
      const response = await postJson<StrikeResult>(fetchFn, "/api/v2/battle/strike", "スキルの試算", request);
      if (active) setAnswer({ request, response });
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [request, fetchFn, attempt]);
  const response = request && answer?.request === request ? answer.response : null;
  useLayoutEffect(() => {
    if (skillId === undefined || !onSheetHit || !response?.ok || !matchesStrike(response.data, skillId, triggerId) || !("normal" in response.data)) return;
    onSheetHit({ skill: skillName, enemy: `${enemy?.name} · ${target.difficulty}`, hit: response.data });
    return () => onSheetHit(null);
  }, [onSheetHit, response, skillId, triggerId, skillName, enemy, target.difficulty]);
  const matches = matchingMonsters(options?.monsters ?? [], query);
  return (
    <section className="strike" data-testid="strike-preview">
      <h4>スキルの効果 <span>推定</span></h4>
      {!catalog ? <p role="status">試算相手を読み込み中…</p> : !options ? (
        <p className="warning">{catalog.ok ? "データのバージョンが一致しません。" : catalog.message}
          <button type="button" onClick={() => { setCatalog(null); setRetry(n => n + 1); }}>再試行</button>
        </p>
      ) : <>
        <details className="strikeTarget">
          <summary data-testid="strike-target">対 {enemy?.name ?? "未選択"} · {target.difficulty}</summary>
          <input aria-label="試算相手を検索" placeholder="敵の名前・ID で検索" value={query} onChange={e => setQuery(e.target.value)} />
          <select aria-label="試算相手" data-testid="strike-monster" value={target.monster}
            onChange={e => { setTarget({ ...target, monster: Number(e.target.value) }); setQuery(""); }}>
            {!matches.some(m => m.id === target.monster) &&
              <option disabled value={target.monster}>{enemy?.name ?? "未選択"}（現在）</option>}
            {matches.map(m => <option key={m.id} value={m.id}>{m.name} · #{m.id}</option>)}
          </select>
          {!matches.length && <p>該当する敵がいません。</p>}
          <select aria-label="試算の難易度" data-testid="strike-difficulty" value={target.difficulty}
            onChange={e => setTarget({ ...target, difficulty: e.target.value })}>
            {options.difficulties.map(d => <option key={d}>{d}</option>)}
          </select>
        </details>
        <div aria-live="polite">
          {skillId === undefined ? null : !available ? <p>試算相手を選択してください。</p> :
            !response ? <p role="status">計算中…</p> :
            !response.ok || !matchesStrike(response.data, skillId, triggerId) ? (
              <p className="warning">{response.ok ? "スキルが一致しません。" : response.message}
                <button type="button" onClick={() => { setAnswer(null); setAttempt(n => n + 1); }}>再試行</button>
              </p>
            ) : compact ? <CompactEstimate result={response.data} basic={basic} />
              : <Estimate result={response.data} basic={basic} />}
        </div>
      </>}
    </section>
  );
}
