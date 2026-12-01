import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { IMAGES_DIR, REPO_DIR, ROOT_DIR } from './db.mjs';
import questionsRouter from './routes/questions.mjs';
import wrongbookRouter from './routes/wrongbook.mjs';
import statsRouter from './routes/stats.mjs';
import aiRouter from './routes/ai.mjs';
import settingsRouter from './routes/settings.mjs';
import backupRouter from './routes/backup.mjs';

const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || LOCAL_ORIGIN_RE.test(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
    })
  );
  app.use(express.json({ limit: '10mb' }));

  // Serve question & formula images from local cache or cloned repo
  app.get('/api/images/*', (req, res) => {
    let relPath = '';
    try {
      relPath = decodeURIComponent(req.params[0] || '');
    } catch {
      return res.status(400).end();
    }
    if (!relPath) {
      return res.status(400).end();
    }
    for (const baseDir of [IMAGES_DIR, path.join(REPO_DIR, '90-图片')]) {
      const resolvedBase = path.resolve(baseDir);
      const resolvedTarget = path.resolve(resolvedBase, relPath);
      if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
        return res.status(400).end();
      }
      if (fs.existsSync(resolvedTarget) && fs.statSync(resolvedTarget).isFile()) {
        return res.sendFile(resolvedTarget);
      }
    }
    return res.status(404).end();
  });

  app.use('/api/questions', questionsRouter);
  app.use('/api/wrongbook', wrongbookRouter);
  app.use('/api/stats', statsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/backup', backupRouter);

  // Harbor runtime health & graceful shutdown contract
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'xingce-quest' });
  });

  app.post('/api/shutdown', (req, res) => {
    const origin = req.headers.origin;
    if (origin && !LOCAL_ORIGIN_RE.test(origin)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    res.json({ ok: true });
    setTimeout(() => process.exit(0), 100);
  });

  // Serve built frontend when client/dist exists
  const clientDist = path.join(ROOT_DIR, 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    const status = err.status || err.statusCode || (err.message === 'Origin not allowed by CORS' ? 403 : 500);
    res.status(status).json({ error: err.message || '服务器内部错误' });
  });

  return app;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3001;
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`[XingceQuest] Backend server listening on http://127.0.0.1:${PORT}`);
  });
}
