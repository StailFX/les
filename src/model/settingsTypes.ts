export const PROVIDERS = ['gigachat', 'deterministic'] as const
export type DefaultProvider = (typeof PROVIDERS)[number]

export const CHILD_APPS = ['protocol', 'board', 'followup'] as const
export type ChildApp = (typeof CHILD_APPS)[number]
export type ModuleApp = 'intake' | ChildApp

export const FEATURE_KEYS = [
  'agenda',
  'followup',
  'demoSeed',
  'aiParse',
  'monetization',
  'trackerCopy',
  'landing',
  'auth',
] as const
export type FeatureKey = (typeof FEATURE_KEYS)[number]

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
