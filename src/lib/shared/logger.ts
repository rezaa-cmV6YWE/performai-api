import pino, { type LoggerOptions } from 'pino';
import pretty from 'pino-pretty';

const env = process.env.NODE_ENV;
const isProduction = env === 'production';
const defaultLevel = env === 'test' ? 'silent' : isProduction ? 'info' : 'debug';

const options: LoggerOptions = {
  level: process.env.LOG_LEVEL ?? defaultLevel,
  redact: {
    // err.path: Bun fetch network errors carry the full URL, query (tokens) included.
    paths: ['password', 'cookie', '*.password', '*.cookie', 'err.path'],
    censor: '[redacted]',
  },
};

/** JSON lines in production; pretty-printed in-process (no worker transport) elsewhere. */
export const logger = isProduction
  ? pino(options)
  : pino(
      options,
      pretty({ colorize: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' })
    );

export type Logger = typeof logger;
