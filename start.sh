#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 22 or newer first."
  exit 1
fi
if [ ! -d node_modules ]; then npm install; fi
npm run dev
