import { DARK_BACKDROP, LINE, PINE, SHELL_BACKGROUND } from './backdrop'
import { el, svgEl } from './domHelpers'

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

function brandMark(dark: boolean): SVGElement | HTMLElement {
  const mark = svgEl('svg')
  for (const [attr, value] of Object.entries(MARK_ATTRS)) mark.setAttribute(attr, value)
  Object.assign(mark.style, {
    flex: 'none',
    borderRadius: '29%',
    background: dark ? '#d8f6a2' : PINE,
    color: dark ? PINE : '#d8f6a2',
    boxShadow: dark
      ? '0 8px 24px -8px rgba(216, 246, 162, 0.4)'
      : '0 8px 24px -8px rgba(16, 63, 54, 0.28)',
  })
  for (const d of MARK_PATHS) {
    const path = svgEl('path')
    path.setAttribute('d', d)
    mark.append(path)
  }
  return mark
}

export function loadingView(dark: boolean): HTMLDivElement {
  const brand = el(
    'div',
    { display: 'inline-flex', alignItems: 'center', gap: '12px', fontSize: '24px', fontWeight: '720', lineHeight: '1.1', letterSpacing: '-0.045em' },
    [brandMark(dark), el('span', {}, ['Реплика'])],
  )

  const indicator = el('div', { height: '100%', borderRadius: '999px', background: dark ? '#d8f6a2' : PINE })
  indicator.className = 'les-loading-indicator'

  const track = el(
    'div',
    { width: '148px', height: '3px', borderRadius: '999px', overflow: 'hidden', background: dark ? 'rgba(216, 246, 162, 0.18)' : 'rgba(16, 63, 54, 0.12)' },
    [indicator],
  )
  track.className = 'les-loading-track'
  track.setAttribute('aria-hidden', 'true')

  const status = el(
    'p',
    { margin: '0', fontSize: '13.5px', lineHeight: '1.4', fontWeight: '500', color: dark ? 'rgba(211, 226, 220, 0.82)' : '#526961' },
    [dark ? 'Открываем Реплику…' : 'Загрузка рабочего пространства…'],
  )
  status.setAttribute('role', 'status')

  const card = el('div', { display: 'grid', justifyItems: 'center', gap: '18px', textAlign: 'center' }, [brand, track, status])
  card.className = 'les-loading-card'

  return el(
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
      color: dark ? '#ffffff' : '#172e29',
    },
    [el('style', {}, [LOADING_STYLES]), card],
  )
}

export function errorView(message: string, hintText: string, retry: () => void): HTMLDivElement {
  const text = el('p', { margin: '0', fontSize: '16px', lineHeight: '24px', fontWeight: '600' }, [message])
  text.setAttribute('role', 'alert')
  const hint = el('p', { margin: '0', fontSize: '14px', lineHeight: '20px', color: '#4b5b50' }, [hintText])
  const button = el(
    'button',
    { justifySelf: 'start', minHeight: '40px', padding: '0 18px', border: '0', borderRadius: '10px', background: PINE, color: '#fff', font: 'inherit', fontWeight: '600', cursor: 'pointer' },
    ['Повторить загрузку'],
  )
  button.type = 'button'
  button.addEventListener('click', retry, { once: true })
  const card = el('div', { maxWidth: '440px', width: '100%', background: '#fff', border: `1px solid ${LINE}`, borderRadius: '14px', padding: '24px', display: 'grid', gap: '12px', boxSizing: 'border-box' }, [text, hint, button])
  return el('div', { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px 16px', boxSizing: 'border-box', background: SHELL_BACKGROUND, color: PINE }, [card])
}
