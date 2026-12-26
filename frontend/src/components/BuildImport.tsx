import { useEffect, useRef, useState } from "react";
import { previewBuild } from "../lib/bdImport.ts";
import type { Team } from "../lib/types.ts";
import "./buildImport.css";

type Server = Parameters<typeof previewBuild>[2];
type Preview = Awaited<ReturnType<typeof previewBuild>>;

export function BuildImport({ team, busy, onApply }: {
  team: Team;
  busy: boolean;
  onApply: (candidate: Team, source: Team) => Promise<void>;
}) {
  const [reference, setReference] = useState("");
  const [server, setServer] = useState<Server>("auto");
  const [level, setLevel] = useState("");
  const [result, setResult] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);

  function invalidate() {
    request.current?.abort();
    setLoading(false);
    setResult(null);
    setError("");
  }

  useEffect(() => {
    invalidate();
    return () => request.current?.abort();
  }, [team]);

  async function load() {
    invalidate();
    const value = level.trim();
    if (value && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 110)) {
      setError("レベルは 1～110 の整数で入力するか、自動の場合は空欄にしてください。");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const next = await previewBuild(String(team.game_version), reference.trim(), server,
        value ? Number(value) : undefined, controller.signal);
      if (!controller.signal.aborted) setResult(next);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "共有 BD を読み込めませんでした。");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function apply() {
    if (!result || !window.confirm("現在の編成全体をこの 1 人に置き換えますか？ 自動保存が有効な場合、下書きも更新されます。")) return;
    invalidate();
    setReference("");
    void onApply(result.team, team);
  }

  return <section className="subPanel buildImport">
    <div className="dataRowHead">
      <h3>共有 BD を取り込む</h3>
      <a data-testid="bd-wiki" href="https://artesnaut.com/wiki/builds/?lang=ja" target="_blank" rel="noreferrer">公式 Wiki で BD を探す ↗</a>
    </div>
    <div className="buildFields">
      <label className="field">
        <span>ゲームの共有リンク・Wiki の BD ページの URL・共有 ID</span>
        <input data-testid="bd-reference" value={reference} placeholder="リンクまたは ID を貼り付け"
          autoComplete="off" autoCapitalize="off" spellCheck={false}
          onChange={event => { invalidate(); setReference(event.target.value); }} />
      </label>
      <label className="field">
        <span>サーバー</span>
        <select data-testid="bd-server" value={server} onChange={event => { invalidate(); setServer(event.target.value as Server); }}>
          <option value="auto">自動</option>
          <option value="jp">日本</option>
          <option value="global">グローバル</option>
          <option value="cn">中国</option>
        </select>
      </label>
      <label className="field">
        <span>レベル（1～110）</span>
        <input data-testid="bd-level" value={level} placeholder="自動" inputMode="numeric"
          onChange={event => { invalidate(); setLevel(event.target.value); }} />
      </label>
    </div>
    <p className="railNote">「プレビュー」を押すと、入力内容のうち共有 ID だけをゲームの Firestore に送信します。確認するまで編成は変わりません。</p>
    <div className="buttonRow">
      <button type="button" data-testid="bd-preview" disabled={busy || loading || !reference.trim()} onClick={load}>
        {loading ? "読み込み中…" : "プレビュー"}
      </button>
      {(loading || result) && <button type="button" className="smallButton" data-testid="bd-cancel" onClick={invalidate}>キャンセル</button>}
    </div>
    {error && <p className="warning" data-testid="bd-error" role="alert">{error}</p>}
    {result && <div className="buildResult" data-testid="bd-result" aria-live="polite">
      <strong>{result.race} ／ {result.job}　Lv.{String(result.team.members[0].level)}</strong>
      <p>{result.server}　装備 {result.itemCount} 点　スキル {result.skillCount} 件</p>
      {!!result.warnings.length && <div data-testid="bd-warnings">
        {result.warnings.map((warning, i) => <p className="warning" key={i}>{warning}</p>)}
      </div>}
      <button type="button" data-testid="bd-apply" disabled={busy} onClick={apply}>現在の編成をこの 1 人に置き換える</button>
    </div>}
  </section>;
}
