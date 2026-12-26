import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Pin, X } from "lucide-react";
import type { CountEntryView, CountLine } from "../lib/counts.ts";
import { calculationSteps } from "../lib/statSheet.ts";
import { averageSteps, damageRange, damageSteps, expectation, type DamageBranch, type PowerAddition, type SheetHit } from "../lib/strike.ts";
import type { BreakdownEntry, StatRow } from "../lib/types.ts";
import { verbatim } from "./verbatim.ts";
import "./statHint.css";
import { attackElements } from "../lib/strike.ts";

export function AttackElements({ strike }: { strike: SheetHit }) {
  return attackElements(strike).map(name =>
    <span className="attackElement" key={name} data-element={name}>{name}属性</span>);
}

export type HintTarget = { stat: StatRow; display: string } | { count: CountEntryView } |
  { strike: SheetHit; metric?: DamageBranch | "power" } | { strike: SheetHit; addition: PowerAddition };
export type Hint = { target: HintTarget; anchor: HTMLElement; pinned: boolean };

function countSources(lines: CountLine[], stage: string): BreakdownEntry[] {
  return lines.map(line => line.record
    ? { stage, source: verbatim(line.fields.source), value: line.fields.value }
    : { stage, value: line.raw });
}

function Sources({ rows }: { rows: BreakdownEntry[] }) {
  if (!rows.length) return <p>内訳なし</p>;
  return (
    <table>
      <thead><tr><th>出所</th><th>区分</th><th>値</th></tr></thead>
      <tbody>{rows.map((row, i) => {
        const source = row.source || row.name;
        const note = typeof row.detail === "string" ? row.detail : "";
        return (
          <tr key={i}>
            <td>{source || "—"}
              {row.name && row.name !== source && row.name !== row.stage && <small>{row.name}</small>}
              {note && <small>{note}</small>}
            </td>
            <td>{row.stage}</td>
            <td>{verbatim(row.value)}{row.stage?.endsWith("%") && "%"}</td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

export function StatHint({ hint, onClose, onDetails }: {
  hint: Hint; onClose: () => void; onDetails: () => void;
}) {
  const { target, anchor, pinned } = hint;
  const ref = useRef<HTMLDivElement>(null);
  const stat = "stat" in target ? target.stat : null;
  const count = "count" in target ? target.count : null;
  const cap = stat?.cap as { breakdown?: BreakdownEntry[] } | null;
  const rows = count
    ? [...countSources(count.maxRows, "最大値"), ...countSources(count.preemptiveRows, "先制")]
    : [...stat?.breakdown ?? [], ...cap?.breakdown ?? []];
  const strike = "strike" in target ? target.strike : null;
  const addition = "addition" in target ? target.addition : null;
  const name = addition ? addition.element + "威力 · 加算合計" : count ? verbatim(count.name ?? count.key) : strike ? strike.skill : stat?.name;
  const metric = "metric" in target && target.metric;
  const branch = metric === "power" ? "normal" : metric;
  const steps = addition ? addition.steps : stat ? calculationSteps(stat) : strike ? (branch ? damageSteps(strike, branch) : averageSteps(strike)) : [];

  useLayoutEffect(() => {
    const box = ref.current!;
    const initial = anchor.getBoundingClientRect();
    function place() {
      const rect = pinned ? initial : anchor.getBoundingClientRect();
      const gap = 8;
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      const right = rect.right + gap;
      const left = rect.left - gap - box.offsetWidth;
      const beside = right + box.offsetWidth <= width - gap || left >= gap;
      const above = rect.top - 2 * gap;
      const below = height - rect.bottom - 2 * gap;
      const available = beside ? height - 2 * gap : Math.max(above, below);
      box.style.maxHeight = Math.min(480, Math.max(0, available), height - 2 * gap) + "px";
      const x = beside ? (right + box.offsetWidth <= width - gap ? right : left) : rect.left;
      const y = beside ? rect.top : below >= box.offsetHeight || below >= above
        ? rect.bottom + gap : rect.top - gap - box.offsetHeight;
      box.style.left = Math.max(gap, Math.min(x, width - gap - box.offsetWidth)) + "px";
      box.style.top = Math.max(gap, Math.min(y, height - gap - box.offsetHeight)) + "px";
      box.style.visibility = !pinned && (rect.bottom <= 0 || rect.top >= height) ? "hidden" : "visible";
    }
    place();
    if (pinned) box.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    if (!pinned) window.addEventListener("scroll", place, true);
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, pinned]);

  return createPortal(
    <div ref={ref} className="statHint" id="stat-hint" data-testid="stat-hint" data-pinned={pinned}
      role={pinned ? "dialog" : "tooltip"} aria-label={pinned ? `${name} の内訳` : undefined}
      tabIndex={pinned ? -1 : undefined}>
      <header>
        {pinned && <Pin size={14} aria-hidden />}
        <b>{name}{strike && !addition && <AttackElements strike={strike} />}{branch && (branch === "normal" ? " · 通常" : " · 致命打")}</b>
        <strong>{addition ? addition.display : branch && strike ? damageRange(strike.hit[branch]) : count ? verbatim(count.display) : strike?.hit.average_hit
          ? expectation(strike.hit.average_hit.weighted) : "stat" in target ? target.display : null}</strong>
        {pinned && <button type="button" aria-label="固定を解除" data-testid="stat-hint-close" onClick={onClose}><X size={16} /></button>}
      </header>
      <div className="hintBody" tabIndex={pinned ? 0 : undefined}>
        {steps.length > 0 && <dl>{steps.map(([label, value], index) =>
          <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        {addition && strike ? <p>{strike.skill} · 通常ヒット時の威力と表示威力の差です。</p>
          : branch && strike ? <p>対 {strike.enemy} · 初撃が命中した場合。途中の値は小数第4位までの概算です。</p>
          : strike ? <p>対 {strike.enemy} · 初撃が命中した場合の平均値です。通常・致命打ともに64点で推定し、ミス・連撃・毒を含みません。</p>
          : <Sources rows={rows} />}
      </div>
      <footer>
        {pinned ? <>
          <span>固定中 · Esc で閉じる</span>
          {!strike && <button type="button" data-testid="stat-hint-details" onClick={onDetails}>すべての項目を見る</button>}
        </> : <span>クリックで固定{!strike && ` · 内訳 ${rows.length} 件`}</span>}
      </footer>
    </div>,
    document.body,
  );
}
