/**
 * 富文本剪贴板适配：主路径 ClipboardItem(text/html + text/plain)，
 * 降级隐藏 contenteditable + oncopy.setData 保留原始 HTML 字符串（不被 DOM 包裹）。
 * 非安全上下文会走降级，失败时返回 false 由 App 给出中英提示并建议导出 HTML。
 */
export interface ClipboardAdapter {
  copyRichText(html: string, plain: string): Promise<boolean>;
}

export class BrowserClipboard implements ClipboardAdapter {
  async copyRichText(html: string, plain: string): Promise<boolean> {
    if (typeof window !== "undefined" && window.isSecureContext &&
        typeof navigator !== "undefined" && navigator.clipboard &&
        typeof ClipboardItem !== "undefined") {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([plain], { type: "text/plain" }),
          }),
        ]);
        return true;
      } catch {
        // 权限被拒/用户手势失效：继续尝试 execCommand 降级路径。
      }
    }
    return this.fallback(html, plain);
  }

  /** 通过 copy 事件直接写入原始 HTML 串，避免选中 DOM 后被浏览器额外包裹 <div>/<meta>。 */
  private fallback(html: string, plain: string): boolean {
    if (typeof document === "undefined") return false;
    const el = document.createElement("div");
    el.contentEditable = "true";
    el.style.position = "fixed";
    el.style.left = "-9999px";
    el.style.top = "0";
    el.style.opacity = "0";
    document.body.appendChild(el);
    let captured = false;
    const onCopy = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;
      e.clipboardData.setData("text/html", html);
      e.clipboardData.setData("text/plain", plain);
      e.preventDefault();
      captured = true;
    };
    el.addEventListener("copy", onCopy);
    el.focus();
    let ok = false;
    try {
      ok = document.execCommand("copy") && captured;
    } catch {
      ok = false;
    }
    el.removeEventListener("copy", onCopy);
    el.remove();
    return ok;
  }
}
