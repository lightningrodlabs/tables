import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // ui/src/board.ts takes only `reorder` from this package, whose index loads Svelte components.
  resolve: { alias: { 'svelte-dnd-list': fileURLToPath(new URL('../node_modules/svelte-dnd-list/funcs.js', import.meta.url)) } },
  test: {
    // One file at a time, each in its own worker: the Syn stores of moss-search.test.ts poll
    // until their thread ends, which must not reach into the next file.
    minThreads: 1,
    maxThreads: 1,
    testTimeout: 60*1000*3, // 3  mins
    // moss-search.test.ts imports the UI's search code. These packages import their own
    // files without an extension, which only a bundler resolves.
    deps: { inline: [/@holochain-syn\//, /@holochain-open-dev\/(stores|utils|profiles|elements)/] },
  },
})
