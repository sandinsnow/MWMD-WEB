/**
 * 文件访问适配层：File System Access API（Chromium 安全上下文）主路径 + File input/下载降级路径。
 * 统一虚拟路径树 DocNode，支持目录/文件打开、写回、新建、删除、拖放导入与图片读取。
 */
import type { DocState } from "../storage/config.ts";
import { downloadMd } from "./export.ts";

export interface DocNode {
  name: string;
  path: string;
  is_dir: boolean;
  is_image: boolean;
  children?: DocNode[];
}

export type WarnFn = (key: string, vars?: Record<string, string | number>) => void;

export interface FileAccess {
  canPersistentWrite(): boolean;
  openDirectory(): Promise<{ rootName: string; rootId: string } | null>;
  openFile(): Promise<DocState | null>;
  readDoc(id: string): Promise<DocState>;
  writeDoc(id: string, md: string): Promise<void>;
  createDoc(dirId: string, name: string): Promise<DocState>;
  deleteEntry(id: string): Promise<void>;
  /** 仅从索引移除工作区，绝不删除磁盘文件。 */
  removeRoot?(id: string): Promise<void>;
  listTree(): Promise<DocNode[]>;
  readImage(id: string): Promise<string | null>;
  importDroppedFiles(items: DataTransferItemList): Promise<DocState[]>;
  saveAs(name: string, md: string): Promise<boolean>;
  pickImage(): Promise<string | null>;
  renameEntry?(id: string, name: string): Promise<void>;
}

// ===== 最小 File System Access API 声明（避开 lib.dom 版本差异，且不使用 any） =====
interface FsaWritable {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
interface FsaFileHandle {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FsaWritable>;
}
interface FsaDirectoryHandle {
  kind: "directory";
  name: string;
  values(): AsyncIterableIterator<FsaFileHandle | FsaDirectoryHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FsaFileHandle>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FsaDirectoryHandle>;
  removeEntry(name: string, opts?: { recursive?: boolean }): Promise<void>;
}
interface FsaWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite" }) => Promise<FsaDirectoryHandle>;
  showOpenFilePicker?: (opts?: { multiple?: boolean }) => Promise<FsaFileHandle[]>;
  showSaveFilePicker?: (opts?: { suggestedName?: string }) => Promise<FsaFileHandle>;
}
interface FsEntryBase {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
}
interface FsFileEntry extends FsEntryBase {
  file(success: (file: File) => void, error: (err: unknown) => void): void;
}
interface FsDirectoryReader {
  readEntries(success: (entries: FsEntry[]) => void, error: (err: unknown) => void): void;
}
interface FsDirectoryEntry extends FsEntryBase {
  createReader(): FsDirectoryReader;
}
type FsEntry = FsFileEntry | FsDirectoryEntry;
interface DropItemLike {
  webkitGetAsEntry?: () => FsEntry | null;
  getAsFile: () => File | null;
}

const MD_EXTS = [".md", ".markdown"];
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"];
const MAX_DOC_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const extOf = (name: string): string => (/\.[^./\\]+$/.exec(name)?.[0] ?? "").toLowerCase();
const isMdName = (name: string): boolean => MD_EXTS.includes(extOf(name));
const isImageName = (name: string): boolean => IMAGE_EXTS.includes(extOf(name));
const baseName = (path: string): string => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;
const parentPath = (path: string): string => {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  parts.pop();
  return parts.join("/");
};
export const ensureMd = (name: string): string => (isMdName(name) ? name : name + ".md");
const randomId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** 判断浏览器是否支持文件系统访问 API（需安全上下文）。 */
export function supportsFsAccess(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && "showDirectoryPicker" in window;
}

function checkFile(name: string, size: number, warn?: WarnFn): boolean {
  if (!isMdName(name) && !isImageName(name)) {
    warn?.("unsupportedExt", { name });
    return false;
  }
  const limit = isImageName(name) ? MAX_IMAGE_BYTES : MAX_DOC_BYTES;
  if (size > limit) {
    warn?.("fileTooLarge", { name, mb: Math.round(limit / 1024 / 1024) });
    return false;
  }
  return true;
}

/** 把虚拟路径插入 DocNode 树（目录排在文件前，同级按名称排序）。 */
function insertPath(tree: DocNode[], path: string, isImage: boolean): void {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return;
  let level = tree;
  let acc = "";
  for (let i = 0; i < parts.length; i++) {
    acc = acc ? acc + "/" + parts[i] : parts[i];
    const isDir = i < parts.length - 1;
    let node = level.find((n) => n.name === parts[i] && n.is_dir === isDir);
    if (!node) {
      node = { name: parts[i], path: acc, is_dir: isDir, is_image: !isDir && isImage, children: isDir ? [] : undefined };
      level.push(node);
    }
    if (isDir) {
      if (!node.children) node.children = [];
      level = node.children;
    }
  }
}
function sortTree(nodes: DocNode[]): DocNode[] {
  nodes.sort((a, b) => (a.is_dir === b.is_dir ? a.name.localeCompare(b.name) : a.is_dir ? -1 : 1));
  for (const n of nodes) if (n.children) sortTree(n.children);
  return nodes;
}

/** 解析拖放 DataTransferItemList（含 webkitGetAsEntry 递归目录与文件回退）。 */
async function collectDropped(
  items: DataTransferItemList,
  warn?: WarnFn
): Promise<{ path: string; file: File }[]> {
  const out: { path: string; file: File }[] = [];
  const visit = async (entry: FsEntry, prefix: string): Promise<void> => {
    const path = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FsFileEntry).file(res, rej));
      if (checkFile(file.name, file.size, warn)) out.push({ path, file });
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FsDirectoryEntry).createReader();
      const children: FsEntry[] = [];
      while (true) {
        const batch = await new Promise<FsEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (batch.length === 0) break;
        children.push(...batch);
      }
      for (const child of children) await visit(child, path);
    }
  };
  for (let i = 0; i < items.length; i++) {
    const item = items[i] as unknown as DropItemLike;
    const entry = item.webkitGetAsEntry?.();
    if (entry) {
      await visit(entry, "");
    } else {
      const file = item.getAsFile();
      if (file && checkFile(file.name, file.size, warn)) out.push({ path: file.name, file });
    }
  }
  return out;
}

/** 触发隐藏 <input> 选文件；返回 null 表示用户取消。 */
function pickWithInput(accept: string, directory = false): Promise<File[]> {
  return new Promise((res) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = accept;
    if (directory) input.webkitdirectory = true;
    input.style.display = "none";
    document.body.appendChild(input);
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      res(files);
    };
    input.onchange = () => finish(Array.from(input.files ?? []));
    input.addEventListener("cancel", () => finish([]));
    input.click();
  });
}

/** 把 File 转成 DocState。 */
function docFromFile(id: string, name: string, file: File, handleKey?: string): Promise<DocState> {
  return file.text().then((md) => ({
    id, name, md, savedMd: md, encoding: "utf8" as const, dirty: false,
    handleKey, mtime: file.lastModified,
  }));
}

/** File System Access API 适配器：可直接写回磁盘目录与文件。 */
export class FsAccessAdapter implements FileAccess {
  private roots = new Map<string, FsaDirectoryHandle>();
  private dirs = new Map<string, FsaDirectoryHandle>();
  private files = new Map<string, FsaFileHandle>();
  private memory = new Map<string, File>();

  constructor(private readonly warn?: WarnFn) {}

  canPersistentWrite(): boolean {
    return true;
  }

  private fsa(): FsaWindow {
    return window as unknown as FsaWindow;
  }

  private async indexDir(path: string, dir: FsaDirectoryHandle): Promise<void> {
    this.dirs.set(path, dir);
    for await (const entry of dir.values()) {
      if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
      const childPath = path + "/" + entry.name;
      if (entry.kind === "directory") {
        await this.indexDir(childPath, entry);
      } else if (isMdName(entry.name)) {
        this.files.set(childPath, entry);
      } else if (isImageName(entry.name)) {
        this.memory.set(childPath, await entry.getFile());
      } else {
        this.warn?.("unsupportedExt", { name: entry.name });
      }
    }
  }

  async openDirectory(): Promise<{ rootName: string; rootId: string } | null> {
    const picker = this.fsa().showDirectoryPicker;
    if (!picker) return null;
    const handle = await picker({ mode: "readwrite" });
    const rootName = handle.name;
    this.roots.set(rootName, handle);
    await this.indexDir(rootName, handle);
    return { rootName, rootId: rootName };
  }

  async openFile(): Promise<DocState | null> {
    const picker = this.fsa().showOpenFilePicker;
    if (!picker) return null;
    const handles = await picker({ multiple: false });
    const h = handles[0];
    if (!h || !checkFile(h.name, (await h.getFile()).size, this.warn)) return null;
    const id = "file:" + randomId();
    const doc = await docFromFile(id, h.name, await h.getFile(), id);
    this.files.set(id, h);
    return doc;
  }

  async readDoc(id: string): Promise<DocState> {
    const handle = this.files.get(id);
    if (handle) return docFromFile(id, baseName(id), await handle.getFile(), id);
    const file = this.memory.get(id);
    if (file) return docFromFile(id, baseName(id), file, id);
    throw new Error("句柄不存在: " + id);
  }

  async writeDoc(id: string, md: string): Promise<void> {
    const handle = this.files.get(id);
    if (handle) {
      const writable = await handle.createWritable();
      await writable.write(md);
      await writable.close();
      return;
    }
    // 拖放导入的文件没有 FSA 句柄：降级为下载副本，绝不静默丢稿。
    downloadMd(md, baseName(id));
  }

  async createDoc(dirId: string, name: string): Promise<DocState> {
    const dir = this.dirs.get(dirId) ?? this.roots.get(dirId);
    if (!dir) throw new Error("目录不存在: " + dirId);
    const finalName = ensureMd(name);
    const handle = await dir.getFileHandle(finalName, { create: true });
    const path = dirId + "/" + finalName;
    this.files.set(path, handle);
    return { id: path, name: finalName, md: "", savedMd: "", encoding: "utf8", dirty: false, handleKey: path, mtime: Date.now() };
  }

  async deleteEntry(id: string): Promise<void> {
    const parent = this.dirs.get(parentPath(id)) ?? this.roots.get(parentPath(id));
    if (this.files.has(id)) {
      if (parent) await parent.removeEntry(baseName(id));
      this.files.delete(id);
    } else if (this.dirs.has(id)) {
      if (parent) await parent.removeEntry(baseName(id), { recursive: true });
      for (const key of [...this.files.keys(), ...this.dirs.keys(), ...this.memory.keys()]) {
        if (key === id || key.startsWith(id + "/")) {
          this.files.delete(key);
          this.dirs.delete(key);
          this.memory.delete(key);
        }
      }
    }
    this.memory.delete(id);
  }

  /** 移除工作区索引：只清内存映射，绝不调用 FSA removeEntry，磁盘文件保留。 */
  async removeRoot(id: string): Promise<void> {
    this.roots.delete(id);
    for (const key of [...this.files.keys(), ...this.dirs.keys(), ...this.memory.keys()]) {
      if (key === id || key.startsWith(id + "/")) {
        this.files.delete(key);
        this.dirs.delete(key);
        this.memory.delete(key);
      }
    }
  }

  async renameEntry(id: string, name: string): Promise<void> {
    const handle = this.files.get(id);
    if (!handle) throw new Error("仅可重命名已授权的文件");
    const parent = this.dirs.get(parentPath(id)) ?? this.roots.get(parentPath(id));
    if (!parent) throw new Error("父目录不存在");
    const content = await (await handle.getFile()).text();
    const nextName = ensureMd(name);
    const created = await parent.getFileHandle(nextName, { create: true });
    const writable = await created.createWritable();
    await writable.write(content);
    await writable.close();
    await parent.removeEntry(baseName(id));
    const nextPath = parentPath(id) + "/" + nextName;
    this.files.delete(id);
    this.files.set(nextPath, created);
  }

  async listTree(): Promise<DocNode[]> {
    const tree: DocNode[] = [];
    for (const path of [...this.files.keys(), ...this.memory.keys()]) {
      insertPath(tree, path, isImageName(path));
    }
    return sortTree(tree);
  }

  async readImage(id: string): Promise<string | null> {
    const file = this.memory.get(id);
    return file ? URL.createObjectURL(file) : null;
  }

  async importDroppedFiles(items: DataTransferItemList): Promise<DocState[]> {
    const collected = await collectDropped(items, this.warn);
    const docs: DocState[] = [];
    for (const { path, file } of collected) {
      // 沿用真实相对路径作为 memory key 与 doc id，保证树、标签与下载名一致。
      this.memory.set(path, file);
      if (isMdName(path)) docs.push(await docFromFile(path, baseName(path), file, path));
    }
    return docs;
  }

  async saveAs(name: string, md: string): Promise<boolean> {
    const picker = this.fsa().showSaveFilePicker;
    if (!picker) return false;
    const handle = await picker({ suggestedName: ensureMd(name) });
    const writable = await handle.createWritable();
    await writable.write(md);
    await writable.close();
    return true;
  }

  async pickImage(): Promise<string | null> {
    const files = await pickWithInput("image/*");
    return files[0]?.webkitRelativePath || files[0]?.name || null;
  }
}

/** 降级适配器：File input 读取 + 下载保存，适用于 Firefox/Safari/file://。 */
export class FallbackFileAccess implements FileAccess {
  private memory = new Map<string, File>();

  constructor(private readonly warn?: WarnFn) {}

  canPersistentWrite(): boolean {
    return false;
  }

  async openDirectory(): Promise<{ rootName: string; rootId: string } | null> {
    const files = await pickWithInput(".md,.markdown", true);
    const valid = files.filter((f) => checkFile(f.name, f.size, this.warn));
    if (valid.length === 0) return null;
    for (const f of valid) {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      this.memory.set(rel, f);
    }
    const rootName = ((valid[0] as File & { webkitRelativePath?: string }).webkitRelativePath || valid[0].name).split("/")[0];
    return { rootName, rootId: rootName };
  }

  async openFile(): Promise<DocState | null> {
    const files = await pickWithInput(".md,.markdown");
    const f = files[0];
    if (!f || !checkFile(f.name, f.size, this.warn)) return null;
    const id = "file:" + randomId();
    this.memory.set(id, f);
    return docFromFile(id, f.name, f);
  }

  async readDoc(id: string): Promise<DocState> {
    const file = this.memory.get(id);
    if (!file) throw new Error("文件不存在: " + id);
    return docFromFile(id, baseName(id), file);
  }

  async writeDoc(id: string, md: string): Promise<void> {
    // 无 FSA 写权限：下载最新副本，由 App 更新 savedMd 基线。
    downloadMd(md, baseName(id));
  }

  async createDoc(dirId: string, name: string): Promise<DocState> {
    const finalName = ensureMd(name);
    const id = "draft:" + randomId();
    const path = dirId ? dirId + "/" + finalName : finalName;
    this.memory.set(path, new File([""], finalName, { type: "text/markdown" }));
    return { id, name: finalName, md: "", savedMd: "", encoding: "utf8", dirty: false, handleKey: path };
  }

  async deleteEntry(id: string): Promise<void> {
    this.memory.delete(id);
  }

  /** 移除工作区虚拟根及其子项索引，不涉及磁盘操作。 */
  async removeRoot(id: string): Promise<void> {
    for (const key of [...this.memory.keys()]) {
      if (key === id || key.startsWith(id + "/")) this.memory.delete(key);
    }
  }

  async listTree(): Promise<DocNode[]> {
    const tree: DocNode[] = [];
    for (const path of this.memory.keys()) insertPath(tree, path, isImageName(path));
    return sortTree(tree);
  }

  async readImage(id: string): Promise<string | null> {
    const file = this.memory.get(id);
    return file ? URL.createObjectURL(file) : null;
  }

  async importDroppedFiles(items: DataTransferItemList): Promise<DocState[]> {
    const collected = await collectDropped(items, this.warn);
    const docs: DocState[] = [];
    for (const { path, file } of collected) {
      // 与 FSA 适配器一致：doc id 使用真实相对路径，保存时下载真实文件名。
      this.memory.set(path, file);
      if (isMdName(path)) docs.push(await docFromFile(path, baseName(path), file, path));
    }
    return docs;
  }

  async saveAs(name: string, md: string): Promise<boolean> {
    downloadMd(md, ensureMd(name));
    return true;
  }

  async pickImage(): Promise<string | null> {
    const files = await pickWithInput("image/*");
    return files[0]?.webkitRelativePath || files[0]?.name || null;
  }
}

/** 按浏览器能力选择文件访问适配器。 */
export function createFileAccess(warn?: WarnFn): FileAccess {
  return supportsFsAccess() ? new FsAccessAdapter(warn) : new FallbackFileAccess(warn);
}
