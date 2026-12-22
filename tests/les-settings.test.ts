import { isDevelopModuleUrl, resolveLesSettings, type FireSettings } from '../src/lesSettings'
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
        protocol: 'https://static.brojs.ru/meetings-protocol/v1.2.0/index.js',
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

test('uses valid lowercase les overrides before legacy Les ones and preserves explicit false', () => {
  const config = {
    'les.api': 'https://another.example/api',
    'Les.api': '/api/',
    'Les.boardVersion': 'fallback',
    'Les.protocolVersion': 'v1.2.0',
    'les.workspaceName': 'Лес',
    'Les.workspaceName': 'Legacy',
    'Les.teamPrice': '1990',
  }
  const features = {
    les: { agenda: { on: false, key: 'agenda' } },
    Les: { agenda: true },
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

test('builds pinned and default module URLs on the configured CDN', () => {
  const config = {
    baseUrl: 'https://cdn.brojs.example/',
    'les.intakeVersion': 'v1.3.0',
    'les.followupVersion': 'v1.3.0',
  }
  const settings = resolveLesSettings(fire({ config }))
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

test('a bad child version affects only its own section', () => {
  const config = { ...fixture.config, 'les.boardVersion': '../develop' }
  const { hosted } = resolveLesSettings(fire({ config }))
  expect(hosted.moduleUrls).toEqual({
    board: 'https://static.brojs.ru/meetings-board/develop/index.js',
    protocol: 'https://static.brojs.ru/meetings-protocol/v1.2.0/index.js',
    followup: 'https://static.brojs.ru/meetings-followup/v1.2.0/index.js',
  })
})

test('uses develop for all modules when Les is unconfigured', () => {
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

test('only Les config pins versions even if a flag or another app supplies one', () => {
  const config = { 'les.intakeVersion': '1.7.0', 'Les.intakeVersion': '1.6.0', 'meetings-intake.boardVersion': 'other' }
  const features = { les: { intakeVersion: 'stale', boardVersion: 'other', agenda: false } }
  const { intakeUrl, hosted } = resolveLesSettings(fire({ config, features }))
  expect(intakeUrl).toBe('https://static.brojs.ru/meetings-intake/1.7.0/index.js')
  expect(hosted.moduleUrls?.board).toBe('https://static.brojs.ru/meetings-board/develop/index.js')
  expect(hosted.featureFlags?.agenda).toBe(false)
})

test.each(['', '../x', 'v1.3.0/../../evil', 'https://example.org/index.js', '1.0?x', '1.0#test', ' 1.0', 17, null])(
  'rejects invalid intakeVersion %j',
  version => {
    const config = { 'les.intakeVersion': version }
    expect(resolveLesSettings(fire({ config })).intakeUrl)
      .toBe('https://static.brojs.ru/meetings-intake/develop/index.js')
  },
)

test('normalizes provider values and keeps lowercase les precedence', () => {
  const { hosted } = resolveLesSettings(fire({ config: {
    'Les.defaultProvider': '  DETERMINISTIC ',
    'les.defaultProvider': 'gigachat',
  } }))
  expect(hosted.appConfig?.defaultProvider).toBe('gigachat')
})

test('treats enabled feature objects without value or key as true and rejects mismatched keys', () => {
  const { hosted } = resolveLesSettings(fire({
    features: {
      les: {
        agenda: { on: true },
        followup: { on: true, key: 'followup' },
        aiParse: { on: true, value: '' },
        monetization: { on: true, value: null },
        trackerCopy: { on: true, key: 'wrongKey', value: 'true' },
        demoSeed: { on: false },
        auth: { on: true, value: 'false' },
      },
    },
  }))
  expect(hosted.featureFlags).toEqual({
    agenda: true,
    followup: true,
    aiParse: true,
    monetization: true,
    trackerCopy: false,
    demoSeed: false,
    auth: false,
  })
})

test('detects develop module URLs across custom HTTPS CDNs while rejecting pinned or unsafe URLs', () => {
  expect(isDevelopModuleUrl('https://static.brojs.ru/meetings-intake/develop/index.js', 'intake')).toBe(true)
  expect(isDevelopModuleUrl('https://cdn.brojs.example/meetings-intake/develop/index.js', 'intake')).toBe(true)
  expect(isDevelopModuleUrl('https://cdn.brojs.example/meetings-protocol/develop/index.js', 'protocol')).toBe(true)
  expect(isDevelopModuleUrl('https://cdn.brojs.example/meetings-board/develop/index.js')).toBe(true)
  expect(isDevelopModuleUrl('https://cdn.brojs.example/meetings-followup/develop/index.js', 'intake')).toBe(false)
  expect(isDevelopModuleUrl('https://cdn.brojs.example/meetings-intake/v1.3.0/index.js', 'intake')).toBe(false)
  expect(isDevelopModuleUrl('http://cdn.brojs.example/meetings-intake/develop/index.js', 'intake')).toBe(false)
  expect(isDevelopModuleUrl('https://cdn.brojs.example/meetings-intake/develop/index.js?build=1', 'intake')).toBe(false)
  expect(isDevelopModuleUrl('not-a-url', 'intake')).toBe(false)
})
