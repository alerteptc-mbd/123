FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY lib ./lib
COPY public ./public
ENV PORT=3000 DATA_FILE=/data/db.json TZ=Asia/Ho_Chi_Minh
VOLUME /data
EXPOSE 3000
CMD ["node", "server.js"]
