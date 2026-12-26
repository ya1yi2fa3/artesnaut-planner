import type { ReactNode } from "react";
import { findByRef, jobsOfTier, labelOf, refLabel } from "../lib/menu.ts";
import { defaultMasteredJobs, listOf, setKey, setList } from "../lib/team.ts";
import type { Member, Menu, MenuEntity } from "../lib/types.ts";
import { Check, ChoiceSelect, RawValues } from "./controls.tsx";
import { SkillGuide, useGuide } from "./Guide.tsx";
import "./jobs.css";

type Props = {
  menu: Menu;
  member: Member;
  update: (change: (member: Member) => Member) => void;
};

function choices(entities: MenuEntity[]) {
  return entities.map((entity) => ({ value: entity.id, label: labelOf(entity) }));
}

function JobPicker({ menu, member, update, field, title }: Props & {
  field: "primary_jobs" | "sub_jobs" | "mastered_jobs";
  title: string;
}) {
  const mastery = field === "mastered_jobs";
  const jobs = mastery ? menu.jobs : jobsOfTier(menu, field === "primary_jobs" ? "primary" : "secondary");
  const values = listOf(member[field]);
  const prefix = `skill-${field.replace("_", "-")}`;
  const selected = new Set(values.map((value) => findByRef(jobs, value)?.id));
  const change = (edit: (values: unknown[]) => unknown[]) => update((current) => {
    const next = edit(listOf(current[field]));
    // An explicit empty mastery list disables automatic mastery.
    return mastery ? setKey(current, field, next) : setList(current, field, next);
  });

  return (
    <details className="jobPicker" data-testid={prefix}>
      <summary>
        {title} · {values.length}
        {!mastery && <span>{values.map((value) => refLabel(menu.jobs, value)).join(" / ")}</span>}
      </summary>
      <div className="jobOptions">
        {jobs.map((job) => (
          <Check key={job.id} testId={`${prefix}-${job.id}`} label={labelOf(job)}
            checked={selected.has(job.id)}
            onChange={(checked) => change((refs) => checked
              ? [...refs, job.id]
              : refs.filter((ref) => findByRef(jobs, ref)?.id !== job.id))}
          />
        ))}
        <RawValues testIdPrefix={prefix} values={values} isKnown={(value) => !!findByRef(jobs, value)}
          labelOf={(value) => refLabel(menu.jobs, value)}
          onRemove={(index) => change((refs) => refs.filter((_, i) => i !== index))}
        />
      </div>
    </details>
  );
}

export function JobControls(props: Props) {
  const { menu, member, update } = props;
  const set = (key: string, value: unknown) => update((current) => setKey(current, key, value));
  return (
    <section className="jobControls" aria-label="スキルの習得元">
      <div className="jobSources">
        <label className="field compact">
          <span>メインジョブ</span>
          <ChoiceSelect testId="skill-main-job" value={member.main_job} choices={choices(menu.jobs)}
            noneLabel="なし" onChange={(value) => set("main_job", value)} />
        </label>
        <label className="field compact">
          <span>スキン</span>
          <ChoiceSelect testId="skill-skin" value={member.skin} choices={choices(menu.skins)}
            noneLabel="なし" onChange={(value) => set("skin", value)} />
        </label>
        <label className="field compact">
          <span>種族</span>
          <ChoiceSelect testId="skill-race" value={member.race} choices={choices(menu.races)}
            noneLabel={`既定（${refLabel(menu.races, menu.defaults.member.race)}）`} onChange={(value) => set("race", value)} />
        </label>
      </div>
      <div className="jobLists">
        <JobPicker {...props} field="sub_jobs" title="サブジョブ" />
        <JobPicker {...props} field="primary_jobs" title="一次ジョブ" />
      </div>
    </section>
  );
}

export function MasteryControls(props: Props & { toggle: (id: number) => ReactNode }) {
  const { menu, member, update } = props;
  const { skills } = useGuide();
  const explicit = member.mastered_jobs != null;
  const refs = explicit ? listOf(member.mastered_jobs) : defaultMasteredJobs(member);
  return (
    <section className="masteryControls" data-testid="skill-mastery">
      <div className="masteryHeader">
        <h3>極意 <small>{explicit ? "指定" : "自動"}</small></h3>
        <Check testId="skill-mastered-explicit" checked={explicit} label="対象を指定"
          onChange={(checked) => update((current) =>
            setKey(current, "mastered_jobs", checked ? defaultMasteredJobs(current) : null))}
        />
      </div>
      <p>{explicit
        ? "ジョブを変更しても対象は変わりません。指定を解除すると自動に戻ります。"
        : "一次・メイン・サブジョブに連動します。指定に切り替えると現在の対象を引き継ぎます。"}</p>
      {explicit && <JobPicker {...props} field="mastered_jobs" title="対象ジョブを選択" />}
      <div className="masteryJobs">
        {refs.map((ref, index) => {
          const job = findByRef(menu.jobs, ref);
          return (
            <div className="masteryJob" key={index}>
              <strong>{refLabel(menu.jobs, ref)}</strong>
              {job?.master_skills?.length ? job.master_skills.map((skill) => (
                <div key={skill.id}>
                  <div className="masterySwitch"><SkillGuide id={skill.id} name={labelOf(skill)} />{props.toggle(skill.id)}</div>
                  <small>{skills[skill.id]?.join(" ")}</small>
                </div>
              )) : <small>{job ? "極意なし" : "メニューにないジョブ"}</small>}
            </div>
          );
        })}
        {!refs.length && <small>対象ジョブなし</small>}
      </div>
    </section>
  );
}
