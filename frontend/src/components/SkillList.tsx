import { Fragment, useState } from "react";
import { ArrowDownWideNarrow, ChevronRight, ListFilter, Search } from "lucide-react";
import { findByRef, labelOf } from "../lib/menu.ts";
import { changeSlotSkill, initialFilter, offeredSkills, skillIcon, selectionSnapshot, skillRows, slotBlock, type SkillSource, skillTypeLabel, toggleSourceJob } from "../lib/skillList.ts";
import type { SkillFilter } from "../lib/skillList.ts";
import { selectedSkillIds, setKey, setSkillsKind, skillId, skillsOf } from "../lib/team.ts";
import type { SkillResolver } from "../lib/team.ts";
import type { Member, Menu, MenuSkill } from "../lib/types.ts";
import { Check, RawValues, TextField } from "./controls.tsx";
import { SkillGuide, useGuide } from "./Guide.tsx";
import "./skillList.css";

const labels: Record<string, string> = { main_job: "メインジョブ", race: "種族", sub_job: "サブジョブ", skin: "スキン" };

export function SkillList({ menu, member, kind, groups, widen, setWiden, cap, nameOf, resolve, update, focused, onInspect, onSettings }: {
  menu: Menu;
  member: Member;
  kind: string;
  groups: SkillSource[];
  widen: boolean;
  setWiden: (value: boolean) => void;
  cap: number | undefined;
  nameOf: (value: unknown) => string;
  resolve: SkillResolver;
  update: (change: (member: Member) => Member) => void;
  focused: MenuSkill | null;
  onInspect: (group: string, skill: MenuSkill) => void;
  onSettings: () => void;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filter, setFilter] = useState(initialFilter);
  const guide = useGuide();
  const sub = kind === "sub_job";
  const main = findByRef(menu.jobs, member.main_job);
  const unique = kind === "main_job" ? main?.unique_skills : undefined;
  const selected = skillsOf(member, kind);
  const offered = offeredSkills(groups);
  const isOffered = (value: unknown) => {
    const id = skillId(value, resolve);
    return id !== null && offered.has(id);
  };
  const selectedIds = selectedSkillIds(selected, resolve);
  const changeFilter = (change: Partial<SkillFilter>) => {
    setFilter(current => ({ ...current, ...change, selectedAtApply: selectionSnapshot(groups, selectedIds) }));
  };
  const rows = skillRows(groups, guide.skills, selectedIds, filter);
  const full = cap !== undefined && selected.length >= cap;
  const commit = (change: (values: unknown[]) => unknown[]) => update(current =>
    setSkillsKind(current, kind, change(skillsOf(current, kind))));
  const remove = (index: number) => commit(values => values.filter((_, at) => at !== index));
  return (
    <section className="skList" id={"plan-" + kind} data-testid={"skill-kind-" + kind}>
      <div className="skListHead">
        <div className="skListTitle">
          <h3>{(!sub && groups[0]?.title) || labels[kind] || kind}</h3>
          <span aria-live="polite">{rows.length} 件</span>
          <span className="skCapacity" data-full={full} role="status">
            {cap === undefined ? "枠数未確認" : full ? "空き枠なし" : `残り ${cap - selected.length} 枠`}
          </span>
          <button type="button" disabled={!selected.length} data-testid={"skill-reset-" + kind} onClick={() => commit(() => [])}>リセット</button>
          {!!unique?.length && <div data-testid="main-job-auto-skills">固有スキル
            {unique.map(skill => <SkillGuide key={skill.id} id={skill.id} name={labelOf(skill)} />)}
          </div>}
        </div>
        <div className="skListTools">
          <label><Search size={16} />
            <span className="skListSearchLabel">スキル検索</span>
            <TextField testId={sub ? "job-skill-search" : "skill-search-" + kind}
              placeholder={sub ? "ジョブ・スキル名・効果・ID で検索" : "スキル名・効果・ID で検索"}
              value={filter.query} onCommit={query => changeFilter({ query })} />
          </label>
          <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <ListFilter size={16} />絞り込み{(filter.type || filter.selection) && "中"}
          </button>
          <button type="button" title="押した時点の選択を先頭に並べます" aria-pressed={filter.first} onClick={() => changeFilter({ first: !filter.first })}>
            <ArrowDownWideNarrow size={16} />選択中を先頭
          </button>
        </div>
        {sub && <Check testId="skill-sub-widen" checked={widen} label="全ジョブを表示" onChange={setWiden} />}
        {filtersOpen && <div className="skListFilters">
          <select aria-label="種類" value={filter.type} onChange={event => changeFilter({ type: event.target.value })}>
            <option value="">すべての種類</option><option value="passive">パッシブ</option><option value="active">アクティブ</option>
          </select>
          <select aria-label="選択状態" value={filter.selection} onChange={event => changeFilter({ selection: event.target.value })}>
            <option value="">すべての状態</option><option value="selected">選択中</option><option value="available">未選択</option>
          </select>
          <button type="button" onClick={() => changeFilter(initialFilter)}>条件をクリア</button>
          {(filter.selection || filter.first) && <button type="button" onClick={() => changeFilter({})}>選択状態を再適用</button>}
          <div className="skSelected">{selected.map((value, index) => {
            const id = skillId(value, resolve);
            if (id === null || !offered.has(id)) return null;
            const name = nameOf(id).replace(/（ID [0-9]+）$/, "");
            return <button type="button" key={index} aria-label={name + "を外す"}
              onClick={() => remove(index)}>{name} ×</button>;
          })}</div>
        </div>}
      </div>
      {selected.some(value => !isOffered(value)) && (
        <p className="skOutside">候補外の指定も保存され、枠を使います。習得元を設定するか、不要な指定を外してください。</p>
      )}
      <RawValues testIdPrefix={"skill-pick-" + kind} values={selected} isKnown={isOffered}
        labelOf={value => nameOf(value) + "（候補外）"} onRemove={remove} />
      <div className="skListColumns"><span>スキル名</span><span>種類</span><span>主な効果</span></div>
      {rows.map(({ group, skill, checked, effect }, index) => {
        const { job, eligible } = group;
        const reason = checked ? null : slotBlock(selected, skill, eligible, cap, resolve);
        const { Icon, color, background } = skillIcon(skill);
        const name = labelOf(skill);
        const key = kind + "-" + skill.id + (job ? "-" + job.id : "");
        return <Fragment key={key}>
          {job && rows[index - 1]?.group !== group && <div className="skListJob">
            <strong>{group.title}</strong>{job.tier === "primary" ? "一次" : "二次"}{eligible ? " · 設定中" : " · 未設定（閲覧のみ）"}
            <button type="button" disabled={main?.id === job.id}
              onClick={() => update(current => setKey(current, "main_job", job.id))}>メインに設定</button>
            <button type="button" onClick={() => update(current => toggleSourceJob(menu, current, job))}>
              {job.tier === "primary" ? "一次" : "サブ"}{eligible ? "から外す" : "に追加"}
            </button>
          </div>}
          <div className="skListRow" data-focused={focused === skill} data-locked={!eligible}>
            <input type="checkbox" checked={checked} aria-label={name + "を選択"} data-testid={"skill-pick-" + key}
              disabled={!!reason} title={reason ?? undefined}
              onChange={event => {
                const on = event.target.checked;
                update(current => changeSlotSkill(menu, current, kind, group.key, skill.id, on, cap, resolve));
              }} />
            <button className="skListInspect" type="button" aria-current={focused === skill}
              data-testid={"skill-inspect-" + key} onClick={() => onInspect(group.key, skill)}>
              <span className="skListName">
                <span style={{ color, background }}><Icon size={18} /></span>
                <strong>{name}{skill.level != null && <small>Lv.{skill.level}</small>}</strong>
              </span>
              <span className="skListType" data-kind={skill.kind}>{skillTypeLabel(skill)}</span>
              <span className="skListEffect">{effect || "—"}</span>
              <ChevronRight size={15} />
            </button>
          </div>
        </Fragment>;
      })}
      {!rows.length && <p className="empty">{groups.length ? "該当するスキルはありません。" :
        <><button type="button" className="skListSetup" onClick={onSettings}>ジョブ設定</button>で{labels[kind]}を選択してください。</>}</p>}
    </section>
  );
}
