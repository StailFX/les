import { DARK_BACKDROP, PINE, SHELL_BACKGROUND, isGuestDarkBackdrop } from './backdrop'
import { el } from './domHelpers'
import {
  loadHosted,
  releaseIntake,
  type Host,
  type HostLifecycle,
  type LoaderConfig,
} from './loader'

export const FIRE_SETTINGS_URL = 'https://brojs.ru/virtual-module.js'
export const DEVELOP_SESSION_BUILD = String(Date.now())
export const STAGE_TIMEOUT_MS = 10_000

const FONT_STACK = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

const LOADER_CONFIG: LoaderConfig = {
  settingsUrl: FIRE_SETTINGS_URL,
  developBuild: DEVELOP_SESSION_BUILD,
  timeoutMs: STAGE_TIMEOUT_MS,
}

let active: Host | undefined

const lifecycle: HostLifecycle = {
  isActive: host => active === host,
  activeUnmount: () => active?.intake?.unmount,
}

function createFrame(): HTMLDivElement {
  const dark = isGuestDarkBackdrop()
  return el('div', {
    position: 'relative',
    minHeight: '100vh',
    background: dark ? DARK_BACKDROP : SHELL_BACKGROUND,
    color: dark ? '#ffffff' : PINE,
    fontFamily: FONT_STACK,
    boxSizing: 'border-box',
  })
}

export default { default: createFrame }

export function mount(Component: typeof createFrame, element: HTMLElement): Promise<void> {
  unmount()
  const host: Host = { frame: Component() }
  active = host
  element.appendChild(host.frame)
  return loadHosted(host, lifecycle, LOADER_CONFIG)
}

export function unmount(): void {
  const host = active
  active = undefined
  if (!host) return
  host.cancel?.()
  releaseIntake(host)
  host.frame.remove()
}
