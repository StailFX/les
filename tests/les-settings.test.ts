import { resolveLesSettings, type FireSettings } from '../src/lesSettings'
import fixture from './fixtures/fire-settings.json'

function fire({ config = {}, features = {} }: { config?: Record<string, unknown>; features?: Record<string, Record<string, unknown>> } = {}): FireSettings {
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
      featureFlags: {
        agenda: false,
        aiParse: false,
        followup: true,
        monetization: false,
        trackerCopy: false,
        demoSeed: false,
        landing: true,
        auth: false,
      },
      appConfig: {
        workspaceName: 'Реплика Продукт',
        defaultTimezone: 'Europe/Moscow',
        freeLimit: 5,
        teamLimit: 100,
        teamPrice: 2990,
        upcomingDays: 7,
        defaultProvider: 'gigachat',
      },
    },
  })
})

test('never forwards roles: the server owns owner/lead/member/viewer', () => {
  const settings = resolveLesSettings(fire(fixture))
  expect(settings.hosted.appConfig).not.toHaveProperty('roles')
  expect(JSON.stringify(settings)).not.toContain('owner,lead')
})

test('uses valid lowercase les overrides before legacy Les ones and preserves explicit false', () => {
  const config = {
    'les.api': 'https://another.example/api',
    'Les.api': '/api/',
    'les.module.board': '/modules/board/index.js',
    'les.workspaceName': 'Лес',
    'Les.workspaceName': 'Legacy',
    'Les.teamPrice': '1990',
  }
  const features = {
    les: { agenda: { on: false, key: 'agenda' } },
    Les: { agenda: true, boardVersion: 'fallback', protocolVersion: 'v1.2.0' },
  }
  expect(resolveLesSettings(fire({ config, features })).hosted)
    .toEqual({
      apiBaseUrl: '/api',
      moduleUrls: {
        board: 'https://static.brojs.ru/meetings-board/fallback/index.js',
        protocol: 'https://static.brojs.ru/meetings-protocol/v1.2.0/index.js',
        followup: 'https://static.brojs.ru/meetings-followup/develop/index.js',
      },
      featureFlags: {
        agenda: false,
        followup: false,
        aiParse: false,
        monetization: false,
        trackerCopy: false,
      },
      appConfig: { workspaceName: 'Лес', teamPrice: 1990 },
    })
})

test.each([
  ['agenda'], ['followup'], ['demoSeed'], ['aiParse'], ['monetization'], ['trackerCopy'], ['landing'], ['auth'],
])('forwards the %s feature flag', key => {
  const on = resolveLesSettings(fire({ features: { les: { [key]: { on: true, key, value: 'true' } } } }))
  const off = resolveLesSettings(fire({ features: { Les: { [key]: { on: false, key, value: 'true' } } } }))
  expect(on.hosted.featureFlags).toMatchObject({ [key]: true })
  expect(off.hosted.featureFlags).toMatchObject({ [key]: false })
})

test('treats product features omitted from the BroJS les map as disabled (unchecked checkboxes)', () => {
  const partial = resolveLesSettings(fire({
    features: {
      les: {
        followup: { on: true, key: 'followup', value: 'true' },
        aiParse: { on: true, key: 'aiParse', value: 'true' },
      },
    },
  }))
  expect(partial.hosted.featureFlags).toEqual({
    agenda: false,
    followup: true,
    aiParse: true,
    monetization: false,
    trackerCopy: false,
  })
  const allUnchecked = resolveLesSettings(fire({ features: { les: {} } }))
  expect(allUnchecked.hosted.featureFlags).toEqual({
    agenda: false,
    followup: false,
    aiParse: false,
    monetization: false,
    trackerCopy: false,
  })
})

test('builds CDN URLs from the BroJS baseUrl', () => {
  const config = { baseUrl: 'https://cdn.brojs.example/', 'les.module.intake': 'https://cdn.brojs.example/meetings-intake/v1.3.0/index.js' }
  const features = { les: { followupVersion: { on: true, key: 'followupVersion', value: 'v1.3.0' } } }
  const settings = resolveLesSettings(fire({ config, features }))
  expect(settings.intakeUrl).toBe('https://cdn.brojs.example/meetings-intake/v1.3.0/index.js')
  expect(settings.hosted.moduleUrls).toEqual({
    protocol: 'https://cdn.brojs.example/meetings-protocol/develop/index.js',
    board: 'https://cdn.brojs.example/meetings-board/develop/index.js',
    followup: 'https://cdn.brojs.example/meetings-followup/v1.3.0/index.js',
  })
})

test.each([
  'http://static.example',
  'https://user:pass@static.example',
  'https://static.example/sub',
  'https://static.example?x=1',
  'javascript:alert(1)',
  42,
])('falls back to static.brojs.ru for an unsafe baseUrl %s', baseUrl => {
  expect(resolveLesSettings(fire({ config: { baseUrl } })).intakeUrl)
    .toBe('https://static.brojs.ru/meetings-intake/develop/index.js')
})

test('drops invalid product constants', () => {
  const config = {
    'les.workspaceName': '<script>',
    'les.defaultTimezone': 'Mars/Olympus',
    'les.freeLimit': '0',
    'les.teamLimit': '-3',
    'les.teamPrice': '12.5',
    'les.upcomingDays': 'seven',
    'les.defaultProvider': 'openai',
  }
  expect(resolveLesSettings(fire({ config })).hosted.appConfig).toEqual({})
})

test('ignores a disabled or mismatched version feature and falls back to the configured path', () => {
  const config = { 'Les.module.board': '/modules/board/index.js' }
  for (const feature of [
    { on: false, key: 'boardVersion', value: 'f4-v2' },
    { on: true, key: 'protocolVersion', value: 'f4-v2' },
    '../develop',
  ]) {
    const settings = resolveLesSettings(fire({ config, features: { Les: { boardVersion: feature } } }))
    expect(settings.hosted.moduleUrls?.board).toBe('/modules/board/index.js')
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
  const config = { 'les.module.intake': url }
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
  expect(resolveLesSettings(fire({ config })).hosted.moduleUrls).toEqual({
    protocol: 'https://static.brojs.ru/meetings-protocol/develop/index.js',
    board: 'https://static.brojs.ru/meetings-board/develop/index.js',
    followup: 'https://static.brojs.ru/meetings-followup/develop/index.js',
  })
})

test('leaves API, child URLs and flags to intake when Fire has no Les settings', () => {
  const config = { 'meetings-intake.api': '/legacy' }
  const features = { 'meetings-intake': { agenda: false } }
  const defaults = {
    intakeUrl: 'https://static.brojs.ru/meetings-intake/develop/index.js',
    hosted: {
      moduleUrls: {
        protocol: 'https://static.brojs.ru/meetings-protocol/develop/index.js',
        board: 'https://static.brojs.ru/meetings-board/develop/index.js',
        followup: 'https://static.brojs.ru/meetings-followup/develop/index.js',
      },
      featureFlags: {},
      appConfig: {},
    },
  }
  expect(resolveLesSettings(fire({ config, features }))).toEqual(defaults)
  expect(resolveLesSettings()).toEqual(defaults)
})

test('intakeVersion selects the shell build on the CDN before les.module.intake', () => {
  const config = { 'les.module.intake': 'https://static.brojs.ru/meetings-intake/v1.2.0/index.js' }
  const on = { les: { intakeVersion: { on: true, key: 'intakeVersion', value: 'v1.3.0' } } }
  expect(resolveLesSettings(fire({ config, features: on })).intakeUrl)
    .toBe('https://static.brojs.ru/meetings-intake/v1.3.0/index.js')
  const legacy = { Les: { intakeVersion: { on: true, key: 'intakeVersion', value: 'v1.3.1' } } }
  expect(resolveLesSettings(fire({ features: legacy })).intakeUrl)
    .toBe('https://static.brojs.ru/meetings-intake/v1.3.1/index.js')
})

test.each([
  [{ on: false, key: 'intakeVersion', value: 'v1.3.0' }],
  [{ on: true, key: 'boardVersion', value: 'v1.3.0' }],
  [{ on: true, key: 'intakeVersion', value: '../x' }],
  ['v1.3.0/../../evil'],
])('ignores a disabled, mismatched or unsafe intakeVersion %j', feature => {
  const config = { 'les.module.intake': 'https://static.brojs.ru/meetings-intake/v1.2.0/index.js' }
  expect(resolveLesSettings(fire({ config, features: { les: { intakeVersion: feature } } })).intakeUrl)
    .toBe('https://static.brojs.ru/meetings-intake/v1.2.0/index.js')
})
