#!/bin/bash
# Runs one app in the emulator and photographs it. $1 = tanuki | tvplus
cd "$(dirname "$0")"; O=/tmp/out; mkdir -p $O; A=$1; N=0
shot(){ N=$((N+1)); adb exec-out screencap -p > $O/$A-$(printf %02d $N)-$1.png; }
key(){ for k in "$@"; do adb shell input keyevent $k; sleep .6; done; }
ui(){ adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml $O/$A-$1.xml >/dev/null; }
adb shell "getprop ro.build.version.release; wm size; wm density; dumpsys webviewupdate | head -20" | tee $O/$A-device.txt
adb logcat -G 8M; adb logcat -c
if [ $A = tanuki ]; then P=org.tanukifin.tv; adb install -r /tmp/apk/Tanukifin.apk; else P=dev.wkoller.jellyfintv; adb install -r /tmp/apk/tvplus.apk; fi
adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1; sleep 12; shot start
if [ $A = tanuki ]; then
  ui setup; adb shell input text http://10.0.2.2:8098; sleep 1; shot typed; key 66; sleep 6; shot connect; ui setup2
else
  sleep 25; shot setup; ui setup
  adb shell run-as $P true 2>&1 | head -1
  key 82; sleep 1; key 123; for i in $(seq 40); do adb shell input keyevent 67; done
  adb shell input text http://10.0.2.2:8098; sleep 1; shot typed; key 66
fi
sleep 30; shot home; key 20 20; sleep 2; shot down; key 20 20; sleep 2; shot rows
key 23; sleep 10; shot opened; key 23; sleep 15; shot playing; key 20; sleep 2; shot controls; key 4; sleep 2; key 4; sleep 5; shot back; key 4; sleep 5; shot back2
adb logcat -d -v brief > $O/$A-log.txt; cp /tmp/w/proxy.log $O/$A-requests.txt
true
