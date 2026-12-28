#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
xcrun swiftc -warnings-as-errors -typecheck ./*.swift
xcrun swiftc -warnings-as-errors SBF72.swift Bluetooth.swift Delivery.swift tests/*.swift -o "$dir/test"
"$dir/test" "$@"
