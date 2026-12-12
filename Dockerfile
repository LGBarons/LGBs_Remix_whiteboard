# ==========================================================
# STAGE 1: Build Phase
# ==========================================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency configuration files first for efficient docker layer caching
COPY package*.json ./

# Install all dependencies (including devDependencies required for building)
RUN npm ci || npm install

# Copy the entire workspace code to build
COPY . .

# Build the client-side SPA bundle and compile the backend Express server
RUN npm run build

# ==========================================================
# STAGE 2: Production Execution Phase
# ==========================================================
FROM node:20-alpine AS runner

WORKDIR /app

# Set the production environment flag
ENV NODE_ENV=production
ENV PORT=3000

# Copy package metadata files
COPY package*.json ./

# Install ONLY production dependencies to keep the image slim and secure
RUN (npm ci --omit=dev || npm install --omit=dev) && npm cache clean --force

# Copy the built production assets and compiled server bundle from builder stage
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/bgblue.png ./bgblue.png
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

# Create persistent storage directories for whiteboard data and upload directories.
# These MUST be mounted as persistent volumes in Coolify or Docker Compose to avoid data loss.
RUN mkdir -p /app/data /app/uploads

# Expose port 3000 (which is the default port the backend listens to)
EXPOSE 3000

# Start the application using Node CJS server entrypoint
CMD ["npm", "run", "start"]
