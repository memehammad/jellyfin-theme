#!/bin/bash
# Looks at what decides Jellyfin's speed on this machine. It only reads: nothing is changed, and no passwords or keys are printed.
# Run it on the server:  sudo bash check-server.sh [address of Jellyfin, default http://localhost:8096]
U=${1:-http://localhost:8096}
h(){ printf '\n== %s\n' "$1"; }
h "Who keeps the server busy (measured over 5 seconds)"
uptime; vmstat 5 2 2>/dev/null | tail -1 | awk '{print "cpu user "$13" system "$14" idle "$15" waiting for disks "$16"; swapping in "$7" out "$8}'
grep -H some /proc/pressure/* 2>/dev/null
top -b -d 3 -n 2 -w 150 | awk '/^top/{n++} n==2' | sed -n 7,19p
docker stats --no-stream --format '{{.CPUPerc}} {{.MemUsage}} {{.Name}}' | sort -rn | head -12
h Containers; docker ps --format '{{.Names}} | {{.Image}} | {{.Ports}}' | grep -iE 'jelly|8096'
B=0
for c in $(docker ps --format '{{.Names}}'); do
  s=$(docker exec "$c" sh -c 'find /config /var/lib/jellyfin -maxdepth 4 -name jellyfin.db -exec stat -c "%s %n" {} + 2>/dev/null | sort -rn | head -1' 2>/dev/null)
  n=${s%% *}; [ "${n:-0}" -gt $B ] 2>/dev/null && B=$n && C=$c && F=${s#* }
done
[ -z "$C" ] && { echo "No container with a Jellyfin database found"; exit; }
h "Jellyfin is $C"; x(){ docker exec "$C" sh -c "$1" 2>&1; }
docker inspect -f '{{.Config.Image}} network {{.HostConfig.NetworkMode}} memory limit {{.HostConfig.Memory}} cpus {{.HostConfig.NanoCpus}} devices {{range .HostConfig.Devices}}{{.PathOnHost}} {{end}}groups {{.HostConfig.GroupAdd}}' "$C"
docker inspect -f '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}' "$C"
x "ls -lh $F*; df -hT $F | tail -1"
P=$(docker inspect -f '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}' "$C" | grep .); df -hT $P 2>/dev/null | sort -u
x 'd=$(find /cache /config /var/cache/jellyfin -maxdepth 4 -type d -name resized-images 2>/dev/null | head -1); echo "small posters in $d: $(find $d -type f | wc -l)"; du -sh $d'
h Transcoding; ls -l /dev/dri; x 'ls -l /dev/dri; id'
x 'f=$(find /config /etc/jellyfin -maxdepth 3 -name encoding.xml 2>/dev/null | head -1); echo $f; grep -E "HardwareAccelerationType|Enable(Throttling|SegmentDel|Tonem|Vpp|Hardware|Intel|Decoding|Subtitle)|AllowHevc|AllowAv1|Preset|TempPath|Vaapi|Qsv|<string>" $f; cat $(dirname $f)/database.xml'
x 'v=/usr/lib/jellyfin-ffmpeg; $v/vainfo --display drm --device /dev/dri/renderD128 2>&1 | grep -iE "driver|error|AV1|EncSlice" | head -20; $v/ffmpeg -v error -init_hw_device vaapi=va:/dev/dri/renderD128 -init_hw_device opencl@va -f lavfi -i nullsrc -frames:v 1 -f null - && echo "OpenCL for HDR: works" || echo "OpenCL for HDR: FAILS"'
dmesg 2>/dev/null | grep -iE 'i915|xe ' | grep -iE 'guc|huc|wedged|fail|error' | tail -6
h Plugins; x 'ls $(find /config /var/lib/jellyfin -maxdepth 3 -type d -name plugins 2>/dev/null | head -1)'
h "Recent slow or failing things"; x 'l=$(ls -t $(find /config /var/log/jellyfin -maxdepth 4 -name "log_*.log" 2>/dev/null) | head -1); echo "$l: $(wc -l < $l) lines"; grep -E "\[(WRN|ERR)\]" $l | sed -E "s/^\[[^]]*\] \[(...)\] \[[0-9]*\] /\1 /" | cut -c1-110 | sort | uniq -c | sort -rn | head -15'
docker top "$C" -eo pid,pcpu,args 2>/dev/null | grep -i '[f]fmpeg' | cut -c1-260 | sed -E 's/(api_key|token)=[^ &]*/\1=.../Ig' | head -4
h "How fast it answers here"; for i in 1 2; do for p in /System/Info/Public /web/index.html /web/main.jellyfin.bundle.js; do curl -s -o /dev/null -m 20 -w "%{http_code} %{time_total}s $p\n" "$U$p"; done; done
h Done
