/**
 * 导出入口：downloadHtml（standaloneDocument 打印 CSS 独立文档）、downloadMd、printDocument。
 * 全部纯本地 Blob/srcdoc，无外链资源。
 */
import { standaloneDocument } from "../render/index.ts";

const safeFileName = (name: string): string =>
  (name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || "document");

function downloadBlob(content: string, name: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** 导出完整独立 HTML（含 @page 与 print-color-adjust 打印 CSS）。 */
export function downloadHtml(fragmentHtml: string, title: string): void {
  const doc = standaloneDocument(fragmentHtml, title);
  downloadBlob(doc, safeFileName(title) + ".html", "text/html;charset=utf-8");
}

/** 下载 Markdown 源码（UTF-8）。 */
export function downloadMd(md: string, name: string): void {
  const fileName = safeFileName(name).replace(/\.(md|markdown)$/i, "") + ".md";
  downloadBlob(md, fileName, "text/markdown;charset=utf-8");
}

/** 打印 / 另存为 PDF：用隐藏 iframe 承载独立文档，保留打印 CSS；失败兜底 window.print()。 */
export function printDocument(fragmentHtml: string, title: string): void {
  const doc = standaloneDocument(fragmentHtml, title);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  let printed = false;
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    iframe.remove();
  };
  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) throw new Error("iframe window unavailable");
      win.focus();
      win.print();
      printed = true;
    } catch {
      window.print();
      printed = true;
    }
    setTimeout(cleanup, 60000);
  };
  iframe.onerror = () => {
    if (!printed) window.print();
    cleanup();
  };
  iframe.srcdoc = doc;
}
