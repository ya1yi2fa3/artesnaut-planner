import { useEffect, useMemo, useState } from "react";
import { selectStrikeOption, strikeOptions } from "../lib/character.ts";
import { postJson, type HttpResult } from "../lib/http.ts";
import { reactionLabel, reactionRequest, type ReactionRates } from "../lib/strike.ts";
import type { Member, MenuSkill, PreviewMember } from "../lib/types.ts";
import { Gloss, SkillGuide, useGuide } from "./Guide.tsx";
import { StrikePreview, type StrikeSettings } from "./StrikePreview.tsx";

function useReactionRates({ team, summon, memberIndex, target, fetchFn }: StrikeSettings, enabled: boolean) {
  const request = useMemo(() => enabled ? reactionRequest(team, memberIndex, target, summon) : null,
    [enabled, team, memberIndex, target, summon]);
  const [answer, setAnswer] = useState<{ request: typeof request; response: HttpResult<ReactionRates> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(async () => {
      const response = await postJson<ReactionRates>(fetchFn, "/api/v2/battle/reactions", "反撃・支援・追撃率の試算", request);
      if (active) setAnswer({ request, response });
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [request, fetchFn, attempt]);
  const response = request && request === answer?.request ? answer.response : null;
  return {
    rates: response?.ok ? response.data.rates : {},
    pending: !!request && !response,
    error: response && !response.ok ? response.message : null,
    retry: () => { setAnswer(null); setAttempt(n => n + 1); }
  };
}

export function ActiveSkills({ member, summonKey, preview, catalog, error, load, edit, strike }: {
  member: Member;
  summonKey?: string;
  preview: PreviewMember | null;
  catalog: MenuSkill[] | null;
  error: string | null;
  load: () => void;
  edit?: () => void;
  strike: StrikeSettings;
}) {
  const guide = useGuide();
  const [choices, setChoices] = useState<Record<string, string>>({});
  const unit = summonKey ?? "owner";
  const value = choices[unit] ?? "";
  const setValue = (next: string) => setChoices(prev => ({ ...prev, [unit]: next }));
  useEffect(() => {
    if (!catalog && !error) load();
  }, [catalog, error, load]);
  const options = useMemo(() => catalog && preview ? strikeOptions(catalog, member, preview) : null,
    [catalog, member, preview]);
  const choice = options && selectStrikeOption(options, value);
  const selected = choice?.skill;
  const trigger = choice?.source?.strike_trigger;
  const reactions = useReactionRates(strike, !!(options?.counter.length || options?.support.length || options?.follow.length));
  const rate = (family: "counter" | "support" | "follow", id: number) =>
    reactionLabel(family, reactions.pending ? undefined : reactions.rates[id]?.pct ?? null);
  const source = choice?.source;
  const count = trigger?.count_key && preview?.counts_area?.[trigger.count_key];
  useEffect(() => {
    if (options && value && choice?.value !== value) setValue("");
  }, [options, choice, value, unit]);
  const name = selected?.label || selected?.name || "";
  return (
    <section className="railSection activeSkills" data-testid="active-skills">
      <div className="railHeader">
        <h3>{strike.compact ? "攻撃試算" : <>アクティブスキル{options && `（${options.direct.length}）`}</>}</h3>
        {edit && <button className="smallButton" type="button" onClick={edit}>スキル編集</button>}
      </div>
      {error && <p className="warning">{error}<button type="button" onClick={load}>再試行</button></p>}
      {!catalog && !error && <p role="status">スキル一覧を読み込み中…</p>}
      {options && !choice && <p className="empty">試算できるスキルはありません。</p>}
      {options && choice && selected && (
        <>
          <label className="field compact">
            <span>試算するスキル
              {options.attacks.length > 0 && ` · 連動 ${options.attacks.length}件`}
              {options.counter.length > 0 && ` · 反撃 ${options.counter.length}件`}
              {options.follow.length > 0 && ` · 追撃 ${options.follow.length}件`}
              {options.support.length > 0 && ` · 支援 ${options.support.length}件`}
            </span>
            <select data-testid="active-skill-select" value={choice.value} onChange={event => setValue(event.target.value)}>
              {options.direct.length > options.indirect.length && <optgroup label="直接行動">
                {options.direct.filter(option => !option.skill.indirect_kind).map(option =>
                  <option key={option.value} value={option.value}>{option.title}</option>)}
              </optgroup>}
              {options.indirect.length > 0 && <optgroup label="罠・毒">
                {options.indirect.map(option => <option key={option.value} value={option.value}>{option.title}</option>)}
              </optgroup>}
              {options.attacks.length > 0 && <optgroup label="連動攻撃">
                {options.attacks.map(option => <option key={option.value} value={option.value}>{option.title}</option>)}
              </optgroup>}
              {(["counter", "support", "follow"] as const).map(family => options[family].length > 0 &&
                <optgroup key={family} label={family === "counter" ? "反撃" : family === "follow" ? "追撃" : "支援"}>
                  {options[family].map(option => option.source &&
                    <option key={option.value} value={option.value}>{option.title} · {rate(family, option.source.id)}</option>)}
                </optgroup>)}
            </select>
          </label>
          {reactions.error && <p className="warning">{reactions.error}
            <button type="button" onClick={reactions.retry}>再試行</button>
          </p>}
          {trigger && <div className="strikeCondition">
            {trigger.family && source ? <>
              <strong data-testid="reaction-rate">{rate(trigger.family, source.id)}</strong>
              <div>{trigger.condition}</div>
              <div>{reactions.rates[source.id]?.note}</div>
            </> : <><strong>連動条件</strong> {trigger.condition}</>}
            {trigger.count_key && <div>
              {count?.preemptive != null && count.max != null && <>
                先制 {Math.min(count.preemptive, count.max)}/{count.max}
                {count.preemptive > count.max && `（合計 ${count.preemptive}）`} ·{" "}
              </>}
              怒り満タン時を想定
            </div>}
          </div>}
        </>
      )}
      {(choice || summonKey) && <StrikePreview {...strike} skillId={selected?.id} skillName={choice?.title ?? ""}
        triggerId={choice?.source?.id}
        basic={choice && choice.value !== "0" && options?.direct.some(s => s.value === "0") ? () => setValue("0") : undefined} />}
      {selected && (edit || strike.summon) && <article data-testid={`active-skill-${selected.id}`}>
        <header>
          <strong><SkillGuide id={selected.id} name={name} /></strong>
          {(selected.id === 0 || selected.id === 1) && <small>基本行動</small>}
        </header>
        {guide.skills[selected.id]?.map((line, i) =>
          <p key={i}><Gloss text={line} exclude={name} /></p>
        )}
      </article>}
    </section>
  );
}
