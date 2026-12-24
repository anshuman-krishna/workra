import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/errors.js';
import { globalLimiter } from './middlewares/limits.js';
import { adminRoutes } from './routes/admin.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { itemRoutes } from './routes/item.routes.js';
import { meRoutes } from './routes/me.routes.js';
import { publicRoutes } from './routes/public.routes.js';
import { roomRoutes } from './routes/room.routes.js';
import { sessionRoutes } from './routes/session.routes.js';
import { counters } from './utils/counters.js';
import { loggablePath, logger } from './utils/logger.js';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        return res.statusCode >= 400 ? 'warn' : 'debug';
      },
      serializers: {
        req: (req: { method: string; url: string }) => ({
          method: req.method,
          path: loggablePath(req.url),
        }),
        res: (res: { statusCode: number }) => ({ status: res.statusCode }),
      },
    }),
  );
  app.use((_req, _res, next) => {
    counters.requests += 1;
    next();
  });

  // this only ever serves json and downloads, so nothing it returns may load or frame anything.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      // the web app can live on another origin and downloads files from here.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
      // helmet's version speaks for every subdomain too. that is for whoever does the https.
      strictTransportSecurity: false,
    }),
  );
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      exposedHeaders: ['Content-Disposition', 'Retry-After'],
      maxAge: 600,
    }),
  );
  app.use(globalLimiter);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(publicRoutes);
  api.use('/auth', authRoutes);
  api.use('/users/me', meRoutes);
  api.use('/rooms', roomRoutes);
  api.use('/sessions', sessionRoutes);
  api.use('/admin', adminRoutes);
  api.use(itemRoutes);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
