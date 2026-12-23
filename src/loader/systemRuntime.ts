import { isSandboxQuery } from '../model/routeBackdrop'
import type { FireSettings } from '../model/settingsTypes'

export type SystemLoader = {
  import<T>(url: string): Promise<T>
  delete?(url: string): boolean
  resolve?(url: string): string
  set?(url: string, module: object): unknown
}

export type StageRunner = <T>(stage: string, operation: Promise<T>) => Promise<T>

declare global {
  interface Window {
    System?: SystemLoader
  }
}

const PRECONNECT_ATTR = 'data-les-preconnect'

export class StageTimeout extends Error {}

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

export async function runWithTimeout<T>(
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

export async function importFireSettings(
  system: SystemLoader,
  settingsUrl: string,
  run: StageRunner,
): Promise<FireSettings | undefined> {
  let settled = false
  const request = system.import<FireSettings>(settingsUrl).catch(() => {
    if (!settled) evictSystemModule(system, settingsUrl)
    return undefined
  })
  return run('настройки Fire', request).finally(() => {
    settled = true
  })
}
