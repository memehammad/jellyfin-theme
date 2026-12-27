#!/bin/bash
# Second look: what Jellyfin and NZBHydra2 are working on in the background. It only reads, nothing is changed.
# sudo bash what-is-busy.sh [Jellyfin container] [NZBHydra2 container]
J=${1:-jellyfin}; N=${2:-NZBHydra2}
h(){ printf '\n== %s\n' "$1"; }
since(){ docker inspect -f '{{.Name}} started {{.State.StartedAt}} restarts {{.RestartCount}} cpu shares {{.HostConfig.CpuShares}}' "$1"; }
h Containers; since "$J"; since "$N"
h "Jellyfin: what its log says it did in the background"
L=$(docker exec "$J" sh -c 'ls -t /config/log/log_*.log | head -1')
docker exec "$J" grep -hE 'Completed after' "$L" | sed -E 's/^\[([0-9-]+ )?([0-9:]*)[^]]*\].*TaskManager: /\2 /' | tail -25
echo "-- log lines per part, last 1000"
docker exec "$J" tail -1000 "$L" | sed -nE 's/^\[[^]]*\] \[(...)\] \[[0-9]*\] ([A-Za-z0-9_.]+):.*/\1 \2/p' | sort | uniq -c | sort -rn | head -12
docker exec "$J" tail -1000 "$L" | sed -n '1s/^\(\[[^]]*\]\).*/first of them \1/p;$s/^\(\[[^]]*\]\).*/last \1/p'
h "Jellyfin: programs it started"; docker top "$J" -eo pid,etimes,pcpu,comm
h "Jellyfin: plugins"; docker exec "$J" sh -c 'ls /config/plugins /config/data/plugins 2>/dev/null' | grep _
h "NZBHydra2: log"; docker logs --tail 3000 "$N" 2>&1 | sed -E 's/https?:[^ ]*/URL/g; s/(api_?key|token)[=:][^ &,]*/\1=.../Ig; s/^[0-9-]+[ T][0-9:.,]+ *//; s/[0-9]+/N/g' | cut -c1-140 | sort | uniq -c | sort -rn | head -12
h "NZBHydra2: busiest threads"
for p in $(docker top "$N" -eo pid | tail -n +2); do echo "-p $p"; done | xargs top -b -H -d 3 -n 2 -w 110 | awk '/^top/{n++} n==2' | sed -n 7,14p
h "Memory housekeeping"; sysctl vm.compaction_proactiveness vm.swappiness vm.min_free_kbytes; cat /sys/kernel/mm/transparent_hugepage/enabled; grep -E 'compact_(stall|fail|success|daemon_wake) ' /proc/vmstat
h "Busiest containers, twice"; for i in 1 2; do docker stats --no-stream --format '{{.CPUPerc}} {{.MemUsage}} {{.Name}}' | sort -rn | head -8; echo; done
h Done
