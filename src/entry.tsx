import { isGuestDarkBackdrop } from './model/routeBackdrop'
import { createElement } from './ui/domBuilder'
import { FONT_STACK, applyFrameBackdrop } from './ui/theme'
import {
  loadHostedIntake,
  releaseIntake,
  type HostLifecycle,
  type HostState,
  type LoaderConfig,
} from './loader/intakeLoader'

export const FIRE_SETTINGS_URL = 'https://brojs.ru/virtual-module.js'
export const DEVELOP_SESSION_BUILD = String(Date.now())
export const STAGE_TIMEOUT_MS = 10_000

const LOADER_CONFIG: LoaderConfig = {
  settingsUrl: FIRE_SETTINGS_URL,
  developBuild: DEVELOP_SESSION_BUILD,
  timeoutMs: STAGE_TIMEOUT_MS,
}

let activeHost: HostState | undefined

const lifecycle: HostLifecycle = {
  isActive: host => activeHost === host,
  activeUnmount: () => activeHost?.intake?.unmount,
}

function createHostFrame(): HTMLDivElement {
  const frame = createElement('div', {
    position: 'relative',
    minHeight: '100vh',
    fontFamily: FONT_STACK,
    boxSizing: 'border-box',
  })
  applyFrameBackdrop(frame, isGuestDarkBackdrop())
  return frame
}

export default { default: createHostFrame }

export function mount(Component: typeof createHostFrame, element: HTMLElement): Promise<void> {
  unmount()
  const host: HostState = { frame: Component() }
  activeHost = host
  element.appendChild(host.frame)
  return loadHostedIntake(host, lifecycle, LOADER_CONFIG)
}

export function unmount(): void {
  const host = activeHost
  activeHost = undefined
  if (!host) return
  host.cancel?.()
  releaseIntake(host)
  host.frame.remove()
}
