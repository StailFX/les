const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { after, before, test } = require('node:test')
import type { TestContext } from 'node:test'
import type { Page, Route } from 'playwright'
const { chromium } = require('playwright')
const fixture = require('./fixtures/fire-settings.json')

const origin = 'http://127.0.0.1:4173'
const cdn = 'https://static.brojs.ru'
const fireUrl = `${cdn}/fire.app/1.8.4/index.js`
const settingsUrl = 'https://brojs.ru/virtual-module.js'
const defaultIntakePattern = /^https:\/\/static\.brojs\.ru\/meetings-intake\/develop\/index\.js\?build=\d+$/
const lesDist = join(__dirname, '../dist/index.js')
const intakeDist = process.env.LES_INTAKE_DIST
let browser: { newPage(): Promise<Page>; close(): Promise<void> }

type ChildSection = 'protocol' | 'board' | 'followup'
type FireSettingsFixture = {
  versions?: Partial<Record<'intake' | ChildSection, string>>
  config?: Record<string, unknown>
  features?: Record<string, Record<string, unknown>>
}
type JsPayload = { path?: string; body?: string }

const CHILD_DIST_ENV: Record<ChildSection, string> = {
  protocol: 'LES_PROTOCOL_DIST',
  board: 'LES_BOARD_DIST',
  followup: 'LES_FOLLOWUP_DIST',
}

const CHILD_FALLBACKS: Record<ChildSection, { heading: string; endpoint?: string }> = {
  protocol: { heading: 'Протокол' },
  board: { heading: 'Доска поручений', endpoint: 'tasks' },
  followup: { heading: 'Сводка', endpoint: 'questions' },
}

function requireIntakeDist(): string {
  if (!intakeDist) throw new Error('LES_INTAKE_DIST must point to a built meetings-intake dist directory')
  return intakeDist
}

function resolveChildDist(app: ChildSection, intakeDir: string): string | undefined {
  const candidates = [
    process.env[CHILD_DIST_ENV[app]],
    join(resolve(intakeDir), '..', '..', app, 'dist'),
    join(__dirname, '..', '..', app, 'dist'),
    join(__dirname, '..', '..', `meetings-${app}`, 'dist'),
  ].filter((value): value is string => Boolean(value))
  return candidates.find(dir => existsSync(join(dir, 'index.js')))
}

function childStubModule(heading: string, endpoint?: string): string {
  const fetchCall = endpoint
    ? `if (context?.apiBaseUrl) fetch(String(context.apiBaseUrl) + '/${endpoint}').catch(() => {})`
    : ''
  return `System.register([], function (exports) {
    return { execute() {
      exports({
        mount(container, context) {
          const title = document.createElement('h1')
          title.textContent = ${JSON.stringify(heading)}
          container.replaceChildren(title)
          ${fetchCall}
          return { unmount() { container.replaceChildren() } }
        },
      })
    } }
  })`
}

const hostedModule = `System.register([], function (exports) {
  let outlet
  const events = (window.intakeEvents ??= [])
  return { execute() {
    exports({
      mountHosted(element, options) {
        outlet = element
        outlet.textContent = 'Hosted intake'
        events.push({ type: 'mount', options })
      },
      unmount() {
        events.push({ type: 'unmount' })
        outlet?.replaceChildren()
      },
    })
  } }
})`

const standaloneModule = `System.register([], function (exports) {
  let root
  return { execute() {
    exports({
      default: { default: () => 'Standalone intake' },
      mount(Component, element) {
        root = element
        root.textContent = Component()
      },
      unmount() { root?.replaceChildren() },
    })
  } }
})`

before(async () => {
  browser = await chromium.launch({ channel: 'chrome' })
})

after(async () => {
  await browser?.close()
})

async function openPage(t: TestContext, settings: FireSettingsFixture = {}, standalone: JsPayload = { body: standaloneModule }) {
  const page = await browser.newPage()
  t.after(() => page.close())
  page.setDefaultTimeout(10_000)
  const app = (section: 'intake' | ChildSection) => ({
    name: 'meetings-' + section,
    version: settings.versions?.[section] ?? 'develop',
  })
  const fire = () => ({
    apps: {
      Les: { name: 'les', version: 'develop' },
      les: { name: 'les', version: 'develop' },
      'meetings-intake': app('intake'),
      'meetings-protocol': app('protocol'),
      'meetings-board': app('board'),
      'meetings-followup': app('followup'),
    },
    navigations: { 'Les.main': '/Les', 'les.main': '/les', 'meetings-intake.main': '/meetings-intake' },
    config: { baseUrl: origin, ...settings.config },
    features: settings.features ?? {},
  })
  const html = () => `<!doctype html><meta charset="utf-8"><div id="app"></div>
    <script src="${fireUrl}"></script><script>window.fireReady = fireapp(${JSON.stringify(fire())})</script>`
  await page.route(`${origin}/**`, (route: Route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/les/develop/index.js') return js(route, { path: lesDist })
    const intakePath = '/meetings-intake/' + app('intake').version
    if (path === intakePath + '/index.js') return js(route, standalone)
    if (intakeDist && path.startsWith(intakePath + '/assets/')) {
      const asset = path.slice((intakePath + '/assets/').length)
      if (asset && !asset.includes('..') && !asset.includes('/')) {
        return js(route, { path: join(intakeDist, 'assets', asset) })
      }
    }
    if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html() })
    return route.fulfill({ status: 404 })
  })
  return page
}

function js(route: Route, payload: JsPayload) {
  return route.fulfill({
    contentType: 'application/javascript',
    headers: { 'access-control-allow-origin': '*' },
    ...payload,
  })
}

async function routeModuleDist(
  page: Page,
  app: string,
  version: string,
  distDir: string,
  onEntry?: () => void,
) {
  await page.route(`${cdn}/meetings-${app}/${version}/index.js`, (route: Route) => {
    onEntry?.()
    return js(route, { path: join(distDir, 'index.js') })
  })
  const assetPattern = new RegExp(`^https://static\\.brojs\\.ru/meetings-${app}/[^/]+/assets/([^/?#]+)(?:[?#].*)?$`)
  await page.route(assetPattern, (route: Route) => {
    const match = assetPattern.exec(route.request().url())
    const asset = match?.[1]
    if (!asset || asset.includes('..')) return route.fulfill({ status: 404 })
    const assetPath = join(distDir, 'assets', asset)
    if (!existsSync(assetPath)) return route.fulfill({ status: 404 })
    if (asset.endsWith('.css')) {
      return route.fulfill({
        contentType: 'text/css',
        headers: { 'access-control-allow-origin': '*' },
        path: assetPath,
      })
    }
    return js(route, { path: assetPath })
  })
}

function navigateWithFire(page: Page, path: string) {
  return page.evaluate(async ({ path, settingsUrl }) => {
    await window.fireReady
    const settings = await window.System!.import<{ getHistory(): { push(path: string): void } }>(settingsUrl)
    settings.getHistory().push(path)
  }, { path, settingsUrl })
}

test('real Fire opens both Les routes, forwards settings and unmounts when leaving', async (t: TestContext) => {
  const versions = { intake: 'v1.3.0', protocol: 'v1.2.0', board: 'f4-v2', followup: 'v1.2.0' }
  const page = await openPage(t, { ...fixture, versions })
  await page.route('https://static.brojs.ru/meetings-intake/v1.3.0/index.js', (route: Route) => js(route, { body: hostedModule }))
  const firstUrl = `${origin}/les?keep=1#/sources/meeting/segments/revision`
  await page.goto(firstUrl)
  await page.getByText('Hosted intake').waitFor()
  assert.equal(page.url(), firstUrl)
  const events = () => page.evaluate(() => window.intakeEvents as Array<{ type: string }>)
  assert.deepEqual(await events(), [{
    type: 'mount',
    options: {
      apiBaseUrl: 'https://replica.readmepls.ru/api',
      moduleUrls: {
        protocol: `${cdn}/meetings-protocol/v1.2.0/index.js`,
        board: `${cdn}/meetings-board/f4-v2/index.js`,
        followup: `${cdn}/meetings-followup/v1.2.0/index.js`,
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
  }])

  await navigateWithFire(page, '/meetings-intake#/meetings')
  await page.getByText('Standalone intake').waitFor()
  assert.equal(await page.getByText('Hosted intake').count(), 0)
  assert.deepEqual((await events()).map(event => event.type), ['mount', 'unmount'])

  await navigateWithFire(page, '/Les#/board')
  await page.getByText('Hosted intake').waitFor()
  assert.equal(page.url(), `${origin}/Les#/board`)
  assert.deepEqual((await events()).map(event => event.type), ['mount', 'unmount', 'mount'])
})

test('real Fire follows activation and rollback on reload despite stale Les settings', async (t: TestContext) => {
  const versions = { intake: '1.7.6', board: '1.5.5' }
  const config = { 'les.intakeVersion': '1.7.5', 'Les.boardVersion': '1.5.4' }
  const page = await openPage(t, { versions, config })
  const requests: string[] = []
  await page.route(`${cdn}/meetings-intake/*/index.js`, (route: Route) => {
    requests.push(route.request().url())
    return js(route, { body: hostedModule })
  })
  for (const [intake, board] of [['1.7.6', '1.5.5'], ['1.7.7', '1.5.6'], ['1.7.6', '1.5.5']]) {
    Object.assign(versions, { intake, board })
    if (page.url() === 'about:blank') await page.goto(`${origin}/les#/board`)
    else await page.reload()
    await page.getByText('Hosted intake').waitFor()
    assert.deepEqual(requests.splice(0), [`${cdn}/meetings-intake/${intake}/index.js`])
    const options = await page.evaluate(() => window.intakeEvents[0].options) as { moduleUrls: { board: string } }
    assert.equal(options.moduleUrls.board, `${cdn}/meetings-board/${board}/index.js`)
  }
})

test('real Fire retries a rejected import and an incompatible intake module', async (t: TestContext) => {
  const page = await openPage(t)
  let requests = 0
  await page.route(defaultIntakePattern, (route: Route) => {
    requests++
    if (requests === 1) return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } })
    return js(route, { body: requests === 2 ? standaloneModule : hostedModule })
  })
  await page.goto(`${origin}/les#/board`)
  await page.getByText('Не удалось загрузить рабочее пространство.', { exact: true }).waitFor()
  const retry = page.getByRole('button', { name: 'Повторить загрузку' })
  await retry.click()
  await page.getByText('Текущая версия рабочего пространства несовместима с этой страницей.', { exact: true }).waitFor()
  await retry.click()
  await page.getByText('Hosted intake').waitFor()
  assert.equal(requests, 3)
})

test('real Fire cancels a late import after navigating to a different app', async (t: TestContext) => {
  const page = await openPage(t)
  const { promise: requested, resolve: onRequest } = Promise.withResolvers<void>()
  const { promise: unblock, resolve: finishImport } = Promise.withResolvers<void>()
  t.after(() => finishImport(undefined))
  let requestedUrl = ''
  await page.route(defaultIntakePattern, async (route: Route) => {
    requestedUrl = route.request().url()
    onRequest(undefined)
    await unblock
    await js(route, { body: hostedModule })
  })

  await page.goto(`${origin}/les`)
  await page.getByRole('status').waitFor()
  await requested

  await navigateWithFire(page, '/meetings-intake')
  await page.getByText('Standalone intake').waitFor()
  finishImport(undefined)
  await page.evaluate(({ url }) => window.System!.import(url).then(() => null), { url: requestedUrl })
  assert.deepEqual(await page.evaluate(() => window.intakeEvents ?? []), [])
  assert.equal(await page.getByText('Hosted intake').count(), 0)

  await navigateWithFire(page, '/les#/board')
  await page.getByText('Hosted intake').waitFor()
  assert.deepEqual(await page.evaluate(() => window.intakeEvents.map(event => event.type)), ['mount'])
})

test('guest loader shows accessible status, blocks pointer events and respects prefers-reduced-motion', async (t: TestContext) => {
  const page = await openPage(t)
  const { promise: unblock, resolve: finishImport } = Promise.withResolvers<void>()
  t.after(() => finishImport(undefined))
  await page.route(defaultIntakePattern, async (route: Route) => {
    await unblock
    await js(route, { body: hostedModule })
  })

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(`${origin}/les`)
  const status = page.getByRole('status')
  await status.waitFor()
  assert.equal(await status.isVisible(), true)
  assert.equal(await status.textContent(), 'Открываем Реплику…')

  const overlayState = await status.evaluate((node: HTMLElement) => {
    const overlay = node.parentElement?.parentElement
    if (!overlay) return null
    const style = getComputedStyle(overlay)
    return {
      pointerEvents: style.pointerEvents,
      hasGradient: style.backgroundImage.includes('gradient'),
    }
  })
  assert.deepEqual(overlayState, { pointerEvents: 'auto', hasGradient: true })

  const indicator = page.locator('.les-loading-indicator')
  assert.equal(await indicator.isVisible(), true)
  const motionEnabledAnimations = await indicator.evaluate((node: HTMLElement) => node.getAnimations().length)
  assert.ok(motionEnabledAnimations > 0, 'expected active loading animation when reduced motion is off')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reducedMotion = await indicator.evaluate((node: HTMLElement) => {
    const style = getComputedStyle(node)
    return {
      animationName: style.animationName,
      activeAnimations: node.getAnimations().length,
      visible: node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0,
    }
  })
  assert.deepEqual(reducedMotion, { animationName: 'none', activeAnimations: 0, visible: true })

  finishImport(undefined)
  await page.getByText('Hosted intake').waitFor()
  assert.equal(await page.getByRole('status').count(), 0)
})

test('workspace route loader shows workspace status without guest gradient backdrop', async (t: TestContext) => {
  const page = await openPage(t)
  const { promise: unblock, resolve: finishImport } = Promise.withResolvers<void>()
  t.after(() => finishImport(undefined))
  await page.route(defaultIntakePattern, async (route: Route) => {
    await unblock
    await js(route, { body: hostedModule })
  })

  await page.goto(`${origin}/les#/board`)
  const status = page.getByRole('status')
  await status.waitFor()
  assert.equal(await status.isVisible(), true)
  assert.equal(await status.textContent(), 'Загрузка рабочего пространства…')

  const overlayState = await status.evaluate((node: HTMLElement) => {
    const overlay = node.parentElement?.parentElement
    if (!overlay) return null
    const style = getComputedStyle(overlay)
    return {
      pointerEvents: style.pointerEvents,
      backgroundImage: style.backgroundImage,
    }
  })
  assert.deepEqual(overlayState, { pointerEvents: 'auto', backgroundImage: 'none' })

  finishImport(undefined)
  await page.getByText('Hosted intake').waitFor()
  assert.equal(await page.getByRole('status').count(), 0)
})

test('hosted intake loads all real sections from active Fire apps despite stale Les settings', async (t: TestContext) => {
  const dist = requireIntakeDist()
  const versions: Record<'intake' | ChildSection, string> = {
    intake: '1.7.0',
    protocol: '1.7.0',
    board: '1.5.1',
    followup: '1.6.0',
  }
  const config: Record<string, string> = {
    'Les.api': '/les-api',
    'meetings-intake.api': '/legacy-api',
    'les.intakeVersion': '0.0.1',
    'les.protocolVersion': '0.0.1',
    'les.boardVersion': '0.0.1',
    'les.followupVersion': '0.0.1',
  }
  const features = { les: {
    agenda: { on: false, key: 'agenda' },
    followup: { on: true, key: 'followup', value: 'true' },
  } }
  const page = await openPage(t, { config, features, versions }, {
    path: join(dist, 'index.js'),
  })
  await routeModuleDist(page, 'intake', versions.intake, dist)
  const requests: ChildSection[] = []
  const sections: ChildSection[] = ['protocol', 'board', 'followup']
  for (const app of sections) {
    const localDist = resolveChildDist(app, dist)
    if (localDist) {
      await routeModuleDist(page, app, versions[app], localDist, () => { requests.push(app) })
    } else if (process.env.LES_ALLOW_CHILD_STUBS === '1') {
      await page.route(`${cdn}/meetings-${app}/${versions[app]}/index.js`, (route: Route) => {
        requests.push(app)
        const fallback = CHILD_FALLBACKS[app]
        return js(route, { body: childStubModule(fallback.heading, fallback.endpoint) })
      })
    } else {
      throw new Error(`Missing built dist for meetings-${app}; pass LES_${app.toUpperCase()}_DIST or build ../meetings-${app} (or set LES_ALLOW_CHILD_STUBS=1)`)
    }
  }
  const apiRequests: string[] = []
  await page.route(`${origin}/les-api/**`, (route: Route) => {
    const path = new URL(route.request().url()).pathname
    apiRequests.push(path)
    return route.fulfill({ json: { sessionToken: 'les-fixture', meetings: [], tasks: [], questions: [], agendas: [] } })
  })

  await page.goto(`${origin}/les?keep=1#/meetings`)
  await page.getByRole('heading', { name: 'Встречи', exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Повестка', exact: true }).count(), 0)
  for (const [section, heading, slug] of [
    ['Протокол', /Протокол|Встречи/, 'protocols'],
    ['Доска поручений', 'Доска поручений', 'board'],
    ['Сводка', /Сводка/, 'followup'],
  ] as const) {
    await page.getByRole('link', { name: section, exact: true }).click()
    await page.locator('.rs-remote-wrap').getByRole('heading', { name: heading }).first().waitFor()
    assert.equal(page.url(), `${origin}/les?keep=1#/${slug}`)
  }
  assert.deepEqual(requests, ['protocol', 'board', 'followup'])
  assert.ok(apiRequests.includes('/les-api/session'))
  assert.ok(apiRequests.includes('/les-api/tasks'))
  assert.ok(apiRequests.includes('/les-api/questions'))

  await page.reload()
  await page.locator('.rs-remote-wrap').getByRole('heading', { name: /Сводка/ }).first().waitFor()
  assert.equal(page.url(), `${origin}/les?keep=1#/followup`)
})

test('built guest page opens the sample agenda and both access routes', async (t: TestContext) => {
  const dist = requireIntakeDist()
  const config: Record<string, string> = { 'Les.api': '/les-api', 'Les.intakeVersion': '1.7.0' }
  const features = { Les: { auth: { on: true, key: 'auth', value: 'true' } } }
  const bundle = { path: join(dist, 'index.js') }
  const page = await openPage(t, { config, features, versions: { intake: '1.7.0' } }, bundle)
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(error.message))
  await routeModuleDist(page, 'intake', '1.7.0', dist)
  await page.route(origin + '/les-api/**', (route: Route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/les-api/session') return route.fulfill({ json: { mode: 'team' } })
    if (path === '/les-api/auth/me') return route.fulfill({ status: 401, json: { detail: 'Войдите' } })
    errors.push(path)
    return route.abort()
  })
  await page.goto(origin + '/les')
  await page.getByRole('heading', { name: 'Встреча прошла. Что дальше?' }).waitFor()
  await page.getByRole('button', { name: 'Показать повестку' }).click()
  await page.getByText('Осталось 15 минут', { exact: true }).waitFor()
  assert.equal(page.url(), origin + '/les')
  await page.locator('footer').getByRole('button', { name: 'Создать команду' }).click()
  await page.locator('input[name=teamName]').waitFor()
  assert.equal(new URL(page.url()).hash, '#/register')
  await page.goBack()
  await page.locator('header').getByRole('button', { name: 'Войти' }).click()
  await page.locator('input[name=email]').waitFor()
  assert.equal(new URL(page.url()).hash, '#/login')
  assert.deepEqual(errors, [])
})
