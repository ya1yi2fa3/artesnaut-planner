import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { hasRef, toggleRef } from "../lib/team.ts";
import { decodeChoice, encodeChoice, numberText, parseNumberText } from "../lib/select.ts";

type Commit = (text: string) => void;

export function useLatest<T>(initial: T): [T, (value: T) => void, () => T] {
  const [value, setValue] = useState<T>(initial);
  const ref = useRef<T>(initial);
  const set = (next: T) => {
    ref.current = next;
    setValue(next);
  };
  return [value, set, () => ref.current];
}

function useNativeText<T extends HTMLInputElement | HTMLTextAreaElement>(value: string, onCommit: Commit, live: boolean) {
  const ref = useRef<T>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const handler = () => commit.current(element.value);
    element.addEventListener("change", handler);
    if (live) element.addEventListener("input", handler);
    return () => {
      element.removeEventListener("change", handler);
      element.removeEventListener("input", handler);
    };
  }, [live]);
  useEffect(() => {
    const element = ref.current;
    if (element && element.value !== value) element.value = value;
  }, [value]);
  return ref;
}

export function TextField({ testId, value, onCommit, live = true, placeholder, className }: {
  testId: string;
  value: string;
  onCommit: Commit;
  live?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const ref = useNativeText<HTMLInputElement>(value, onCommit, live);
  return <input ref={ref} className={className} defaultValue={value} placeholder={placeholder} data-testid={testId} />;
}

export function TextArea({ testId, value, onCommit, readOnly = false, placeholder }: {
  testId: string;
  value: string;
  onCommit: Commit;
  readOnly?: boolean;
  placeholder?: string;
}) {
  const ref = useNativeText<HTMLTextAreaElement>(value, onCommit, true);
  return <textarea ref={ref} defaultValue={value} readOnly={readOnly} placeholder={placeholder} data-testid={testId} />;
}

export function NumberField({ testId, value, integer, limit, onCommit, placeholder }: {
  testId: string;
  value: unknown;
  integer: boolean;
  limit: number | null;
  onCommit: (value: number | null) => void;
  placeholder?: string;
}) {
  const [invalid, setInvalid] = useState(false);
  const shown = numberText(value);
  const ref = useNativeText<HTMLInputElement>(
    shown,
    (text) => {
      const parsed = parseNumberText(text, integer, limit);
      setInvalid(!parsed.ok);
      if (parsed.ok) onCommit(parsed.value);
    },
    false
  );
  return (
    <input
      ref={ref}
      inputMode={integer ? "numeric" : "decimal"}
      className={invalid ? "invalidInput" : undefined}
      defaultValue={shown}
      placeholder={placeholder}
      data-testid={testId}
      data-invalid={invalid ? "true" : "false"}
      title={invalid ? `${integer ? "整数" : "数値"}を入力してください${limit === null ? "" : `（絶対値 ${limit} まで）`}` : undefined}
    />
  );
}

export type Choice = { value: unknown; label: string; disabled?: boolean };

export function ChoiceSelect({ testId, value, choices, noneLabel, onChange, className }: {
  testId: string;
  value: unknown;
  choices: Choice[];
  noneLabel: string | null;
  onChange: (value: unknown) => void;
  className?: string;
}) {
  const current = encodeChoice(value);
  const known = current === "" || choices.some((choice) => encodeChoice(choice.value) === current);
  return (
    <select className={className} value={current} data-testid={testId} onChange={(event) => {
        const next = decodeChoice(event.target.value);
        if (next === null && noneLabel === null) return;
        onChange(next);
      }}>
      {(noneLabel !== null || current === "") && <option value="">{noneLabel ?? "未設定"}</option>}
      {!known && <option value={current}>{typeof value === "string" ? `（名前で指定: ${value}）` : `（メニューにない値: ${current}）`}</option>}
      {choices.map((choice) => (
        <option value={encodeChoice(choice.value)} disabled={choice.disabled} key={encodeChoice(choice.value)}>
          {choice.label}
        </option>
      ))}
    </select>
  );
}

export function Check({ testId, checked, label, disabled, onChange }: {
  testId: string;
  checked: boolean;
  label: ReactNode;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="checkField">
      <input type="checkbox" checked={checked} disabled={disabled} data-testid={testId} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function RawValues({ testIdPrefix, values, isKnown, labelOf, onRemove }: {
  testIdPrefix: string;
  values: unknown[];
  isKnown: (value: unknown) => boolean;
  labelOf?: (value: unknown) => string;
  onRemove: (index: number) => void;
}) {
  const extras = values.map((value, index) => ({ value, index })).filter((entry) => !isKnown(entry.value));
  if (!extras.length) return null;
  return (
    <div className="chipLine rawValues">
      {extras.map(({ value, index }) => (
        <span className="dataChip" data-testid={`${testIdPrefix}-raw-${index}`} key={index}>
          {labelOf ? labelOf(value) : encodeChoice(value)}
          <button className="removeBtn" type="button" data-testid={`${testIdPrefix}-raw-${index}-remove`} onClick={() => onRemove(index)} title="外す">
            ✕
          </button>
        </span>
      ))}
    </div>
  );
}

export function CheckList({ testIdPrefix, values, choices, onChange, labelOfRaw }: {
  testIdPrefix: string;
  values: unknown[];
  choices: Choice[];
  onChange: (change: (values: unknown[]) => unknown[]) => void;
  labelOfRaw?: (value: unknown) => string;
}) {
  return (
    <div className="checkList" data-testid={testIdPrefix}>
      {choices.map((choice) => (
        <Check
          testId={`${testIdPrefix}-${String(choice.value)}`}
          checked={hasRef(values, choice.value)}
          label={choice.label}
          onChange={(checked) => onChange((current) => toggleRef(current, choice.value, checked))}
          key={encodeChoice(choice.value)}
        />
      ))}
      <RawValues
        testIdPrefix={testIdPrefix}
        values={values}
        isKnown={(value) => choices.some((choice) => choice.value === value)}
        labelOf={labelOfRaw}
        onRemove={(index) => onChange((current) => current.filter((_, position) => position !== index))}
      />
    </div>
  );
}

export function rangeChoices(min: number | null | undefined, max: number | null | undefined): Choice[] | null {
  if (typeof min !== "number" || typeof max !== "number" || !Number.isInteger(min) || !Number.isInteger(max) || max < min) return null;
  const choices: Choice[] = [];
  for (let value = min; value <= max; value += 1) choices.push({ value, label: String(value) });
  return choices;
}
