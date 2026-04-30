# Chromium + system libs from Playwright image; skip npm postinstall browser download.
FROM mcr.microsoft.com/playwright:v1.58.2-jammy

WORKDIR /app

COPY package.json server.mjs ./
RUN npm install --omit=dev --ignore-scripts \
  && chown -R pwuser:pwuser /app

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

USER pwuser

HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
