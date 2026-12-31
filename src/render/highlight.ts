/**
 * 无新依赖的轻量词法高亮器：按语言族分词，输出内联 `<span style="color:#rrggbb">`。
 * 语义对齐 Rust `highlight_code`（L419–446）：仅前景色、无 class、无背景、按代码底色明暗自适应；
 * 无语言或未知语言回退为转义纯文本。语法表模块级缓存一次（对应 Rust OnceLock）。
 */
type TokenKind = "keyword" | "string" | "comment" | "number" | "function" | "type" | "default";

interface Palette {
  keyword: string;
  string: string;
  comment: string;
  number: string;
  function: string;
  type: string;
  default: string;
}

interface Grammar {
  keywords: Set<string>;
  types: Set<string>;
  builtins: Set<string>;
  lineComment: string[];
  blockComment: [string, string] | null;
  strings: string[];
  caseInsensitive: boolean;
  special: "none" | "json" | "yaml" | "diff" | "md" | "html";
}

/** base16-ocean.dark / .light 同族色板（见系统设计 Part D §3）。 */
const DARK_PALETTE: Palette = {
  keyword: "#b48ead",
  string: "#a3be8c",
  comment: "#65737e",
  number: "#d08770",
  function: "#8fa1b3",
  type: "#ebcb8b",
  default: "#c0c5ce",
};
const LIGHT_PALETTE: Palette = {
  keyword: "#8a4f9e",
  string: "#2e7d4f",
  comment: "#7b8794",
  number: "#b35c2e",
  function: "#2b6b8f",
  type: "#9a6b17",
  default: "#2b303b",
};

function makeSet(words: string): Set<string> {
  return new Set(words.split(/\s+/).filter(Boolean));
}

const JS_KEYWORDS = makeSet(
  "const let var function return if else for while do switch case break continue new class extends super this import export from default async await try catch finally throw typeof instanceof in of void delete yield enum interface type implements private public protected readonly static get set null undefined true false as keyof declare namespace module satisfies"
);
const JS_TYPES = makeSet(
  "string number boolean any unknown never object symbol bigint Array Promise Map Set Record Partial Readonly Date RegExp Error JSON Math Object Function console window document"
);
const RUST_KEYWORDS = makeSet(
  "fn let mut const static if else match for while loop return break continue struct enum trait impl pub use mod crate self Self super where as ref move async await dyn type unsafe extern true false in macro_rules"
);
const RUST_TYPES = makeSet(
  "i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box Rc Arc HashMap HashSet Iterator Some None Ok Err println eprintln format assert assert_eq vec"
);

/** 语言族语法表：一次构造，模块级缓存。 */
function buildGrammars(): Map<string, Grammar> {
  const js: Grammar = {
    keywords: JS_KEYWORDS, types: JS_TYPES, builtins: makeSet(""),
    lineComment: ["//"], blockComment: ["/*", "*/"], strings: ['"', "'", "`"],
    caseInsensitive: false, special: "none",
  };
  const rust: Grammar = {
    keywords: RUST_KEYWORDS, types: RUST_TYPES, builtins: makeSet(""),
    lineComment: ["//"], blockComment: ["/*", "*/"], strings: ['"'],
    caseInsensitive: false, special: "none",
  };
  const python: Grammar = {
    keywords: makeSet(
      "def class return if elif else for while in not and or is import from as try except finally raise with pass break continue lambda yield global nonlocal assert del async await True False None"
    ),
    types: makeSet(
      "int float str bool list dict set tuple bytes object range print len open self super Exception ValueError TypeError KeyError enumerate zip map filter sorted sum min max abs"
    ),
    builtins: makeSet(""),
    lineComment: ["#"], blockComment: null, strings: ['"', "'"],
    caseInsensitive: false, special: "none",
  };
  const java: Grammar = {
    keywords: makeSet(
      "public private protected class interface extends implements static final abstract void new return if else for while do switch case break continue try catch finally throw throws import package this super instanceof true false null enum synchronized volatile transient native assert record var"
    ),
    types: makeSet(
      "int long short byte char float double boolean String Object List Map Set ArrayList HashMap Optional System Math Integer Long Double Boolean Exception RuntimeException Thread"
    ),
    builtins: makeSet(""),
    lineComment: ["//"], blockComment: ["/*", "*/"], strings: ['"', "'"],
    caseInsensitive: false, special: "none",
  };
  const c: Grammar = {
    keywords: makeSet(
      "int char float double void long short unsigned signed struct union enum typedef static extern const volatile register auto if else for while do switch case break continue return goto sizeof inline restrict _Bool true false NULL"
    ),
    types: makeSet(
      "size_t ssize_t uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t FILE stdin stdout stderr printf fprintf scanf malloc free memcpy strlen"
    ),
    builtins: makeSet(""),
    lineComment: ["//"], blockComment: ["/*", "*/"], strings: ['"', "'"],
    caseInsensitive: false, special: "none",
  };
  const cpp: Grammar = {
    ...c,
    keywords: makeSet(
      "int char float double void long short unsigned signed struct union enum typedef static extern const volatile register auto if else for while do switch case break continue return goto sizeof inline restrict true false nullptr namespace template typename class public private protected virtual override final new delete this using try catch throw noexcept constexpr decltype"
    ),
    types: makeSet("std string vector map set unordered_map unordered_set shared_ptr unique_ptr optional pair size_t cout cin endl printf malloc free"),
  };
  const go: Grammar = {
    keywords: makeSet(
      "func package import var const type struct interface map chan go defer select case default if else for range return break continue switch fallthrough true false nil make new len cap append copy delete panic recover"
    ),
    types: makeSet(
      "int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 uintptr float32 float64 complex64 complex128 bool string byte rune error any comparable fmt os io context sync time"
    ),
    builtins: makeSet(""),
    lineComment: ["//"], blockComment: ["/*", "*/"], strings: ['"', "'", "`"],
    caseInsensitive: false, special: "none",
  };
  const html: Grammar = {
    keywords: makeSet(
      "html head body title meta link style script div span p a img ul ol li table thead tbody tr th td h1 h2 h3 h4 h5 h6 section article header footer nav main aside form input button label select option textarea br hr strong em b i u small pre code blockquote figure figcaption svg path DOCTYPE"
    ),
    types: makeSet(
      "id class style href src alt title name type value placeholder rel content charset lang width height role aria-label data-id"
    ),
    builtins: makeSet(""),
    lineComment: [], blockComment: ["<!--", "-->"], strings: ['"', "'"],
    caseInsensitive: true, special: "html",
  };
  const css: Grammar = {
    keywords: makeSet(
      "color background background-color background-image margin margin-top margin-bottom margin-left margin-right padding padding-top padding-bottom border border-radius border-left border-bottom display position top left right bottom width height max-width min-width font font-size font-family font-weight line-height text-align text-decoration text-indent opacity transform transition box-shadow flex flex-direction align-items justify-content grid grid-template-columns gap overflow z-index cursor content white-space @media @keyframes @import @page"
    ),
    types: makeSet(
      "px em rem vh vw % solid dashed double none auto block inline inline-block flex grid absolute relative fixed sticky bold italic center left right justify transparent red blue green white black rgb rgba var calc important"
    ),
    builtins: makeSet(""),
    lineComment: [], blockComment: ["/*", "*/"], strings: ['"', "'"],
    caseInsensitive: false, special: "none",
  };
  const json: Grammar = {
    keywords: makeSet("true false null"),
    types: makeSet(""),
    builtins: makeSet(""),
    lineComment: [], blockComment: null, strings: ['"'],
    caseInsensitive: false, special: "json",
  };
  const bash: Grammar = {
    keywords: makeSet(
      "if then else elif fi for in do done while until case esac function return export local readonly set unset shift exit break continue source alias echo cd pwd ls cat grep sed awk find curl git node npm python mkdir rm cp mv chmod sudo"
    ),
    types: makeSet("HOME PATH PWD USER SHELL LANG"),
    builtins: makeSet(""),
    lineComment: ["#"], blockComment: null, strings: ['"', "'"],
    caseInsensitive: false, special: "none",
  };
  const sql: Grammar = {
    keywords: makeSet(
      "SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE DROP ALTER INDEX VIEW JOIN LEFT RIGHT INNER OUTER FULL ON AS AND OR NOT NULL IS IN LIKE BETWEEN ORDER BY GROUP HAVING LIMIT OFFSET UNION ALL DISTINCT CASE WHEN THEN ELSE END PRIMARY KEY FOREIGN REFERENCES DEFAULT UNIQUE CHECK ASC DESC COUNT SUM AVG MIN MAX TRUE FALSE BEGIN COMMIT ROLLBACK WITH RETURNING"
    ),
    types: makeSet("INT INTEGER VARCHAR TEXT CHAR DATE TIMESTAMP BOOLEAN DECIMAL NUMERIC FLOAT DOUBLE BLOB SERIAL JSON"),
    builtins: makeSet(""),
    lineComment: ["--"], blockComment: ["/*", "*/"], strings: ["'", '"'],
    caseInsensitive: true, special: "none",
  };
  const yaml: Grammar = {
    keywords: makeSet("true false null yes no on off"),
    types: makeSet(""),
    builtins: makeSet(""),
    lineComment: ["#"], blockComment: null, strings: ['"', "'"],
    caseInsensitive: false, special: "yaml",
  };
  const diff: Grammar = {
    keywords: makeSet(""), types: makeSet(""), builtins: makeSet(""),
    lineComment: [], blockComment: null, strings: [],
    caseInsensitive: false, special: "diff",
  };
  const md: Grammar = {
    keywords: makeSet(""), types: makeSet(""), builtins: makeSet(""),
    lineComment: [], blockComment: null, strings: ["`"],
    caseInsensitive: false, special: "md",
  };

  const table = new Map<string, Grammar>();
  const alias = (grammar: Grammar, ...names: string[]): void => {
    for (const name of names) table.set(name, grammar);
  };
  alias(js, "js", "javascript", "mjs", "cjs", "jsx", "ts", "typescript", "tsx");
  alias(rust, "rs", "rust");
  alias(python, "py", "python", "python3");
  alias(java, "java");
  alias(c, "c", "h");
  alias(cpp, "cpp", "c++", "cc", "cxx", "hpp");
  alias(go, "go", "golang");
  alias(html, "html", "xml", "svg", "htm");
  alias(css, "css", "scss", "less");
  alias(json, "json", "jsonc");
  alias(bash, "bash", "sh", "shell", "zsh");
  alias(sql, "sql");
  alias(yaml, "yaml", "yml");
  alias(diff, "diff", "patch");
  alias(md, "md", "markdown");
  return table;
}

const GRAMMARS: Map<string, Grammar> = buildGrammars();

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function span(kind: TokenKind, text: string, palette: Palette): string {
  if (kind === "default" || text.length === 0) return esc(text);
  return `<span style="color:${palette[kind]}">${esc(text)}</span>`;
}

/** 特殊语言族逐行着色（diff / markdown）。 */
function highlightSpecialLine(line: string, grammar: Grammar, palette: Palette): string {
  if (grammar.special === "diff") {
    if (line.startsWith("@@")) return span("keyword", line, palette);
    if (line.startsWith("+++") || line.startsWith("---")) return span("comment", line, palette);
    if (line.startsWith("+")) return span("string", line, palette);
    if (line.startsWith("-")) return span("number", line, palette);
    if (line.startsWith("diff ") || line.startsWith("index ")) return span("comment", line, palette);
    return esc(line);
  }
  if (grammar.special === "md") {
    let out = "";
    let i = 0;
    // 行首标记
    const head = /^ {0,3}(#{1,6}|>|[-*+] |\d+\. )/.exec(line);
    if (head) {
      out += span("keyword", head[1], palette);
      i = head[0].length;
    }
    while (i < line.length) {
      if (line[i] === "`") {
        const end = line.indexOf("`", i + 1);
        if (end > i) {
          out += span("string", line.slice(i, end + 1), palette);
          i = end + 1;
          continue;
        }
      }
      if (line.startsWith("**", i)) {
        const end = line.indexOf("**", i + 2);
        if (end > i + 1) {
          out += span("type", line.slice(i, end + 2), palette);
          i = end + 2;
          continue;
        }
      }
      if (line[i] === "[" && line.indexOf("](", i + 1) > 0) {
        const bracket = line.indexOf("](", i + 1);
        const end = line.indexOf(")", bracket + 2);
        if (end > bracket) {
          out += span("function", line.slice(i, bracket + 2), palette);
          out += span("string", line.slice(bracket + 2, end + 1), palette);
          i = end + 1;
          continue;
        }
      }
      out += esc(line[i]);
      i += 1;
    }
    return out;
  }
  return esc(line);
}

interface ScanState {
  blockClose: string | null;
}

/** 通用逐字符词法扫描。 */
function scanLine(line: string, g: Grammar, palette: Palette, state: ScanState): string {
  let out = "";
  let i = 0;
  const n = line.length;
  const lc = g.caseInsensitive ? (s: string) => s.toLowerCase() : (s: string) => s;

  while (i < n) {
    // 跨行块注释续体
    if (state.blockClose !== null) {
      const end = line.indexOf(state.blockClose, i);
      if (end === -1) {
        out += span("comment", line.slice(i), palette);
        return out;
      }
      out += span("comment", line.slice(i, end + state.blockClose.length), palette);
      i = end + state.blockClose.length;
      state.blockClose = null;
      continue;
    }

    // 行注释
    let isComment = false;
    for (const prefix of g.lineComment) {
      if (line.startsWith(prefix, i)) {
        out += span("comment", line.slice(i), palette);
        isComment = true;
        break;
      }
    }
    if (isComment) break;

    // 块注释
    if (g.blockComment !== null && line.startsWith(g.blockComment[0], i)) {
      const [open, close] = g.blockComment;
      const end = line.indexOf(close, i + open.length);
      if (end === -1) {
        out += span("comment", line.slice(i), palette);
        state.blockClose = close;
        return out;
      }
      out += span("comment", line.slice(i, end + close.length), palette);
      i = end + close.length;
      continue;
    }

    // 字符串字面量
    if (g.strings.length > 0 && g.strings.includes(line[i])) {
      const quote = line[i];
      let j = i + 1;
      while (j < n) {
        if (line[j] === "\\") {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      const raw = line.slice(i, j);
      let kind: TokenKind = "string";
      if (g.special === "json" || g.special === "yaml") {
        const rest = line.slice(j);
        if (/^\s*:/.test(rest)) kind = "function";
      }
      out += span(kind, raw, palette);
      i = j;
      continue;
    }

    // 数字字面量（含十六进制、浮点与指数）
    if (/[0-9]/.test(line[i]) || (line[i] === "-" && /[0-9]/.test(line[i + 1] ?? ""))) {
      const rest = line.slice(i);
      const m = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?)(?:[uUlLfF]{0,3})/.exec(rest);
      if (m) {
        out += span("number", m[0], palette);
        i += m[0].length;
        continue;
      }
    }

    // YAML 未加引号的键
    if (g.special === "yaml") {
      const km = /^[A-Za-z_][\w.-]*(?=\s*:)/.exec(line.slice(i));
      if (km) {
        out += span("function", km[0], palette);
        i += km[0].length;
        continue;
      }
    }

    // 标识符 / 关键字 / 类型 / 函数调用
    if (/[A-Za-z_$]/.test(line[i])) {
      const idMatch = /^[A-Za-z_$][A-Za-z0-9_$-]*/.exec(line.slice(i));
      if (idMatch) {
        const word = idMatch[0];
        const w = lc(word);
        const after = line.slice(i + word.length);
        let kind: TokenKind = "default";
        if (/^\s*\(/.test(after) || (g.keywords.has("fn") && /^\s*!/.test(after))) {
          kind = "function";
        } else if (g.keywords.has(w)) {
          kind = "keyword";
        } else if (g.types.has(w)) {
          kind = "type";
        } else if (g.builtins.has(w)) {
          kind = "function";
        } else if (g.special === "html" && /^\s*=/.test(after)) {
          kind = "type";
        }
        out += span(kind, word, palette);
        i += word.length;
        continue;
      }
    }

    out += esc(line[i]);
    i += 1;
  }
  return out;
}

/**
 * 把围栏代码块高亮为内联前景色 span 串。
 * @param code 累积的代码原文（保留换行）
 * @param lang 围栏语言 token
 * @param dark 代码底色是否深色
 */
export function highlightCode(code: string, lang: string, dark: boolean): string {
  const trimmed = lang.trim();
  const grammar = GRAMMARS.get(trimmed.toLowerCase());
  if (trimmed.length === 0 || grammar === undefined) {
    return esc(code);
  }
  const palette = dark ? DARK_PALETTE : LIGHT_PALETTE;
  const state: ScanState = { blockClose: null };
  const lines = code.split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (grammar.special === "diff" || grammar.special === "md") {
      out.push(highlightSpecialLine(line, grammar, palette));
    } else {
      out.push(scanLine(line, grammar, palette, state));
    }
  }
  return out.join("\n");
}
