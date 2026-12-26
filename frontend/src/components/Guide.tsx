import { localFetch } from "../local.ts";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, Pin, X } from "lucide-react";
import { requestJson } from "../lib/http.ts";
import "./guide.css";

type Data = { items: Record<string, string[]>; skills: Record<string, string[]>; terms: Record<string, string> };
type Topic = { title: string; lines: string[]; anchor: HTMLButtonElement };
type Guide = Data & {
  pattern: RegExp | null;
  preview: (topic: Topic | null) => void;
  pin: (topic: Topic) => void;
};

const EMPTY: Data = { items: {}, skills: {}, terms: {} };
const GuideContext = createContext<Guide>({ ...EMPTY, pattern: null, preview: () => {}, pin: () => {} });

export function useGuide() {
  return useContext(GuideContext);
}

function termPattern(terms: Data["terms"]) {
  const names = Object.keys(terms).filter((name) => name && terms[name]).sort((a, b) => b.length - a.length);
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return names.length ? new RegExp(`(${escaped.join("|")})`, "gu") : null;
}

export function GuideProvider({ version, children }: { version: string; children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ version: string; data: Data }>();
  const [preview, setPreview] = useState<Topic | null>(null);
  const [history, setHistory] = useState<Topic[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const current = history.at(-1);
  const data = loaded?.version === version ? loaded.data : EMPTY;

  useEffect(() => {
    setHistory([]);
    setPreview(null);
    if (!version) return;
    let active = true;
    const path = `/api/v2/guide?game_version=${encodeURIComponent(version)}`;
    void requestJson<Data>(localFetch, path, "説明の読み込み").then((result) => {
      if (!active) return;
      const value = result.ok ? result.data : null;
      setLoaded({ version, data: value?.items && value.skills && value.terms ? value : EMPTY });
    });
    return () => { active = false; };
  }, [version, attempt]);

  const guide = useMemo<Guide>(() => ({
    ...data,
    pattern: termPattern(data.terms),
    preview: setPreview,
    pin(topic) {
      setPreview(null);
      const related = Boolean(topic.anchor.closest(".guidePanel"));
      setHistory((previous) => related ? [...previous, topic] : [topic]);
    }
  }), [data]);

  function close() {
    history[0]?.anchor.focus({ preventScroll: true });
    setPreview(null);
    setHistory([]);
  }

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".guidePanel")?.scrollTo(0, 0);
  }, [current]);

  useEffect(() => {
    if (!current && !preview) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (current) close();
      else setPreview(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [history, preview]);

  return (
    <GuideContext.Provider value={guide}>
      {version && loaded?.version === version && data === EMPTY && (
        <div role="alert">説明を読み込めませんでした。<button type="button" onClick={() => {
          setLoaded(undefined);
          setAttempt(value => value + 1);
        }}>再試行</button></div>
      )}
      {children}
      {current && (
        <aside className="guidePanel" role="dialog" aria-labelledby="guide-heading" data-testid="guide-panel">
          <header>
            {history.length > 1 && (
              <button type="button" aria-label="戻る" onClick={() => {
                setPreview(null);
                setHistory((previous) => previous.slice(0, -1));
              }}><ArrowLeft size={16} /></button>
            )}
            <h3 ref={heading} tabIndex={-1} id="guide-heading"><Pin size={15} /> {current.title}</h3>
            <button type="button" aria-label="説明を閉じる" onClick={close}><X size={17} /></button>
          </header>
          {current.lines.map((line, index) => <p key={index}><Gloss text={line} exclude={current.title} /></p>)}
        </aside>
      )}
      {preview && <Preview topic={preview} />}
    </GuideContext.Provider>
  );
}

function Preview({ topic }: { topic: Topic }) {
  const ref = useRef<HTMLDivElement>(null);
  const { preview } = useGuide();
  useLayoutEffect(() => {
    const box = ref.current!;
    function place() {
      if (!topic.anchor.isConnected) return preview(null);
      const rect = topic.anchor.getBoundingClientRect();
      const x = Math.min(rect.left, window.innerWidth - box.offsetWidth - 12);
      const below = rect.bottom + 8;
      const y = below + box.offsetHeight < window.innerHeight - 8 ? below : rect.top - box.offsetHeight - 8;
      box.style.left = `${Math.max(8, x)}px`;
      box.style.top = `${Math.max(8, y)}px`;
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [topic, preview]);
  return (
    <div className="guidePreview" role="tooltip" ref={ref}>
      <strong>{topic.title}</strong>
      <div>{topic.lines.join("\n")}</div>
      <small>クリックで説明を固定</small>
    </div>
  );
}

function GuideButton({ title, lines }: { title: string; lines: string[] }) {
  const { preview, pin } = useGuide();
  const show = (anchor: HTMLButtonElement) => preview({ title, lines, anchor });
  return (
    <button
      className="guideLink"
      type="button"
      aria-haspopup="dialog"
      aria-description={lines.join("\n")}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => preview(null)}
      onFocus={(event) => show(event.currentTarget)}
      onBlur={() => preview(null)}
      onClick={(event) => {
        event.stopPropagation();
        pin({ title, lines, anchor: event.currentTarget });
      }}
    >{title}</button>
  );
}

export function SkillGuide({ id, name }: { id: number; name: string }) {
  const lines = useGuide().skills[id];
  return lines?.length ? <GuideButton title={name} lines={lines} /> : <>{name}</>;
}

export function Gloss({ text, exclude }: { text: string; exclude?: string }) {
  const { terms, pattern } = useGuide();
  if (!pattern) return <>{text}</>;
  return <>{text.split(pattern).map((part, index) =>
    index % 2 && part !== exclude ? <GuideButton key={index} title={part} lines={[terms[part]]} /> : part
  )}</>;
}
