import { resolveLesSettings, type FireSettings, type HostedOptions } from './lesSettings'

export const FIRE_SETTINGS_URL = 'https://brojs.ru/virtual-module.js'
export const DEVELOP_SESSION_BUILD = String(Date.now())

type Loader = {
  import<T>(url: string): Promise<T>
  delete?(url: string): boolean
  set?(url: string, module: object): unknown
}

declare global {
  interface Window {
    System?: Loader
  }
}

type HostedIntake = {
  mountHosted(element: HTMLElement, options: HostedOptions): Promise<void>
  unmount(): void
}

type Host = {
  frame: HTMLElement
  intake?: HostedIntake
}

let active: Host | undefined

const SHELL_BACKGROUND = '#f4f6f0'
const PINE = '#1f3d2b'
const LINE = '#dfe3d6'

type Style = Partial<Record<string, string>>

function el(tag: string, style: Style, children: (Node | string)[] = []) {
  const node = document.createElement(tag)
  Object.assign(node.style, style)
  node.append(...children)
  return node
}

function createFrame() {
  return el('div', {
    position: 'relative',
    minHeight: '100vh',
    background: SHELL_BACKGROUND,
    color: PINE,
    fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    boxSizing: 'border-box',
  })
}

function loadingView() {
  const status = el('p', { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', margin: '0' }, [
    'Загрузка рабочего пространства…',
  ])
  status.setAttribute('role', 'status')
  const indicator = el('div', { height: '2px', width: '32%', background: '#103f36', opacity: '0.6' })
  indicator.setAttribute('aria-hidden', 'true')
  indicator.className = 'les-loading-indicator'
  const style = el('style', {}, [`
    @keyframes les-reveal { from { opacity: 0 } }
    @keyframes les-slide { to { transform: translateX(212.5%) } }
    .les-loading-indicator {
      animation: les-reveal 120ms ease 180ms backwards, les-slide 1.3s ease-in-out 180ms infinite alternate;
    }
    @media (prefers-reduced-motion: reduce) {
      .les-loading-indicator { animation: les-reveal 0s linear 180ms backwards }
    }
  `])
  return el('div', { position: 'absolute', inset: '0 0 auto', zIndex: '1', pointerEvents: 'none' }, [style, status, indicator])
}

function errorView(message: string, hintText: string, retry: () => void) {
  const text = el('p', { margin: '0', fontSize: '16px', lineHeight: '24px', fontWeight: '600' }, [message])
  text.setAttribute('role', 'alert')
  const hint = el('p', { margin: '0', fontSize: '14px', lineHeight: '20px', color: '#4b5b50' }, [hintText])
  const button = el(
    'button',
    { justifySelf: 'start', minHeight: '40px', padding: '0 18px', border: '0', borderRadius: '10px', background: PINE, color: '#fff', font: 'inherit', fontWeight: '600', cursor: 'pointer' },
    ['Повторить загрузку'],
  ) as HTMLButtonElement
  button.type = 'button'
  button.addEventListener('click', retry, { once: true })
  const card = el('div', { maxWidth: '440px', width: '100%', background: '#fff', border: `1px solid ${LINE}`, borderRadius: '14px', padding: '24px', display: 'grid', gap: '12px', boxSizing: 'border-box' }, [text, hint, button])
  return el('div', { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px 16px', boxSizing: 'border-box' }, [card])
}

export default { default: createFrame }

export function mount(Component: typeof createFrame, element: HTMLElement) {
  unmount()
  const host: Host = { frame: Component() }
  active = host
  element.appendChild(host.frame)
  return load(host)
}

export function unmount() {
  const host = active
  active = undefined
  if (!host) return
  releaseIntake(host)
  host.frame.remove()
}

function unmountQuietly(intake: HostedIntake | undefined) {
  try {
    intake?.unmount()
  } catch {
    // The host can still discard the failed module's outlet.
  }
}

function releaseIntake(host: Host) {
  const intake = host.intake
  host.intake = undefined
  unmountQuietly(intake)
}

// Only warm the connection. Intake owns credentials, retries and the session request.
function warmApiConnection(loading: HTMLElement, apiBaseUrl?: string) {
  if (!apiBaseUrl?.startsWith('https://')) return
  const sandbox = new URLSearchParams(window.location.search).get('sandbox')
  const origin = new URL(apiBaseUrl).origin
  if (sandbox === '1' || sandbox === 'true' || origin === window.location.origin) return

  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.href = origin
  link.crossOrigin = 'use-credentials'
  loading.append(link)
}

async function load(host: Host) {
  const loading = loadingView()
  const outlet = document.createElement('div')
  host.frame.replaceChildren(loading)
  const system = window.System
  let intakeUrl: string | undefined
  let message = 'Не удалось загрузить рабочее пространство.'
  let hint = 'Проверьте подключение к интернету и попробуйте ещё раз.'

  try {
    if (!system) throw new Error('SystemJS unavailable')
    const config = await system.import<FireSettings>(FIRE_SETTINGS_URL).catch(() => undefined)
    if (active !== host) return

    const settings = resolveLesSettings(config)
    warmApiConnection(loading, settings.hosted.apiBaseUrl)
    // BroJS caches develop for 30 days. Bust develop once per page load while keeping pinned versions intact.
    intakeUrl = settings.intakeUrl === 'https://static.brojs.ru/meetings-intake/develop/index.js'
      ? `${settings.intakeUrl}?build=${DEVELOP_SESSION_BUILD}`
      : settings.intakeUrl
    const intake = await system.import<Partial<HostedIntake>>(intakeUrl)
    if (active !== host) return
    if (typeof intake?.mountHosted !== 'function' || typeof intake?.unmount !== 'function') {
      message = 'Текущая версия рабочего пространства несовместима с этой страницей.'
      hint = 'Попробуйте обновить страницу немного позже.'
      throw new Error('Hosted intake exports unavailable')
    }

    const hosted: HostedIntake = { mountHosted: intake.mountHosted, unmount: intake.unmount }
    host.intake = hosted
    host.frame.append(outlet)
    try {
      await hosted.mountHosted(outlet, settings.hosted)
    } finally {
      // Fire left the route while intake was still mounting: intake may have
      // created its root after our unmount() ran, so release it once more.
      if (active !== host) unmountQuietly(hosted)
    }
    if (active === host) loading.remove()
  } catch {
    if (active !== host) return
    releaseIntake(host)
    if (intakeUrl) system?.delete?.(intakeUrl)
    host.frame.replaceChildren(errorView(message, hint, () => void load(host)))
  }
}
