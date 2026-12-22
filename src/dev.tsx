import 'systemjs/dist/system.js'
import app, { FIRE_SETTINGS_URL, mount } from './entry'

window.System?.set?.(FIRE_SETTINGS_URL, {})
const root = document.getElementById('app')
if (!root) throw new Error('Root element #app not found')
mount(app.default, root)
