/**
 * localStorage 持久化：配置（mwmd-web:config）与文档草稿（mwmd-web:docs）。
 * JSON 解析失败安全回退默认值；写入异常（配额/隐私模式）try/catch 兜底并返回 false。
 */
import { defaultParams, sanitized, themeSpecFromPreset } from "../render/themes.ts";
import type { CustomTheme, ThemeParams, ThemeSpec } from "../render/types.ts";

export const CONFIG_KEY = "mwmd-web:config";
export const DOCS_KEY = "mwmd-web:docs";

export interface DocState {
  id: string;              // "draft:<uuid>" | "fs:<root>/<relative>" | "file:<uuid>"
  name: string;            // 含扩展名，如 "article.md"
  md: string;              // 当前编辑器内容
  savedMd: string;         // 已落盘/已存草稿基线，派生 dirty
  encoding: "utf8";        // Web 统一 UTF-8
  dirty: boolean;
  handleKey?: string;      // 指向 FSA 句柄表的键（虚拟路径）
  mtime?: number;
}

export interface Config {
  locale: "zh-CN" | "en-US";
  theme: string;                                  // "default" | "custom:<id>"
  editor_theme: "light" | "dark" | "system";
  ui_font_family: "sans" | "serif" | "mono";
  ui_font_size: number;
  wx_dark: boolean;                               // 会话内覆盖值，启动由 resolvedTheme 派生
  params: ThemeParams;
  custom_themes: CustomTheme[];
  open_doc_ids: string[];
  active_doc_id: string | null;
}

export function defaultConfig(): Config {
  return {
    locale: "zh-CN",
    theme: "default",
    editor_theme: "light",
    ui_font_family: "sans",
    ui_font_size: 13,
    wx_dark: false,
    params: defaultParams(),
    custom_themes: [],
    open_doc_ids: [],
    active_doc_id: null,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asString(v: unknown, fallback: string): string {
  return typeof v === "string" ? v : fallback;
}

function parseParams(v: unknown): ThemeParams {
  const base = defaultParams();
  if (!isRecord(v)) return base;
  const fontSize = typeof v.font_size === "number" && Number.isFinite(v.font_size)
    ? Math.min(20, Math.max(14, Math.round(v.font_size)))
    : base.font_size;
  return {
    font_family: asString(v.font_family, base.font_family),
    font_size: fontSize,
    align: asString(v.align, base.align),
  };
}

function parseCustomThemes(v: unknown): CustomTheme[] {
  if (!Array.isArray(v)) return [];
  const out: CustomTheme[] = [];
  for (const item of v) {
    if (!isRecord(item) || !isRecord(item.spec)) continue;
    const id = asString(item.id, "");
    if (!id) continue;
    const raw = item.spec as unknown as ThemeSpec;
    const spec = sanitized(themeSpecFromPreset("default"));
    for (const key of [
      "head", "quote", "table", "rule", "indent", "lh", "accent", "soft", "head_c", "link",
      "code_bg", "code_fg", "inline_bg", "inline_fg", "border", "ph_border", "ph_bg", "ph_fg",
    ] as (keyof ThemeSpec)[]) {
      const val = raw[key];
      if (typeof val === typeof spec[key]) {
        (spec as unknown as Record<string, unknown>)[key] = val;
      }
    }
    out.push({
      id,
      name_zh: asString(item.name_zh, id),
      name_en: asString(item.name_en, id),
      spec: sanitized(spec),
    });
  }
  return out;
}

/** 读取并校验配置；JSON 损坏或字段非法时安全回退默认项。 */
export function loadConfig(): Config {
  const base = defaultConfig();
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return base;
    const obj: unknown = JSON.parse(raw);
    if (!isRecord(obj)) return base;
    const editorTheme = obj.editor_theme;
    const uiFont = obj.ui_font_family;
    return {
      locale: obj.locale === "en-US" ? "en-US" : "zh-CN",
      theme: asString(obj.theme, base.theme),
      editor_theme: editorTheme === "dark" || editorTheme === "system" ? editorTheme : "light",
      ui_font_family: uiFont === "serif" || uiFont === "mono" ? uiFont : "sans",
      ui_font_size: typeof obj.ui_font_size === "number" && Number.isFinite(obj.ui_font_size)
        ? Math.min(16, Math.max(12, Math.round(obj.ui_font_size)))
        : base.ui_font_size,
      // wx_dark 持久化兼容，但启动时由 resolvedTheme 派生，不独立恢复。
      wx_dark: Boolean(obj.wx_dark),
      params: parseParams(obj.params),
      custom_themes: parseCustomThemes(obj.custom_themes),
      open_doc_ids: Array.isArray(obj.open_doc_ids) ? obj.open_doc_ids.filter((x): x is string => typeof x === "string") : [],
      active_doc_id: typeof obj.active_doc_id === "string" ? obj.active_doc_id : null,
    };
  } catch {
    return base;
  }
}

/** 写入配置；返回 false 表示配额不足或存储不可用。 */
export function saveConfig(cfg: Config): boolean {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

/** 读取文档草稿数组；损坏时回退空列表。 */
export function loadDocs(): DocState[] {
  try {
    const raw = localStorage.getItem(DOCS_KEY);
    if (!raw) return [];
    const obj: unknown = JSON.parse(raw);
    if (!Array.isArray(obj)) return [];
    const out: DocState[] = [];
    for (const item of obj) {
      if (!isRecord(item)) continue;
      const id = asString(item.id, "");
      if (!id) continue;
      const md = asString(item.md, "");
      const savedMd = asString(item.savedMd, "");
      out.push({
        id,
        name: asString(item.name, "Untitled.md"),
        md,
        savedMd,
        encoding: "utf8",
        dirty: md !== savedMd,
        handleKey: typeof item.handleKey === "string" ? item.handleKey : undefined,
        mtime: typeof item.mtime === "number" ? item.mtime : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** 写入文档草稿；返回 false 表示配额不足或存储不可用。 */
export function saveDocs(docs: DocState[]): boolean {
  try {
    localStorage.setItem(DOCS_KEY, JSON.stringify(docs));
    return true;
  } catch {
    return false;
  }
}
