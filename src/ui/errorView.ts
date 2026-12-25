import { createElement } from './domBuilder'
import { HINT_INK, LINE, PINE, SHELL_BACKGROUND, WHITE } from './theme'

export function createErrorView(message: string, hintText: string, onRetry: () => void): HTMLDivElement {
  const text = createElement('p', { margin: '0', fontSize: '16px', lineHeight: '24px', fontWeight: '600' }, [message])
  text.setAttribute('role', 'alert')

  const hint = createElement('p', { margin: '0', fontSize: '14px', lineHeight: '20px', color: HINT_INK }, [hintText])

  const button = createElement(
    'button',
    {
      justifySelf: 'start',
      minHeight: '40px',
      padding: '0 18px',
      border: '0',
      borderRadius: '10px',
      background: PINE,
      color: WHITE,
      font: 'inherit',
      fontWeight: '600',
      cursor: 'pointer',
    },
    ['Повторить загрузку'],
  )
  button.type = 'button'
  button.addEventListener('click', onRetry, { once: true })

  const card = createElement(
    'div',
    {
      maxWidth: '440px',
      width: '100%',
      background: WHITE,
      border: `1px solid ${LINE}`,
      borderRadius: '14px',
      padding: '24px',
      display: 'grid',
      gap: '12px',
      boxSizing: 'border-box',
    },
    [text, hint, button],
  )

  return createElement(
    'div',
    {
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      padding: '24px 16px',
      boxSizing: 'border-box',
      background: SHELL_BACKGROUND,
      color: PINE,
    },
    [card],
  )
}
