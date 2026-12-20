/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/dom'
import entry, { FIRE_SETTINGS_URL, mount, unmount } from '../src/entry'
import fixture from './fixtures/fire-settings.json'

const load = jest.fn()
const evict = jest.fn()
const pinned = 'https://static.brojs.ru/meetings-intake/v1.3.0/index.js'
const settings = {
  getConfigValue: (key: keyof typeof fixture.config) => fixture.config[key],
  getFeatureValue: (app: string, key: string) => (fixture.features[app as keyof typeof fixture.features] as Record<string, unknown> | undefined)?.[key],
  getFeatures: (app: string) => fixture.features[app as keyof typeof fixture.features],
}
const start = () => mount(entry.default, document.body)

function intake() {
  return {
    mountHosted: jest.fn(async (element: HTMLElement) => { element.textContent = 'Мои встречи' }),
    unmount: jest.fn(),
  }
}

beforeEach(() => {
  load.mockReset()
  window.System = { import: load, delete: evict }
})
afterEach(() => {
  unmount()
  history.replaceState(null, '', '/')
  delete window.System
})

test('loads the configured release and passes the workspace settings to intake', async () => {
  const workspace = intake()
  load.mockResolvedValueOnce(settings).mockResolvedValueOnce(workspace)
  const ready = start()
  expect(screen.getByRole('status')).toBeTruthy()
  await ready
  expect(load).toHaveBeenCalledWith(FIRE_SETTINGS_URL)
  expect(load).toHaveBeenCalledWith(pinned)
  expect(workspace.mountHosted).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({
    apiBaseUrl: 'https://replica.readmepls.ru/api',
    moduleUrls: expect.objectContaining({ protocol: 'https://static.brojs.ru/meetings-protocol/v1.2.0/index.js' }),
  }))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByText('Мои встречи')).toBeTruthy()
  unmount()
  expect(screen.queryByText('Мои встречи')).toBeNull()
  expect(workspace.unmount).toHaveBeenCalledTimes(1)
})

test('without Fire settings the develop fallback bypasses stale browser cache', async () => {
  load.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(intake())
  await start()
  expect(load).toHaveBeenCalledWith(expect.stringMatching(/\/meetings-intake\/develop\/index\.js\?build=.+/))
  expect(screen.getByText('Мои встречи')).toBeTruthy()
})

test.each([
  ['incompatible exports', () => load.mockResolvedValueOnce({}), /несовместима/],
  ['unavailable server', () => load.mockRejectedValueOnce(new Error('503')), /не удалось/i],
])('evicts a broken release and recovers after retry for %s', async (_, fail, message) => {
  load.mockResolvedValueOnce(settings)
  fail()
  await start()
  expect(screen.getByRole('alert').textContent).toMatch(message)
  expect(evict).toHaveBeenCalledWith(pinned)
  load.mockResolvedValueOnce(settings).mockResolvedValueOnce(intake())
  fireEvent.click(screen.getByRole('button', { name: /повторить/i }))
  expect(await screen.findByText('Мои встречи')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a late import cannot remount intake after leaving the route', async () => {
  const workspace = intake()
  let resolve!: (value: typeof workspace) => void
  load.mockResolvedValueOnce(settings).mockReturnValueOnce(new Promise(done => { resolve = done }))
  const ready = start()
  await waitFor(() => expect(load).toHaveBeenCalledWith(pinned))
  unmount()
  resolve(workspace)
  await ready
  expect(workspace.mountHosted).not.toHaveBeenCalled()
})

test('releases resources created after navigation away during a pending mount', async () => {
  let finish!: () => void
  const pending = new Promise<void>(resolve => { finish = resolve })
  const roots = new Set<HTMLElement>()
  const mountHosted = jest.fn(async (element: HTMLElement) => { await pending; roots.add(element) })
  load.mockResolvedValueOnce(settings).mockResolvedValueOnce({ mountHosted, unmount: () => roots.clear() })
  const ready = start()
  await waitFor(() => expect(mountHosted).toHaveBeenCalled())
  unmount()
  finish()
  await ready
  expect(roots.size).toBe(0)
  expect(screen.queryByRole('status')).toBeNull()
})

test('a rejected mount is cleaned up even if the remote fails to unmount', async () => {
  const workspace = intake()
  workspace.mountHosted.mockRejectedValueOnce(new Error('mount failed'))
  workspace.unmount.mockImplementation(() => { throw new Error('partial mount') })
  load.mockResolvedValueOnce(settings).mockResolvedValueOnce(workspace)
  await start()
  expect(workspace.unmount).toHaveBeenCalled()
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(evict).toHaveBeenCalledWith(pinned)
})

test.each([
  ['/les', 'https://replica.readmepls.ru/api', 'https://replica.readmepls.ru/'],
  ['/les?sandbox=1', 'https://replica.readmepls.ru/api', undefined],
  ['/les?sandbox=true', 'https://replica.readmepls.ru/api', undefined],
  ['/les#/board', '/api', undefined],
  ['/les', 'https://other.invalid/api', undefined],
] as const)('only preconnects to a trusted external API while opening %s with %s', async (path, api, origin) => {
  history.replaceState(null, '', path)
  load.mockResolvedValueOnce({ getConfigValue: (key: string) => key === 'Les.api' ? api : undefined })
  load.mockImplementationOnce(async () => {
    const connection = document.querySelector<HTMLLinkElement>('link[rel=preconnect]')
    expect(connection?.href).toBe(origin)
    if (origin) expect(connection?.crossOrigin).toBe('use-credentials')
    return intake()
  })
  await start()
  expect(screen.getByText('Мои встречи')).toBeTruthy()
  expect(document.querySelector('link[rel=preconnect]')).toBeNull()
})
