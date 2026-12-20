declare global {
  type LesSystemLoader = {
    import<T>(url: string): Promise<T>
    delete?(url: string): boolean
    set?(url: string, module: object): unknown
  }
  interface Window {
    System?: LesSystemLoader
    fireReady: Promise<unknown>
    intakeEvents: Array<{ type: string; [key: string]: unknown }>
  }
}
export {}
