import {
  assignAppConfig,
  booleanFeature,
  cdnBase,
  cleanVersion,
  firstValid,
  nonEmptyText,
  positiveInt,
  safeApi,
  safeProvider,
  safeTimezone,
  type DefaultProvider,
} from './settings/parsers'

const NAMESPACES = ['les', 'Les'] as const
const CHILD_APPS = ['protocol', 'board', 'followup'] as const
const DEVELOP_MODULE_PATH = /^\/meetings-(intake|protocol|board|followup)\/develop\/index\.js$/
const FEATURE_KEYS = ['agenda', 'followup', 'demoSeed', 'aiParse', 'monetization', 'trackerCopy', 'landing', 'auth'] as const
const PRODUCT_FEATURE_KEYS = new Set<FeatureKey>(['agenda', 'followup', 'aiParse', 'monetization', 'trackerCopy'])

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
  defaultProvider?: DefaultProvider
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

function cdnEntry(cdn: string, app: App, version: string): string {
  return `${cdn}/meetings-${app}/${version}/index.js`
}

export function isDevelopModuleUrl(value: string, app?: App): boolean {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.search || url.hash) return false
    const match = DEVELOP_MODULE_PATH.exec(url.pathname)
    return match !== null && (app === undefined || match[1] === app)
  } catch {
    return false
  }
}

export function resolveLesSettings(config?: FireSettings): { intakeUrl: string; hosted: HostedOptions } {
  const readConfig = (namespace: string, key: string) => config?.getConfigValue?.(`${namespace}.${key}`)
  const readFeature = (namespace: string, key: string) =>
    config?.getFeatureValue?.(namespace, key) ?? config?.getFeatures?.(namespace)?.[key]

  const cdn = cdnBase(config?.getConfigValue?.('baseUrl'))
  const apiBaseUrl = firstValid(NAMESPACES, namespace => safeApi(readConfig(namespace, 'api')))
  const resolveModule = (app: App): string => {
    const version = firstValid(NAMESPACES, namespace => cleanVersion(readConfig(namespace, `${app}Version`)))
    return cdnEntry(cdn, app, version ?? 'develop')
  }

  const intakeUrl = resolveModule('intake')
  const moduleUrls: NonNullable<HostedOptions['moduleUrls']> = {}
  const featureFlags: NonNullable<HostedOptions['featureFlags']> = {}
  for (const app of CHILD_APPS) {
    moduleUrls[app] = resolveModule(app)
  }
  const hasLesFeatureMap = NAMESPACES.some(namespace => {
    const map = config?.getFeatures?.(namespace)
    return Boolean(map && typeof map === 'object' && !Array.isArray(map))
  })
  for (const key of FEATURE_KEYS) {
    const flag = firstValid(NAMESPACES, namespace => booleanFeature(readFeature(namespace, key), key))
    if (flag !== undefined) featureFlags[key] = flag
    else if (hasLesFeatureMap && PRODUCT_FEATURE_KEYS.has(key)) featureFlags[key] = false
  }

  const appConfig: AppConfig = {}
  const setConfig = <K extends keyof AppConfig>(key: K, parse: (value: unknown) => AppConfig[K]) =>
    assignAppConfig(appConfig, key, NAMESPACES, readConfig, parse)
  setConfig('workspaceName', value => nonEmptyText(value, 80))
  setConfig('defaultTimezone', safeTimezone)
  setConfig('freeLimit', positiveInt)
  setConfig('teamLimit', positiveInt)
  setConfig('teamPrice', positiveInt)
  setConfig('upcomingDays', positiveInt)
  setConfig('defaultProvider', safeProvider)

  return { intakeUrl, hosted: { apiBaseUrl, moduleUrls, featureFlags, appConfig } }
}
