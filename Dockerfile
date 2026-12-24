FROM node:20-alpine

WORKDIR /app

COPY package.json index.mjs LICENSE ./

ENTRYPOINT ["node", "index.mjs"]
