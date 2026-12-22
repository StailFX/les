export const SHELL_BACKGROUND = '#f4f6f0'
export const DARK_BACKDROP =
  'radial-gradient(ellipse at 86% 28%, #1d5a48 0%, transparent 48%), ' +
  'radial-gradient(ellipse at 12% 105%, #185044 0%, transparent 47%), ' +
  'linear-gradient(118deg, #082b25 20%, #092e27 68%, #08231f)'
export const PINE = '#103f36'
export const LINE = '#dfe3d6'

const SESSION_TOKEN_KEY = 'replica.session.token.v1'
const HOST_PREFIX_RE = /^\/(?:les|Les|meetings-intake)(?=\/|$)/
const GUEST_ROUTES = new Set(['', '/', '/login', '/register'])
const GUEST_PATTERNS = [/^\/invite\/[^/]+\/?$/, /^\/reset-password\/[^/]+\/?$/]

function readLocation(): Location | undefined {
  try {
    return typeof window !== 'undefined' ? window.location : undefined
  } catch {
    return undefined
  }
}

export function isSandboxQuery(search: string): boolean {
  if (!search) return false
  const sandbox = new URLSearchParams(search).get('sandbox')
  return sandbox === '1' || sandbox === 'true'
}

function hasSessionToken(): boolean {
  try {
    const storage =
      typeof window !== 'undefined' && window.sessionStorage
        ? window.sessionStorage
        : typeof sessionStorage !== 'undefined'
          ? sessionStorage
          : undefined
    return Boolean(storage?.getItem(SESSION_TOKEN_KEY))
  } catch {
    return false
  }
}

export function extractRoutePath(loc: Location | undefined): string {
  const hash = loc?.hash ?? ''
  if (hash.startsWith('#/')) return hash.slice(1).split('?')[0]
  return (loc?.pathname || '/').replace(HOST_PREFIX_RE, '') || '/'
}

export function isGuestDarkBackdrop(): boolean {
  const loc = readLocation()
  if (isSandboxQuery(loc?.search ?? '')) return false
  if (hasSessionToken()) return false
  const path = extractRoutePath(loc)
  return GUEST_ROUTES.has(path) || GUEST_PATTERNS.some(pattern => pattern.test(path))
}
