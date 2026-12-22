# Checkers Online

[Play online](https://www.checkersonline.link/) with a friend. Create a private
room, share the five-character code and start the game when your guest joins.

The first visit after the server sleeps can take a little longer. If you see
**Offline**, check your connection and select **Retry**. A disconnected player
has 30 seconds to reclaim their seat while the same server is running.

## Moving and capturing

On your turn, your pieces that cannot move are dimmed. Select a bright
piece to see its destinations. If any piece can capture, you must capture at
least one piece. Select the first landing square to stop after one jump, or
choose a later landing square to capture more pieces with the same piece.
Becoming a king ends the turn immediately.

## How it works

One ASP.NET Core process serves the React build and the SignalR hub.
[GitHub Actions](.github/workflows/deploy.yml) tests the root Docker image,
publishes it to GHCR and deploys the verified digest to one Free Render
instance on pushes to `main`. Deploys and restarts close in-memory rooms.
See the [deployment guide](docs/release-plan.md) for verification, limits
and recovery.

### Backend

The API hosts SignalR at `/hubs/checkers`.

- [CheckersHub](src/checkers-api/Hubs/CheckersHub.cs) handles player commands.
- [ICheckersHub](src/checkers-api/Hubs/ICheckersHub.cs) defines server callbacks.
- [RoomManager](src/checkers-api/Services/RoomManager/RoomManager.cs) manages room membership, game state and session recovery.

### Frontend

The React client uses [useRoom](src/checkers-client/src/hooks/useRoom.ts) to
manage connections and recovery. The [TypeScript SignalR contract](src/checkers-client/src/models/helper/hub-methods.ts)
defines command arguments and callback payloads.

## Local development

Use .NET SDK 10.0.405 or a newer stable .NET 10 SDK and Node.js 24 or newer.
The SDK can be installed system-wide or in the repository's `.dotnet/` directory.
For a local SDK, use `./.dotnet/dotnet` in place of `dotnet` below.

From the repository root, run the API in one terminal.

```sh
dotnet run --project src/checkers-api
```

In another terminal, start the React client.

```sh
cd src/checkers-client
npm ci
npm start
```

Open http://localhost:3000 in two tabs. Create a room in one tab, then join with its five-character code in the other. Vite proxies SignalR to the API on port 5000. Rooms are stored in memory.

Run `dotnet test src/checkers-api.tests` from the repository root for the backend scenarios.
Add `--filter TestCategory=SignalR` to run only the SignalR integration tests.
They start their own API and require local loopback socket access.

Run `npm test` and `npm run build` from the client directory for client tests and a production build.
Run `npm audit` there to check dependencies against known advisories.
With the development API running, `VITE_TEST_HUB=http://localhost:5000/hubs/checkers npm test`
also runs the live SignalR contract test with two TypeScript clients.

## Preview the single-port release

From the repository root, build the client and copy the contents of `dist/`
into a temporary API publish directory. These commands use a POSIX shell.

```sh
(
  set -e
  publish_dir="$(mktemp -d)"
  echo "Publishing to $publish_dir"
  (cd src/checkers-client && npm ci && npm run build)
  dotnet publish src/checkers-api -c Release -o "$publish_dir"
  mkdir -p "$publish_dir/wwwroot"
  cp -R src/checkers-client/dist/. "$publish_dir/wwwroot/"
  cd "$publish_dir"
  dotnet checkers-api.dll --urls http://127.0.0.1:5080
)
```

Open [Home](http://127.0.0.1:5080/) and [the room form](http://127.0.0.1:5080/room).
Refreshing `/room` should keep that URL. [Health](http://127.0.0.1:5080/healthz)
returns `ok`. To test SignalR against this same process, run the following in
another terminal from the repository root.

```sh
cd src/checkers-client
VITE_TEST_HUB=http://127.0.0.1:5080/hubs/checkers npm test
```

Stop the API with Ctrl+C. The temporary publish directory can then be removed.
Keep generated files outside the API source tree. For everyday development,
continue to run Vite on port 3000 and the API on port 5000.

## Run the release image

From the repository root, build the [Dockerfile](Dockerfile) with Docker Buildx.
Use `--pull` to refresh the .NET SDK so it satisfies `global.json`. Specify
`linux/amd64` even on Apple Silicon. The build stages run on the builder's
native architecture and the final image targets the release platform.

```sh
docker buildx build --platform linux/amd64 --pull --load -t checkers-online:local .
docker run --rm --platform linux/amd64 -p 127.0.0.1:5080:8080 checkers-online:local
```

Open [Checkers Online](http://127.0.0.1:5080/) or check
[`/healthz`](http://127.0.0.1:5080/healthz). The non-root API process serves
the client and SignalR on `0.0.0.0:8080` inside the container. No volumes or
companion services are required.

To change the internal port, stop the container with Ctrl+C, set `PORT` at
startup and match the last number of the port mapping to it. For example,
this keeps the same browser address while listening on port 10000 inside.

```sh
docker run --rm --platform linux/amd64 -e PORT=10000 -p 127.0.0.1:5080:10000 checkers-online:local
```

Restarting the container clears all in-memory rooms. Use the two-process
development setup above for live editing.

### Verify a local image

Run the same HTTP and SignalR checks as CI from the repository root. This
requires Bash, Docker, Node.js 24, curl and jq. The script starts a disposable
container on a random loopback port, checks the public files and runs the
client suite. A missing or skipped live contract fails verification.

```sh
(cd src/checkers-client && npm ci)
image_id=$(docker image inspect --format '{{.Id}}' checkers-online:local)
bash scripts/verify-image.sh "$image_id"
```

## Project history

The idea and first iteration of this project goes all the way back to my junior year in college. Starting as a mobile application using Xamarin.Forms, the project quickly evolved into something more than just a "class final project." Rather than scrapping it after I was done with my class, I decided to keep improving it and make it my main personal project. Since its first iteration, the project has gone through 2 major redesigns that shifted it from a mobile app into a web application that is hosted online. Through this project I have been able to practice many of my skills as a Software Developer, and to learn new things along the way.
