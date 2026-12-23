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
