import dotenv from 'dotenv';
dotenv.config();

export const env = {
  port: process.env.PORT || 5000,
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').trim().replace(/\/+$/, ''),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || 'dev-secret-change-me').trim(),
  sitePin: (process.env.SITE_PIN ?? '123456').trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: (process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/accounts/oauth/callback').trim(),
  autoSwitchThresholdGb: parseFloat(process.env.AUTO_SWITCH_THRESHOLD_GB || '14.5'),
};

export const isDbConfigured = () => Boolean(env.databaseUrl && env.databaseUrl.startsWith('postgres'));
export const isGoogleConfigured = () => Boolean(env.googleClientId && env.googleClientSecret);
