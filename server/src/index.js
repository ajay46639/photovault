import express from 'express';
import cors from 'cors';
import { env, isDbConfigured, isGoogleConfigured } from './config/env.js';
import { query } from './db/pool.js';
import { ensureSchema } from './db/migrate.js';
import { requireAuth } from './middleware/auth.js';
import { requireAccessGuard } from './middleware/accessGuard.js';
import authRouter from './routes/auth.js';
import accountsRouter from './routes/accounts.js';
import mediaRouter from './routes/media.js';
import syncRouter from './routes/sync.js';
import pickerRouter from './routes/picker.js';

const app = express();

app.use(
  cors({
    origin: env.clientUrl,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-access-pin'],
  })
);
app.use(express.json());

async function healthHandler(req, res) {
  let dbStatus = 'not_configured';
  if (isDbConfigured()) {
    try {
      await query('SELECT 1');
      dbStatus = 'connected';
    } catch (err) {
      dbStatus = `error: ${err.message}`;
    }
  }

  res.json({
    status: 'ok',
    database: dbStatus,
    googleOAuth: isGoogleConfigured() ? 'configured' : 'not_configured',
    quotaStrategy: 'dynamic_5pct_or_500mb',
  });
}

app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

app.use('/api/auth', requireAccessGuard, authRouter);
app.use('/api/accounts', accountsRouter);
app.use('/api/media', requireAccessGuard, requireAuth, mediaRouter);
app.use('/api/sync', requireAccessGuard, requireAuth, syncRouter);
app.use('/api/picker', requireAccessGuard, requireAuth, pickerRouter);

app.use('/api', (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
});

// Ensure Express/Multer/body-parser errors always return JSON rather than HTML
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: err.message || 'Internal server error' });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

if (isDbConfigured()) {
  ensureSchema().catch((err) => {
    console.error('Failed to ensure database schema on startup:', err.message);
  });
}

app.listen(env.port, () => {
  console.log(`PhotoVault API listening on port ${env.port}`);
  console.log(`Active CLIENT_URL: ${env.clientUrl}`);
  console.log(`Active GOOGLE_REDIRECT_URI: ${env.googleRedirectUri}`);
  console.log(`AP Master Vault: ${env.accessControlUrl} (appId: ${env.appId})`);
});
