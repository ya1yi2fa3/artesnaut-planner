import { useEffect, useState, type ReactNode, type MouseEvent, type FocusEvent } from "react";
import { ChevronsDownUp, ChevronsUpDown, Minus, Plus, Search, X } from "lucide-react";
import { readCountsArea } from "../lib/counts.ts";
import { elements, groupSheet, matchesStat } from "../lib/statSheet.ts";
import { criticalPercent, damageRange, expectation, powerFormula, powerMatrix, type SheetHit } from "../lib/strike.ts";
import type { PreviewMember, StatRow } from "../lib/types.ts";
import { CountDialog, CountLabel } from "./CountDialog.tsx";
import { StatDialog } from "./StatDialog.tsx";
import { AttackElements, StatHint, type Hint, type HintTarget } from "./StatHint.tsx";
import { verbatim } from "./verbatim.ts";
import "./stats.css";

type Group = ReturnType<typeof groupSheet>["offense"][number];

function targetKey(target: HintTarget) {
  if ("stat" in target) return "ability-" + target.stat.ability_id;
  if ("count" in target) return "count-" + target.count.key;
  if ("addition" in target) return "addition-" + target.addition.element;
  return target.metric ?? "average";
}

function percentage(value: unknown) {
  return typeof value === "number" ? value.toLocaleString("ja-JP", { maximumFractionDigits: 4 }) + "%" : "—";
}

function hasMultiplier(rows: StatRow[]) {
  return rows.some(({ p }) => typeof p === "number" && Number.isFinite(p) && p !== 0);
}

export function StatsTab({ member, strike }: { member: PreviewMember | null; strike: SheetHit | null }) {
  const [query, setQuery] = useState("");
  const [listedOnly, setListedOnly] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [hint, setHint] = useState<Hint | null>(null);
  const [detail, setDetail] = useState<HintTarget | null>(null);
  const stats = member?.stats ?? [];
  const visible = stats.filter(row => matchesStat(row, query, listedOnly));
  const sheet = groupSheet(visible);
  const counts = readCountsArea(member?.counts_area);
  const searching = !!query.trim();
  const countRows = counts?.entries.filter(entry => !searching ||
    [entry.key, entry.name, "カウント"].some(text => verbatim(text).includes(query.trim()))) ?? [];
  const showCounts = counts && (!searching || countRows.length > 0);
  const hit = !searching && strike?.hit;
  const powers = sheet.offense.find(group => group.id === "power")?.rows ?? [];
  const offense = hit ? sheet.offense.filter(group => group.id !== "power") : sheet.offense;
  const matrix = hit && strike ? powerMatrix(strike, powers, stats) : null;
  const showMultiplier = hasMultiplier(powers);
  const keys = Object.keys(sheet).filter(key => sheet[key as keyof typeof sheet].length ||
    (key === "utility" && showCounts) || (key === "offense" && hit));
  const allClosed = keys.length > 0 && keys.every(key => closed.has(key));

  useEffect(() => {
    setHint(current => current && "strike" in current.target && current.target.strike !== strike ? null : current);
  }, [strike]);

  useEffect(() => {
    if (!member) {
      setHint(null);
      setDetail(null);
    }
  }, [member]);

  function closeHint() {
    if (hint?.pinned) hint.anchor.focus({ preventScroll: true });
    setHint(null);
  }

  useEffect(() => {
    if (!hint && !detail) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (hint?.pinned) hint.anchor.focus({ preventScroll: true });
      setHint(null);
      setDetail(null);
    }
    function outside(event: PointerEvent) {
      if (hint?.pinned && event.target instanceof Node && !hint.anchor.contains(event.target) &&
        !document.getElementById("stat-hint")?.contains(event.target)) setHint(null);
    }
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", outside);
    };
  }, [hint, detail]);

  if (!member) return null;

  function inspect(target: HintTarget) {
    const selected = hint && targetKey(target) === targetKey(hint.target);
    function preview(anchor: HTMLElement) {
      if (!detail && !hint?.pinned) setHint({ target, anchor, pinned: false });
    }
    function leave() {
      setHint(current => current?.pinned ? current : null);
    }
    return {
      "aria-describedby": selected && !hint.pinned ? "stat-hint" : undefined,
      "aria-pressed": !!(selected && hint.pinned),
      "aria-haspopup": "dialog" as const,
      onMouseEnter: (e: MouseEvent<HTMLButtonElement>) => preview(e.currentTarget),
      onMouseLeave: leave,
      onFocus: (e: FocusEvent<HTMLButtonElement>) => {
        if (e.currentTarget.matches(":focus-visible")) preview(e.currentTarget);
      },
      onBlur: leave,
      onClick: (e: MouseEvent<HTMLButtonElement>) =>
        setHint(selected && hint.pinned ? null : { target, anchor: e.currentTarget, pinned: true })
    };
  }

  function toggle(ids: string[], collapse: boolean) {
    setHint(null);
    const next = new Set(closed);
    for (const id of ids) {
      if (collapse) next.add(id);
      else next.delete(id);
    }
    setClosed(next);
  }

  function block(id: string, title: string, children: ReactNode, summary: ReactNode = "", wide = false) {
    const open = !closed.has(id);
    return (
      <section key={id} className={wide ? "sheetBlock sheetWide" : "sheetBlock"} data-section={id} data-testid={`stats-${id}`}>
        <h4><button type="button" aria-expanded={open} onClick={() => toggle([id], open)}>
          {title}{summary && <small>{summary}</small>}
          {open ? <Minus size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
        </button></h4>
        {open && children}
      </section>
    );
  }

  function cell(row: StatRow, matrix?: { name: string; defense: boolean; showMultiplier: boolean }) {
    const id = row.ability_id;
    const cap = (row.cap as { value?: number } | null)?.value;
    const limited = typeof row.computed === "number" && typeof row.shown_value === "number" &&
      row.computed > row.shown_value && !row.invalid;
    const display = matrix && !matrix.defense && typeof row.shown_value === "number" && !row.invalid
      ? percentage(row.shown_value) : row.display;
    return (
      <button type="button" key={id} className={matrix ? "sheetStat matrixStat" : "sheetStat"}
        data-testid={`stat-row-${id}`} data-ability-id={id} data-listed={String(row.listed ?? "")}
        data-element={matrix?.name} aria-label={`${row.name} ${display} の内訳`} {...inspect({ stat: row, display })}>
        <span className="sheetLabel" data-testid={`stat-name-${id}`}>{matrix?.name ?? row.name}</span>
        {matrix ? <>
          {(matrix.defense || matrix.showMultiplier) && <span>{percentage(row.flat)}</span>}
          {matrix.showMultiplier && <span>{percentage(row.p)}</span>}
          {matrix.defense && <span>{percentage(cap)}</span>}
        </> : <small data-testid={`stat-bracket-${id}`}>{row.bracket ?? (cap != null ? "上限 " + cap : "")}</small>}
        <strong data-testid={`stat-display-${id}`} className={row.display === "--" ? "sheetEmpty" : limited ? "sheetCapped" : ""}>
          {display}
        </strong>
        {!!row.suffixes?.length && <small className="sheetSuffix" data-testid={`stat-suffixes-${id}`}>{row.suffixes.join("")}</small>}
      </button>
    );
  }

  function group({ id, title, rows }: Group) {
    if (id === "power" || id === "resistance") {
      const defense = id === "resistance";
      const showMultiplier = hasMultiplier(rows);
      return block(id, title, <div className="elementScroll">
        <div className="elementMatrix">
          <div className="matrixLabels">
            <b>属性</b>{defense ? <span>加算合計</span> : showMultiplier && <span>補正前威力</span>}
            {showMultiplier && <span>倍率補正</span>}
            {defense && <span>上限</span>}<b>{defense ? "耐性" : "表示威力"}</b>
          </div>
          {elements.map(([name, power, resist]) => {
            const ability = defense ? resist : power;
            const row = rows.find(r => r.ability_id === ability);
            return row ? cell(row, { name, defense, showMultiplier }) :
              <div key={name} className="matrixMissing"><b>{name}</b>{ability === null && <span>対象外</span>}</div>;
          })}
        </div>
      </div>, "", true);
    }
    const wide = ["ailments", "ailmentResistance", "recovery"].includes(id);
    const lead = rows.find(row => row.display !== "--");
    return block(id, title, <div className={wide ? "sheetStrip" : ""}>{rows.map(row => cell(row))}</div>,
      closed.has(id) && lead ? `${lead.name} ${lead.display}` : "", wide);
  }

  function section(id: string, label: string, groups: Group[], extra?: ReactNode) {
    if (!keys.includes(id)) return null;
    const open = !closed.has(id);
    return (
      <section className={`sheetSection ${id}`} data-testid={`sheet-${id}`}>
        <h3><button type="button" aria-expanded={open} onClick={() => toggle([id], open)}>
          {label}{open ? <Minus size={16} /> : <Plus size={16} />}
        </button></h3>
        {open && <div className="sheetGroups">{extra}{groups.map(group)}</div>}
      </section>
    );
  }

  function resetGroups() {
    setHint(null);
    setClosed(new Set());
  }

  return (
    <section className="statSheet" data-testid="character-stats" aria-label="能力値">
      <div className="sheetToolbar">
        <h2>能力値 <small aria-live="polite">{visible.length} / {stats.length}</small></h2>
        <label className="sheetSearch">
          <Search size={16} aria-hidden />
          <input aria-label="能力値を検索" data-testid="stats-search" placeholder="能力名・ID・効果の出所"
            value={query} onChange={e => { resetGroups(); setQuery(e.target.value); }} />
          {query && <button type="button" aria-label="検索をクリア" onClick={() => { resetGroups(); setQuery(""); }}><X size={16} /></button>}
        </label>
        <label className="sheetFilter"><input type="checkbox" checked={listedOnly} data-testid="stats-listed-only"
          onChange={e => { resetGroups(); setListedOnly(e.target.checked); }} />一覧のみ</label>
        <button type="button" className="sheetToggle" data-testid="stats-toggle-all" disabled={!keys.length}
          onClick={() => allClosed ? resetGroups() : toggle(keys, true)}>
          {allClosed ? <ChevronsUpDown size={15} /> : <ChevronsDownUp size={15} />}
          {allClosed ? "すべて展開" : "すべて折りたたむ"}
        </button>
      </div>
      {!keys.length && <p role="status" className="sheetMessage">該当する能力値がありません。</p>}
      <div className="sheetColumns">
        <div>
          {section("offense", "攻撃", offense, hit && strike && matrix && block("skill", "スキルダメージ・属性威力", <>
            <div className="elementScroll">
              <table className="hitMatrix" aria-label={strike.skill + "の初撃ダメージ内訳"}>
                <colgroup><col /><col />{matrix.columns.map(col =>
                  <col key={col.key} className={col.hit?.element ? "hitActive" : undefined} />)}</colgroup>
                <thead><tr><th scope="col">
                  <div className="powerLabels"><b>属性</b>{powers.length > 0 && <>
                    {showMultiplier && <><span>補正前威力</span><span>倍率補正</span></>}<b>表示威力</b>
                  </>}</div>
                </th><th scope="col">合計</th>
                  {matrix.columns.map(({ key, panel, hit: col }) => <th key={key} scope="col" aria-label={col?.label ?? key}>
                    {panel ? cell(panel, { name: key, defense: false, showMultiplier })
                      : col?.element ? <span className="attackElement" data-element={key}>{key}</span> : col?.label}
                  </th>)}
                </tr></thead>
                <tbody>
                  {matrix.hasDamage && <tr className="powerChange">
                    <th scope="row">加算合計</th><td />
                    {matrix.columns.map(({ key, hit: col, addition }) => <td key={key}>
                      {addition ? <button type="button" {...inspect({ strike, addition })}
                        aria-label={`${key}威力 加算合計 ${addition.display} の内訳`}>{addition.display}</button>
                        : col?.element ? "—" : null}
                    </td>)}
                  </tr>}
                  {matrix.hasDamage && ([
                    ["power", "攻撃時威力"], ["resistance", "相手の耐性"], ["weight", "属性係数"]
                  ] as const).map(([key, label]) => <tr key={key}>
                    <th scope="row">{label}</th><td />
                    {matrix.columns.map(col => <td key={col.key}>{col.hit?.element && col.hit[key]}</td>)}
                  </tr>)}
                  {(["normal", "critical"] as const).map(metric => {
                    const available = metric === "normal" || hit.crit_pct > 0;
                    const label = metric === "normal" ? "通常" : "致命打";
                    return <tr className="hitAmounts" key={metric}>
                      <th scope="row">{label}</th>
                      <td>{available && hit.damage_source
                        ? <button type="button" aria-label={label + " " + damageRange(hit[metric]) + " の内訳"}
                            {...inspect({ strike, metric })}>{damageRange(hit[metric])}</button>
                        : available ? damageRange(hit[metric]) : "—"}</td>
                      {matrix.columns.map(col => <td key={col.key}>{col.hit?.[metric]}</td>)}
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="sheetHit">
              <div><span>致命打率</span><strong>{criticalPercent(hit.crit_pct)}</strong></div>
              {hit.average_hit && <button type="button" data-testid="sheet-average" {...inspect({ strike })}>
                <span>命中時平均 · 1ヒット</span><strong>{expectation(hit.average_hit.weighted)}</strong>
              </button>}
              {hit.damage_source && <button type="button" className="sheetPower" {...inspect({ strike, metric: "power" })}>
                <span>通常 · 適用威力 {hit.damage_source.normal.power.toLocaleString("ja-JP", { maximumFractionDigits: 4 })}（防御補正後）</span>
                <strong>{powerFormula(hit.damage_source.normal)}</strong>
              </button>}
            </div>
          </>, <>{strike.skill}<AttackElements strike={strike} /> · 対 {strike.enemy}</>, true))}
          {section("defense", "防御・回復", sheet.defense)}
        </div>
        {section("utility", "行動・編成・探索", sheet.utility, showCounts && block("counts", "カウント",
          <div data-testid="count-area">
            {countRows.map(entry => (
              <button type="button" key={entry.key} className="sheetStat" {...inspect({ count: entry })}
                data-testid={`count-row-${entry.key}`} data-count-key={entry.key}>
                <span className="sheetLabel" data-testid={`count-name-${entry.key}`}><CountLabel entry={entry} /></span>
                <strong data-testid={`count-display-${entry.key}`}>{verbatim(entry.display)}</strong>
              </button>
            ))}
            {counts.malformed ? verbatim(counts.raw) : !countRows.length && "なし"}
          </div>))}
      </div>
      {hint && !detail && (!("strike" in hint.target) || hint.target.strike === strike) &&
        <StatHint hint={hint} onClose={closeHint} onDetails={() => { setDetail(hint.target); setHint(null); }} />}
      {detail && "stat" in detail && <StatDialog stat={detail.stat} onClose={() => setDetail(null)} />}
      {detail && "count" in detail && <CountDialog entry={detail.count} onClose={() => setDetail(null)} />}
    </section>
  );
}
