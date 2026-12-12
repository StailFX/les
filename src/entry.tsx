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

function createFrame() {
  return document.createElement('div')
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

function releaseIntake(host: Host) {
  const intake = host.intake
  host.intake = undefined
  try {
    intake?.unmount()
  } catch {
    // The host can still discard the failed module's outlet.
  }
}

async function load(host: Host) {
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  status.textContent = 'Загрузка рабочего пространства…'
  const outlet = document.createElement('div')
  host.frame.replaceChildren(status, outlet)
  const system = window.System
  let intakeUrl: string | undefined
  let message = 'Не удалось загрузить рабочее пространство.'

  try {
    if (!system) throw new Error('SystemJS unavailable')
    const config = await system.import<FireSettings>(FIRE_SETTINGS_URL).catch(() => undefined)
    if (active !== host) return

    const settings = resolveLesSettings(config)
    intakeUrl = settings.intakeUrl
    const intake = await system.import<Partial<HostedIntake>>(intakeUrl)
    if (active !== host) return
    if (typeof intake?.mountHosted !== 'function' || typeof intake?.unmount !== 'function') {
      message = 'Текущая версия рабочего пространства несовместима с Les.'
      throw new Error('Hosted intake exports unavailable')
    }

    host.intake = { mountHosted: intake.mountHosted, unmount: intake.unmount }
    await host.intake.mountHosted(outlet, settings.hosted)
    if (active === host) status.remove()
  } catch {
    if (active !== host) return
    releaseIntake(host)
    if (intakeUrl) system?.delete?.(intakeUrl)

    status.setAttribute('role', 'alert')
    status.textContent = message
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.textContent = 'Повторить загрузку'
    retry.addEventListener('click', () => void load(host), { once: true })
    host.frame.replaceChildren(status, retry)
  }
}
