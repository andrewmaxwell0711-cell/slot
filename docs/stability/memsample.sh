#!/bin/bash
# usage: memsample.sh <serial> <out.csv> <seconds-interval> [count]
source /workspace/android-tools/env.sh
S=$1; OUT=$2; INT=$3; N=${4:-1000}
echo "ts,pid,pss_total_kb,native_kb,java_kb,graphics_kb,views,webviews,total_pss_system_free_kb" > $OUT
for i in $(seq 1 $N); do
  pid=$(adb -s $S shell pidof com.crystalcasino.app | tr -d '\r' | awk '{print $1}')
  if [ -n "$pid" ]; then
    m=$(adb -s $S shell dumpsys meminfo com.crystalcasino.app 2>/dev/null)
    tot=$(echo "$m" | awk '/TOTAL PSS:/{print $3} /^ *TOTAL +[0-9]/{if(!t){t=$2}} END{}' )
    pss=$(echo "$m" | awk '/^ +TOTAL +[0-9]/{print $2; exit}')
    nat=$(echo "$m" | awk '/Native Heap:/{print $3; exit}')
    jv=$(echo "$m" | awk '/Java Heap:/{print $3; exit}')
    gr=$(echo "$m" | awk '/Graphics:/{print $2; exit}')
    vw=$(echo "$m" | awk '/ Views:/{print $2; exit}')
    ww=$(echo "$m" | awk '/WebViews:/{print $NF; exit}')
    fr=$(adb -s $S shell cat /proc/meminfo | awk '/MemAvailable/{print $2}')
    echo "$(date +%H:%M:%S),$pid,$pss,$nat,$jv,$gr,$vw,$ww,$fr" >> $OUT
  else
    echo "$(date +%H:%M:%S),DEAD,,,,,,," >> $OUT
  fi
  sleep $INT
done
