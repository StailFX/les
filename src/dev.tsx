import 'systemjs/dist/system.js'
import app, { FIRE_SETTINGS_URL, mount } from './entry'

window.System?.set?.(FIRE_SETTINGS_URL, {})
mount(app.default, document.getElementById('app')!)
