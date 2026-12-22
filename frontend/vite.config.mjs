import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { PORT = '3000' } = loadEnv(mode, process.cwd(), 'PORT');
  return {
    server: {
      proxy: {
        '^/(auth|products|categories|warehouses|inventory|stock|orders|users|health|docs|openapi[.]json)(/|[?]|$)':
          'http://127.0.0.1:' + PORT,
      },
    },
  };
});
