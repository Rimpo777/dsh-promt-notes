// Aggregator so that `node --test tests/` works on Node versions that require
// an explicit entry file instead of expanding a directory argument.
import './store.test.mjs'
import './http.test.mjs'
import './manifest.test.mjs'
import './client-load.test.mjs'
import './client-behavior.test.mjs'
