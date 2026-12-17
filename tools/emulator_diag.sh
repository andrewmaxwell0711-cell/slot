#!/usr/bin/env bash
# Emulator smoke failure evidence, printed into the job log (artifacts are not always retrievable).
# Diagnostics only: the caller still exits 1. Reads host-side files first because a stalled guest
# can leave `adb shell` hanging; every guest query is bounded by timeout.
set +e
echo "::group::Smoke failure diagnostics"
echo "--- host memory"; free -m
echo "--- host top"; top -b -n 1 | head -20
echo "--- host io (vmstat 1 3)"; vmstat 1 3 || true
echo "--- guest meminfo at first check"; head -8 android-meminfo-1.txt 2>/dev/null
echo "--- guest cpuinfo at first check"; head -25 android-cpuinfo-1.txt 2>/dev/null
echo "--- logcat: kills, low memory, ANR, crashes, WebView renderer"
grep -E -i "lowmemorykiller|lmkd|am_kill|Killing [0-9]+:|has died|ANR in|Fatal signal|Renderer process|crystalcasino|watchdog|am_proc_died|OutOfMemory" android-live-logcat.txt 2>/dev/null | tail -120
echo "--- logcat tail"; tail -60 android-live-logcat.txt 2>/dev/null
echo "--- adb devices"; timeout 5s adb devices
echo "--- guest processes (bounded)"; timeout 10s adb shell 'ps -A -o PID,RSS,%CPU,NAME | sort -k2 -n -r | head -20' || echo 'adb shell unresponsive'
echo "::endgroup::"
