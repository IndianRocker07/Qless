import pino from 'pino';
import { env } from '../env';

const pretty = env.NODE_ENV === 'development';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? (process.env.LOG_LEVEL ?? 'silent') : env.LOG_LEVEL,
  redact: ['req.headers.authorization', 'phone', '*.phone', 'otp'],
  ...(pretty ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } } } : {}),
});
export type Logger = typeof logger;
