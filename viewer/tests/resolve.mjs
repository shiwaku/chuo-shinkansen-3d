// CLI only. Resolve the same data and TypeScript imports as the public Vite build.
import { registerHooks } from 'node:module'

registerHooks({
  resolve(id, context, next) {
    if (id === '#model') id = new URL('../../data/model.json', import.meta.url).href
    if (id.endsWith('.json')) return { ...next(id, context), importAttributes: { type: 'json' } }
    return next(['./route', './terrain-tiles', './geology'].includes(id) ? id + '.ts' : id, context)
  },
})
