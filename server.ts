import path from 'path';
import express from 'express';
import { fileURLToPath } from 'url';
import { app } from './server/app.js';
import { scheduler } from './server/scheduler/scheduler.js';
import { worker } from './server/worker.js';
import { closePdfBrowser } from './server/services/cv-render.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distPath = path.resolve(__dirname, 'dist');

// Serve static assets in production
app.use(express.static(distPath));

app.get('*', (_req, res, next) => {
  if (_req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Career Lake Fullstack Server running on port ${PORT}`);
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully...`);

  scheduler.stop();
  worker.stopScheduler();

  const forceTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  await Promise.allSettled([
    closePdfBrowser(),
    new Promise<void>((resolve) => server.close(() => resolve())),
  ]);

  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
