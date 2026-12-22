type Child = Node | string | null | false | undefined;
type Props = Record<string, string | number | boolean | EventListener | undefined>;

function fill<T extends Element>(el: T, props: Props, children: Child[]): T {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  // Strings become text nodes, so names typed into Notion are never read as HTML.
  for (const c of children) if (c !== null && c !== false && c !== undefined) el.append(c);
  return el;
}

export const h = (tag: string, props: Props = {}, ...children: Child[]): HTMLElement =>
  fill(document.createElement(tag), props, children);

export const s = (tag: string, props: Props = {}, ...children: Child[]): SVGElement =>
  fill(document.createElementNS("http://www.w3.org/2000/svg", tag), props, children);

/** A page title, set smaller when the word is too long to sit beside the arrows on a phone. */
export const heading = (name: string): HTMLElement => h("h1", { class: name.length > 7 && "long" }, name);

/** Sets a style through the DOM, because the page's security policy blocks style attributes. */
export function styled(el: HTMLElement, name: string, value: string): HTMLElement {
  el.style.setProperty(name, value);
  return el;
}
