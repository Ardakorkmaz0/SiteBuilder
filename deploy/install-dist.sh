#!/usr/bin/env bash
# Puts a newly built frontend in place of the one being served. deploy.sh runs
# it on the server:
#
#   install-dist.sh <archive of dist/> <folder Caddy serves> <days to keep old parts>
#
# The new files are unpacked beside that folder and moved in one by one: a move
# replaces a file in one step, so nobody reads half of one. index.html goes
# last, when every script it names is there. Both matter because browsers are
# told to keep what is in /assets/ for a year (see the Caddyfile example in this
# folder): a script that arrived half written would stay broken in that browser.
set -euo pipefail

archive="$1"
web="$2"
keep_days="$3"
fresh="$web.new"

rm -rf "$fresh"
mkdir "$fresh"
tar xzf "$archive" -C "$fresh"
test -s "$fresh/index.html"

cd "$fresh"
while IFS= read -r -d '' dir; do
  mkdir -p "$web/$dir"
done < <(find . -type d -print0)
while IFS= read -r -d '' file; do
  mv -fT "$file" "$web/$file"
done < <(find . -type f ! -path ./index.html -print0)
mv -fT index.html "$web/index.html"

# The parts of earlier versions stay for tabs opened before this deploy. A part
# that did not change was moved in again just now, so its age starts over.
find "$web/assets" -type f -mtime +"$keep_days" -delete
cd /
rm -rf "$fresh"
