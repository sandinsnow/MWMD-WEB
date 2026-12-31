import { useEffect } from "react";
import type { Lang } from "../i18n.ts";
import { tr } from "../i18n.ts";
import type { ThemeDraft, ThemeMeta, ThemeSpec } from "../render/types.ts";
import Icon from "./Icon.tsx";

const HEADS: [string, string][] = [
  ["bar", "teHeadBar"],
  ["underline", "teHeadUnderline"],
  ["block", "teHeadBlock"],
  ["pill", "teHeadPill"],
  ["bracket", "teHeadBracket"],
  ["academic", "teHeadAcademic"],
  ["magazine", "teHeadMagazine"],
  ["book", "teHeadBook"],
];
const QUOTES: [string, string][] = [
  ["bar", "teQuoteBar"],
  ["card", "teQuoteCard"],
  ["rule", "teQuoteRule"],
];
const TABLES: [string, string][] = [
  ["grid", "teTableGrid"],
  ["striped", "teTableStriped"],
  ["three_line", "teTableThreeLine"],
];
const RULES: [string, string][] = [
  ["solid", "teRuleSolid"],
  ["dashed", "teRuleDashed"],
  ["double", "teRuleDouble"],
];

const COLORS: { key: Exclude<keyof ThemeSpec, "indent">; labelKey: string }[] = [
  { key: "accent", labelKey: "teColorAccent" },
  { key: "head_c", labelKey: "teColorHeadC" },
  { key: "soft", labelKey: "teColorSoft" },
  { key: "link", labelKey: "teColorLink" },
  { key: "border", labelKey: "teColorBorder" },
  { key: "code_bg", labelKey: "teColorCodeBg" },
  { key: "code_fg", labelKey: "teColorCodeFg" },
  { key: "inline_bg", labelKey: "teColorInlineBg" },
  { key: "inline_fg", labelKey: "teColorInlineFg" },
  { key: "ph_border", labelKey: "teColorPhBorder" },
  { key: "ph_bg", labelKey: "teColorPhBg" },
  { key: "ph_fg", labelKey: "teColorPhFg" },
];

interface Props {
  lang: Lang;
  presets: ThemeMeta[];
  draft: ThemeDraft;
  onSpec: (patch: Partial<ThemeSpec>) => void;
  onMeta: (patch: Partial<Pick<ThemeDraft, "nameZh" | "nameEn">>) => void;
  onBase: (presetId: string) => void;
  onSave: () => void;
  onSaveAsNew: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** 可视化主题编辑器：暴露 ThemeSpec 18 字段全部旋钮，修改实时反映到主预览。 */
export default function ThemeEditor({
  lang,
  presets,
  draft,
  onSpec,
  onMeta,
  onBase,
  onSave,
  onSaveAsNew,
  onDelete,
  onClose,
}: Props) {
  const t = (k: string) => tr(lang, k);
  const s = draft.spec;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sel = (label: string, value: string, opts: [string, string][], on: (v: string) => void) => (
    <label className="te-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => on(e.target.value)}>
        {opts.map(([v, key]) => (
          <option key={v} value={v}>{t(key)}</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="modal-mask" onMouseDown={onClose}>
      <div className="modal theme-editor" onMouseDown={(e) => e.stopPropagation()}>
        <div className="help-head">
          <h2>{t("teTitle")}</h2>
          <button className="icon-btn" title={t("close")} onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </div>
        <p className="help-sub">{t("teHint")}</p>

        <div className="te-body">
          <div className="te-col">
            <label className="te-field">
              <span>{t("teBasePreset")}</span>
              <select defaultValue="" onChange={(e) => e.target.value && onBase(e.target.value)}>
                <option value="" disabled>{t("teLoadPreset")}</option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>{lang === "zh" ? p.name_zh : p.name_en}</option>
                ))}
              </select>
            </label>

            <div className="te-grid">
              {sel(t("teHeading"), s.head, HEADS, (v) => onSpec({ head: v }))}
              {sel(t("teQuote"), s.quote, QUOTES, (v) => onSpec({ quote: v }))}
              {sel(t("teTable"), s.table, TABLES, (v) => onSpec({ table: v }))}
              {sel(t("teDivider"), s.rule, RULES, (v) => onSpec({ rule: v }))}
            </div>

            <div className="te-grid">
              <label className="te-field">
                <span>{t("teLineHeight")}</span>
                <input
                  type="number" min={1.2} max={2.4} step={0.05}
                  value={s.lh}
                  onChange={(e) => onSpec({ lh: e.target.value })}
                />
              </label>
              <label className="te-check">
                <input type="checkbox" checked={s.indent} onChange={(e) => onSpec({ indent: e.target.checked })} />
                <span>{t("teIndent")}</span>
              </label>
            </div>

            <div className="te-colors">
              {COLORS.map((c) => {
                const value = s[c.key];
                return (
                  <label className="te-color" key={c.key}>
                    <input
                      type="color"
                      value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
                      onChange={(e) => onSpec({ [c.key]: e.target.value } as Partial<ThemeSpec>)}
                    />
                    <span>{t(c.labelKey)}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="te-col te-meta">
            <label className="te-field">
              <span>{t("teNameZh")}</span>
              <input value={draft.nameZh} onChange={(e) => onMeta({ nameZh: e.target.value })} />
            </label>
            <label className="te-field">
              <span>{t("teNameEn")}</span>
              <input value={draft.nameEn} onChange={(e) => onMeta({ nameEn: e.target.value })} />
            </label>
          </div>
        </div>

        <div className="modal-actions">
          {draft.id && (
            <button className="danger" onClick={onDelete}>{t("remove")}</button>
          )}
          <button className="ghost" onClick={onClose}>{t("cancel")}</button>
          {draft.id && (
            <button className="ghost" onClick={onSave}>{t("teSaveChanges")}</button>
          )}
          <button className="primary" onClick={onSaveAsNew}>
            {draft.id ? t("teSaveAsNew") : t("teSaveAsTheme")}
          </button>
        </div>
      </div>
    </div>
  );
}
