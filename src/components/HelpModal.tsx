import Icon from "./Icon.tsx";
import { tr, type Lang } from "../i18n.ts";

/** Markdown 基本语法对照：左侧写法（语言无关），右侧说明来自 i18n 字典。 */
const ROWS: { code: string; key: string }[] = [
  { code: "# 标题", key: "helpSyntax1" },
  { code: "##  …  ######", key: "helpSyntax2" },
  { code: "**粗体**", key: "helpSyntax3" },
  { code: "*斜体*", key: "helpSyntax4" },
  { code: "~~删除线~~", key: "helpSyntax5" },
  { code: "`行内代码`", key: "helpSyntax6" },
  { code: "[链接文字](https://…)", key: "helpSyntax7" },
  { code: "![替代文字](图片路径)", key: "helpSyntax8" },
  { code: "> 引用内容", key: "helpSyntax9" },
  { code: "- 列表项", key: "helpSyntax10" },
  { code: "1. 列表项", key: "helpSyntax11" },
  { code: "- [ ] 待办\n- [x] 已完成", key: "helpSyntax12" },
  { code: "```js\n代码\n```", key: "helpSyntax13" },
  { code: "| 列1 | 列2 |\n| --- | --- |\n| 甲 | 乙 |", key: "helpSyntax14" },
  { code: "---", key: "helpSyntax15" },
  { code: "（空行）", key: "helpSyntax16" },
  { code: "行尾两个空格", key: "helpSyntax17" },
];

export default function HelpModal({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = (k: string) => tr(lang, k);
  return (
    <div className="modal-mask" onMouseDown={onClose}>
      <div className="modal help-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="help-head">
          <h2>{t("helpTitle")}</h2>
          <button className="icon-btn" title={t("close")} onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </div>
        <p className="help-sub">{t("helpSub")}</p>
        <div className="help-body">
          {ROWS.map((r) => (
            <div className="help-row" key={r.code}>
              <code className="help-code">{r.code}</code>
              <span className="help-desc">{t(r.key)}</span>
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button className="primary" onClick={onClose}>{t("helpGotIt")}</button>
        </div>
      </div>
    </div>
  );
}
