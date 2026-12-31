import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from "react";
import Editor from "./components/Editor.tsx";
import FileTree from "./components/FileTree.tsx";
import HelpModal from "./components/HelpModal.tsx";
import Icon from "./components/Icon.tsx";
import MenuBar from "./components/MenuBar.tsx";
import { useModal } from "./components/Modal.tsx";
import ThemeEditor from "./components/ThemeEditor.tsx";
import { tr, langFromLocale, type Lang } from "./i18n.ts";
import { BrowserClipboard } from "./platform/clipboard.ts";
import { downloadHtml, downloadMd, printDocument } from "./platform/export.ts";
import { createFileAccess, type DocNode, type FileAccess } from "./platform/files.ts";
import { renderMarkdown, safeHref } from "./render/index.ts";
import { availableThemes, themeSpecFromPreset } from "./render/themes.ts";
import type { ThemeDraft, ThemeMeta, ThemeSpec } from "./render/types.ts";
import { loadConfig, loadDocs, saveConfig, saveDocs, type Config, type DocState } from "./storage/config.ts";
import { toWxDark } from "./wxDark.ts";

const UI_FONT_STACK: Record<string, string> = {
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif",
  serif: "Georgia, 'Times New Roman', 'Songti SC', 'SimSun', serif",
  mono: "Consolas, 'Cascadia Mono', 'Courier New', monospace",
};
const CUSTOM_PREFIX = "custom:";
const newId = (prefix: string): string => prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const baseOf = (path: string): string => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

function filterTree(nodes: DocNode[], q: string): DocNode[] {
  if (!q) return nodes;
  const out: DocNode[] = [];
  for (const n of nodes) {
    if (n.is_dir) {
      const kids = filterTree(n.children ?? [], q);
      if (kids.length > 0 || n.name.toLowerCase().includes(q)) {
        out.push({ ...n, children: kids.length ? kids : n.children });
      }
    } else if (n.name.toLowerCase().includes(q)) {
      out.push(n);
    }
  }
  return out;
}

export default function App() {
  const boot = useMemo(() => ({ config: loadConfig(), docs: loadDocs() }), []);
  const initialDocs: DocState[] = boot.docs.length > 0
    ? boot.docs
    : [{ id: "draft:welcome", name: "未命名.md", md: "", savedMd: "", encoding: "utf8", dirty: false }];
  const initialOpenIds = boot.config.open_doc_ids.filter((id) => initialDocs.some((d) => d.id === id));
  if (initialOpenIds.length === 0) initialOpenIds.push(initialDocs[0].id);
  const initialActiveId = boot.config.active_doc_id && initialDocs.some((d) => d.id === boot.config.active_doc_id)
    ? boot.config.active_doc_id
    : initialDocs[0].id;

  const [config, setConfig] = useState<Config>({ ...boot.config, open_doc_ids: initialOpenIds, active_doc_id: initialActiveId });
  const [docs, setDocs] = useState<DocState[]>(initialDocs);
  const [html, setHtml] = useState("");
  const [tree, setTree] = useState<DocNode[]>([]);
  const [selectedDir, setSelectedDir] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"name" | "content">("name");
  const [toast, setToast] = useState<{ msg: string; error: boolean } | null>(null);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [previewCollapsed, setPreviewCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [sysDark, setSysDark] = useState(false);
  // 会话内手动覆盖微信深色预览；界面深浅变化时重置为派生值。
  const [wxDarkOverride, setWxDarkOverride] = useState<boolean | null>(null);
  const [draft, setDraft] = useState<ThemeDraft | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [imagePreview, setImagePreview] = useState<{ name: string; url: string } | null>(null);
  const [epoch, setEpoch] = useState(0);

  const lang: Lang = config.locale === "en-US" ? "en" : "zh";
  const t = useCallback((k: string, vars?: Record<string, string | number>) => tr(lang, k, vars), [lang]);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string, error = false) => {
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    setToast({ msg, error });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 2600);
  }, []);
  useEffect(() => () => {
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
  }, []);

  const configRef = useRef(config);
  configRef.current = config;
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const langRef = useRef(lang);
  langRef.current = lang;
  const renderSeqRef = useRef(0);
  const pendingSave = useRef<{ id: string; md: string } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorScrollRef = useRef<HTMLElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);
  const modal = useModal(lang);
  const clipboard = useMemo(() => new BrowserClipboard(), []);
  const fileAccess: FileAccess = useMemo(
    () => createFileAccess((key, vars) => showToast(tr(langRef.current, key, vars), true)),
    [showToast]
  );

  const resolvedTheme: "light" | "dark" = config.editor_theme === "system"
    ? (sysDark ? "dark" : "light")
    : config.editor_theme;
  const wxDark = wxDarkOverride ?? (resolvedTheme === "dark");

  const activeDoc = docs.find((d) => d.id === config.active_doc_id) ?? null;
  const md = activeDoc?.md ?? "";
  const dirty = activeDoc?.dirty ?? false;

  // activeTheme 优先级：主题编辑器草稿 ThemeSpec > custom:<id> 自定义规格 > 预设 id。
  const activeTheme: string | ThemeSpec = useMemo(() => {
    if (draft) return draft.spec;
    if (config.theme.startsWith(CUSTOM_PREFIX)) {
      const id = config.theme.slice(CUSTOM_PREFIX.length);
      return config.custom_themes.find((c) => c.id === id)?.spec ?? "default";
    }
    return config.theme;
  }, [draft, config.theme, config.custom_themes]);

  const updateConfig = useCallback((patch: Partial<Config>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      if (!saveConfig(next)) showToast(tr(langRef.current, "errStorage", { e: "quota" }), true);
      return next;
    });
  }, [showToast]);

  /** 同步写 localStorage 草稿 + 可选写回磁盘；先写本地，保证 beforeunload 时不丢稿。 */
  const flushDraft = useCallback(async (): Promise<void> => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const p = pendingSave.current;
    if (!p) return;
    if (!saveDocs(docsRef.current)) {
      showToast(tr(langRef.current, "errStorage", { e: "quota" }), true);
      return;
    }
    pendingSave.current = null;
    const doc = docsRef.current.find((d) => d.id === p.id);
    if (doc?.handleKey && fileAccess.canPersistentWrite()) {
      try {
        await fileAccess.writeDoc(doc.handleKey, p.md);
      } catch (e) {
        showToast(tr(langRef.current, "errWrite", { e: String(e) }), true);
      }
    }
  }, [fileAccess, showToast]);

  const adoptDocs = useCallback((nextDocs: DocState[], activeId: string) => {
    docsRef.current = nextDocs;
    setDocs(nextDocs);
    const ids = nextDocs.map((d) => d.id);
    const openIds = ids.includes(activeId) ? ids : [activeId, ...ids];
    updateConfig({ open_doc_ids: openIds, active_doc_id: activeId });
    setEpoch((e) => e + 1);
  }, [updateConfig]);

  const onDocChange = useCallback((v: string) => {
    const id = configRef.current.active_doc_id;
    if (!id) return;
    const prev = docsRef.current.find((d) => d.id === id);
    if (!prev) return;
    const nextDocs = docsRef.current.map((d) =>
      d.id === id ? { ...d, md: v, dirty: v !== d.savedMd, mtime: Date.now() } : d
    );
    docsRef.current = nextDocs;
    setDocs(nextDocs);
    pendingSave.current = { id, md: v };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { void flushDraft(); }, 800);
  }, [flushDraft]);

  // 150ms 防抖渲染 + 递增序号守卫，丢弃过期结果。
  useEffect(() => {
    const seq = ++renderSeqRef.current;
    const id = setTimeout(() => {
      const res = renderMarkdown(md, activeTheme, config.params);
      if (seq === renderSeqRef.current) setHtml(res);
    }, 150);
    return () => clearTimeout(id);
  }, [md, activeTheme, config.params]);

  // 微信深色预览：仅对此处预览 HTML 字符串副本执行 toWxDark，绝不用于复制/导出。
  const previewHtml = useMemo(() => (wxDark ? toWxDark(html) : html), [html, wxDark]);

  useEffect(() => {
    const onUnload = () => { void flushDraft(); };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [flushDraft]);

  // 跟随系统 + 主界面深浅变化时重置手动覆盖，使 wxDark 随 resolvedTheme 派生同步。
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setSysDark(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  useEffect(() => { setWxDarkOverride(null); }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ui-font", UI_FONT_STACK[config.ui_font_family] ?? UI_FONT_STACK.sans);
    root.style.setProperty("--ui-size", `${config.ui_font_size}px`);
    root.classList.toggle("dark", resolvedTheme === "dark");
  }, [config.ui_font_family, config.ui_font_size, resolvedTheme]);

  // 编辑器 ⇄ 预览联动滚动：最后交互面板为主，按比例镜像，忽略程序化回波。
  useEffect(() => {
    const ed = editorScrollRef.current;
    const pv = previewScrollRef.current;
    if (!ed || !pv) return;
    let master: "ed" | "pv" | null = null;
    const mirror = (src: HTMLElement, dst: HTMLElement) => {
      const sDen = src.scrollHeight - src.clientHeight;
      const dDen = dst.scrollHeight - dst.clientHeight;
      if (sDen <= 0 || dDen <= 0) return;
      dst.scrollTop = (src.scrollTop / sDen) * dDen;
    };
    const setEd = () => { master = "ed"; };
    const setPv = () => { master = "pv"; };
    const onEdScroll = () => { if (master === "ed") mirror(ed, pv); };
    const onPvScroll = () => { if (master === "pv") mirror(pv, ed); };
    ed.addEventListener("scroll", onEdScroll, { passive: true });
    pv.addEventListener("scroll", onPvScroll, { passive: true });
    const intents: [HTMLElement, () => void][] = [[ed, setEd], [pv, setPv]];
    for (const [el, m] of intents) {
      el.addEventListener("wheel", m, { passive: true });
      el.addEventListener("touchstart", m, { passive: true });
      el.addEventListener("pointerdown", m);
      el.addEventListener("keydown", m);
    }
    return () => {
      ed.removeEventListener("scroll", onEdScroll);
      pv.removeEventListener("scroll", onPvScroll);
      for (const [el, m] of intents) {
        el.removeEventListener("wheel", m);
        el.removeEventListener("touchstart", m);
        el.removeEventListener("pointerdown", m);
        el.removeEventListener("keydown", m);
      }
    };
  }, [config.active_doc_id, previewCollapsed, epoch]);

  const refreshTree = useCallback(async () => {
    const nodes = await fileAccess.listTree();
    setTree(nodes);
    setSelectedDir((prev) => prev ?? nodes.find((n) => n.is_dir)?.path ?? null);
  }, [fileAccess]);

  const adoptDoc = useCallback(async (doc: DocState) => {
    await flushDraft();
    const current = docsRef.current;
    const merged = current.some((d) => d.id === doc.id)
      ? current.map((d) => (d.id === doc.id ? doc : d))
      : [...current, doc];
    adoptDocs(merged, doc.id);
  }, [flushDraft, adoptDocs]);

  // ===== 文档与文件操作 =====
  const newDoc = useCallback(async () => {
    await flushDraft();
    const doc: DocState = {
      id: newId("draft:"),
      name: tr(langRef.current, "untitledDoc"),
      md: "", savedMd: "", encoding: "utf8", dirty: false,
    };
    adoptDocs([...docsRef.current, doc], doc.id);
  }, [flushDraft, adoptDocs]);

  const newFile = useCallback(async () => {
    if (!fileAccess.canPersistentWrite()) return newDoc();
    const name = await modal.prompt({ title: t("newFile"), label: t("newFileLabel"), okText: t("create"), cancelText: t("cancel") });
    if (!name) return;
    await flushDraft();
    try {
      const dirId = selectedDir ?? tree.find((n) => n.is_dir)?.path ?? "";
      const doc = await fileAccess.createDoc(dirId, name);
      adoptDocs([...docsRef.current, doc], doc.id);
      await refreshTree();
      showToast(t("created", { name: doc.name }));
    } catch (e) {
      showToast(t("errCreateFile", { e: String(e) }), true);
    }
  }, [fileAccess, modal, t, selectedDir, tree, flushDraft, adoptDocs, refreshTree, showToast, newDoc]);

  const openFile = useCallback(async () => {
    try {
      const doc = await fileAccess.openFile();
      if (!doc) return;
      await adoptDoc(doc);
    } catch (e) {
      showToast(t("errOpen", { e: String(e) }), true);
    }
  }, [fileAccess, adoptDoc, showToast, t]);

  const openFolder = useCallback(async () => {
    try {
      const opened = await fileAccess.openDirectory();
      if (!opened) return;
      setSelectedDir(opened.rootId);
      await refreshTree();
      if (!fileAccess.canPersistentWrite()) showToast(t("secContextHint"), true);
    } catch (e) {
      showToast(t("errAddWs", { e: String(e) }), true);
    }
  }, [fileAccess, refreshTree, showToast, t]);

  const openNode = useCallback(async (n: DocNode) => {
    const id = "fs:" + n.path;
    try {
      const existing = docsRef.current.find((d) => d.id === id);
      if (existing) {
        await adoptDoc(existing);
        return;
      }
      const doc = await fileAccess.readDoc(n.path);
      await adoptDoc({ ...doc, id, handleKey: n.path });
    } catch (e) {
      showToast(t("errOpen", { e: String(e) }), true);
    }
  }, [fileAccess, adoptDoc, showToast, t]);

  const save = useCallback(async () => {
    await flushDraft();
    const doc = docsRef.current.find((d) => d.id === configRef.current.active_doc_id);
    if (!doc) return;
    try {
      if (doc.handleKey && fileAccess.canPersistentWrite()) {
        await fileAccess.writeDoc(doc.handleKey, doc.md);
      } else {
        downloadMd(doc.md, doc.name);
      }
      const nextDocs = docsRef.current.map((d) => d.id === doc.id ? { ...d, savedMd: d.md, dirty: false } : d);
      docsRef.current = nextDocs;
      setDocs(nextDocs);
      if (!saveDocs(nextDocs)) showToast(t("errStorage", { e: "quota" }), true);
      else showToast(t("savedToFile"));
    } catch (e) {
      showToast(t("errSave", { e: String(e) }), true);
    }
  }, [flushDraft, fileAccess, showToast, t]);

  const saveAs = useCallback(async () => {
    const name = await modal.prompt({
      title: t("saveAs"),
      initial: activeDoc?.name ?? tr(langRef.current, "untitledDoc"),
      okText: t("ok"),
      cancelText: t("cancel"),
    });
    if (!name) return;
    try {
      await fileAccess.saveAs(name, md);
      showToast(t("savedToFile"));
    } catch (e) {
      showToast(t("errSave", { e: String(e) }), true);
    }
  }, [modal, t, activeDoc?.name, md, fileAccess, showToast]);

  // 唯一渲染源：复制 / 导出 / 打印全部直接调用 renderMarkdown，绝不经过 toWxDark。
  const copy = useCallback(async () => {
    const html = renderMarkdown(md, activeTheme, config.params);
    const ok = await clipboard.copyRichText(html, md);
    if (ok) showToast(t("copied"));
    else showToast(t("copyFailed"), true);
  }, [md, activeTheme, config.params, clipboard, t, showToast]);

  const docTitle = useCallback((): string => {
    if (!activeDoc) return "document";
    return baseOf(activeDoc.name).replace(/\.(md|markdown)$/i, "") || "document";
  }, [activeDoc]);

  const exportHtml = useCallback(() => {
    const html = renderMarkdown(md, activeTheme, config.params);
    downloadHtml(html, docTitle());
    showToast(t("exportedHtml", { path: docTitle() + ".html" }));
  }, [md, activeTheme, config.params, docTitle, showToast, t]);

  const exportPdf = useCallback(() => {
    const html = renderMarkdown(md, activeTheme, config.params);
    printDocument(html, docTitle());
  }, [md, activeTheme, config.params, docTitle]);

  const closeTab = useCallback(async (id: string) => {
    const doc = docsRef.current.find((d) => d.id === id);
    if (doc?.dirty) {
      const go = await modal.confirm({
        title: t("closeTab"),
        message: t("closeTabUnsaved", { name: doc.name }),
        okText: t("ok"),
        cancelText: t("cancel"),
        danger: true,
      });
      if (!go) return;
    }
    await flushDraft();
    const nextDocs = docsRef.current.filter((d) => d.id !== id);
    const nextIds = configRef.current.open_doc_ids.filter((x) => x !== id);
    const nextActive = configRef.current.active_doc_id === id ? (nextIds[0] ?? null) : configRef.current.active_doc_id;
    docsRef.current = nextDocs;
    setDocs(nextDocs);
    updateConfig({ open_doc_ids: nextIds, active_doc_id: nextActive });
    if (nextActive) setEpoch((e) => e + 1);
  }, [modal, t, flushDraft, updateConfig]);

  const pickImage = useCallback(async (): Promise<string | null> => {
    const chosen = await fileAccess.pickImage();
    if (chosen) return chosen;
    return modal.prompt({ title: t("tbImage"), label: t("dropHint"), okText: t("ok"), cancelText: t("cancel") });
  }, [fileAccess, modal, t]);

  const renameNode = useCallback(async (n: DocNode) => {
    const name = await modal.prompt({ title: t("renameTitle"), initial: n.name, okText: t("ok"), cancelText: t("cancel") });
    if (!name || name === n.name) return;
    await flushDraft();
    try {
      if (fileAccess.renameEntry) await fileAccess.renameEntry(n.path, name);
      const nextPath = n.path.replace(/[^/\\]+$/, "") + name;
      const nextDocs = docsRef.current.map((d) =>
        d.id === "fs:" + n.path || d.handleKey === n.path
          ? { ...d, name, id: d.id === "fs:" + n.path ? "fs:" + nextPath : d.id, handleKey: nextPath }
          : d
      );
      docsRef.current = nextDocs;
      setDocs(nextDocs);
      saveDocs(nextDocs);
      await refreshTree();
      showToast(t("renamed", { name }));
    } catch (e) {
      showToast(t("errRename", { e: String(e) }), true);
    }
  }, [modal, t, flushDraft, fileAccess, refreshTree, showToast]);

  const deleteNode = useCallback(async (n: DocNode, removeRootOnly = false) => {
    const go = await modal.confirm({
      title: removeRootOnly ? t("removeRootTitle") : t("deleteTitle"),
      message: removeRootOnly ? t("removeRootMsg", { path: n.path }) : t("deleteMsg", { name: n.name }),
      okText: removeRootOnly ? t("removeBtn") : t("remove"),
      cancelText: t("cancel"),
      danger: !removeRootOnly,
    });
    if (!go) return;
    await flushDraft();
    try {
      if (removeRootOnly) {
        // 仅移除工作区索引，磁盘文件保留。
        await fileAccess.removeRoot?.(n.path);
      } else {
        await fileAccess.deleteEntry(n.path);
      }
      const nextDocs = docsRef.current.filter((d) => removeRootOnly
        ? !(
            d.id === n.path || d.id === "fs:" + n.path || d.handleKey === n.path ||
            d.id.startsWith(n.path + "/") || d.id.startsWith("fs:" + n.path + "/") ||
            (d.handleKey?.startsWith(n.path + "/") ?? false)
          )
        : d.id !== "fs:" + n.path && d.id !== n.path && d.handleKey !== n.path);
      const nextIds = configRef.current.open_doc_ids.filter((x) => nextDocs.some((d) => d.id === x));
      const nextActive = nextIds.includes(configRef.current.active_doc_id ?? "")
        ? configRef.current.active_doc_id
        : (nextIds[0] ?? null);
      docsRef.current = nextDocs;
      setDocs(nextDocs);
      updateConfig({ open_doc_ids: nextIds, active_doc_id: nextActive });
      await refreshTree();
      showToast(removeRootOnly ? t("removeRootTitle") : t("deleted", { name: n.name }));
    } catch (e) {
      showToast(t("errDelete", { e: String(e) }), true);
    }
  }, [modal, t, flushDraft, fileAccess, updateConfig, refreshTree, showToast]);

  const previewImage = useCallback(async (n: DocNode) => {
    try {
      const url = await fileAccess.readImage(n.path);
      if (url) setImagePreview({ name: n.name, url });
    } catch (e) {
      showToast(t("errOpen", { e: String(e) }), true);
    }
  }, [fileAccess, showToast, t]);

  const onDrop = useCallback(async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const items = e.dataTransfer?.items;
    if (!items) return;
    await flushDraft();
    try {
      const imported = await fileAccess.importDroppedFiles(items);
      if (imported.length > 0) {
        const nextDocs = [...docsRef.current, ...imported];
        adoptDocs(nextDocs, imported[imported.length - 1].id);
        showToast(t("importedCount", { n: imported.length }));
      }
      await refreshTree();
    } catch (e) {
      showToast(t("errImport", { e: String(e) }), true);
    }
  }, [flushDraft, fileAccess, adoptDocs, showToast, t, refreshTree]);

  // 预览链接拦截：阻止应用内导航，仅放行 safeHref 白名单 URL。
  const onPreviewLink = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as Element | null)?.closest("a");
    if (!a) return;
    e.preventDefault();
    const safe = safeHref(a.getAttribute("href") ?? "");
    if (safe) window.open(safe, "_blank", "noopener,noreferrer");
  }, []);

  // ===== 主题与外观 =====
  const changeTheme = (id: string) => updateConfig({ theme: id });
  const changeEditorTheme = (v: "light" | "dark" | "system") => updateConfig({ editor_theme: v });
  const changeUiFont = (v: string) => updateConfig({ ui_font_family: v as Config["ui_font_family"] });
  const changeUiSize = (v: number) => updateConfig({ ui_font_size: v });
  const changeParams = (patch: Partial<Config["params"]>) => updateConfig({ params: { ...config.params, ...patch } });
  const toggleWxDark = () => setWxDarkOverride(!wxDark);

  const openThemeEditor = useCallback(() => {
    if (config.theme.startsWith(CUSTOM_PREFIX)) {
      const c = config.custom_themes.find((x) => x.id === config.theme.slice(CUSTOM_PREFIX.length));
      if (c) {
        setDraft({ id: c.id, nameZh: c.name_zh, nameEn: c.name_en, spec: { ...c.spec } });
        return;
      }
    }
    setDraft({ id: null, nameZh: "", nameEn: "", spec: themeSpecFromPreset(config.theme) });
  }, [config.theme, config.custom_themes]);

  const patchDraftSpec = (patch: Partial<ThemeSpec>) =>
    setDraft((d) => (d ? { ...d, spec: { ...d.spec, ...patch } } : d));
  const patchDraftMeta = (patch: Partial<Pick<ThemeDraft, "nameZh" | "nameEn">>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));
  const loadBasePreset = (presetId: string) =>
    setDraft((d) => (d ? { ...d, spec: themeSpecFromPreset(presetId) } : d));

  const saveDraft = useCallback((asNew: boolean) => {
    if (!draft) return;
    const fallback = t("teSaveAsTheme");
    const nameZh = draft.nameZh.trim() || fallback;
    const nameEn = draft.nameEn.trim() || nameZh;
    const id = asNew || !draft.id ? newId("ct") : draft.id;
    const next = asNew || !draft.id
      ? [...config.custom_themes, { id, name_zh: nameZh, name_en: nameEn, spec: draft.spec }]
      : config.custom_themes.map((c) => (c.id === draft.id ? { ...c, name_zh: nameZh, name_en: nameEn, spec: draft.spec } : c));
    updateConfig({ custom_themes: next, theme: CUSTOM_PREFIX + id });
    setDraft(null);
  }, [draft, config.custom_themes, updateConfig, t]);

  const deleteDraft = useCallback(() => {
    if (!draft?.id) return;
    const next = config.custom_themes.filter((c) => c.id !== draft.id);
    const patch: Partial<Config> = { custom_themes: next };
    if (config.theme === CUSTOM_PREFIX + draft.id) patch.theme = "default";
    updateConfig(patch);
    setDraft(null);
  }, [draft, config.custom_themes, config.theme, updateConfig]);

  const shown = useMemo(() => filterTree(tree, query.trim().toLowerCase()), [tree, query]);
  const rootSet = useMemo(() => new Set(tree.filter((n) => n.is_dir).map((n) => n.path)), [tree]);
  const contentHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (searchMode !== "content" || !q) return [];
    return docs.filter((d) => d.name.toLowerCase().includes(q) || d.md.toLowerCase().includes(q));
  }, [docs, query, searchMode]);

  return (
    <div
      className="app"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) {
          dragDepth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={onDrop}
    >
      <header className="titlebar">
        <div className="tb-brand">
          <span style={{ fontWeight: 700, color: "var(--accent)" }}>MWMD</span>
        </div>
        <MenuBar
          lang={lang}
          themes={availableThemes() as ThemeMeta[]}
          theme={config.theme}
          customThemes={config.custom_themes}
          editorTheme={config.editor_theme}
          uiFont={config.ui_font_family}
          uiSize={config.ui_font_size}
          canPersistentWrite={fileAccess.canPersistentWrite()}
          onNewDoc={() => void newDoc()}
          onNewFile={() => void newFile()}
          onOpenFile={() => void openFile()}
          onOpenFolder={() => void openFolder()}
          onSave={() => void save()}
          onSaveAs={() => void saveAs()}
          onCloseTab={() => { if (config.active_doc_id) void closeTab(config.active_doc_id); }}
          onCopy={() => void copy()}
          onExportHtml={exportHtml}
          onPrintPdf={exportPdf}
          onTheme={changeTheme}
          onThemeEditor={openThemeEditor}
          onEditorTheme={changeEditorTheme}
          onUiFont={changeUiFont}
          onUiSize={changeUiSize}
          onLang={(l) => updateConfig({ locale: l === "zh" ? "zh-CN" : "en-US" })}
          onHelp={() => setHelpOpen(true)}
          onAbout={() => setAboutOpen(true)}
        />
        <div className="tools">
          <button className="primary copy-btn" onClick={() => void copy()}>
            <Icon name="copy" size={14} />
            <span>{t("copy")}</span>
          </button>
        </div>
      </header>

      <main className="body">
        {sideCollapsed ? (
          <div className="rail rail-left" title={t("expandSidebar")} onClick={() => setSideCollapsed(false)}>
            <Icon name="chevronRight" size={16} />
          </div>
        ) : (
          <aside className="sidebar">
            <div className="side-head">
              <div className="search-box">
                <Icon name="search" size={13} />
                <input
                  placeholder={searchMode === "content" ? t("searchContentPlaceholder") : t("searchPlaceholder")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <button className="icon-btn" title={t("newDoc")} onClick={() => void newDoc()}>
                <Icon name="filePlus" size={15} />
              </button>
              <button className="icon-btn" title={t("openFolder")} onClick={() => void openFolder()}>
                <Icon name="folderOpen" size={15} />
              </button>
              <button className="icon-btn" title={t("collapseSidebar")} onClick={() => setSideCollapsed(true)}>
                <Icon name="chevronLeft" size={15} />
              </button>
            </div>
            <div className="search-modes">
              <button className={"seg" + (searchMode === "name" ? " on" : "")} onClick={() => setSearchMode("name")}>
                {t("searchModeName")}
              </button>
              <button className={"seg" + (searchMode === "content" ? " on" : "")} onClick={() => setSearchMode("content")}>
                {t("searchModeContent")}
              </button>
              {searchMode === "content" && query.trim() && (
                <span className="search-count">{t("searchHits", { n: contentHits.length })}</span>
              )}
            </div>
            <div className="side-tree">
              {searchMode === "content" ? (
                query.trim() ? (
                  contentHits.length ? (
                    <div className="hits">
                      {contentHits.map((d) => (
                        <button
                          key={d.id}
                          className={"hit" + (config.active_doc_id === d.id ? " active" : "")}
                          title={d.name}
                          onClick={() => adoptDoc(d)}
                        >
                          <span className="hit-head"><Icon name="file" size={12} /><span className="hit-name">{d.name}</span></span>
                          <span className="hit-snippet">{d.md.slice(0, 120)}</span>
                        </button>
                      ))}
                    </div>
                  ) : <div className="hits-empty">{t("searchNoResult")}</div>
                ) : null
              ) : (
                shown.length > 0 && (
                  <FileTree
                    nodes={shown}
                    current={config.active_doc_id ? config.active_doc_id.replace(/^fs:/, "") : null}
                    lang={lang}
                    roots={rootSet}
                    onOpen={(n) => void openNode(n)}
                    onPreview={(n) => void previewImage(n)}
                    onSelectDir={setSelectedDir}
                    onRename={(n) => void renameNode(n)}
                    onDelete={(n) => void deleteNode(n)}
                    onRemoveRoot={(path) => void deleteNode({ name: baseOf(path), path, is_dir: true, is_image: false }, true)}
                  />
                )
              )}
            </div>
            <div className="sidebar-foot">
              <span className="ws" title={t("localDraftNote")}>{t("localDraftNote")}</span>
              <button className="icon-btn" title={t("openFile")} onClick={() => void openFile()}>
                <Icon name="upload" size={14} /><span>{t("openFile")}</span>
              </button>
            </div>
          </aside>
        )}

        <section className="split">
          <div className="editor-col" style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <div className="tabs">
              {config.open_doc_ids.map((id) => {
                const d = docs.find((x) => x.id === id);
                if (!d) return null;
                return (
                  <div
                    key={id}
                    className={"tab" + (config.active_doc_id === id ? " active" : "")}
                    onClick={() => { void flushDraft(); updateConfig({ active_doc_id: id }); setEpoch((e) => e + 1); }}
                  >
                    <span className="tab-name">{d.dirty ? "● " : ""}{d.name}</span>
                    <span
                      className="tab-close"
                      title={t("closeTab")}
                      onClick={(e) => { e.stopPropagation(); void closeTab(id); }}
                    >
                      <Icon name="close" size={12} />
                    </span>
                  </div>
                );
              })}
              <button className="tb-btn" title={t("newDoc")} onClick={() => void newDoc()}>
                <Icon name="plus" size={14} />
              </button>
            </div>
            <Editor
              key={`${config.active_doc_id ?? "untitled"}#${epoch}`}
              initial={md}
              lang={lang}
              appearance={resolvedTheme}
              params={config.params}
              onParams={changeParams}
              pickImage={pickImage}
              onChange={onDocChange}
              onSave={() => void save()}
              onCopy={() => void copy()}
              dirty={dirty}
              scrollElementRef={editorScrollRef}
            />
          </div>

          {previewCollapsed ? (
            <div className="rail rail-right" title={t("expandPreview")} onClick={() => setPreviewCollapsed(false)}>
              <Icon name="chevronLeft" size={16} />
            </div>
          ) : (
            <div className="preview-wrap">
              <div className="pane-head">
                <span>{t("panePreview")}</span>
                <button
                  className={"icon-btn wx-dark-btn" + (wxDark ? " on" : "")}
                  title={wxDark ? t("wxDarkOn") : t("wxDarkOff")}
                  onClick={toggleWxDark}
                >
                  <Icon name={wxDark ? "sun" : "moon"} size={14} />
                  <span>{t("wxDarkPreview")}</span>
                </button>
                <button className="icon-btn" title={t("collapsePreview")} onClick={() => setPreviewCollapsed(true)}>
                  <Icon name="chevronRight" size={15} />
                </button>
              </div>
              <div
                ref={previewScrollRef}
                className={"preview" + (wxDark ? " wx-dark" : "")}
                onClick={onPreviewLink}
                onAuxClick={onPreviewLink}
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          )}
        </section>
      </main>

      {dragging && (
        <div className="drop-zone">
          <div className="drop-zone-inner">{t("dropHint")}</div>
        </div>
      )}

      {aboutOpen && (
        <div className="modal-mask" onMouseDown={() => setAboutOpen(false)}>
          <div className="modal modal-sm" onMouseDown={(e) => e.stopPropagation()}>
            <h2>{t("aboutTitle")}</h2>
            <p className="modal-label">{t("aboutWebBody")}</p>
            <p className="modal-label">{t("secContextHint")}</p>
            <div className="modal-actions">
              <button className="primary" onClick={() => setAboutOpen(false)}>{t("ok")}</button>
            </div>
          </div>
        </div>
      )}

      {imagePreview && (
        <div className="img-mask" onMouseDown={() => setImagePreview(null)}>
          <div className="img-viewer" onMouseDown={(e) => e.stopPropagation()}>
            <div className="img-viewer-head">
              <span className="img-viewer-title">{imagePreview.name}</span>
              <button className="icon-btn" title={t("close")} onClick={() => setImagePreview(null)}>
                <Icon name="close" size={14} />
              </button>
            </div>
            <div className="img-body"><img src={imagePreview.url} alt={imagePreview.name} /></div>
          </div>
        </div>
      )}

      {helpOpen && <HelpModal lang={lang} onClose={() => setHelpOpen(false)} />}
      {draft && (
        <ThemeEditor
          lang={lang}
          presets={availableThemes() as ThemeMeta[]}
          draft={draft}
          onSpec={patchDraftSpec}
          onMeta={patchDraftMeta}
          onBase={loadBasePreset}
          onSave={() => saveDraft(false)}
          onSaveAsNew={() => saveDraft(true)}
          onDelete={deleteDraft}
          onClose={() => setDraft(null)}
        />
      )}
      {modal.element}
      {toast && <div className={"toast" + (toast.error ? " error" : "")}>{toast.msg}</div>}
    </div>
  );
}
