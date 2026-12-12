FROM node:24-bookworm-slim

WORKDIR /app
COPY --chown=node:node *.mjs ./
RUN mkdir -p /data && chown node:node /data

ENV MYDOC_HOST=0.0.0.0
ENV MYDOC_TEST_VISIT_PROTOCOL_DB=/data/protocol.sqlite

USER node
EXPOSE 8090
VOLUME ["/data"]
CMD ["node", "server.mjs"]
