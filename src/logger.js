const fs = require('fs');
const path = require('path');
const winston = require('winston');
const { config } = require('./config');

if (!fs.existsSync(config.log.dir)) {
  fs.mkdirSync(config.log.dir, { recursive: true });
}

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack }) => {
    return `[${timestamp}] [${level.toUpperCase()}] ${stack || message}`;
  })
);

const logger = winston.createLogger({
  level: config.log.level,
  format: logFormat,
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({
      filename: path.join(config.log.dir, 'combined.log'),
    }),
    new winston.transports.File({
      filename: path.join(config.log.dir, 'error.log'),
      level: 'error',
    }),
  ],
  exceptionHandlers: [
    new winston.transports.File({ filename: path.join(config.log.dir, 'exceptions.log') }),
  ],
  rejectionHandlers: [
    new winston.transports.File({ filename: path.join(config.log.dir, 'rejections.log') }),
  ],
});

module.exports = logger;
