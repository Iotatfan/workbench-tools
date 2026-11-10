import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    restoreMocks: true,
    // Mocked API tests must not inherit a developer's deployment origin.
    env: { VITE_API_BASE_URL: '' },
  },
});
