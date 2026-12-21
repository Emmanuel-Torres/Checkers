FROM --platform=$BUILDPLATFORM node:24-alpine AS client
WORKDIR /client
COPY src/checkers-client/package.json src/checkers-client/package-lock.json ./
RUN npm ci
COPY src/checkers-client/ ./
RUN npm run build && mv dist/favicon.ico dist/probe.ico

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS api
ARG TARGETARCH
COPY global.json /src/
WORKDIR /src/checkers-api
COPY src/checkers-api/checkers-api.csproj ./
RUN dotnet restore -a "$TARGETARCH" -p:UseAppHost=false
COPY src/checkers-api/ ./
RUN dotnet publish -c Release -a "$TARGETARCH" --no-restore -p:UseAppHost=false -o /publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /publish/ ./
COPY --from=client /client/dist/ ./wwwroot/
USER $APP_UID
ENV PORT=8080 ASPNETCORE_HTTP_PORTS=""
EXPOSE 8080
# Expand PORT at startup and replace the shell so dotnet receives stop signals.
ENTRYPOINT ["sh", "-c", "exec dotnet checkers-api.dll --urls \"http://0.0.0.0:${PORT}\""]
