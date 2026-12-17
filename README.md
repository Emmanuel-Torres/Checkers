## Project history

The idea and first iteration of this project goes all the way back to my junior year in college. Starting as a mobile application using Xamarin.Forms, the project quickly evolved into something more than just a "class final project." Rather than scrapping it after I was done with my class, I decided to keep improving it and make it my main personal project. Since its first iteration, the project has gone through 2 major redesigns that shifted it from a mobile app into a web application that is hosted online. Through this project I have been able to practice many of my skills as a Software Developer, and to learn new things along the way.

## Project's Description

This project allows you to play checkers against another person in real time. You can try it yourself using the following url: [https://www.checkersonline.link](https://www.checkersonline.link).

## Technologies

### Backend

The ASP.NET Core API hosts SignalR at `/hubs/checkers`. Players create private
rooms and share five-character codes. Automatic matchmaking is unavailable.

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
With the development API running, `VITE_TEST_HUB=http://localhost:5000/hubs/checkers npm test`
also runs the live SignalR contract test with two TypeScript clients.
