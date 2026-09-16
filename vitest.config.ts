import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 15000,
    hookTimeout: 15000,
    // These tests share one real MySQL database and each test file wipes
    // its tables before running. Running files in parallel would let two
    // files stomp on each other's data mid-test, so we force them to run
    // one after another instead.
    fileParallelism: false,
  },
});