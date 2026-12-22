const DEFAULT_CDN = 'https://static.brojs.ru'
const API_ORIGIN = 'https://replica.readmepls.ru'

export const PROVIDERS = ['gigachat', 'deterministic'] as const
export type DefaultProvider = (typeof PROVIDERS)[number]

export function firstValid<T>(namespaces: readonly string[], read: (namespace: string) => T | undefined): T | undefined {
  for (const namespace of namespaces) {
    const value = read(namespace)
    if (value !== undefined) return value
  }
}

export function cleanVersion(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() !== value || value.includes('..')) return
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)) return value
}

export function cdnBase(value: unknown): string {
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

export function safeApi(value: unknown): string | undefined {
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

export function featureValue(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object') return value
  const feature = value as { on?: unknown; key?: unknown; value?: unknown }
  if (feature.key !== undefined && feature.key !== key) return
  if (feature.on === false) return false
  if (feature.on === true) {
    return feature.value === undefined || feature.value === null || feature.value === '' ? true : feature.value
  }
}

export function booleanFeature(value: unknown, key: string): boolean | undefined {
  const raw = featureValue(value, key)
  if (typeof raw === 'boolean') return raw
  if (raw === 1 || raw === 0) return raw === 1
  if (typeof raw !== 'string') return
  const normalized = raw.trim().toLowerCase()
  if (['true', '1', 'on', 'yes'].includes(normalized)) return true
  if (['false', '0', 'off', 'no'].includes(normalized)) return false
}

export function nonEmptyText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return
  const result = value.trim()
  if (result && result.length <= max && !/[\u0000-\u001f\u007f<>]/.test(result)) return result
}

export function safeTimezone(value: unknown): string | undefined {
  const zone = nonEmptyText(value, 64)
  if (!zone || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(zone)) return
  try {
    new Intl.DateTimeFormat('ru', { timeZone: zone })
    return zone
  } catch {
    return
  }
}

export function positiveInt(value: unknown): number | undefined {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) return
  return Number(raw)
}

export function safeProvider(value: unknown): DefaultProvider | undefined {
  if (typeof value !== 'string') return
  const normalized = value.trim().toLowerCase()
  return PROVIDERS.find(item => item === normalized)
}

export function assignAppConfig<T extends object, K extends keyof T & string>(
  target: T,
  key: K,
  namespaces: readonly string[],
  readConfig: (namespace: string, key: string) => unknown,
  parse: (value: unknown) => T[K] | undefined,
): void {
  const value = firstValid(namespaces, namespace => parse(readConfig(namespace, key)))
  if (value !== undefined) target[key] = value
}
