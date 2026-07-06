FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./

RUN npm install --omit=dev && npm cache clean --force

COPY src ./src

RUN mkdir -p /app/data /app/logs

RUN chown -R node:node /app
USER node

ENV NODE_ENV=production

VOLUME ["/app/data", "/app/logs"]

CMD ["node", "src/index.js"]
