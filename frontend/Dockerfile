# Step 1: Build the React Application
FROM node:18-alpine AS builder

WORKDIR /workspace

# Install dependencies
COPY package.json ./
RUN npm install --frozen-lockfile || npm install

# Copy source and build
COPY . ./
RUN npm run build

# Step 2: Serve static files with Nginx
FROM nginx:alpine

# Copy built assets from builder stage
COPY --from=builder /workspace/dist /usr/share/nginx/html

# Copy Nginx proxy server configurations
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
