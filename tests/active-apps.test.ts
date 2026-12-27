/** @jest-environment jsdom */
import { readActiveVersions, RegistryError } from '../src/model/activeApps'

const versions = { intake: '1.7.6', board: '1.5.5', protocol: '1.7.4', followup: '1.6.4' }
const apps = Object.fromEntries(Object.entries(versions).map(([app, version]) => {
  const name = 'meetings-' + app
  return [name, { name, version }]
}))
function inline(text: string) {
  document.head.insertAdjacentHTML('beforeend', '<script>' + text + '</script>')
  return document.head.lastElementChild!
}
const bootstrap = (registry: unknown) =>
  '  fireapp({\r\n  apps: ' + JSON.stringify(registry, null, 2) + ',\n navigations: {}, config: {} })'
afterEach(() => document.head.replaceChildren())

test('uses the four matching app records and picks up both upgrades and rollbacks', () => {
  inline('const apps = {}')
  const script = inline(bootstrap({ other: { version: '../bad' }, ...apps }))
  expect(readActiveVersions(document)).toEqual(versions)
  for (const version of ['1.5.6', '1.5.4', 'develop']) {
    const next = { ...apps, 'meetings-board': { name: 'meetings-board', version } }
    script.textContent = 'window.fireReady = fireapp(' + JSON.stringify({ apps: next, navigations: {} }) + ')'
    expect(readActiveVersions(document)).toEqual({ ...versions, board: version })
  }
})

test.each([null, {}, { name: 'meetings-board', version: '1' },
  ...['', ' 1', 'foo/bar', '1..2', '1?x', '1#x', 42].map(version => ({ name: 'meetings-intake', version })),
])('rejects invalid intake %j without a partial result', record => {
  inline(bootstrap({ ...apps, 'meetings-intake': record }))
  expect(() => readActiveVersions(document)).toThrow(RegistryError)
})

test.each(['fireapp({apps: getRegistry(), navigations: {}})', 'fireapp({apps: {invalid}, navigations: {}})',
  'fireapp({apps: null, navigations: {}})', 'fireapp({apps: []})'])('invalid registry %s', script => {
  inline(script)
  expect(() => readActiveVersions(document)).toThrow(RegistryError)
})

test('only non-BroJS pages may omit the registry', () => {
  expect(readActiveVersions(document)).toBeUndefined()
  expect(() => readActiveVersions(document, 'ift-1.brojs.ru')).toThrow(RegistryError)
})
