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
text = 'The theme\u2019s helper on the server. Requested films and shows appear within seconds, broken videos get replaced, people can invite friends, and the home page gets new picks every week. Uses the Sonarr, Radarr and Seerr entered in Jellyfin Enhanced. Was called Quick Updates.'
json.dump([{'guid': '5f0c1f39-0f5b-4b9e-9a5e-3a4d6c0b7e21', 'name': 'Backstage', 'description': text, 'overview': text, 'owner': 'memehammad', 'category': 'General',
  'versions': [{'version': v, 'changelog': '', 'targetAbi': '12.0.0.0', 'sourceUrl': 'https://memehammad.github.io/jellyfin-theme/quick-updates/' + name,
    'checksum': hashlib.md5(open(name, 'rb').read()).hexdigest(), 'timestamp': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}]}], open('manifest.json', 'w'), indent=2)
P
