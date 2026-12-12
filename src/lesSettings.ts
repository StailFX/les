const CDN = 'https://static.brojs.ru'
const API_ORIGIN = 'https://replica.readmepls.ru'
const NAMESPACES = ['Les', 'les'] as const
const CHILD_APPS = ['protocol', 'board', 'followup'] as const
const FEATURE_KEYS = ['agenda', 'followup', 'demoSeed', 'aiParse', 'monetization', 'trackerCopy'] as const

type ChildApp = (typeof CHILD_APPS)[number]
type FeatureKey = (typeof FEATURE_KEYS)[number]
type App = 'intake' | ChildApp

export type HostedOptions = {
  apiBaseUrl?: string
  moduleUrls?: Partial<Record<ChildApp, string>>
  featureFlags?: Partial<Record<FeatureKey, boolean>>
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

function cdnEntry(app: App, version: string): string {
  return `${CDN}/meetings-${app}/${version}/index.js`
}

function moduleUrl(app: App, value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const url = value.trim()
  const cdnPrefix = `${CDN}/meetings-${app}/`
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

export function resolveLesSettings(config?: FireSettings): { intakeUrl: string; hosted: HostedOptions } {
  const readConfig = (namespace: string, key: string) => config?.getConfigValue?.(`${namespace}.${key}`)
  const readFeature = (namespace: string, key: string) =>
    config?.getFeatureValue?.(namespace, key) ?? config?.getFeatures?.(namespace)?.[key]

  const apiBaseUrl = firstValid(namespace => apiUrl(readConfig(namespace, 'api')))
  const intakeUrl = firstValid(namespace => moduleUrl('intake', readConfig(namespace, 'module.intake')))
  const moduleUrls: NonNullable<HostedOptions['moduleUrls']> = {}
  const featureFlags: NonNullable<HostedOptions['featureFlags']> = {}
  for (const app of CHILD_APPS) {
    const key = `${app}Version`
    const url = firstValid(namespace => {
      const version = safeVersion(featureValue(readFeature(namespace, key), key, undefined))
      return version ? cdnEntry(app, version) : moduleUrl(app, readConfig(namespace, `module.${app}`))
    })
    if (url !== undefined) moduleUrls[app] = url
  }
  for (const key of FEATURE_KEYS) {
    const flag = firstValid(namespace => booleanFeature(readFeature(namespace, key), key))
    if (flag !== undefined) featureFlags[key] = flag
  }

  return {
    intakeUrl: intakeUrl ?? cdnEntry('intake', 'develop'),
    hosted: { apiBaseUrl, moduleUrls, featureFlags },
  }
}
