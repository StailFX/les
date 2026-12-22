import { DARK_BACKDROP, PINE, SHELL_BACKGROUND, isGuestDarkBackdrop } from './backdrop'
import { StageTimeout, clear, evictSystemModule, warmApiConnection, withTimeout, type SystemLoader } from './domHelpers'
import { isDevelopModuleUrl, resolveLesSettings, type FireSettings, type HostedOptions } from './lesSettings'
import { errorView, loadingView } from './views'

export type HostedIntake = { mountHosted(element: HTMLElement, options: HostedOptions): Promise<void>; unmount(): void }
export type Host = { frame: HTMLElement; intake?: HostedIntake; cancel?: () => void }
export type HostLifecycle = { isActive(host: Host): boolean; activeUnmount(): (() => void) | undefined }
export type LoaderConfig = { settingsUrl: string; developBuild: string; timeoutMs: number }
type StageRunner = <T>(stage: string, operation: Promise<T>) => Promise<T>

function unmountQuietly(intake: HostedIntake | undefined): void {
  try {
    intake?.unmount()
  } catch {
    // The host can still discard the failed module's outlet.
  }
}

export function releaseIntake(host: Host): void {
  const intake = host.intake
  host.intake = undefined
  unmountQuietly(intake)
}

function buildIntakeUrl(baseUrl: string, build: string, retry: number): string {
  // BroJS caches develop for 30 days. Bust develop once per page load while keeping pinned versions intact.
  const url = isDevelopModuleUrl(baseUrl, 'intake') ? `${baseUrl}?build=${build}` : baseUrl
  if (!retry) return url
  // A pending SystemJS record can survive delete(). Isolate a timed-out attempt from its successor.
  const fresh = new URL(url)
  fresh.searchParams.set('retry', `${build}.${retry}`)
  return fresh.href
}

async function importFireSettings(system: SystemLoader, settingsUrl: string, run: StageRunner): Promise<FireSettings | undefined> {
  let settled = false
  const request = system.import<FireSettings>(settingsUrl).catch(() => {
    if (!settled) evictSystemModule(system, settingsUrl)
    return undefined
  })
  return run('настройки Fire', request).finally(() => { settled = true })
}

export async function loadHosted(host: Host, lifecycle: HostLifecycle, config: LoaderConfig, retry = 0): Promise<void> {
  if (!lifecycle.isActive(host)) return
  const dark = isGuestDarkBackdrop()
  host.frame.style.background = dark ? DARK_BACKDROP : SHELL_BACKGROUND
  host.frame.style.color = dark ? '#ffffff' : PINE
  const loading = loadingView(dark)
  const outlet = document.createElement('div')
  clear(host.frame, loading)
  const system = window.System
  const run: StageRunner = (stage, op) => withTimeout(stage, config.timeoutMs, op, cancel => { host.cancel = cancel })
  let intakeUrl: string | undefined
  let message = 'Не удалось загрузить рабочее пространство.'
  let hint = 'Проверьте подключение к интернету и попробуйте ещё раз.'

  try {
    if (!system) throw new Error('SystemJS unavailable')
    const fireConfig = await importFireSettings(system, config.settingsUrl, run)
    if (!lifecycle.isActive(host)) return

    const settings = resolveLesSettings(fireConfig)
    warmApiConnection(settings.hosted.apiBaseUrl)
    intakeUrl = buildIntakeUrl(settings.intakeUrl, config.developBuild, retry)

    const intake = await run('загрузка Intake', system.import<Partial<HostedIntake>>(intakeUrl))
    if (!lifecycle.isActive(host)) return
    if (typeof intake?.mountHosted !== 'function' || typeof intake?.unmount !== 'function') {
      message = 'Текущая версия рабочего пространства несовместима с этой страницей.'
      hint = 'Попробуйте обновить страницу немного позже.'
      throw new Error('Hosted intake exports unavailable')
    }

    const hosted: HostedIntake = { mountHosted: intake.mountHosted, unmount: intake.unmount }
    host.intake = hosted
    host.frame.append(outlet)
    const mounting = Promise.resolve(hosted.mountHosted(outlet, settings.hosted)).finally(() => {
      // unmount is module-wide. A retry may own the very same singleton.
      if (host.intake !== hosted && lifecycle.activeUnmount() !== hosted.unmount) unmountQuietly(hosted)
    })
    await run('запуск Intake', mounting)
    if (lifecycle.isActive(host)) {
      loading.remove()
      host.frame.style.background = ''
      host.frame.style.color = ''
    }
  } catch (error) {
    if (!lifecycle.isActive(host)) return
    releaseIntake(host)
    const timedOut = error instanceof StageTimeout
    if (timedOut) message = error.message
    if (intakeUrl || timedOut) evictSystemModule(system, intakeUrl ?? config.settingsUrl)
    const nextRetry = timedOut && intakeUrl ? retry + 1 : retry
    host.frame.style.background = SHELL_BACKGROUND
    host.frame.style.color = PINE
    clear(host.frame, errorView(message, hint, () => void loadHosted(host, lifecycle, config, nextRetry)))
  }
}
