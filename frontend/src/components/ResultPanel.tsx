import { postJson, type FetchLike } from "../lib/http.ts";
import type { ReactNode } from "react";
import { statChanges } from "../lib/statChanges.ts";
import { MAX_MEMBERS, type RosterAction } from "../lib/roster.ts";
import { useEffect, useState } from "react";
import type { Preview, PreviewMember, StatRow, Team } from "../lib/types.ts";
import { readCountsArea } from "../lib/counts.ts";
import type { CountsAreaView } from "../lib/counts.ts";
import { CountDialog, CountLabel } from "./CountDialog.tsx";
import { StatDialog } from "./StatDialog.tsx";
import { verbatim } from "./verbatim.ts";

export type PreviewState = {
  previous?: Preview | null;
  result: Preview | null;
  status: "idle" | "pending" | "settled" | "error";
  error: string | null;
  token: number;
  team: Team | null;
};

const STATUS_LABELS: Record<PreviewState["status"], string> = {
  idle: "未計算",
  pending: "計算中…",
  settled: "最新",
  error: "エラー"
};

function StatLine({ stat, onOpen }: { stat: StatRow; onOpen: (stat: StatRow) => void }) {
  const id = stat.ability_id;
  return (
    <button type="button" className="statRow" data-testid={`stat-row-${id}`} data-ability-id={id} data-listed={String(stat.listed ?? "")} onClick={() => onOpen(stat)}>
      <span className="statName" data-testid={`stat-name-${id}`}>{stat.name}</span>
      <span className="statValue">
        <strong data-testid={`stat-display-${id}`}>{stat.display}</strong>
        {stat.bracket !== null && stat.bracket !== undefined && <small data-testid={`stat-bracket-${id}`}>{stat.bracket}</small>}
        {(stat.suffixes ?? []).length > 0 && <small data-testid={`stat-suffixes-${id}`}>{(stat.suffixes ?? []).join("")}</small>}
      </span>
    </button>
  );
}

function StatList({ testId, stats, onOpen }: { testId: string; stats: StatRow[]; onOpen: (stat: StatRow) => void }) {
  return (
    <div className="statTable" data-testid={testId}>
      {stats.map((stat) => (
        <StatLine stat={stat} onOpen={onOpen} key={stat.ability_id} />
      ))}
      {!stats.length && <p className="empty">なし</p>}
    </div>
  );
}

function CountArea({ area, onOpen }: { area: CountsAreaView; onOpen: (key: string) => void }) {
  return (
    <section className="railSection" data-testid="count-area">
      <h3>カウント</h3>
      <div className="statTable">
        {area.entries.map((entry) => (
          <button type="button" className="statRow" data-testid={`count-row-${entry.key}`} data-count-key={entry.key} onClick={() => onOpen(entry.key)} key={entry.key}>
            <span className="statName" data-testid={`count-name-${entry.key}`}>
              <CountLabel entry={entry} />
            </span>
            <span className="statValue">
              <strong data-testid={`count-display-${entry.key}`}>{verbatim(entry.display)}</strong>
            </span>
          </button>
        ))}
        {area.malformed && <p className="railNote">{verbatim(area.raw)}</p>}
        {!area.entries.length && !area.malformed && <p className="empty">なし</p>}
      </div>
    </section>
  );
}

export function ResultPanel({ children, summon, mode, team, preview, viewIndex, updateRoster, busy }: {
  children?: ReactNode;
  summon?: { member: PreviewMember | null; error: string | null };
  mode: "card" | "stats" | "rail" | "skills";
  team: Team | null;
  preview: PreviewState;
  viewIndex: number;
  updateRoster: (action: RosterAction) => void;
  busy: boolean;
}) {
  const folded = mode === "skills" || mode === "stats";
  const compact = mode !== "rail";
  const result = compact && (preview.status === "error" || preview.result?.game_version !== team?.game_version) ? null : preview.result;
  const members = team?.members ?? [];
  const member = summon ? summon.member : result?.members[viewIndex] ?? null;
  const status = summon ? (summon.error ? "error" : summon.member ? "settled" : "pending") : preview.status;
  const memberName = (index: number) => verbatim(members[index]?.name ?? (preview.team === team ? result?.members[index]?.name : undefined));
  const stats = member?.stats ?? [];
  const changes = !summon && preview.status === "settled" && preview.team === team ? statChanges(preview.previous?.members[viewIndex]?.stats, stats) : [];
  const roster = (
    <>
      <div className="railHeader">
        <h2 data-testid="result-member-name">{summon && "召喚者 · "}{memberName(viewIndex) || "—"}</h2>
        <span className={`statusPill status-${status}`} data-testid="preview-status">
          {STATUS_LABELS[status]}
        </span>
      </div>
      <div aria-live="polite" className="deltaBox">
        {changes.length > 0 && <><strong>直前からの変化 · {changes.length}</strong>
          {changes.map(({id, name, before, after, diff}) =>
            <div key={id}><span>{name}</span><span>{before} → {after}</span>
              <b className={diff === null ? "" : diff > 0 ? "rise" : "fall"}>{diff === null ? "" : diff > 0 ? "↑ +" + diff : "↓ " + diff}</b>
            </div>)}</>}
      </div>
      <p className="railNote" data-testid="team-members-line">
        チームのメンバー: {members.length} 人
      </p>
      {members.length > MAX_MEMBERS && (
        <p className="warning">全員を保持しています。追加・複製は {MAX_MEMBERS} 人までです。</p>
      )}
      {members.length > 0 && (
        <div className="buttonRow" role="group" aria-label="メンバー編成">
          <button type="button" disabled={busy || members.length >= MAX_MEMBERS} onClick={() => updateRoster("add")}>追加</button>
          <button type="button" disabled={busy || members.length >= MAX_MEMBERS} onClick={() => updateRoster("duplicate")}>複製</button>
          <button type="button" disabled={busy || viewIndex === 0} onClick={() => updateRoster("forward")}>前へ</button>
          <button type="button" disabled={busy || viewIndex === members.length - 1} onClick={() => updateRoster("back")}>後へ</button>
          <button type="button" disabled={busy || members.length === 1} onClick={() => updateRoster("remove")}>削除</button>
        </div>
      )}
    </>
  );
  const details = (
    <>
      {mode !== "card" && member?.preview_counts && (
        <p className="railNote" data-testid="applied-counts">
          試算中 · {Object.entries(member.preview_counts).map(([key, value]) => `${member.counts_area?.[key]?.name ?? key} ${value}`).join(" / ")}
        </p>
      )}
      {!member && preview.status === "idle" && <p className="empty">プレビューはまだありません。</p>}
      {member && (
        <>
          {!compact && <CharacterStats key={viewIndex} member={member} />}
          {!!member.notes?.length && <section className="railSection">
            <h3>試算の注意点</h3>
            <ul className="ledgerList">{member.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
          </section>}
        </>
      )}
    </>
  );
  return (
    <aside className="resultPanel" data-testid="result-panel" data-preview-state={status} data-preview-token={preview.token}>
      {!folded && roster}
      {preview.error && (
        <p className="warning" data-testid="preview-error">
          {preview.error}
          {result ? "（下は前回の計算結果です）" : ""}
        </p>
      )}
      {children}
      {folded ? (
        <details className="plannerRoster">
          <summary>メンバー編成・計算詳細 · {STATUS_LABELS[status]}</summary>
          {roster}
          {details}
        </details>
      ) : details}
    </aside>
  );
}

function CharacterStats({ member }: { member: PreviewMember }) {
  const [opened, setOpened] = useState<number | null>(null);
  const [openedCount, setOpenedCount] = useState<string | null>(null);
  const stats = member.stats ?? [];
  const basic = stats.filter((stat) => stat.kind === "basic");
  const listed = stats.filter((stat) => stat.kind !== "basic" && stat.listed === true);
  const rest = stats.filter((stat) => stat.kind !== "basic" && stat.listed !== true);
  const openedStat = opened === null ? null : stats.find((stat) => stat.ability_id === opened) ?? null;
  const countsArea = readCountsArea(member.counts_area);
  const openedCountEntry = openedCount === null ? null : countsArea?.entries.find((entry) => entry.key === openedCount) ?? null;
  const openStat = (stat: StatRow) => {
    setOpenedCount(null);
    setOpened(stat.ability_id);
  };
  const openCount = (key: string) => {
    setOpened(null);
    setOpenedCount(key);
  };
  return (
    <>
      <section className="railSection">
        <h3>能力値</h3>
        <StatList testId="stats-basic" stats={basic} onOpen={openStat} />
      </section>
      <section className="railSection">
        <h3>一覧</h3>
        <StatList testId="stats-listed" stats={listed} onOpen={openStat} />
      </section>
      <details className="railSection" data-testid="stats-unlisted-section">
        <summary data-testid="stats-unlisted-toggle">一覧にない能力値（{rest.length}）</summary>
        <StatList testId="stats-unlisted" stats={rest} onOpen={openStat} />
      </details>
      {countsArea && <CountArea area={countsArea} onOpen={openCount} />}
      {openedStat && <StatDialog stat={openedStat} onClose={() => setOpened(null)} />}
      {openedCountEntry && <CountDialog entry={openedCountEntry} onClose={() => setOpenedCount(null)} />}
    </>
  );
}

export function EquipmentDelta({ team, index, member, fetchFn }: {
  team: Team;
  index: number;
  member: PreviewMember;
  fetchFn: FetchLike;
}) {
  const [answer, setAnswer] = useState<{ team: Team; index: number; data?: PreviewMember }>();
  const equipped = !!member.items?.length;
  useEffect(() => {
    if (!equipped) return;
    let active = true;
    const members = team.members.map((owner, i) => i === index ? { ...owner, equipment: {} } : owner);
    postJson<Preview>(fetchFn, "/api/v2/cards/preview", "空装時の計算", { ...team, members }).then(reply => {
      if (active) setAnswer({ team, index, data: reply.ok ? reply.data.members[index] : undefined });
    });
    return () => { active = false; };
  }, [team, index, equipped, fetchFn]);
  const current = answer?.team === team && answer.index === index ? answer : null;
  const stats = member.stats ?? [];
  const changes = statChanges(current?.data?.stats, stats);
  return (
    <section className="equipmentDelta" data-testid="equipment-delta">
      <div className="railHeader"><h3>装備による変化</h3><small>空装比</small></div>
      {!equipped ? <p className="railNote">装備なし</p> : !current || !current.data ?
        <p className="railNote">{current ? "空装時の計算に失敗しました。" : "計算中…"}</p> :
        stats.filter(row => row.kind === "basic").map(row => {
          const change = changes.find(item => item.id === row.ability_id);
          const diff = change ? change.diff : 0;
          return <div className="deltaStat" key={row.ability_id}>
            <span>{row.name}</span><strong>{row.display}</strong>
            <span className={diff && diff > 0 ? "rise" : diff ? "fall" : ""}>
              {diff == null ? "—" : (diff > 0 ? "+" : "") + diff.toLocaleString("ja-JP")}
            </span>
          </div>;
        })}
    </section>
  );
}
