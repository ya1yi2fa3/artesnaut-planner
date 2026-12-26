import { useEffect, useMemo, useState } from "react";
import { equipmentSkills } from "../lib/equipmentSkills.ts";
import { listOf, setSkillOff, setSkillOn, skillResolver } from "../lib/team.ts";
import type { Member, MenuSkill, PreviewMember } from "../lib/types.ts";
import { SkillGuide } from "./Guide.tsx";

export type EquipmentSkillsProps = {
  member: Member;
  previewMember: PreviewMember | null;
  previewCurrent: boolean;
  allSkills: MenuSkill[] | null;
  skillsError: string | null;
  onOpenSkills: () => void;
  update: (change: (member: Member) => Member) => void;
};

export function EquipmentSkills({ member, previewMember, previewCurrent, allSkills, skillsError, onOpenSkills, update }: EquipmentSkillsProps) {
  const skills = useMemo(() => previewMember ? equipmentSkills(previewMember) : [], [previewMember]);
  const [query, setQuery] = useState("");
  const [offOnly, setOffOnly] = useState<Set<number> | null>(null);
  const captureOff = () => new Set(skills.filter(skill => !skill.enabled).map(skill => skill.id));
  const term = query.trim().normalize("NFKC").toLowerCase();
  const visible = skills.filter(skill => (!offOnly || offOnly.has(skill.id)) &&
    [skill.name, String(skill.id), ...skill.sources].some(value => value.normalize("NFKC").toLowerCase().includes(term)));
  const needsLabels = !allSkills && listOf(member.skills_off).some(value => typeof value === "string");
  useEffect(() => {
    if (needsLabels && !skillsError) onOpenSkills();
  }, [needsLabels, skillsError, onOpenSkills]);
  const resolve = useMemo(() => skillResolver(allSkills ?? [], !!allSkills), [allSkills]);
  const ready = previewCurrent && !!previewMember;
  return (
    <section className="gearSkills" data-testid="equipment-skills">
      <h3>装備スキル ON / OFF <small role="status">{ready
        ? `ON ${skills.filter(s => s.enabled).length} / ${skills.length}` : previewMember ? "再計算中…" : "計算結果を取得すると切り替えられます。"}</small></h3>
      {ready && !skills.length && <p>装備・称号・共鳴によるスキルはありません。</p>}
      {needsLabels && (skillsError
        ? <p className="warning">{skillsError} <button type="button" onClick={onOpenSkills}>再試行</button></p>
        : <p role="status">スキル名を照合中…</p>)}
      {skills.length > 0 && <>
        <p>同じスキルはジョブなど他の取得元もまとめて切り替わります。</p>
        <div className="gearSkillFilter">
          <input type="search" aria-label="装備スキルを検索" data-testid="equip-skill-search"
            placeholder="スキル名・装備名・ID" value={query} onChange={e => setQuery(e.target.value)} />
          <label><input type="checkbox" data-testid="equip-skill-only-off" checked={!!offOnly} disabled={!ready}
            onChange={e => setOffOnly(e.target.checked ? captureOff() : null)} />OFF のみ</label>
          {offOnly && <button className="smallButton" type="button" disabled={!ready} onClick={() => setOffOnly(captureOff())}>OFF を再抽出</button>}
        </div>
        {!visible.length && <p>条件に合うスキルはありません。</p>}
        <div className="gearSkillList">
          {visible.map(({ id, name, sources, enabled }) => (
            <div className="gearSkill" key={id}>
              <div><strong><SkillGuide id={id} name={name} /></strong><small>{sources.join(" / ")}</small></div>
              <button type="button" role="switch" aria-label={name} aria-checked={enabled}
                data-testid={`equip-skill-toggle-${id}`} disabled={!ready || needsLabels}
                onClick={() => update(current => enabled ? setSkillOff(current, id) : setSkillOn(current, id, resolve))}>
                {enabled ? "ON" : "OFF"}
              </button>
            </div>
          ))}
        </div>
      </>}
    </section>
  );
}
