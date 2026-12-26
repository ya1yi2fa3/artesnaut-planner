import { jobsOfTier, labelOf, refLabel } from "../lib/menu.ts";
import { defaultMasteredJobs, listOf, nicknamesOf, setKey, setList, setNickname } from "../lib/team.ts";
import type { Member, Menu, MenuEntity, PreviewMember } from "../lib/types.ts";
import { requestedCount, withCount } from "../lib/character.ts";
import { COUNT_KEY_ORDER } from "../lib/counts.ts";
import { Check, CheckList, ChoiceSelect, NumberField, TextField, rangeChoices } from "./controls.tsx";
import type { Choice } from "./controls.tsx";

function entityChoices(list: MenuEntity[]): Choice[] {
  return list.map((entity) => ({ value: entity.id, label: labelOf(entity) }));
}

export function PreviewCounts({ member, preview, update, focusOnly = false }: {
  focusOnly?: boolean;
  member: Member;
  preview: PreviewMember | null;
  update: (change: (member: Member) => Member) => void;
}) {
  const fields = COUNT_KEY_ORDER.filter(key => !focusOnly || key === "focus").map(key => {
    const entry = preview?.counts_area?.[key];
    if (!entry || typeof entry.max !== "number") return null;
    const max = Math.max(0, entry.max);
    const requested = requestedCount(member, key);
    return (
      <label className="field compact" key={key}>
        <span>{entry.name}{!focusOnly && `（上限 ${max}）`}</span>
        <select value={Math.min(max, requested)} data-testid={`preview-count-${key}`}
          onChange={event => {
            const value = Number(event.target.value);
            update(current => withCount(current, key, value));
          }}>
          {rangeChoices(0, max)?.map(choice => <option key={choice.label} value={choice.label}>{choice.label}</option>)}
        </select>
        {requested > max && <small>指定値 {requested} を上限までに制限中</small>}
      </label>
    );
  });
  if (focusOnly) return <>{fields}</>;
  return (
    <section className="subPanel previewCounts" data-testid="preview-counts">
      <div>
        <h3>現在のカウント</h3>
        <p className="railNote">能力値の試算用です。戦闘開始時の値は変わりません。</p>
      </div>
      <div className="countFields">
        {fields}
      </div>
      <button type="button" className="smallButton" data-testid="preview-count-reset" disabled={member.preview_counts === undefined}
        onClick={() => update(current => setKey(current, "preview_counts", null))}>リセット</button>
    </section>
  );
}

export function CharacterTab({ menu, member, update }: { menu: Menu; member: Member; update: (change: (member: Member) => Member) => void }) {
  const set = (key: string, value: unknown) => update((current) => setKey(current, key, value));
  const setArray = (key: string, change: (values: unknown[]) => unknown[]) => update((current) => setList(current, key, change(listOf(current[key]))));
  const nicknames = nicknamesOf(member);
  const levelChoices = rangeChoices(menu.limits.level?.min, menu.limits.level?.max);
  const jobChoices = menu.jobs.map((job) => ({ value: job.id, label: `${labelOf(job)}${job.tier === "primary" ? "（一次）" : job.tier === "secondary" ? "（二次）" : ""}` }));
  const jobLabel = (value: unknown) => refLabel(menu.jobs, value);
  const masteredExplicit = member.mastered_jobs !== undefined && member.mastered_jobs !== null;
  const alive = member.alive ?? menu.defaults.member.alive;
  return (
    <div className="tabSurface" data-testid="tab-panel-card">
      <div className="gridFields three">
        <label className="field">
          <span>名前</span>
          <TextField testId="field-name" value={typeof member.name === "string" ? member.name : ""} onCommit={(text) => set("name", text === "" ? null : text)} />
        </label>
        <label className="field">
          <span>レベル{menu.limits.level ? `（${menu.limits.level.min}–${menu.limits.level.max}）` : ""}</span>
          {levelChoices ? (
            <ChoiceSelect testId="field-level" value={member.level} choices={levelChoices} noneLabel={`（既定 ${String(menu.defaults.member.level)}）`} onChange={(value) => set("level", value)} />
          ) : (
            <NumberField testId="field-level" value={member.level} integer limit={menu.limits.integer} onCommit={(value) => set("level", value)} />
          )}
        </label>
        <label className="field">
          <span>種族</span>
          <ChoiceSelect testId="field-race" value={member.race} choices={entityChoices(menu.races)} noneLabel={`（既定 ${refLabel(menu.races, menu.defaults.member.race)}）`} onChange={(value) => set("race", value)} />
        </label>
      </div>
      <section className="subPanel">
        <h3>ジョブ</h3>
        <div className="gridFields three">
          <label className="field">
            <span>メインジョブ</span>
            <ChoiceSelect testId="field-main-job" value={member.main_job} choices={jobChoices} noneLabel="なし" onChange={(value) => set("main_job", value)} />
          </label>
        </div>
        <details className="jobChoices"><summary>一次ジョブ · {listOf(member.primary_jobs).length}</summary>
        <CheckList testIdPrefix="field-primary-jobs" values={listOf(member.primary_jobs)} choices={entityChoices(jobsOfTier(menu, "primary"))} labelOfRaw={jobLabel} onChange={(change) => setArray("primary_jobs", change)} />
        </details>
        <details className="jobChoices"><summary>サブジョブ · {listOf(member.sub_jobs).length}</summary>
        <CheckList testIdPrefix="field-sub-jobs" values={listOf(member.sub_jobs)} choices={entityChoices(jobsOfTier(menu, "secondary"))} labelOfRaw={jobLabel} onChange={(change) => setArray("sub_jobs", change)} />
        </details>
        <details className="jobChoices"><summary>極意 · {masteredExplicit ? "指定" : "自動"}</summary>
        <Check
          testId="field-mastered-explicit"
          checked={masteredExplicit}
          label="明示する（しない場合は一次・メイン・サブの極意が自動で入ります。明示すると、その時点の一次・メイン・サブを一度だけコピーします）"
          onChange={(checked) => update((current) => setKey(current, "mastered_jobs", checked ? defaultMasteredJobs(current) : null))}
        />
        {masteredExplicit && (
          <CheckList testIdPrefix="field-mastered-jobs" values={listOf(member.mastered_jobs)} choices={entityChoices(menu.jobs)} labelOfRaw={jobLabel} onChange={(change) => update((current) => setKey(current, "mastered_jobs", change(listOf(current.mastered_jobs))))} />
        )}
        </details>
      </section>
      <section className="subPanel">
        <h3>二つ名・スキン</h3>
        <div className="gridFields three">
          <label className="field">
            <span>二つ名（前半）</span>
            <ChoiceSelect testId="field-nickname-prefix" value={nicknames.prefix} choices={entityChoices(menu.nickname_prefixes)} noneLabel="なし" onChange={(value) => update((current) => setNickname(current, "prefix", value))} />
          </label>
          <label className="field">
            <span>二つ名（後半）</span>
            <ChoiceSelect testId="field-nickname-suffix" value={nicknames.suffix} choices={entityChoices(menu.nickname_suffixes)} noneLabel="なし" onChange={(value) => update((current) => setNickname(current, "suffix", value))} />
          </label>
          <label className="field">
            <span>スキン</span>
            <ChoiceSelect testId="field-skin" value={member.skin} choices={entityChoices(menu.skins)} noneLabel="なし" onChange={(value) => set("skin", value)} />
          </label>
        </div>
      </section>
      <section className="subPanel">
        <h3>状態</h3>
        <div className="gridFields three">
          <label className="field">
            <span>状態</span>
            <ChoiceSelect
              testId="field-state"
              value={member.state}
              choices={menu.states.map((state) => ({ value: state, label: state }))}
              noneLabel={`（既定 ${String(menu.defaults.member.state)}）`}
              onChange={(value) => set("state", value)}
            />
          </label>
          <label className="field">
            <span>現在 HP（探索中）</span>
            <NumberField testId="field-current-hp" value={member.current_hp} integer={false} limit={menu.limits.integer} placeholder="最大 HP" onCommit={(value) => set("current_hp", value)} />
          </label>
          <div className="field">
            <span>生存</span>
            <Check testId="field-alive" checked={alive === true} label={member.alive === undefined ? "既定" : "指定"} onChange={(checked) => set("alive", checked)} />
          </div>
        </div>
        <details className="jobChoices"><summary>追加の状態異常 · {listOf(member.extra_ailments).length}</summary>
        <CheckList testIdPrefix="field-extra-ailments" values={listOf(member.extra_ailments)} choices={menu.ailments.map((name) => ({ value: name, label: name }))} onChange={(change) => setArray("extra_ailments", change)} />
        </details>
      </section>
    </div>
  );
}
