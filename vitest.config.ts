import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 'node', not 'jsdom', deliberately.
    //
    // Every test in Phase 1-2 is pure logic: the reducer, the scene config
    // assertions, the tween maths. None of it touches the DOM, and running them
    // in node is both faster and avoids a real breakage: jsdom 31 pulls in
    // undici, whose decompress interceptor throws
    // "Cannot read properties of undefined (reading 'bind')" on Node 22.12.0,
    // which takes down the whole worker before a single test runs.
    //
    // Component tests opt in per file with a
    //   // @vitest-environment happy-dom
    // docblock at the top. jsdom was removed from the project entirely: jsdom 31
    // pulls undici, whose decompress interceptor throws
    // "Cannot read properties of undefined (reading 'bind')" on Node 22.12.0 and
    // kills the worker before a single test runs. happy-dom has no undici
    // dependency, is markedly faster, and covers everything these component
    // tests need (they assert DOM text and fire pointer events; they do not
    // exercise fetch, canvas or layout).
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    restoreMocks: true,
    // Filters out Motion's AbortError rejections under happy-dom, and nothing
    // else. See the file for why that is narrower than it could be.
    setupFiles: ['test/setup.ts'],
  },
})
