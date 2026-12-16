import { defineServerAuth } from '@nuxtjs/better-auth/config';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { username } from 'better-auth/plugins';
import { db } from './db';
import * as schema from './schema';

export default defineServerAuth(({ requestOrigin }) => {
  const isHttps = Boolean(requestOrigin?.startsWith('https://'));
  const configuredAppUrl = process.env.APP_URL?.trim();
  const trustedOrigins = [
    ...(configuredAppUrl ? [configuredAppUrl] : []),
    ...(requestOrigin ? [requestOrigin] : []),
  ];

  return {
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema,
    }),
    plugins: [username()],
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
    },
    ...(trustedOrigins.length > 0 ? { trustedOrigins } : {}),
    advanced: {
      useSecureCookies: isHttps,
      ...(isHttps
        ? {
            defaultCookieAttributes: {
              sameSite: 'none',
              secure: true,
              partitioned: true,
            },
          }
        : {}),
    },
  };
});
