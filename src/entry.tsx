import type { ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Screen from './Screen'
export default { default: Screen }
let root: Root | undefined
export function mount(Component: ComponentType, element: HTMLElement) {
  unmount()
  root = createRoot(element)
  root.render(<Component />)
}
export function unmount() {
  root?.unmount()
  root = undefined
}
