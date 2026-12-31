/**
 * 唯一渲染入口：预览 / 复制到公众号 / 导出 HTML 全部调用 `renderMarkdown(md, theme, params)`，
 * 保证三条路径输出字节一致。直接移植 Rust `render_markdown` 状态机（L882–1052）。
 * 零 DOM 依赖，纯字符串/数组运算，Node 22 可直接导入执行断言。
 */
import { highlightCode } from "./highlight.ts";
import { parseMarkdown } from "./markdown.ts";
import { defaultParams, themed, themedSpec } from "./themes.ts";
import type { MdEvent, Theme, ThemeParams, ThemeSpec } from "./types.ts";

/** 仅替换 & < >，与 Rust `escape_html`（L706–708）一致。 */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 属性转义：escapeHtml + " → &quot;，不多转义单引号。 */
export function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, "&quot;");
}

/**
 * 链接协议白名单：仅放行 http/https/mailto，其余（javascript:/data:/file:/vbscript: 等）降级为纯文本。
 * 先剔除 ASCII 控制字符与空白，防止 `java\tscript:` 绕过。
 */
export function safeHref(url: string): string | null {
  let cleaned = "";
  for (const c of url) {
    const code = c.charCodeAt(0);
    if (code > 0x20 && code !== 0x7f) cleaned += c;
  }
  const lower = cleaned.toLowerCase();
  if (lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("mailto:")) {
    return cleaned;
  }
  return null;
}

/** 取标题等级对应的内联样式串。 */
export function headingStyle(t: Theme, level: number): string {
  switch (level) {
    case 1: return t.h1;
    case 2: return t.h2;
    case 3: return t.h3;
    case 4: return t.h4;
    case 5: return t.h5;
    default: return t.h6;
  }
}

/** 图片编号占位块：文案固定中文 `【此处插入图片 N】`，副行 escapeHtml(dest_url)。 */
export function placeholderHtml(t: Theme, n: number, src: string): string {
  const label = `【此处插入图片 ${n}】`;
  return `<section style="${t.placeholder}"><p style="${t.placeholder_label}">${label}</p><p style="${t.placeholder_caption}">${escapeHtml(src)}</p></section>`;
}

/** 把内联样式的文章 HTML 包成可独立打开 / 打印的完整文档，逐字对齐 Rust `standalone_document`。 */
export function standaloneDocument(contentHtml: string, title: string): string {
  const t = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<style>
@page { margin: 18mm; }
html, body { margin: 0; padding: 0; }
body { background: #fff; color: #1a1a1a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { max-width: 820px; margin: 0 auto; padding: 24px; }
.doc pre { white-space: pre-wrap; word-wrap: break-word; }
.doc img, .doc pre, .doc blockquote, .doc table { break-inside: avoid; page-break-inside: avoid; }
.doc h1, .doc h2, .doc h3, .doc h4, .doc h5, .doc h6 { break-after: avoid; page-break-after: avoid; }
</style>
</head>
<body>
<div class="doc">
${contentHtml}
</div>
</body>
</html>`;
}

/**
 * 事件流 → 全内联样式 HTML 状态机：逐分支移植 Rust `render_markdown`（L892–1052）。
 * 属性顺序、自闭合标签、脚注 pending label、链接栈、表格奇偶行全部保持一致。
 */
export function serialize(events: MdEvent[], t: Theme): string {
  let out = "";
  let counter = 0;
  let in_code = false;
  let in_image = false;
  let in_thead = false;
  let tbody_open = false;
  let body_row = 0;
  let row_alt = false;
  let code_lang = "";
  let code_buf = "";
  // 每层链接是否真的输出了 <a>：协议非法时只留文字，End 时就不能补 </a>。
  const link_open: boolean[] = [];
  // 脚注定义的标签暂存到它内部第一个段落开头再输出，使 `[^1]: 正文` 连成一行。
  let fn_pending: string | null = null;
  const heading_levels: number[] = [];

  for (const ev of events) {
    if (ev.type === "Start") {
      const tag = ev.tag;
      switch (tag.kind) {
        case "Heading":
          heading_levels.push(tag.level);
          out += `<h${tag.level} style="${headingStyle(t, tag.level)}">`;
          break;
        case "Paragraph":
          out += `<p style="${t.p}">`;
          if (fn_pending !== null) {
            const label = fn_pending;
            fn_pending = null;
            out += escapeHtml(`[^${label}]: `);
          }
          break;
        case "FootnoteDefinition":
          fn_pending = tag.label;
          break;
        case "Strong":
          out += `<strong style="${t.strong}">`;
          break;
        case "Emphasis":
          out += `<em style="${t.em}">`;
          break;
        case "Strikethrough":
          out += `<del style="${t.del}">`;
          break;
        case "CodeBlock":
          in_code = true;
          code_buf = "";
          code_lang = tag.info.trim().split(/\s+/)[0] ?? "";
          out += `<pre style="${t.pre}"><code style="${t.code}">`;
          break;
        case "Link": {
          const href = safeHref(tag.destUrl);
          if (href !== null) {
            out += `<a style="${t.a}" href="${escapeAttr(href)}">`;
            link_open.push(true);
          } else {
            link_open.push(false);
          }
          break;
        }
        case "Image":
          counter += 1;
          out += placeholderHtml(t, counter, tag.destUrl);
          in_image = true;
          break;
        case "List":
          if (tag.start !== null) out += `<ol style="${t.ol}" start="${tag.start}">`;
          else out += `<ul style="${t.ul}">`;
          break;
        case "Item":
          out += `<li style="${t.li}">`;
          break;
        case "BlockQuote":
          out += `<blockquote style="${t.blockquote}">`;
          break;
        case "Table":
          body_row = 0;
          row_alt = false;
          out += `<table style="${t.table}">`;
          break;
        case "TableHead":
          in_thead = true;
          out += "<thead><tr>";
          break;
        case "TableRow":
          body_row += 1;
          row_alt = body_row % 2 === 0;
          out += "<tr>";
          break;
        case "TableCell":
          if (in_thead) out += `<th style="${t.th}">`;
          else out += `<td style="${row_alt ? t.td_alt : t.td}">`;
          break;
      }
    } else if (ev.type === "End") {
      switch (ev.tag) {
        case "Heading":
          out += `</h${heading_levels.pop() ?? 6}>`;
          break;
        case "Paragraph":
          out += "</p>";
          break;
        case "FootnoteDefinition":
          // 定义为空（没有任何段落）时也要把标记留下，不能整条消失。
          if (fn_pending !== null) {
            const label = fn_pending;
            fn_pending = null;
            out += `<p style="${t.p}">${escapeHtml(`[^${label}]:`)}</p>`;
          }
          break;
        case "Strong":
          out += "</strong>";
          break;
        case "Emphasis":
          out += "</em>";
          break;
        case "Strikethrough":
          out += "</del>";
          break;
        case "CodeBlock":
          in_code = false;
          out += highlightCode(code_buf, code_lang, t.code_dark);
          out += "</code></pre>";
          code_buf = "";
          code_lang = "";
          break;
        case "Link":
          if (link_open.pop() === true) out += "</a>";
          break;
        case "Image":
          in_image = false;
          break;
        case "ListOrdered":
          out += "</ol>";
          break;
        case "ListUnordered":
          out += "</ul>";
          break;
        case "Item":
          out += "</li>";
          break;
        case "BlockQuote":
          out += "</blockquote>";
          break;
        case "TableHead":
          in_thead = false;
          tbody_open = true;
          out += "</tr></thead><tbody>";
          break;
        case "TableRow":
          out += "</tr>";
          break;
        case "TableCell":
          out += in_thead ? "</th>" : "</td>";
          break;
        case "Table":
          if (tbody_open) {
            out += "</tbody>";
            tbody_open = false;
          }
          out += "</table>";
          break;
      }
    } else {
      switch (ev.type) {
        case "Text":
          if (in_code) code_buf += ev.text;
          else if (!in_image) out += escapeHtml(ev.text);
          break;
        case "Code":
          out += `<code style="${t.code_inline}">${escapeHtml(ev.text)}</code>`;
          break;
        case "FootnoteReference":
          if (!in_image && !in_code) out += escapeHtml(`[^${ev.label}]`);
          break;
        case "SoftBreak":
          out += "\n";
          break;
        case "HardBreak":
          out += "<br/>";
          break;
        case "Rule":
          out += `<hr style="${t.hr}"/>`;
          break;
        case "Html":
        case "InlineHtml":
          out += escapeHtml(ev.text);
          break;
        case "TaskListMarker":
          out += `<span style="${t.code_inline}">${ev.checked ? "☑" : "☐"}</span> `;
          break;
      }
    }
  }
  return out;
}

/** 解析主题入参：预设 id / 自定义规格（草稿或 custom:<id> 已由 App 解析为 ThemeSpec）→ 叠加全局参数。 */
export function resolveTheme(theme: string | ThemeSpec, params: ThemeParams = defaultParams()): Theme {
  if (typeof theme !== "string") return themedSpec(theme, params);
  return themed(theme, params);
}

/**
 * 唯一渲染入口：预览 / 复制 / 导出全部调用本函数，字节一致。
 * @param md     Markdown 原文
 * @param theme  预设 id（如 "default"）或 ThemeSpec（自定义主题/编辑器草稿）
 * @param params 全局排版参数（字体/字号/对齐）
 * @returns 全内联样式文章 HTML 片段（无 class、无 `<style>`、无 `<img>`）
 */
export function renderMarkdown(
  md: string,
  theme: string | ThemeSpec,
  params: ThemeParams = defaultParams()
): string {
  const t = resolveTheme(theme, params);
  const events = parseMarkdown(md);
  return serialize(events, t);
}
