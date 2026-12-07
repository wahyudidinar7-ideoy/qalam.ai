import express from 'express';
import path from 'path';
import type { ServerCapabilities } from './server/createApp';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();

async function startServer() {
  const appModuleUrl = new URL('./server/createApp.ts', import.meta.url).href;
  const { createApiApp } = (await import(appModuleUrl)) as {
    createApiApp: () => { app: express.Express; capabilities: ServerCapabilities };
  };
  const { app } = createApiApp();

  // Vite middleware in dev, static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QALAM AI Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
