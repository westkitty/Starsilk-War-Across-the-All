# Starsilk for macOS

The launcher bundles the game for offline play in a dedicated Brave app window. It uses a separate Brave profile and serves the game at `http://127.0.0.1:47381/`. External HTTP and HTTPS requests in that profile are routed to the loopback server and rejected. Closing the game window quits the isolated Brave instance and stops the server.

## Build

Use a clean checkout on macOS with the Xcode Command Line Tools, Brave Browser, Node 22 and npm. Run these commands from the repository root:

```sh
npm ci
npm run validate:assets
npm test
GITHUB_SHA="$(git rev-parse HEAD)" npm run build
mkdir -p "$HOME/Applications"
./macos/build.sh "$PWD" "$HOME/Applications/Starsilk: War Across the All.app"
```

The output must be a new path. The build script verifies the game's revision stamp and signs the bundle ad hoc. To pin the bundle, drag the installed application from Finder to the applications side of the Dock.
