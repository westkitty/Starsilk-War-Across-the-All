#!/bin/bash
set -euo pipefail

project="$(cd "$(dirname "$0")" && pwd)"
game="$(cd "${1:?Expected verified checkout path}" && pwd)"
output="${2:?Expected new application bundle path}"
revision="$(git -C "$game" rev-parse HEAD)"
version="$(cd "$game" && node -p 'require("./package.json").version')"
test -z "$(git -C "$game" status --porcelain)"
test ! -e "$output"
/usr/bin/grep -Fq "name=\"starsilk-revision\" content=\"$revision\"" "$game/dist/index.html"

build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/Starsilk.iconset"
swift "$project/Icon.swift" "$build/Starsilk.iconset"
iconutil -c icns "$build/Starsilk.iconset" -o "$build/Starsilk.icns"
xcrun clang -Wall -Wextra -c "$project/BraveSpawn.c" -o "$build/BraveSpawn.o"
swiftc -swift-version 5 -O -import-objc-header "$project/BraveSpawn.h" \
  "$project/main.swift" "$build/BraveSpawn.o" -o "$build/Starsilk"
mkdir -p "$output/Contents/"{MacOS,Resources}
cp "$build/Starsilk" "$output/Contents/MacOS/"
cp "$build/Starsilk.icns" "$output/Contents/Resources/"
ditto "$game/dist" "$output/Contents/Resources/Game"
cat > "$output/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>Starsilk: War Across the All</string>
  <key>CFBundleName</key><string>Starsilk: War Across the All</string>
  <key>CFBundleExecutable</key><string>Starsilk</string>
  <key>CFBundleIdentifier</key><string>local.starsilk.war-across-the-all</string>
  <key>CFBundleIconFile</key><string>Starsilk.icns</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>StarsilkGitRevision</key><string>$revision</string>
</dict>
</plist>
PLIST
plutil -lint "$output/Contents/Info.plist"
diff -qr "$game/dist" "$output/Contents/Resources/Game"
codesign --force --sign - "$output"
codesign --verify --strict "$output"
