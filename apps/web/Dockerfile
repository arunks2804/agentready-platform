FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine
# Install Alpine security updates; the Trivy gate in CI fails on fixable HIGH/CRITICAL issues.
# CI passes today's date so this layer is rebuilt daily instead of reused from the build cache with old packages.
ARG PATCH_DATE=unset
USER root
RUN echo "security updates as of ${PATCH_DATE}" && apk upgrade --no-cache
USER 101
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
