import { readActiveVersions, RegistryError } from '../model/activeApps'
import { isGuestDarkBackdrop } from '../model/routeBackdrop'
import { resolveLesSettings } from '../model/settingsReader'
import { replaceChildren } from '../ui/domBuilder'
import { createErrorView } from '../ui/errorView'
import { createLoadingView } from '../ui/loadingView'
import { applyFrameBackdrop, clearFrameBackdrop } from '../ui/theme'
import {
  buildIntakeUrl,
  releaseIntake,
  unmountQuietly,
  type HostLifecycle,
  type HostState,
  type HostedIntake,
  type LoaderConfig,
} from './intakeLifecycle'
import {
  StageTimeout,
  evictSystemModule,
  importFireSettings,
  runWithTimeout,
  warmApiConnection,
  type StageRunner,
} from './systemRuntime'

export { releaseIntake, type HostLifecycle, type HostState, type HostedIntake, type LoaderConfig }

export async function loadHostedIntake(
  host: HostState,
  lifecycle: HostLifecycle,
  config: LoaderConfig,
  retry = 0,
): Promise<void> {
  if (!lifecycle.isActive(host)) return
  const dark = isGuestDarkBackdrop()
  applyFrameBackdrop(host.frame, dark)
  const loading = createLoadingView(dark)
  const outlet = document.createElement('div')
  replaceChildren(host.frame, loading)
  const system = window.System
  const run: StageRunner = (stage, op) =>
    runWithTimeout(stage, config.timeoutMs, op, cancel => { host.cancel = cancel })
  let intakeUrl: string | undefined
  let message = 'Не удалось загрузить рабочее пространство.'
  let hint = 'Проверьте подключение к интернету и попробуйте ещё раз.'

  try {
    if (!system) throw new Error('SystemJS unavailable')
    const fireConfig = await importFireSettings(system, config.settingsUrl, run)
    if (!lifecycle.isActive(host)) return

    const settings = resolveLesSettings(fireConfig, readActiveVersions(document))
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
      clearFrameBackdrop(host.frame)
    }
  } catch (error) {
    if (!lifecycle.isActive(host)) return
    releaseIntake(host)
    const timedOut = error instanceof StageTimeout
    if (error instanceof RegistryError) {
      message = 'Не удалось определить активные версии приложений в BroJS.'
      hint = 'Обновите страницу. Если ошибка повторится, проверьте настройки приложений на стенде.'
    }
    if (timedOut) message = error.message
    if (intakeUrl || timedOut) evictSystemModule(system, intakeUrl ?? config.settingsUrl)
    const nextRetry = timedOut && intakeUrl ? retry + 1 : retry
    applyFrameBackdrop(host.frame, false)
    replaceChildren(host.frame, createErrorView(message, hint, () => void loadHostedIntake(host, lifecycle, config, nextRetry)))
  }
}
