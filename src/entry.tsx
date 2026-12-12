import { resolveLesSettings, type FireSettings, type HostedOptions } from './lesSettings'

export const FIRE_SETTINGS_URL = 'https://brojs.ru/virtual-module.js'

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

const SHELL_BACKGROUND = '#f6f7f1'
const PINE = '#1f3d2b'
const LINE = '#dfe3d6'
const BAR = '#e6e9df'

type Style = Partial<Record<string, string>>

function el(tag: string, style: Style, children: (Node | string)[] = []) {
  const node = document.createElement(tag)
  Object.assign(node.style, style)
  node.append(...children)
  return node
}

function bar(width: string, height = '12px') {
  return el('span', { display: 'block', width, height, borderRadius: '6px', background: BAR })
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

function skeleton() {
  const card = (lines: string[]) =>
    el(
      'div',
      { background: '#fff', border: `1px solid ${LINE}`, borderRadius: '14px', padding: '20px', display: 'grid', gap: '12px', minHeight: '132px', boxSizing: 'border-box' },
      lines.map(width => bar(width)),
    )
  return el('div', { minHeight: '100vh', boxSizing: 'border-box' }, [
    el('div', { height: '64px', display: 'flex', alignItems: 'center', gap: '16px', padding: '0 24px', borderBottom: `1px solid ${LINE}`, boxSizing: 'border-box' }, [
      el('span', { width: '28px', height: '28px', borderRadius: '8px', background: PINE, opacity: '0.85' }),
      bar('120px', '14px'),
      el('span', { flex: '1' }),
      bar('72px'),
      bar('72px'),
      bar('72px'),
    ]),
    el('div', { maxWidth: '1120px', margin: '0 auto', padding: '32px 24px', display: 'grid', gap: '16px', boxSizing: 'border-box' }, [
      bar('240px', '24px'),
      card(['60%', '90%', '75%']),
      card(['45%', '80%', '65%']),
      card(['55%', '70%', '85%']),
    ]),
  ])
}

function loadingView() {
  const status = el('p', { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', margin: '0' }, [
    'Загрузка рабочего пространства…',
  ])
  status.setAttribute('role', 'status')
  const view = el('div', { position: 'relative' }, [status, skeleton()])
  view.setAttribute('aria-busy', 'true')
  return view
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
    // BroJS caches develop for 30 days. Keep pinned versions and other CDNs intact.
    intakeUrl = settings.intakeUrl === 'https://static.brojs.ru/meetings-intake/develop/index.js'
      ? settings.intakeUrl + '?build=20261212.4'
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
    // Skeleton stays visible on top of the outlet until intake has painted.
    Object.assign(loading.style, { position: 'absolute', inset: '0', zIndex: '1', background: SHELL_BACKGROUND })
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
