import { isDevelopModuleUrl } from '../model/settingsReader'
import type { HostedOptions } from '../model/settingsTypes'

export type HostedIntake = {
  mountHosted(element: HTMLElement, options: HostedOptions): Promise<void>
  unmount(): void
}

export type HostState = {
  frame: HTMLElement
  intake?: HostedIntake
  cancel?: () => void
}

export type HostLifecycle = {
  isActive(host: HostState): boolean
  activeUnmount(): (() => void) | undefined
}

export type LoaderConfig = {
  settingsUrl: string
  developBuild: string
  timeoutMs: number
}

export function unmountQuietly(intake: HostedIntake | undefined): void {
  try {
    intake?.unmount()
  } catch {
    // The host can still discard the failed module's outlet.
  }
}

export function releaseIntake(host: HostState): void {
  const intake = host.intake
  host.intake = undefined
  unmountQuietly(intake)
}

export function buildIntakeUrl(baseUrl: string, build: string, retry: number): string {
  // BroJS caches develop for 30 days. Bust develop once per page load while keeping pinned versions intact.
  const url = isDevelopModuleUrl(baseUrl, 'intake') ? `${baseUrl}?build=${build}` : baseUrl
  if (!retry) return url
  // A pending SystemJS record can survive delete(). Isolate a timed-out attempt from its successor.
  const fresh = new URL(url)
  fresh.searchParams.set('retry', `${build}.${retry}`)
  return fresh.href
}
