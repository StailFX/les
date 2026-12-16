const assert = require('node:assert/strict')
const { join } = require('node:path')
const { after, before, test } = require('node:test')
const { chromium } = require('playwright')
const fixture = require('./fixtures/fire-settings.json')

const origin = 'http://127.0.0.1:4173'
const cdn = 'https://static.brojs.ru'
const fireUrl = `${cdn}/fire.app/1.8.4/index.js`
const settingsUrl = 'https://brojs.ru/virtual-module.js'
const defaultIntakePattern = /^https:\/\/static\.brojs\.ru\/meetings-intake\/develop\/index\.js\?build=\d+$/
const intakeAssetPattern = /^https:\/\/static\.brojs\.ru\/meetings-intake\/[^/]+\/assets\/([^/?#]+)(?:[?#].*)?$/
const lesDist = join(__dirname, '../dist/index.js')
const intakeDist = process.env.LES_INTAKE_DIST
let browser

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

async function openPage(t, settings = {}, standalone = { body: standaloneModule }) {
  const page = await browser.newPage()
  t.after(() => page.close())
  page.setDefaultTimeout(10_000)
  const fire = {
    apps: {
      Les: { name: 'les', version: 'develop' },
      les: { name: 'les', version: 'develop' },
      'meetings-intake': { name: 'meetings-intake', version: 'develop' },
    },
    navigations: { 'Les.main': '/Les', 'les.main': '/les', 'meetings-intake.main': '/meetings-intake' },
    config: { baseUrl: origin, ...settings.config },
    features: settings.features ?? {},
  }
  const html = `<!doctype html><meta charset="utf-8"><div id="app"></div>
    <script src="${fireUrl}"></script><script>window.fireReady = fireapp(${JSON.stringify(fire)})</script>`
  await page.route(`${origin}/**`, route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/les/develop/index.js') return js(route, { path: lesDist })
    if (path === '/meetings-intake/develop/index.js') return js(route, standalone)
    if (intakeDist && path.startsWith('/meetings-intake/develop/assets/')) {
      const asset = path.slice('/meetings-intake/develop/assets/'.length)
      if (asset && !asset.includes('..') && !asset.includes('/')) {
        return js(route, { path: join(intakeDist, 'assets', asset) })
      }
    }
    if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html })
    return route.fulfill({ status: 404 })
  })
  return page
}

function js(route, payload) {
  return route.fulfill({
    contentType: 'application/javascript',
    headers: { 'access-control-allow-origin': '*' },
    ...payload,
  })
}

async function routeIntakeDist(page, intakeUrl) {
  await page.route(intakeUrl, route => js(route, { path: join(intakeDist, 'index.js') }))
  await page.route(intakeAssetPattern, route => {
    const match = intakeAssetPattern.exec(route.request().url())
    const asset = match?.[1]
    if (!asset || asset.includes('..')) return route.fulfill({ status: 404 })
    if (asset.endsWith('.css')) {
      return route.fulfill({
        contentType: 'text/css',
        headers: { 'access-control-allow-origin': '*' },
        path: join(intakeDist, 'assets', asset),
      })
    }
    return js(route, { path: join(intakeDist, 'assets', asset) })
  })
}

function navigateWithFire(page, path) {
  return page.evaluate(async ({ path, settingsUrl }) => {
    await window.fireReady
    const settings = await window.System.import(settingsUrl)
    settings.getHistory().push(path)
  }, { path, settingsUrl })
}

test('real Fire opens both Les routes, forwards settings and unmounts when leaving', async t => {
  const page = await openPage(t, fixture)
  await page.route(fixture.config['les.module.intake'], route => js(route, { body: hostedModule }))
  const firstUrl = `${origin}/les?keep=1#/sources/meeting/segments/revision`
  await page.goto(firstUrl)
  await page.getByText('Hosted intake').waitFor()
  assert.equal(page.url(), firstUrl)
  const events = () => page.evaluate(() => window.intakeEvents)
  assert.deepEqual(await events(), [{
    type: 'mount',
    options: {
      apiBaseUrl: 'https://replica.readmepls.ru/api',
      moduleUrls: {
        protocol: '/modules/protocol/v1.2.0/index.js',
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

test('real Fire retries a rejected import and an incompatible intake module', async t => {
  const page = await openPage(t, { config: { 'Les.module.intake': 'https://unapproved.example/intake.js' } })
  let requests = 0
  await page.route(defaultIntakePattern, route => {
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

test('real Fire cancels a late import after navigating to a different app', async t => {
  const page = await openPage(t)
  const { promise: requested, resolve: onRequest } = Promise.withResolvers()
  const { promise: unblock, resolve: finishImport } = Promise.withResolvers()
  t.after(finishImport)
  let requestedUrl
  await page.route(defaultIntakePattern, async route => {
    requestedUrl = route.request().url()
    onRequest()
    await unblock
    await js(route, { body: hostedModule })
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(`${origin}/les`)
  await page.getByText('Открываем Реплику…').waitFor()
  await requested
  const status = page.getByRole('status')
  assert.equal(await status.isVisible(), true)
  assert.equal(await status.textContent(), 'Открываем Реплику…')
  const overlayStyle = await page.locator('.les-loading-card').evaluate(node => {
    const style = getComputedStyle(node.parentElement)
    return { backgroundImage: style.backgroundImage, color: style.color }
  })
  assert.ok(overlayStyle.backgroundImage.includes('radial-gradient'))
  assert.ok(overlayStyle.backgroundImage.includes('linear-gradient'))
  assert.equal(overlayStyle.color, 'rgb(255, 255, 255)')

  const indicator = page.locator('.les-loading-indicator')
  const indicatorBox = await indicator.evaluate(node => {
    const rect = node.getBoundingClientRect()
    return { top: rect.top, height: rect.height, viewportHeight: window.innerHeight }
  })
  assert.ok(indicatorBox.top > 100, `expected centered indicator, got top=${indicatorBox.top}`)
  assert.ok(
    Math.abs(indicatorBox.top + indicatorBox.height / 2 - indicatorBox.viewportHeight / 2) < 100,
    `expected indicator near vertical center, got ${JSON.stringify(indicatorBox)}`,
  )
  assert.equal(await indicator.evaluate(node => Math.min(...node.getAnimations().map(animation =>
    animation.effect.getTiming().delay
  ))), 0)
  await page.waitForFunction(() => {
    const style = getComputedStyle(document.querySelector('.les-loading-indicator'))
    return Number(style.opacity) > 0 && new DOMMatrix(style.transform).m41 > 0
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.deepEqual(await indicator.evaluate(node => {
    const style = getComputedStyle(node)
    return [style.height, style.transform, style.animationName, style.opacity]
  }), ['3px', 'none', 'none', '0.72'])
  await navigateWithFire(page, '/meetings-intake')
  await page.getByText('Standalone intake').waitFor()
  finishImport()
  await page.evaluate(url => window.System.import(url).then(() => null), requestedUrl)
  assert.deepEqual(await page.evaluate(() => window.intakeEvents), [])
  assert.equal(await page.getByText('Hosted intake').count(), 0)

  await navigateWithFire(page, '/les#/board')
  await page.getByText('Hosted intake').waitFor()
  assert.deepEqual(await page.evaluate(() => window.intakeEvents.map(event => event.type)), ['mount'])

  const boardPage = await openPage(t)
  const { promise: unblockBoard, resolve: finishBoardImport } = Promise.withResolvers()
  t.after(finishBoardImport)
  await boardPage.route(defaultIntakePattern, async route => {
    await unblockBoard
    await js(route, { body: hostedModule })
  })
  await boardPage.goto(`${origin}/les#/board`)
  await boardPage.getByText('Загрузка рабочего пространства…').waitFor()
  const boardStatus = boardPage.getByRole('status')
  assert.equal(await boardStatus.isVisible(), true)
  assert.equal(await boardStatus.textContent(), 'Загрузка рабочего пространства…')
  const boardOverlay = await boardPage.locator('.les-loading-card').evaluate(node => {
    const style = getComputedStyle(node.parentElement)
    return { backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage }
  })
  assert.deepEqual(boardOverlay, { backgroundColor: 'rgb(244, 246, 240)', backgroundImage: 'none' })
  finishBoardImport()
  await boardPage.getByText('Hosted intake').waitFor()
})

test('hosted intake loads its four real sections using the Les settings', { skip: !intakeDist }, async t => {
  const config = {
    'Les.api': '/les-api',
    'meetings-intake.api': '/legacy-api',
    'Les.module.intake': fixture.config['les.module.intake'],
    'Les.module.protocol': '/modules/protocol/v1.2.0/index.js',
    'Les.module.board': '/modules/board/v1.2.0/index.js',
    'Les.module.followup': '/modules/followup/v1.2.0/index.js',
  }
  // A product flag missing from a configured Les map is disabled.
  const features = { Les: {
    agenda: { on: false, key: 'agenda' },
    followup: { on: true, key: 'followup', value: 'true' },
  } }
  const page = await openPage(t, { config, features }, {
    path: join(intakeDist, 'index.js'),
  })
  await routeIntakeDist(page, config['Les.module.intake'])
  const requests = []
  for (const app of ['protocol', 'board', 'followup']) {
    await page.route(`${origin}${config[`Les.module.${app}`]}`, async route => {
      requests.push(app)
      const response = await route.fetch({ url: `${cdn}/meetings-${app}/develop/index.js` })
      await route.fulfill({ response })
    })
  }
  const apiRequests = []
  await page.route(`${origin}/les-api/**`, route => {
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
  ]) {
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

test('built guest page opens the sample agenda and both access routes', { skip: !intakeDist }, async t => {
  const config = { 'Les.api': '/les-api', 'Les.module.intake': fixture.config['les.module.intake'] }
  const features = { Les: { auth: { on: true, key: 'auth', value: 'true' } } }
  const bundle = { path: join(intakeDist, 'index.js') }
  const page = await openPage(t, { config, features }, bundle)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await routeIntakeDist(page, config['Les.module.intake'])
  await page.route(origin + '/les-api/**', route => {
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
