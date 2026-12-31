/**
 * 17 套预设主题与主题构造管线：逐字移植自 Rust `src-tauri/src/render/mod.rs`。
 * 18 字段规格（L51–186）、8×6 标题阶梯（L190–318）、圆角/引用/表格/分隔线、
 * 颜色清洗、全局参数追加（L800–863）全部保持与事实源一致。
 */
import type {
  HeadStyleToken,
  QuoteStyleToken,
  RuleStyleToken,
  TableStyleToken,
  Theme,
  ThemeMeta,
  ThemeParams,
  ThemeSpec,
} from "./types.ts";

/** 内部规格（与 Rust `Spec<'a>` 对应，版式使用枚举 token）。 */
interface InternalSpec {
  head: HeadStyleToken;
  quote: QuoteStyleToken;
  table: TableStyleToken;
  rule: RuleStyleToken;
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

/** 预设主题规格表：逐字抄录 Rust `preset_spec`（L51–186），未知 id 回退 default 活力橙。 */
export function presetSpec(id: string): InternalSpec {
  switch (id) {
    // ---------- 配色主题 ----------
    case "wechat":
      return {
        head: "pill", quote: "bar", table: "grid", rule: "solid",
        indent: false, lh: "1.75",
        accent: "#07c160", soft: "#eafaf1", head_c: "#1a1a1a", link: "#576b95",
        code_bg: "#282c34", code_fg: "#abb2bf", inline_bg: "#eef7f1", inline_fg: "#0a7a43",
        border: "#d7ece0", ph_border: "#07c160", ph_bg: "#eafaf1", ph_fg: "#0a7a43",
      };
    case "minimal":
      return {
        head: "underline", quote: "rule", table: "three_line", rule: "solid",
        indent: false, lh: "1.7",
        accent: "#333333", soft: "#f5f5f5", head_c: "#000000", link: "#000000",
        code_bg: "#f5f5f5", code_fg: "#333333", inline_bg: "#f2f2f2", inline_fg: "#333333",
        border: "#cccccc", ph_border: "#999999", ph_bg: "#f5f5f5", ph_fg: "#333333",
      };
    case "purple":
      return {
        head: "block", quote: "card", table: "grid", rule: "solid",
        indent: false, lh: "1.75",
        accent: "#7c3aed", soft: "#f5f0ff", head_c: "#241a3a", link: "#7c3aed",
        code_bg: "#241f31", code_fg: "#dcd6f0", inline_bg: "#f3eeff", inline_fg: "#6d28d9",
        border: "#ddd3f2", ph_border: "#7c3aed", ph_bg: "#f5f0ff", ph_fg: "#5b21b6",
      };
    case "teal":
      return {
        head: "bar", quote: "bar", table: "striped", rule: "solid",
        indent: false, lh: "1.75",
        accent: "#0d9488", soft: "#e9f7f5", head_c: "#10312e", link: "#0f766e",
        code_bg: "#16282a", code_fg: "#cfe9e5", inline_bg: "#e6f4f2", inline_fg: "#0f766e",
        border: "#cfe6e2", ph_border: "#0d9488", ph_bg: "#e9f7f5", ph_fg: "#0f766e",
      };
    case "crimson":
      return {
        head: "pill", quote: "card", table: "grid", rule: "dashed",
        indent: false, lh: "1.75",
        accent: "#e11d48", soft: "#fdeef2", head_c: "#33121c", link: "#be123c",
        code_bg: "#2a1a1e", code_fg: "#f0d6dc", inline_bg: "#fdeaef", inline_fg: "#be123c",
        border: "#f0d3da", ph_border: "#e11d48", ph_bg: "#fdeef2", ph_fg: "#be123c",
      };
    case "forest":
      return {
        head: "underline", quote: "bar", table: "three_line", rule: "solid",
        indent: false, lh: "1.8",
        accent: "#2f855a", soft: "#ecf7f0", head_c: "#14301f", link: "#276749",
        code_bg: "#1b2a20", code_fg: "#d3e9da", inline_bg: "#e8f4ec", inline_fg: "#276749",
        border: "#d2e7da", ph_border: "#2f855a", ph_bg: "#ecf7f0", ph_fg: "#276749",
      };
    case "morandi":
      return {
        head: "bracket", quote: "rule", table: "grid", rule: "solid",
        indent: false, lh: "1.85",
        accent: "#a98467", soft: "#f4efe9", head_c: "#4a4238", link: "#8a7259",
        code_bg: "#2e2a26", code_fg: "#e3dcd2", inline_bg: "#efe9e1", inline_fg: "#7c6650",
        border: "#e0d7cb", ph_border: "#a98467", ph_bg: "#f4efe9", ph_fg: "#7c6650",
      };

    // ---------- 出版风格主题 ----------
    case "business":
      return {
        head: "bracket", quote: "bar", table: "striped", rule: "solid",
        indent: false, lh: "1.7",
        accent: "#2f5597", soft: "#eef2f9", head_c: "#1f2937", link: "#2f5597",
        code_bg: "#232a36", code_fg: "#d7dde8", inline_bg: "#eef2f9", inline_fg: "#2f5597",
        border: "#d3dbe8", ph_border: "#2f5597", ph_bg: "#eef2f9", ph_fg: "#2f5597",
      };
    case "tech":
      return {
        head: "block", quote: "card", table: "striped", rule: "solid",
        indent: false, lh: "1.7",
        accent: "#2f6fed", soft: "#eef3fe", head_c: "#16233d", link: "#2f6fed",
        code_bg: "#1e2430", code_fg: "#d6deeb", inline_bg: "#eef1f6", inline_fg: "#2f6fed",
        border: "#d5dcec", ph_border: "#2f6fed", ph_bg: "#eef3fe", ph_fg: "#1e40af",
      };
    case "academic":
      return {
        head: "academic", quote: "rule", table: "three_line", rule: "solid",
        indent: false, lh: "1.85",
        accent: "#2c5282", soft: "#eef2f8", head_c: "#1a202c", link: "#2c5282",
        code_bg: "#232a36", code_fg: "#dbe2ee", inline_bg: "#eef2f8", inline_fg: "#2c5282",
        border: "#d3dae6", ph_border: "#2c5282", ph_bg: "#eef2f8", ph_fg: "#2c5282",
      };
    case "research":
      return {
        head: "underline", quote: "card", table: "three_line", rule: "solid",
        indent: false, lh: "1.75",
        accent: "#0369a1", soft: "#e8f3fa", head_c: "#0c2233", link: "#0369a1",
        code_bg: "#0f1b26", code_fg: "#cfe3f0", inline_bg: "#e8f3fa", inline_fg: "#0369a1",
        border: "#cfe1ee", ph_border: "#0369a1", ph_bg: "#e8f3fa", ph_fg: "#0369a1",
      };
    case "workplace":
      return {
        head: "bar", quote: "card", table: "striped", rule: "solid",
        indent: false, lh: "1.75",
        accent: "#4f46e5", soft: "#eef0fe", head_c: "#1e1b4b", link: "#4f46e5",
        code_bg: "#1f2233", code_fg: "#dcdff5", inline_bg: "#eef0fe", inline_fg: "#4338ca",
        border: "#d6d9f5", ph_border: "#4f46e5", ph_bg: "#eef0fe", ph_fg: "#4338ca",
      };
    case "report":
      return {
        head: "bar", quote: "bar", table: "striped", rule: "double",
        indent: false, lh: "1.7",
        accent: "#1d4ed8", soft: "#eaf0fe", head_c: "#111827", link: "#1d4ed8",
        code_bg: "#1f2637", code_fg: "#dbe4f5", inline_bg: "#eaf0fe", inline_fg: "#1d4ed8",
        border: "#d2dcf2", ph_border: "#1d4ed8", ph_bg: "#eaf0fe", ph_fg: "#1d4ed8",
      };
    case "paper":
      return {
        head: "academic", quote: "rule", table: "three_line", rule: "solid",
        indent: true, lh: "1.9",
        accent: "#3f3f46", soft: "#f2f2f3", head_c: "#18181b", link: "#3f3f46",
        code_bg: "#27272a", code_fg: "#e4e4e7", inline_bg: "#f2f2f3", inline_fg: "#3f3f46",
        border: "#dcdcdf", ph_border: "#3f3f46", ph_bg: "#f2f2f3", ph_fg: "#3f3f46",
      };
    case "magazine":
      return {
        head: "magazine", quote: "card", table: "striped", rule: "dashed",
        indent: false, lh: "1.7",
        accent: "#db2777", soft: "#fdecf3", head_c: "#1f2937", link: "#be185d",
        code_bg: "#2a1c26", code_fg: "#f3d9e6", inline_bg: "#fdecf3", inline_fg: "#be185d",
        border: "#f2d5e2", ph_border: "#db2777", ph_bg: "#fdecf3", ph_fg: "#be185d",
      };
    case "book":
      return {
        head: "book", quote: "rule", table: "grid", rule: "solid",
        indent: true, lh: "1.95",
        accent: "#8a5a2b", soft: "#f5efe6", head_c: "#3f2d1c", link: "#8a5a2b",
        code_bg: "#2e2a26", code_fg: "#e6ddcd", inline_bg: "#f5efe6", inline_fg: "#7c5326",
        border: "#e0d6c5", ph_border: "#8a5a2b", ph_bg: "#f5efe6", ph_fg: "#7c5326",
      };
    // default · 活力橙（未知 id 的兜底）
    default:
      return {
        head: "bar", quote: "bar", table: "grid", rule: "solid",
        indent: false, lh: "1.75",
        accent: "#ff6a00", soft: "#fff3ea", head_c: "#1a1a1a", link: "#576b95",
        code_bg: "#282c34", code_fg: "#abb2bf", inline_bg: "#fff1e6", inline_fg: "#c2410c",
        border: "#dddddd", ph_border: "#ff8a3d", ph_bg: "#fff6ef", ph_fg: "#b3541e",
      };
  }
}

/** 生成 H1–H6 六级标题：8 版式 × 6 级独立阶梯，逐字平移 Rust `headings`（L250–318）。 */
export function headings(kind: HeadStyleToken, accent: string, head: string, soft: string, border: string): [string, string, string, string, string, string] {
  const dim = "#98a0ab";
  switch (kind) {
    case "bar":
      return [
        `font-size:26px;font-weight:bold;color:${head};text-align:center;letter-spacing:1px;margin:30px 0 18px;`,
        `font-size:22px;font-weight:bold;color:${accent};border-left:5px solid ${accent};background:${soft};padding:6px 0 6px 12px;line-height:1.4;margin:28px 0 14px;`,
        `font-size:19px;font-weight:bold;color:${head};border-left:3px solid ${accent};padding-left:10px;margin:24px 0 12px;`,
        `font-size:17px;font-weight:bold;color:${accent};margin:20px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${head};letter-spacing:0.5px;margin:18px 0 8px;`,
        `font-size:14px;font-weight:bold;color:${dim};letter-spacing:1px;margin:16px 0 8px;`,
      ];
    case "underline":
      return [
        `font-size:26px;font-weight:bold;color:${head};text-align:center;letter-spacing:1px;margin:30px 0 18px;`,
        `font-size:22px;font-weight:bold;color:${head};border-bottom:2px solid ${accent};padding-bottom:8px;margin:28px 0 14px;`,
        `font-size:19px;font-weight:bold;color:${accent};border-bottom:1px solid ${border};padding-bottom:6px;margin:24px 0 12px;`,
        `font-size:17px;font-weight:bold;color:${head};margin:20px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${accent};margin:18px 0 8px;`,
        `font-size:14px;font-weight:bold;color:${dim};letter-spacing:1px;margin:16px 0 8px;`,
      ];
    case "block":
      return [
        `font-size:26px;font-weight:bold;color:#ffffff;background:${accent};text-align:center;padding:12px 16px;border-radius:8px;letter-spacing:1px;margin:30px 0 18px;`,
        `font-size:21px;font-weight:bold;color:#ffffff;background:${accent};padding:8px 14px;border-radius:6px;margin:28px 0 14px;`,
        `font-size:19px;font-weight:bold;color:${accent};background:${soft};padding:6px 12px;border-radius:6px;margin:24px 0 12px;`,
        `font-size:17px;font-weight:bold;color:${head};border-left:4px solid ${accent};padding-left:10px;margin:20px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${accent};margin:18px 0 8px;`,
        `font-size:14px;font-weight:bold;color:${dim};letter-spacing:1px;margin:16px 0 8px;`,
      ];
    case "pill":
      return [
        `font-size:26px;font-weight:bold;color:${head};text-align:center;letter-spacing:1px;margin:30px 0 18px;`,
        `font-size:21px;font-weight:bold;color:${accent};background:${soft};text-align:center;padding:9px 18px;border-radius:14px;margin:28px 0 14px;`,
        `font-size:19px;font-weight:bold;color:${accent};background:${soft};padding:5px 12px;border-radius:10px;margin:24px 0 12px;`,
        `font-size:17px;font-weight:bold;color:${head};border-left:4px solid ${accent};border-radius:2px;padding-left:10px;margin:20px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${accent};margin:18px 0 8px;`,
        `font-size:14px;font-weight:bold;color:${dim};letter-spacing:1px;margin:16px 0 8px;`,
      ];
    case "bracket":
      return [
        `font-size:26px;font-weight:bold;color:${head};text-align:center;letter-spacing:2px;margin:30px 0 18px;`,
        `font-size:21px;font-weight:bold;color:${head};text-align:center;border-top:1px solid ${accent};border-bottom:1px solid ${accent};padding:8px 0;letter-spacing:1px;margin:28px 0 14px;`,
        `font-size:19px;font-weight:bold;color:${accent};border-bottom:1px dotted ${border};padding-bottom:5px;margin:24px 0 12px;`,
        `font-size:17px;font-weight:bold;color:${head};letter-spacing:0.5px;margin:20px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${accent};margin:18px 0 8px;`,
        `font-size:14px;font-weight:bold;color:${dim};letter-spacing:1px;margin:16px 0 8px;`,
      ];
    case "academic":
      return [
        `font-size:24px;font-weight:bold;color:${head};text-align:center;letter-spacing:0.5px;margin:32px 0 20px;`,
        `font-size:20px;font-weight:bold;color:${head};border-bottom:1px solid ${border};padding-bottom:6px;margin:28px 0 14px;`,
        `font-size:17px;font-weight:bold;font-style:italic;color:${head};margin:24px 0 12px;`,
        `font-size:15px;font-weight:bold;color:${accent};margin:20px 0 10px;`,
        `font-size:14px;font-weight:bold;color:${head};margin:18px 0 8px;`,
        `font-size:13px;font-weight:bold;color:${dim};letter-spacing:1px;margin:16px 0 8px;`,
      ];
    case "magazine":
      return [
        `font-size:30px;font-weight:bold;color:${accent};line-height:1.2;letter-spacing:0.5px;margin:30px 0 18px;`,
        `font-size:24px;font-weight:bold;color:${head};border-bottom:3px solid ${accent};padding-bottom:6px;margin:28px 0 14px;`,
        `font-size:20px;font-weight:bold;color:${accent};margin:24px 0 12px;`,
        `font-size:17px;font-weight:bold;color:${head};border-left:4px solid ${accent};padding-left:10px;margin:20px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${accent};letter-spacing:0.5px;margin:18px 0 8px;`,
        `font-size:13px;font-weight:bold;color:${dim};letter-spacing:1.5px;margin:16px 0 8px;`,
      ];
    case "book":
      return [
        `font-size:28px;font-weight:bold;color:${head};text-align:center;letter-spacing:2px;margin:34px 0 22px;`,
        `font-size:22px;font-weight:bold;color:${head};text-align:center;border-bottom:1px solid ${border};padding-bottom:8px;margin:30px 0 16px;`,
        `font-size:19px;font-weight:bold;color:${accent};margin:26px 0 12px;`,
        `font-size:17px;font-weight:bold;font-style:italic;color:${head};margin:22px 0 10px;`,
        `font-size:15px;font-weight:bold;color:${accent};margin:18px 0 8px;`,
        `font-size:14px;font-style:italic;color:${dim};margin:16px 0 8px;`,
      ];
  }
}

/** 形状语言：与 Rust `radius`（L321–328）一致。 */
export function radius(h: HeadStyleToken): number {
  switch (h) {
    case "block":
    case "pill":
      return 10;
    case "bar":
    case "bracket":
    case "magazine":
      return 4;
    case "underline":
    case "academic":
      return 2;
    case "book":
      return 6;
  }
}

/** 引用块 3 版式：与 Rust `quote_style`（L330–345）一致。 */
export function quoteStyle(q: QuoteStyleToken, accent: string, soft: string, border: string, r: number): string {
  switch (q) {
    case "bar":
      return `border-left:4px solid ${accent};background:${soft};color:#5a6069;padding:10px 14px;border-radius:${r}px;margin:16px 0;`;
    case "card":
      return `border:1px solid ${border};background:${soft};color:#5a6069;padding:12px 16px;border-radius:${r + 2}px;margin:18px 0;font-style:italic;`;
    case "rule":
      return `border-top:1px solid ${border};border-bottom:1px solid ${border};color:#6a7079;padding:12px 6px;margin:18px 0;font-style:italic;text-align:center;`;
  }
}

/** 分隔线 3 版式：与 Rust `rule_style`（L347–353）一致。 */
export function ruleStyle(r: RuleStyleToken, border: string): string {
  switch (r) {
    case "solid":
      return `border:none;border-top:1px solid ${border};margin:24px 0;`;
    case "dashed":
      return `border:none;border-top:1px dashed ${border};margin:24px 0;`;
    case "double":
      return `border:none;border-top:3px double ${border};margin:26px 0;`;
  }
}

/** 表格 3 版式 + 隔行底色 td_alt：与 Rust `table_style`（L356–378）一致。 */
export function tableStyle(
  tb: TableStyleToken,
  accent: string,
  soft: string,
  head_c: string,
  border: string
): [string, string, string, string] {
  switch (tb) {
    case "grid": {
      const table = `border-collapse:collapse;width:100%;margin:16px 0;border:1px solid ${border};`;
      const th = `border:1px solid ${border};background:${soft};padding:8px 10px;text-align:left;font-weight:bold;color:${head_c};`;
      const td = `border:1px solid ${border};padding:8px 10px;`;
      return [table, th, td, td];
    }
    case "striped": {
      const table = `border-collapse:collapse;width:100%;margin:16px 0;border:1px solid ${border};`;
      const th = `border:1px solid ${border};background:${accent};color:#ffffff;padding:8px 10px;text-align:left;font-weight:bold;`;
      const td = `border:1px solid ${border};padding:8px 10px;background:#ffffff;`;
      const td_alt = `border:1px solid ${border};padding:8px 10px;background:${soft};`;
      return [table, th, td, td_alt];
    }
    case "three_line": {
      const table = `border-collapse:collapse;width:100%;margin:18px 0;border-top:2px solid ${head_c};border-bottom:2px solid ${head_c};`;
      const th = `border:none;border-bottom:1px solid ${head_c};padding:8px 10px;text-align:left;font-weight:bold;color:${head_c};`;
      const td = "border:none;padding:8px 10px;";
      return [table, th, td, td];
    }
  }
}

/** 判断底色是否为深色（相对亮度 < 0.5）；非法/多字节串解析失败返回 true。 */
export function isDarkHex(hex: string): boolean {
  const h = hex.replace(/^#+/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return true;
  const v = parseInt(h, 16);
  const chan = (shift: number): number => (v >> shift) & 0xff;
  const lum = (0.299 * chan(16) + 0.587 * chan(8) + 0.114 * chan(0)) / 255.0;
  return lum < 0.5;
}

/** 颜色规格合法性：必须是 `#rrggbb`（允许无前导 #，与 Rust is_hex6 一致）。 */
export function isHex6(v: string): boolean {
  const h = v.startsWith("#") ? v.slice(1) : v;
  return h.length === 6 && /^[0-9a-fA-F]{6}$/.test(h);
}

/** 由内部规格构造整套内联样式主题：逐字平移 Rust `build`（L448–486）。 */
export function build(s: InternalSpec): Theme {
  const [h1, h2, h3, h4, h5, h6] = headings(s.head, s.accent, s.head_c, s.soft, s.border);
  const r = radius(s.head);
  const [table, th, td, td_alt] = tableStyle(s.table, s.accent, s.soft, s.head_c, s.border);
  const p = `margin:12px 0;line-height:${s.lh};${s.indent ? "text-indent:2em;" : ""}`;
  return {
    h1, h2, h3, h4, h5, h6,
    p,
    strong: `color:${s.accent};font-weight:bold;`,
    em: "font-style:italic;",
    del: "text-decoration:line-through;color:#999999;",
    code_inline: `background:${s.inline_bg};color:${s.inline_fg};padding:2px 5px;border-radius:${Math.min(4, Math.max(3, r))}px;font-family:Consolas,monospace;font-size:14px;`,
    pre: `background:${s.code_bg};color:${s.code_fg};padding:14px;border-radius:${r + 2}px;overflow:auto;font-family:Consolas,'Liberation Mono',Menlo,monospace;font-size:14px;line-height:1.6;margin:16px 0;`,
    code: "font-family:Consolas,'Liberation Mono',Menlo,monospace;font-size:14px;",
    code_dark: isDarkHex(s.code_bg),
    blockquote: quoteStyle(s.quote, s.accent, s.soft, s.border, r),
    ul: "margin:12px 0;padding-left:24px;",
    ol: "margin:12px 0;padding-left:24px;",
    li: "margin:6px 0;line-height:1.75;",
    a: `color:${s.link};text-decoration:none;`,
    table,
    th,
    td,
    td_alt,
    hr: ruleStyle(s.rule, s.border),
    placeholder: `border:2px dashed ${s.ph_border};background:${s.ph_bg};color:${s.ph_fg};text-align:center;padding:16px;margin:16px 0;border-radius:${r + 2}px;`,
    placeholder_label: "margin:0;font-size:15px;font-weight:bold;",
    placeholder_caption: "margin:6px 0 0;font-size:12px;opacity:0.8;",
  };
}

/** 取预设主题（单一入口）：与 Rust `Theme::by_id` 一致。 */
export function themeById(id: string): Theme {
  return build(presetSpec(id));
}

/** 版式枚举 ↔ 字符串 token，与 Rust L490–556 一致。 */
export function headToken(h: HeadStyleToken): string {
  return h;
}
export function headFrom(s: string): HeadStyleToken {
  switch (s) {
    case "underline":
    case "block":
    case "pill":
    case "bracket":
    case "academic":
    case "magazine":
    case "book":
      return s;
    default:
      return "bar";
  }
}
export function quoteToken(q: QuoteStyleToken): string {
  return q;
}
export function quoteFrom(s: string): QuoteStyleToken {
  return s === "card" || s === "rule" ? s : "bar";
}
export function tableToken(t: TableStyleToken): string {
  return t;
}
export function tableFrom(s: string): TableStyleToken {
  return s === "striped" || s === "three_line" ? s : "grid";
}
export function ruleToken(r: RuleStyleToken): string {
  return r;
}
export function ruleFrom(s: string): RuleStyleToken {
  return s === "dashed" || s === "double" ? s : "solid";
}

/** 从预设 id 取一份可编辑副本：与 Rust `ThemeSpec::from_preset`（L584–606）一致。 */
export function themeSpecFromPreset(id: string): ThemeSpec {
  const s = presetSpec(id);
  return {
    head: headToken(s.head),
    quote: quoteToken(s.quote),
    table: tableToken(s.table),
    rule: ruleToken(s.rule),
    indent: s.indent,
    lh: s.lh,
    accent: s.accent,
    soft: s.soft,
    head_c: s.head_c,
    link: s.link,
    code_bg: s.code_bg,
    code_fg: s.code_fg,
    inline_bg: s.inline_bg,
    inline_fg: s.inline_fg,
    border: s.border,
    ph_border: s.ph_border,
    ph_bg: s.ph_bg,
    ph_fg: s.ph_fg,
  };
}

/** 默认规格 = default 预设。 */
export function defaultThemeSpec(): ThemeSpec {
  return themeSpecFromPreset("default");
}

/** 清洗外部来源规格：12 色必须 `#rrggbb`，lh 须 1.0–3.0，非法项回退 default 预设。 */
export function sanitized(spec: ThemeSpec): ThemeSpec {
  const base = defaultThemeSpec();
  const s: ThemeSpec = { ...spec };
  const colorKeys: (keyof ThemeSpec)[] = [
    "accent", "soft", "head_c", "link",
    "code_bg", "code_fg", "inline_bg", "inline_fg",
    "border", "ph_border", "ph_bg", "ph_fg",
  ];
  for (const key of colorKeys) {
    const val = s[key];
    if (typeof val !== "string" || !isHex6(val)) {
      (s as unknown as Record<string, unknown>)[key] = base[key];
    }
  }
  const trimmed = typeof spec.lh === "string" ? spec.lh.trim() : "";
  const strictNum = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  if (strictNum.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) {
      s.lh = n >= 1.0 && n <= 3.0 ? trimmed : Math.min(3.0, Math.max(1.0, n)).toFixed(2);
    } else {
      s.lh = base.lh;
    }
  } else {
    s.lh = base.lh;
  }
  // 与 Rust 一致：版式 token 的未知回退发生在 to_theme 的 head_from/quote_from/... 处，
  // sanitized 自身只收口颜色与行距，保留原始 token。
  return s;
}

/** 用清洗后的规格构造主题（不含全局参数）。 */
export function toTheme(spec: ThemeSpec): Theme {
  const s = sanitized(spec);
  return build({
    head: headFrom(s.head),
    quote: quoteFrom(s.quote),
    table: tableFrom(s.table),
    rule: ruleFrom(s.rule),
    indent: s.indent,
    lh: s.lh,
    accent: s.accent,
    soft: s.soft,
    head_c: s.head_c,
    link: s.link,
    code_bg: s.code_bg,
    code_fg: s.code_fg,
    inline_bg: s.inline_bg,
    inline_fg: s.inline_fg,
    border: s.border,
    ph_border: s.ph_border,
    ph_bg: s.ph_bg,
    ph_fg: s.ph_fg,
  });
}

/** 17 套主题元信息：与 Rust `available_themes`（L678–703）完全一致。 */
export function availableThemes(): ThemeMeta[] {
  const c = (id: string, name_zh: string, name_en: string, category: "color" | "publish"): ThemeMeta => ({
    id, name_zh, name_en, category,
  });
  return [
    // 配色主题
    c("default", "活力橙", "Vivid Orange", "color"),
    c("wechat", "微信绿", "WeChat Green", "color"),
    c("minimal", "极简黑白", "Minimal Mono", "color"),
    c("purple", "暗夜紫", "Royal Purple", "color"),
    c("teal", "清新青", "Fresh Teal", "color"),
    c("crimson", "暖阳红", "Warm Crimson", "color"),
    c("forest", "森林绿", "Forest Green", "color"),
    c("morandi", "莫兰迪", "Morandi Mist", "color"),
    // 出版风格主题
    c("business", "商务", "Business", "publish"),
    c("tech", "科技", "Tech", "publish"),
    c("academic", "学术", "Academic", "publish"),
    c("research", "科研", "Research", "publish"),
    c("workplace", "职场", "Workplace", "publish"),
    c("report", "报告", "Report", "publish"),
    c("paper", "论文", "Paper", "publish"),
    c("magazine", "杂志", "Magazine", "publish"),
    c("book", "书籍", "Book", "publish"),
  ];
}

/** 18 套字体栈：与 Rust `font_stack`（L800–821）逐字对齐。 */
export function fontStack(token: string): string {
  switch (token) {
    case "serif":
      return "Georgia,'Times New Roman','Songti SC','SimSun',serif";
    case "mono":
      return "Consolas,'Courier New',monospace";
    case "kai":
      return "'Kaiti SC','KaiTi','STKaiti',serif";
    case "song":
      return "'Songti SC','SimSun',serif";
    case "hei":
      return "'Heiti SC','SimHei','Microsoft YaHei',sans-serif";
    case "fangsong":
      return "'FangSong','STFangsong','FangSong_GB2312',serif";
    case "yahei":
      return "'Microsoft YaHei','微软雅黑','PingFang SC',sans-serif";
    case "pingfang":
      return "'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";
    case "arial":
      return "Arial,Helvetica,'PingFang SC','Microsoft YaHei',sans-serif";
    case "georgia":
      return "Georgia,'Times New Roman',serif";
    case "times":
      return "'Times New Roman',Times,serif";
    case "verdana":
      return "Verdana,Geneva,Tahoma,sans-serif";
    case "tahoma":
      return "Tahoma,Verdana,'Segoe UI',sans-serif";
    case "trebuchet":
      return "'Trebuchet MS','Lucida Grande',sans-serif";
    case "courier":
      return "'Courier New',Courier,monospace";
    case "consolas":
      return "Consolas,'Cascadia Mono','Courier New',monospace";
    case "cambria":
      return "Cambria,Georgia,serif";
    default:
      return "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif";
  }
}

/** 全局对齐值：与 Rust `align_css`（L823–830）一致。 */
export function alignCss(a: string): string {
  switch (a) {
    case "center":
    case "right":
    case "justify":
      return a;
    default:
      return "left";
  }
}

/** 默认全局参数：与 Rust `ThemeParams::default`（L790–798）一致。 */
export function defaultParams(): ThemeParams {
  return { font_family: "sans", font_size: 16, align: "left" };
}

/** 全局排版参数以内联样式追加到相关元素末尾：与 Rust `apply_params`（L835–853）一致。 */
export function applyParams(t: Theme, p: ThemeParams): Theme {
  const ff = `font-family:${fontStack(p.font_family)};`;
  const fs = `font-size:${p.font_size}px;`;
  const al = `text-align:${alignCss(p.align)};`;
  return {
    ...t,
    p: `${t.p}${ff}${fs}${al}`,
    li: `${t.li}${ff}${fs}`,
    blockquote: `${t.blockquote}${ff}`,
    td: `${t.td}${ff}`,
    td_alt: `${t.td_alt}${ff}`,
    th: `${t.th}${ff}`,
    h1: `${t.h1}${ff}`,
    h2: `${t.h2}${ff}`,
    h3: `${t.h3}${ff}`,
    h4: `${t.h4}${ff}`,
    h5: `${t.h5}${ff}`,
    h6: `${t.h6}${ff}`,
  };
}

/** 按 id 取预设主题并叠加全局参数。 */
export function themed(id: string, p: ThemeParams = defaultParams()): Theme {
  return applyParams(themeById(id), p);
}

/** 按自定义规格构造主题（先清洗）并叠加全局参数。 */
export function themedSpec(spec: ThemeSpec, p: ThemeParams = defaultParams()): Theme {
  return applyParams(toTheme(spec), p);
}
