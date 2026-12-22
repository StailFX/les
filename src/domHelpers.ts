import { isSandboxQuery } from './backdrop'

export type Style = Partial<Record<string, string>>

export type SystemLoader = {
  import<T>(url: string): Promise<T>
  delete?(url: string): boolean
  resolve?(url: string): string
  set?(url: string, module: object): unknown
}

declare global {
  interface Window {
    System?: SystemLoader
  }
}

const PRECONNECT_ATTR = 'data-les-preconnect'
const SVG_NS = 'http://www.w3.org/2000/svg'

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: Style,
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node.style, style)
  node.append(...children)
  return node
}

export function svgEl(tag: string): SVGElement | HTMLElement {
  return typeof document.createElementNS === 'function'
    ? document.createElementNS(SVG_NS, tag)
    : document.createElement(tag)
}

export function clear(node: HTMLElement, ...children: (Node | string)[]): void {
  node.replaceChildren(...children)
}

// Only warm the connection. Intake owns credentials, retries and the session request.
export function warmApiConnection(apiBaseUrl?: string): void {
  if (!apiBaseUrl?.startsWith('https://')) return
  const origin = new URL(apiBaseUrl).origin
  if (isSandboxQuery(window.location.search) || origin === window.location.origin) return

  const existing = Array.from(document.head.querySelectorAll(`link[rel="preconnect"][${PRECONNECT_ATTR}]`))
  if (existing.some(node => node.getAttribute(PRECONNECT_ATTR) === origin)) return

  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.href = origin
  link.crossOrigin = 'use-credentials'
  link.setAttribute(PRECONNECT_ATTR, origin)
  document.head.append(link)
}

export function evictSystemModule(system: SystemLoader | undefined, url: string): void {
  try {
    system?.delete?.(system.resolve?.(url) ?? url)
  } catch {
    // A loader failure must not hide the fallback or retry action.
  }
}

export class StageTimeout extends Error {}

export async function withTimeout<T>(
  stage: string,
  timeoutMs: number,
  operation: Promise<T>,
  setCancel: (cancel: (() => void) | undefined) => void,
): Promise<T> {
  let timer: number | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(
      () => reject(new StageTimeout(`Истекло время ожидания: ${stage}.`)),
      timeoutMs,
    )
    setCancel(() => reject(new Error('Host unmounted')))
  })
  try {
    return await Promise.race([operation, deadline])
  } finally {
    window.clearTimeout(timer)
    setCancel(undefined)
  }
}
