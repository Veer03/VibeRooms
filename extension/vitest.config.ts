import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __VIBEROOMS_SERVER_URL__: JSON.stringify('http://localhost:4000'),
  },
  test: {
    environment: 'jsdom',
  },
});
