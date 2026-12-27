#!/bin/bash
# Build the frontend and publish it to the Caddy web root
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
sudo rsync -a --delete dist/ /var/www/open-chords/
sudo chmod -R a+rX /var/www/open-chords
echo "deployed to /var/www/open-chords ($(find /var/www/open-chords -type f | wc -l) files)"
