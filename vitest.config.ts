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
    // Component tests arriving in Phase 5 opt in per file with a
    //   // @vitest-environment jsdom
    // docblock at the top. If jsdom is still broken on the pinned Node at that
    // point, the fix is to raise Node or pin jsdom down, not to abandon jsdom.
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    restoreMocks: true,
  },
})
