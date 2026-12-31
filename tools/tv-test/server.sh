#!/bin/bash
# A small Jellyfin with invented films, for the emulator
set -e
cd "$(dirname "$0")"; H=$PWD; mkdir -p /tmp/w/{seed,cfg,cache,media/{movies,shows,music,live}}
python3 gen.py
(cd /tmp/w && NODE_PATH=$H/node_modules node $H/art.js)
docker run -d --name jf --network host -v /tmp/w/cfg:/config -v /tmp/w/cache:/cache -v /tmp/w/media:/media:ro -v /tmp/w:/w:ro jellyfin/jellyfin:12.4
for i in $(seq 60); do curl -s http://127.0.0.1:8096/health | grep -q Healthy && break; sleep 1; done; sleep 3
(cd /tmp/w && PYTHONPATH=$H python3 $H/setup.py >/dev/null)
nohup node proxy.js > /tmp/w/proxy.log 2>&1 &
sleep 1; curl -sf http://127.0.0.1:8098/web/ | grep -c theme.css
