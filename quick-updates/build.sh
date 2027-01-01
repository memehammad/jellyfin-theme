#!/bin/sh
# Builds the add-on and its entry in manifest.json. Needs Docker, nothing else.  ./build.sh 1.0.0.0
set -e
cd "$(dirname "$0")"; V=${1:?version}; OUT=$(mktemp -d)
docker run --rm --network host -e HTTPS_PROXY -e NUGET_PACKAGES=/nuget -e SSL_CERT_FILE="$CA_IN" ${CA:+-v "$CA":"$CA_IN":ro} -v quick-nuget:/nuget -v "$PWD/src":/in:ro -v "$OUT":/out mcr.microsoft.com/dotnet/sdk:10.0 \
  sh -c "cp -r /in /src && cd /src && dotnet build -c Release -p:Version=$V -o /b --nologo -v q && cp /b/QuickUpdates.dll /out"
rm -f quick-updates_*.zip
python3 - "$V" "$OUT" <<'P'
import datetime, hashlib, json, sys, zipfile
v, out = sys.argv[1:]
name = f'quick-updates_{v}.zip'
with zipfile.ZipFile(name, 'w', zipfile.ZIP_DEFLATED) as z: z.write(out + '/QuickUpdates.dll', 'QuickUpdates.dll')
text = 'Films and shows you asked for appear within seconds, and their percentages are never older than a few seconds. Uses the Sonarr and Radarr entered in Jellyfin Enhanced. Also fixes reported films and lets people invite friends.'
json.dump([{'guid': '5f0c1f39-0f5b-4b9e-9a5e-3a4d6c0b7e21', 'name': 'Quick Updates', 'description': text, 'overview': text, 'owner': 'memehammad', 'category': 'General',
  'versions': [{'version': v, 'changelog': '', 'targetAbi': '12.0.0.0', 'sourceUrl': 'https://memehammad.github.io/jellyfin-theme/quick-updates/' + name,
    'checksum': hashlib.md5(open(name, 'rb').read()).hexdigest(), 'timestamp': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}]}], open('manifest.json', 'w'), indent=2)
P
