# MWMD Web

> 纯静态、离线运行的 **Markdown → 微信公众号** 排版工具：把 Markdown 渲染为全内联样式 HTML，一键复制粘贴进微信公众号编辑器。

MWMD Web 是 [MWMD](https://github.com/sandinsnow/MWMD)（Windows 桌面端，Tauri v2 + Rust）的 **Web 版**，共享同一套内联样式渲染核心。它**无后端、不对接公众号 API、无图床、不上传文件、不请求外部 CDN**；所有解析、渲染、剪贴板写入与文件读写都在浏览器本地完成，文章和图片绝不外传。

[![CI](https://github.com/sandinsnow/MWMD-WEB/actions/workflows/ci.yml/badge.svg)](https://github.com/sandinsnow/MWMD-WEB/actions/workflows/ci.yml) [![Deploy](https://github.com/sandinsnow/MWMD-WEB/actions/workflows/deploy.yml/badge.svg)](https://github.com/sandinsnow/MWMD-WEB/actions/workflows/deploy.yml) ![Version](https://img.shields.io/badge/version-0.1.7-blue) ![License](https://img.shields.io/badge/license-MIT-green)

---

## 在线体验

- **线上站点**：[https://sandinsnow.github.io/MWMD-WEB/](https://sandinsnow.github.io/MWMD-WEB/)（GitHub Pages，由 Actions 自动部署）
- **源码仓库**：[https://github.com/sandinsnow/MWMD-WEB](https://github.com/sandinsnow/MWMD-WEB)
- 也可以下载 [Releases](https://github.com/sandinsnow/MWMD-WEB/releases) 的 `dist.zip`，解压后双击 `index.html` 离线使用。

---

## 为什么是「内联样式 + 占位块」

微信公众号编辑器会**剥离 class、只保留内联 `style`**。因此渲染核心（`src/render/`）把每个 Markdown 节点序列化为**全内联样式 HTML 片段**：无 `class`、无文章 `<style>`、无 `<img>`，代码块着色也只用 `<span style="color:#...">`。预览、复制到公众号、导出 HTML、打印全部经由唯一入口 `renderMarkdown(md, theme, params)`，保证输出字节一致。

图片统一渲染为**编号占位块**：

```text
【此处插入图片 1】
```

占位文案固定中文（不随界面语言切换），副行显示图片路径。复制排版后，按编号在公众号编辑器里补上对应图片即可。链接仅放行 `http://`、`https://`、`mailto:`，其余危险协议降级为纯文本；原始 HTML 一律转义为可见文本。

---

## 特性

- **实时分栏预览**：左编辑（CodeMirror 6）右预览，150ms 防抖渲染，编辑器与预览按滚动比例联动，侧栏/预览可折叠。
- **一键复制到公众号**：标题栏右侧「复制到公众号」按钮，通过 `ClipboardItem` 写入 `text/html` + `text/plain` 富文本，失败时自动降级到 `oncopy.setData`，并给出明确提示。
- **17 套内置主题**：8 套配色主题（活力橙、微信绿、极简黑白、暗夜紫、清新青、暖阳红、森林绿、莫兰迪）+ 9 套出版风格（商务、科技、学术、科研、职场、报告、论文、杂志、书籍），与桌面端 Rust 事实源逐字对齐；不仅换色，标题/引用/表格/分隔线的版式结构也不同。
- **可视化主题编辑器**：基于任一预设载入，调整 8 种标题版式、3 种引用/表格/分隔线版式、行距、首行缩进与 12 项调色板，实时反映在预览中，可保存/另存为/删除自定义主题（存于 `localStorage`）。
- **六级标题独立版式与轻量内联高亮**：H1–H6 字号/字重/颜色逐级递减；无第三方高亮依赖，按语言族输出内联着色 span，按代码块底色明暗自适应配色，无语言时回退转义纯文本。
- **全局排版参数**：18 种正文字体、14–20px 字号、左/中/右/两端对齐，以内联样式追加到文章元素，不改动 `.md` 源文件。
- **Markdown 语法覆盖**：CommonMark + GFM 子集，支持 ATX/Setext 标题、围栏/缩进代码块、引用、有序/无序/任务列表、GFM 表格、分隔线、脚注字面定义、强调/删除线/行内代码、链接与引用式链接、图片、自动链接、软硬换行与转义。帮助菜单内置中英双语语法对照。
- **文档与文件管理**：多标签草稿、`localStorage` 草稿自动保存（800ms 防抖）、打开 `.md` 文件或文件夹、拖放 `.md`/文件夹导入、新建/重命名/删除、树中图片点击大图预览、侧栏「文件名 / 内容」双模式搜索。
- **导出能力**：导出带打印 CSS 的单文件 HTML；「打印 / 另存为 PDF」通过隐藏 iframe 调用浏览器打印对话框（非静默，需在对话框中选择「另存为 PDF」并勾选背景图形）。
- **微信深色模式预览**：独立开关，对预览 HTML 副本做 mp-darkmode 风格 HSL 映射，**仅影响屏幕预览，绝不改变复制/导出/打印的内容**。
- **中英双语界面与深浅外观**：界面语言、界面字体/字号、外观（浅色/深色/跟随系统）独立持久化，不影响文章内容。

---

## 使用流程

1. **打开应用**：访问 [线上站点](https://sandinsnow.github.io/MWMD-WEB/)，或打开本地构建产物 `dist/index.html`。
2. **写 Markdown 或导入文档**：直接在编辑器写作，也可把 `.md` 文件或文件夹拖入窗口，或点击侧栏「打开文件 / 打开文件夹」。草稿自动保存在浏览器 `localStorage`，建议定期「保存到文件」备份。
3. **排版调整**：在「视图」菜单选择主题或打开主题编辑器，用编辑器工具栏设置标题、粗体、链接、表格、代码块，以及正文字体/字号/对齐。
4. **点击标题栏右侧「复制到公众号」**（或 `Ctrl/Cmd+Shift+C`）。
5. **粘贴进微信公众号编辑器**，排版即随富文本带入。
6. **按占位编号补图**：找到 `【此处插入图片 N】` 占位块，在公众号中插入对应图片后删掉占位块即可。

### 浏览器能力与安全上下文

| 能力 | 要求 | 不支持时的行为 |
|---|---|---|
| 目录持久读写、直接写回原文件、新建文件、另存为 | **File System Access API**（需安全上下文，目前主要 Chromium 系浏览器如 Chrome / Edge） | 自动降级为 `<input type="file">` 文件选择 + 下载保存（Firefox / Safari / 受限的 `file://` 环境） |
| 富文本剪贴板 `ClipboardItem` | 安全上下文（HTTPS 或 localhost）+ 用户手势 | 降级到 `oncopy.setData`；仍失败时提示改用「导出单文件 HTML」 |

> 若剪贴板写入或写回文件失败，建议通过 `https://` 站点或 `localhost` 本地静态服务打开，以获得完整能力。刷新页面后，File System Access API 目录句柄需要重新授权；已编辑的草稿仍保存在 `localStorage` 中。
>
> **删除注意**：树形文件管理中的「删除」调用浏览器文件系统 API 永久删除，不经过回收站，不可撤销。「移除工作区」仅清除内存索引，不会删除磁盘文件。

---

## 编辑器与快捷键

编辑器工具栏按功能分组：行内文字样式（粗体、斜体、删除线、行内代码、链接）、段落与结构（标题级别 正文～H6、引用、无序/有序列表）、插入对象（代码块、表格、分隔线、图片），右侧为正文排版参数。

| 快捷键 | 功能 |
|---|---|
| `Ctrl/Cmd + S` | 保存（有文件句柄时写回文件，否则下载 `.md` 副本） |
| `Ctrl/Cmd + B` | 加粗 |
| `Ctrl/Cmd + I` | 斜体 |
| `Ctrl/Cmd + Shift + C` | 复制为微信富文本 |

标题栏菜单：

- **文件**：新建草稿、新建文件（仅持久读写可用时）、打开文件…、打开文件夹…、保存、另存为…、关闭标签、复制到公众号、导出单文件 HTML、打印 / 另存为 PDF
- **视图**：配色主题、出版风格、自定义主题、主题编辑器…、界面字体、界面字号、外观、界面语言
- **帮助**：Markdown 语法、关于 MWMD Web

---

## 从源码构建

### 环境要求

- **Node.js 22**（CI 使用版本；需支持 Vite 6 / TypeScript 5.9）
- **npm**（仓库包含 `package-lock.json`，CI 使用 `npm ci`）

### 命令

```bash
# 安装依赖（锁定版本）
npm ci

# 类型检查
npm run typecheck

# 构建静态产物到 dist/
npm run build

# 开发模式（热重载）
npm run dev
```

`vite.config.ts` 设置 `base: "./"`、`outDir: "dist"`、`target: "es2021"`，产物使用相对路径，可直接部署到子路径（如 GitHub Pages 项目页）或本地静态打开。

本地验证剪贴板/文件写回能力时，建议通过本地静态服务访问（而非 `file://`），例如用任意静态服务器托管 `dist/` 后打开 `http://localhost:<端口>/`。

---

## 与桌面端 MWMD 的差异及浏览器支持

Web 版目标是**零后端、零 Tauri、零新增 Markdown 依赖**的纯静态实现，与桌面端共享渲染事实源，但受浏览器沙箱限制，存在以下差异：

| 维度 | 桌面端 MWMD | MWMD Web |
|---|---|---|
| 运行环境 | Windows 桌面（Tauri v2 + WebView2） | 任意现代浏览器，纯静态文件 |
| Markdown 解析 / 高亮 | `pulldown-cmark` + `syntect`（Rust） | 纯 TypeScript 事件流解析器 + 轻量词法高亮，零新增依赖 |
| 剪贴板 | Windows `CF_HTML` | `ClipboardItem(text/html, text/plain)` + `oncopy` 降级 |
| 文件访问 | `std::fs`、目录监听、多工作区、GBK 编码、冲突检测 | File System Access API（Chromium 系安全上下文）或 File input/下载降级；无目录热监听、统一 UTF-8 |
| 草稿与配置 | 本地文件系统 | `localStorage`（`mwmd-web:config` / `mwmd-web:docs`） |
| PDF 导出 | WebView2 `PrintToPdf` 静默生成 | 浏览器打印对话框（非静默） |
| 窗口控制 / 检查更新 | 自定义标题栏、检查 GitHub Releases | 不做（纯离线静态页面） |

**浏览器支持**：推荐 Chrome / Edge 等 Chromium 系浏览器新版（支持 File System Access API 与完整富文本剪贴板）；Firefox / Safari 可使用编辑、预览、复制、导出及降级的文件选择/下载能力。

---

## CI/CD 与发布

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml)：推送或 PR 到 `main` 时执行 `npm ci` → `npm run typecheck` → `npm run build`，并上传 `dist` 构建产物供检查。
- [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)：推送 `main`、推送 `v*` 标签或手动触发时构建并部署 GitHub Pages。标签推送或手动触发时另外创建 GitHub Release，以**附注标签正文**作为发布说明，附带 `dist.zip`（含 `LICENSE`）与 `dist.zip.sha256`。

当前版本：`0.1.7`（附注标签 `v0.1.7`）。

---

## 项目结构

```text
.
├── index.html                    # Vite 入口，无外链资源
├── package.json / package-lock.json
├── vite.config.ts / tsconfig.json
├── LICENSE                       # MIT
├── docs/
│   ├── system_design.md          # 系统设计与任务分解
│   ├── class-diagram.mermaid
│   └── sequence-diagram.mermaid
├── .github/workflows/
│   ├── ci.yml                    # 类型检查、构建、产物上传
│   └── deploy.yml                # Pages 部署与标签发布
└── src/
    ├── main.tsx / App.tsx        # 入口与全局状态编排
    ├── styles.css                # 界面样式（浅色/深色/响应式）
    ├── i18n.ts                   # 中英双语字典（236 键）
    ├── wxDark.ts                 # 微信深色预览颜色映射（仅预览）
    ├── components/               # Editor / FileTree / MenuBar / ThemeEditor / Modal / HelpModal / Icon
    ├── render/
    │   ├── index.ts              # 唯一入口 renderMarkdown / serialize / safeHref / standaloneDocument
    │   ├── markdown.ts           # 纯 TS CommonMark + GFM 事件流解析器
    │   ├── highlight.ts          # 轻量词法高亮（内联 color span）
    │   ├── themes.ts             # 17 套预设主题与版式/参数管线
    │   └── types.ts              # 主题、参数、MdEvent 类型
    ├── platform/
    │   ├── files.ts              # File System Access API + File input/下载降级 + 拖放
    │   ├── clipboard.ts          # ClipboardItem + oncopy 降级
    │   └── export.ts             # 单文件 HTML / Markdown 下载、打印
    └── storage/config.ts         # localStorage 配置与草稿持久化
```

---

## 技术栈

| 层 | 选型 |
|---|---|
| UI | React 18.3.1、CodeMirror 6（`codemirror` 6.0.2、`@codemirror/view` 6.43.11、`@codemirror/state` 6.7.4、`@codemirror/lang-markdown` 6.5.2） |
| 构建 | Vite 6.4.3、`@vitejs/plugin-react` 4.7.0、TypeScript 5.9.3 |
| Markdown 渲染与高亮 | 自研纯 TypeScript 事件流解析 + 序列化 + 轻量内联高亮（零新增解析/高亮依赖） |
| 平台能力 | File System Access API、`navigator.clipboard` / `oncopy`、Blob 下载、`window.print()`、`localStorage` |
| 部署 | GitHub Pages（GitHub Actions 自动构建部署） |

---

## 明确的非目标

为坚守「纯静态、离线、单一功能」，以下能力**一律不做**：

- 公众号 API（access_token、素材/草稿/发布）
- 图床、图片上传、云同步、自动更新
- 后端服务、外部 CDN 或任何联网业务
- 公式 / Mermaid 原生渲染（与桌面端 v0.1.7 一致，仅图片渲染为编号占位块）
- Windows `CF_HTML` 剪贴板、WebView2 `PrintToPdf`、WASM 版 Rust 渲染器

---

## 许可证

本项目基于 [MIT 许可证](LICENSE) 开源（Copyright (c) 2026 M.Ming）。
