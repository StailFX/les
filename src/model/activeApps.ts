import { parseVersion } from './settingsParsers'
import { CHILD_APPS, type ModuleApp } from './settingsTypes'

export type ActiveVersions = Record<ModuleApp, string>
export class RegistryError extends Error {}

// Fire 1.8.4 leaves apps out of virtual-module.js. Read only the JSON value
// in the page bootstrap, never execute the script or fetch a second snapshot.
const FIRE_START = /^\s*(?:window\.fireReady\s*=\s*)?fireapp\s*\(\s*\{/
const APPS_JSON = /^\s*(?:"apps"|apps)\s*:\s*(\{[\s\S]*?\})\s*,\s*(?:"navigations"|navigations)\s*:/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseRegistry(input: string): ActiveVersions {
  const match = APPS_JSON.exec(input)
  if (!match) throw new RegistryError()
  let registry: unknown
  try {
    registry = JSON.parse(match[1])
  } catch {
    throw new RegistryError()
  }
  if (!isRecord(registry)) throw new RegistryError()
  const versions = {} as ActiveVersions
  for (const app of ['intake', ...CHILD_APPS] as const) {
    const name = 'meetings-' + app
    const entry = registry[name]
    if (!isRecord(entry) || entry.name !== name) throw new RegistryError()
    const version = parseVersion(entry.version)
    if (!version) throw new RegistryError()
    versions[app] = version
  }
  return versions
}

export function readActiveVersions(doc: Document, hostname = doc.location.hostname): ActiveVersions | undefined {
  for (const script of Array.from(doc.scripts)) {
    if (script.hasAttribute('src')) continue
    const text = script.textContent ?? ''
    const start = FIRE_START.exec(text)
    if (start) return parseRegistry(text.slice(start[0].length))
  }
  if (/(^|\.)brojs\.ru$/i.test(hostname)) throw new RegistryError()
}
