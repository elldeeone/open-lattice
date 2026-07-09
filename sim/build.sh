#!/bin/sh
# Assembles the two deliverables from the same parts:
#   sim/index.html — artifact format (no doctype; the artifact platform wraps it)
#   index.html     — standalone page for GitHub Pages / sending as a file
set -e
cd "$(dirname "$0")"

cat ui-meta.html ui-body.html core.js ui-tail.html > index.html

{
  printf '<!doctype html>\n<html lang="en">\n<head>\n'
  printf '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
  cat ui-meta.html
  printf '</head>\n<body>\n'
  cat ui-body.html core.js ui-tail.html
  printf '</body>\n</html>\n'
} > ../index.html

echo "built sim/index.html (artifact) and index.html (standalone)"
