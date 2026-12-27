import type { ActiveVersions } from './activeApps'
import {
  parseApiBaseUrl,
  parseBooleanFeature,
  parseCdnOrigin,
  parsePositiveInt,
  parseProvider,
  parseSafeText,
  parseTimezone,
  parseVersion,
} from './settingsParsers'
import {
  CHILD_APPS,
  FEATURE_KEYS,
  type AppConfig,
  type FeatureKey,
  type FireSettings,
  type HostedOptions,
  type ModuleApp,
} from './settingsTypes'

const NAMESPACES = ['les', 'Les'] as const
const DEVELOP_MODULE_PATH = /^\/meetings-(intake|protocol|board|followup)\/develop\/index\.js$/
const PRODUCT_FEATURE_KEYS = new Set<FeatureKey>(['agenda', 'followup', 'aiParse', 'monetization', 'trackerCopy'])

function pickFirstValid<T>(read: (namespace: string) => T | undefined): T | undefined {
  for (const namespace of NAMESPACES) {
    const value = read(namespace)
    if (value !== undefined) return value
  }
}

function buildModuleEntryUrl(cdn: string, app: ModuleApp, version: string): string {
  return `${cdn}/meetings-${app}/${version}/index.js`
}

export function isDevelopModuleUrl(value: string, app?: ModuleApp): boolean {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.search || url.hash) return false
    const match = DEVELOP_MODULE_PATH.exec(url.pathname)
    return match !== null && (app === undefined || match[1] === app)
  } catch {
    return false
  }
}

export function resolveLesSettings(config?: FireSettings, active?: ActiveVersions): { intakeUrl: string; hosted: HostedOptions } {
  const readConfig = (namespace: string, key: string) => config?.getConfigValue?.(`${namespace}.${key}`)
  const readFeature = (namespace: string, key: string) =>
    config?.getFeatureValue?.(namespace, key) ?? config?.getFeatures?.(namespace)?.[key]

  const cdn = parseCdnOrigin(config?.getConfigValue?.('baseUrl'))
  const apiBaseUrl = pickFirstValid(namespace => parseApiBaseUrl(readConfig(namespace, 'api')))
  const resolveModuleUrl = (app: ModuleApp): string => {
    const version = active?.[app] ?? pickFirstValid(namespace => parseVersion(readConfig(namespace, `${app}Version`)))
    return buildModuleEntryUrl(cdn, app, version ?? 'develop')
  }

  const intakeUrl = resolveModuleUrl('intake')
  const moduleUrls: NonNullable<HostedOptions['moduleUrls']> = {}
  for (const app of CHILD_APPS) moduleUrls[app] = resolveModuleUrl(app)

  const hasLesFeatureMap = NAMESPACES.some(namespace => {
    const map = config?.getFeatures?.(namespace)
    return Boolean(map && typeof map === 'object' && !Array.isArray(map))
  })
  const featureFlags: NonNullable<HostedOptions['featureFlags']> = {}
  for (const key of FEATURE_KEYS) {
    const flag = pickFirstValid(namespace => parseBooleanFeature(readFeature(namespace, key), key))
    if (flag !== undefined) featureFlags[key] = flag
    else if (hasLesFeatureMap && PRODUCT_FEATURE_KEYS.has(key)) featureFlags[key] = false
  }

  const appConfig: AppConfig = {}
  const assign = <K extends keyof AppConfig>(key: K, parse: (value: unknown) => AppConfig[K]) => {
    const parsed = pickFirstValid(namespace => parse(readConfig(namespace, key)))
    if (parsed !== undefined) appConfig[key] = parsed
  }
  assign('workspaceName', value => parseSafeText(value, 80))
  assign('defaultTimezone', parseTimezone)
  assign('freeLimit', parsePositiveInt)
  assign('teamLimit', parsePositiveInt)
  assign('teamPrice', parsePositiveInt)
  assign('upcomingDays', parsePositiveInt)
  assign('defaultProvider', parseProvider)

  return { intakeUrl, hosted: { apiBaseUrl, moduleUrls, featureFlags, appConfig } }
}
