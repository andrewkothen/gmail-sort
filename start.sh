#!/bin/bash
# Email Sort — quick launcher
set -e

DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

# Install deps if needed
if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm install
fi

# First-time setup
if [ ! -f credentials.json ]; then
  echo ""
  echo "No credentials.json found. Running setup..."
  node setup.js
fi

echo ""
npm start
