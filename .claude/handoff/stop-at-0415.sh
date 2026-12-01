#!/bin/sh
# Hạn cứng của Đại ca: đúng 04:15 (giờ máy) dừng bản chạy nền 61f063d3, rồi tắt các demo monitor mà agent bật
# (cổng 433x–435x; không đụng cổng 4321 và monitor dự án thật cổng 4300). Ghi nhật ký cạnh file này.
LOG="$(dirname "$0")/stop-at-0415.log"
SESSION=61f063d3
target=$(date -d '04:15' +%s)
now=$(date +%s)
wait=$((target - now))
[ "$wait" -gt 0 ] || wait=0
echo "$(date '+%F %T') hẹn dừng $SESSION sau ${wait}s (04:15)" >> "$LOG"
sleep "$wait"
echo "$(date '+%F %T') dừng $SESSION" >> "$LOG"
claude stop "$SESSION" >> "$LOG" 2>&1
sleep 20
# còn sót (claude stop lỗi): giết thẳng tiến trình của bản nền theo mã phiên
pkill -f "$SESSION" >> "$LOG" 2>&1
pkill -f 'monitor.js --demo --port 43[3-7][0-9]' >> "$LOG" 2>&1
echo "$(date '+%F %T') xong" >> "$LOG"
