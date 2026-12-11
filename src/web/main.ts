import { webApi } from './webApi'

// The same React app as the desktop version; only the `window.api` implementation differs.
;(window as any).api = webApi
;(window as any).__IP_WEB__ = true
import('../renderer/src/main')
