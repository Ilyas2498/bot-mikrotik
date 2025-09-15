FROM node:18-alpine

WORKDIR /usr/src/app

# install bash for convenience (optional)
RUN apk add --no-cache --update bash

COPY package.json package-lock.json* ./
RUN npm install --production

COPY . .

# create log dir
RUN mkdir -p /usr/src/app/logs

EXPOSE 3000

CMD ["node", "src/index.js"]
