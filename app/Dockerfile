# One image for the whole app: Express serves the API, socket.io, and the built React frontend.

# Stage 1: build the frontend
FROM node:22-alpine AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: backend with the built frontend in ./public
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev
COPY backend/src/ ./src/
COPY --from=frontend /frontend/dist ./public
USER node
# Cloud Run sets PORT (8080 by default).
CMD ["node", "src/index.js"]
