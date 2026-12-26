import { useEffect, useMemo, useState } from "react";
import { postJson, type HttpResult } from "../lib/http.ts";
import { reactionRequest } from "../lib/strike.ts";
import { nextTier, summonOptions, summonSelection, type SummonPanel } from "../lib/summon.ts";
import type { MenuSkill, PreviewMember } from "../lib/types.ts";
import { SkillGuide } from "./Guide.tsx";
import type { StrikeSettings } from "./StrikePreview.tsx";
import "./summon.css";

export function useSummonView(owner: string, catalog: MenuSkill[] | null, member: PreviewMember | null,
  { team, memberIndex, target, fetchFn }: StrikeSettings) {
  const [choice, setChoice] = useState({ owner, key: "", input: "" });
  const [retry, setRetry] = useState(0);
  const [answer, setAnswer] = useState<{ request: object; response: HttpResult<SummonPanel> } | null>(null);
  const options = useMemo(() => summonOptions(catalog ?? [], member), [catalog, member]);
  const option = owner === choice.owner ? options.find(o => o.key === choice.key) : undefined;
  useEffect(() => {
    if (choice.owner !== owner || (choice.key && catalog && team && !option)) {
      setChoice({ owner, key: "", input: "" });
    }
  }, [owner, choice, catalog, team, option]);

  const selection = useMemo(() => option && summonSelection(option, choice.input), [option, choice.input]);
  const request = useMemo(() => selection && reactionRequest(team, memberIndex, target, selection),
    [team, memberIndex, target, selection]);
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(async () => {
      const response = await postJson<SummonPanel>(fetchFn, "/api/v2/battle/summon", "召喚物の試算", request);
      if (active) setAnswer({ request, response });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [request, fetchFn, retry]);
  const response = request && request === answer?.request ? answer.response : null;
  const panel = response?.ok ? response.data : null;
  const error = selection === null ? "魔力は正の整数を入力してください。" :
    response && !response.ok ? response.message : null;
  return {
    options, option, panel, selection, error, input: choice.input,
    select: (key: string) => setChoice({ owner, key, input: "" }),
    setMagic: (input: string) => setChoice({ ...choice, input }),
    retry: () => { setAnswer(null); setRetry(n => n + 1); }
  };
}

type View = ReturnType<typeof useSummonView>;
const number = (n: number) => n.toLocaleString("ja-JP", { maximumFractionDigits: 3 });

export function SummonSelector({ view }: { view: View }) {
  const { options, option, panel, input, error } = view;
  const next = panel && nextTier(panel);
  if (!options.length) return null;
  return <section className="railSection summonView">
    <label className="field compact">
      <span>表示対象</span>
      <select data-testid="summon-select" value={option?.key ?? ""} onChange={e => view.select(e.target.value)}>
        <option value="">本人</option>
        <optgroup label="召喚物">
          {options.map(o => <option key={o.key} value={o.key}>{o.name} · {o.source.label || o.source.name}</option>)}
        </optgroup>
      </select>
    </label>
    {option && <div className="summonInfo">
      <header><strong>{option.name}</strong><span>1体 · 推定</span></header>
      <div className="magicTrial">
        <label htmlFor="summon-magic">召喚時魔力</label>
        <input id="summon-magic" data-testid="summon-magic" inputMode="numeric" value={input}
          placeholder={panel ? number(panel.magic) : "自動"} aria-invalid={view.selection === null}
          onChange={e => view.setMagic(e.target.value)} />
        <button type="button" aria-label="召喚時魔力を自動計算に戻す" disabled={!input} onClick={() => view.setMagic("")}>自動</button>
      </div>
      {error ? <p className="warning" role="alert">{error}
        {view.selection && <button type="button" onClick={view.retry}>再試行</button>}
      </p> : !panel ? <p role="status">召喚物を計算中…</p> : <>
        <dl>
          <div><dt>召喚枠（必要 / 上限）</dt><dd>{panel.slots} / {panel.capacity}</dd></div>
          <div><dt>次の強化</dt><dd>{next ? `${number(next.threshold)}（あと ${number(next.missing)}）` : "最大段階"}</dd></div>
        </dl>
        {panel.notes.map((note, i) => <p key={i}>{note}</p>)}
      </>}
      <p>編成・装備・スキルの編集は召喚者に適用されます。</p>
    </div>}
  </section>;
}

export function SummonTiers({ view, catalog }: { view: View; catalog: MenuSkill[] }) {
  const [expanded, setExpanded] = useState(false);
  const { panel, option } = view;
  if (!panel || !option) return null;
  const names = new Map(catalog.map(s => [s.id, s.label || s.name]));
  const skill = (id: number) => <SkillGuide id={id} name={names.get(id) ?? `#${id}`} />;
  return <section className="summonTiers" data-testid="summon-tiers">
    <header><h2>{option.name}</h2><span>{skill(option.source.id)}</span>
      <strong>召喚時魔力 {number(panel.magic)} · {view.selection?.magic ? "指定値" : "推定"}</strong>
    </header>
    {panel.tiers.map(({ threshold, skill_ids }) => {
      const unlocked = panel.magic >= threshold;
      return <div key={threshold} className={unlocked ? "unlocked" : ""}>
        <b>{threshold ? `魔力 ${number(threshold)}` : "初期"}</b>
        <span>{unlocked ? "到達" : "未到達"}</span>
        <div>{skill_ids.length ? [...new Set(skill_ids)].map(id => <span key={id}>{skill(id)}</span>) : "追加スキルなし"}</div>
      </div>;
    })}
    <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary>所持スキル（{panel.member.skills_on?.length ?? 0}）</summary>
      <div>{panel.member.skills_on?.map(s => <span key={s.id}>{skill(s.id)}</span>)}</div>
    </details>
  </section>;
}
