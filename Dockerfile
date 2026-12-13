FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000

# devDependencies (vite, typescript, tsx) are needed to build and to run the server (tsx).
COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY tsconfig.json ./
COPY shared ./shared
COPY server ./server
COPY web ./web
COPY content ./content
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]
