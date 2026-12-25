export const SHELL_BACKGROUND = '#f4f6f0'
export const DARK_BACKDROP =
  'radial-gradient(ellipse at 86% 28%, #1d5a48 0%, transparent 48%), ' +
  'radial-gradient(ellipse at 12% 105%, #185044 0%, transparent 47%), ' +
  'linear-gradient(118deg, #082b25 20%, #092e27 68%, #08231f)'
export const PINE = '#103f36'
export const LIME = '#d8f6a2'
export const INK = '#172e29'
export const MUTED_INK = '#526961'
export const HINT_INK = '#4b5b50'
export const WHITE = '#ffffff'
export const LINE = '#dfe3d6'
export const FONT_STACK = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

export function applyFrameBackdrop(frame: HTMLElement, dark: boolean): void {
  frame.style.background = dark ? DARK_BACKDROP : SHELL_BACKGROUND
  frame.style.color = dark ? WHITE : PINE
}

export function clearFrameBackdrop(frame: HTMLElement): void {
  frame.style.background = ''
  frame.style.color = ''
}
