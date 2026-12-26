import type { BreakdownEntry, StatRow } from "../lib/types.ts";
import { verbatim } from "./verbatim.ts";
import { calculationSteps } from "../lib/statSheet.ts";

function BreakdownTable({ testId, rows }: { testId: string; rows: BreakdownEntry[] }) {
  if (!rows.length) return <p className="empty" data-testid={`${testId}-empty`}>内訳はありません。</p>;
  return (
    <table className="breakdownTable" data-testid={testId}>
      <thead>
        <tr>
          <th>区分</th>
          <th>出所</th>
          <th>名前</th>
          <th>値</th>
          <th>補足</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          return (
            <tr data-testid={`${testId}-${index}`} key={index}>
              <td>{verbatim(row.stage)}</td>
              <td>{verbatim(row.source)}</td>
              <td>{verbatim(row.name)}</td>
              <td data-testid={`${testId}-${index}-value`}>{verbatim(row.value)}</td>
              <td>{typeof row.detail === "string" ? row.detail : ""}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function capOf(stat: StatRow): Record<string, unknown> | null {
  const cap = stat.cap;
  return typeof cap === "object" && cap !== null && !Array.isArray(cap) ? (cap as Record<string, unknown>) : null;
}

export function StatDialog({ stat, onClose }: { stat: StatRow; onClose: () => void }) {
  const fields = calculationSteps(stat);
  const cap = capOf(stat);
  const capRows = cap && Array.isArray(cap.breakdown) ? (cap.breakdown as BreakdownEntry[]) : [];
  return (
    <div className="modalBackdrop" onClick={onClose}>
      <dialog className="sourceDialog" open onClick={(event) => event.stopPropagation()} data-testid="stat-dialog" data-ability-id={stat.ability_id}>
        <div className="dialogHeader">
          <div>
            <h3>{stat.name}</h3>
            <strong data-testid="stat-dialog-display">{stat.display}</strong>
            {stat.bracket !== null && stat.bracket !== undefined && <small> {stat.bracket}</small>}
          </div>
          <button className="smallButton" type="button" onClick={onClose} data-testid="stat-dialog-close">
            閉じる
          </button>
        </div>
        <div className="formulaGrid">
          {fields.map(([key, value]) => (
            <span key={key} data-testid={`stat-dialog-field-${key}`}>
              <small>{key}</small>
              <strong>{verbatim(value)}</strong>
            </span>
          ))}
        </div>
        <section className="sourceSection">
          <h4>内訳</h4>
          <BreakdownTable testId="stat-dialog-breakdown" rows={stat.breakdown ?? []} />
        </section>
        {cap && (
          <section className="sourceSection">
            <h4>上限の内訳</h4>
            <BreakdownTable testId="stat-dialog-cap-breakdown" rows={capRows} />
          </section>
        )}
      </dialog>
    </div>
  );
}
