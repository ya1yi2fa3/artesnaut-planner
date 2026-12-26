import { useMemo, useState } from "react";
import { categoriesOf, filterItems, findByRef, labelOf, optionLabel } from "../lib/menu.ts";
import { editEquipment, equipmentBoard, equipmentBonuses, equipmentPart, equipmentPreview, equipmentRows, equipAt, fixedRows, optionsOf, removeRow, setOptions, withEquipment } from "../lib/slots.ts";
import { setKey } from "../lib/team.ts";
import type { EquipRow, Menu, MenuItem, MenuOption } from "../lib/types.ts";
import { EquipmentSkills, type EquipmentSkillsProps } from "./EquipmentSkills.tsx";
import { Check, ChoiceSelect, NumberField, TextField, rangeChoices } from "./controls.tsx";
import { Gem, Hand, HardHat, Package, Plus, RefreshCw, Shield, Shirt, Footprints, Sword } from "lucide-react";
import { useGuide, Gloss } from "./Guide.tsx";
import "./gear.css";
import { verbatim } from "./verbatim.ts";

const ALL = "all";

const partIcons: Record<string, typeof Package> = {
  武器: Sword, 盾: Shield, 頭: HardHat, 鎧: Shirt, 手: Hand, 脚: Footprints, その他: Gem,
};

function itemInfo(item: MenuItem) {
  return [item.level === null ? null : `Lv.${item.level}`, item.category, item.rank === null ? null : `R${item.rank}`]
    .filter(Boolean).join(" · ");
}

function ItemFacts({ item }: { item: MenuItem }) {
  const lines = useGuide().items[item.id] ?? [];
  if (!lines.length) return null;
  return (
    <dl className="gearFacts">
      {lines.map((line, index) => {
        const separator = line.indexOf("：");
        const name = separator < 0 ? "効果" : line.slice(0, separator);
        return (
          <div key={index} data-kind={name}>
            <dt><Gloss text={name} /></dt>
            <dd><Gloss text={line.slice(separator + 1)} /></dd>
          </div>
        );
      })}
    </dl>
  );
}

function ItemPicker({ items, testIdPrefix, value, part, ready, onApply }: {
  ready: boolean;
  items: MenuItem[];
  testIdPrefix: string;
  value: unknown;
  part: string;
  onApply: (id: number) => void;
}) {
  const [category, setCategory] = useState(ALL);
  const [query, setQuery] = useState("");
  const categories = useMemo(() => categoriesOf(items, null), [items]);
  const guide = useGuide();
  const visible = useMemo(() => {
    const matching = filterItems(items, { part: null, category: category === ALL ? null : category, query: "" });
    const text = query.normalize("NFKC").trim().toLowerCase();
    if (!text) return matching;
    return matching.filter((item) => String(item.id) === text ||
      [item.name, item.label, item.category, ...guide.items[item.id] ?? []]
        .some((line) => line?.normalize("NFKC").toLowerCase().includes(text)));
  }, [items, category, query, guide.items]);
  const current = findByRef(items, value);
  const adding = testIdPrefix === "equip-add";
  const candidates = visible.filter((item) => adding || item !== current);
  const [limit, setLimit] = useState(40);
  return (
    <div className="gearPicker">
      <div className="gearFilters">
        <span className="gearFixedPart" data-testid={`${testIdPrefix}-part`}>{part}</span>
        <select aria-label="種類" value={category} data-testid={`${testIdPrefix}-category`} onChange={(event) => { setLimit(40); setCategory(event.target.value); }}>
          <option value={ALL}>全種類</option>
          {categories.map((name) => <option key={name}>{name}</option>)}
        </select>
        <label className="gearQuery">
          <TextField testId={`${testIdPrefix}-search`} value={query} onCommit={(text) => { setQuery(text); setLimit(40); }} placeholder="装備名・効果・ID を検索" />
        </label>
      </div>
      <small aria-live="polite">{adding ? "装備候補" : "交換候補"} · {candidates.length} 件</small>
      {candidates.length > 0 && (
        <div className="gearResults" key={JSON.stringify([part, category, query])} role="list" aria-label="装備候補">
          {candidates.slice(0, limit).map(item => (
            <div className="gearResult" key={item.id} role="listitem" data-testid={`${testIdPrefix}-candidate-${item.id}`}>
              <div><strong>{labelOf(item)}</strong><small>{itemInfo(item)}</small></div>
              {guide.items[item.id]?.length ? <ItemFacts item={item} /> :
                <small>{item.id in guide.items ? "効果情報なし" : "効果情報未取得"}</small>}
              <button type="button" aria-label={`${labelOf(item)}${adding ? "を追加" : "に交換"}`} disabled={!ready} onClick={() => onApply(item.id)}>
                {adding ? "追加" : "交換"}
              </button>
            </div>
          ))}
          {limit < candidates.length && <button type="button" onClick={() => setLimit(limit + 40)}>さらに表示（残り {candidates.length - limit} 件）</button>}
        </div>
      )}
      {!candidates.length && <small>該当する候補がありません。検索条件を変更してください。</small>}
    </div>
  );
}

function optionName(option: MenuOption) {
  const label = optionLabel(option);
  return label === "OP" ? option.name : label;
}

function EquipmentRow({ menu, items, rows, index, previewItem, commit, part, candidates, ready, onApply }: {
  part: string;
  candidates: MenuItem[];
  ready: boolean;
  onApply: (item: number) => void;
  menu: Menu;
  items: MenuItem[];
  rows: EquipRow[];
  index: number;
  previewItem: Record<string, unknown> | undefined;
  commit: (change: (rows: EquipRow[]) => EquipRow[]) => void;
}) {
  const row = rows[index];
  const entry = row.entry;
  const prefix = `equip-row-${index}`;
  const item = findByRef(items, entry.item);
  const options = optionsOf(entry);
  const maxOptions = menu.limits.max_options;
  const levelChoices = rangeChoices(menu.limits.option_level?.min, menu.limits.option_level?.max);
  const optionChoices = menu.options.map((option) => ({ value: option.id, label: `${optionName(option)}${option.computed === false ? "（計算されない）" : ""}` }));
  const starChoices = (menu.limits.stars ?? []).map((star) => ({ value: star, label: star === "artifact" ? "神器（★3）" : `★${String(star)}` }));
  const patch = (key: string, value: unknown) => commit((current) => editEquipment(menu, current, index, key, value));
  const currentOptions = (current: EquipRow[]) => optionsOf(current[index]?.entry ?? {});
  const patchOption = (position: number, key: string, value: unknown) =>
    commit((current) => setOptions(current, index, currentOptions(current).map((option, at) => (at === position ? setKey(option, key, value) : option))));
  const [replacing, setReplacing] = useState(false);
  const Icon = partIcons[part] ?? Package;
  const { title, artifact, optionDrop, titleDrop, inactiveTitleDrop, engraved, canEngrave } = equipmentBonuses(menu, entry);
  return (
    <article className="gearCard" data-testid={prefix} data-slot={row.slot} data-item={verbatim(entry.item)}>
      <div className="gearOverview">
        <div className="gearIdentity">
          <button className="gearName" type="button" data-testid={`${prefix}-replace`} aria-expanded={replacing} disabled={!ready && !replacing}
            onClick={() => setReplacing(!replacing)}>
            <span className="gearIcon"><Icon size={22} aria-hidden /></span>
            <span>
              <small><b data-testid={`${prefix}-slot`}>{row.slot}</b> {item && itemInfo(item)}</small>
              <strong>{item ? labelOf(item) : `メニューにない道具 ${verbatim(entry.item)}`}</strong>
            </span>
            <span className="gearSwap"><RefreshCw size={14} aria-hidden />{replacing ? "閉じる" : "交換"}</span>
          </button>
          <div className="gearAffixes">
            {artifact ? <b>神器（★3）</b> : entry.stars != null && <b>★{verbatim(entry.stars)}</b>}
            {entry.title != null && <b>《{title ? labelOf(title) : verbatim(entry.title)}》</b>}
            {optionDrop && <b>OP DROPボーナス</b>}
            {titleDrop && <b>称号 DROPボーナス</b>}
            {engraved && <b>{canEngrave ? "刻銘" : "刻銘（無効）"}</b>}
            {options.map((option, at) => {
              const ability = findByRef(menu.options, option.name) ?? menu.options.find((entry) => entry.short_name === option.name);
              return (
                <span key={at}>
                  {ability ? optionName(ability) : verbatim(option.name)} Lv.{verbatim(option.level ?? menu.limits.option_level?.min ?? "既定")}
                  {ability?.computed === false && "（計算対象外）"}
                </span>
              );
            })}
          </div>
        </div>
        {item && <ItemFacts item={item} />}
      </div>
      {replacing && (
        <div className="gearReplace">
          <small>装備中の称号・強化・OP・取得情報を引き継ぎます。</small>
          <ItemPicker items={candidates} testIdPrefix={prefix} value={entry.item} part={part} ready={ready}
            onApply={id => { onApply(id); setReplacing(false); }} />
        </div>
      )}
      <div className="gearActions">
        <details className="gearEdit">
          <summary>称号・強化・OP（{options.length}）</summary>
          <div className="gridFields three">
            <label className="field compact">
              <span>称号</span>
              <ChoiceSelect testId={`${prefix}-title`} value={entry.title} choices={menu.titles.map((title) => ({ value: title.id, label: `${labelOf(title)}${title.rank === null || title.rank === undefined ? "" : ` R${title.rank}`}` }))} noneLabel="なし" onChange={(value) => patch("title", value)} />
            </label>
            <fieldset className="gearStars" disabled={artifact}>
              <label className="field compact">
                <span>強化</span>
                <ChoiceSelect testId={`${prefix}-stars`} value={artifact ? 3 : entry.stars} choices={starChoices} noneLabel="未指定（OP 数）" onChange={(value) => patch("stars", value)} />
              </label>
            </fieldset>
          </div>
          <div className="gearBonuses">
            <Check testId={`${prefix}-artifact`} checked={artifact} label="神器" onChange={(checked) => patch("artifact", checked)} />
            <Check testId={`${prefix}-option-drop-bonus`} checked={optionDrop} disabled={artifact} label="OP DROPボーナス" onChange={(checked) => patch("option_drop_bonus", checked)} />
            <Check testId={`${prefix}-title-drop-bonus`} checked={titleDrop || inactiveTitleDrop} disabled={artifact || (!title && !inactiveTitleDrop)}
              label={inactiveTitleDrop ? "称号 DROPボーナス（無効）" : "称号 DROPボーナス"} onChange={(checked) => patch("title_drop_bonus", checked)} />
            <Check testId={`${prefix}-engraved`} checked={engraved} disabled={!engraved && !canEngrave} label="刻銘" onChange={(checked) => patch("engraved", checked)} />
            {artifact && <small>神器は★3固定。OPと選択中の称号にDROPボーナスを自動適用します。</small>}
            {!title && <small>称号が未選択または不明のため、称号の効果はありません。</small>}
            {engraved && !canEngrave && <small>この設定では刻銘は無効です。チェックを外せます。</small>}
            {!artifact && title && <small>刻銘は称号のDROPスキルのみ解放します。称号の能力値が1.25倍になるのは「称号 DROPボーナス」が有効なときだけです。</small>}
          </div>
          <div className="optionList">
            {options.map((option, position) => (
              <div className="optionRow" data-testid={`${prefix}-option-${position}`} key={position}>
                <ChoiceSelect testId={`${prefix}-option-${position}-name`} value={option.name} choices={optionChoices} noneLabel={null} onChange={(value) => patchOption(position, "name", value)} />
                {levelChoices ? (
                  <ChoiceSelect testId={`${prefix}-option-${position}-level`} value={option.level} choices={levelChoices} noneLabel="Lv（既定）" onChange={(value) => patchOption(position, "level", value)} />
                ) : (
                  <NumberField testId={`${prefix}-option-${position}-level`} value={option.level} integer limit={menu.limits.integer} onCommit={(value) => patchOption(position, "level", value)} />
                )}
                <button className="smallButton dangerButton" type="button" data-testid={`${prefix}-option-${position}-remove`} onClick={() => commit((current) => setOptions(current, index, currentOptions(current).filter((_, at) => at !== position)))}>
                  ✕
                </button>
              </div>
            ))}
            <button
              className="smallButton"
              type="button"
              data-testid={`${prefix}-option-add`}
              disabled={!menu.options.length || (maxOptions !== null && options.length >= maxOptions)}
              onClick={() => commit((current) => setOptions(current, index, [...currentOptions(current), { name: menu.options[0].id }]))}
            >
              OP を追加{maxOptions === null ? "" : `（${options.length} / ${maxOptions}）`}
            </button>
          </div>
          <details className="gearAdvanced">
            <summary>詳細設定・計算データ</summary>
            <div className="gridFields three">
              <label className="field compact">
                <span>レアリティ</span>
                <NumberField testId={`${prefix}-rarity`} value={entry.rarity} integer limit={menu.limits.integer} placeholder={item && item.rank !== null ? `既定 ${item.rank}` : "既定"} onCommit={(value) => patch("rarity", value)} />
              </label>
              <label className="field compact">
                <span>取得方式</span>
                <NumberField testId={`${prefix}-history-type`} value={entry.history_type} integer limit={menu.limits.integer} placeholder={`既定 ${verbatim(menu.history.default_type)}`} onCommit={(value) => patch("history_type", value)} />
              </label>
              <label className="field compact">
                <span>取得元モンスター ID</span>
                <NumberField testId={`${prefix}-history-monster`} value={entry.history_monster} integer limit={menu.limits.integer} placeholder="なし" onCommit={(value) => patch("history_monster", value)} />
              </label>
            </div>
            {previewItem && (
              <p className="railNote" data-testid={`${prefix}-preview`}>
                基礎倍率 ×{verbatim(previewItem.kce)} · OP {verbatim(previewItem.option_count)} 個 · レアリティ {verbatim(previewItem.rarity)}
              </p>
            )}
          </details>
        </details>
        <div className="gearTools">
          <button type="button" data-testid={`${prefix}-remove`} onClick={() => commit((current) => removeRow(current, index))}>外す</button>
        </div>
      </div>
    </article>
  );
}

export function EquipmentTab({ menu, items, ...props }: EquipmentSkillsProps & {
  menu: Menu;
  items: MenuItem[] | null;
}) {
  const { member, update, previewMember, previewCurrent } = props;
  const [selection, setSelection] = useState<{ name: string; index?: number } | null>(null);
  if (!items) return <div className="tabSurface"><p className="empty">道具メニューを読み込み中です。</p></div>;

  const partOf = (ref: unknown) => equipmentPart(menu, findByRef(items, ref), previewMember);
  const original = equipmentRows(member);
  const rows = fixedRows(original, partOf);
  // Preserve geometry while recalculating, but never authorize an edit from stale capacity.
  const limits = previewMember?.equipment_slots;
  const groups = equipmentBoard(rows, partOf, menu.parts.map(part => part.name), limits);
  // Follow the same item if 剣と賢 changes its effective part.
  const selected = selection?.index === undefined ? selection?.name : rows[selection.index]?.slot;
  const group = groups.find(group => group.slots.some(slot => slot.name === selected));
  const active = group?.slots.find(slot => slot.name === selected);
  const activeIndex = active?.index;
  const ready = previewCurrent && group?.cap !== undefined && group.count <= group.cap;
  const candidates = group ? items.filter(item => equipmentPart(menu, item, previewMember) === group.part) : [];
  const commit = (change: (current: EquipRow[]) => EquipRow[]) => {
    const next = change(rows);
    if (active && next.length !== rows.length) {
      setSelection({ name: active.name, index: next.length > rows.length ? rows.length : undefined });
    }
    update(current => {
      if (current.equipment === member.equipment) return withEquipment(current, next, partOf);
      // An input blur may commit before a second control in this same render.
      const latest = fixedRows(equipmentRows(current), partOf);
      if (latest.length !== rows.length || latest.some((row, i) =>
        row.slot !== rows[i].slot || row.entry.item !== rows[i].entry.item)) return current;
      return withEquipment(current, change(latest), partOf);
    });
  };
  const apply = (item: number) => {
    if (ready && active) commit(current => equipAt(current, active.name, item, partOf, limits));
  };
  const free = groups.reduce((sum, { count, cap }) => sum + Math.max(0, (cap ?? 0) - count), 0);
  return (
    <div className="tabSurface gearSurface" data-testid="tab-panel-equipment">
      <section className="gearBoard" aria-label="装備枠" data-testid="equip-board">
        <header>
          <h3>装備枠</h3>
          <span role="status">装備中 {rows.length} 件　{previewCurrent && limits ? `空き ${free} 枠` : "枠数を確認中"}</span>
        </header>
        <div className="gearParts">
          {groups.map(({ part, count, cap, slots }) => {
            const Icon = partIcons[part] ?? Package;
            const over = cap !== undefined && count > cap;
            const status = !previewCurrent ? "確認中" : cap === undefined ? "不明" : over ? `${count - cap} 件超過`
              : cap === 0 ? "枠なし" : cap === count ? "満杯" : `空き ${cap - count}`;
            return (
              <section key={part} className="gearPart" data-multiple={slots.length > 1} data-over={over}>
                <div className="gearPartTitle" data-testid={`equip-count-${part}`} data-count={count} data-cap={previewCurrent ? cap ?? "" : ""}>
                  <Icon size={17} aria-hidden /><strong>{part}</strong>
                  <span>{count} / {previewCurrent ? cap ?? "?" : "?"}</span>
                  <b>{status}</b>
                </div>
                <div className="gearCells">
                  {slots.map(({ name, number, index }) => {
                    const entry = index === undefined ? undefined : rows[index].entry;
                    const item = entry && findByRef(items, entry.item);
                    const label = entry ? item ? labelOf(item) : `不明な道具 ${verbatim(entry.item)}` : "装備する";
                    return (
                      <button key={name} type="button" className="gearCell" data-testid={`equip-slot-${name}`}
                        aria-label={`${name}　${label}`} aria-pressed={selected === name} data-empty={!entry}
                        title={label} onClick={() => setSelection(selected === name ? null : { name, index })}>
                        <span>{number}</span>{!entry && <Plus size={15} aria-hidden />}<strong>{label}</strong>
                      </button>
                    );
                  })}
                  {!slots.length && <span className="gearUnavailable">{previewCurrent && cap === 0 ? "装備不可" : "—"}</span>}
                </div>
              </section>
            );
          })}
        </div>
      </section>
      {group && active && (
        <section className="gearSelection" key={active.name} aria-label={active.name}>
          {activeIndex === undefined ? (
            <div className="gearAdd">
              <h3>{active.name} に装備</h3>
              <ItemPicker items={candidates} testIdPrefix="equip-add" value={null} part={group.part} ready={ready} onApply={apply} />
            </div>
          ) : (
            <EquipmentRow menu={menu} items={items} rows={rows} index={activeIndex}
              previewItem={previewCurrent ? equipmentPreview(original, activeIndex, items, previewMember) : undefined}
              part={group.part} candidates={candidates} ready={ready} commit={commit} onApply={apply} />
          )}
          {!ready && (previewCurrent || !previewMember) && <small>{previewCurrent ? "枠数超過または部位不明のため交換できません。不要な装備を外してください。" : "枠数を確認するまで追加・交換はできません。"}</small>}
        </section>
      )}
      <EquipmentSkills {...props} />
    </div>
  );
}
