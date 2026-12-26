import { Check, CircleCheck, CircleMinus, Link2, Pin, PinOff } from "lucide-react";
import { labelOf } from "../lib/menu.ts";
import { skillIcon, skillTypeLabel } from "../lib/skillList.ts";
import { againDisplay, type AgainEstimate, type SheetHit } from "../lib/strike.ts";
import type { Menu, MenuSkill, PreviewMember } from "../lib/types.ts";
import { Gloss, SkillGuide, useGuide } from "./Guide.tsx";
import "./skillDetail.css";

type Props = {
  skill: MenuSkill | null;
  menu: Menu;
  origin?: string;
  selected: boolean;
  pinned: boolean;
  onPin: () => void;
  strike: SheetHit | null;
  preview: PreviewMember | null;
};

function AgainDetail({ again, id, attack }: { again: AgainEstimate; id: number; attack: string }) {
  const rows = againDisplay(again).flatMap(scenario => {
    const source = scenario.sources.find(item => item.skill_id === id);
    return source ? [{ ...scenario, source }] : [];
  });
  if (!rows.length) return null;
  return <div className="sdSection">
    <div className="sdRow"><strong>発動率の内訳</strong><span className="sdBadge">推定</span></div>
    {rows.map(({ label, total, source }, index) => {
      const content = <>
        {source.details.map((line, i) => <div className="sdLine" key={i}>{line}</div>)}
        <div className="sdRow sdRate">個別発動率<b>{source.rate}</b></div>
        <div className="sdBar" aria-hidden="true"><div style={{ width: source.pct + "%" }} /></div>
        <div className="sdRow sdLine">再行動の合計発動率<strong>{total}</strong></div>
        <div className={source.blocked ? "sdCondition sdBlocked" : "sdCondition"}>
          <strong>{source.blocked ? <CircleMinus size={16} /> : <CircleCheck size={16} />}
            {source.blocked ? "対象外" : "発動条件を満たしています"}</strong>
          {source.condition}
          {source.blocked && <div>{source.blocked}</div>}
        </div>
      </>;
      return index === 0
        ? <div key={label}><div className="sdContext">{attack} ・ {label}</div>{content}</div>
        : <details key={label}><summary>{label} ・ 個別 {source.rate}</summary>{content}</details>;
    })}
    {!!again.notes.length && <details><summary>再行動の計算条件</summary>
      {again.notes.map((note, i) => <p key={i}>{note}</p>)}
    </details>}
  </div>;
}

function relatedSkills(skill: MenuSkill, description: string, menu: Menu, preview: PreviewMember | null) {
  const related = new Map<number, { name: string; reason: string }>();
  const names = new Set(Array.from(description.matchAll(/「([^」]+)」/g), match => match[1]));
  for (const job of menu.jobs) {
    for (const item of [...job.skills ?? [], ...job.unique_skills ?? [], ...job.master_skills ?? []]) {
      if (names.has(labelOf(item))) related.set(item.id, { name: labelOf(item), reason: "効果文" });
    }
  }
  for (const count of Object.values(preview?.counts_area ?? {})) {
    if (!count.name || !count.related_skills?.some(item => item.skill_id === skill.id)) continue;
    for (const item of count.related_skills) {
      if (item.skill_id !== undefined && item.name && !related.has(item.skill_id)) {
        related.set(item.skill_id, { name: item.name, reason: count.name });
      }
    }
  }
  related.delete(skill.id);
  return [...related];
}

export function SkillDetail({ skill, menu, origin, selected, pinned, onPin, strike, preview }: Props) {
  const guide = useGuide();
  if (!skill) return <div className="skillDetail"><strong>スキル詳細</strong><p>スキルを選択してください。</p></div>;
  const { Icon, color, background } = skillIcon(skill);
  const lines = guide.skills[skill.id] ?? [];
  const description = lines.find(line => line.startsWith("効果："))?.slice(3) ?? "";
  const related = relatedSkills(skill, description, menu, preview);
  const off = preview?.skills_off?.some(item => item.id === skill.id);
  return <div className="skillDetail" data-testid="skill-detail">
    <div className="sdRow">
      <strong>スキル詳細</strong>
      <button type="button" className="sdPin" onClick={onPin} aria-pressed={pinned}>
        {pinned ? <PinOff size={15} /> : <Pin size={15} />}{pinned ? "固定解除" : "固定"}
      </button>
    </div>
    <div className="sdTitle">
      <span style={{ color, background }}><Icon size={27} strokeWidth={1.7} /></span>
      <div><strong>{labelOf(skill)}</strong>
        <div>{origin}{skill.level != null && "　Lv." + skill.level}</div>
      </div>
    </div>
    <div className="sdMeta">
      <span className="sdBadge" data-kind={skill.kind}>{skillTypeLabel(skill)}</span>
      {selected && <span className="sdBadge"><Check size={13} />選択中</span>}
      {off && <span>OFF</span>}
      <span>ID {skill.id}</span>
    </div>
    <div className="sdSection">
      <strong>効果</strong>
      {description && <p><Gloss text={description} exclude={labelOf(skill)} /></p>}
      {lines.filter(line => !line.startsWith("効果：")).map((line, i) =>
        <div className="sdLine" key={i}>{line.replace(/^発動率：/, "基礎発動率：")}</div>)}
      {!lines.length && <p>説明がありません。</p>}
    </div>
    {strike?.hit.again && <AgainDetail key={skill.id} again={strike.hit.again} id={skill.id} attack={strike.skill} />}
    {!!related.length && <div className="sdSection">
      <strong>関連スキル</strong>
      {related.map(([id, item]) => <div className="sdRelated" key={id}>
        <Link2 size={15} /><span><SkillGuide id={id} name={item.name} /></span><small>{item.reason}</small>
      </div>)}
    </div>}
  </div>;
}
