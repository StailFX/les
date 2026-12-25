import { createElement, createSvgElement } from './domBuilder'
import { DARK_BACKDROP, INK, LIME, MUTED_INK, PINE, SHELL_BACKGROUND, WHITE } from './theme'

const MARK_PATHS = ['M9.5 15v10', 'M16.5 10v20', 'M23.5 15v10', 'M30.5 10v20'] as const
const MARK_ATTRS: Record<string, string> = {
  'aria-hidden': 'true',
  focusable: 'false',
  width: '44',
  height: '44',
  viewBox: '0 0 40 40',
  stroke: 'currentColor',
  'stroke-width': '3.5',
  'stroke-linecap': 'round',
  fill: 'none',
}

const LOADING_STYLES = `
  @keyframes les-slide {
    from { transform: translateX(0); }
    to { transform: translateX(100px); }
  }
  .les-loading-indicator {
    width: 48px;
    animation: les-slide 1.1s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
  }
  @media (prefers-reduced-motion: reduce) {
    .les-loading-indicator { animation: none; transform: none; width: 100%; opacity: 0.72; }
  }
`

function createBrandMark(dark: boolean): SVGElement | HTMLElement {
  const mark = createSvgElement('svg')
  for (const [attr, value] of Object.entries(MARK_ATTRS)) mark.setAttribute(attr, value)
  Object.assign(mark.style, {
    flex: 'none',
    borderRadius: '29%',
    background: dark ? LIME : PINE,
    color: dark ? PINE : LIME,
    boxShadow: dark
      ? '0 8px 24px -8px rgba(216, 246, 162, 0.4)'
      : '0 8px 24px -8px rgba(16, 63, 54, 0.28)',
  })
  for (const d of MARK_PATHS) {
    const path = createSvgElement('path')
    path.setAttribute('d', d)
    mark.append(path)
  }
  return mark
}

export function createLoadingView(dark: boolean): HTMLDivElement {
  const brand = createElement(
    'div',
    { display: 'inline-flex', alignItems: 'center', gap: '12px', fontSize: '24px', fontWeight: '720', lineHeight: '1.1', letterSpacing: '-0.045em' },
    [createBrandMark(dark), createElement('span', {}, ['Реплика'])],
  )

  const indicator = createElement('div', { height: '100%', borderRadius: '999px', background: dark ? LIME : PINE })
  indicator.className = 'les-loading-indicator'

  const track = createElement(
    'div',
    { width: '148px', height: '3px', borderRadius: '999px', overflow: 'hidden', background: dark ? 'rgba(216, 246, 162, 0.18)' : 'rgba(16, 63, 54, 0.12)' },
    [indicator],
  )
  track.className = 'les-loading-track'
  track.setAttribute('aria-hidden', 'true')

  const status = createElement(
    'p',
    { margin: '0', fontSize: '13.5px', lineHeight: '1.4', fontWeight: '500', color: dark ? 'rgba(211, 226, 220, 0.82)' : MUTED_INK },
    [dark ? 'Открываем Реплику…' : 'Загрузка рабочего пространства…'],
  )
  status.setAttribute('role', 'status')

  const card = createElement('div', { display: 'grid', justifyItems: 'center', gap: '18px', textAlign: 'center' }, [brand, track, status])
  card.className = 'les-loading-card'

  return createElement(
    'div',
    {
      position: 'fixed',
      inset: '0',
      zIndex: '10',
      display: 'grid',
      placeItems: 'center',
      padding: '24px',
      boxSizing: 'border-box',
      background: dark ? DARK_BACKDROP : SHELL_BACKGROUND,
      color: dark ? WHITE : INK,
    },
    [createElement('style', {}, [LOADING_STYLES]), card],
  )
}
