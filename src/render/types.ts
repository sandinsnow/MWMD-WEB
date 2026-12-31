/**
 * 渲染核心类型定义：与 Rust `src-tauri/src/render/mod.rs` 及 pulldown-cmark::Event 对齐。
 * 本文件与 src/render/** 全部为纯 TypeScript，零 DOM 依赖，可被 Node 22 直接导入执行断言。
 */

/** 标题版式 token（与 Rust HeadStyle 枚举一一对应）。 */
export type HeadStyleToken =
  | "bar"
  | "underline"
  | "block"
  | "pill"
  | "bracket"
  | "academic"
  | "magazine"
  | "book";

/** 引用块版式 token（与 Rust QuoteStyle 枚举一一对应）。 */
export type QuoteStyleToken = "bar" | "card" | "rule";

/** 表格版式 token（与 Rust TableStyle 枚举一一对应）。 */
export type TableStyleToken = "grid" | "striped" | "three_line";

/** 分隔线版式 token（与 Rust RuleStyle 枚举一一对应）。 */
export type RuleStyleToken = "solid" | "dashed" | "double";

/** 主题规格：Rust `ThemeSpec` 的 18 个字段逐字对应，可 JSON 序列化。 */
export interface ThemeSpec {
  head: string;
  quote: string;
  table: string;
  rule: string;
  indent: boolean;
  lh: string;
  accent: string;
  soft: string;
  head_c: string;
  link: string;
  code_bg: string;
  code_fg: string;
  inline_bg: string;
  inline_fg: string;
  border: string;
  ph_border: string;
  ph_bg: string;
  ph_fg: string;
}

/** 主题：元素 → 内联样式串，与 Rust `Theme` 的 28 个字段一一对应。 */
export interface Theme {
  h1: string;
  h2: string;
  h3: string;
  h4: string;
  h5: string;
  h6: string;
  p: string;
  strong: string;
  em: string;
  del: string;
  code_inline: string;
  pre: string;
  code: string;
  code_dark: boolean;
  blockquote: string;
  ul: string;
  ol: string;
  li: string;
  a: string;
  table: string;
  th: string;
  td: string;
  td_alt: string;
  hr: string;
  placeholder: string;
  placeholder_label: string;
  placeholder_caption: string;
}

/** 全局排版参数：字体 / 正文字号 / 对齐，与 Rust `ThemeParams` 对应。 */
export interface ThemeParams {
  font_family: string;
  font_size: number;
  align: string;
}

/** 主题元信息，与 Rust `ThemeMeta` 对应。 */
export interface ThemeMeta {
  id: string;
  name_zh: string;
  name_en: string;
  category: "color" | "publish";
}

/** 自定义主题（与 Rust Config.custom_themes 存储格式兼容）。 */
export interface CustomTheme {
  id: string;
  name_zh: string;
  name_en: string;
  spec: ThemeSpec;
}

/** 主题编辑器草稿。 */
export interface ThemeDraft {
  id: string | null;
  nameZh: string;
  nameEn: string;
  spec: ThemeSpec;
}

/** 与 pulldown-cmark::Tag 对应的开始标签。 */
export type MdTag =
  | { kind: "Heading"; level: number }
  | { kind: "Paragraph" }
  | { kind: "FootnoteDefinition"; label: string }
  | { kind: "Strong" }
  | { kind: "Emphasis" }
  | { kind: "Strikethrough" }
  | { kind: "CodeBlock"; info: string }
  | { kind: "Link"; destUrl: string }
  | { kind: "Image"; destUrl: string }
  | { kind: "List"; start: number | null }
  | { kind: "Item" }
  | { kind: "BlockQuote" }
  | { kind: "Table" }
  | { kind: "TableHead" }
  | { kind: "TableRow" }
  | { kind: "TableCell" };

/** 与 pulldown-cmark::TagEnd 对应的结束标签种类。 */
export type MdTagEnd =
  | "Heading"
  | "Paragraph"
  | "FootnoteDefinition"
  | "Strong"
  | "Emphasis"
  | "Strikethrough"
  | "CodeBlock"
  | "Link"
  | "Image"
  | "ListOrdered"
  | "ListUnordered"
  | "Item"
  | "BlockQuote"
  | "TableHead"
  | "TableRow"
  | "TableCell"
  | "Table";

/** 与 pulldown-cmark::Event 对齐的事件流。 */
export type MdEvent =
  | { type: "Start"; tag: MdTag }
  | { type: "End"; tag: MdTagEnd }
  | { type: "Text"; text: string }
  | { type: "Code"; text: string }
  | { type: "FootnoteReference"; label: string }
  | { type: "SoftBreak" }
  | { type: "HardBreak" }
  | { type: "Rule" }
  | { type: "Html"; text: string }
  | { type: "InlineHtml"; text: string }
  | { type: "TaskListMarker"; checked: boolean };
