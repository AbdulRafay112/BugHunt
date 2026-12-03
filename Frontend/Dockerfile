FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --chown=node:node next.config.mjs jsconfig.json ./
COPY --chown=node:node public ./public
COPY --chown=node:node src ./src
RUN chown node:node /app
USER node
RUN npm run build
EXPOSE 3000
CMD ["npm", "start", "--", "--hostname", "0.0.0.0"]
