import dotenv from 'dotenv';
dotenv.config();

export const env = {
  port: process.env.PORT || 5000,
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').trim().replace(/\/+$/, ''),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || 'dev-secret-change-me').trim(),
  accessControlUrl: (
    process.env.ACCESS_CONTROL_URL || 'https://project-admin-ashen.vercel.app'
  )
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/, ''),
  appId: (process.env.APP_ID || 'photovault').trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: (process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/accounts/oauth/callback').trim(),
};

export const isDbConfigured = () => Boolean(env.databaseUrl && env.databaseUrl.startsWith('postgres'));
export const isGoogleConfigured = () => Boolean(env.googleClientId && env.googleClientSecret);
