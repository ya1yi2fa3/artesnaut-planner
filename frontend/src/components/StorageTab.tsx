import { useRef, useState } from "react";
import { BuildImport } from "./BuildImport.tsx";
import type { Team } from "../lib/types.ts";

export type StorageActions = {
  exportString: () => Promise<string | null>;
  importBuild: (candidate: Team, source: Team) => Promise<void>;
  importString: (value: string) => Promise<void>;
};

export function StorageTab({ actions, busy, team }: { actions: StorageActions; busy: boolean; team: Team }) {
  const [input, setInput] = useState("");
  const [snapshot, setSnapshot] = useState<{ team: Team; text: string }>();
  const [copyStatus, setCopyStatus] = useState("");
  const output = useRef<HTMLTextAreaElement>(null);
  const value = snapshot?.team === team ? snapshot.text : "";

  async function create() {
    const text = await actions.exportString();
    setCopyStatus("");
    if (text) setSnapshot({ team, text });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus("コピーしました。");
    } catch {
      output.current?.focus();
      output.current?.select();
      setCopyStatus("選択した文字列を手動でコピーしてください。");
    }
  }

  return <div className="tabSurface" data-testid="tab-panel-storage">
    <BuildImport team={team} busy={busy} onApply={actions.importBuild} />
    <section className="subPanel">
      <h3>編成を書き出す</h3>
      <p>下書きの保存先はこのブラウザだけです。別の端末で使う場合は、文字列を作成して保管してください。</p>
      <p className="railNote">文字列には全員の名前や読み込んだ追加データも含まれます。共有前に内容をご確認ください。</p>
      <div className="buttonRow">
        <button type="button" data-testid="export" disabled={busy} onClick={create}>共有用の文字列を作成</button>
        {value && <button type="button" onClick={copy}>コピー</button>}
        {value && <span role="status">{copyStatus}</span>}
      </div>
      {value && <textarea readOnly data-testid="export-string" ref={output} aria-label="書き出した文字列" rows={5} value={value} onFocus={e => e.target.select()} />}
    </section>
    <section className="subPanel">
      <h3>編成を読み込む</h3>
      <p>このツールで書き出した v2 文字列を貼り付けてください。読み込むと現在の編成が置き換わります。</p>
      <textarea aria-label="読み込む文字列" data-testid="import-string" rows={5} spellCheck={false} autoCapitalize="off"
        value={input} onChange={e => setInput(e.target.value)} />
      <button type="button" data-testid="import" disabled={busy || !input.trim()}
        onClick={() => { if (window.confirm("現在の編成を置き換えますか？")) void actions.importString(input); }}>読み込む</button>
    </section>
  </div>;
}
