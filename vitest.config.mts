import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Même alias que tsconfig.json (« @/ » = racine du projet) pour tester les routes et modules serveur.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
  },
});
