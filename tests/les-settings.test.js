const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const ts = require('typescript')
const fixture = require('../.tasks/fixtures/fire-settings.json')

const source = readFileSync(resolve(__dirname, '../src/lesSettings.ts'), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } })
const moduleUnderTest = { exports: {} }
new Function('exports', outputText)(moduleUnderTest.exports)
const { resolveLesSettings } = moduleUnderTest.exports

function fire({ config = {}, features = {} } = {}) {
  return {
    getConfigValue: key => config[key],
    getFeatureValue: (app, key) => features[app]?.[key],
    getFeatures: app => features[app],
  }
}

test('reads Fire config and feature objects without supplying unconfigured intake overrides', () => {
  expect(resolveLesSettings(fire(fixture))).toEqual({
    intakeUrl: 'https://static.brojs.ru/meetings-intake/v1.3.0/index.js',
    hosted: {
      apiBaseUrl: 'https://replica.readmepls.ru/api',
      moduleUrls: {
        protocol: '/modules/protocol/v1.2.0/index.js',
        board: 'https://static.brojs.ru/meetings-board/f4-v2/index.js',
        followup: 'https://static.brojs.ru/meetings-followup/v1.2.0/index.js',
      },
      featureFlags: { aiParse: false, followup: true, demoSeed: false },
    },
  })
})

test('uses valid Les overrides before lowercase ones and preserves explicit false', () => {
  const config = {
    'Les.api': 'https://another.example/api',
    'les.api': '/api/',
    'Les.module.board': '/modules/board/index.js',
  }
  const features = {
    Les: { agenda: { on: false, key: 'agenda' } },
    les: { agenda: true, boardVersion: 'fallback', protocolVersion: 'v1.2.0' },
  }
  expect(resolveLesSettings({ getConfigValue: key => config[key], getFeatures: app => features[app] }).hosted)
    .toEqual({
      apiBaseUrl: '/api',
      moduleUrls: {
        board: '/modules/board/index.js',
        protocol: 'https://static.brojs.ru/meetings-protocol/v1.2.0/index.js',
      },
      featureFlags: { agenda: false },
    })
})

test('ignores a disabled or mismatched version feature and falls back to the configured path', () => {
  const config = { 'Les.module.board': '/modules/board/index.js' }
  for (const feature of [
    { on: false, key: 'boardVersion', value: 'f4-v2' },
    { on: true, key: 'protocolVersion', value: 'f4-v2' },
    '../develop',
  ]) {
    const settings = resolveLesSettings(fire({ config, features: { Les: { boardVersion: feature } } }))
    expect(settings.hosted.moduleUrls.board).toBe('/modules/board/index.js')
  }
})

test.each([
  'https://cdn.example/meetings-intake/develop/index.js',
  'http://static.brojs.ru/meetings-intake/develop/index.js',
  'https://static.brojs.ru@cdn.example/meetings-intake/develop/index.js',
  'https://static.brojs.ru/meetings-board/develop/index.js',
  'https://static.brojs.ru/meetings-intake/%2e%2e/index.js',
  'https://static.brojs.ru/meetings-intake/develop/index.js?next=1',
  'https://static.brojs.ru/meetings-intake/develop/index.js/',
  '/modules/intake/develop/index.js',
])('uses intake develop for an unapproved shell URL %s', url => {
  const config = { 'Les.module.intake': url }
  expect(resolveLesSettings(fire({ config })).intakeUrl)
    .toBe('https://static.brojs.ru/meetings-intake/develop/index.js')
})

test.each([
  ['/modules/followup/index.js', 'https://replica.readmepls.ru.evil/api'],
  ['/modules/board/v1%2Fmore/index.js', '//evil.example/api'],
  ['/modules/board/../index.js', '/api/../private'],
  ['/modules/board/v1/index.js#here', '/\\evil.example/api'],
  ['https://static.brojs.ru/meetings-board/develop/assets/chunk.js', '/api?redirect=1'],
  ['https://static.brojs.ru/meetings-protocol/develop/index.js', '/api/%2e%2e/private'],
])('leaves unsafe module and API settings to intake defaults (%s, %s)', (board, api) => {
  const config = { 'Les.module.board': board, 'Les.api': api }
  expect(resolveLesSettings(fire({ config })).hosted).toEqual({ moduleUrls: {}, featureFlags: {} })
})

test('leaves API, child URLs and flags to intake when Fire has no Les settings', () => {
  const config = { 'meetings-intake.api': '/legacy' }
  const features = { 'meetings-intake': { agenda: false } }
  const defaults = {
    intakeUrl: 'https://static.brojs.ru/meetings-intake/develop/index.js',
    hosted: { moduleUrls: {}, featureFlags: {} },
  }
  expect(resolveLesSettings(fire({ config, features }))).toEqual(defaults)
  expect(resolveLesSettings()).toEqual(defaults)
})
