# Stage 1 — build
FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_BACKEND_URL=
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL

COPY package.json package-lock.json* ./
RUN npm install

COPY . .
RUN npm run build

# Stage 2 — serve static files
FROM node:22-alpine

COPY --from=builder /app/dist /app/dist

EXPOSE 3000

CMD ["npx", "--yes", "serve", "-s", "/app/dist", "-l", "3000"]
