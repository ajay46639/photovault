import express from 'express';
import cors from 'cors';
import { env, isDbConfigured, isGoogleConfigured } from './config/env.js';
import { query } from './db/pool.js';
import accountsRouter from './routes/accounts.js';
import mediaRouter from './routes/media.js';
import syncRouter from './routes/sync.js';
import pickerRouter from './routes/picker.js';

const app = express();

app.use(cors({ origin: env.clientUrl }));
app.use(express.json());

app.get('/api/health', async (req, res) => {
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
    autoSwitchThresholdGb: env.autoSwitchThresholdGb,
  });
});

app.use('/api/accounts', accountsRouter);
app.use('/api/media', mediaRouter);
app.use('/api/sync', syncRouter);
app.use('/api/picker', pickerRouter);

app.listen(env.port, () => {
  console.log(`PhotoVault API running at http://localhost:${env.port}`);
});
