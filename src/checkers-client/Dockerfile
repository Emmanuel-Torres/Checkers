FROM node:24-alpine AS client_build
WORKDIR /usr/src/app
COPY package.json .
COPY package-lock.json .
RUN npm ci
COPY . .
RUN npm run build

FROM nginx AS nginx_build
COPY --from=client_build /usr/src/app/dist /usr/share/nginx/html
EXPOSE 80
