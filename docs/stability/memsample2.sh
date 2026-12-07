#!/bin/bash
# usage: memsample2.sh <serial> <out.csv> <interval> <count>  -> app PSS + its WebView renderer PSS + system MemAvailable
source /workspace/android-tools/env.sh
S=$1; OUT=$2; INT=$3; N=$4
echo "time,app_pid,app_pss_kb,app_native_kb,app_java_kb,renderer_pid,renderer_pss_kb,gpu_gl_kb,mem_available_kb" > $OUT
for i in $(seq 1 $N); do
  pid=$(adb -s $S shell pidof com.crystalcasino.app | tr -d '\r' | awk '{print $1}')
  if [ -n "$pid" ]; then
    m=$(timeout 60 adb -s $S shell dumpsys meminfo com.crystalcasino.app 2>/dev/null)
    pss=$(echo "$m" | awk '/^ +TOTAL +[0-9]/{print $2; exit}'); nat=$(echo "$m" | awk '/Native Heap:/{print $3; exit}'); jv=$(echo "$m" | awk '/Java Heap:/{print $3; exit}')
    # renderer: newest sandboxed_process (the other executor's app may own another; take the one whose pss we can't attribute -> log all)
    rp=$(adb -s $S shell ps -A | tr -d '\r' | awk '/sandboxed_process/{print $2}' | tr '\n' '+')
    rs=""; for r in $(echo $rp | tr '+' ' '); do v=$(timeout 60 adb -s $S shell dumpsys meminfo $r 2>/dev/null | awk '/^ +TOTAL +[0-9]/{print $2; exit}'); rs="$rs$v+"; done
    fr=$(adb -s $S shell cat /proc/meminfo | awk '/MemAvailable/{print $2}')
    echo "$(date +%H:%M:%S),$pid,$pss,$nat,$jv,$rp,$rs,,$fr" >> $OUT
  else echo "$(date +%H:%M:%S),DEAD,,,,,,," >> $OUT; fi
  sleep $INT
done
