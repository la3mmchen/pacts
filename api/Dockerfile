FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
RUN mkdir -p /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3011 DATA_DIR=/data
EXPOSE 3011
# Node 24 runs TypeScript directly, so there is no build step.
CMD ["node", "src/index.ts"]
