const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const ts = require('typescript')

function load(file, requireMap = {}) {
  const source = readFileSync(resolve(__dirname, '../src', file), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const mod = { exports: {} }
  new Function('exports', 'require', outputText)(mod.exports, name => requireMap[name])
  return mod.exports
}

class FakeNode {
  constructor(tag) {
    this.tag = tag
    this.style = {}
    this.children = []
    this.parent = undefined
    this.attributes = {}
    this.listeners = {}
  }
  append(...nodes) {
    for (const node of nodes) {
      const child = typeof node === 'string' ? Object.assign(new FakeNode('#text'), { text: node }) : node
      child.remove?.()
      child.parent = this
      this.children.push(child)
    }
  }
  appendChild(node) { this.append(node); return node }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = undefined
    this.children = []
    this.append(...nodes)
  }
  remove() {
    if (!this.parent) return
    this.parent.children = this.parent.children.filter(child => child !== this)
    this.parent = undefined
  }
  setAttribute(name, value) { this.attributes[name] = value }
  addEventListener(type, fn) { this.listeners[type] = fn }
  get textContent() { return this.text ?? this.children.map(child => child.textContent).join('') }
}

function deferred() {
  let resolveIt
  const promise = new Promise(res => { resolveIt = res })
  return { promise, resolve: resolveIt }
}

const flush = () => new Promise(res => setImmediate(res))

function findNode(root, predicate) {
  if (!root) return undefined
  if (predicate(root)) return root
  for (const child of root.children ?? []) {
    const match = findNode(child, predicate)
    if (match) return match
  }
  return undefined
}

beforeEach(() => {
  global.document = { createElement: tag => new FakeNode(tag) }
  global.window = {}
})

afterEach(() => {
  delete global.document
  delete global.window
})

function setup(intake) {
  const settings = load('lesSettings.ts')
  const entry = load('entry.tsx', { './lesSettings': settings })
  window.System = {
    import: url => (url === entry.FIRE_SETTINGS_URL ? Promise.resolve({}) : Promise.resolve(intake)),
    delete: jest.fn(),
  }
  return entry
}

test('BroJS develop uses a release key to avoid reusing a stale shell', async () => {
  const entry = setup({ mountHosted: jest.fn(), unmount: jest.fn() })
  window.System.import = jest.fn(window.System.import)
  await entry.mount(entry.default.default, new FakeNode('div'))
  expect(window.System.import.mock.calls[1][0]).toMatch(/\/meetings-intake\/develop\/index\.js\?build=[\w.-]+$/)
  entry.unmount()
})

test.each([
  ['default missing location', undefined, undefined, true],
  ['root path', { pathname: '/', search: '', hash: '' }, undefined, true],
  ['/les guest landing', { pathname: '/les', search: '', hash: '' }, undefined, true],
  ['/Les guest landing', { pathname: '/Les', search: '', hash: '' }, undefined, true],
  ['/meetings-intake guest landing', { pathname: '/meetings-intake', search: '', hash: '' }, undefined, true],
  ['#/login guest route', { pathname: '/les', search: '', hash: '#/login?next=/board' }, undefined, true],
  ['#/register guest route', { pathname: '/les', search: '', hash: '#/register' }, undefined, true],
  ['#/invite/:token guest route', { pathname: '/les', search: '', hash: '#/invite/team-42/' }, undefined, true],
  ['sessionStorage throws falls back to dark guest', { pathname: '/les', search: '', hash: '' }, { getItem: () => { throw new Error('blocked') } }, true],
  ['#/board workspace route', { pathname: '/les', search: '', hash: '#/board' }, undefined, false],
  ['#/meetings workspace route', { pathname: '/les', search: '', hash: '#/meetings' }, undefined, false],
  ['?sandbox=1 workspace mode', { pathname: '/les', search: '?sandbox=1', hash: '' }, undefined, false],
  ['?sandbox=true workspace mode', { pathname: '/les', search: '?sandbox=true', hash: '' }, undefined, false],
  ['authenticated sessionStorage token', { pathname: '/les', search: '', hash: '' }, { getItem: key => (key === 'replica.session.token.v1' ? 'tok' : null) }, false],
])('pending import renders centered branded loader (%s)', async (_label, location, sessionStorage, dark) => {
  if (location) window.location = location
  if (sessionStorage) window.sessionStorage = sessionStorage
  const pending = deferred()
  const entry = setup(pending.promise)
  const element = new FakeNode('div')
  const done = entry.mount(entry.default.default, element)
  await flush()

  const frame = element.children[0]
  if (dark) {
    expect(frame.style.background).toContain('radial-gradient')
    expect(frame.style.background).toContain('#082b25')
    expect(frame.style.color).toBe('#ffffff')
  } else {
    expect(frame.style.background).toBe('#f4f6f0')
    expect(frame.style.color).toBe('#1f3d2b')
  }

  const loading = frame.children[0]
  expect(loading.style.position).toBe('fixed')
  expect(loading.style.inset).toBe('0')
  expect(loading.style.display).toBe('grid')
  expect(loading.style.placeItems).toBe('center')
  expect(loading.style.background).toBe(frame.style.background)
  expect(loading.style.color).toBe(dark ? '#ffffff' : '#172e29')

  const card = findNode(loading, node => node.className === 'les-loading-card')
  expect(card).toBeDefined()
  expect(card.textContent).toContain('Реплика')

  const mark = findNode(card, node => node.tag === 'svg')
  expect(mark).toBeDefined()
  expect(mark.attributes).toMatchObject({
    'aria-hidden': 'true',
    focusable: 'false',
    width: '44',
    height: '44',
    viewBox: '0 0 40 40',
    stroke: 'currentColor',
    'stroke-width': '3.5',
    'stroke-linecap': 'round',
    fill: 'none',
  })
  expect(mark.style.background).toBe(dark ? '#d8f6a2' : '#103f36')
  expect(mark.style.color).toBe(dark ? '#103f36' : '#d8f6a2')
  expect(mark.children.map(path => path.attributes.d)).toEqual([
    'M9.5 15v10',
    'M16.5 10v20',
    'M23.5 15v10',
    'M30.5 10v20',
  ])

  const track = findNode(card, node => node.className === 'les-loading-track')
  expect(track).toBeDefined()
  expect(track.attributes['aria-hidden']).toBe('true')
  expect(track.style.width).toBe('148px')
  expect(track.style.height).toBe('3px')

  const indicator = findNode(track, node => node.className === 'les-loading-indicator')
  expect(indicator).toBeDefined()
  expect(indicator.style.height).toBe('100%')
  expect(indicator.style.background).toBe(dark ? '#d8f6a2' : '#103f36')

  const status = findNode(card, node => node.attributes.role === 'status')
  expect(status).toBeDefined()
  expect(status.textContent).toBe(dark ? 'Открываем Реплику…' : 'Загрузка рабочего пространства…')

  const styleNode = loading.children.find(node => node.tag === 'style')
  expect(styleNode.textContent).toContain('@keyframes les-slide')
  expect(styleNode.textContent).toContain('prefers-reduced-motion: reduce')
  expect(styleNode.textContent).not.toContain('180ms')

  pending.resolve({ mountHosted: jest.fn(), unmount: jest.fn() })
  await done
  expect(loading.parent).toBeUndefined()
  expect(frame.style.background).toBe('')
  entry.unmount()
})

test('brand mark uses createElementNS when available', async () => {
  const calls = []
  global.document.createElementNS = (ns, tag) => {
    calls.push([ns, tag])
    return new FakeNode(tag)
  }
  const pending = deferred()
  const entry = setup(pending.promise)
  const element = new FakeNode('div')
  const done = entry.mount(entry.default.default, element)
  await flush()

  expect(calls).toEqual([
    ['http://www.w3.org/2000/svg', 'svg'],
    ['http://www.w3.org/2000/svg', 'path'],
    ['http://www.w3.org/2000/svg', 'path'],
    ['http://www.w3.org/2000/svg', 'path'],
    ['http://www.w3.org/2000/svg', 'path'],
  ])

  pending.resolve({ mountHosted: jest.fn(), unmount: jest.fn() })
  await done
  entry.unmount()
})

test('unmount during a pending mountHosted unmounts intake again once it resolves', async () => {
  const mounting = deferred()
  const roots = new Set()
  const intake = {
    mountHosted: jest.fn(async element => {
      await mounting.promise
      roots.add(element)
    }),
    unmount: jest.fn(() => roots.clear()),
  }
  const entry = setup(intake)
  const element = new FakeNode('div')
  const done = entry.mount(entry.default.default, element)
  await flush()
  expect(intake.mountHosted).toHaveBeenCalledTimes(1)

  entry.unmount()
  expect(element.children).toHaveLength(0)
  expect(intake.unmount).toHaveBeenCalledTimes(1)

  mounting.resolve()
  await done
  expect(intake.unmount).toHaveBeenCalledTimes(2)
  expect(roots.size).toBe(0)
})

test('a completed mount removes the loading status and keeps intake mounted', async () => {
  const intake = { mountHosted: jest.fn(async () => {}), unmount: jest.fn() }
  const entry = setup(intake)
  const element = new FakeNode('div')
  await entry.mount(entry.default.default, element)
  const frame = element.children[0]
  expect(frame.children).toHaveLength(1)
  expect(frame.textContent).not.toContain('Загрузка')
  expect(frame.textContent).not.toContain('Открываем Реплику')
  expect(frame.style.background).toBe('')
  expect(intake.unmount).not.toHaveBeenCalled()
  entry.unmount()
  expect(intake.unmount).toHaveBeenCalledTimes(1)
})

test('an incompatible intake shows its own hint, not the network one', async () => {
  const entry = setup({})
  const element = new FakeNode('div')
  await entry.mount(entry.default.default, element)
  const text = element.textContent
  expect(text).toContain('несовместима с этой страницей')
  expect(text).toContain('Попробуйте обновить страницу немного позже.')
  expect(text).not.toContain('подключение к интернету')
  expect(window.System.delete).toHaveBeenCalledWith(
    `https://static.brojs.ru/meetings-intake/develop/index.js?build=${entry.DEVELOP_SESSION_BUILD}`,
  )
  entry.unmount()
})

test('a failed import shows the network hint and a retry button on a crisp light backdrop', async () => {
  window.location = { pathname: '/les', search: '', hash: '' }
  const entry = setup()
  window.System.import = url => (url === entry.FIRE_SETTINGS_URL ? Promise.resolve({}) : Promise.reject(new Error('503')))
  const element = new FakeNode('div')
  await entry.mount(entry.default.default, element)
  const frame = element.children[0]
  const errorWrapper = frame.children[0]
  expect(errorWrapper.style.background).toBe('#f4f6f0')
  expect(errorWrapper.style.color).toBe('#1f3d2b')
  expect(element.textContent).toContain('Проверьте подключение к интернету')
  expect(element.textContent).toContain('Повторить загрузку')
  entry.unmount()
})

test.each([
  ['https://replica.readmepls.ru/api/', '', true],
  ['https://replica.readmepls.ru/api', '?sandbox=1', false],
  ['https://replica.readmepls.ru/api', '?sandbox=true', false],
  ['/api', '', false],
  [undefined, '', false],
  ['https://other.invalid/api', '', false],
])('connection hint during import for %s %s', async (api, search, expected) => {
  const pending = deferred()
  const entry = setup()
  const element = new FakeNode('div')
  window.location = { origin: 'https://ift-1.brojs.ru', search }
  window.System.import = url => url === entry.FIRE_SETTINGS_URL
    ? Promise.resolve({ getConfigValue: key => key === 'Les.api' ? api : undefined })
    : pending.promise
  const mounted = entry.mount(entry.default.default, element)
  await flush()
  const frame = element.children[0]
  const links = frame.children[0].children.filter(node => node.tag === 'link')
  expect(links).toHaveLength(expected ? 1 : 0)
  if (expected) {
    expect(links[0]).toMatchObject({
      rel: 'preconnect', href: 'https://replica.readmepls.ru', crossOrigin: 'use-credentials',
    })
  }
  pending.resolve({ mountHosted: jest.fn(), unmount: jest.fn() })
  await mounted
  expect(frame.children).toHaveLength(1)
  expect(frame.children[0].children).toHaveLength(0)
  entry.unmount()
})
