import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr, type Lang } from "../i18n.ts";

interface PromptOpts {
  title: string;
  label?: string;
  initial?: string;
  okText?: string;
  cancelText?: string;
}

interface ConfirmOpts {
  title: string;
  message?: string;
  okText?: string;
  cancelText?: string;
  danger?: boolean;
}

type ModalState = { kind: "prompt"; opts: PromptOpts } | { kind: "confirm"; opts: ConfirmOpts } | null;
type ResolveValue = string | null | boolean;

/** Promise 化输入/确认弹窗：Escape 与遮罩点击均视为取消。 */
export function useModal(lang: Lang = "zh") {
  const [state, setState] = useState<ModalState>(null);
  const [value, setValue] = useState("");
  const resolveRef = useRef<((v: ResolveValue) => void) | null>(null);

  const close = (v: ResolveValue) => {
    resolveRef.current?.(v);
    resolveRef.current = null;
    setState(null);
  };

  const prompt = (opts: PromptOpts): Promise<string | null> => {
    setValue(opts.initial ?? "");
    setState({ kind: "prompt", opts });
    return new Promise((res) => {
      resolveRef.current = (v) => res(typeof v === "string" ? v : null);
    });
  };

  const confirm = (opts: ConfirmOpts): Promise<boolean> => {
    setState({ kind: "confirm", opts });
    return new Promise((res) => {
      resolveRef.current = (v) => res(v === true);
    });
  };

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close(state.kind === "prompt" ? null : false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [state]);

  let element: ReactElement | null = null;
  if (state) {
    const isPrompt = state.kind === "prompt";
    const okText = state.opts.okText ?? tr(lang, "ok");
    const cancelText = state.opts.cancelText ?? tr(lang, "cancel");
    const okDisabled = isPrompt && !value.trim();
    const onOk = () => close(isPrompt ? (value.trim() || null) : true);
    const onCancel = () => close(isPrompt ? null : false);

    element = (
      <div className="modal-mask" onMouseDown={onCancel}>
        <div className="modal modal-sm" onMouseDown={(e) => e.stopPropagation()}>
          <h2>{state.opts.title}</h2>
          {isPrompt ? (
            <>
              {state.opts.label && <p className="modal-label">{state.opts.label}</p>}
              <input
                autoFocus
                className="modal-input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !okDisabled) onOk();
                  if (e.key === "Escape") onCancel();
                }}
              />
            </>
          ) : (
            state.opts.message && <p className="modal-label">{state.opts.message}</p>
          )}
          <div className="modal-actions">
            <button className="ghost" onClick={onCancel}>{cancelText}</button>
            <button
              className={state.kind === "confirm" && state.opts.danger ? "danger" : "primary"}
              onClick={onOk}
              disabled={okDisabled}
            >
              {okText}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return { prompt, confirm, element };
}
