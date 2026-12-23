import { PROVIDERS, type DefaultProvider } from './settingsTypes'

const DEFAULT_CDN = 'https://static.brojs.ru'
const API_ORIGIN = 'https://replica.readmepls.ru'

export function parseVersion(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() !== value || value.includes('..')) return
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)) return value
}

export function parseCdnOrigin(value: unknown): string {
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

export function parseApiBaseUrl(value: unknown): string | undefined {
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

function unwrapFeatureValue(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object') return value
  const feature = value as { on?: unknown; key?: unknown; value?: unknown }
  if (feature.key !== undefined && feature.key !== key) return
  if (feature.on === false) return false
  if (feature.on === true) {
    return feature.value === undefined || feature.value === null || feature.value === '' ? true : feature.value
  }
}

export function parseBooleanFeature(value: unknown, key: string): boolean | undefined {
  const raw = unwrapFeatureValue(value, key)
  if (typeof raw === 'boolean') return raw
  if (raw === 1 || raw === 0) return raw === 1
  if (typeof raw !== 'string') return
  const normalized = raw.trim().toLowerCase()
  if (['true', '1', 'on', 'yes'].includes(normalized)) return true
  if (['false', '0', 'off', 'no'].includes(normalized)) return false
}

export function parseSafeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return
  const result = value.trim()
  if (result && result.length <= maxLength && !/[\u0000-\u001f\u007f<>]/.test(result)) return result
}

export function parseTimezone(value: unknown): string | undefined {
  const zone = parseSafeText(value, 64)
  if (!zone || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(zone)) return
  try {
    new Intl.DateTimeFormat('ru', { timeZone: zone })
    return zone
  } catch {
    return
  }
}

export function parsePositiveInt(value: unknown): number | undefined {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) return
  return Number(raw)
}

export function parseProvider(value: unknown): DefaultProvider | undefined {
  if (typeof value !== 'string') return
  const normalized = value.trim().toLowerCase()
  return PROVIDERS.find(item => item === normalized)
}
