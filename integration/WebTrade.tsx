import { useLayoutEffect, useRef } from "react";
import { mount } from "./controller.js";
import styles from "./workspace.css?raw";
import panel from "./panel.txt?raw";

/** Mount the existing chart controller under the author's Layout, scoped to this route. */
export default function WebTrade() {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = host.current!;
    const root = node.shadowRoot ?? node.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = styles;
    const template = document.createElement("template");
    template.innerHTML = panel; // bundled, static markup only
    root.replaceChildren(style, template.content.cloneNode(true));
    const dispose = mount(root);
    return () => {
      dispose();
      root.replaceChildren();
    };
  }, []);
  return <div className="min-h-0 flex-1 overflow-auto" ref={host} />;
}
