#!/bin/sh
# Embeds the world log from the playground run into the viewer page.
#   viewer/src.html + world-log.json -> world.html (repo root, served by Pages)
set -e
cd "$(dirname "$0")"
LOG="${1:-../../argent-playground/build/world-log.json}"
python3 - "$LOG" <<'EOF'
import json, sys
log = json.dumps(json.load(open(sys.argv[1])), separators=(',', ':'))
src = open('src.html').read()
assert '<!--WORLD_LOG-->' in src
open('../world.html', 'w').write(src.replace('<!--WORLD_LOG-->', log))
print('built world.html with', len(log), 'bytes of world log')
EOF
