import { mergeConfig } from 'vite';
import base from '../ui/vite.config';

// The UI's own Vite configuration on a port of its own and without hot reload,
// so a test run does not collide with a development server.
export default mergeConfig(base, {
  server: {
    host: '127.0.0.1',
    port: Number(process.env.E2E_UI_PORT ?? 5611),
    strictPort: true,
    hmr: false,
  },
});
