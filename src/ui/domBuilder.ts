export type InlineStyle = Partial<Record<string, string>>

const SVG_NS = 'http://www.w3.org/2000/svg'

export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: InlineStyle,
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node.style, style)
  node.append(...children)
  return node
}

export function createSvgElement(tag: string): SVGElement | HTMLElement {
  return typeof document.createElementNS === 'function'
    ? document.createElementNS(SVG_NS, tag)
    : document.createElement(tag)
}

export function replaceChildren(node: HTMLElement, ...children: (Node | string)[]): void {
  node.replaceChildren(...children)
}
