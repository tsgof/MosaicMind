export type LogContext = Record<string, string | number | boolean | null | undefined>;

const sensitiveKey = /key|token|secret|password|credential|prompt|response|content|body/i;

function write(level: 'debug' | 'info' | 'warn' | 'error', message: string, context?: LogContext): void {
  const safeContext = context
    ? Object.fromEntries(Object.entries(context).filter(([key]) => !sensitiveKey.test(key)))
    : undefined;
  const line = JSON.stringify({
    level,
    message,
    context: safeContext,
    at: new Date().toISOString(),
  });
  switch (level) {
    case 'debug':
      console.debug(line);
      break;
    case 'info':
      console.info(line);
      break;
    case 'warn':
      console.warn(line);
      break;
    case 'error':
      console.error(line);
      break;
  }
}

export const logger = {
  debug: (message: string, context?: LogContext) => {
    if (appEnvironment === 'development') write('debug', message, context);
  },
  info: (message: string, context?: LogContext) => write('info', message, context),
  warn: (message: string, context?: LogContext) => write('warn', message, context),
  error: (message: string, context?: LogContext) => write('error', message, context),
};
import { appEnvironment } from './env';
