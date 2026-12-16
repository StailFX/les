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

test('pending import shows a status and a thin indicator without placeholder cards', async () => {
  const pending = deferred()
  const entry = setup(pending.promise)
  const element = new FakeNode('div')
  const done = entry.mount(entry.default.default, element)
  await flush()

  const frame = element.children[0]
  expect(frame.style.background).toBe('#f4f6f0')
  const loading = frame.children[0]
  const status = loading.children.find(node => node.attributes.role === 'status')
  expect(status.textContent).toBe('Загрузка рабочего пространства…')
  const indicator = loading.children.find(node => node.attributes['aria-hidden'] === 'true')
  expect(indicator.style.height).toBe('2px')
  expect(indicator.children).toHaveLength(0)
  expect(loading.children.filter(node => node.tag !== 'style')).toEqual([status, indicator])

  pending.resolve({ mountHosted: jest.fn(), unmount: jest.fn() })
  await done
  expect(loading.parent).toBeUndefined()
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

test('a failed import shows the network hint and a retry button', async () => {
  const entry = setup()
  window.System.import = url => (url === entry.FIRE_SETTINGS_URL ? Promise.resolve({}) : Promise.reject(new Error('503')))
  const element = new FakeNode('div')
  await entry.mount(entry.default.default, element)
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
