import { useEffect, useRef, useState } from "react";
import { GuideProvider } from "./components/Guide.tsx";
import { Database, RefreshCcw, Compass } from "lucide-react";
import { CharacterTab, PreviewCounts } from "./components/CharacterTab.tsx";
import { EnvironmentTab } from "./components/EnvironmentTab.tsx";
import { EquipmentTab } from "./components/EquipmentTab.tsx";
import { StatsTab } from "./components/StatsTab.tsx";
import { EquipmentDelta, ResultPanel } from "./components/ResultPanel.tsx";
import { SummonSelector, SummonTiers, useSummonView } from "./components/SummonView.tsx";
import { ActiveSkills } from "./components/ActiveSkills.tsx";
import type { SheetHit, StrikeTarget } from "./lib/strike.ts";
import type { PreviewState } from "./components/ResultPanel.tsx";
import { MemberSummary, SkillTab } from "./components/SkillTab.tsx";
import { StorageTab } from "./components/StorageTab.tsx";
import type { StorageActions } from "./components/StorageTab.tsx";
import { clearDraft, readDraft, writeDraft } from "./lib/draft.ts";
import { decodeExport, encodeExport } from "./lib/codec.ts";
import { postJson, requestJson } from "./lib/http.ts";
import { applyIfCurrent, createSequencer } from "./lib/latest.ts";
import { menuUrl, selectableVersions, teamVersionProblem } from "./lib/menu.ts";
import { isPristine, newTeam, readTeam, setGameVersion, updateMemberAt } from "./lib/team.ts";
import type { TeamRead } from "./lib/team.ts";
import { editRoster, type RosterAction } from "./lib/roster.ts";
import { integerLikeSlotKeys } from "./lib/slots.ts";
import type { Member, Menu, MenuItem, MenuItems, MenuSkill, MenuSkills, Preview, Team } from "./lib/types.ts";
import { localFetch as fetchFn } from "./local.ts";

const PREVIEW_DELAY_MS = 250;
const SUMMON_MEMBER: Member = {};

type AppTab = "card" | "stats" | "equipment" | "skills" | "environment" | "storage";

const TABS: Array<[AppTab, string]> = [
  ["card", "キャラクター"],
  ["stats", "能力値"],
  ["equipment", "装備"],
  ["skills", "スキル"],
  ["environment", "環境・設定"],
  ["storage", "保存・共有"]
];

type Message = { text: string; kind: "info" | "warning" | "error" };

type MenuLoad = { kind: "ok"; menu: Menu; items: MenuItem[] } | { kind: "error"; message: string } | { kind: "stale" };

export function App() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [allSkills, setAllSkills] = useState<MenuSkill[] | null>(null);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ result: null, status: "idle", error: null, token: 0, team: null });
  const [message, setMessage] = useState<Message>({ text: "メニューを読み込み中…", kind: "info" });
  const [versionWarning, setVersionWarning] = useState<string | null>(null);
  const [tab, setTab] = useState<AppTab>(() => TABS.find(([key]) => location.hash === "#" + key)?.[0] ?? "card");
  const [editorKey, setEditorKey] = useState(0);
  const [teamRevision, setTeamRevision] = useState(0);
  const [strikeTarget, setStrikeTarget] = useState<StrikeTarget>({ monster: 0, difficulty: "通常" });
  const [sheetHit, setSheetHit] = useState<SheetHit | null>(null);
  const [draftStatus, setDraftStatus] = useState("");
  const protectDraft = useRef(false);

  function selectTab(key: AppTab) {
    setTab(key);
    history.replaceState(history.state, "", "#" + key);
  }
  const [viewIndex, setViewIndex] = useState(0);
  const [busyCount, setBusyCount] = useState(0);
  const teamRef = useRef<Team | null>(null);
  const menuRef = useRef<Menu | null>(null);
  const menuSeq = useRef(createSequencer());
  const skillsSeq = useRef(createSequencer());
  const previewSeq = useRef(createSequencer());
  const skillsVersion = useRef<string | null>(null);
  const busy = busyCount > 0;

  const info = (text: string) => setMessage({ text, kind: "info" });
  const warn = (text: string) => setMessage({ text, kind: "warning" });
  const fail = (text: string) => setMessage({ text, kind: "error" });

  function commitTeam(next: Team, persist = true) {
    if (persist && !protectDraft.current) {
      setDraftStatus(writeDraft(next) ? "このブラウザに自動保存済み" : "自動保存できません。保存・共有から書き出してください。");
    }
    if (next !== teamRef.current) previewSeq.current.next();
    teamRef.current = next;
    setTeam(next);
  }

  function resetDraft() {
    if (!menu || !window.confirm("現在の編成とこのブラウザの下書きを消去して、新しく始めますか？")) return;
    if (!clearDraft()) {
      setDraftStatus("下書きを消去できません。現在の編成を保持しています。");
      return;
    }
    setEditorKey(key => key + 1);
    protectDraft.current = false;
    setDraftStatus("下書きを消去しました");
    setVersionWarning(null);
    setViewIndex(0);
    setPreview({ result: null, status: "idle", error: null, token: 0, team: null });
    commitTeam(newTeam(menu), false);
  }

  async function fetchMenus(version: string | null): Promise<MenuLoad> {
    const token = menuSeq.current.next();
    const base = await requestJson<Menu>(fetchFn, menuUrl("", version), "メニューの読み込み");
    if (!menuSeq.current.isCurrent(token)) return { kind: "stale" };
    if (!base.ok) return { kind: "error", message: base.message };
    const listed = await requestJson<MenuItems>(fetchFn, menuUrl("/items", base.data.game_version), "道具メニューの読み込み");
    if (!menuSeq.current.isCurrent(token)) return { kind: "stale" };
    if (!listed.ok) return { kind: "error", message: listed.message };
    return { kind: "ok", menu: base.data, items: listed.data.items };
  }

  function adoptMenus(next: Menu, nextItems: MenuItem[]) {
    menuRef.current = next;
    setMenu(next);
    setItems(nextItems);
    setAllSkills(null);
    setSkillsError(null);
    skillsVersion.current = null;
    skillsSeq.current.next();
  }

  async function withBusy(work: () => Promise<void>) {
    setBusyCount((count) => count + 1);
    try {
      await work();
    } finally {
      setBusyCount((count) => count - 1);
    }
  }

  function reloadMenus(version: string | null) {
    return withBusy(async () => {
      const startTeam = teamRef.current;
      const previousMenu = menuRef.current;
      let loaded = await fetchMenus(version);
      let draft: Team | null = null;
      if (!startTeam && loaded.kind === "ok") {
        try {
          draft = readDraft();
          if (draft && teamVersionProblem(loaded.menu, draft)) {
            protectDraft.current = true;
            setDraftStatus("下書きのバージョンは未対応です。新規作成まで自動保存を停止します。");
            draft = null;
          }
        } catch {
          protectDraft.current = true;
          setDraftStatus("下書きを読み込めません。新規作成まで自動保存を停止します。");
        }
        if (draft && draft.game_version !== loaded.menu.game_version) {
          const restored = await fetchMenus(draft.game_version as string);
          if (restored.kind === "error") {
            protectDraft.current = true;
            setDraftStatus("下書きのメニューを取得できません。下書きは保持しています。ページの更新で再試行、新規作成で破棄します。");
            draft = null;
          } else {
            loaded = restored;
          }
        }
      }
      if (loaded.kind === "stale") {
        fail("後から別のメニュー読み込みが始まったので、このメニュー読み込みの結果は使っていません。");
        return;
      }
      if (loaded.kind === "error") {
        fail(loaded.message);
        return;
      }
      if (teamRef.current !== startTeam) {
        fail("メニューの読み込み中にビルドが変わったので、このメニュー（バージョン）は適用していません。もう一度選んでください。");
        return;
      }
      adoptMenus(loaded.menu, loaded.items);
      const loadedText = `メニュー ${loaded.menu.game_version} を読み込みました: 道具 ${loaded.items.length} 件`;
      if (!startTeam) {
        commitTeam(draft ?? newTeam(loaded.menu), false);
        if (draft) setDraftStatus("このブラウザの下書きを復元しました");
        info(loadedText);
        return;
      }
      const from = typeof startTeam.game_version === "string" ? startTeam.game_version : null;
      const to = loaded.menu.game_version;
      commitTeam(setGameVersion(startTeam, to), from !== to);
      if (from !== to && !(previousMenu && isPristine(startTeam, previousMenu))) {
        setVersionWarning(`ゲームバージョンを ${from ?? "（なし）"} から ${to} に変えました。ビルドの中の ID は ${from ?? "前のバージョン"} のものです（ID の変換はしていません）。`);
      }
      info(loadedText);
    });
  }

  useEffect(() => {
    reloadMenus(null);
  }, []);

  useEffect(() => {
    if (!team) return;
    const sequencer = previewSeq.current;
    const token = sequencer.next();
    setPreview((current) => ({ ...current, status: "pending", token }));
    const timer = setTimeout(() => {
      applyIfCurrent(sequencer, token, postJson<Preview>(fetchFn, "/api/v2/cards/preview", "能力値の計算", team), (response) => {
        if (response.ok) setPreview(current => ({ previous: current.team?.game_version === team.game_version ? current.result : null, result: response.data, status: "settled", error: null, token, team }));
        else setPreview((current) => ({ ...current, status: "error", error: response.message, token }));
      });
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [team]);

  function updateTeam(change: (team: Team) => Team) {
    const current = teamRef.current;
    if (current) commitTeam(change(current));
  }

  function updateMember(change: (member: Member) => Member) {
    updateTeam((current) => updateMemberAt(current, memberIndex, change));
  }

  function updateRoster(action: RosterAction, index = memberIndex) {
    const current = teamRef.current;
    if (!current || !menu || busy) return;
    const next = editRoster(current, index, action, menu);
    if (!next) return;
    if (action === "remove" && !window.confirm(`${memberIndex + 1} 人目のメンバーを編成から削除しますか？`)) return;
    setPreview({ result: null, status: "idle", error: null, token: 0, team: null });
    commitTeam(next.team);
    setTeamRevision(value => value + 1);
    setViewIndex(action === "forward" || action === "back"
      ? next.team.members.indexOf(current.members[memberIndex])
      : next.selected);
  }

  async function applyTeam(candidate: unknown, done: string, convertedBefore = false): Promise<boolean> {
    const currentMenu = menuRef.current;
    const before = teamRef.current;
    if (!currentMenu) return false;
    let read: TeamRead;
    try {
      read = readTeam(candidate);
    } catch (error) {
      fail(`${done.replace(/しました$/, "できません")}: ${error instanceof Error ? error.message : String(error)} ビルドは変更していません。`);
      return false;
    }
    const next = read.team;
    const problem = teamVersionProblem(currentMenu, next);
    if (problem) {
      fail(`${problem} ビルドは変更していません。`);
      return false;
    }
    const version = next.game_version as string;
    if (version !== currentMenu.game_version) {
      const loaded = await fetchMenus(version);
      if (loaded.kind === "stale") {
        fail("後から別のメニュー読み込みが始まったので、読み込みを中止しました。ビルドは変更していません。");
        return false;
      }
      if (loaded.kind === "error") {
        fail(`${loaded.message} ビルドは変更していません。`);
        return false;
      }
      if (teamRef.current !== before) {
        fail("編成が変更されたため読み込みを中止しました。");
        return false;
      }
      adoptMenus(loaded.menu, loaded.items);
    }
    setPreview({ result: null, status: "idle", error: null, token: 0, team: null });
    commitTeam(next);
    setTeamRevision(value => value + 1);
    setViewIndex(0);
    setVersionWarning(null);
    const notes: string[] = [];
    if (read.converted || convertedBefore) notes.push("1 人分のデータをチーム形式に変換しました。");
    const integerKeys = integerLikeSlotKeys(next.members);
    if (integerKeys.length) notes.push(`装備の枠名が数字のみ（${integerKeys.join(", ")}）なので、ブラウザが JSON を読むときにその行の順番を並べ替えている可能性があります。`);
    const text = `${done}（バージョン ${version}、メンバー ${next.members.length} 人）${notes.length ? ` ${notes.join(" ")}` : ""}`;
    if (notes.length) warn(text);
    else info(text);
    return true;
  }

  function openSkills() {
    if (!menu || skillsVersion.current === menu.game_version) return;
    skillsVersion.current = menu.game_version;
    setSkillsError(null);
    const token = skillsSeq.current.next();
    applyIfCurrent(skillsSeq.current, token, requestJson<MenuSkills>(fetchFn, menuUrl("/skills", menu.game_version), "スキル一覧の読み込み"), (response) => {
      if (response.ok) setAllSkills(response.data.skills);
      else {
        setSkillsError(response.message);
        skillsVersion.current = null;
      }
    });
  }

  const actions: StorageActions = {
    exportString: async () => {
      const current = teamRef.current;
      if (!current) return null;
      try {
        const text = await encodeExport(current);
        info("共有用の文字列を作成しました");
        return text;
      } catch (error) {
        fail(`書き出しに失敗しました。 ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
    },
    importBuild: async (candidate, source) => {
      if (teamRef.current !== source || candidate.game_version !== menuRef.current?.game_version ||
          candidate.members.length !== 1) {
        fail("編成またはゲームバージョンが一致しません。共有 BD を読み直してください。");
        return;
      }
      await applyTeam(candidate, "共有 BD を取り込みました");
    },
    importString: (text) =>
      withBusy(async () => {
        const before = teamRef.current;
        let decoded: TeamRead;
        try {
          decoded = await decodeExport(text);
        } catch (error) {
          fail(`${error instanceof Error ? error.message : String(error)} ビルドは変更していません。`);
          return;
        }
        if (teamRef.current !== before) {
          fail("編成が変更されたため読み込みを中止しました。");
          return;
        }
        await applyTeam(decoded.team, "編成を読み込みました", decoded.converted);
      })
  };

  const memberIndex = team?.members[viewIndex] ? viewIndex : 0;
  const memberKey = `${teamRevision}-${memberIndex}`;
  const member = team?.members[memberIndex];
  const previewMember = preview.result?.members[memberIndex] ?? null;
  const currentMember = preview.status === "settled" && preview.team === team ? previewMember : null;
  const cardMember = preview.status !== "error" && preview.result?.game_version === team?.game_version ? previewMember : null;
  const versionValue = typeof team?.game_version === "string" ? team.game_version : menu?.game_version ?? "";
  const showSkills = tab === "card" || tab === "stats" || tab === "equipment" || tab === "skills";
  const planning = tab === "skills";
  const tabs = (
    <div className="workTabs">
      {TABS.map(([key, label]) => (
        <button className={tab === key ? "tab active" : "tab"} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => selectTab(key)} key={key} data-testid={`tab-${key}`}>
          {label}
        </button>
      ))}
    </div>
  );
  const strike = {
    compact: planning || tab === "stats",
    team: currentMember ? team : null, memberIndex, version: versionValue, target: strikeTarget,
    onSheetHit: tab === "stats" || planning ? setSheetHit : undefined, setTarget: setStrikeTarget, fetchFn
  };
  const view = useSummonView(`${editorKey}:${versionValue}:${memberKey}`, allSkills, cardMember, strike);
  const shownMember = view.option ? view.panel?.member ?? null : currentMember;
  return (
    <GuideProvider key={editorKey} version={versionValue}><main className={planning ? "workspace fluentEditor skillWorkspace" : "workspace fluentEditor standardWorkspace"}>
      <header className="appHeader">
        <div>
          <h1><Compass aria-hidden size={28} />Artesnaut Build</h1>
        </div>
        {tabs}
        <div className="buttonRow">
          <small role="status" data-testid="draft-status">{draftStatus}</small>
          <button className="smallButton" type="button" disabled={!menu || busy} data-testid="draft-reset" onClick={resetDraft}>新規作成</button>
          <label className="field compact">
            <span>ゲームバージョン</span>
            <select value={versionValue} data-testid="field-game-version" disabled={!menu || busy} onChange={(event) => reloadMenus(event.target.value)}>
              {!menu && <option value="">読み込み中</option>}
              {(menu?.versions ?? []).map((entry) => (
                <option value={entry.game_version} disabled={entry.module === null} key={entry.game_version}>
                  {entry.game_version}
                  {entry.module === null ? "（計算モジュールなし）" : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="iconButton" type="button" data-testid="menu-reload" disabled={busy} onClick={() => reloadMenus(menu ? menu.game_version : null)} title="メニューを再読み込み">
            <RefreshCcw size={18} />
          </button>
        </div>
      </header>
      <p className="estimateNotice">非公式の試算です。能力値・ダメージ・発動率は目安で、未対応の効果や戦闘中の変化により実際の結果と異なります。未対応の ID は試算から除外します。</p>
      <details className="loadInfo" open={message.kind !== "info" || tab === "storage"}><summary>データ情報</summary><section className="statusBar">
        <Database size={16} />
        <span data-testid="message" data-kind={message.kind} className={message.kind === "error" ? "messageError" : message.kind === "warning" ? "messageWarning" : undefined}>
          {message.text}
        </span>
        <span>道具 {items ? items.length : "-"}</span>
        <span>選べるバージョン {menu ? selectableVersions(menu).length : "-"}</span>
      </section></details>
      {versionWarning && (
        <p className="warning versionWarning" data-testid="version-warning">
          {versionWarning}
          <button className="smallButton" type="button" data-testid="version-warning-dismiss" onClick={() => setVersionWarning(null)}>
            閉じる
          </button>
        </p>
      )}
      {!planning && menu && member && team && (
        <MemberSummary menu={menu} member={member} members={team.members} memberIndex={memberIndex}
          setViewIndex={setViewIndex} onSettings={() => selectTab(tab === "card" ? "stats" : "card")}
          action={tab === "card" ? "能力値" : "ジョブ設定"}>
          {tab === "stats" && !view.option && (
            <PreviewCounts member={member} preview={cardMember} update={updateMember} focusOnly />
          )}
        </MemberSummary>
      )}
      <div className="appShell">
        <ResultPanel team={team} preview={preview} viewIndex={memberIndex}
          mode={tab === "card" || tab === "stats" || tab === "skills" ? tab : "rail"}
          summon={showSkills && view.option ? { member: shownMember, error: view.error } : undefined}
          updateRoster={updateRoster} busy={busy || !menu}>
          {showSkills && <SummonSelector view={view} />}
          {showSkills && member && team && (
            <ActiveSkills key={versionValue + ":" + memberKey} summonKey={view.option?.key}
              member={view.option ? SUMMON_MEMBER : preview.team?.members[memberIndex] ?? member}
              preview={view.option ? shownMember : cardMember} catalog={allSkills} error={skillsError}
              load={openSkills} edit={tab === "card" && !view.option ? () => selectTab("skills") : undefined}
              strike={{ ...strike, summon: view.selection ?? undefined }} />
          )}
          {tab === "stats" && currentMember && team && !view.option && (
            <EquipmentDelta team={team} index={memberIndex} member={currentMember} fetchFn={fetchFn} />
          )}
        </ResultPanel>
        <section className="workPanel">
          {(!menu || !team || !member) && <p className="empty">メニューを読み込み中です。</p>}
          {menu && member && tab === "card" && <CharacterTab key={memberKey} menu={menu} member={member} update={updateMember} />}
          {tab === "card" && member && (
            <div aria-busy={preview.status === "pending"}>
              <PreviewCounts member={member} preview={cardMember} update={updateMember} />
              {cardMember && !currentMember && <p className="railNote">計算中… 前回のカウント上限を表示しています。</p>}
              <button type="button" className="statsLink" onClick={() => selectTab("stats")}>能力値と計算内訳を見る →</button>
            </div>
          )}
          {tab === "stats" && menu && member && (
            <>
              {view.option && <SummonTiers key={view.option.key} view={view} catalog={allSkills ?? []} />}
              {!shownMember && <p role="status" className="empty">{view.error ??
                (preview.status === "error" ? "能力値を計算できませんでした。" : "能力値を計算中…")}</p>}
              <StatsTab key={memberKey + ":" + (view.option?.key ?? "owner")} member={shownMember}
                strike={shownMember ? sheetHit : null} />
            </>
          )}
          {menu && member && tab === "equipment" && (
            <EquipmentTab key={memberKey} menu={menu} items={items} member={member} previewMember={cardMember}
              previewCurrent={currentMember !== null} allSkills={allSkills} skillsError={skillsError} onOpenSkills={openSkills} update={updateMember} />
          )}
          {menu && team && member && tab === "skills" && (
            <SkillTab key={versionValue + ":" + memberKey} menu={menu}
              members={team.members} memberIndex={memberIndex} setViewIndex={setViewIndex}
              strike={currentMember && !view.option ? sheetHit : null} member={member} previewMember={previewMember} previewCurrent={preview.status === "settled" && preview.team === team} allSkills={allSkills} skillsError={skillsError} onOpenSkills={openSkills} update={updateMember} />
          )}
          {menu && team && tab === "environment" && <EnvironmentTab menu={menu} team={team} update={updateTeam} />}
          {menu && team && tab === "storage" && <StorageTab team={team} actions={actions} busy={busy} />}
        </section>
      </div>
    </main></GuideProvider>
  );
}
