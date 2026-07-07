FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
RUN addgroup -S agent && adduser -S agent -G agent
USER agent
CMD ["node", "scheduler.js"]
