// Promt notes — host half.
// Registers the JSON API on the DSH web server and owns the single file store.
// No network access, no files outside $DSH_HOME/promt-notes.

import { createStore } from './lib/store.mjs'
import { registerRoutes } from './lib/http.mjs'

export const name = 'promt-notes'

// No hard host service dependencies: the plugin stays loadable in headless
// profiles without a web server, and the route callback is skipped there.
export const inject = []

export function apply(ctx) {
  const logger = typeof ctx.logger === 'function' ? ctx.logger('promt-notes') : ctx.logger
  const log = (...args) => {
    try {
      const method = logger && (logger.info || logger.debug || logger.log)
      if (method) method.apply(logger, args)
    } catch {
      // Logging must never break request handling.
    }
  }

  const store = createStore({ log })

  // Both services are required before any route is exposed: Connection applies
  // DSH's Host/Origin fence and browser-cookie authentication to our routes.
  // Without it there is no safe public HTTP surface, so the callback is skipped
  // in headless compositions that lack one.
  ctx.inject(['webServer', 'connection'], (webCtx) => {
    webCtx.effect(
      () => registerRoutes(webCtx.webServer, webCtx.connection, store, log),
      'promt-notes: http routes',
    )
  })

  // Best-effort flush of the write queue during plugin unload. Writes are
  // serialized already; this simply gives an in-flight write a chance to end.
  ctx.effect(
    () => () => {
      store.flush().catch(() => {})
    },
    'promt-notes: flush writes',
  )
}
