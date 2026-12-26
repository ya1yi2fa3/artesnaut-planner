import { skillSwitches } from "../lib/equipmentSkills.ts";
import { JobControls, MasteryControls } from "./JobControls.tsx";
import "./planner.css";
import { locateSkill, offeredSkills, skillSources, type SkillLocation } from "../lib/skillList.ts";
import { SkillList } from "./SkillList.tsx";
import { SkillDetail } from "./SkillDetail.tsx";
import type { SheetHit } from "../lib/strike.ts";
import { Award, CirclePlus, Layers, Shirt, SlidersHorizontal, Swords, ToggleLeft, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { labelOf, raceRef, refLabel, searchSkills } from "../lib/menu.ts";
import { selectedSkillIds, skillId, intendedOff, listOf, matchesSkill, previewOffIds, setList, setSkillOff, setSkillOn, skillResolver, skillsOf, toggleSkill } from "../lib/team.ts";
import type { KnownSkill, SkillResolver } from "../lib/team.ts";
import type { Member, Menu, MenuSkill, PreviewMember, SkillOnOff } from "../lib/types.ts";
import { Check, RawValues, TextField } from "./controls.tsx";
import { SkillGuide, useGuide } from "./Guide.tsx";
import { verbatim } from "./verbatim.ts";

const KIND_LABELS: Record<string, string> = {
  main_job: "メインジョブ",
  sub_job: "サブジョブ",
  race: "種族",
  skin: "スキン"
};

function skillName(skill: MenuSkill): string {
  return labelOf(skill);
}

function SkillCheck({ id, name, detail, testId, checked, disabled, onChange }: {
  id: number;
  name: string;
  detail: string;
  testId: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const lines = useGuide().skills[id] ?? [];
  const effect = lines.find(line => line.startsWith("効果：")) ?? lines[0];
  return (
    <span className="checkField skillTile">
      <input type="checkbox" id={testId} data-testid={testId} checked={checked} disabled={disabled} aria-label={name + detail}
        onChange={(event) => onChange(event.target.checked)} />
      <span>
        <SkillGuide id={id} name={name} />
        <label htmlFor={testId}>
          <small>{detail}</small>
          {effect && <span className="skillEffect">{effect.replace(/^効果：/, "")}</span>}
        </label>
      </span>
    </span>
  );
}

function ExtraSkills({ member, allSkills, skillsError, onOpen, nameOf, resolve, update }: {
  member: Member;
  allSkills: MenuSkill[] | null;
  skillsError: string | null;
  onOpen: () => void;
  nameOf: (value: unknown) => string;
  resolve: SkillResolver;
  update: (change: (member: Member) => Member) => void;
}) {
  useEffect(() => { if (!allSkills && !skillsError) onOpen(); }, [allSkills, skillsError, onOpen]);
  const [query, setQuery] = useState("");
  const extra = listOf(member.extra_skills);
  const extraIds = selectedSkillIds(extra, resolve);
  const commit = (change: (values: unknown[]) => unknown[]) => update((current) => setList(current, "extra_skills", change(listOf(current.extra_skills))));
  const found = allSkills ? searchSkills(allSkills, query, 60) : [];
  return (
    <section id="plan-extra" className="skillBucket" data-testid="extra-skills">
      <div className="bucketHeader">
        <h3>
          追加スキル <span data-testid="extra-skills-count">{extra.length}</span>
        </h3>
        {skillsError && <button
          className="smallButton"
          type="button"
          data-testid="extra-skills-retry"
          onClick={onOpen}
        >
          再試行
        </button>}
      </div>
      <p className="railNote">試算用の追加枠です。ジョブや通常のスキル枠の制限は適用されません。</p>
      <div className="chipLine">
        {extra.map((value, index) => (
          <span className="dataChip" data-testid={`extra-skill-${index}`} key={index}>
            {typeof value === "number" ? <SkillGuide id={value} name={nameOf(value)} /> : nameOf(value)}
            <button className="removeBtn" type="button" data-testid={`extra-skill-${index}-remove`} onClick={() => commit((current) => current.filter((_, position) => position !== index))}>
              ✕
            </button>
          </span>
        ))}
        {!extra.length && <p className="empty">なし</p>}
      </div>
      <div className="extraSearch">
        {skillsError && <p className="warning" data-testid="extra-skills-error">{skillsError}</p>}
        {!allSkills && !skillsError && <p className="empty" data-testid="extra-skills-loading">読み込み中…</p>}
        {allSkills && (
          <>
            <div className="searchBox">
              <TextField testId="extra-skills-search" value={query} onCommit={setQuery} placeholder="スキル名または ID" />
            </div>
            <div className="checkList">
              {found.map((skill) => (
                <SkillCheck
                  id={skill.id}
                  name={skillName(skill)}
                  testId={`extra-skill-pick-${skill.id}`}
                  checked={extraIds.has(skill.id)}
                  detail={`（ID ${skill.id}${skill.kind ? ` / ${skill.kind}` : ""}）`}
                  onChange={(checked) => commit((current) => toggleSkill(current, skill.id, checked, resolve))}
                  key={skill.id}
                />
              ))}
              {query.trim() !== "" && !found.length && <p className="empty">該当なし</p>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function SkillToggles({ showMastery, menu, member, previewMember, previewCurrent, resolvingOff, nameOf, resolve, update }: {
  menu: Menu;
  member: Member;
  previewMember: PreviewMember | null;
  previewCurrent: boolean;
  showMastery: boolean;
  resolvingOff: boolean;
  nameOf: (value: unknown) => string;
  resolve: SkillResolver;
  update: (change: (member: Member) => Member) => void;
}) {

  const all = skillSwitches(previewMember ?? {});
  const off = listOf(member.skills_off);
  const offInPreview = previewOffIds(previewMember?.skills_off);
  const mastery = all.filter(skill => skill.sources.some(source => source.startsWith("job_master:")));
  const others = all.filter(skill => !mastery.includes(skill));
  const renderToggle = (skill: SkillOnOff) => (
    <SkillCheck id={skill.id} name={skill.name} testId={`skill-toggle-${skill.id}`}
      disabled={!previewCurrent || resolvingOff}
      checked={previewCurrent ? !offInPreview.has(skill.id) : !intendedOff(member, skill.id, resolve)}
      detail={skill.sources.map(source => source.replace(/^job_master:/, "極意 · ").replace(/^job_unique:/, "固有 · ")).join(" / ")}
      onChange={checked => update(current => checked ? setSkillOn(current, skill.id, resolve) : setSkillOff(current, skill.id))}
      key={skill.id} />
  );
  return (
    <div data-source={previewCurrent ? "preview" : "team"}>
      {showMastery ? <div id="plan-mastery">
        <MasteryControls menu={menu} member={member} update={update}
          toggle={id => {
            if (previewCurrent && !mastery.some(skill => skill.id === id)) return null;
            const enabled = previewCurrent ? !offInPreview.has(id) : !intendedOff(member, id, resolve);
            return <Check testId={`skill-toggle-${id}`} checked={enabled} label={enabled ? "ON" : "OFF"} disabled={resolvingOff}
              onChange={on => update(current => on ? setSkillOn(current, id, resolve) : setSkillOff(current, id))} />;
          }} />
      </div> : <section id="plan-skill-toggles" className="skillBucket" data-testid="skill-toggles" data-source={previewCurrent ? "preview" : "team"}>
      <h3>装備・スキルの ON / OFF · {others.length}</h3>
      <div className="checkList">{others.map(renderToggle)}</div>
      <RawValues
        testIdPrefix="skills-off"
        values={off}
        isKnown={(value) => (previewCurrent ? all : others).some((skill) => matchesSkill(value, skill.id, resolve))}
        labelOf={(value) => `OFF 指定: ${nameOf(value)}（未照合）`}
        onRemove={(index) => update((current) => setList(current, "skills_off", listOf(current.skills_off).filter((_, position) => position !== index)))}
      />
      </section>}
    </div>
  );
}

const icons: Record<string, typeof Swords> = {
  main_job: Swords, sub_job: Layers, race: Users, skin: Shirt
};

export function MemberSummary({ menu, member, members, memberIndex, setViewIndex, settings, onSettings, action, controls, children }: {
  menu: Menu;
  member: Member;
  members: Member[];
  memberIndex: number;
  setViewIndex: (index: number) => void;
  settings?: boolean;
  onSettings: () => void;
  action: string;
  controls?: ReactNode;
  children?: ReactNode;
}) {
  const jobs = (key: string) => listOf(member[key]).map(ref => refLabel(menu.jobs, ref)).join("・") || "—";
  return (
    <section className="plannerIdentity">
      <div className="plannerMember">
        <Swords size={22} aria-hidden />
        <select aria-label="表示・編集するメンバー" data-testid="result-member" value={memberIndex}
          onChange={event => setViewIndex(Number(event.target.value))}>
          {members.map((entry, index) => <option key={index} value={index}>
            {members.length > 1 && `${index + 1} · `}{verbatim(entry.name || "メンバー")}　Lv.{verbatim(entry.level ?? menu.defaults.member.level ?? "—")}
          </option>)}
        </select>
      </div>
      <dl>
        <div><dt>メイン</dt><dd>{refLabel(menu.jobs, member.main_job ?? "—")}</dd></div>
        <div><dt>サブ</dt><dd>{jobs("sub_jobs")}</dd></div>
        <div><dt>一次</dt><dd>{jobs("primary_jobs")}</dd></div>
        <div><dt>種族</dt><dd>{refLabel(menu.races, raceRef(menu, member) ?? "—")}</dd></div>
        <div><dt>スキン</dt><dd>{refLabel(menu.skins, member.skin ?? "—")}</dd></div>
      </dl>
      {children}
      <button type="button" aria-expanded={settings} onClick={onSettings}>
        <SlidersHorizontal size={15} />{action}
      </button>
      {controls}
    </section>
  );
}

export function SkillTab({ menu, member, members, memberIndex, setViewIndex, strike, previewMember, previewCurrent, allSkills, skillsError, onOpenSkills, update }: {
  members: Member[];
  memberIndex: number;
  setViewIndex: (index: number) => void;
  strike: SheetHit | null;
  menu: Menu;
  member: Member;
  previewMember: PreviewMember | null;
  previewCurrent: boolean;
  allSkills: MenuSkill[] | null;
  skillsError: string | null;
  onOpenSkills: () => void;
  update: (change: (member: Member) => Member) => void;
}) {
  const known = new Map<string, string>();
  const knowledge: KnownSkill[] = [];
  const remember = (skill: MenuSkill) => {
    known.set(String(skill.id), skillName(skill));
    knowledge.push({ id: skill.id, name: skill.name, label: skill.label });
  };
  for (const skill of allSkills ?? []) remember(skill);
  for (const entity of [...menu.races, ...menu.skins]) for (const skill of entity.skills ?? []) remember(skill);
  for (const job of menu.jobs) for (const skill of [...(job.skills ?? []), ...(job.master_skills ?? []), ...(job.unique_skills ?? [])]) remember(skill);
  for (const skill of [...(previewMember?.skills_on ?? []), ...(previewMember?.skills_off ?? [])]) {
    known.set(String(skill.id), skill.name);
    knowledge.push({ id: skill.id, name: null, label: skill.name });
  }
  const resolve = skillResolver(knowledge, allSkills !== null);
  const nameOf = (value: unknown) => (typeof value === "number" ? `${known.get(String(value)) ?? "?"}（ID ${value}）` : verbatim(value));
  const resolvingOff = allSkills === null && listOf(member.skills_off).some(value => typeof value === "string");
  const needsLabels = resolvingOff || (allSkills === null && menu.skill_slot_kinds.some(kind =>
    skillsOf(member, kind).some(value => typeof value === "string" && resolve(value) === null)));
  useEffect(() => {
    if (needsLabels && !skillsError) onOpenSkills();
  }, [needsLabels, skillsError, onOpenSkills]);
  const kinds = [...new Set([...Object.keys(KIND_LABELS), ...menu.skill_slot_kinds])]
    .filter(key => menu.skill_slot_kinds.includes(key));
  const [section, setSection] = useState(kinds[0] ?? "extra");
  const [widen, setWiden] = useState(false);
  const [settings, setSettings] = useState(false);
  const [inspected, setInspected] = useState<SkillLocation | null>(null);
  const [pinned, setPinned] = useState<SkillLocation | null>(null);
  const detail = useRef<HTMLElement>(null);
  const lastRow = useRef<HTMLElement | null>(null);
  const caps = previewCurrent ? previewMember?.skill_slots ?? {} : {};
  const isSlot = kinds.includes(section);
  const selected = selectedSkillIds(skillsOf(member, section), resolve);
  const groups = skillSources(menu, member, section, widen);
  const candidates = groups.flatMap(group => group.skills.map(skill => ({ group: group.key, id: skill.id, skill, title: group.title })));
  const focused = candidates.find(row => row.group === inspected?.group && row.id === inspected.id)
    ?? candidates.find(row => selected.has(row.id)) ?? candidates[0] ?? null;
  const fixed = locateSkill(menu, pinned);
  const shown = fixed ?? focused;
  const inspect = (group: string, skill: MenuSkill) => {
    setInspected({ group, id: skill.id });
    if (!pinned && detail.current) detail.current.scrollTop = 0;
    if (window.matchMedia("(max-width: 1050px)").matches) {
      lastRow.current = document.activeElement as HTMLElement;
      detail.current?.focus({ preventScroll: true });
      detail.current?.scrollIntoView({ block: "start" });
    }
  };
  const choose = (kind: string) => {
    if (kind !== section) {
      setInspected(null);
      if (!pinned && detail.current) detail.current.scrollTop = 0;
    }
    setSection(kind);
  };
  return (
    <div className="planner" data-testid="tab-panel-skills">
      <MemberSummary menu={menu} member={member} members={members} memberIndex={memberIndex}
        setViewIndex={setViewIndex} settings={settings} onSettings={() => setSettings(!settings)} action="ジョブ設定"
        controls={settings && <JobControls menu={menu} member={member} update={update} />} />
      <nav className="plannerSlots" aria-label="スキル枠">
        <h3>スキル枠</h3>
        {kinds.map(kind => {
          const Icon = icons[kind] ?? Layers;
          const values = skillsOf(member, kind);
          const n = values.length;
          const offered = offeredSkills(kind === section ? groups : skillSources(menu, member, kind, false));
          const outside = values.filter(value => {
            const id = skillId(value, resolve);
            return id === null || !offered.has(id);
          }).length;
          const cap = caps[kind];
          const over = cap !== undefined && n > cap;
          return <button type="button" key={kind} aria-pressed={section === kind} onClick={() => choose(kind)}
            className={over || outside ? "slotExcess" : undefined} data-testid={"plan-" + kind + "-link"}>
            <Icon size={18} />{KIND_LABELS[kind] ?? kind}
            <span data-testid={"skill-count-" + kind} data-count={n} data-cap={cap ?? ""}>{n} / {cap ?? "–"}</span>
            <i aria-hidden>{Array.from({length: Math.min(30, cap ?? 0)}, (_, i) =>
              <b className={i < n ? "filled" : ""} key={i} />)}</i>
            {over && <small>欄数超過</small>}
            {outside > 0 && <small>候補外 {outside} 件</small>}
          </button>;
        })}
        <hr />
        <button type="button" data-testid="extra-skills-open" aria-pressed={section === "extra"} onClick={() => choose("extra")}><CirclePlus size={16} />追加スキル</button>
        <button type="button" aria-pressed={section === "mastery"} onClick={() => choose("mastery")}><Award size={16} />極意</button>
        <button type="button" aria-pressed={section === "toggles"} data-testid="plan-skill-toggles-link"
          onClick={() => choose("toggles")}><ToggleLeft size={16} />装備・スキル ON / OFF</button>
      </nav>
      <div className={isSlot ? "plannerCenter" : "plannerCenter plannerWide"}>
        {needsLabels && (skillsError
          ? <p className="warning">{skillsError} <button type="button" onClick={onOpenSkills}>再試行</button></p>
          : <p role="status">スキル名を照合中…</p>)}
        {isSlot ? <SkillList menu={menu} member={member} kind={section} nameOf={nameOf}
          groups={groups} widen={widen} setWiden={setWiden} cap={caps[section]}
          resolve={resolve} update={update} key={section} focused={focused?.skill ?? null} onInspect={inspect}
          onSettings={() => {
            setSettings(true);
            const selector = section === "sub_job" ? '[data-testid="skill-sub-jobs"] > summary'
              : `[data-testid="skill-${section.replace("_", "-")}"]`;
            requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
          }} />
          : section === "extra" ? <ExtraSkills member={member} allSkills={allSkills} skillsError={skillsError}
              onOpen={onOpenSkills} nameOf={nameOf} resolve={resolve} update={update} />
          : <SkillToggles showMastery={section === "mastery"} menu={menu} member={member} previewMember={previewMember}
              previewCurrent={previewCurrent} resolvingOff={resolvingOff} nameOf={nameOf} resolve={resolve} update={update} />}
      </div>
      {isSlot && <aside ref={detail} className="plannerDetail" tabIndex={-1} aria-label="スキル詳細">
        <SkillDetail key={shown?.skill.id} skill={shown?.skill ?? null} menu={menu} origin={shown?.title}
          selected={!!shown && kinds.some(kind => selectedSkillIds(skillsOf(member, kind), resolve).has(shown.skill.id))}
          pinned={!!fixed} onPin={() => setPinned(fixed || !focused ? null : { group: focused.group, id: focused.id })}
          preview={previewCurrent ? previewMember : null} strike={strike} />
        <button type="button" className="plannerReturn" onClick={() => {
          const row = lastRow.current?.isConnected ? lastRow.current : document.querySelector<HTMLElement>(".skListTools input");
          row?.focus({ preventScroll: true });
          row?.scrollIntoView({ block: "center" });
        }}>一覧に戻る</button>
      </aside>}
    </div>
  );
}
