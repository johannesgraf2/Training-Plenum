#!/bin/bash
# Install the bundled macOS receiver alongside a local Training Plēnum backend.
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
home="$HOME/.trainingplenum-sanitas"
app="$home/Plēnum Waage.app"
label="com.trainingplenum.sanitas"
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
key="$here/../backend/data/sanitas.sha256"

if [[ "$(uname)" != Darwin ]]; then
  echo "Der Waagen-Dienst benötigt macOS." >&2
  exit 1
fi
if [[ "${1:-}" == --uninstall ]]; then
  launchctl bootout "$domain/$label" 2>/dev/null || true
  rm -f "$plist" "$key" "$home/token"
  echo "Dienst entfernt. Messverlauf und lokaler Puffer bleiben erhalten."
  exit 0
fi
mkdir -p "$home" "$HOME/Library/LaunchAgents" "$(dirname "$key")"
chmod 700 "$home"
build="$(mktemp -d "$home/build.XXXXXX")"
trap 'rm -rf "$build"' EXIT
bundle="$build/Plēnum Waage.app"
mkdir -p "$bundle/Contents/MacOS"
cp "$here/Info.plist" "$bundle/Contents/"
xcrun swiftc -O "$here"/*.swift -o "$bundle/Contents/MacOS/Sanitas"
codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"

# Only the digest reaches the bind-mounted backend directory. No secret in process arguments or plist.
if [[ ! -s "$home/token" ]]; then
  openssl rand -hex 32 > "$home/token"
fi
chmod 600 "$home/token"
tr -d '\r\n' < "$home/token" | shasum -a 256 | cut -d ' ' -f1 > "$build/digest"
mv "$build/digest" "$key"
plutil -create xml1 "$build/agent.plist"
plutil -insert Label -string "$label" "$build/agent.plist"
plutil -insert ProgramArguments -array "$build/agent.plist"
plutil -insert ProgramArguments.0 -string "$app/Contents/MacOS/Sanitas" "$build/agent.plist"
plutil -insert KeepAlive -bool true "$build/agent.plist"
plutil -insert ThrottleInterval -integer 30 "$build/agent.plist"
plutil -insert Umask -integer 63 "$build/agent.plist"
launchctl bootout "$domain/$label" 2>/dev/null || true
if [[ -d "$app" ]]; then mv "$app" "$build/old.app"; fi
mv "$bundle" "$app"
mv "$build/agent.plist" "$plist"
launchctl bootstrap "$domain" "$plist"
echo "Mac-Dienst gestartet. In Training Plēnum unter Profil → Waage die Suche starten."
