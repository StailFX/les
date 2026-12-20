const DEFAULT_CDN = 'https://static.brojs.ru'
const API_ORIGIN = 'https://replica.readmepls.ru'
const NAMESPACES = ['les', 'Les'] as const
const CHILD_APPS = ['protocol', 'board', 'followup'] as const
const FEATURE_KEYS = [
  'agenda',
  'followup',
  'demoSeed',
  'aiParse',
  'monetization',
  'trackerCopy',
  'landing',
  'auth',
] as const
const PRODUCT_FEATURE_KEYS = new Set<FeatureKey>(['agenda', 'followup', 'aiParse', 'monetization', 'trackerCopy'])
const PROVIDERS = ['gigachat', 'deterministic'] as const

type ChildApp = (typeof CHILD_APPS)[number]
type FeatureKey = (typeof FEATURE_KEYS)[number]
type App = 'intake' | ChildApp

export type AppConfig = {
  workspaceName?: string
  defaultTimezone?: string
  freeLimit?: number
  teamLimit?: number
  teamPrice?: number
  upcomingDays?: number
  defaultProvider?: (typeof PROVIDERS)[number]
}

export type HostedOptions = {
  apiBaseUrl?: string
  moduleUrls?: Partial<Record<ChildApp, string>>
  featureFlags?: Partial<Record<FeatureKey, boolean>>
  appConfig?: AppConfig
}

export type FireSettings = {
  getConfigValue?: (key: string) => unknown
  getFeatureValue?: (app: string, key: string) => unknown
  getFeatures?: (app: string) => Record<string, unknown> | undefined
}

function firstValid<T>(read: (namespace: string) => T | undefined): T | undefined {
  for (const namespace of NAMESPACES) {
    const value = read(namespace)
    if (value !== undefined) return value
  }
}

function safeVersion(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() !== value || value.includes('..')) return
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)) return value
}

function cdnBase(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_CDN
  const raw = value.trim().replace(/\/+$/, '')
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return DEFAULT_CDN
    if (url.port || url.pathname !== '/' || `${url.origin}` !== raw) return DEFAULT_CDN
    return url.origin
  } catch {
    return DEFAULT_CDN
  }
}

function cdnEntry(cdn: string, app: App, version: string): string {
  return `${cdn}/meetings-${app}/${version}/index.js`
}

export function isDevelopModuleUrl(value: string, app: App): boolean {
  return value === cdnEntry(DEFAULT_CDN, app, 'develop')
}

function moduleUrl(cdn: string, app: App, value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const url = value.trim()
  const cdnPrefix = `${cdn}/meetings-${app}/`
  if (url.startsWith(cdnPrefix)) {
    const [version, entry, extra] = url.slice(cdnPrefix.length).split('/')
    if (safeVersion(version) && entry === 'index.js' && extra === undefined) return url
  }

  const localPrefix = `/modules/${app}/`
  if (app !== 'intake' && url.startsWith(localPrefix)) {
    const path = url.slice(localPrefix.length)
    const [version, entry, extra] = path.split('/')
    if (path === 'index.js' || (safeVersion(version) && entry === 'index.js' && extra === undefined)) return url
  }
}

function apiUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const url = value.trim()
  if (url === API_ORIGIN || url === '/') return url
  const origin = url.startsWith(`${API_ORIGIN}/`) ? API_ORIGIN : ''
  const path = url.slice(origin.length)
  if (path === '/') return origin
  if (!/^\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*\/?$/.test(path)) return
  if (path.split('/').some(segment => segment === '.' || segment === '..')) return
  return origin + path.replace(/\/$/, '')
}

function featureValue(value: unknown, key: string, disabled: unknown): unknown {
  if (!value || typeof value !== 'object') return value
  const feature = value as { on?: unknown; key?: unknown; value?: unknown }
  if (feature.key !== key) return
  if (feature.on === false) return disabled
  if (feature.on === true) return feature.value
}

function booleanFeature(value: unknown, key: string): boolean | undefined {
  const raw = featureValue(value, key, false)
  if (typeof raw === 'boolean') return raw
  if (raw === 1 || raw === 0) return raw === 1
  if (typeof raw !== 'string') return
  const normalized = raw.trim().toLowerCase()
  if (['true', '1', 'on', 'yes'].includes(normalized)) return true
  if (['false', '0', 'off', 'no'].includes(normalized)) return false
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return
  const result = value.trim()
  if (result && result.length <= max && !/[\u0000-\u001f\u007f<>]/.test(result)) return result
}

function timezone(value: unknown): string | undefined {
  const zone = text(value, 64)
  if (!zone || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(zone)) return
  try {
    new Intl.DateTimeFormat('ru', { timeZone: zone })
    return zone
  } catch {
    return
  }
}

function positiveInt(value: unknown): number | undefined {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) return
  return Number(raw)
}

function provider(value: unknown): AppConfig['defaultProvider'] {
  if (typeof value !== 'string') return
  const normalized = value.trim().toLowerCase()
  return PROVIDERS.find(item => item === normalized)
}

const APP_CONFIG_READERS: { [K in keyof AppConfig]-?: (value: unknown) => AppConfig[K] } = {
  workspaceName: value => text(value, 80),
  defaultTimezone: timezone,
  freeLimit: positiveInt,
  teamLimit: positiveInt,
  teamPrice: positiveInt,
  upcomingDays: positiveInt,
  defaultProvider: provider,
}

export function resolveLesSettings(config?: FireSettings): { intakeUrl: string; hosted: HostedOptions } {
  const readConfig = (namespace: string, key: string) => config?.getConfigValue?.(`${namespace}.${key}`)
  const readFeature = (namespace: string, key: string) =>
    config?.getFeatureValue?.(namespace, key) ?? config?.getFeatures?.(namespace)?.[key]

  const cdn = cdnBase(config?.getConfigValue?.('baseUrl'))
  const apiBaseUrl = firstValid(namespace => apiUrl(readConfig(namespace, 'api')))
  // A pinned feature version is authoritative across both supported Fire
  // namespaces.  Configured module paths are used only when no version is
  // pinned, and every hosted app receives a deterministic develop fallback.
  const resolveModule = (app: App, versionKey: string, configKey: string): string => {
    for (const namespace of NAMESPACES) {
      const version = safeVersion(featureValue(readFeature(namespace, versionKey), versionKey, undefined))
      if (version) return cdnEntry(cdn, app, version)
    }
    for (const namespace of NAMESPACES) {
      const url = moduleUrl(cdn, app, readConfig(namespace, configKey))
      if (url !== undefined) return url
    }
    return cdnEntry(cdn, app, 'develop')
  }

  const intakeUrl = resolveModule('intake', 'intakeVersion', 'module.intake')
  const moduleUrls: NonNullable<HostedOptions['moduleUrls']> = {}
  const featureFlags: NonNullable<HostedOptions['featureFlags']> = {}
  for (const app of CHILD_APPS) {
    const key = `${app}Version`
    moduleUrls[app] = resolveModule(app, key, `module.${app}`)
  }
  const hasLesFeatureMap = NAMESPACES.some(namespace => {
    const map = config?.getFeatures?.(namespace)
    return Boolean(map && typeof map === 'object' && !Array.isArray(map))
  })
  for (const key of FEATURE_KEYS) {
    const flag = firstValid(namespace => booleanFeature(readFeature(namespace, key), key))
    if (flag !== undefined) featureFlags[key] = flag
    else if (hasLesFeatureMap && PRODUCT_FEATURE_KEYS.has(key)) featureFlags[key] = false
  }
  const appConfig: AppConfig = {}
  for (const key of Object.keys(APP_CONFIG_READERS) as (keyof AppConfig)[]) {
    const read = APP_CONFIG_READERS[key] as (value: unknown) => AppConfig[typeof key]
    const value = firstValid(namespace => read(readConfig(namespace, key)))
    if (value !== undefined) (appConfig as Record<string, unknown>)[key] = value
  }

  return {
    intakeUrl,
    hosted: { apiBaseUrl, moduleUrls, featureFlags, appConfig },
  }
}
