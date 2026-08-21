import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    // A fixed, valid (32+ char) JWT_SECRET so every test file that imports
    // src/lib/auth.ts at module scope gets a working module by default.
    // Tests that specifically exercise the missing/short-secret guard
    // override process.env.JWT_SECRET themselves and restore it afterward.
    env: {
      JWT_SECRET: 'test-only-secret-do-not-use-in-production-0123456789',
    },
  },
});
