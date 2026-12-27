import { useLayoutEffect, useRef } from "react";
import { mount } from "./controller.js";
import styles from "./workspace.css?raw";
import panel from "./panel.txt?raw";

// Retain the live controller, including in-flight local requests, across SPA routes.
// No private quotes are serialized. A full reload creates a new tab snapshot.
let workspace: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;
let scroll = 0;
if (import.meta.hot) import.meta.hot.dispose(() => { dispose?.(); workspace = undefined; });

/** Mount the existing chart controller under the author's Layout, scoped to this route. */
export default function WebTrade() {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parent = host.current!;
    if (!workspace) {
      workspace = document.createElement("div");
      const root = workspace.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = styles;
      const template = document.createElement("template");
      template.innerHTML = panel; // bundled, static markup only
      root.replaceChildren(style, template.content.cloneNode(true));
      dispose = mount(root);
    }
    const node = workspace;
    parent.append(node);
    parent.scrollTop = scroll;
    return () => {
      scroll = parent.scrollTop;
      node.remove();
    };
  }, []);
  return <div className="min-h-0 flex-1 overflow-auto" ref={host} />;
}
