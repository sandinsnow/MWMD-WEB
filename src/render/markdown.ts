/**
 * 纯 TypeScript CommonMark + GFM 子集事件流解析器，产出与 pulldown-cmark::Event 对齐的 MdEvent[]。
 * 支持：ATX/Setext 标题、围栏与缩进代码块、块引用、有序/无序/任务列表、分隔线、
 * GFM 表格、脚注字面定义、段落、原始 HTML 转义，以及行内强调/强强调/删除线/行内代码/
 * 链接/引用式链接/图片（含 <...> 空格路径）/自动链接/脚注引用/软硬换行/反斜杠转义。
 * 零 DOM 依赖，可在 Node 22 直接导入执行断言。
 */
import type { MdEvent } from "./types.ts";

const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;

interface Context {
  refDefs: Map<string, string>;
}

interface LinkDestResult {
  destUrl: string;
  endIndex: number;
}

/** 统一换行符为 \n。 */
function normalizeNewlines(md: string): string {
  return md.replace(/\r\n?/g, "\n");
}

/** 规范化引用式链接标签：折叠空白并转小写。 */
function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 去掉反斜杠转义（只对 ASCII 标点生效，与 CommonMark 一致）。 */
function unescapeBackslashes(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length && ESCAPABLE.test(s[i + 1])) {
      out += s[i + 1];
      i += 1;
    } else {
      out += s[i];
    }
  }
  return out;
}

/** 预扫描链接引用定义（不产出事件，仅登记到 refDefs）；跳过围栏代码块。 */
function collectRefDefs(lines: string[]): Map<string, string> {
  const defs = new Map<string, string>();
  let fence: string | null = null;
  for (const line of lines) {
    const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence !== null) {
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && /^ {0,3}(`{3,}|~{3,})[ \t]*$/.test(line)) {
        fence = null;
      }
      continue;
    }
    if (fm) {
      fence = fm[1];
      continue;
    }
    const m = /^ {0,3}\[([^\]\n]+)\]:[ \t]*<?([^\s<>]+)>?(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/.exec(line);
    if (m && !m[1].trimStart().startsWith("^")) {
      const key = normalizeLabel(m[1]);
      if (!defs.has(key)) defs.set(key, unescapeBackslashes(m[2]));
    }
  }
  return defs;
}

/** 判断一行是否可开启新的块级结构（不含段落）。 */
function isBlockStart(line: string): boolean {
  if (line.trim() === "") return true;
  if (/^ {0,3}(`{3,}|~{3,})/.test(line)) return true;
  if (/^ {0,3}#{1,6}(?:[ \t]+|$)/.test(line)) return true;
  if (/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) return true;
  if (/^ {0,3}> ?/.test(line)) return true;
  if (/^ {0,3}\[\^([^\]\s]+)\]:/.test(line)) return true;
  if (/^( {0,3})([-*+]|[0-9]{1,9}[.)])([ \t]+|$)/.test(line)) return true;
  if (/^ {0,3}(?:<!--|<\?|<![A-Z]|<!\[CDATA\[)/.test(line)) return true;
  if (/^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?>[ \t]*$/.test(line)) return true;
  if (/^(?: {4}|\t)/.test(line)) return true;
  return false;
}

/** 去掉最多 n 个前导空格（tab 视作 4 空格对齐）。 */
function stripIndent(line: string, n: number): string {
  let removed = 0;
  let i = 0;
  while (i < line.length && removed < n) {
    if (line[i] === " ") {
      removed += 1;
      i += 1;
    } else if (line[i] === "\t") {
      removed += 4;
      i += 1;
    } else {
      break;
    }
  }
  return line.slice(i);
}

/** 拆分 GFM 表格行（忽略转义竖线）。 */
function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

/** 判断是否为 GFM 表格分隔行。 */
function isTableDelimiter(line: string): boolean {
  if (!line.includes("-")) return false;
  const cells = splitTableRow(line);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-+:?$/.test(c));
}

/** 解析段落行的硬/软换行信息。 */
function prepareParagraphLines(lines: string[]): { text: string; hard: boolean }[] {
  return lines.map((raw) => {
    let s = raw.trimStart();
    let hard = false;
    if (/[ \t]{2,}$/.test(s)) {
      s = s.replace(/[ \t]{2,}$/, "");
      hard = true;
    } else if (/\\$/.test(s)) {
      s = s.slice(0, -1);
      hard = true;
    } else {
      s = s.replace(/[ \t]+$/, "");
    }
    return { text: s, hard };
  });
}

/** 解析行内文本，追加事件到 out。 */
function parseInline(text: string, out: MdEvent[], ctx: Context): void {
  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];

    // 反斜杠转义
    if (ch === "\\") {
      if (i + 1 < n && ESCAPABLE.test(text[i + 1])) {
        out.push({ type: "Text", text: text[i + 1] });
        i += 2;
      } else if (i + 1 === n) {
        out.push({ type: "Text", text: "\\" });
        i += 1;
      } else {
        out.push({ type: "Text", text: "\\" });
        i += 1;
      }
      continue;
    }

    // 行内代码跨度
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < n && text[i + ticks] === "`") ticks += 1;
      const close = findCodeSpanEnd(text, i + ticks, ticks);
      if (close !== -1) {
        let content = text.slice(i + ticks, close).replace(/\n/g, " ");
        if (content.length >= 2 && content.includes(" ") && content.startsWith(" ") && content.endsWith(" ")) {
          content = content.slice(1, -1);
        }
        out.push({ type: "Code", text: content });
        i = close + ticks;
        continue;
      }
      out.push({ type: "Text", text: "`".repeat(ticks) });
      i += ticks;
      continue;
    }

    // 自动链接 <scheme:...> 与 <email>
    if (ch === "<") {
      const auto = /^<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/.exec(text.slice(i));
      if (auto) {
        out.push({ type: "Start", tag: { kind: "Link", destUrl: auto[1] } });
        out.push({ type: "Text", text: auto[1] });
        out.push({ type: "End", tag: "Link" });
        i += auto[0].length;
        continue;
      }
      const email = /^<([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*)>/.exec(text.slice(i));
      if (email) {
        out.push({ type: "Start", tag: { kind: "Link", destUrl: `mailto:${email[1]}` } });
        out.push({ type: "Text", text: email[1] });
        out.push({ type: "End", tag: "Link" });
        i += email[0].length;
        continue;
      }
      // 原始行内 HTML：作为 InlineHtml 转义输出
      const gt = text.indexOf(">", i + 1);
      if (gt !== -1) {
        const raw = text.slice(i, gt + 1);
        const inner = raw.slice(1, -1);
        if (/^(?:\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?|!--[\s\S]*|![A-Za-z][^>]*|\?[\s\S]*)$/.test(inner)) {
          out.push({ type: "InlineHtml", text: raw });
          i = gt + 1;
          continue;
        }
      }
    }

    // 图片 ![alt](dest)
    if (ch === "!" && text[i + 1] === "[") {
      const bracket = findMatchingBracket(text, i + 1);
      if (bracket !== -1 && text[bracket + 1] === "(") {
        const dest = parseLinkDest(text, bracket + 1);
        if (dest !== null) {
          out.push({ type: "Start", tag: { kind: "Image", destUrl: dest.destUrl } });
          parseInline(text.slice(i + 2, bracket), out, ctx);
          out.push({ type: "End", tag: "Image" });
          i = dest.endIndex;
          continue;
        }
      }
      out.push({ type: "Text", text: "!" });
      i += 1;
      continue;
    }

    // 脚注引用 [^label]（定义已在块级阶段消费）
    if (ch === "[") {
      const fn = /^\[\^([^\]\s]+)\]/.exec(text.slice(i));
      if (fn) {
        out.push({ type: "FootnoteReference", label: fn[1] });
        i += fn[0].length;
        continue;
      }
    }

    // 链接 [text](dest) / [text][ref] / [ref]
    if (ch === "[") {
      const bracket = findMatchingBracket(text, i);
      if (bracket !== -1) {
        const inner = text.slice(i + 1, bracket);
        let dest: LinkDestResult | null = null;
        let next = -1;
        if (text[bracket + 1] === "(") {
          dest = parseLinkDest(text, bracket + 1);
          if (dest !== null) next = dest.endIndex;
        } else {
          let label = inner;
          let after = bracket + 1;
          if (text[after] === "[") {
            const refClose = text.indexOf("]", after + 1);
            if (refClose !== -1) {
              label = text.slice(after + 1, refClose);
              after = refClose + 1;
            }
          }
          const defUrl = ctx.refDefs.get(normalizeLabel(label));
          if (defUrl !== undefined) {
            dest = { destUrl: defUrl, endIndex: after };
            next = after;
          }
        }
        if (dest !== null && next !== -1) {
          out.push({ type: "Start", tag: { kind: "Link", destUrl: dest.destUrl } });
          parseInline(inner, out, ctx);
          out.push({ type: "End", tag: "Link" });
          i = next;
          continue;
        }
      }
    }

    // 删除线 ~~...~~
    if (ch === "~" && text[i + 1] === "~") {
      const close = findClosingDelimiter(text, i + 2, "~", 2);
      if (close !== null) {
        out.push({ type: "Start", tag: { kind: "Strikethrough" } });
        parseInline(text.slice(i + 2, close.pos), out, ctx);
        out.push({ type: "End", tag: "Strikethrough" });
        i = close.pos + close.len;
        continue;
      }
      out.push({ type: "Text", text: "~~" });
      i += 2;
      continue;
    }

    // 强调 / 强强调
    if (ch === "*" || ch === "_") {
      let run = 0;
      while (i + run < n && text[i + run] === ch) run += 1;
      const afterOpener = text[i + run] ?? "";
      if (afterOpener === "" || /\s/.test(afterOpener)) {
        out.push({ type: "Text", text: ch.repeat(run) });
        i += run;
        continue;
      }
      const close = findClosingDelimiter(text, i + run, ch, run >= 2 ? 2 : 1);
      if (close !== null) {
        if (run >= 3 && close.len >= 3) {
          out.push({ type: "Start", tag: { kind: "Strong" } });
          out.push({ type: "Start", tag: { kind: "Emphasis" } });
          parseInline(text.slice(i + 3, close.pos), out, ctx);
          out.push({ type: "End", tag: "Emphasis" });
          out.push({ type: "End", tag: "Strong" });
          i = close.pos + 3;
          continue;
        }
        const strong = run >= 2 && close.len >= 2;
        const cut = strong ? 2 : 1;
        out.push({ type: "Start", tag: { kind: strong ? "Strong" : "Emphasis" } });
        parseInline(text.slice(i + cut, close.pos), out, ctx);
        out.push({ type: "End", tag: strong ? "Strong" : "Emphasis" });
        i = close.pos + cut;
        continue;
      }
      out.push({ type: "Text", text: ch.repeat(run) });
      i += run;
      continue;
    }

    // 普通文本：累积到下一个特殊字符
    let j = i + 1;
    while (j < n && !"\\`<![*_~".includes(text[j])) j += 1;
    out.push({ type: "Text", text: text.slice(i, j) });
    i = j;
  }
}

/** 查找长度恰为 ticks 的闭合反引号串。 */
function findCodeSpanEnd(text: string, start: number, ticks: number): number {
  let i = start;
  while (i < text.length) {
    if (text[i] === "`") {
      let run = 0;
      while (i + run < text.length && text[i + run] === "`") run += 1;
      if (run === ticks) return i;
      i += run;
    } else {
      i += 1;
    }
  }
  return -1;
}

/** 查找配对方括号（跳过转义与代码跨度）。 */
function findMatchingBracket(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "\\") {
      i += 1;
      continue;
    }
    if (text[i] === "`") {
      let ticks = 0;
      while (i + ticks < text.length && text[i + ticks] === "`") ticks += 1;
      const end = findCodeSpanEnd(text, i + ticks, ticks);
      if (end !== -1) {
        i = end + ticks - 1;
        continue;
      }
      i += ticks - 1;
      continue;
    }
    if (text[i] === "[") depth += 1;
    else if (text[i] === "]") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** 查找强调/强强调/删除线的闭合分隔符串。 */
function findClosingDelimiter(
  text: string,
  start: number,
  ch: string,
  minLen: number
): { pos: number; len: number } | null {
  for (let i = start; i < text.length; i++) {
    if (text[i] === "\\") {
      i += 1;
      continue;
    }
    if (text[i] === "`") {
      let ticks = 0;
      while (i + ticks < text.length && text[i + ticks] === "`") ticks += 1;
      const end = findCodeSpanEnd(text, i + ticks, ticks);
      if (end !== -1) {
        i = end + ticks - 1;
        continue;
      }
      i += ticks - 1;
      continue;
    }
    if (text[i] !== ch) continue;
    let run = 0;
    while (i + run < text.length && text[i + run] === ch) run += 1;
    if (run < minLen) {
      i += run - 1;
      continue;
    }
    const prev = i > 0 ? text[i - 1] : "";
    const next = i + run < text.length ? text[i + run] : "";
    // 右定界符规则：前面不能是空白（否则只是行内普通符号）；
    // 闭合后可跟空白（如「**粗** 文本」），下划线的词内边界单独收口。
    if (prev !== "" && !/\s/.test(prev) && (ch !== "_" || !/[A-Za-z0-9]/.test(prev))) {
      if (ch !== "_" || next === "" || !/[A-Za-z0-9]/.test(next)) {
        return { pos: i, len: run };
      }
    }
    i += run - 1;
  }
  return null;
}

/** 解析 `(dest "title")` 形式的链接目标；非法返回 null（不消费输入）。 */
function parseLinkDest(text: string, openParen: number): LinkDestResult | null {
  if (text[openParen] !== "(") return null;
  let i = openParen + 1;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  let dest = "";
  if (text[i] === "<") {
    i += 1;
    let start = i;
    while (i < text.length && text[i] !== ">" && text[i] !== "\n") {
      if (text[i] === "\\" && i + 1 < text.length && ESCAPABLE.test(text[i + 1])) {
        dest += text.slice(start, i) + text[i + 1];
        i += 2;
        start = i;
      } else {
        i += 1;
      }
    }
    if (text[i] !== ">") return null;
    dest += text.slice(start, i);
    i += 1;
  } else {
    let depth = 0;
    let start = i;
    while (i < text.length) {
      const c = text[i];
      if (c === "\\" && i + 1 < text.length && ESCAPABLE.test(text[i + 1])) {
        dest += text.slice(start, i) + text[i + 1];
        i += 2;
        start = i;
        continue;
      }
      if (c === "(") {
        depth += 1;
        i += 1;
        continue;
      }
      if (c === ")") {
        if (depth === 0) break;
        depth -= 1;
        i += 1;
        continue;
      }
      if (/[\s\x00-\x1f]/.test(c)) break;
      i += 1;
    }
    dest += text.slice(start, i);
    if (depth !== 0) return null;
  }
  while (i < text.length && /\s/.test(text[i])) i += 1;
  // 可选标题
  if (text[i] === '"' || text[i] === "'" || text[i] === "(") {
    const q = text[i] === "(" ? ")" : text[i];
    i += 1;
    while (i < text.length && text[i] !== q) {
      if (text[i] === "\\" && i + 1 < text.length) i += 1;
      i += 1;
    }
    if (text[i] !== q) return null;
    i += 1;
    while (i < text.length && /\s/.test(text[i])) i += 1;
  }
  if (text[i] !== ")") return null;
  return { destUrl: dest, endIndex: i + 1 };
}

/** 块级解析主入口。 */
function parseBlocks(
  lines: string[],
  out: MdEvent[],
  ctx: Context,
  firstTask: boolean | null = null
): void {
  let i = 0;
  let taskPending = firstTask;
  const total = lines.length;

  while (i < total) {
    const line = lines[i];
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // 围栏代码块
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      const marker = fence[1];
      const info = fence[2].trim().split(/\s+/)[0] ?? "";
      const content: string[] = [];
      let j = i + 1;
      let closed = false;
      while (j < total) {
        const cm = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[j]);
        if (cm && cm[1][0] === marker[0] && cm[1].length >= marker.length) {
          closed = true;
          break;
        }
        content.push(lines[j]);
        j += 1;
      }
      out.push({ type: "Start", tag: { kind: "CodeBlock", info } });
      if (content.length > 0) {
        out.push({ type: "Text", text: content.join("\n") + (closed ? "\n" : "") });
      }
      out.push({ type: "End", tag: "CodeBlock" });
      i = closed ? j + 1 : j;
      continue;
    }

    // ATX 标题
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(line);
    if (atx) {
      const level = atx[1].length;
      let content = (atx[2] ?? "").replace(/[ \t]+#+[ \t]*$/, "").trim();
      out.push({ type: "Start", tag: { kind: "Heading", level } });
      parseInline(content, out, ctx);
      out.push({ type: "End", tag: "Heading" });
      i += 1;
      continue;
    }

    // 分隔线（Setext 下划线在段落阶段优先处理）
    if (/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) {
      out.push({ type: "Rule" });
      i += 1;
      continue;
    }

    // 块引用
    const bq = /^ {0,3}> ?/.exec(line);
    if (bq) {
      const inner: string[] = [];
      let j = i;
      while (j < total) {
        const m = /^ {0,3}> ?/.exec(lines[j]);
        if (m) {
          inner.push(lines[j].slice(m[0].length));
          j += 1;
          continue;
        }
        if (lines[j].trim() === "" || isBlockStart(lines[j])) break;
        inner.push(lines[j].trimStart());
        j += 1;
      }
      out.push({ type: "Start", tag: { kind: "BlockQuote" } });
      parseBlocks(inner, out, ctx);
      out.push({ type: "End", tag: "BlockQuote" });
      i = j;
      continue;
    }

    // 脚注定义 `[^label]: ...`（启用脚注解析但按字面文本渲染）
    const fn = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line);
    if (fn) {
      const label = fn[1];
      const inner: string[] = [fn[2]];
      let j = i + 1;
      let pendingBlanks = 0;
      while (j < total) {
        if (lines[j].trim() === "") {
          pendingBlanks += 1;
          j += 1;
          continue;
        }
        if (/^(?: {4}|\t)/.test(lines[j])) {
          while (pendingBlanks > 0) {
            inner.push("");
            pendingBlanks -= 1;
          }
          inner.push(stripIndent(lines[j], 4));
          j += 1;
          continue;
        }
        if (pendingBlanks === 0 && !isBlockStart(lines[j])) {
          inner.push(lines[j].trimStart());
          j += 1;
          continue;
        }
        break;
      }
      out.push({ type: "Start", tag: { kind: "FootnoteDefinition", label } });
      parseBlocks(inner, out, ctx);
      out.push({ type: "End", tag: "FootnoteDefinition" });
      i = j;
      continue;
    }

    // 列表（有序 / 无序 / 任务列表）
    const listMatch = /^( {0,3})([-*+]|[0-9]{1,9}[.)])([ \t]+|$)(.*)$/.exec(line);
    if (listMatch) {
      const firstMarker = listMatch[2];
      const ordered = /^[0-9]/.test(firstMarker);
      const delimiter = ordered ? firstMarker.slice(-1) : "";
      const bullet = ordered ? "" : firstMarker;
      const start = ordered ? parseInt(firstMarker, 10) : null;
      const listItems: string[][] = [];
      let j = i;
      while (j < total) {
        const m = /^( {0,3})([-*+]|[0-9]{1,9}[.)])([ \t]+|$)(.*)$/.exec(lines[j]);
        if (!m) break;
        const isOrdered = /^[0-9]/.test(m[2]);
        if (isOrdered !== ordered) break;
        if (ordered && m[2].slice(-1) !== delimiter) break;
        if (!ordered && m[2] !== bullet) break;
        const spaces = m[3].replace(/\t/g, "    ").length;
        const contentIndent = m[1].length + m[2].length + (spaces === 0 || spaces > 4 ? 1 : spaces);
        let first = m[4];
        if (spaces === 0) {
          first = first.trimStart();
        } else if (spaces > 4) {
          first = first.slice(Math.min(spaces - 1, first.length));
        }
        const itemLines: string[] = [first];
        let k = j + 1;
        let pendingBlanks = 0;
        while (k < total) {
          if (lines[k].trim() === "") {
            pendingBlanks += 1;
            k += 1;
            continue;
          }
          const lead = /^(?: {4}|\t)/.test(lines[k]) ? 4 : /^ */.exec(lines[k])![0].length;
          if (lead >= contentIndent) {
            while (pendingBlanks > 0) {
              itemLines.push("");
              pendingBlanks -= 1;
            }
            itemLines.push(stripIndent(lines[k], contentIndent));
            k += 1;
            continue;
          }
          if (pendingBlanks === 0 && !isBlockStart(lines[k])) {
            itemLines.push(lines[k].trimStart());
            k += 1;
            continue;
          }
          break;
        }
        listItems.push(itemLines);
        j = k;
      }
      out.push({ type: "Start", tag: { kind: "List", start } });
      for (let itemIdx = 0; itemIdx < listItems.length; itemIdx++) {
        const itemLines = listItems[itemIdx];
        let checked: boolean | null = null;
        const task = /^\[([ xX])\][ \t]+(.*)$/.exec(itemLines[0] ?? "");
        if (task) {
          checked = task[1].toLowerCase() === "x";
          itemLines[0] = task[2];
        }
        out.push({ type: "Start", tag: { kind: "Item" } });
        parseBlocks(itemLines, out, ctx, checked);
        out.push({ type: "End", tag: "Item" });
      }
      out.push({ type: "End", tag: ordered ? "ListOrdered" : "ListUnordered" });
      i = j;
      continue;
    }

    // GFM 表格
    if (i + 1 < total && line.includes("|") && isTableDelimiter(lines[i + 1])) {
      const headers = splitTableRow(line);
      const delims = splitTableRow(lines[i + 1]);
      const colCount = Math.max(headers.length, delims.length);
      out.push({ type: "Start", tag: { kind: "Table" } });
      out.push({ type: "Start", tag: { kind: "TableHead" } });
      for (let c = 0; c < colCount; c++) {
        out.push({ type: "Start", tag: { kind: "TableCell" } });
        parseInline(headers[c] ?? "", out, ctx);
        out.push({ type: "End", tag: "TableCell" });
      }
      out.push({ type: "End", tag: "TableHead" });
      let j = i + 2;
      while (j < total && lines[j].trim() !== "" && lines[j].includes("|") && !isBlockStart(lines[j])) {
        const cells = splitTableRow(lines[j]);
        out.push({ type: "Start", tag: { kind: "TableRow" } });
        for (let c = 0; c < colCount; c++) {
          out.push({ type: "Start", tag: { kind: "TableCell" } });
          parseInline(cells[c] ?? "", out, ctx);
          out.push({ type: "End", tag: "TableCell" });
        }
        out.push({ type: "End", tag: "TableRow" });
        j += 1;
      }
      out.push({ type: "End", tag: "Table" });
      i = j;
      continue;
    }

    // 原始 HTML 块（按 Html 事件转义输出，绝不作为真实标签渲染）
    if (/^ {0,3}(?:<!--|<\?|<![A-Z]|<!\[CDATA\[)/.test(line) ||
        /^ {0,3}<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?>[ \t]*$/.test(line)) {
      const raw: string[] = [];
      let j = i;
      while (j < total && lines[j].trim() !== "") {
        raw.push(lines[j]);
        j += 1;
      }
      out.push({ type: "Html", text: raw.join("\n") + "\n" });
      i = j;
      continue;
    }

    // 缩进代码块
    if (/^(?: {4}|\t)/.test(line)) {
      const raw: string[] = [];
      let j = i;
      while (j < total) {
        if (lines[j].trim() === "") {
          raw.push("");
          j += 1;
          continue;
        }
        if (/^(?: {4}|\t)/.test(lines[j])) {
          raw.push(stripIndent(lines[j], 4));
          j += 1;
          continue;
        }
        break;
      }
      while (raw.length > 0 && raw[raw.length - 1] === "") raw.pop();
      out.push({ type: "Start", tag: { kind: "CodeBlock", info: "" } });
      if (raw.length > 0) out.push({ type: "Text", text: raw.join("\n") + "\n" });
      out.push({ type: "End", tag: "CodeBlock" });
      i = j;
      continue;
    }

    // 段落（含 Setext 标题、软硬换行、任务列表标记）
    const para: string[] = [];
    let j = i;
    while (j < total) {
      if (lines[j].trim() === "") break;
      if (/^ {0,3}(?:=+|-+)[ \t]*$/.test(lines[j])) break;
      if (j > i && isBlockStart(lines[j])) break;
      para.push(lines[j]);
      j += 1;
    }
    const setext = j < total ? /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[j]) : null;
    const prepared = prepareParagraphLines(para);
    if (setext) {
      const level = setext[1][0] === "=" ? 1 : 2;
      out.push({ type: "Start", tag: { kind: "Heading", level } });
      for (let k = 0; k < prepared.length; k++) {
        if (k > 0) out.push(prepared[k - 1].hard ? { type: "HardBreak" } : { type: "SoftBreak" });
        parseInline(prepared[k].text, out, ctx);
      }
      out.push({ type: "End", tag: "Heading" });
      i = j + 1;
    } else {
      out.push({ type: "Start", tag: { kind: "Paragraph" } });
      if (taskPending !== null) {
        out.push({ type: "TaskListMarker", checked: taskPending });
        taskPending = null;
      }
      for (let k = 0; k < prepared.length; k++) {
        if (k > 0) out.push(prepared[k - 1].hard ? { type: "HardBreak" } : { type: "SoftBreak" });
        parseInline(prepared[k].text, out, ctx);
      }
      out.push({ type: "End", tag: "Paragraph" });
      i = j;
    }
  }
}

/** 把 Markdown 原文解析成与 pulldown-cmark::Event 对齐的事件流。 */
export function parseMarkdown(md: string): MdEvent[] {
  const lines = normalizeNewlines(md).split("\n");
  const ctx: Context = { refDefs: collectRefDefs(lines) };
  const events: MdEvent[] = [];
  parseBlocks(lines, events, ctx);
  return events;
}
