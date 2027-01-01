#!/bin/bash
# Runs one app in the emulator and photographs it. $1 = tanuki | tvplus
cd "$(dirname "$0")"; O=/tmp/out; mkdir -p $O; A=$1; N=0; U=http://10.0.2.2:8098
shot(){ N=$((N+1)); adb exec-out screencap -p > $O/$A-$(printf %02d $N)-$1.png; echo "$(date -u +%T) SHOT $1" >> /tmp/w/proxy.log; }
key(){ for k in "$@"; do adb shell input keyevent $k; echo "$(date -u +%T) KEY $k" >> /tmp/w/proxy.log; sleep 1; done; }
ui(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml $O/$A-$1.xml >/dev/null; }
# Presses the middle of the first thing on the screen that matches
tap(){ ui tap; local b=$(grep -o "<node[^>]*$1[^>]*>" $O/$A-tap.xml | head -1 | grep -o 'bounds="[^"]*"' | tr -c '0-9\n' ' ')
  [ -n "$b" ] && set -- $b && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)) || echo "not found: $1"; sleep 2; }
front(){ adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity" | grep -q $P; }
start(){ front || { echo "starting $P"; adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1 >/dev/null; sleep 12; }; }
# The shop would update system parts during the test, and Android then closes the app
adb shell pm disable-user --user 0 com.android.vending; sleep 20
adb shell "getprop ro.build.version.release; wm size; wm density; dumpsys webviewupdate | head -20" > $O/$A-device.txt
adb logcat -G 8M; adb logcat -c
if [ $A = tanuki ]; then P=org.tanukifin.tv; adb install -r /tmp/apk/Tanukifin.apk; else P=dev.wkoller.jellyfintv; adb install -r /tmp/apk/tvplus.apk; fi
start; shot start; start
if [ $A = tvplus ]; then key 82; sleep 2; shot setup; fi
tap 'class="android.widget.EditText"'; key 123; adb shell input keyevent $(printf '67 %.0s' $(seq 45))
adb shell input text $U; sleep 2; shot typed; ui typed
key 66; sleep 4; ui after
grep -q 'class="android.widget.EditText"' $O/$A-after.xml && tap 'text="[Cc][Oo][Nn][Nn][Ee][Cc][Tt]"'
sleep 25; shot home; ui home; front || echo "NOT IN FRONT"; start
# The first film of Continue Watching: its page, play, pause, skip, back
[ $A = tvplus ] && key 4; sleep 2; front || start; key 20; shot row; key 23; sleep 12; shot title; key 23; sleep 20; shot playing
media(){ echo "$(date -u +%T) MEDIA $1 $(adb shell dumpsys media_session | grep -E 'state=PlaybackState|active=' | tr -s ' \n' ' ' | cut -c1-400) | $(adb shell dumpsys audio | grep -c 'state:started')" >> /tmp/w/proxy.log; }
media playing; sleep 10; shot playing2; media later; key 23; sleep 2; shot pressed; media pressed; key 23 22 22; sleep 6; shot skipped; media skipped
key 4; sleep 3; shot back; key 4; sleep 6; shot back2; front && echo "$(date -u +%T) STILL OPEN" >> /tmp/w/proxy.log
adb logcat -d -v brief > $O/$A-log.txt; cp /tmp/w/proxy.log $O/$A-requests.txt
grep -c PAGE-STATE $O/$A-requests.txt
# A short report that can be read without the download
rep(){ echo "::notice title=$A $1::$(tail -c 30000 | sed 's/%/%25/g' | sed ':a;N;$!ba;s/\n/%0A/g')"; }
grep -E 'KEY|SHOT|MEDIA|PAGE|STILL' $O/$A-requests.txt | sed 's/,"ua".*//' | cut -c1-420 | rep steps
grep -E 'Playing|PlaybackInfo|/[Vv]ideos/| [45][0-9][0-9] ' $O/$A-requests.txt | grep -v PAGE | cut -c1-230 | rep requests
grep -aiE 'FATAL|AndroidRuntime|ExoPlay|MediaCodec.*(error|fail)|CONSOLE.*(rror|fail)' $O/$A-log.txt | cut -c1-260 | tail -60 | rep log
