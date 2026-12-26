import type { CountEntryView, CountLine } from "../lib/counts.ts";
import { verbatim } from "./verbatim.ts";

export function CountLabel({ entry }: { entry: CountEntryView }) {
  return entry.hasName ? <>{verbatim(entry.name)}</> : <small>{entry.key}</small>;
}

function RecordTable({ testId, rowId, rows }: { testId: string; rowId: string; rows: CountLine[] }) {
  if (!rows.length) return <p className="empty" data-testid={`${testId}-empty`}>なし</p>;
  return (
    <table className="breakdownTable" data-testid={testId}>
      <thead>
        <tr>
          <th>出所</th><th>スキル ID</th><th>値</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) =>
          row.record ? (
            <tr data-testid={`${rowId}-${index}`} key={index}>
              <td data-testid={`${rowId}-${index}-source`}>{verbatim(row.fields.source)}</td>
              <td data-testid={`${rowId}-${index}-skill-id`}>{verbatim(row.fields.skill_id)}</td>
              <td data-testid={`${rowId}-${index}-value`}>{verbatim(row.fields.value)}</td>
            </tr>
          ) : (
            <tr data-testid={`${rowId}-${index}`} key={index}>
              <td colSpan={3}>{verbatim(row.raw)}</td>
            </tr>
          )
        )}
      </tbody>
    </table>
  );
}

function RelatedList({ rows }: { rows: CountLine[] }) {
  if (!rows.length) return <p className="empty" data-testid="count-dialog-related-empty">なし</p>;
  return (
    <ul className="ledgerList" data-testid="count-dialog-related">
      {rows.map((row, index) => (
        <li data-testid={`count-dialog-related-${index}`} key={index}>
          {row.record ? (
            <>
              {verbatim(row.fields.name)}
              {row.fields.skill_id !== undefined && <small>（スキル ID {verbatim(row.fields.skill_id)}）</small>}
            </>
          ) : (
            verbatim(row.raw)
          )}
        </li>
      ))}
    </ul>
  );
}

export function CountDialog({ entry, onClose }: { entry: CountEntryView; onClose: () => void }) {
  return (
    <div className="modalBackdrop" onClick={onClose}>
      <dialog className="sourceDialog" open onClick={(event) => event.stopPropagation()} data-testid="count-dialog" data-count-key={entry.key}>
        <div className="dialogHeader">
          <div>
            <h3 data-testid="count-dialog-name">
              <CountLabel entry={entry} />
            </h3>
            <strong data-testid="count-dialog-display">{verbatim(entry.display)}</strong>
          </div>
          <button className="smallButton" type="button" onClick={onClose} data-testid="count-dialog-close">
            閉じる
          </button>
        </div>
        {!entry.record && <p className="railNote">{verbatim(entry.raw)}</p>}
        <div className="formulaGrid">
          {entry.fields.filter(([key]) => key === "max" || key === "preemptive").map(([key, value]) => (
            <span key={key} data-testid={`count-dialog-field-${key}`}>
              <small>{key === "max" ? "最大値" : "先制"}</small>
              <strong>{verbatim(value)}</strong>
            </span>
          ))}
        </div>
        <section className="sourceSection">
          <h4>最大値</h4>
          <RecordTable testId="count-dialog-max-rows" rowId="count-dialog-max-row" rows={entry.maxRows} />
        </section>
        <section className="sourceSection">
          <h4>先制</h4>
          <RecordTable testId="count-dialog-preemptive-rows" rowId="count-dialog-preemptive-row" rows={entry.preemptiveRows} />
        </section>
        <section className="sourceSection">
          <h4>関連スキル</h4>
          {entry.relatedOrderUnknown && (
            <p className="railNote" data-testid="count-dialog-related-order">
              並び順はゲームと同じとは限りません。
            </p>
          )}
          <RelatedList rows={entry.relatedSkills} />
        </section>
      </dialog>
    </div>
  );
}
