# MWMD-WEB · 系统设计与有序任务分解

> 架构师：高见远（Bob） · 版本：v1.0 · 日期：2026-12-29
> 参照事实源：`D:/PROJECT/MWMD`（Tauri v2 + React 18，v0.1.7，`SPEC.md` v1.17，`src-tauri/src/render/mod.rs` 1370 行）
> 目标：`D:/PROJECT/MWMD-WEB` 纯静态 Web 应用（Vite 构建即可部署或本地打开），**零后端、零 Tauri、零新增依赖**。

---

## Part A · 架构总览

### 1. 实现方式与技术选型（Implementation Approach）

#### 1.1 核心难点

| 难点 | 说明 | 方案 |
|---|---|---|
| **无 Markdown 解析器依赖** | `node_modules` 仅有 React 18 / CodeMirror 6 / Vite / TypeScript；无 `marked`、`pulldown-cmark` WASM、无 `DOMPurify` | 自研纯 TS **CommonMark + GFM 子集事件流解析器**（`src/render/markdown.ts`），产出与 `pulldown-cmark::Event` 一一对应的 `MdEvent[]`，再交给**直接移植 Rust 状态机**的序列化器 |
| **单一渲染源与字节一致** | 预览、复制到公众号、导出 HTML 必须调用同一个 `renderMarkdown(md, theme, params)` | 引入 `RenderService.renderMarkdown` 作为**唯一出口**；三条路径在调用前不做任何 HTML 加工；`wxDark` 仅对预览的 HTML 字符串副本做映射，复制/导出路径根本不引用它 |
| **17 套主题 + 版式族 + H1–H6** | 主题不仅换色，还含 8 种标题版式 × 6 级、3 种引用/表格/分隔线版式、缩进/行距、12 项调色板 | 将 Rust `preset_spec`/`headings`/`quote_style`/`table_style`/`rule_style`/`radius`/`build`/`apply_params` **逐字符串平移**到 `src/render/themes.ts`，并保留 `ThemeSpec` 可序列化规格供可视化编辑器复用 |
| **代码块内联着色高亮** | 微信剥离 class，必须内联 `<span style="color:#...">`；无 `highlight.js`/`syntect` | 自研轻量词法高亮器（`src/render/highlight.ts`）：按语言族正则分词 → 内联前景色 span；按 `isDarkHex(code_bg)` 自适应暗/亮两套 base16-ocean 同族色板；无语言/未识别回退转义纯文本 |
| **安全风险面从 Rust 迁至 TS** | 外链协议白名单、原始 HTML 转义、自定义主题色值/行距清洗 | `safeHref`、`escapeHtml`/`escapeAttr`、`ThemeSpec.sanitized()` 严格照搬 Rust 逻辑；渲染核心**零 DOM 依赖**，可直接用 Node 跑断言 |
| **桌面文件树 → 浏览器文件能力** | 无 `std::fs` / `rfd` / `notify` | `FileAccess` 适配层：`FileSystem Access API`（`showDirectoryPicker`/`showOpenFilePicker` 句柄读写）+ File input 降级 + 拖放 `.md` + `localStorage` 草稿自动保存 + 手动「保存到文件」下载 |
| **富文本剪贴板** | 无法写 Windows `CF_HTML` 原生格式 | `navigator.clipboard.write([ClipboardItem{'text/html','text/plain'}])` 为主（浏览器粘贴到微信编辑器时自动转 CF_HTML）；`oncopy` + `clipboardData.setData` 降级；失败给出明确提示与导出 HTML 建议 |

#### 1.2 框架与架构模式

- **技术栈（全部已在 `MWMD-WEB/node_modules` 离线就绪）**：React 18.3.1 + react-dom 18.3.1、CodeMirror 6（`@codemirror/state` 6.7.4、`@codemirror/view` 6.43.11、`@codemirror/lang-markdown` 6.5.2、`codemirror` 6.0.2）、Vite 6.4.3 + `@vitejs/plugin-react` 4.7.0、TypeScript 5.9.3、`@types/react` 18.3.31 / `@types/react-dom` 18.3.7。
- **架构模式**：分层 + 单一渲染源（Single Source of Truth）+ 适配器模式（文件/剪贴板/导出）+ 受控 React 状态（App 为唯一编排器，CodeMirror 为受控外部视图）。
- **关键 TypeScript 配置**：`tsconfig.json` 需开启 `"allowImportingTsExtensions": true`（配合 `noEmit: true`），使 `src/render/**` 内部 import 统一写 `.ts` 后缀 — 这样 **Node v22 可直接 `import('./src/render/index.ts')` 执行渲染核心做断言**，Vite 亦能正常解析。
- **视觉体系**：复刻 `styles.css` 品牌蓝令牌（`#2f6fed`/`#5cb8ff`，hue≈218），CSS 变量驱动浅色/深色/跟随系统，`--ui-font`/`--ui-size` 仅作用于界面 chrome，不影响文章预览。

### 2. 模块分层与数据流图

```mermaid
flowchart TB
    subgraph UI["UI 层（React 18，薄编排）"]
        APP["App.tsx<br/>状态编排 / 防抖 / 联动滚动 / 快捷键"]
        MENU["MenuBar.tsx"]
        ED["Editor.tsx<br/>CodeMirror 6 + 工具栏"]
        TREE["FileTree.tsx / 标签栏 / 拖放区"]
        TE["ThemeEditor.tsx"]
        HELP["HelpModal.tsx / Modal.tsx / Icon.tsx"]
    end

    subgraph CORE["单一渲染核心（纯 TS，零 DOM 依赖，Node 可直跑）"]
        RS["render/index.ts<br/>renderMarkdown(md, theme, params)"]
        MP["render/markdown.ts<br/>CommonMark+GFM → MdEvent[]"]
        WB["render/themes.ts<br/>17 预设 / Head×6 / Quote / Table / Rule / applyParams / sanitized"]
        HL["render/highlight.ts<br/>轻量词法高亮 → 内联 span"]
        WX["wxDark.ts（仅预览展示）<br/>DOMParser + HSL 映射"]
    end

    subgraph PLATFORM["平台适配层（浏览器 API）"]
        FA["platform/files.ts<br/>FileAccess / FSA / File input / 拖放"]
        CB["platform/clipboard.ts<br/>ClipboardItem + oncopy 降级"]
        EX["platform/export.ts<br/>独立 HTML 下载 / window.print"]
        ST["storage/config.ts<br/>localStorage: Config + 草稿"]
    end

    MENU --> APP
    TREE --> APP
    ED --> APP
    TE --> APP
    HELP --> APP
    APP -->|"md + activeTheme + params"| RS
    RS --> WB
    RS --> MP
    RS --> HL
    RS -->|"H（全内联样式 HTML）"| APP
    APP -->|"仅预览：toWxDark(H) → H_dark"| WX
    WX -->|"H_dark"| APP
    APP -->|"H（未经过 wxDark）"| CB
    APP -->|"H → standaloneDocument"| EX
    APP <--> FA
    APP <--> ST
```

**实时预览数据流**：`Editor.onChange(md)` → `onDocChange` 同步 `pendingSave` → `setMd` → 150ms 防抖（带 `renderSeq` 丢弃过期结果）→ `renderMarkdown(md, activeTheme, params)` → `previewHtml = wxDark ? toWxDark(html) : html` → `dangerouslySetInnerHTML`。

### 3. 核心不变式（Invariants）

1. **单一渲染源**：`renderMarkdown(md, activeTheme, params)` 是预览、复制到公众号、导出 HTML/打印 PDF 的**唯一 HTML 生成入口**；三处入参组合完全一致，输出字符串**字节一致**。`toWxDark` 只作用于 `previewHtml` 展示副本，不进入复制/导出调用链。
2. **微信只认内联样式**：文章 HTML 所有元素带 `style="..."`，无 `class`、无 `<style>`（导出文档中的 `<style>` 仅用于 `@page` 打印布局，不含文章样式）；代码块高亮只用 `<span style="color:#...">`。
3. **主题 = Spec → Theme → applyParams**：17 套预设与自定义主题共用 `presetSpec`/`ThemeSpec`/`build`/`applyParams`，自定义主题（`custom:<id>`）与编辑器草稿不引入第二条渲染管线。
4. **全局排版参数只追加、不改 md**：字体/字号/对齐追加到相关元素内联样式串末尾（后声明者胜）；`h1–h6` **仅**追加 `font-family`，其字号阶梯与对齐保留主题版式设计。
5. **不安全输入一律降级**：链接仅放行 `http:`/`https:`/`mailto:`（剔除 ASCII 控制字符与空白后判断）；`Event::Html`/`InlineHtml` 转义为可见文本；主题 12 项颜色须 `/^#[0-9a-f]{6}$/i`、行距须 `[1.0,3.0]`，否则回退 `default` 预设。
6. **渲染核心零 DOM 依赖**：`src/render/**` 仅使用纯字符串/数组运算，保证 Node 可直接做断言；`DOMParser` 仅存在于 `src/wxDark.ts`（浏览器侧预览层）。

### 4. 桌面能力 → Web 等价能力映射（务实边界）

| 桌面版能力（MWMD） | Web 版等价/替代 | 取舍说明 |
|---|---|---|
| 无边框标题栏 + 窗口最小化/最大化/关闭 | 浏览器原生标题栏，仅保留网页内菜单条与「复制到公众号」主按钮 | 不复刻 `data-tauri-drag-region`、`winbtns` |
| `rfd` 选择文件夹 + 多工作区根 + `notify` 热刷新 | File System Access API `showDirectoryPicker`（多目录句柄）+ 拖放文件夹/`.md` + `<input webkitdirectory>` 降级 | **无目录变更监听**；外部改动需重新打开/刷新目录 |
| `std::fs` 读写 + 原子写 + 800ms 自动保存 + 冲突检测 + GBK 编码探测 | `localStorage` 草稿自动保存（800ms 防抖，切标签前 flush）+ 「保存到文件」（写回文件句柄或下载 `.md`） | Web 统一 UTF-8；无文件 mtime 冲突检测；首次打开的磁盘句柄需用户重新授权 |
| 回收站 / 重命名 / 新建文件夹 | FSA `removeEntry`/`createDirectory`/`move`（`move` 不可用时降级为「另存为 + 删除」并提示）；草稿库内可自由增删改名 | 不做系统回收站 |
| `CF_HTML` 剪贴板（Windows） | `ClipboardItem{'text/html','text/plain'}`，`oncopy.setData` 降级 | 浏览器在粘贴时生成 CF_HTML，**微信端保真度需在真实浏览器验证**（见风险 R1） |
| WebView2 `PrintToPdf` 静默导出 | `window.print()` 兜底（P1） | 会弹出系统打印对话框、非静默；选「另存为 PDF」 |
| `read_image` → base64 大图预览 | 目录句柄 `getFile()` → `URL.createObjectURL`（P1） | 输出 HTML 仍**绝不出现 `<img>`** |
| 内容级全文搜索 | 对已打开/已导入文档做内存搜索（P1） | 未打开的磁盘文件不预读 |
| 检查更新 / GitHub Releases | **不做** | 纯静态离线 Web 应用 |
| 图片/公式编号占位 | 图片占位 P0 严格对齐 Rust；公式/Mermaid 降级见 §5「UNCLEAR」 | `render/mod.rs` v0.1.7 事实源仅实现图片占位 |

---

## Part B · 文件清单（File List）

> 共 21 个 `src/` 源文件 + 4 个根目录配置文件 = 25 个文件；模块按 `render`（纯逻辑）/ `platform`（浏览器能力）/ `storage`（持久化）/ `components`（UI）解耦。

| 相对路径 | 职责 | 优先级 |
|---|---|---|
| `package.json` | 项目元数据、`type: module`、脚本 `dev`/`build`/`typecheck`；**依赖仅声明已离线存在的包，版本与 `node_modules` 对齐** | P0 |
| `index.html` | Vite 入口，`<div id="root">`，中文 lang，无外链资源 | P0 |
| `vite.config.ts` | `@vitejs/plugin-react`、构建 `target: es2021`、`outDir: dist`、`base: './'`（保证本地静态打开/子路径部署） | P0 |
| `tsconfig.json` | `strict: true`、`jsx: react-jsx`、`moduleResolution: bundler`、`noEmit: true`、**`allowImportingTsExtensions: true`**（Node 直跑 TS 关键） | P0 |
| `src/main.tsx` | React 18 `createRoot` 挂载 + 全局 `styles.css` | P0 |
| `src/styles.css` | 复刻品牌蓝令牌与全部布局样式（浅/深/`html.dark`、工具栏、预览画布、弹窗、toast、拖拽高亮、标签栏） | P0 |
| `src/i18n.ts` | 复刻 `MWMD/src/i18n.ts` 中英字典 + Web 新增文案（打开文件/保存/拖放/剪贴板失败等） | P0 |
| `src/wxDark.ts` | 逐行复刻 `MWMD/src/wxDark.ts`：`DOMParser` + HSL 前景/背景映射；仅用于预览 | P0 |
| `src/render/types.ts` | `Theme`、`ThemeSpec`、`ThemeParams`、`ThemeMeta`、`CustomTheme`、`MdEvent`/`MdTag`、`HeadStyle` 等类型 | P0 |
| `src/render/themes.ts` | `presetSpec`（17 套）、`themeSpecFromPreset`、`availableThemes`、`headings`(8×6)、`radius`、`quoteStyle`、`ruleStyle`、`tableStyle`、`build`、`applyParams`、`themed`/`themedSpec`、`isDarkHex`、`isHex6`、`fontStack`、`alignCss` | P0 |
| `src/render/markdown.ts` | 纯 TS CommonMark + GFM 子集解析器，产出 `MdEvent[]`（块级 + 行内 + 脚注字面定义） | P0 |
| `src/render/highlight.ts` | 无依赖轻量词法高亮器：语言族语法表、暗/亮两套 base16-ocean 同族色板、逐行内联 `<span style="color:#...">` | P0 |
| `src/render/index.ts` | **`renderMarkdown(md, theme, params)` 单一入口**、`serialize(events, theme)`、`escapeHtml`、`escapeAttr`、`safeHref`、`standaloneDocument` | P0 |
| `src/storage/config.ts` | `Config` / 草稿 `DocState` 的 `localStorage` 读写、JSON 校验与默认值合并、配额错误兜底 | P0 |
| `src/platform/files.ts` | `FileAccess` 接口 + `FsAccessAdapter`（FSA 目录/文件句柄）+ `FallbackFileAccess`（File input/下载）+ 拖放解析 + 虚拟文档树构建 | P0 |
| `src/platform/clipboard.ts` | `ClipboardAdapter` 接口 + `BrowserClipboard`（`ClipboardItem` 主路径、`oncopy.setData` 降级、失败抛友好错误） | P0 |
| `src/platform/export.ts` | `downloadMd`、`downloadHtml`（Blob + `<a download>`）、`printDocument`（新窗口/iframe + `window.print()`） | P0/P1 |
| `src/components/Icon.tsx` | 复刻内置线性 SVG 图标集（`currentColor`），补充 Web 所需图标 | P0 |
| `src/components/Modal.tsx` | 复刻 `useModal()`（Promise 化 prompt/confirm） | P0 |
| `src/components/MenuBar.tsx` | 复刻自绘下拉菜单（文件/视图/帮助/关于），按 `color`/`publish`/`custom` 分组主题；移除检查更新与窗口控制 | P0 |
| `src/components/Editor.tsx` | CodeMirror 6 + `basicSetup` + `markdown()` + `EditorView.lineWrapping` + 分组工具栏 + 正文字号/字体/对齐 + **Ctrl+S/B/I/Shift+C 快捷键** + `scrollElementRef` | P0 |
| `src/components/FileTree.tsx` | 复刻树形节点渲染，适配虚拟路径；配合文档标签栏、新建/导入/删除/拖放区 | P0 |
| `src/components/ThemeEditor.tsx` | 复刻可视化主题编辑器（4 版式族 + 行距 + 缩进 + 12 色 + 基于预设载入 + 实时预览草稿） | P0 |
| `src/components/HelpModal.tsx` | 复刻中英双语 Markdown 语法对照表 | P1 |
| `src/App.tsx` | 全局状态编排、150ms 防抖渲染、`wxDark` 派生、主面板联动滚动、主题草稿、文件/剪贴板/导出动作、toast | P0 |

---

## Part C · 核心接口设计（Data Structures and Interfaces）

### 1. 渲染核心类型（`src/render/types.ts`）

```ts
export type HeadStyleToken = "bar" | "underline" | "block" | "pill" | "bracket" | "academic" | "magazine" | "book";
export type QuoteStyleToken = "bar" | "card" | "rule";
export type TableStyleToken = "grid" | "striped" | "three_line";
export type RuleStyleToken = "solid" | "dashed" | "double";

// 与 Rust render::ThemeSpec 字段一一对应（可 JSON 序列化，供自定义主题持久化）
export interface ThemeSpec {
  head: string; quote: string; table: string; rule: string;
  indent: boolean; lh: string;
  accent: string; soft: string; head_c: string; link: string;
  code_bg: string; code_fg: string; inline_bg: string; inline_fg: string;
  border: string; ph_border: string; ph_bg: string; ph_fg: string;
}

// 与 Rust render::Theme 字段一一对应（元素 → 内联样式串）
export interface Theme {
  h1: string; h2: string; h3: string; h4: string; h5: string; h6: string;
  p: string; strong: string; em: string; del: string;
  code_inline: string; pre: string; code: string; code_dark: boolean;
  blockquote: string; ul: string; ol: string; li: string; a: string;
  table: string; th: string; td: string; td_alt: string; hr: string;
  placeholder: string; placeholder_label: string; placeholder_caption: string;
}

export interface ThemeParams {
  font_family: string;   // 默认 "sans"
  font_size: number;     // 默认 16（14–20）
  align: string;         // "left" | "center" | "right" | "justify"
}

export interface ThemeMeta {
  id: string; name_zh: string; name_en: string; category: "color" | "publish";
}
export interface CustomTheme {
  id: string; name_zh: string; name_en: string; spec: ThemeSpec;
}
export interface ThemeDraft {
  id: string | null; nameZh: string; nameEn: string; spec: ThemeSpec;
}

// 与 pulldown-cmark::Event 对齐的事件流（供序列化器直接移植 Rust match 分支）
export type MdEvent =
  | { type: "Start"; tag: MdTag }
  | { type: "End"; tag: MdTagEnd }
  | { type: "Text"; text: string }
  | { type: "Code"; text: string }
  | { type: "FootnoteReference"; label: string }
  | { type: "SoftBreak" }
  | { type: "HardBreak" }
  | { type: "Rule" }
  | { type: "Html" | "InlineHtml"; text: string }
  | { type: "TaskListMarker"; checked: boolean };

export type MdTag =
  | { kind: "Heading"; level: number }
  | { kind: "Paragraph" }
  | { kind: "FootnoteDefinition"; label: string }
  | { kind: "Strong" } | { kind: "Emphasis" } | { kind: "Strikethrough" }
  | { kind: "CodeBlock"; info: string }
  | { kind: "Link"; destUrl: string }
  | { kind: "Image"; destUrl: string }
  | { kind: "List"; start: number | null }
  | { kind: "Item" } | { kind: "BlockQuote" }
  | { kind: "Table" } | { kind: "TableHead" } | { kind: "TableRow" } | { kind: "TableCell" };

export type MdTagEnd =
  | "Heading" | "Paragraph" | "FootnoteDefinition" | "Strong" | "Emphasis" | "Strikethrough"
  | "CodeBlock" | "Link" | "Image" | "ListOrdered" | "ListUnordered" | "Item"
  | "BlockQuote" | "TableHead" | "TableRow" | "TableCell" | "Table";
```

### 2. 单一渲染入口签名（`src/render/index.ts`）

```ts
/**
 * 唯一渲染入口：预览 / 复制 / 导出全部调用本函数，字节一致。
 * @param md     Markdown 原文
 * @param theme  预设 id（如 "default"）、"custom:<id>" 或编辑器草稿 ThemeSpec
 * @param params 全局排版参数（字体/字号/对齐）
 */
export function renderMarkdown(
  md: string,
  theme: string | ThemeSpec,
  params: ThemeParams
): string {
  const t = resolveTheme(theme, params);      // sanitized → build → applyParams
  const events = parseMarkdown(md);           // CommonMark + GFM 事件流
  return serialize(events, t);                // 全内联样式 HTML
}

export function escapeHtml(s: string): string;   // & < >
export function escapeAttr(s: string): string;   // escapeHtml + "
export function safeHref(url: string): string | null;
export function standaloneDocument(contentHtml: string, title: string): string;
```

> `resolveTheme(theme, params)` 逻辑：若 `theme` 为 `ThemeSpec` → `themedSpec(spec, params)`；若以 `custom:` 开头 → 从 `Config.custom_themes` 找 `spec` 后 `themedSpec`，找不到回退 `default`；否则 `themed(id, params)`。为保持 `renderMarkdown` 纯函数、无全局状态，自定义主题查找可由 `App` 在调用前解析成 `ThemeSpec` 传入；即 `activeTheme: string | ThemeSpec` 已经体现了「草稿 > 自定义主题 > 预设」优先级。

### 3. 文档与配置状态（`src/storage/config.ts`、`src/platform/files.ts`）

```ts
export interface DocState {
  id: string;              // "draft:<uuid>" | "fs:<root>/<relative>" | "file:<uuid>"
  name: string;            // 含扩展名，如 "article.md"
  md: string;              // 当前编辑器内容
  savedMd: string;         // 已落盘/已存草稿基线，派生 dirty
  encoding: "utf8";        // Web 统一 UTF-8
  dirty: boolean;
  handleKey?: string;      // 指向 FSA 句柄表的键
  mtime?: number;
}

export interface DocNode {
  name: string; path: string; is_dir: boolean; is_image: boolean; children?: DocNode[];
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
  open_doc_ids: string[];                         // Web 新增：标签栏恢复
  active_doc_id: string | null;
}
```

**自定义主题存储格式**（与 Rust `Config.custom_themes` 完全兼容）：
```json
{
  "id": "ctm8x2k",
  "name_zh": "我的主题",
  "name_en": "My Theme",
  "spec": {
    "head": "bar", "quote": "card", "table": "striped", "rule": "solid",
    "indent": false, "lh": "1.75",
    "accent": "#2f6fed", "soft": "#eef3fe", "head_c": "#16233d", "link": "#2f6fed",
    "code_bg": "#1e2430", "code_fg": "#d6deeb", "inline_bg": "#eef1f6", "inline_fg": "#2f6fed",
    "border": "#d5dcec", "ph_border": "#2f6fed", "ph_bg": "#eef3fe", "ph_fg": "#1e40af"
  }
}
```
选用时 `theme = "custom:" + id`；渲染前必过 `ThemeSpec.sanitized()`。

### 4. 文件访问适配层接口（`src/platform/files.ts`）

```ts
export interface FileAccess {
  canPersistentWrite(): boolean;                      // FSA true / 降级 false
  openDirectory(): Promise<{ rootName: string; rootId: string } | null>;
  openFile(): Promise<DocState | null>;
  readDoc(id: string): Promise<DocState>;
  writeDoc(id: string, md: string): Promise<void>;    // 降级实现：触发下载
  createDoc(dirId: string, name: string): Promise<DocState>;
  deleteEntry(id: string): Promise<void>;
  listTree(): Promise<DocNode[]>;
  readImage(id: string): Promise<string | null>;      // P1：objectURL
  importDroppedFiles(items: DataTransferItemList): Promise<DocState[]>;
}
```
- `FsAccessAdapter`：持有 `Map<rootId, FileSystemDirectoryHandle>` 与 `Map<fileId, FileSystemFileHandle>`，递归扫描目录（跳过隐藏项 `.`/`_` 开头，纳入 `.md`/`.markdown` 与图片扩展名白名单 png/jpg/jpeg/gif/webp/bmp/svg），虚拟路径 `rootName/a/b.md` 与桌面树形一致；写回用 `createWritable()`；`showSaveFilePicker` 供「另存为」。
- `FallbackFileAccess`：`<input type="file" multiple accept=".md,.markdown">` 与 `<input webkitdirectory>` 读取 `File.text()`，保存到内存 + `downloadMd`；明确告知用户在非 Chromium/非安全上下文下无法写回原文件。

### 5. 剪贴板适配层接口（`src/platform/clipboard.ts`）

```ts
export interface ClipboardAdapter {
  copyRichText(html: string, plain: string): Promise<boolean>;
}
```
- 主路径（需 secure context + 用户手势）：
  ```ts
  await navigator.clipboard.write([
    new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }),
      "text/plain": new Blob([plain], { type: "text/plain" }),
    }),
  ]);
  ```
- 降级路径：隐藏 `contenteditable` 元素，监听 `copy` 事件并 `e.clipboardData.setData("text/html", html)` + `setData("text/plain", plain)`，再 `document.execCommand("copy")`。相比直接选中 DOM，此方式**保留原始 HTML 字符串**，避免浏览器额外包裹 `<div>`/`<meta>`。
- 失败：抛出含原因的中文/英文错误，toast 提示「复制失败，请使用『导出单文件 HTML』或在 HTTPS/localhost 下打开并允许剪贴板权限」。

### 6. 类图

完整类图见 `docs/class-diagram.mermaid`（含数据模型、服务类、适配层接口与关系标注）。

---

## Part D · 渲染管线复刻方案

### 1. Rust → TypeScript 逐函数迁移映射

| Rust (`src-tauri/src/render/mod.rs`) | TS 对应 | 迁移要求 |
|---|---|---|
| `preset_spec` (L51–186) | `themes.ts: presetSpec(id)` | **17 套 12 色 + 版式 + indent + lh 逐字抄录**，未知 id 回退 `default` 活力橙 |
| `HeadStyle` / `headings` (L190–318) | `types.ts` token + `themes.ts: headings()` | 8 版式 × 6 级 = 48 条内联样式串逐字平移，`dim = "#98a0ab"` |
| `radius` (L321–328) | `themes.ts: radius()` | Block/Pill 10；Bar/Bracket/Magazine 4；Underline/Academic 2；Book 6 |
| `quote_style` (L330–345) | `themes.ts: quoteStyle()` | Bar / Card(`r+2`) / Rule 三条逐字平移 |
| `rule_style` (L347–353) | `themes.ts: ruleStyle()` | Solid / Dashed / Double |
| `table_style` (L356–378) | `themes.ts: tableStyle()` | Grid / Striped(`td_alt`) / ThreeLine（`border:none` 无竖线） |
| `is_dark_hex` / `is_hex6` (L382–398) | `themes.ts: isDarkHex()` / `isHex6()` | 亮度 `(0.299R+0.587G+0.114B)/255 < 0.5`；非法色 → `true`(暗) |
| `build` (L448–486) | `themes.ts: build()` | 28 个 `Theme` 字段逐字平移；`code_inline` 圆角 `r.clamp(3,4)`、`pre` 圆角 `r+2`、`placeholder` 圆角 `r+2` |
| `ThemeSpec::from_preset/sanitized/to_theme` (L560–668) | `themes.ts: themeSpecFromPreset/sanitized/toTheme` | 12 色 `/^#[0-9a-f]{6}$/i`、`lh` 数值 `[1.0,3.0]` 保留原串否则钳制两位小数、非法回退 `default` |
| `available_themes` (L670–703) | `themes.ts: availableThemes()` | 17 项 id/中英名/category 完全一致 |
| `escape_html` / `escape_attr` (L706–712) | `index.ts: escapeHtml()` / `escapeAttr()` | 仅替换 `& < >`；属性额外 `"` → `&quot;`，**不多转义单引号** |
| `standalone_document` (L716–744) | `index.ts: standaloneDocument()` | 完全一致的 `<!DOCTYPE>`/`<style>`/@page/`.doc` 打印 CSS |
| `font_stack` / `align_css` / `apply_params` (L800–853) | `themes.ts: fontStack/alignCss/applyParams` | 18 个字体 token 栈逐字平移；追加顺序见下 |
| `safe_href` (L867–878) | `index.ts: safeHref()` | 过滤 `isAsciiControl || isAsciiWhitespace` 后 lowercase 前缀判断 |
| `render_markdown` (L882–1052) | `markdown.ts: parseMarkdown` + `index.ts: serialize` | 事件流与序列化状态机**逐分支平移**，保证标签/属性/样式顺序字节一致 |
| `highlight_code` (L419–446) | `highlight.ts: highlightCode()` | 保留内联前景 span、明暗自适应与无语言回退语义；具体词法/色板为自研等价（见 §3） |
| `placeholder_html` (L757–767) | `index.ts: placeholderHtml()` | `<section style=…><p style=…>【此处插入图片 N】</p><p style=…>escapeHtml(dest_url)</p></section>` |
| `toWxDark` (`src/wxDark.ts`) | `src/wxDark.ts` | 逐行复刻 119 行，含 `FG_PROPS`/`BG_PROPS`、HSL 阈值与 alpha 处理 |

### 2. 必须逐项对齐的样式细节清单（避免「只换色不换版式」或样式漂移）

**A. 主题规格层（17 套）**
- [ ] 8 套 `color`：`default` 活力橙、`wechat` 微信绿、`minimal` 极简黑白、`purple` 暗夜紫、`teal` 清新青、`crimson` 暖阳红、`forest` 森林绿、`morandi` 莫兰迪。
- [ ] 9 套 `publish`：`business` 商务、`tech` 科技、`academic` 学术、`research` 科研、`workplace` 职场、`report` 报告、`paper` 论文（indent=true, lh=1.9）、`magazine` 杂志、`book` 书籍（indent=true, lh=1.95）。
- [ ] 每套的 4 版式 token、indent、lh 与 12 色见附录 A；**颜色不得自创或近似替换**。

**B. 标题层（8 版式 × H1–H6 独立）**
- [ ] Bar：26/22/19/17/15/14px，H1 居中、H2 `border-left:5px solid accent` + `background:soft`、H3 `border-left:3px`、H6 `color:#98a0ab`。
- [ ] Underline：26/22/19/17/15/14px，H2 `border-bottom:2px solid accent`、H3 `1px solid border`。
- [ ] Block：26/21/19/17/15/14px，H1/H2 `color:#ffffff;background:accent`、H3 `color:accent;background:soft`、H4 `border-left:4px`。
- [ ] Pill：26/21/19/17/15/14px，H2 居中 `border-radius:14px`、H3 `border-radius:10px`、H4 `border-left:4px;border-radius:2px`。
- [ ] Bracket：26/21/19/17/15/14px，H2 `border-top:1px solid accent;border-bottom:1px solid accent`、H3 `border-bottom:1px dotted border`。
- [ ] Academic：24/20/17/15/14/13px，H1 居中、H2 `border-bottom:1px solid border`、H3 `font-style:italic`。
- [ ] Magazine：30/24/20/17/15/13px，H1 `color:accent;line-height:1.2`、H2 `border-bottom:3px solid accent`、H4 `border-left:4px`。
- [ ] Book：28/22/19/17/15/14px，H1/H2 居中、H2 `border-bottom:1px solid border`、H4 与 H6 `font-style:italic`。

**C. 板块层**
- [ ] `radius(h)` 圆角语言统一作用于 `code_inline`（clamp 3–4）、`pre`（r+2）、`blockquote`（r 或 r+2）、`placeholder`（r+2）。
- [ ] 引用 3 版式：Bar（`border-left:4px solid accent;background:soft;color:#5a6069`）、Card（`border:1px solid border;font-style:italic;r+2`）、Rule（上下细线 + 居中斜体 `color:#6a7079`）。
- [ ] 表格 3 版式：Grid（全网格 + `th` 柔和底）、Striped（`th` 强调色白字 + `td` 白底 / `td_alt` soft 底，按表体 `body_row % 2 == 0` 切换）、ThreeLine（仅顶线/表头底线/底线 2px，`td` 无竖线 `border:none`）。
- [ ] 分隔线 3 版式：Solid `1px solid` / Dashed `1px dashed` / Double `3px double`，均 `border:none;margin:24px 0`（Double 为 `26px 0`）。
- [ ] 正文 `p`：`margin:12px 0;line-height:{lh};` + `indent` 时 `text-indent:2em;`；`li` 固定 `line-height:1.75`；`strong` 用 `accent`；`del` `color:#999999`；`a` 用 `link` 且 `text-decoration:none`。

**D. 全局参数追加顺序（`applyParams`）**
- [ ] `p` += `font-family` + `font-size` + `text-align`；`li` += `font-family` + `font-size`；
- [ ] `blockquote`、`td`、`td_alt`、`th`、`h1`–`h6` 各 += `font-family` **仅此一项**；
- [ ] `fontStack` 18 个 token 与 `alignCss` 4 值逐字对齐；标题字号阶梯与对齐不受覆盖。

**E. 序列化逐节点细节**
- [ ] 标签与属性顺序、`<hr style="..."/>` 自闭合、`<br/>`、`<thead><tr>`、`</tr></thead><tbody>`、`<ol start="N">` 与 Rust 完全一致。
- [ ] 脚注：`FootnoteDefinition` 的 `label` 暂存 `fn_pending`，下一个 `<p>` 开头输出 `[^label]: `；空定义则在 `TagEnd::FootnoteDefinition` 输出 `<p style="t.p">[^label]:</p>`；`FootnoteReference` 输出 `[^label]`；启用脚注解析但按字面渲染。
- [ ] 原始 HTML（`Html`/`InlineHtml`）一律 `escapeHtml`；`in_image` 时屏蔽 `Text`；`in_code` 时 `Text` 累积到 `code_buf` 而非直接输出；`FootnoteReference` 在 `in_image`/`in_code` 时不输出。
- [ ] 链接栈 `link_open: boolean[]`：非法协议 push `false`，`End(Link)` 时仅在 `true` 时补 `</a>`；图片包在链接内也能正确开合一次。
- [ ] 占位块文案固定中文 `【此处插入图片 N】`（不随界面语言变化），副行显示 `escapeHtml(dest_url)`，图片/公式共用同一全局 `counter`（见 §5 UNCLEAR）。
- [ ] 任务列表标记 `<span style="{code_inline}">☑/☐</span> `（含尾随空格）。
- [ ] 表格奇偶行：`body_row` 从 0 计，遇 `TableRow` 递增，`row_alt = body_row % 2 == 0`。

**F. 安全与深色预览**
- [ ] `safeHref`：先剔除 ASCII 控制字符与空白，再 lowercase 判断 `https://`/`http://`/`mailto:`，返回**清理后的原大小写串**，`href` 经 `escapeAttr`。
- [ ] `ThemeSpec.sanitized()`：12 色非法回退 `default` 对应色；`lh` 解析为浮点数，1.0–3.0 保留原串，超界钳制为两位小数，非数值回退 `"1.75"`；未知版式 token 回退默认版式。
- [ ] `wxDark.ts`：前景 `l>0.5 ? min(0.92,l) : max(0.6,1-l)`、饱和度 ×0.9；背景 `l>0.5 ? 0.12+(1-l)*0.16 : l*0.55+0.05`、饱和度 ×0.8；`FG_PROPS` = `color` + 四向 `border-*-color`，`BG_PROPS` = `background-color`；alpha<1 输出 `rgba(...)`，否则 `rgb(...)`；解析失败返回原 HTML。

### 3. 无新依赖下的代码高亮策略

- **设计**：`highlight.ts` 内置 `Grammar` 表（`keywords`、`types`、`builtins`、行注释/块注释正则、字符串定界符、数字正则），覆盖常见语言族：`js/ts/jsx/tsx`、`rust`、`python`、`java/c/c++/go`、`html/xml`、`css`、`json`、`bash/sh`、`sql`、`yaml`、`diff`、`markdown`；可通过 token 与扩展名别名解析（对应 Rust `find_syntax_by_token` → `find_syntax_by_extension`）。
- **输出契约**：逐行扫描（`code.split("\n")` 保留末行空行），将每行切成互不重叠的 token，仅对非默认 token 输出 `<span style="color:#rrggbb">${escapeHtml(token)}</span>`；**只输出前景色**，背景仍由 `Theme.pre` 决定；无 class、不嵌套 span、不产生背景色，完全兼容 `wxDark` 前景映射。
- **明暗色板**：`code_dark === true` 用 base16-ocean.dark 同族（keyword `#b48ead`、string `#a3be8c`、comment `#65737e`、number `#d08770`、function `#8fa1b3`、type `#ebcb8b`、default `#c0c5ce`）；`false` 用 base16-ocean.light 同族（keyword `#8a4f9e`、string `#2e7d4f`、comment `#7b8794`、number `#b35c2e`、function `#2b6b8f`、type `#9a6b17`、default `#2b303b`）。
- **回退与性能**：`lang.trim()` 为空或不在词法表 → 直接 `escapeHtml(code)`，不输出任何 span；语法表 `Map` 模块级缓存一次（对应 Rust `OnceLock`）。
- **可接受的差异**：自研词法高亮无法与 `syntect` 逐字节/逐 token 完全一致（无第三方依赖的必然取舍）；验收保证**结构契约**（内联 color span、按底色明暗自适应、无语言回退纯文本、不破坏 HTML 转义）与所有非高亮节点字节一致。

### 4. Markdown 事件流解析器设计（`src/render/markdown.ts`）

- **块级**：ATX 标题（`#` 1–6）、围栏代码块（`` ``` `` / `~~~`，取 info 首 token）、4 空格缩进代码块、块引用（`>`，支持嵌套）、无序/有序列表（`-`/`*`/`+`、`N.`/`N)`，含 `start` 与任务列表 `[ ]`/`[x]`）、分隔线（`---`/`***`/`___`）、GFM 表格（表头 + 分隔行 + 数据行）、脚注定义（`[^label]:`，含 4 空格续行）、段落、原始 HTML 块（按 `Html` 事件输出以便转义）。
- **行内**：反斜杠转义、代码跨度（`` ` ``）、强调/强强调（`*`/`_`，含 `**`/`__`）、删除线（`~~`）、链接 `[text](dest)` / `[text](<dest with spaces>)` / 引用式链接、图片 `![alt](dest)`（含 `<...>` 与尖括号/空格路径）、自动链接 `<https://...>`、脚注引用 `[^label]`、硬换行（行尾两空格或 `\`）、软换行、原始行内 HTML（作为 `InlineHtml` 转义）。
- **实现技巧**：先做块级扫描产出行区间与块类型，再对行内文本做一次带位置的递归下降解析，避免正则嵌套歧义；`parseMarkdown` 仅依赖字符串与数组，可在 Node 直接运行。

---

## Part E · 程序调用流程（Program Call Flow）

完整时序图见 `docs/sequence-diagram.mermaid`，覆盖：启动与配置恢复、编辑→防抖预览、主面板联动滚动、复制到公众号、导出 HTML/打印 PDF、打开文件夹与保存、主题编辑器草稿实时预览。

---

## Part F · 有序任务列表（Task Decomposition）

> 严格 5 个任务，按「基础设施 → 渲染核心 → UI 与交互 → 文件/剪贴板/持久化 → 验证加固」排序；每项包含具体动作与验收标准，便于工程师批量完成。

### T01 · 项目基础设施与视觉令牌 · P0
- **涉及文件**：`package.json`、`index.html`、`vite.config.ts`、`tsconfig.json`、`src/main.tsx`、`src/styles.css`、`src/i18n.ts`
- **依赖**：无
- **具体动作**：
  1. `package.json` 仅声明离线已安装包（`react`/`react-dom`/`codemirror`/`@codemirror/*`，devDeps：`vite`/`@vitejs/plugin-react`/`typescript`/`@types/*`），版本对齐 `D:/PROJECT/MWMD-WEB/node_modules` 实际版本；脚本 `dev`/`build`/`typecheck` 使用直接调用 `node node_modules/...` 或等价形式（不依赖 pnpm）。
  2. `tsconfig.json` 设 `strict: true`、`noEmit: true`、`jsx: react-jsx`、`moduleResolution: bundler`、**`allowImportingTsExtensions: true`**。
  3. `vite.config.ts` 设 `base: './'`、`target: es2021`、`outDir: dist`。
  4. 从 `MWMD/src/styles.css` 全量复刻品牌蓝令牌与布局，删去 `.winbtns`/`.titlebar .drag`/`.conflict-bar` 等桌面专属样式，增加 `.tabs`/`.drop-zone`/`.sidebar-foot` 等 Web 样式；保留 `.preview.wx-dark`、`.cm-selectionBackground` 半透明选区与 `.cm-activeLine` 半透明当前行约束。
  5. 从 `MWMD/src/i18n.ts` 复刻字典，补充 Web 文案键（打开文件夹/打开文件/保存到文件/另存为/拖放导入/复制失败/本地草稿说明/打印 PDF 等）。
- **验收标准**：`node node_modules/typescript/bin/tsc --noEmit` 与 `node node_modules/vite/bin/vite.js build` 均成功；`dist/index.html` 可本地打开无报错；CSS 变量含 `--accent: #2f6fed`、`--sel-bg: rgba(47,111,237,.28)`。

### T02 · 单一渲染核心（纯 TS 复刻 Rust 渲染管线） · P0
- **涉及文件**：`src/render/types.ts`、`src/render/themes.ts`、`src/render/markdown.ts`、`src/render/highlight.ts`、`src/render/index.ts`
- **依赖**：T01（tsconfig）
- **具体动作**：
  1. 按 Part D §1–2 逐字平移 `preset_spec`/17 主题/8×6 标题/3 引用/3 表格/3 分隔线/`radius`/`build`/`apply_params`/`font_stack`/`standalone_document`/`safe_href`/`escape_html`。
  2. 实现 `ThemeSpec.sanitized()`、`isHex6`、`isDarkHex`，保证自定义主题与预设走同一 `build()`。
  3. 实现 `parseMarkdown(md): MdEvent[]`（CommonMark + GFM 子集 + 脚注字面定义）与 `serialize(events, theme)`（直接移植 Rust `render_markdown` 状态机）。
  4. 实现 `highlight.ts` 轻量词法高亮与暗/亮色板，输出内联 `color` span；无语言/未知语言回退 `escapeHtml`。
  5. 暴露唯一入口 `renderMarkdown(md, theme, params)`；**内部 import 一律带 `.ts` 后缀、零 DOM 依赖**。
- **验收标准**：Node 直接 `import('./src/render/index.ts')` 跑通附录 B 26 项移植断言：17 主题全渲染、H1–H6 两两不同、H2 17 套互异、三线表无竖线、斑马纹隔行、paper/book 缩进、占位编号固定中文且无 `<img>`、全局参数追加顺序、脚注字面保留、危险协议降级、图片包链接闭合一次、恶意 ThemeSpec 清洗、独立 HTML 文档打印 CSS；`tsc --noEmit` 全绿。

### T03 · UI 组件与编辑交互 · P0（帮助弹窗 P1）
- **涉及文件**：`src/components/Icon.tsx`、`src/components/Modal.tsx`、`src/components/MenuBar.tsx`、`src/components/Editor.tsx`、`src/components/FileTree.tsx`、`src/components/ThemeEditor.tsx`、`src/components/HelpModal.tsx`
- **依赖**：T01、T02（ThemeSpec/ThemeMeta 类型）
- **具体动作**：
  1. 复刻 `Icon.tsx`、`Modal.tsx`、`MenuBar.tsx`（去掉检查更新/窗口控制，主题分组 `color`/`publish`/`custom`）、`ThemeEditor.tsx`、`HelpModal.tsx`、`FileTree.tsx`（适配虚拟路径）。
  2. `Editor.tsx` 复刻 CodeMirror 6 配置（`basicSetup` + `markdown()` + `EditorView.lineWrapping` + 明暗 `Compartment` + 半透明选区/当前行）+ 分组工具栏 + 正文字体/字号/对齐 + `scrollElementRef`。
  3. **补齐 SPEC §4.3 快捷键**：`Ctrl+S` 保存、`Ctrl+B` 加粗、`Ctrl+I` 斜体、`Ctrl+Shift+C` 复制为微信富文本（用 `EditorView.domEventHandlers({ keydown })` 或 `keymap.of`，注意阻止浏览器默认行为）。
  4. 工具栏标题下拉对当前行/选区去旧 `#` 后重设级别；图片插入用 `![alt](<path>)` 兼容空格路径并转义 alt 方括号。
- **验收标准**：`tsc --noEmit` 通过；组件 props 类型完整；编辑器快捷键与工具栏动作全部有对应回调入口。

### T04 · 文件/剪贴板/持久化/深色预览与 App 集成 · P0（图片预览与打印 P1）
- **涉及文件**：`src/platform/files.ts`、`src/platform/clipboard.ts`、`src/platform/export.ts`、`src/storage/config.ts`、`src/wxDark.ts`、`src/App.tsx`
- **依赖**：T01、T02、T03
- **具体动作**：
  1. `config.ts`：实现 `Config` 与 `DocState[]` 的 `localStorage` 读写（键 `mwmd-web:config` / `mwmd-web:docs`），JSON 解析失败安全回退默认值，`try/catch` 兜底配额异常。
  2. `files.ts`：实现 `FileAccess` 接口、`FsAccessAdapter`（`showDirectoryPicker`/`showOpenFilePicker`、`createWritable`、递归 `listTree`、拖放 `webkitGetAsEntry`）、`FallbackFileAccess`（`<input>` + 下载）；文档标签栏/多文档切换、切文档前 `flush` 自动保存。
  3. `clipboard.ts`：`ClipboardItem` 主路径 + `oncopy.setData` 降级 + 失败提示；`export.ts`：`downloadHtml`、`downloadMd`、`printDocument`。
  4. `wxDark.ts` 逐行复刻；`App.tsx` 编排：150ms 防抖渲染 + `renderSeq`、800ms 草稿自动保存、外观 `light/dark/system` + `matchMedia` + `wxDark` 派生同步、主面板联动滚动、主题草稿覆盖、复制/导出统一调用 `renderMarkdown(md, activeTheme, params)`（**严禁经过 `toWxDark`**）。
- **验收标准**：`tsc --noEmit` + `vite build` 全绿；浏览器可打开/编辑/切换/自动保存文档、切换 17 主题与主题编辑器实时预览、复制富文本、导出独立 HTML；开启微信深色预览后复制出的 HTML 与关闭时逐字节一致。

### T05 · 验证与加固 · P0
- **涉及文件**：`src/render/markdown.ts`、`src/render/themes.ts`、`src/render/index.ts`、`src/platform/clipboard.ts`、`src/App.tsx`
- **依赖**：T02、T04
- **具体动作**：
  1. 跑 Node 断言脚本覆盖附录 B 全部用例，并补 3 项核心不变式断言：`renderMarkdown(md, t, p)` 多次调用字节一致；`standaloneDocument(renderMarkdown(...))` 包含完全相同片段；`toWxDark` 不修改原始 `html` 字符串。
  2. 对 17 套主题关键样式串（`h1..h6`、`p`、`blockquote`、`table`/`th`/`td`/`td_alt`、`hr`、`pre`、`placeholder`）逐项与 `MWMD/src-tauri/src/render/mod.rs` 人工核对，修正漂移。
  3. 加固：剪贴板非安全上下文失败提示、localStorage 配额异常、拖放超大文件与非法扩展名过滤、预览链接点击拦截（`preventDefault` 后 `window.open(href, '_blank', 'noopener,noreferrer')`，仅放行 `safeHref` 结果）、CodeMirror 宽内容不撑破布局（`min-width:0`）。
  4. 最终跑 `node node_modules/typescript/bin/tsc --noEmit` 与 `node node_modules/vite/bin/vite.js build` 全绿。
- **验收标准**：26 项渲染断言 + 3 项不变式断言全通过；`tsc`/`vite build` 零错误；无新增依赖、无联网调用。

### 任务依赖图

```mermaid
graph LR
    T01["T01 基础设施与视觉令牌<br/>P0"] --> T02["T02 单一渲染核心<br/>P0"]
    T01 --> T03["T03 UI 组件与编辑交互<br/>P0"]
    T02 --> T03
    T01 --> T04["T04 文件/剪贴板/持久化/集成<br/>P0"]
    T02 --> T04
    T03 --> T04
    T02 --> T05["T05 验证与加固<br/>P0"]
    T04 --> T05
```

---

## Part G · 共享知识（Shared Knowledge）

- **所有文章 HTML 只使用内联 `style`，属性顺序与 Rust 侧一致**；不要给文章元素加 class，不要在文章片段里输出 `<style>`。
- **唯一渲染入口**：`renderMarkdown(md, activeTheme, params)`。`activeTheme` 优先级 = 主题编辑器草稿 `ThemeSpec` > `custom:<id>` 自定义规格 > 预设 id。复制/导出绝不经过 `toWxDark`。
- **占位文案固定中文** `【此处插入图片 N】`（面向公众号读者），副行是 `escapeHtml(dest_url)`；`N` 在单次渲染内从 1 递增，**不随界面语言变化**。
- **主题与外观分离**：文章主题 `theme` 与界面外观 `editor_theme` 独立持久化；`wx_dark` 随 `resolvedTheme` 派生同步，按钮仅作会话内手动覆盖。
- **日期/编码**：Web 版文档统一 UTF-8；配置与草稿存 `localStorage`，JSON 格式；日期用 ISO 8601（仅用于草稿元信息）。
- **离线与依赖铁律**：严禁 `npm install`/`pnpm install`/CDN 外链；验证命令固定为 `node node_modules/typescript/bin/tsc --noEmit` 与 `node node_modules/vite/bin/vite.js build`。
- **CodeMirror 选区约束**：`basicSetup` 的 `drawSelection()` 将原生 `::selection` 置为 transparent，`.cm-activeLine` 必须保持半透明，否则盖住选区矩形；`--sel-bg` 取品牌蓝半透明值。
- **`min-width: 0` 链**：`.body`、`.split`、`.editor-wrap`、`.preview-wrap`、`.editor`、`.preview` 均须 `min-width:0`，防止长 URL / 宽表格把预览挤出视口。

---

## Part H · Anything UNCLEAR、验证与风险

### 1. 不清楚之处与假设（Anything UNCLEAR）

| 编号 | 问题 | 设计假设 / 处理 |
|---|---|---|
| U1 | **公式与 Mermaid 图表占位**：SPEC §4.7 要求 `$...$`/`$$...$$`/Mermaid 降级为编号占位，但事实源 `render/mod.rs` v0.1.7 **未实现任何公式/图表解析**，仅图片占位 | P0 严格按事实源实现图片占位，保证与桌面版一致；`$...$`/`$$...$$`/` ```mermaid ` 降级列为 **P1 可选增强**，默认关闭以保证字节对齐；若开启，与图片共用同一 `counter` |
| U2 | **占位辅助小字**：SPEC §4.6 称可显示 alt/文件名且设置可关闭，但 `render/mod.rs` 的 `placeholder_html(t, n, &dest_url)` 固定输出 `dest_url` 且无开关 | 以 `render/mod.rs` 为准：副行固定 `escapeHtml(dest_url)`，不做开关 |
| U3 | **图片真实 `<img>`**：桌面版渲染输出绝不含 `<img>` | Web 版同样绝不输出 `<img>`；FSA 目录内图片大图预览（P1）只作用于 UI 层，不进入渲染 HTML |
| U4 | **浏览器 CF_HTML 兼容性**：`ClipboardItem text/html` 粘贴进 mp.weixin.qq.com 的保真度因浏览器/微信编辑器版本而异 | 主路径 + `oncopy.setData` 降级 + 失败提示；需在真实 Chrome/Edge 上人工验证粘贴效果（见 R1） |
| U5 | **File System Access API 支持面**：仅 Chromium 系安全上下文可用，Firefox/Safari 及 `file://` 打开受限 | 以 `window.isSecureContext && 'showDirectoryPicker' in window` 探测并降级；`file://` 下剪贴板可能不可用，引导通过 `localhost` 静态服务或部署到 HTTPS |

### 2. 验证方案（仅用现有工具）

1. **静态检查**：`node node_modules/typescript/bin/tsc --noEmit`、`node node_modules/vite/bin/vite.js build`。
2. **渲染核心 Node 直跑断言**（Node v22.23.4 原生支持 TS 类型剥离）：
   ```bash
   node --input-type=module -e "
     import { renderMarkdown, standaloneDocument } from './src/render/index.ts';
     import { defaultParams } from './src/render/themes.ts';
     const h = renderMarkdown('# T\n\n![a](x.png)\n\n![b](y.png)\n', 'default', defaultParams());
     console.assert(h.includes('【此处插入图片 1】') && h.includes('【此处插入图片 2】'));
     console.assert(!h.includes('<img'));
     console.assert(standaloneDocument(h, 'T').includes(h));
   "
   ```
3. **移植 Rust 单测**：将 `render/mod.rs` 的 31 项 `#[test]` 中 26 项逐条移植为 Node 断言（见附录 B），其中 `fenced_code_is_syntax_highlighted` 放宽为断言 `<span style="color:#` 存在，不强求 syntect 精确色值。
4. **字节一致性自检**：同一 `(md, theme, params)` 连续调用 3 次做 `===` 比较；`standaloneDocument(renderMarkdown(...))` 必须原样包含渲染片段；切换 `wxDark` 后调用 `renderMarkdown` 输出不变。
5. **手工端到端清单**：打开文件夹 → 编辑 → 150ms 预览 → 联动滚动 → 17 主题与主题编辑器 → 复制到公众号并粘贴到微信编辑器核对表格/代码块/占位块 → 导出 HTML → `Ctrl+S` 保存 → 拖入 `.md` → 切换中英与深浅外观。

### 3. 主要风险与降级方案

| 编号 | 风险 | 影响 | 降级/缓解 |
|---|---|---|---|
| R1 | `ClipboardItem text/html` 粘贴到微信编辑器的样式保真度（尤其表格/代码块/占位块）无法离线验证 | 高 | 提供 `oncopy.setData` 降级；失败提示明确建议导出 HTML 或在 Chrome/Edge HTTPS 下使用；设计上优先保证 HTML 片段本身全内联、结构与 CF_HTML 一致 |
| R2 | 自研 TS 解析器是 CommonMark/GFM 子集，极端嵌套/边界语法与 `pulldown-cmark` 可能有差异 | 中 | 覆盖常用写作语法与 Rust 31 项单测场景；复杂嵌套作为已知限制文档化；事件流设计保证后续可替换解析器而不改序列化器 |
| R3 | 自研词法高亮与 `syntect` 逐 token 色值不同 | 低 | 仅影响着色细节；保证内联 span、明暗自适应、未知语言回退、微信安全四项契约 |
| R4 | `file://` 直接打开时 FSA/剪贴板 API 受限 | 中 | 自动探测 `isSecureContext`，降级为 File input + 下载；UI 提示「建议通过 localhost 或 HTTPS 使用以启用保存/复制」 |
| R5 | `localStorage` 容量（通常 5–10MB）与浏览器清理策略可能丢草稿 | 中 | 仅存文档草稿与配置，大文档引导「保存到文件」；写失败 toast 提示；不承诺云同步 |
| R6 | FSA 目录句柄刷新页面后需重新授权 | 低 | 重新打开目录即可恢复；草稿已自动保存于 localStorage，不丢编辑 |
| R7 | `window.print()` 非静默、可能丢失背景色 | 低 | 导出 HTML 文档已含 `print-color-adjust: exact`；打印对话框提示用户勾选「背景图形」 |

---

## 附录 A · 17 套预设主题规格速查（照抄 `render/mod.rs` L51–186）

| id | 分类 | head | quote | table | rule | indent | lh | accent | code_bg | ph_border |
|---|---|---|---|---|---|---|---|---|---|---|
| `default` | color | bar | bar | grid | solid | false | 1.75 | `#ff6a00` | `#282c34` | `#ff8a3d` |
| `wechat` | color | pill | bar | grid | solid | false | 1.75 | `#07c160` | `#282c34` | `#07c160` |
| `minimal` | color | underline | rule | three_line | solid | false | 1.7 | `#333333` | `#f5f5f5` | `#999999` |
| `purple` | color | block | card | grid | solid | false | 1.75 | `#7c3aed` | `#241f31` | `#7c3aed` |
| `teal` | color | bar | bar | striped | solid | false | 1.75 | `#0d9488` | `#16282a` | `#0d9488` |
| `crimson` | color | pill | card | grid | dashed | false | 1.75 | `#e11d48` | `#2a1a1e` | `#e11d48` |
| `forest` | color | underline | bar | three_line | solid | false | 1.8 | `#2f855a` | `#1b2a20` | `#2f855a` |
| `morandi` | color | bracket | rule | grid | solid | false | 1.85 | `#a98467` | `#2e2a26` | `#a98467` |
| `business` | publish | bracket | bar | striped | solid | false | 1.7 | `#2f5597` | `#232a36` | `#2f5597` |
| `tech` | publish | block | card | striped | solid | false | 1.7 | `#2f6fed` | `#1e2430` | `#2f6fed` |
| `academic` | publish | academic | rule | three_line | solid | false | 1.85 | `#2c5282` | `#232a36` | `#2c5282` |
| `research` | publish | underline | card | three_line | solid | false | 1.75 | `#0369a1` | `#0f1b26` | `#0369a1` |
| `workplace` | publish | bar | card | striped | solid | false | 1.75 | `#4f46e5` | `#1f2233` | `#4f46e5` |
| `report` | publish | bar | bar | striped | double | false | 1.7 | `#1d4ed8` | `#1f2637` | `#1d4ed8` |
| `paper` | publish | academic | rule | three_line | solid | **true** | 1.9 | `#3f3f46` | `#27272a` | `#3f3f46` |
| `magazine` | publish | magazine | card | striped | dashed | false | 1.7 | `#db2777` | `#2a1c26` | `#db2777` |
| `book` | publish | book | rule | grid | solid | **true** | 1.95 | `#8a5a2b` | `#2e2a26` | `#8a5a2b` |

> 其余 10 项色值（`soft`/`head_c`/`link`/`code_fg`/`inline_bg`/`inline_fg`/`border`/`ph_bg`/`ph_fg`）请直接从 `render/mod.rs` L51–186 逐条抄录，不得目测近似。

## 附录 B · 从 Rust 移植的 26 项渲染断言清单

1. `placeholder_numbering_and_inline_styles` · 2. `placeholder_is_always_chinese` · 3. `params_inject_font_size_and_align` · 4. `six_heading_levels_are_distinct` · 5. `themes_have_varied_heading_layouts` · 6. `three_line_table_has_no_vertical_rules` · 7. `striped_table_alternates_rows` · 8. `paper_theme_indents_body` · 9. `fenced_code_is_syntax_highlighted`（放宽色值）· 10. `code_without_language_stays_plain_and_escaped` · 11. `code_palette_matches_block_background` · 12. `all_themes_render`（17 套）· 13. `standalone_document_wraps_content_for_print` · 14. `custom_spec_from_preset_matches_preset_theme` · 15. `custom_spec_edits_propagate_to_output` · 16. `custom_spec_enum_tokens_select_layouts_and_unknown_falls_back` · 17. `unsafe_link_schemes_degrade_to_plain_text` · 18. `safe_links_keep_href_and_query` · 19. `link_wrapping_image_still_closes_once` · 20. `footnote_markers_stay_visible` · 21. `footnote_definition_without_spaces_is_not_swallowed` · 22. `footnote_definition_keeps_paragraphs_and_empty_label` · 23. `image_destination_with_spaces_and_backslashes` · 24. `malicious_theme_spec_is_sanitized` · 25. `sanitization_keeps_valid_presets_intact` · 26. `out_of_range_line_height_is_clamped`。
