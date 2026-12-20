import { isDevelopModuleUrl, resolveLesSettings, type FireSettings, type HostedOptions } from './lesSettings'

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
  cancel?: () => void
}

let active: Host | undefined

const SHELL_BACKGROUND = '#f4f6f0'
const DARK_BACKDROP =
  'radial-gradient(ellipse at 86% 28%, #1d5a48 0%, transparent 48%), ' +
  'radial-gradient(ellipse at 12% 105%, #185044 0%, transparent 47%), ' +
  'linear-gradient(118deg, #082b25 20%, #092e27 68%, #08231f)'
const PINE = '#1f3d2b'
const LINE = '#dfe3d6'
const SESSION_TOKEN_KEY = 'replica.session.token.v1'
const SVG_NS = 'http://www.w3.org/2000/svg'
const MARK_PATHS = ['M9.5 15v10', 'M16.5 10v20', 'M23.5 15v10', 'M30.5 10v20'] as const

type Style = Partial<Record<string, string>>

function isGuestDarkBackdrop(): boolean {
  let loc: Location | undefined
  try {
    loc = typeof window !== 'undefined' ? window.location : undefined
  } catch {
    loc = undefined
  }
  const search = loc?.search ?? ''
  if (search) {
    const sandbox = new URLSearchParams(search).get('sandbox')
    if (sandbox === '1' || sandbox === 'true') return false
  }
  try {
    const storage =
      typeof window !== 'undefined' && window.sessionStorage
        ? window.sessionStorage
        : typeof sessionStorage !== 'undefined'
          ? sessionStorage
          : undefined
    if (storage?.getItem(SESSION_TOKEN_KEY)) return false
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  const hash = loc?.hash ?? ''
  const path = hash.startsWith('#/')
    ? hash.slice(1).split('?')[0]
    : (loc?.pathname || '/').replace(/^\/(?:les|Les|meetings-intake)(?=\/|$)/, '') || '/'
  return (
    path === '' ||
    path === '/' ||
    path === '/login' ||
    path === '/register' ||
    /^\/invite\/[^/]+\/?$/.test(path)
  )
}

function el(tag: string, style: Style, children: (Node | string)[] = []) {
  const node = document.createElement(tag)
  Object.assign(node.style, style)
  node.append(...children)
  return node
}

function svgEl(tag: string): SVGElement | HTMLElement {
  return typeof document.createElementNS === 'function'
    ? document.createElementNS(SVG_NS, tag)
    : document.createElement(tag)
}

function createFrame() {
  const dark = isGuestDarkBackdrop()
  return el('div', {
    position: 'relative',
    minHeight: '100vh',
    background: dark ? DARK_BACKDROP : SHELL_BACKGROUND,
    color: dark ? '#ffffff' : PINE,
    fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    boxSizing: 'border-box',
  })
}

function loadingView(dark: boolean) {
  const mark = svgEl('svg')
  mark.setAttribute('aria-hidden', 'true')
  mark.setAttribute('focusable', 'false')
  mark.setAttribute('width', '44')
  mark.setAttribute('height', '44')
  mark.setAttribute('viewBox', '0 0 40 40')
  mark.setAttribute('stroke', 'currentColor')
  mark.setAttribute('stroke-width', '3.5')
  mark.setAttribute('stroke-linecap', 'round')
  mark.setAttribute('fill', 'none')
  Object.assign(mark.style, {
    flex: 'none',
    borderRadius: '29%',
    background: dark ? '#d8f6a2' : '#103f36',
    color: dark ? '#103f36' : '#d8f6a2',
    boxShadow: dark
      ? '0 8px 24px -8px rgba(216, 246, 162, 0.4)'
      : '0 8px 24px -8px rgba(16, 63, 54, 0.28)',
  })
  for (const d of MARK_PATHS) {
    const path = svgEl('path')
    path.setAttribute('d', d)
    mark.append(path)
  }

  const wordmark = el('span', {}, ['Реплика'])
  const brand = el(
    'div',
    {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '12px',
      fontSize: '24px',
      fontWeight: '720',
      lineHeight: '1.1',
      letterSpacing: '-0.045em',
    },
    [mark, wordmark],
  )

  const indicator = el('div', {
    height: '100%',
    borderRadius: '999px',
    background: dark ? '#d8f6a2' : '#103f36',
  })
  indicator.className = 'les-loading-indicator'

  const track = el(
    'div',
    {
      width: '148px',
      height: '3px',
      borderRadius: '999px',
      overflow: 'hidden',
      background: dark ? 'rgba(216, 246, 162, 0.18)' : 'rgba(16, 63, 54, 0.12)',
    },
    [indicator],
  )
  track.className = 'les-loading-track'
  track.setAttribute('aria-hidden', 'true')

  const status = el(
    'p',
    {
      margin: '0',
      fontSize: '13.5px',
      lineHeight: '1.4',
      fontWeight: '500',
      color: dark ? 'rgba(211, 226, 220, 0.82)' : '#526961',
    },
    [dark ? 'Открываем Реплику…' : 'Загрузка рабочего пространства…'],
  )
  status.setAttribute('role', 'status')

  const card = el(
    'div',
    {
      display: 'grid',
      justifyItems: 'center',
      gap: '18px',
      textAlign: 'center',
    },
    [brand, track, status],
  )
  card.className = 'les-loading-card'

  const style = el('style', {}, [`
    @keyframes les-slide {
      from { transform: translateX(0); }
      to { transform: translateX(100px); }
    }
    .les-loading-indicator {
      width: 48px;
      animation: les-slide 1.1s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
    }
    @media (prefers-reduced-motion: reduce) {
      .les-loading-indicator {
        animation: none;
        transform: none;
        width: 100%;
        opacity: 0.72;
      }
    }
  `])

  return el(
    'div',
    {
      position: 'fixed',
      inset: '0',
      zIndex: '10',
      display: 'grid',
      placeItems: 'center',
      padding: '24px',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      background: dark ? DARK_BACKDROP : SHELL_BACKGROUND,
      color: dark ? '#ffffff' : '#172e29',
    },
    [style, card],
  )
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
  return el('div', { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px 16px', boxSizing: 'border-box', background: SHELL_BACKGROUND, color: PINE }, [card])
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
  host.cancel?.()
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

class StageTimeout extends Error {}

async function bounded<T>(host: Host, stage: string, operation: Promise<T>): Promise<T> {
  let timer: number | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new StageTimeout(`Истекло время ожидания: ${stage}.`)), 10000)
    host.cancel = () => reject(new Error('Host unmounted'))
  })
  try {
    return await Promise.race([operation, deadline])
  } finally {
    window.clearTimeout(timer)
    host.cancel = undefined
  }
}

async function load(host: Host, retry = 0) {
  if (active !== host) return
  const dark = isGuestDarkBackdrop()
  host.frame.style.background = dark ? DARK_BACKDROP : SHELL_BACKGROUND
  host.frame.style.color = dark ? '#ffffff' : PINE
  const loading = loadingView(dark)
  const outlet = document.createElement('div')
  host.frame.replaceChildren(loading)
  const system = window.System
  let intakeUrl: string | undefined
  let message = 'Не удалось загрузить рабочее пространство.'
  let hint = 'Проверьте подключение к интернету и попробуйте ещё раз.'

  try {
    if (!system) throw new Error('SystemJS unavailable')
    const config = await bounded(host, 'настройки Fire', system.import<FireSettings>(FIRE_SETTINGS_URL).catch(() => undefined))
    if (active !== host) return

    const settings = resolveLesSettings(config)
    warmApiConnection(loading, settings.hosted.apiBaseUrl)
    // BroJS caches develop for 30 days. Bust develop once per page load while keeping pinned versions intact.
    intakeUrl = isDevelopModuleUrl(settings.intakeUrl, 'intake')
      ? `${settings.intakeUrl}?build=${DEVELOP_SESSION_BUILD}`
      : settings.intakeUrl
    // A pending SystemJS record can survive delete(). Keep the configured
    // release path but isolate a timed-out attempt from its successor.
    if (retry) {
      const fresh = new URL(intakeUrl)
      fresh.searchParams.set('retry', `${DEVELOP_SESSION_BUILD}.${retry}`)
      intakeUrl = fresh.href
    }
    const intake = await bounded(host, 'загрузка Intake', system.import<Partial<HostedIntake>>(intakeUrl))
    if (active !== host) return
    if (typeof intake?.mountHosted !== 'function' || typeof intake?.unmount !== 'function') {
      message = 'Текущая версия рабочего пространства несовместима с этой страницей.'
      hint = 'Попробуйте обновить страницу немного позже.'
      throw new Error('Hosted intake exports unavailable')
    }

    const hosted: HostedIntake = { mountHosted: intake.mountHosted, unmount: intake.unmount }
    host.intake = hosted
    host.frame.append(outlet)
    const mounting = hosted.mountHosted(outlet, settings.hosted)
    await bounded(host, 'запуск Intake', Promise.resolve(mounting).finally(() => {
      // unmount is module-wide. A retry may own the very same singleton.
      if (host.intake !== hosted && active?.intake?.unmount !== hosted.unmount) {
        unmountQuietly(hosted)
      }
    }))
    if (active === host) {
      loading.remove()
      host.frame.style.background = ''
      host.frame.style.color = ''
    }
  } catch (error) {
    if (active !== host) return
    releaseIntake(host)
    const timedOut = error instanceof StageTimeout
    if (timedOut) message = error.message
    try {
      if (intakeUrl || timedOut) system?.delete?.(intakeUrl ?? FIRE_SETTINGS_URL)
    } catch {
      // A loader failure must not hide the retry action.
    }
    const nextRetry = timedOut && intakeUrl ? retry + 1 : retry
    host.frame.style.background = SHELL_BACKGROUND
    host.frame.style.color = PINE
    host.frame.replaceChildren(errorView(message, hint, () => void load(host, nextRetry)))
  }
}
