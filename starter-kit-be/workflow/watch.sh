#!/usr/bin/env sh
# watch.sh: theo dõi các file trao đổi trong workflow/, đánh thức agent có việc, sinh STATUS.md.
#
# Dùng:
#   sh workflow/watch.sh                 chạy liên tục, quét 30 giây một lần, mở kèm trang monitor (Ctrl+C để dừng)
#   sh workflow/watch.sh --stop          dừng watch.sh và monitor đang chạy (ở terminal nào cũng được)
#   sh workflow/watch.sh --restart       dừng bản đang chạy rồi chạy lại ở terminal này
#   sh workflow/watch.sh --interval 60   đổi chu kỳ quét
#   sh workflow/watch.sh --once          quét một lần rồi thoát
#   sh workflow/watch.sh --lint          chỉ in các trạng thái bất thường (mã 1 nếu có), không đánh thức ai
#   sh workflow/watch.sh --resume <ID>   cho agent đang bị tạm dừng (vì đánh thức quá nhiều lần) chạy lại
#   sh workflow/watch.sh --reset-loop <file>  xoá bộ đếm ngắt vòng lặp ping-pong cho một task/bug để chạy lại
# Tuỳ chọn thêm:
#   --max-wakes 6    số lần đánh thức tối đa cho MỘT agent trong 1 giờ (auto, window); vượt thì tạm dừng
#                    agent đó và báo bạn, để agent bị kẹt không đốt token mãi. 0 = không giới hạn
#   --timeout 60     số phút tối đa cho một lần chạy agent auto; quá thì dừng nó và báo. 0 = không giới hạn
#   --stale 24       số giờ một file chờ agent mà không đổi thì báo là bất thường. 0 = không kiểm
#   --port 4300      cổng của trang monitor
#   --no-monitor     không mở kèm monitor
#   --no-telegram    không mở kèm bot Telegram hai chiều (workflow/telegram.js)
#   --fetch 10       cứ bao nhiêu phút thì `git fetch` một lần ở mỗi repo có remote origin, để lint biết MR nào đã
#                    merge. 0 = không fetch. Chỉ watch.sh fetch theo lịch: nhiều phiên cùng fetch trên Windows dễ va nhau
#
# Trần số agent auto chạy cùng lúc: MAX_RUNNING trong workflow/project.conf (0 hay trống = không giới hạn).
# Đủ trần thì agent có việc chờ lượt quét sau, không bị tính là một lần đánh thức.
#
# Chạy liên tục thì watch.sh:
#   - chỉ cho một bản chạy cùng lúc (ghi .run/watch.pid);
#   - ghi nhịp tim vào .run/watch.beat cả giữa các bước của vòng quét, kèm số giây vòng quét trước; monitor báo đỏ khi
#     nhịp tim cũ (watch.sh chết ngang), báo "WATCH CHẬM" khi vòng quét lâu hơn 2 chu kỳ;
#   - chỉ chạy lại phần kiểm bất thường (lint) khi file trao đổi, cấu hình, hook hay nhánh git có thay đổi, hoặc
#     5 phút một lần;
#   - chạy từ bản sao .run/watch.run.sh, nên chép đè workflow/watch.sh lúc đang chạy không làm hỏng nó;
#     thấy watch.sh hay monitor.js đổi thì tự nạp lại bản mới, không cần khởi động lại.
#
# Quy tắc: file nào có dòng `to: <ID>` ở đầu là đang chờ agent đó.
#   - Agent "auto" trong agents.txt: chạy lệnh đánh thức (một phiên mới, không tương tác, chạy ngầm).
#   - Agent "window": mở một cửa sổ terminal mới, chạy công cụ ở dạng tương tác với lời nhắn gửi sẵn.
#     Cửa sổ còn mở mà có việc mới thì không mở thêm, chỉ báo.
#   - Agent "manual": báo ra màn hình và qua Telegram (nếu đã cấu hình), chép sẵn lời nhắn vào clipboard.
#   - Agent "subagent": không làm gì; Master tự gọi subagent đó trong phiên chat của nó.
#   - `to: owner`: báo chủ dự án.
#   - Master ghi "Chờ bạn: …" vào .run/<ID>.now và để yên từ 60 giây: cũng là việc chờ chủ dự án (báo, STATUS.md).
#     Việc chờ chủ dự án quá OWNER_REMIND giờ (project.conf, mặc định 4, 0 = tắt): nhắc gộp một tin mỗi chừng ấy giờ.
# Script không tốn token khi không có việc: chỉ đọc file và so sánh.
# Một agent chỉ được đánh thức lại khi các file chờ nó THAY ĐỔI, để tránh vòng lặp. Ngoại lệ: lượt auto kết thúc vì lỗi
# thoáng qua (agent.js ghi .run/<ID>.turn, reason=transient|timeout, hay quota sau khi hết giờ chờ) thì chạy lại đúng
# một lần cho mỗi trạng thái file. Lỗi công cụ (auth, denied) thì tạm dừng agent đó, hết hạn mức (quota) thì tạm dừng
# mọi agent auto dùng chung công cụ, tài khoản tới giờ hồi rồi tự chạy lại.
#
# Dòng bất thường (lint) có tiền tố mức độ: "! " là chặn tiến độ (báo ngay khi tập dòng "!" đổi), "~ " là dọn dẹp
# (nhánh đã merge, việc treo tới lúc làm, khoá slot mồ côi…; chỉ báo số dòng, tối đa một lần mỗi ngày).

set -u
# OWNER_PUSH=1 là cách duy nhất để Đại ca lách hook chặn push: agent do watch.sh khởi chạy không bao giờ được thừa hưởng nó
unset OWNER_PUSH
# Nhà chung nhiều repo (workflow/repos.conf ngay tại thư mục hiện tại): gốc là thư mục này, không cần git.
if [ -f "workflow/repos.conf" ]; then ROOT=$(pwd -P); else ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd); fi
W="$ROOT/workflow"
REPOS="$W/repos.conf"
HOME_MODE=0
[ -f "$REPOS" ] && HOME_MODE=1
RUN="$W/.run"
LOGS="$W/logs"
AGENTS="$W/agents.txt"
INTERVAL=30
ONCE=0
LINT=0
RESUME=""
RESET_LOOP=""
MAXWAKES=6
TIMEOUT=60
STALE=24
PORT=4300
FETCH=10
NOMON=0
NOTG=0
STOP=0
RESTART=0
PASS_ARGS=""   # tham số để tự chạy lại (giá trị không có khoảng trắng), bỏ --restart, --stop

need_num() { case "${2:-}" in ''|*[!0-9]*) echo "$1 cần một số nguyên"; exit 1 ;; esac; }
while [ $# -gt 0 ]; do
  case "$1" in
    --once) ONCE=1 ;;
    --lint) LINT=1 ;;
    --interval) need_num "$1" "${2:-}"; shift; INTERVAL="$1" ;;
    --max-wakes) need_num "$1" "${2:-}"; shift; MAXWAKES="$1" ;;
    --timeout) need_num "$1" "${2:-}"; shift; TIMEOUT="$1" ;;
    --stale) need_num "$1" "${2:-}"; shift; STALE="$1" ;;
    --resume) [ -n "${2:-}" ] || { echo "--resume cần ID agent"; exit 1; }; shift; RESUME="$1" ;;
    --reset-loop) [ -n "${2:-}" ] || { echo "--reset-loop cần đường dẫn file (vd F-001-x/tasks/T-01.md)"; exit 1; }; shift; RESET_LOOP="$1" ;;
    --port) need_num "$1" "${2:-}"; shift; PORT="$1" ;;
    --fetch) need_num "$1" "${2:-}"; shift; FETCH="$1" ;;
    --no-monitor) NOMON=1 ;;
    --no-telegram) NOTG=1 ;;
    --stop) STOP=1 ;;
    --restart) RESTART=1 ;;
    *) echo "Tham số không hiểu: $1"; exit 1 ;;
  esac
  shift
done
PASS_ARGS="--interval $INTERVAL --max-wakes $MAXWAKES --timeout $TIMEOUT --stale $STALE --port $PORT --fetch $FETCH"
[ "$NOMON" = 1 ] && PASS_ARGS="$PASS_ARGS --no-monitor"
[ "$NOTG" = 1 ] && PASS_ARGS="$PASS_ARGS --no-telegram"

# conf_get <khoá>: giá trị cuối của KHOÁ=… trong project.conf (bỏ nháy, khoảng trắng, \r)
conf_get() { [ -f "$W/project.conf" ] && sed -n "s/^$1=//p" "$W/project.conf" | tail -n 1 | tr -d '\r" '; }
MAX_RUNNING=$(conf_get MAX_RUNNING)
case "$MAX_RUNNING" in ''|*[!0-9]*) MAX_RUNNING=0 ;; esac
# Bản cài cũ không có khoá này trong project.conf (cập nhật kit giữ nguyên file đó): dùng mặc định 4 giờ
OWNER_REMIND=$(conf_get OWNER_REMIND)
case "$OWNER_REMIND" in ''|*[!0-9]*) OWNER_REMIND=4 ;; esac
# Ngắt vòng lặp sửa lỗi (Circuit Breaker): mặc định 3 lần mở lại task, 2 lần sửa trượt bug; 0 = tắt.
MAX_REOPENS=$(conf_get MAX_REOPENS)
case "$MAX_REOPENS" in ''|*[!0-9]*) MAX_REOPENS=3 ;; esac
MAX_BUG_ROUNDS=$(conf_get MAX_BUG_ROUNDS)
case "$MAX_BUG_ROUNDS" in ''|*[!0-9]*) MAX_BUG_ROUNDS=2 ;; esac
# Cổng kiểm tĩnh Tier-0 trước khi đánh thức Reviewer/Tester: block | warn | off (mặc định off để giữ tương thích dự án cũ)
PREFLIGHT_MODE=$(conf_get PREFLIGHT_MODE | tr '[:upper:]' '[:lower:]')
case "$PREFLIGHT_MODE" in block|warn|off) ;; *) PREFLIGHT_MODE=off ;; esac
# Kiểm song song Reviewer || Tester (in_verify): serial (mặc định) | parallel
VERIFY_MODE=$(conf_get VERIFY_MODE | tr '[:upper:]' '[:lower:]')
case "$VERIFY_MODE" in serial|parallel) ;; *) VERIFY_MODE=serial ;; esac
# Tự mở khoá task blocked khi depends_on đã verified/done (mode parallel): 1 bật | 0 tắt
AUTO_UNBLOCK=$(conf_get AUTO_UNBLOCK)
case "$AUTO_UNBLOCK" in 1) ;; *) AUTO_UNBLOCK=0 ;; esac
# Mềm hoá #team: 1 cho phép mượn agent rảnh của đội khác | 0 khoá cứng theo đội
TEAM_BORROW=$(conf_get TEAM_BORROW)
case "$TEAM_BORROW" in 1) ;; *) TEAM_BORROW=0 ;; esac
# Dòng "Chờ bạn" của Master phải để yên chừng này giây mới tính: Master ghi tạm lúc chuyển bước thì không báo nhầm
NOW_WAIT_SECS=60
# Hết hạn mức mà công cụ không nói giờ hồi: chờ chừng này giây
QUOTA_WAIT_SECS=3600

[ -f "$AGENTS" ] || { echo "Thiếu $AGENTS. Xem README.md."; exit 1; }
mkdir -p "$RUN" "$LOGS"

if [ -n "$RESUME" ]; then
  # Giữ .turnseen: lượt hỏng đã xét rồi, xét lại thì agent bị tạm dừng lại ngay
  rm -f "$RUN/$RESUME.paused" "$RUN/$RESUME.wakes" "$RUN/$RESUME.sig" "$RUN/$RESUME.retried"
  echo "Đã cho $RESUME chạy lại. watch.sh sẽ đánh thức nó ở lần quét tới nếu còn việc chờ."
  exit 0
fi

if [ -n "$RESET_LOOP" ]; then
  _rl_rel=${RESET_LOOP#workflow/}
  _rl_drop="$_rl_rel"
  if [ -f "$W/$_rl_rel" ]; then
    case "$_rl_rel" in
      */tasks/*)
        _rl_tid=$(fm "$W/$_rl_rel" id)
        [ -n "$_rl_tid" ] || _rl_tid=$(basename "$_rl_rel" .md)
        _rl_fd=${_rl_rel%%/*}
        for _rl_b in "$W/$_rl_fd"/bugs/*.md; do
          [ -f "$_rl_b" ] || continue
          [ "$(fm "$_rl_b" task)" = "$_rl_tid" ] && _rl_drop="$_rl_drop|${_rl_b#$W/}"
        done
        _rl_asg=$(fm "$W/$_rl_rel" assignee)
        [ -n "$_rl_asg" ] && rm -f "$RUN/$_rl_asg.sig"
        ;;
    esac
  fi
  if [ -f "$RUN/counters.tsv" ]; then
    awk -F'|' -v d="$_rl_drop" 'BEGIN { n = split(d, a, "|"); for (i = 1; i <= n; i++) drop[a[i]] = 1 } !($1 in drop)' \
      "$RUN/counters.tsv" > "$RUN/counters.tsv.tmp" && mv "$RUN/counters.tsv.tmp" "$RUN/counters.tsv"
  fi
  echo "Đã xoá bộ đếm vòng lặp cho $_rl_rel. watch.sh sẽ đánh thức lại ở lần quét tới."
  exit 0
fi

# Lệnh timeout kiểu GNU (Git Bash, Linux có sẵn; macOS cần coreutils). Trên Windows, timeout.exe của
# hệ thống có cú pháp khác nên thử chạy một lần để chắc đúng loại.
HAS_TIMEOUT=0
timeout 5 true >/dev/null 2>&1 && HAS_TIMEOUT=1

say() { echo "[$(date '+%H:%M:%S')] $*"; }

# running <id>: agent đang chạy thật (tiến trình ghi trong file .pid còn sống). agent.js ghi được "<pid> ns=… boot=…":
# chỉ lấy chữ đầu. Đọc bằng read (lệnh có sẵn của sh), không mở tiến trình: hàm này chạy nhiều lần mỗi vòng quét.
running() {
  [ -f "$RUN/$1.pid" ] || return 1
  _rn_pid=""
  read -r _rn_pid _rn_rest 2>/dev/null < "$RUN/$1.pid"
  case "$_rn_pid" in ''|*[!0-9]*) return 1 ;; esac
  kill -0 "$_rn_pid" 2>/dev/null
}

# mtime_of <file>: giây epoch của lần sửa cuối, rỗng nếu không đọc được. stat -c (GNU, busybox, Git Bash), stat -f
# (macOS, BSD).
mtime_of() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null; }

# hhmm_of <giây epoch>: "HH:MM" (date -d của GNU, busybox; date -r của macOS, BSD), rỗng nếu máy không có cách nào
hhmm_of() { date -d "@$1" '+%H:%M' 2>/dev/null || date -r "$1" '+%H:%M' 2>/dev/null; }

# running_auto_count: số agent auto đang chạy (để giữ trần MAX_RUNNING)
running_auto_count() {
  grep -v '^[[:space:]]*#' "$AGENTS" | awk '$3 == "auto" { print $1 }' | {
    n=0
    while read -r a; do running "$a" && n=$((n + 1)); done
    echo "$n"
  }
}

notify() {
  if [ -f "$W/notify.sh" ]; then sh "$W/notify.sh" "$1" >/dev/null 2>&1; fi
  say "THÔNG BÁO: $1"
}

# fm <file> <khoá>: đọc một khoá trong phần đầu file (giữa hai dòng ---).
# "#" chỉ là chú thích khi có khoảng trắng ở cả hai bên ("status: review  # review | …"), nên "Sửa lỗi #123" giữ nguyên;
# bỏ một cặp ngoặc "…" hay '…' bao quanh giá trị.
# Cùng quy tắc với frontmatter() trong monitor.js.
fm() {
  awk -v k="$2" '
    NR==1 && $0 !~ /^---/ { exit }
    /^---/ { c++; if (c==2) exit; next }
    c==1 && index($0, k ":")==1 {
      v = substr($0, length(k)+2); sub(/[ \t]#([ \t].*)?$/, "", v); gsub(/^[ \t]+|[ \t\r]+$/, "", v)
      if (length(v) >= 2 && (v ~ /^".*"$/ || v ~ /^\047.*\047$/)) v = substr(v, 2, length(v) - 2)
      print v; exit
    }' "$1"
}

# ---------- Đội: mỗi Coder, Tester, Reviewer thuộc một Master ----------
# Dòng "#team master-01: coder-01 tester-01" trong agents.txt (dạng chú thích nên mọi trình đọc agents.txt cũ bỏ qua).
# Cùng cách đọc với readTeams() trong agent.js: bỏ dấu phẩy, bỏ ":" cuối tên Master, ID ở hai dòng thì lấy dòng đầu.
# teams_kv: " coder-01=master-01 tester-01=master-01 " để tra bằng case, không mở tiến trình mỗi lần tra.
teams_kv() {
  awk '{ sub(/\r$/, ""); gsub(/,/, " ") }
       $1 == "#team" && NF >= 3 { h = $2; sub(/:$/, "", h); for (i = 3; i <= NF; i++) if ($i != ":" && !($i in s)) { s[$i] = 1; printf " %s=%s", $i, h } }
       END { printf " " }' "$AGENTS"
}

# team_of <id> <teams_kv>: Master của đội chứa id, rỗng nếu id là người chung
team_of() {
  case "$2" in
    *" $1="*) _to_h=${2#*" $1="}; echo "${_to_h%% *}" ;;
  esac
}

# feature_masters_kv: " F-001-ten=master-01 F-002-ten=master-02 " (dòng master: trong SPEC.md của từng tính năng)
feature_masters_kv() {
  set --
  for f in "$W"/F-*/SPEC.md; do [ -f "$f" ] && set -- "$@" "$f"; done
  [ $# -gt 0 ] || { echo " "; return 0; }
  awk 'FNR == 1 { if (d != "") printf " %s=%s", d, m; d = FILENAME; sub(/\/SPEC\.md$/, "", d); sub(/^.*\//, "", d); m = ""; c = 0 }
       FNR == 1 && $0 !~ /^---/ { c = 2 }
       /^---/ { c++; next }
       c == 1 && index($0, "master:") == 1 { v = substr($0, 8); sub(/[ \t]#([ \t].*)?$/, "", v); gsub(/^[ \t]+|[ \t\r]+$/, "", v); gsub(/^["\047]|["\047]$/, "", v); m = v }
       END { if (d != "") printf " %s=%s", d, m; printf " " }' "$@"
}

# narrow_files <id> <danh sách file>: file agent được làm ở lượt này, theo luật đội (cùng luật với applyTeamRules
# trong agent.js). Thành viên đội: bỏ file của tính năng do Master khác cầm (lint báo cho Master, Đại ca). Người chung có
# việc của nhiều Master: chỉ giữ việc của một Master, luân phiên theo .run/<id>.lastm. Ghi kết quả vào NARROWED và
# PICK (Master được chọn cho người chung, rỗng nếu không phải chọn).
narrow_files() {
  NARROWED=""; PICK=""
  _nf_head=$(team_of "$1" "$TEAMS_KV")
  _nf_all=$(printf '%s\n' "$2" | while IFS= read -r _nf_f; do
    [ -n "$_nf_f" ] || continue
    _nf_m=$(team_of "${_nf_f%%/*}" "$FMASTERS_KV")
    printf '%s %s\n' "${_nf_m:--}" "$_nf_f"
  done)
  if [ -n "$_nf_head" ]; then
    _nf_own=$(printf '%s\n' "$_nf_all" | awk -v h="$_nf_head" 'NF && ($1 == "-" || $1 == h) { print $2 }')
    if [ "$TEAM_BORROW" = 1 ] && [ -z "$_nf_own" ] && ! running "$1"; then
      _nf_masters=$(printf '%s\n' "$_nf_all" | awk 'NF && $1 != "-" { print $1 }' | LC_ALL=C sort -u)
      if [ "$(printf '%s\n' "$_nf_masters" | grep -c .)" -le 1 ]; then
        NARROWED=$2
        PICK=$_nf_masters
      else
        _nf_last=$(cat "$RUN/$1.lastm" 2>/dev/null)
        PICK=$(printf '%s\n' "$_nf_masters" | awk -v l="$_nf_last" '$0 > l { print; exit }')
        [ -n "$PICK" ] || PICK=$(printf '%s\n' "$_nf_masters" | head -n 1)
        NARROWED=$(printf '%s\n' "$_nf_all" | awk -v p="$PICK" 'NF && ($1 == "-" || $1 == p) { print $2 }')
      fi
      return 0
    fi
    NARROWED=$_nf_own
    return 0
  fi
  # LC_ALL=C: thứ tự byte, khớp phép so ">" của awk dưới và sort() của agent.js
  _nf_masters=$(printf '%s\n' "$_nf_all" | awk 'NF && $1 != "-" { print $1 }' | LC_ALL=C sort -u)
  if [ "$(printf '%s\n' "$_nf_masters" | grep -c .)" -le 1 ]; then
    # Chỉ một Master (hay chưa ghi master:): làm hết, vẫn ghi là lượt của Master đó để vòng luân phiên tính đúng
    NARROWED=$2
    PICK=$_nf_masters
    return 0
  fi
  _nf_last=$(cat "$RUN/$1.lastm" 2>/dev/null)
  PICK=$(printf '%s\n' "$_nf_masters" | awk -v l="$_nf_last" '$0 > l { print; exit }')
  [ -n "$PICK" ] || PICK=$(printf '%s\n' "$_nf_masters" | head -n 1)
  NARROWED=$(printf '%s\n' "$_nf_all" | awk -v p="$PICK" 'NF && ($1 == "-" || $1 == p) { print $2 }')
}

# ---------- Master tự canh hộp thư (agent.sh inbox) ----------
# Lệnh canh ghi nhịp tim "<giây epoch> <pid>" vào .run/<Master>.listen mỗi vài giây; cũ hơn ngưỡng này là đã chết.
LISTEN_STALE_SECS=60
# Lệnh canh vừa giao việc cho Master (ghi .run/<Master>.inbox): chờ Master chừng này phút rồi mới coi là lỡ.
MASTER_GRACE_MIN=10

# master_listening <id>: 0 nếu chưa cần báo Đại ca vì Master tự nhận việc: lệnh canh còn sống (nhịp tim mới), hay lệnh
# canh vừa giao việc cho Master chưa quá MASTER_GRACE_MIN phút (Master đang làm lượt đó, sẽ canh lại). Quá hạn mà không
# có lệnh canh nào sống thì báo như cũ: phiên chat có thể đã đóng hay chết giữa lượt. Chữ ký .sig giữ cho chỉ báo một
# lần mỗi khi việc chờ Master thay đổi, nên việc Master cố ý để đó (việc verified chờ việc khác) không bị báo lặp.
master_listening() {
  _ml_listen="$RUN/$1.listen"; _ml_inbox="$RUN/$1.inbox"
  if [ -f "$_ml_listen" ]; then
    _ml_epoch=$(awk 'NR == 1 { print $1 }' "$_ml_listen" 2>/dev/null)
    case "$_ml_epoch" in ''|*[!0-9]*) ;; *) [ $(( $(date +%s) - _ml_epoch )) -lt "$LISTEN_STALE_SECS" ] && return 0 ;; esac
  fi
  [ -f "$_ml_inbox" ] && [ -n "$(find "$_ml_inbox" -mmin -"$MASTER_GRACE_MIN" 2>/dev/null)" ]
}

# job_of <danh sách file>: "F-001 T-01, F-001 B-02" để monitor biết agent đang chạy cho tính năng nào
job_of() {
  echo "$1" | sed -n 's#^\(F-[0-9][0-9]*\)[^/]*/[a-z]*/\([^/]*\)\.md$#\1 \2#p' | awk 'NF { printf "%s%s", (n++ ? ", " : ""), $0 }'
}

# owner_lines <dòng scan có to: owner>: mỗi dòng nói rõ chủ dự án cần làm gì
owner_lines() {
  echo "$1" | awk -F'|' '{
    f = $3; if (match(f, /^F-[0-9]+/)) f = substr(f, 1, RLENGTH)
    if ($3 ~ /\/SPEC\.md$/ && $2 == "acceptance") a = "Xong, chờ bạn nghiệm thu (thử rồi nói \"đạt\" với Master)"
    else if ($3 ~ /\/SPEC\.md$/) a = "Tài liệu chờ bạn duyệt (đọc rồi nói \"duyệt\" với Master)"
    else if ($3 ~ /\/tasks\// && $2 == "verified") a = "Việc kiểm tra đạt, chờ bạn duyệt (thử rồi nói \"đạt\" với Master)"
    else if ($3 ~ /\/questions\//) a = "Câu hỏi chờ bạn trả lời (Master sẽ hỏi trong phiên chat)"
    else a = "Cần bạn xem"
    printf "- [%s] %s: %s (`%s`)\n", f, a, $4, $3
  }'
}

# now_waits <dòng scan có to: owner>: Master đang chờ Đại ca mà không có file to: owner nào nói hộ: dòng đầu của
# .run/<Master>.now bắt đầu bằng "Chờ bạn" (như monitor.js) và đã để yên từ NOW_WAIT_SECS giây. Dòng nhắc tính năng
# nào thì mọi tính năng đó đều đã có file to: owner mới coi là trùng (cùng luật với ownerWaits của monitor).
# Mỗi dòng in ra: "<giây sửa .now>|<ID Master>|<nội dung>". Lúc chọn phương án, làn trực tiếp hay chờ push, dòng .now là
# tín hiệu duy nhất, không có file nào to: owner.
now_waits() {
  _nw_masters=" $(awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*#/ && $2 == "master" { printf "%s ", $1 }' "$AGENTS")"
  _nw_feats=" $(printf '%s\n' "$1" | awk -F'|' 'match($3, /^F-[0-9]+/) { printf "%s ", substr($3, 1, RLENGTH) }')"
  _nw_now=$(date +%s)
  for _nw_f in "$RUN"/*.now; do
    [ -f "$_nw_f" ] || continue
    _nw_id=${_nw_f##*/}; _nw_id=${_nw_id%.now}
    case "$_nw_masters" in *" $_nw_id "*) ;; *) continue ;; esac
    _nw_txt=$(awk '{ sub(/\r$/, ""); sub(/^[ \t]+/, ""); sub(/[ \t]+$/, "") } NF { print; exit }' "$_nw_f")
    # So từng byte: "Chờ bạn", "chờ Bạn", "CHỜ BẠN" (awk tolower không đổi được chữ có dấu)
    case "$_nw_txt" in [Cc]hờ\ [Bb]ạn*|CHỜ\ BẠN*) ;; *) continue ;; esac
    _nw_at=$(mtime_of "$_nw_f")
    case "$_nw_at" in ''|*[!0-9]*) continue ;; esac
    [ $((_nw_now - _nw_at)) -ge "$NOW_WAIT_SECS" ] || continue
    _nw_cov=0
    for _nw_i in $(printf '%s\n' "$_nw_txt" | grep -o 'F-[0-9][0-9]*'); do
      case "$_nw_feats" in *" $_nw_i "*) _nw_cov=1 ;; *) _nw_cov=0; break ;; esac
    done
    [ "$_nw_cov" = 1 ] && continue
    printf '%s|%s|%s\n' "$_nw_at" "$_nw_id" "$_nw_txt"
  done
}

# now_wait_lines <kết quả now_waits>: mỗi dòng nói rõ Master nào đang chờ gì
now_wait_lines() {
  printf '%s\n' "$1" | awk -F'|' 'NF >= 3 { t = $0; sub(/^[^|]*\|[^|]*\|/, "", t); printf "- [%s] %s (Master đang chờ, trả lời trong phiên chat của %s)\n", $2, t, $2 }'
}

# owner_items <dòng scan có to: owner> <kết quả now_waits>: mọi việc chờ Đại ca, mỗi dòng "<giây sửa lần cuối>|<dòng
# hiển thị>", để nhắc việc đã chờ lâu. File việc: giờ sửa file (chỉ là ước lượng, như monitor); .now: giờ sửa .now.
owner_items() {
  printf '%s\n' "$1" | while IFS= read -r _oi_row; do
    [ -n "$_oi_row" ] || continue
    _oi_p=$(printf '%s\n' "$_oi_row" | cut -d'|' -f3)
    printf '%s|%s\n' "$(mtime_of "$W/$_oi_p")" "$(owner_lines "$_oi_row")"
  done
  printf '%s\n' "$2" | while IFS= read -r _oi_row; do
    [ -n "$_oi_row" ] || continue
    printf '%s|%s\n' "${_oi_row%%|*}" "$(now_wait_lines "$_oi_row")"
  done
}

# owner_remind <dòng scan có to: owner> <kết quả now_waits>: việc chờ Đại ca quá OWNER_REMIND giờ thì nhắc một tin gộp,
# rồi chờ thêm OWNER_REMIND giờ mới nhắc lại (.run/owner.remind ghi giây của lần nhắc). Tin ghi số giờ đã chờ: Master
# quên xoá dòng .now thì Đại ca thấy ngay là dòng cũ.
owner_remind() {
  [ "$OWNER_REMIND" -gt 0 ] || { rm -f "$RUN/owner.remind"; return 0; }
  _or_now=$(date +%s); _or_lim=$((OWNER_REMIND * 3600))
  _or_old=$(owner_items "$1" "$2" | awk -F'|' -v n="$_or_now" -v l="$_or_lim" '
    $1 ~ /^[0-9]+$/ && n - $1 >= l { t = $0; sub(/^[^|]*\|/, "", t); printf "%s (đã chờ %d giờ)\n", t, int((n - $1) / 3600) }')
  if [ -z "$_or_old" ]; then rm -f "$RUN/owner.remind"; return 0; fi
  _or_last=$(cat "$RUN/owner.remind" 2>/dev/null)
  case "$_or_last" in ''|*[!0-9]*) _or_last=0 ;; esac
  [ $((_or_now - _or_last)) -ge "$_or_lim" ] || return 0
  echo "$_or_now" > "$RUN/owner.remind"
  notify "Nhắc: việc chờ Đại ca đã quá $OWNER_REMIND giờ:
$(printf '%s\n' "$_or_old" | tr -d '`')"
}

# Liệt kê mọi file trao đổi: <to>|<status>|<đường dẫn tương đối>|<tiêu đề>
# Một lệnh awk đọc phần đầu của mọi file, cùng quy tắc với fm, thay vì 3 lệnh fm mỗi file: trên Git Bash/Windows mỗi
# lần mở tiến trình mất vài chục ms, mấy trăm file là thêm hàng chục giây cho một vòng quét.
# Đọc từng file bằng getline ngay trong BEGIN chứ không theo FNR == 1: file rỗng không có dòng nào nên FNR == 1 không
# bao giờ chạy cho nó, và việc đó biến mất khỏi STATUS.md. Thấy dòng --- thứ hai thì thôi đọc file đó (không cần
# nextfile, busybox awk bản cũ không có). Tiền tố "$W/" đi qua ARGV chứ không qua -v, vì -v hiểu \ là ký tự thoát.
scan() {
  set --
  for f in "$W"/F-*/SPEC.md "$W"/F-*/tasks/*.md "$W"/F-*/questions/*.md "$W"/F-*/bugs/*.md; do
    [ -f "$f" ] && set -- "$@" "$f"
  done
  [ $# -gt 0 ] || return 0
  awk '
    function val(s, k,   v) {
      v = substr(s, length(k) + 2); sub(/[ \t]#([ \t].*)?$/, "", v); gsub(/^[ \t]+|[ \t\r]+$/, "", v)
      if (length(v) >= 2 && (v ~ /^".*"$/ || v ~ /^\047.*\047$/)) v = substr(v, 2, length(v) - 2)
      return v
    }
    BEGIN {
      pre = ARGV[1]
      for (i = 2; i < ARGC; i++) {
        f = ARGV[i]; to = st = ti = ""; c = n = 0; gt = gs = gi = 0
        while ((getline line < f) > 0) {
          if (++n == 1 && line !~ /^---/) break
          if (line ~ /^---/) { if (++c == 2) break; continue }
          if (!gt && index(line, "to:") == 1) { to = val(line, "to"); gt = 1 }
          else if (!gs && index(line, "status:") == 1) { st = val(line, "status"); gs = 1 }
          else if (!gi && index(line, "title:") == 1) { ti = val(line, "title"); gi = 1 }
        }
        close(f)
        p = f; if (index(p, pre) == 1) p = substr(p, length(pre) + 1)
        print (to == "" ? "none" : to) "|" st "|" p "|" ti
      }
      exit
    }' "$W/" "$@"
}

# ---------- Telemetry chuyển trạng thái & bộ đếm ping-pong (.run/transitions.jsonl, .run/counters.tsv) ----------
# Danh sách " <F-NNN-...>|<T-ID> " của các task đang có bug kind: acceptance status: open (không tính vào MAX_REOPENS)
open_acceptance_tasks() {
  set --
  for _oat_b in "$W"/F-*/bugs/*.md; do [ -f "$_oat_b" ] && set -- "$@" "$_oat_b"; done
  [ $# -gt 0 ] || { echo " "; return 0; }
  awk '
    function val(s, k,   v) {
      v = substr(s, length(k) + 2); sub(/[ \t]#([ \t].*)?$/, "", v); gsub(/^[ \t]+|[ \t\r]+$/, "", v)
      if (length(v) >= 2 && (v ~ /^".*"$/ || v ~ /^\047.*\047$/)) v = substr(v, 2, length(v) - 2)
      return v
    }
    function flush_bug(   d) {
      if (knd == "acceptance" && st == "open" && tsk != "") {
        d = cur; sub(/\/bugs\/.*$/, "", d); sub(/^.*\//, "", d)
        printf " %s|%s ", d, tsk
      }
    }
    FNR == 1 {
      if (cur != "") flush_bug()
      cur = FILENAME; knd = st = tsk = ""; c = 0
      if ($0 !~ /^---/) c = 2; else c = 1
      next
    }
    /^---/ { c++; next }
    c == 1 && index($0, "kind:") == 1 { knd = val($0, "kind") }
    c == 1 && index($0, "status:") == 1 { st = val($0, "status") }
    c == 1 && index($0, "task:") == 1 { tsk = val($0, "task") }
    END { if (cur != "") flush_bug(); printf " " }' "$@"
}

# record_transitions <kết quả scan>: ghi đổi trạng thái/người cầm vào .run/transitions.jsonl, cập nhật .run/scan.prev
# và tự cộng bộ đếm ping-pong vào .run/counters.tsv. Bọc nhẹ, lỗi không làm gián đoạn tick().
record_transitions() {
  _rt_now=$(date +%s)
  _rt_acc=$(open_acceptance_tasks)
  _rt_tr="$RUN/transitions.jsonl"
  if [ -f "$_rt_tr" ]; then
    _rt_sz=$(wc -c < "$_rt_tr" 2>/dev/null || echo 0)
    case "$_rt_sz" in ''|*[!0-9]*) _rt_sz=0 ;; esac
    [ "$_rt_sz" -gt 5242880 ] && mv -f "$_rt_tr" "$_rt_tr.1" 2>/dev/null
  fi
  printf '%s\n' "$1" | awk -F'|' -v now="$_rt_now" -v prevf="$RUN/scan.prev" -v cntf="$RUN/counters.tsv" \
      -v trf="$_rt_tr" -v prevtmp="$RUN/scan.prev.tmp" -v cnttmp="$RUN/counters.tsv.tmp" -v acc="$_rt_acc" '
    function jesc(s) { gsub(/\\/, "\\\\", s); gsub(/"/, "\\\"", s); return s }
    function feat_of(r,   a) { split(r, a, "/"); if (a[1] ~ /^F-[0-9]+/) { match(a[1], /^F-[0-9]+/); return substr(a[1], RSTART, RLENGTH) } return "" }
    function item_of(r,   n, a, b) { n = split(r, a, "/"); b = a[n]; sub(/\.md$/, "", b); return b == "SPEC" ? "" : b }
    function is_acc_task(r,   d, t) {
      d = r; sub(/\/tasks\/.*$/, "", d); t = item_of(r)
      return index(acc, " " d "|" t " ") > 0
    }
    BEGIN {
      while ((getline line < prevf) > 0) {
        if (line == "") continue
        n = split(line, p, "|")
        if (n >= 4) { pst[p[1]] = p[2]; pto[p[1]] = p[3]; pts[p[1]] = p[4] + 0 }
      }
      close(prevf)
      while ((getline line < cntf) > 0) {
        if (line == "") continue
        n = split(line, p, "|")
        if (n >= 3) { cnt[p[1] "|" p[2]] = p[3] + 0; cnt_order[++ncnt] = p[1] "|" p[2] }
      }
      close(cntf)
    }
    NF >= 3 && $3 != "" {
      cur_to = $1; cur_st = $2; rel = $3
      if (rel in pst) {
        if (pst[rel] != cur_st || pto[rel] != cur_to) {
          wsec = now - pts[rel]; if (wsec < 0) wsec = 0
          printf "{\"ts\":%d,\"file\":\"%s\",\"feature\":\"%s\",\"task\":\"%s\",\"fromStatus\":\"%s\",\"toStatus\":\"%s\",\"fromTo\":\"%s\",\"toTo\":\"%s\",\"waitSec\":%d}\n",
            now, jesc(rel), jesc(feat_of(rel)), jesc(item_of(rel)), jesc(pst[rel]), jesc(cur_st), jesc(pto[rel]), jesc(cur_to), wsec >> trf
          ts = now
          if (rel ~ /\/tasks\/[^\/]+\.md$/ && pst[rel] != "reopened" && cur_st == "reopened" && !is_acc_task(rel)) {
            k = rel "|task_reopen"
            if (!(k in cnt)) cnt_order[++ncnt] = k
            cnt[k] = cnt[k] + 1
          }
          if (rel ~ /\/bugs\/[^\/]+\.md$/ && pst[rel] == "fixed" && cur_st == "open") {
            k = rel "|bug_round"
            if (!(k in cnt)) cnt_order[++ncnt] = k
            cnt[k] = cnt[k] + 1
          }
        } else {
          ts = pts[rel]
        }
      } else {
        ts = now
      }
      printf "%s|%s|%s|%d\n", rel, cur_st, cur_to, ts > prevtmp
    }
    END {
      close(prevtmp)
      close(trf)
      for (i = 1; i <= ncnt; i++) {
        k = cnt_order[i]
        if (cnt[k] > 0) printf "%s|%d\n", k, cnt[k] > cnttmp
      }
      close(cnttmp)
    }' && mv "$RUN/scan.prev.tmp" "$RUN/scan.prev" && { [ -f "$RUN/counters.tsv.tmp" ] && mv "$RUN/counters.tsv.tmp" "$RUN/counters.tsv" || : > "$RUN/counters.tsv"; }
}

counter_val() {
  [ -f "$RUN/counters.tsv" ] || { echo 0; return 0; }
  awk -F'|' -v r="$1" -v k="$2" '$1 == r && $2 == k { print $3 + 0; f = 1; exit } END { if (!f) print 0 }' "$RUN/counters.tsv"
}

has_disputed_bug() {
  case "$1" in */tasks/*) ;; *) return 1 ;; esac
  [ -f "$W/$1" ] || return 1
  _hdb_fd=${1%%/*}
  _hdb_tid=$(fm "$W/$1" id)
  [ -n "$_hdb_tid" ] || _hdb_tid=$(basename "$1" .md)
  for _hdb_b in "$W/$_hdb_fd"/bugs/*.md; do
    [ -f "$_hdb_b" ] || continue
    [ "$(fm "$_hdb_b" task)" = "$_hdb_tid" ] && [ "$(fm "$_hdb_b" status)" = "disputed" ] && return 0
  done
  return 1
}

# bug_blocked_by_task <bug_rel>: trả 0 nếu task mà bug trỏ tới đang bị giữ (disputed hoặc ngắt mạch ping-pong)
bug_blocked_by_task() {
  case "$1" in */bugs/*) ;; *) return 1 ;; esac
  [ -f "$W/$1" ] || return 1
  _bbt_fd=${1%%/*}
  _bbt_tid=$(fm "$W/$1" task)
  [ -n "$_bbt_tid" ] || return 1
  for _bbt_t in "$W/$_bbt_fd"/tasks/*.md; do
    [ -f "$_bbt_t" ] || continue
    _bbt_id=$(fm "$_bbt_t" id)
    [ -n "$_bbt_id" ] || _bbt_id=$(basename "$_bbt_t" .md)
    [ "$_bbt_id" = "$_bbt_tid" ] || continue
    _bbt_trel=${_bbt_t#$W/}
    has_disputed_bug "$_bbt_trel" && return 0
    [ -n "$(pingpong_reason "$_bbt_trel")" ] && return 0
  done
  return 1
}

# clarify_exhausted <question_rel>: in lý do nếu câu hỏi kind: clarify đã hết số vòng (hops >= max_hops) mà to: chưa về Master
clarify_exhausted() {
  case "$1" in */questions/*) ;; *) return 1 ;; esac
  [ -f "$W/$1" ] || return 1
  [ "$(fm "$W/$1" kind)" = "clarify" ] || return 1
  case "$(fm "$W/$1" status)" in open|answered) ;; *) return 1 ;; esac
  _ce_hops=$(fm "$W/$1" hops)
  case "$_ce_hops" in ''|*[!0-9]*) _ce_hops=0 ;; esac
  _ce_max=$(fm "$W/$1" max_hops)
  case "$_ce_max" in ''|*[!0-9]*) _ce_max=1 ;; esac
  [ "$_ce_hops" -ge "$_ce_max" ] || return 1
  _ce_to=$(fm "$W/$1" to)
  [ -n "$_ce_to" ] && [ "$_ce_to" != "none" ] || return 1
  _ce_fd=${1%%/*}
  _ce_sm=$(fm "$W/$_ce_fd/SPEC.md" master)
  [ "$_ce_to" != "$_ce_sm" ] || return 1
  echo "$_ce_hops/$_ce_max"
  return 0
}

# pingpong_reason <task_rel>: in lý do nếu task reopened bị ngắt mạch ping-pong, rỗng và trả 1 nếu bình thường.
pingpong_reason() {
  case "$1" in */tasks/*) ;; *) return 1 ;; esac
  [ -f "$W/$1" ] || return 1
  [ "$(fm "$W/$1" status)" = "reopened" ] || return 1
  _ppr_fd=${1%%/*}
  _ppr_tid=$(fm "$W/$1" id)
  [ -n "$_ppr_tid" ] || _ppr_tid=$(basename "$1" .md)
  # Kiểm bug cùng task: nếu có acceptance đang open thì không tính ping-pong nội bộ
  for _ppr_b in "$W/$_ppr_fd"/bugs/*.md; do
    [ -f "$_ppr_b" ] || continue
    [ "$(fm "$_ppr_b" task)" = "$_ppr_tid" ] || continue
    if [ "$(fm "$_ppr_b" kind)" = "acceptance" ] && [ "$(fm "$_ppr_b" status)" = "open" ]; then
      return 1
    fi
  done
  if [ "$MAX_REOPENS" -gt 0 ]; then
    _ppr_fm=$(fm "$W/$1" reopen_count)
    case "$_ppr_fm" in ''|*[!0-9]*) _ppr_fm=0 ;; esac
    _ppr_cnt=$(counter_val "$1" task_reopen)
    [ "$_ppr_cnt" -gt "$_ppr_fm" ] && _ppr_fm=$_ppr_cnt
    if [ "$_ppr_fm" -ge "$MAX_REOPENS" ]; then
      echo "mở lại ${_ppr_fm}/${MAX_REOPENS} lần"
      return 0
    fi
  fi
  if [ "$MAX_BUG_ROUNDS" -gt 0 ]; then
    for _ppr_b in "$W/$_ppr_fd"/bugs/*.md; do
      [ -f "$_ppr_b" ] || continue
      [ "$(fm "$_ppr_b" task)" = "$_ppr_tid" ] || continue
      [ "$(fm "$_ppr_b" status)" = "open" ] || continue
      [ "$(fm "$_ppr_b" kind)" = "acceptance" ] && continue
      _ppr_brel=${_ppr_b#$W/}
      _ppr_rr=$(fm "$_ppr_b" reopen_rounds)
      case "$_ppr_rr" in ''|*[!0-9]*) _ppr_rr="" ;; esac
      if [ -z "$_ppr_rr" ]; then
        _ppr_rd=$(fm "$_ppr_b" round)
        case "$_ppr_rd" in ''|*[!0-9]*) _ppr_rr=0 ;; *) _ppr_rr=$((_ppr_rd > 1 ? _ppr_rd - 1 : 0)) ;; esac
      fi
      _ppr_bc=$(counter_val "$_ppr_brel" bug_round)
      [ "$_ppr_bc" -gt "$_ppr_rr" ] && _ppr_rr=$_ppr_bc
      if [ "$_ppr_rr" -ge "$MAX_BUG_ROUNDS" ]; then
        _ppr_bid=$(fm "$_ppr_b" id)
        [ -n "$_ppr_bid" ] || _ppr_bid=$(basename "$_ppr_b" .md)
        echo "lỗi $_ppr_bid sửa trượt ${_ppr_rr}/${MAX_BUG_ROUNDS} lần"
        return 0
      fi
    done
  fi
  return 1
}

# wake_count <id>: số lần agent được đánh thức trong 1 giờ qua (bỏ các mốc cũ hơn)
wake_count() {
  f="$RUN/$1.wakes"
  [ -f "$f" ] || { echo 0; return; }
  awk -v n="$(date +%s)" '$1 > n - 3600' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  grep -c . "$f"
}

# ---------- Kết quả lượt chạy (.run/<ID>.turn do agent.js ghi) ----------
# Một dòng: "at=<giây> exit=<mã> reason=<ok|transient|auth|denied|quota|stopped|timeout> retry_after=<giây|0> files=<số>".
# .run/<ID>.turnseen: dòng .turn đã xét (mỗi lượt chỉ xét một lần). .run/<ID>.retried: chữ ký file đã chạy lại một lần.
# .run/<ID>.paused: một dòng "<dd/mm HH:MM> <lý do>[ until=<giây>]"; có until= thì watch.sh tự chạy lại khi tới giờ.

# turn_val <dòng .turn> <khoá>: giá trị của khoá (rỗng nếu không có)
turn_val() {
  for _tv in $1; do
    case "$_tv" in "$2="*) echo "${_tv#*=}"; return 0 ;; esac
  done
}

# auto_agents: "<ID> <lệnh>" của mọi agent auto trong agents.txt
auto_agents() {
  awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ && $3 == "auto" { id = $1; $1 = $2 = $3 = ""; sub(/^ +/, ""); print id " " $0 }' "$AGENTS"
}

# cli_key <lệnh>: "<tên công cụ>[ <biến môi trường đầu lệnh>…]", ví dụ "claude CLAUDE_CONFIG_DIR=/x". Hai agent cùng
# khoá là cùng công cụ, cùng tài khoản: hết hạn mức thì cùng hết.
cli_key() {
  printf '%s\n' "$1" | awk '{
    i = 1; if ($1 == "env") i = 2
    e = ""
    while (i <= NF && $i ~ /^[A-Za-z_][A-Za-z0-9_]*=/) { e = e " " $i; i++ }
    b = $i; sub(/^.*[\/\\]/, "", b); sub(/\.(exe|cmd)$/, "", b)
    print b e
  }'
}

# paused_until <ID>: giây hết hạn chờ của lần tạm dừng tự hết (hạn mức), rỗng nếu không tạm dừng hay phải chờ Đại ca
paused_until() {
  [ -f "$RUN/$1.paused" ] || return 0
  sed -n 's/.*until=\([0-9][0-9]*\).*/\1/p' "$RUN/$1.paused" | head -n 1
}

# paused_text <ID>: lý do tạm dừng để hiện (bỏ until=)
paused_text() { head -n 1 "$RUN/$1.paused" 2>/dev/null | tr -d '\r' | sed 's/ *until=[0-9]*//'; }

# pause_agent <ID> <lý do>: ghi .paused (thay lý do cũ)
pause_agent() { printf '%s %s\n' "$(date '+%d/%m %H:%M')" "$2" > "$RUN/$1.paused"; }

# last_log <ID>: log mới nhất của agent (tên log bắt đầu bằng ngày giờ nên thứ tự chữ là thứ tự thời gian)
last_log() {
  _llg=""
  for _llg_f in "$LOGS"/*-"$1".log; do [ -f "$_llg_f" ] && _llg=$_llg_f; done
  echo "${_llg#"$ROOT"/}"
}

# turn_handle <ID> <lệnh> <auto_agents> <giây hiện tại>: xét dòng .turn mới của agent (mỗi dòng một lần).
# auth, denied: tạm dừng agent đó, báo một lần kèm cách sửa (chạy lại thì cũng hỏng như vậy, chỉ tốn lượt).
# quota: tạm dừng mọi agent auto cùng công cụ, tài khoản tới giờ hồi. transient, timeout: chạy lại ở đường đánh thức
# (retry_hint). stopped (agent.sh stop), ok: không làm gì.
turn_handle() {
  [ -f "$RUN/$1.turn" ] || return 0
  _th_line=$(head -n 1 "$RUN/$1.turn" | tr -d '\r')
  [ -n "$_th_line" ] || return 0
  [ "$_th_line" = "$(cat "$RUN/$1.turnseen" 2>/dev/null)" ] && return 0
  printf '%s\n' "$_th_line" > "$RUN/$1.turnseen"
  _th_key=$(cli_key "$2")
  _th_tool=${_th_key%% *}
  _th_env=""; [ "$_th_key" = "$_th_tool" ] || _th_env="${_th_key#* } "
  case "$(turn_val "$_th_line" reason)" in
    auth)
      case "$_th_tool" in
        agy) _th_fix="${_th_env}agy login" ;;
        claude) _th_fix="${_th_env}claude /login" ;;
        *) _th_fix="${_th_env}$_th_tool rồi đăng nhập lại" ;;
      esac
      pause_agent "$1" "lỗi đăng nhập $_th_tool: Đại ca chạy $_th_fix"
      notify "Tạm dừng $1: $_th_tool báo cần đăng nhập nên lượt vừa rồi không làm được gì. Đại ca đăng nhập lại ($_th_fix), rồi chạy: sh workflow/watch.sh --resume $1. Log: $(last_log "$1")" ;;
    denied)
      pause_agent "$1" "$_th_tool từ chối quyền: thêm quy tắc allow còn thiếu (xem log)"
      notify "Tạm dừng $1: $_th_tool tự từ chối quyền (auto-denied) nên lượt vừa rồi không làm được gì. Xem log $(last_log "$1") tìm lệnh bị chặn, thêm quy tắc allow còn thiếu (Claude Code: permissions.allow trong .claude/settings.json), rồi chạy: sh workflow/watch.sh --resume $1" ;;
    quota) quota_pause "$1" "$_th_line" "$_th_key" "$3" "$4" ;;
  esac
  return 0
}

# quota_pause <ID báo> <dòng .turn> <cli_key> <auto_agents> <giây hiện tại>: tạm dừng tới giờ hồi mọi agent auto cùng
# khoá công cụ. Agent đang tạm dừng vì lý do khác (chờ Đại ca xem) thì giữ nguyên; đang chờ hạn mức thì chỉ gia hạn.
# Báo một tin khi có agent mới bị tạm dừng.
quota_pause() {
  _qp_until=$(turn_val "$2" retry_after)
  case "$_qp_until" in ''|*[!0-9]*|0) _qp_until=$(( $5 + QUOTA_WAIT_SECS )) ;; esac
  # Giờ hồi đã qua: không tạm dừng, lượt hỏng được chạy lại một lần như lỗi thoáng qua
  [ "$_qp_until" -gt "$5" ] || return 0
  _qp_at=$(hhmm_of "$_qp_until")
  _qp_when="${_qp_at:+lúc $_qp_at, }khoảng $(( (_qp_until - $5 + 59) / 60 )) phút nữa"
  _qp_new=$(printf '%s\n' "$4" | while read -r _qp_id _qp_cmd; do
    [ -n "$_qp_id" ] && [ "$(cli_key "$_qp_cmd")" = "$3" ] || continue
    if [ -f "$RUN/$_qp_id.paused" ]; then
      _qp_old=$(paused_until "$_qp_id")
      [ -n "$_qp_old" ] && [ "$_qp_old" -lt "$_qp_until" ] || continue
      pause_agent "$_qp_id" "hết hạn mức ${3%% *}, tự chạy lại $_qp_when until=$_qp_until"
      continue
    fi
    pause_agent "$_qp_id" "hết hạn mức ${3%% *}, tự chạy lại $_qp_when until=$_qp_until"
    printf ' %s' "$_qp_id"
  done)
  [ -n "$_qp_new" ] || return 0
  notify "Hết hạn mức ${3%% *} (báo từ lượt của $1): tạm dừng$_qp_new tới giờ hồi ($_qp_when). watch.sh tự cho chạy lại; muốn chạy ngay: sh workflow/watch.sh --resume <ID>"
}

# turn_pass: đầu mỗi vòng quét. Agent chờ hạn mức tới giờ thì tự chạy lại (một tin gộp), rồi xét dòng .turn mới của
# mọi agent auto (kể cả khi agent không còn việc: tạm dừng vì đăng nhập, hạn mức vẫn phải báo).
turn_pass() {
  _tp_list=$(auto_agents)
  [ -n "$_tp_list" ] || return 0
  _tp_now=$(date +%s)
  _tp_back=$(printf '%s\n' "$_tp_list" | while read -r _tp_id _tp_cmd; do
    _tp_u=$(paused_until "$_tp_id")
    [ -n "$_tp_u" ] && [ "$_tp_now" -ge "$_tp_u" ] || continue
    rm -f "$RUN/$_tp_id.paused"
    printf ' %s' "$_tp_id"
  done)
  [ -z "$_tp_back" ] || notify "Hết giờ chờ hạn mức, watch.sh cho chạy lại:$_tp_back (lượt bị hạn mức ngắt được chạy lại một lần)."
  printf '%s\n' "$_tp_list" | while read -r _tp_id _tp_cmd; do
    [ -n "$_tp_id" ] && turn_handle "$_tp_id" "$_tp_cmd" "$_tp_list" "$_tp_now"
  done
  return 0
}

# retry_hint <ID> <chữ ký file đang chờ>: lượt vừa rồi bị ngắt (transient, timeout, hay quota mà nay đã hết giờ chờ) khi
# đang làm đúng các file này: in lời nhắc cho lượt chạy lại (mã 0); chỉ một lần cho mỗi chữ ký (.retried). Dòng .turn
# phải mới hơn lần đánh thức (giờ sửa .sig), có file được giao (lượt chỉ có lời nhắn thì thôi).
retry_hint() {
  [ -f "$RUN/$1.turn" ] || return 1
  [ "$(cat "$RUN/$1.retried" 2>/dev/null)" = "$2" ] && return 1
  _rh_line=$(head -n 1 "$RUN/$1.turn" | tr -d '\r')
  _rh_reason=$(turn_val "$_rh_line" reason)
  case "$_rh_reason" in transient|timeout|quota) ;; *) return 1 ;; esac
  case "$(turn_val "$_rh_line" files)" in ''|*[!0-9]*|0) return 1 ;; esac
  _rh_at=$(turn_val "$_rh_line" at)
  case "$_rh_at" in ''|*[!0-9]*) return 1 ;; esac
  _rh_woke=$(mtime_of "$RUN/$1.sig")
  case "$_rh_woke" in ''|*[!0-9]*) _rh_woke=0 ;; esac
  [ "$_rh_at" -ge "$_rh_woke" ] || return 1
  echo "lượt trước bị ngắt ($_rh_reason, mã $(turn_val "$_rh_line" exit)), xem git status và bàn giao trước khi làm tiếp"
}

# has_open_question <thư mục tính năng> <giá trị blocked_by>: còn câu hỏi nào chưa closed không
has_open_question() {
  set -f
  _hoq_ids=$(printf '%s\n' "$2" | tr -d "[]\"'" | tr ',' ' ')
  for d in $_hoq_ids; do
    set +f
    for q in "$1/questions/$d.md" "$1/questions/$d"-*.md; do
      [ -f "$q" ] || continue
      if [ "$(fm "$q" status)" != "closed" ]; then
        return 0
      fi
    done
    set -f
  done
  set +f
  return 1
}

# ---------- Dò nhánh đã merge ----------
# Repo được gọi bằng tên: "." là repo của chế độ một repo (gốc dự án), nhà chung là tên trong repos.conf.

# repo_col <repo> <số cột>: một cột của dòng repo trong repos.conf (2: nhánh chính, 4: tiền tố nhánh)
repo_col() {
  awk -v r="$1" -v c="$2" '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ && $1 == r { print $c; exit }' "$REPOS"
}

# repo_base <repo>: nhánh chính của repo: BASE_BRANCH trong project.conf (mặc định main), nhà chung là cột 2 repos.conf
repo_base() {
  if [ "$1" != . ]; then repo_col "$1" 2; return 0; fi
  _rb=$(conf_get BASE_BRANCH)
  echo "${_rb:-main}"
}

# work_branches <repo>: nhánh làm việc của Đại ca ở repo (WORK_BRANCH; nhà chung: cột 2 các dòng của repo trong
# streams/*.conf). Có thể trùng tiền tố nhánh giao hàng, nên lint không bao giờ bảo Master xoá chúng.
work_branches() {
  if [ "$1" = . ]; then conf_get WORK_BRANCH; return 0; fi
  awk -v r="$1" '{ sub(/\r$/, "") } $1 == r && NF >= 2 { print $2 }' "$W"/streams/*.conf 2>/dev/null
}

# is_merged <thư mục repo> <nhánh chính> <nhánh>: in "yes" khi nhánh đã vào nhánh chính, "no" khi chưa, không in gì
# khi không tìm thấy nhánh. Xét nhánh ở máy trước rồi tới nhánh xa: GitLab, GitHub thường xoá nhánh xa sau khi merge,
# nhánh ở máy còn lại. So với origin/<nhánh chính> (fetch_if_due giữ cho mới) trước, repo không có thì nhánh ở máy.
#   - gộp bằng merge commit: đầu nhánh nằm trong nhánh chính, nhưng không nằm trên dòng cha thứ nhất của nó
#     (nhánh vừa tạo, chưa có commit nào, cũng "nằm trong" nhánh chính nhưng là chưa merge);
#   - gộp kiểu squash: nhánh có commit riêng, nhưng gộp thử (ảo) nhánh vào nhánh chính thì nhánh chính không đổi gì:
#     mọi thay đổi của nhánh đã có trong đó. `git merge-tree --write-tree` (git 2.38+); git cũ hơn thì dùng
#     `git cherry` (chỉ nhận ra khi squash từ đúng một commit).
# Không nhận ra MR gộp kiểu fast-forward (đầu nhánh nằm ngay trên dòng chính, giống hệt nhánh chưa có commit nào).
is_merged() {
  for _im_r in "refs/heads/$3" "refs/remotes/origin/$3"; do
    _im_tip=$(git -C "$1" rev-parse -q --verify "$_im_r^{commit}" 2>/dev/null) || continue
    for _im_t in "refs/remotes/origin/$2" "refs/heads/$2"; do
      git -C "$1" rev-parse -q --verify "$_im_t^{commit}" >/dev/null 2>&1 || continue
      if git -C "$1" merge-base --is-ancestor "$_im_tip" "$_im_t" 2>/dev/null; then
        if git -C "$1" rev-list --first-parent --max-count=20000 "$_im_t" | grep -qx "$_im_tip"; then echo no; else echo yes; fi
        return 0
      fi
      _im_own=$(git -C "$1" rev-list --count "$_im_t..$_im_tip" 2>/dev/null)
      if [ "${_im_own:-0}" -gt 0 ]; then
        _im_mt=$(git -C "$1" merge-tree --write-tree "$_im_t" "$_im_tip" 2>/dev/null | head -n 1)
        if [ -n "$_im_mt" ]; then
          [ "$_im_mt" = "$(git -C "$1" rev-parse "$_im_t^{tree}")" ] && { echo yes; return 0; }
        elif ! git -C "$1" cherry "$_im_t" "$_im_tip" 2>/dev/null | grep -q '^+'; then
          echo yes; return 0
        fi
      fi
      echo no; return 0
    done
    echo no; return 0
  done
}

# is_merged_c <repo> <nhánh chính> <nhánh>: như is_merged, nhưng nhớ kết quả trong .run/ismerged.cache
# ("<repo> <nhánh> <kết quả>") tới lần lint sau: Việc treo và nhánh giao hàng hay hỏi lại cùng một nhánh, mỗi lần
# hỏi là năm, bảy lệnh git
is_merged_c() {
  _imc=$(awk -v r="$1" -v b="$3" '$1 == r && $2 == b { print $3; exit }' "$RUN/ismerged.cache" 2>/dev/null)
  if [ -z "$_imc" ]; then
    if [ "$1" = . ]; then _imc_dir=$ROOT; else _imc_dir="$ROOT/$1"; fi
    # lint_pending gọi hàm này trong vòng `... | while read`: git không được đọc stdin, kẻo nuốt các dòng sau
    [ -n "$2" ] && _imc=$(is_merged "$_imc_dir" "$2" "$3" < /dev/null)
    [ -n "$_imc" ] || _imc=none
    echo "$1 $3 $_imc" >> "$RUN/ismerged.cache"
  fi
  [ "$_imc" = none ] || echo "$_imc"
}

# lint_pending <thư mục tính năng>: mục "## Việc treo" của SPEC.md, mỗi dòng "- chờ <nhánh>: <việc>"; nhánh đã vào
# nhánh chính (kể cả squash, nhánh xa đã xoá) thì tới lúc làm việc đó. Nhà chung ghi được "- chờ <repo>:<nhánh>: <việc>";
# không nêu repo thì thử các repo trong dòng repos: của SPEC (SPEC không có dòng đó thì mọi repo trong repos.conf).
lint_pending() {
  _lp_rows=$(awk -v home="$HOME_MODE" '
    /^## +Việc treo/ { f = 1; next }
    /^## / { f = 0 }
    f && /^[-*] *chờ +[^ :]+ *:/ {
      sub(/\r$/, ""); t = $0; sub(/^[-*] */, "", t)
      s = t; sub(/^chờ +/, "", s); r = ""
      if (home == 1 && s ~ /^[^ :]+:[^ :]+ *:/) { r = substr(s, 1, index(s, ":") - 1); s = substr(s, index(s, ":") + 1) }
      b = s; sub(/ *:.*$/, "", b)
      print r "|" b "|" t
    }' "$1/SPEC.md")
  [ -n "$_lp_rows" ] || return 0
  _lp_all=.
  if [ "$HOME_MODE" = 1 ]; then
    _lp_all=$(list_values "$(fm "$1/SPEC.md" repos)")
    [ -n "$_lp_all" ] || _lp_all=$(repo_names)
  fi
  printf '%s\n' "$_lp_rows" | while IFS='|' read -r _lp_r _lp_b _lp_t; do
    for _lp_repo in ${_lp_r:-$_lp_all}; do
      _lp_base=$(repo_base "$_lp_repo")
      [ "$(is_merged_c "$_lp_repo" "$_lp_base" "$_lp_b")" = yes ] || continue
      _lp_name=$_lp_b; [ "$_lp_repo" = . ] || _lp_name="$_lp_repo:$_lp_b"
      printf '~ `%s/SPEC.md`: việc treo tới lúc làm, %s đã vào %s: %s\n' "${1#"$W"/}" "$_lp_name" "$_lp_base" "$_lp_t"
      break
    done
  done
}

# lint_merged_branches: nhánh giao hàng còn ở máy (tên bắt đầu bằng tiền tố nhánh của repo, như <nhánh tích hợp> giữ
# lại sau khi Đại ca push để mở MR) mà đã vào nhánh chính, kể cả MR gộp kiểu squash: nhắc Master dọn. Không xét nhánh
# chính và nhánh làm việc của Đại ca.
lint_merged_branches() {
  if [ "$HOME_MODE" = 1 ]; then _lmb_repos=$(repo_names); else _lmb_repos=.; fi
  for _lmb_repo in $_lmb_repos; do
    if [ "$_lmb_repo" = . ]; then
      _lmb_pre=$(conf_get MR_PREFIX); _lmb_dir=$ROOT; _lmb_label=""
    else
      _lmb_pre=$(repo_col "$_lmb_repo" 4); _lmb_dir="$ROOT/$_lmb_repo"; _lmb_label="$_lmb_repo: "
    fi
    # Tiền tố trống thì mọi nhánh đều "khớp": không đoán, bỏ qua
    [ -n "$_lmb_pre" ] || continue
    _lmb_base=$(repo_base "$_lmb_repo")
    [ -n "$_lmb_base" ] || continue
    _lmb_keep=" $_lmb_base $(work_branches "$_lmb_repo" | tr '\n' ' ') "
    # Lấy hết danh sách trước rồi mới hỏi git từng nhánh (tên nhánh không có khoảng trắng hay ký tự mẫu)
    _lmb_list=$(git -C "$_lmb_dir" for-each-ref --format='%(refname)' refs/heads 2>/dev/null |
      awk -v p="refs/heads/$_lmb_pre" 'index($0, p) == 1 { print substr($0, 12) }')
    for _lmb_b in $_lmb_list; do
      case "$_lmb_keep" in *" $_lmb_b "*) continue ;; esac
      [ "$(is_merged_c "$_lmb_repo" "$_lmb_base" "$_lmb_b")" = yes ] || continue
      echo "~ ${_lmb_label}nhánh $_lmb_b đã merge vào $_lmb_base (kể cả squash): Master dọn worktree và xoá nhánh"
    done
  done
}

# lint_now: chỉ Master ghi .run/<ID>.now (dòng trạng thái cho monitor); Coder, Reviewer, Tester chờ ai thì ghi vào file
# việc và to:. Monitor đã bỏ qua .now của ID không phải Master; lint nhắc để dòng ghi nhầm được dọn.
lint_now() {
  _ln_masters=" $(awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*#/ && $2 == "master" { printf "%s ", $1 }' "$AGENTS")"
  for _ln_f in "$RUN"/*.now; do
    [ -f "$_ln_f" ] || continue
    _ln_id=${_ln_f##*/}; _ln_id=${_ln_id%.now}
    _ln_txt=""; IFS= read -r _ln_txt < "$_ln_f"
    case "$_ln_txt" in *[![:space:]]*) ;; *) continue ;; esac
    case "$_ln_masters" in
      *" $_ln_id "*) ;;
      *) echo "\`.run/$_ln_id.now\`: chỉ Master ghi .now ($_ln_id không phải Master trong agents.txt); việc đang chờ ghi vào file việc và to:" ;;
    esac
  done
}

# lint_teams: dòng #team trong agents.txt phải chỉ đúng: Master có thật, thành viên có thật và không phải Master, mỗi
# ID chỉ thuộc một đội (agent.js và watch.sh lấy dòng đầu, Master đội sau sẽ tưởng là người của mình)
lint_teams() {
  awk -v ids="$ids" -v masters="$masters" '
    { sub(/\r$/, ""); gsub(/,/, " ") }
    $1 != "#team" || NF < 3 { next }
    {
      h = $2; sub(/:$/, "", h)
      if (index(masters, " " h " ") == 0) printf "`agents.txt`: dòng #team %s: %s không phải Master trong agents.txt\n", h, h
      for (i = 3; i <= NF; i++) {
        m = $i; if (m == ":") continue
        if (index(masters, " " m " ")) printf "`agents.txt`: dòng #team %s: %s là Master, đội chỉ gồm Coder, Tester, Reviewer\n", h, m
        else if (index(ids, " " m " ") == 0) printf "`agents.txt`: dòng #team %s: %s không có trong agents.txt\n", h, m
        if ((m in team) && team[m] != h) printf "`agents.txt`: %s nằm ở cả đội %s và đội %s (mỗi người một đội; người chung thì bỏ khỏi mọi dòng #team)\n", m, team[m], h
        else team[m] = h
      }
    }' "$AGENTS"
}

# lint_team_value <file> <khoá> <ID> <status>: người trong việc phải thuộc đội của Master cầm tính năng ($sm), hay là
# người chung. Master khác thì luôn sai (làn nhanh: tester là chính Master cầm tính năng). Việc đã xong thì bỏ qua.
lint_team_value() {
  [ -n "$sm" ] || return 0
  case "$3" in ''|none|owner) return 0 ;; esac
  [ "$2" = to ] || case "$4" in verified|done) return 0 ;; esac
  case "$masters" in
    *" $3 "*) [ "$3" = "$sm" ] || echo "\`$1\`: $2: $3 là Master khác, tính năng do $sm cầm" ; return 0 ;;
  esac
  _ltv_head=$(team_of "$3" "$TEAMS_KV")
  if [ -n "$_ltv_head" ] && [ "$_ltv_head" != "$sm" ]; then
    if [ "$TEAM_BORROW" = 1 ]; then
      echo "~ \`$1\`: $2: $3 thuộc đội $_ltv_head, mượn tạm cho tính năng của $sm (TEAM_BORROW=1)"
    else
      echo "\`$1\`: $2: $3 thuộc đội $_ltv_head, tính năng do $sm cầm (giao người trong đội $sm hay người chung, hoặc nhờ Đại ca chuyển $3 sang đội $sm trong agents.txt); watch.sh không đánh thức $3 cho việc này"
    fi
  fi
}

# lint_paused: agent đang tạm dừng chờ Đại ca xem (đánh thức quá nhiều lần, lỗi đăng nhập, bị từ chối quyền). Tạm dừng vì
# hạn mức (có until=) tự hết nên không báo. lint_notify nhận ra dòng này qua chữ "agent <ID> đang tạm dừng: ".
lint_paused() {
  for _lpa_f in "$RUN"/*.paused; do
    [ -f "$_lpa_f" ] || continue
    _lpa_id=${_lpa_f##*/}; _lpa_id=${_lpa_id%.paused}
    case "$ids" in *" $_lpa_id "*) ;; *) continue ;; esac
    [ -z "$(paused_until "$_lpa_id")" ] || continue
    echo "! agent $_lpa_id đang tạm dừng: $(paused_text "$_lpa_id"); xong thì chạy: sh workflow/watch.sh --resume $_lpa_id"
  done
}

# lint_slot_locks: khoá slot của run.sh (.run/slots/<n>/holder, dòng worktree= và shared=) mà mọi worktree giữ đều đã
# bị xoá: chỉ báo, không xoá (run.sh slot tự lấy lại khoá mồ côi khi cần). Còn ít nhất một worktree (kể cả shared= của
# nhóm nhà chung) tồn tại thì khoá vẫn đang bận, không báo mồ côi.
lint_slot_locks() {
  for _lsl_h in "$RUN"/slots/*/holder; do
    [ -f "$_lsl_h" ] || continue
    _lsl_n=${_lsl_h%/holder}; _lsl_n=${_lsl_n##*/}
    _lsl_wt=$(sed -n 's/^worktree=//p' "$_lsl_h" | tail -n 1 | tr -d '\r')
    [ -n "$_lsl_wt" ] || continue
    _lsl_alive=0
    while IFS= read -r _lsl_u; do
      [ -n "$_lsl_u" ] || continue
      if [ -d "$_lsl_u" ]; then _lsl_alive=1; break; fi
    done <<EOF
$(sed -n -e 's/^worktree=//p' -e 's/^shared=//p' "$_lsl_h" 2>/dev/null | tr -d '\r')
EOF
    [ "$_lsl_alive" = 0 ] || continue
    echo "~ slot $_lsl_n: khoá mồ côi (worktree $_lsl_wt không còn), run.sh slot sẽ tự lấy lại"
  done
}

# lint: in các trạng thái bất thường, mỗi dòng một chỗ (không in gì là ổn), mỗi dòng có tiền tố mức độ: "! " chặn tiến
# độ, "~ " dọn dẹp. Dòng nào chưa có tiền tố là "!": xếp nhầm một lỗi thật vào nhóm dọn dẹp thì nó bị im, nên mặc định
# là chặn. Dòng "!" in trước. Chạy trong một tiến trình con (đường ống): biến lint_all đặt không lọt ra ngoài.
lint() {
  lint_all | awk 'NF == 0 { next }
    /^~ / { h[++n] = $0; next }
    { if ($0 !~ /^! /) $0 = "! " $0; print }
    END { for (i = 1; i <= n; i++) print h[i] }'
}

# lint_all: mọi phép kiểm. Cách chuyền lượt bằng to: hỏng nhất ở chỗ một việc không còn ai cầm; hàm này tìm những chỗ đó.
lint_all() {
  # Kết quả dò merge chỉ đúng cho lần lint này (nhánh, fetch có thể đã đổi)
  rm -f "$RUN/ismerged.cache"
  # Hook chặn mọi git push là lớp bảo vệ cho mọi công cụ AI; chưa cài thì Đại ca phải cài (agent không tự cài)
  if [ -f "$W/hooks/install.sh" ] && ! (cd "$ROOT" && sh workflow/hooks/install.sh --check) >/dev/null 2>&1; then
    echo "hook chặn git push chưa cài (hay bản cũ, trỏ sai nhà chung): Đại ca chạy sh workflow/hooks/install.sh --check để xem, rồi sh workflow/hooks/install.sh (agent không tự cài)"
  fi
  ids=" owner none $(grep -v '^[[:space:]]*#' "$AGENTS" | awk 'NF {printf "%s ", $1}')"
  masters=" $(awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*#/ && $2 == "master" { printf "%s ", $1 }' "$AGENTS")"
  TEAMS_KV=$(teams_kv)
  lint_teams
  for fd in "$W"/F-*/; do
    [ -d "$fd" ] || continue
    fd=${fd%/}
    sst=""; sm=""
    [ -f "$fd/SPEC.md" ] && { sst=$(fm "$fd/SPEC.md" status); sm=$(fm "$fd/SPEC.md" master); }
    # Tính năng đã xong: không còn gì để kiểm, bỏ qua cả thư mục. Phần lớn thư mục là tính năng cũ, mỗi file mấy lệnh
    # fm: kiểm cả chúng làm mỗi lần lint chậm thêm hàng chục giây trên Windows
    [ "$sst" = "done" ] && continue
    [ -f "$fd/SPEC.md" ] && lint_pending "$fd"
    for f in "$fd/SPEC.md" "$fd"/tasks/*.md "$fd"/questions/*.md "$fd"/bugs/*.md; do
      [ -f "$f" ] || continue
      rel=${f#$W/}
      to=$(fm "$f" to); [ -n "$to" ] || to="none"
      st=$(fm "$f" status)
      # Người được giao (assignee, reviewer, tester, master) phải có trong agents.txt, kể cả khi chưa đến lượt họ:
      # bắt lỗi ngay lúc Master viết file việc, trước khi to: chuyển tới một ID không ai đánh thức được
      people=" "
      for k in assignee reviewer tester master; do
        v=$(fm "$f" "$k")
        [ -n "$v" ] || continue
        case "$ids" in *" $v "*) ;; *) echo "\`$rel\`: $k: $v không có trong agents.txt" ;; esac
        # Đội: kiểm cả lúc tính năng còn draft (Master đang viết việc), trước khi to: chuyển sang người của đội khác
        [ "$k" = master ] || { lint_team_value "$rel" "$k" "$v" "$st"; people="$people$v "; }
      done
      # to: là một người đã kiểm ở trên thì thôi, khỏi báo hai lần
      case "$people" in *" $to "*) ;; *) [ "$to" = "$sm" ] || lint_team_value "$rel" to "$to" "$st" ;; esac
      case "$ids" in
        *" $to "*) ;;
        *) echo "\`$rel\`: to: $to không có trong agents.txt"; continue ;;
      esac
      # Tính năng đang viết tài liệu hoặc đã xong: chỉ kiểm ID
      case "$sst" in draft|done) continue ;; esac
      case "$rel" in
        */tasks/*)
          if [ "$st" = "in_verify" ]; then
            [ -n "$(fm "$f" reviewer)" ] || echo "\`$rel\`: status: in_verify nhưng thiếu reviewer:"
            [ -n "$(fm "$f" tester)" ] || echo "\`$rel\`: status: in_verify nhưng thiếu tester:"
          fi
          if [ "$to" = "none" ]; then
            case "$st" in
              review|reviewed|ready|in_progress|in_review|in_test|reopened)
                # Việc "Kế hoạch kiểm thử" (kind: test-plan) của tính năng tạo trước khi bỏ loại việc này: bình thường
                if [ "$st" = "reviewed" ] && [ "$(fm "$f" kind)" = "test-plan" ]; then :
                elif ! has_open_question "$fd" "$(fm "$f" blocked_by)"; then
                  echo "\`$rel\`: không ai cầm (status: $st, to: none, không còn câu hỏi nào đang mở)"
                fi ;;
            esac
          else
            if [ "$st" = "blocked" ]; then
              echo "\`$rel\`: status: blocked nhưng to: $to (lẽ ra là none)"
            else
              want=""
              case "$st" in
                in_review)
                  want=$(fm "$f" reviewer)
                  [ -n "$want" ] || echo "\`$rel\`: status: in_review nhưng việc không có dòng reviewer:" ;;
                in_test) want=$(fm "$f" tester) ;;
                ready|in_progress|reopened) want=$(fm "$f" assignee) ;;
              esac
              [ -n "$want" ] && [ "$to" != "$want" ] && echo "\`$rel\`: status: $st nhưng to: $to (lẽ ra là $want)"
            fi
          fi ;;
        */questions/*)
          case "$st" in open|answered) [ "$to" = "none" ] && echo "\`$rel\`: câu hỏi $st mà to: none, không ai cầm" ;; esac
          case "$st" in
            answered|closed)
              grep -qE '^[-*> ]*[*_]*(Nguồn|NGUỒN|nguồn)[*_]*[[:space:]]*:' "$f" || echo "\`$rel\`: câu trả lời chưa có dòng \"Nguồn:\"" ;;
          esac
          _ce_lint=$(clarify_exhausted "$rel")
          if [ -n "$_ce_lint" ]; then
            echo "\`$rel\`: câu hỏi clarify đã hết vòng ($_ce_lint) nhưng vẫn to: $to, cần chuyển về Master ($sm)"
          fi ;;
        */bugs/*)
          case "$st" in open|fixed|disputed) [ "$to" = "none" ] && echo "\`$rel\`: lỗi $st mà to: none, không ai cầm" ;; esac
          if [ "$st" = "disputed" ] && [ -n "$sm" ] && [ "$to" != "none" ] && [ "$to" != "$sm" ]; then
            echo "\`$rel\`: lỗi disputed phải trỏ tới Master ($sm), hiện to: $to"
          fi ;;
      esac
      case "$rel" in
        */tasks/*)
          _lpp_reason=$(pingpong_reason "$rel")
          if [ -n "$_lpp_reason" ]; then
            echo "\`$rel\`: ngắt vòng lặp sửa lỗi ($_lpp_reason); Master xem SPEC/đổi model rồi chạy sh workflow/watch.sh --reset-loop $rel"
          fi ;;
      esac
      if [ "$STALE" -gt 0 ] && [ "$to" != "none" ] && [ "$to" != "owner" ] && [ -n "$(find "$f" -mmin +$((STALE * 60)) 2>/dev/null)" ]; then
        echo "\`$rel\`: chờ $to đã hơn $STALE giờ mà không đổi"
      fi
    done
  done
  lint_slots
  lint_port_offsets
  lint_meta
  lint_learn
  [ "$HOME_MODE" = 1 ] && lint_home
  lint_now
  lint_paused
  lint_slot_locks
  # update-kit gặp bản cài cũ (luật chung còn nằm trong DECISIONS.md) thì để bản mới cạnh đó
  [ -f "$W/DECISIONS.kit-new.md" ] && echo "~ DECISIONS.kit-new.md: bản cài theo khuôn cũ, Master tách luật chung theo KIT-CHANGES.md rồi xoá file này"
  lint_merged_branches
  return 0
}

# unit_var <file unit> <KHOÁ>: giá trị gán cuối cùng ở đầu dòng, bỏ chú thích cuối dòng (" # …"), nháy, khoảng trắng
unit_var() { sed -n "s/^$2=//p" "$1" | tail -n 1 | sed 's/[[:space:]]#.*$//' | tr -d "\"' \r"; }

# repo_has_unit <repo>: đã có file unit nào khai UNIT_REPO=<repo> chưa (repo đã được khảo sát)
repo_has_unit() {
  for _rhu in "$W"/stack/*.sh; do
    [ -f "$_rhu" ] || continue
    case "$(basename "$_rhu")" in _*) continue ;; esac
    [ "$(unit_var "$_rhu" UNIT_REPO)" = "$1" ] && return 0
  done
  return 1
}

# Mọi unit (ở nhà chung là unit của mọi repo) cùng chạy trong một slot: PORT_OFFSET trùng là cổng trùng.
lint_port_offsets() {
  for u in "$W"/stack/*.sh; do
    [ -f "$u" ] || continue
    case "$(basename "$u")" in _*) continue ;; esac
    o=$(unit_var "$u" PORT_OFFSET)
    echo "${o:-0} $(basename "$u" .sh)"
  done | awk '
    { units[$1] = units[$1] (units[$1] == "" ? "" : ", ") $2; n[$1]++ }
    END { for (o in n) if (n[o] > 1) print "PORT_OFFSET=" o " trùng ở các unit: " units[o] " (cùng slot sẽ đụng cổng)" }'
}

# Việc đang chạy (chưa xong) mà dùng chung số slot thì tranh cổng và DB tạm của nhau.
# lint_meta: khi agents.txt có dòng "#meta <ID>: tier=fast|strong model=<tên> cost=<1-3>", nhắc bằng dòng "~ " nếu
# Coder trùng model với Reviewer/Tester hoặc việc risk: high đang giao cho bậc fast. Không có #meta thì im hoàn toàn.
meta_lookup() {
  case "$2" in
    *" $1="*) _ml_v=${2#*" $1="}; echo "${_ml_v%% *}" ;;
  esac
}
lint_meta() {
  grep -q '^#meta[[:space:]]' "$AGENTS" 2>/dev/null || return 0
  _lm_models=$(awk '{ sub(/\r$/, "") } $1 == "#meta" && NF >= 3 { id=$2; sub(/:$/, "", id); for (i=3; i<=NF; i++) if ($i ~ /^model=/) { printf " %s=%s", id, substr($i, 7); break } } END { printf " " }' "$AGENTS")
  _lm_tiers=$(awk '{ sub(/\r$/, "") } $1 == "#meta" && NF >= 3 { id=$2; sub(/:$/, "", id); for (i=3; i<=NF; i++) if ($i ~ /^tier=/) { printf " %s=%s", id, tolower(substr($i, 6)); break } } END { printf " " }' "$AGENTS")
  for _lm_fd in "$W"/F-*/; do
    [ -d "$_lm_fd" ] || continue
    _lm_fd=${_lm_fd%/}
    _lm_sst=""
    [ -f "$_lm_fd/SPEC.md" ] && _lm_sst=$(fm "$_lm_fd/SPEC.md" status)
    case "$_lm_sst" in draft|done) continue ;; esac
    for _lm_f in "$_lm_fd"/tasks/*.md; do
      [ -f "$_lm_f" ] || continue
      _lm_st=$(fm "$_lm_f" status)
      case "$_lm_st" in verified|done) continue ;; esac
      _lm_rel=${_lm_f#$W/}
      _lm_asg=$(fm "$_lm_f" assignee)
      _lm_rev=$(fm "$_lm_f" reviewer)
      _lm_tst=$(fm "$_lm_f" tester)
      _lm_rsk=$(fm "$_lm_f" risk | tr '[:upper:]' '[:lower:]')
      _lm_ma=$(meta_lookup "$_lm_asg" "$_lm_models")
      _lm_mr=$(meta_lookup "$_lm_rev" "$_lm_models")
      _lm_mt=$(meta_lookup "$_lm_tst" "$_lm_models")
      _lm_ta=$(meta_lookup "$_lm_asg" "$_lm_tiers")
      [ -n "$_lm_ma" ] && [ -n "$_lm_mr" ] && [ "$_lm_ma" = "$_lm_mr" ] && echo "~ \`$_lm_rel\`: $_lm_asg và $_lm_rev dùng chung model ($_lm_ma) theo #meta"
      [ -n "$_lm_ma" ] && [ -n "$_lm_mt" ] && [ "$_lm_asg" != "$_lm_tst" ] && [ "$_lm_ma" = "$_lm_mt" ] && echo "~ \`$_lm_rel\`: $_lm_asg và $_lm_tst dùng chung model ($_lm_ma) theo #meta"
      [ "$_lm_rsk" = "high" ] && [ "$_lm_ta" = "fast" ] && echo "~ \`$_lm_rel\`: việc risk: high đang giao cho $_lm_asg (tier=fast theo #meta)"
    done
  done
}

lint_learn() {
  [ -f "$W/learn.js" ] && command -v node >/dev/null 2>&1 || return 0
  for _ll_b in "$W"/F-*/bugs/*.md; do
    [ -f "$_ll_b" ] || continue
    node "$W/learn.js" --lint 2>/dev/null
    return 0
  done
}

lint_slots() {
  for _lsl_fd in "$W"/F-*/; do
    [ -d "$_lsl_fd" ] || continue
    [ -f "${_lsl_fd}SPEC.md" ] && [ "$(fm "${_lsl_fd}SPEC.md" status)" = "done" ] && continue
    for f in "${_lsl_fd}"tasks/*.md; do
      [ -f "$f" ] || continue
      case "$(fm "$f" status)" in ready|in_progress|in_review|in_test|reopened) ;; *) continue ;; esac
      grep -oE 'Slot( Tester)?:[`* ]*[0-9]+' "$f" | grep -oE '[0-9]+$' | sort -u | sed "s#\$# ${f#$W/}#"
    done
  done | awk '
    { seen[$1] = seen[$1] (seen[$1] == "" ? "" : ", ") "`" $2 "`"; n[$1]++ }
    END { for (s in n) if (n[s] > 1) print "slot " s " đang dùng ở nhiều việc chưa xong: " seen[s] }'
}

# repo_names: các tên repo trong repos.conf, mỗi dòng một tên
repo_names() { awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ { print $1 }' "$REPOS"; }

# list_values <giá trị kiểu [a, b] hoặc a b>: mỗi phần tử một dòng
list_values() { printf '%s\n' "$1" | tr -d "[]\"'" | tr ', ' '\n\n' | awk 'NF'; }

# Nhà chung: mọi repo nhắc tới (unit, luồng, SPEC, việc) phải có trong repos.conf và là repo git thật.
lint_home() {
  names=" $(repo_names | tr '\n' ' ')"
  [ "$names" != " " ] || echo "\`workflow/repos.conf\`: chưa có repo nào"
  awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ && (NF < 4 || ($3 != "merge" && $3 != "mr")) {
    printf "`workflow/repos.conf`: dòng của %s phải đủ 4 cột: tên, nhánh chính, merge|mr, tiền tố nhánh (hook sẽ chặn mọi push của repo này)\n", $1 }' "$REPOS"
  for n in $names; do
    _lh_top=$(git -C "$ROOT/$n" rev-parse --show-toplevel 2>/dev/null)
    if [ -z "$_lh_top" ] || [ "$(cd "$_lh_top" && pwd -P)" != "$(cd "$ROOT/$n" 2>/dev/null && pwd -P)" ]; then
      echo "\`workflow/repos.conf\`: $n không phải thư mục gốc của một repo git ở $ROOT/$n"
    fi
  done
  for u in "$W"/stack/*.sh; do
    [ -f "$u" ] || continue
    case "$(basename "$u")" in _*) continue ;; esac
    r=$(unit_var "$u" UNIT_REPO)
    if [ -z "$r" ]; then echo "\`${u#$W/}\`: chưa khai UNIT_REPO (nhà chung bắt buộc)"; continue; fi
    case "$names " in *" $r "*) ;; *) echo "\`${u#$W/}\`: UNIT_REPO=$r không có trong repos.conf" ;; esac
  done
  for s in "$W"/streams/*.conf; do
    [ -f "$s" ] || continue
    awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ { print $1 }' "$s" | while read -r r; do
      case "$names " in *" $r "*) ;; *) echo "\`${s#$W/}\`: repo $r không có trong repos.conf" ;; esac
    done
  done
  for fd in "$W"/F-*/; do
    [ -f "$fd/SPEC.md" ] || continue
    fd=${fd%/}
    sst=$(fm "$fd/SPEC.md" status)
    [ "$sst" = done ] && continue
    st=$(fm "$fd/SPEC.md" stream)
    if [ -n "$st" ] && [ ! -f "$W/streams/$st.conf" ]; then echo "\`${fd#$W/}/SPEC.md\`: stream: $st nhưng không có workflow/streams/$st.conf"; fi
    for r in $(list_values "$(fm "$fd/SPEC.md" repos)"); do
      case "$names " in *" $r "*) ;; *) echo "\`${fd#$W/}/SPEC.md\`: repos có $r, không có trong repos.conf" ;; esac
      if ! repo_has_unit "$r"; then
        echo "\`${fd#$W/}/SPEC.md\`: repo $r chưa có file unit nào (chưa khảo sát: master-first-run.md)"
      fi
    done
    for f in "$fd"/tasks/*.md; do
      [ -f "$f" ] || continue
      case "$(fm "$f" status)" in done|verified) continue ;; esac
      rv=$(fm "$f" repo)
      if [ -z "$rv" ]; then echo "\`${f#$W/}\`: thiếu repo: (nhà chung: mỗi việc ghi repo của nó)"; continue; fi
      for r in $(list_values "$rv"); do
        case "$names " in *" $r "*) ;; *) echo "\`${f#$W/}\`: repo: $r không có trong repos.conf" ;; esac
      done
    done
  done
}

# Chữ ký nội dung của một danh sách file (để biết có gì thay đổi)
sig_of() {
  [ -n "$1" ] || { echo "empty"; return; }
  # shellcheck disable=SC2086
  (cd "$W" && echo "$1" && cat $1) | cksum | awk '{print $1}'
}

# make_prompt <id> <vai> <danh sách file>: lời nhắn cho agent, chỉ trỏ tới đúng file cần đọc
make_prompt() {
  list=$(echo $3)   # gộp các dòng thành một dòng, cách nhau một khoảng trắng
  if [ "$2" = "master" ]; then
    echo "Xử lý việc đang chờ (to: $1): $list"
  else
    echo "Đọc AGENTS.md và workflow/roles/$2.md rồi làm theo. ID của bạn: $1. Vai: $2. Các file đang chờ bạn (to: $1): $list. Chỉ xử lý những file đó. File trong workflow/ luôn sửa ở thư mục bạn đang được mở (thư mục gốc dự án), không sửa bản trong worktree. Xong phần của mình thì đổi to: sang người kế tiếp. Trả lời ngắn."
  fi
}

# to_clipboard: chép stdin vào clipboard nếu máy có công cụ phù hợp (Windows, macOS, Linux).
# Mã 0: đã chép; 1: có công cụ mà chép lỗi; 2: máy không có công cụ nào.
# Lỗi của công cụ bị ẩn (clip.exe in "ERROR: Access is denied." khi ứng dụng khác đang giữ clipboard, xclip in lỗi khi
# không có màn hình): nơi gọi báo một câu dễ hiểu kèm chỗ để lời nhắn.
to_clipboard() {
  if command -v clip.exe >/dev/null 2>&1 && command -v iconv >/dev/null 2>&1; then
    # clip.exe chỉ hiểu đúng tiếng Việt khi nhận UTF-16LE
    iconv -f UTF-8 -t UTF-16LE | clip.exe 2>/dev/null
  elif command -v pbcopy >/dev/null 2>&1; then pbcopy 2>/dev/null
  elif [ -n "${WAYLAND_DISPLAY:-}" ] && command -v wl-copy >/dev/null 2>&1; then
    if command -v timeout >/dev/null 2>&1; then timeout 3 wl-copy >/dev/null 2>&1; else wl-copy >/dev/null 2>&1; fi
  elif [ -n "${DISPLAY:-}" ] && command -v xclip >/dev/null 2>&1; then
    if command -v timeout >/dev/null 2>&1; then timeout 3 xclip -selection clipboard >/dev/null 2>&1; else xclip -selection clipboard >/dev/null 2>&1; fi
  else cat >/dev/null; return 2
  fi
}

# open_window <id> <vai> <lệnh> <danh sách file>: mở cửa sổ terminal mới chạy công cụ ở dạng tương tác
open_window() {
  id="$1"; role="$2"; cmd="$3"; files="$4"
  make_prompt "$id" "$role" "$files" > "$RUN/$id.prompt"
  log="$LOGS/$(date '+%Y%m%d-%H%M%S')-$id.log"
  launcher="$RUN/$id.window.sh"
  cat > "$launcher" <<EOF
#!/usr/bin/env sh
# Do watch.sh sinh để mở cửa sổ cho $id. Đừng sửa tay.
cd "$ROOT" || exit 1
echo \$\$ > "$RUN/$id.pid"
echo "[mở cửa sổ \$(date '+%H:%M:%S'), lệnh: $cmd]" > "$log"
printf '\033]0;%s\007' "$id ($role)"
echo "== $id ($role) == Cửa sổ do watch.sh mở. Lời nhắn đã gửi sẵn cho công cụ."
$cmd "\$(cat "$RUN/$id.prompt")"
code=\$?
echo "[kết thúc, mã \$code]" >> "$log"
rm -f "$RUN/$id.pid"
echo
echo "Công cụ đã thoát (mã \$code). Bấm Enter để đóng cửa sổ."
read -r _
EOF
  if command -v wt.exe >/dev/null 2>&1 && command -v cygpath >/dev/null 2>&1; then
    # Windows Terminal: chạy Git Bash trong một cửa sổ mới
    wt.exe -w new nt --title "$id" "$(cygpath -w /)\\bin\\bash.exe" --login "$(cygpath -w "$launcher")" >/dev/null 2>&1 &
  elif command -v mintty >/dev/null 2>&1; then
    mintty -t "$id" /bin/sh "$launcher" >/dev/null 2>&1 &
  elif command -v osascript >/dev/null 2>&1; then
    osascript -e "tell application \"Terminal\" to do script \"sh '$launcher'\"" >/dev/null 2>&1
  elif command -v x-terminal-emulator >/dev/null 2>&1; then
    x-terminal-emulator -e sh "$launcher" >/dev/null 2>&1 &
  else
    notify "Không mở được cửa sổ cho $id: máy không có Windows Terminal, mintty, Terminal (macOS) hay x-terminal-emulator. Chạy tay: sh $launcher"
    return
  fi
  say "Mở cửa sổ cho $id ($role)."
}

wake() { # wake <id> <vai> <lệnh> <danh sách file> [lời nhắc kèm theo, ví dụ khi chạy lại lượt bị ngắt]
  id="$1"; role="$2"; cmd="$3"; files="$4"; _wk_msg=${5:-}
  # Nếu agent dùng claude, agy hoặc opencode và có agent.js, đánh thức qua agent.js để lưu & dùng lại session cũ.
  if [ -f "$W/agent.js" ] && command -v node >/dev/null 2>&1; then
    for tok in $cmd; do
      case "$(basename "$tok" 2>/dev/null)" in
        claude|agy|opencode)
          file_csv=$(printf '%s\n' "$files" | awk 'NF { printf "%s%s", (n++ ? "," : ""), $0 }')
          # --from watch.sh: lời nhắc không phải tin của Đại ca, không ghi vào khung trò chuyện như tin Đại ca
          if [ -n "$_wk_msg" ]; then
            node "$W/agent.js" wake "$id" --files "$file_csv" --timeout "$TIMEOUT" --msg "$_wk_msg" --from watch.sh
          else
            node "$W/agent.js" wake "$id" --files "$file_csv" --timeout "$TIMEOUT"
          fi
          _wk_rc=$?
          case $_wk_rc in
            0) return 0 ;;
            3)
              # Agent đang chạy hay đang được khởi chạy (Master vừa tự gọi): KHÔNG chạy lệnh thô bên dưới, vì sẽ có
              # hai phiên làm cùng một việc. Xoá chữ ký và mốc đánh thức vừa ghi để vòng quét sau thử lại. Không đụng
              # .job: đó là nhãn của lượt đang chạy.
              rm -f "$RUN/$id.sig"
              [ -f "$RUN/$id.wakes" ] && sed '$d' "$RUN/$id.wakes" > "$RUN/$id.wakes.tmp" && mv "$RUN/$id.wakes.tmp" "$RUN/$id.wakes"
              say "$id đang chạy hay đang được khởi chạy, vòng sau thử lại."
              return 1 ;;
            6)
              # Việc của Master khác đội (agents.txt vừa đổi giữa lúc quét và lúc gọi): giữ chữ ký, lint báo Master
              say "$id không nhận việc của tính năng do Master khác đội cầm (xem Bất thường)."
              return 1 ;;
          esac
          break ;;
      esac
    done
  fi
  job_of "$files" > "$RUN/$id.job"
  prompt=$(make_prompt "$id" "$role" "$files")
  [ -z "$_wk_msg" ] || prompt="$prompt Lời nhắn từ watch.sh: $_wk_msg."
  log="$LOGS/$(date '+%Y%m%d-%H%M%S')-$id.log"
  tcmd=""
  [ "$TIMEOUT" -gt 0 ] && [ "$HAS_TIMEOUT" = 1 ] && tcmd="timeout ${TIMEOUT}m"
  (
    cd "$ROOT" || exit 1
    # shellcheck disable=SC2086
    $tcmd $cmd "$prompt" > "$log" 2>&1 < /dev/null
    code=$?
    echo "[kết thúc, mã $code]" >> "$log"
    if [ -n "$tcmd" ] && [ "$code" = 124 ]; then
      echo "[hết giờ: chạy quá $TIMEOUT phút nên bị dừng]" >> "$log"
      notify "$id ($role) chạy quá $TIMEOUT phút nên bị dừng. Xem log ${log#$ROOT/}"
    elif [ "$code" != 0 ]; then
      notify "$id ($role) kết thúc với lỗi (mã $code). Xem log ${log#$ROOT/}"
    fi
  ) &
  echo $! > "$RUN/$id.pid"
  say "Đánh thức $id ($role). Log: ${log#$ROOT/}"
}

write_status() { # write_status <kết quả scan>
  data="$1"; out="$W/STATUS.md"; tmp="$RUN/STATUS.tmp"
  {
    echo "# Trạng thái"
    echo
    echo "_Do watch.sh tự sinh lúc $(date '+%d/%m/%Y %H:%M'). Đừng sửa tay._"
    echo
    echo "## Chờ bạn"
    echo
    owner=$(echo "$data" | awk -F'|' '$1=="owner"')
    [ -z "$owner" ] || owner_lines "$owner"
    [ -z "${NOW_WAITS:-}" ] || now_wait_lines "$NOW_WAITS"
    [ -n "$owner" ] || [ -n "${NOW_WAITS:-}" ] || echo "Không có."
    echo
    echo "## Bất thường"
    echo
    # Dòng chặn tiến độ trước, dòng dọn dẹp gom dưới một mục (lint.txt của bản cũ không có tiền tố: coi là chặn)
    if [ -s "$RUN/lint.txt" ]; then
      awk '/^~ / { h[++n] = substr($0, 3); next } NF { sub(/^! /, ""); print "- " $0 }
           END { if (n) { print "- Dọn dẹp, không gấp (" n " dòng):"; for (i = 1; i <= n; i++) print "  - " h[i] } }' "$RUN/lint.txt"
    else
      echo "Không có."
    fi
    echo
    echo "## Agent"
    echo
    echo "| Agent | Vai | Đánh thức | Đang chạy | File đang chờ |"
    echo "|---|---|---|---|---|"
    grep -v '^[[:space:]]*#' "$AGENTS" | grep -v '^[[:space:]]*$' | while read -r id role mode rest; do
      n=$(echo "$data" | awk -F'|' -v a="$id" '$1==a' | grep -c . )
      running="không"; running "$id" && running="**đang chạy**"
      [ -f "$RUN/$id.paused" ] && running="⏸ **tạm dừng** từ $(paused_text "$id"), chạy lại: \`sh workflow/watch.sh --resume $id\`"
      list=$(echo "$data" | awk -F'|' -v a="$id" '$1==a {printf "%s ", $3}')
      warn=""
      if [ "$n" -gt 0 ] && ! running "$id" && [ -f "$RUN/$id.sig" ] && [ "$mode" = "auto" ]; then
        files=$(echo "$data" | awk -F'|' -v a="$id" '$1==a {print $3}')
        [ "$(sig_of "$files")" = "$(cat "$RUN/$id.sig")" ] && warn=" ⚠ đã đánh thức nhưng chưa xử lý xong, xem log"
      fi
      echo "| $id | $role | $mode | $running | ${list:-–}$warn |"
    done
    echo
    echo "## Tính năng"
    for d in "$W"/F-*/; do
      [ -d "$d" ] || continue
      name=$(basename "$d")
      extra=""
      if [ -f "$d/SPEC.md" ]; then
        sv=$(fm "$d/SPEC.md" stream); rv=$(fm "$d/SPEC.md" repos)
        [ -n "$sv" ] && extra=" · luồng $sv"
        [ -n "$rv" ] && extra="$extra · repo $(list_values "$rv" | tr '\n' ' ' | sed 's/ $//')"
      fi
      echo
      echo "### $name$extra"
      echo
      echo "| File | Tiêu đề | Trạng thái | Đang chờ |"
      echo "|---|---|---|---|"
      echo "$data" | awk -F'|' -v p="$name/" 'index($3,p)==1 {printf "| `%s` | %s | %s | %s |\n", substr($3, length(p)+1), $4, $2, $1}'
    done
  } > "$tmp"
  # Chỉ ghi khi nội dung (bỏ dòng giờ) thay đổi, để file không đổi liên tục
  if [ ! -f "$out" ] || [ "$(grep -v '^_Do watch.sh' "$tmp")" != "$(grep -v '^_Do watch.sh' "$out")" ]; then
    mv "$tmp" "$out"
  else
    rm -f "$tmp"
  fi
}

# unit_sub_repos: repo con khai bằng UNIT_REPO trong file unit ở chế độ một repo (bố cục cũ; hooks/install.sh cũng cài
# hook vào đó). Lọc như hooks/install.sh: giá trị gán cuối của mỗi file, bỏ trống, ".", đường dẫn tuyệt đối, có "..".
unit_sub_repos() {
  awk 'FNR == 1 { if (v != "") print v; v = "" }
       /^UNIT_REPO=/ { v = substr($0, 11); sub(/[ \t]#.*$/, "", v); gsub(/["\047 \t\r]/, "", v) }
       END { if (v != "") print v }' "$W"/stack/*.sh 2>/dev/null |
    awk '$0 != "." && $0 !~ /^\// && $0 !~ /^[A-Za-z]:/ && $0 !~ /(^|\/)\.\.(\/|$)/ && !seen[$0]++'
}

# lint_sig: dấu của mọi thứ lint đọc: nội dung file trao đổi, .now, .hist, agents.txt, project.conf, repos.conf, file
# unit, luồng, bản hook của kit; ở từng repo: chỗ đặt hook (core.hooksPath, husky), hook pre-push đã cài, các nhánh
# (heads, origin). Nhà chung không phải repo git nên lặp từng repo trong repos.conf. Lấy theo nội dung chứ không theo
# giờ sửa: chạy được cả trên macOS (ls --time-style chỉ có ở bản GNU), không bỏ sót hai lần sửa trong cùng một giây.
# Vài tiến trình mỗi vòng quét, thay cho hàng trăm lệnh fm, git của lint.
LAST_LINT=0; LAST_LINT_SIG=""; LINT_EVERY=300
lint_sig() {
  if [ "$HOME_MODE" = 1 ]; then _ls_repos=$(repo_names 2>/dev/null); else _ls_repos=". $(unit_sub_repos)"; fi
  {
    for _ls_fd in "$W"/F-*/; do
      [ -d "$_ls_fd" ] || continue
      if [ -f "${_ls_fd}SPEC.md" ] && [ "$(fm "${_ls_fd}SPEC.md" status)" = "done" ]; then
        printf '%s done\n' "$_ls_fd"
        continue
      fi
      for f in "${_ls_fd}"*.md "${_ls_fd}"*/*.md; do
        [ -f "$f" ] && { printf '%s\n' "$f"; cat "$f" 2>/dev/null; }
      done
    done
    for f in "$RUN"/*.now "$RUN"/*.hist "$RUN"/*.paused "$RUN"/counters.tsv "$RUN"/slots/*/holder \
             "$AGENTS" "$W/project.conf" "$REPOS" "$W/DECISIONS.kit-new.md" \
             "$W"/stack/*.sh "$W"/streams/*.conf "$W/hooks/pre-push" "$W/hooks/install.sh"; do
      [ -f "$f" ] && printf '%s\n' "$f"
    done
    cat "$RUN"/*.now "$RUN"/*.hist "$RUN"/*.paused "$RUN"/counters.tsv "$RUN"/slots/*/holder \
        "$AGENTS" "$W/project.conf" "$REPOS" \
        "$W"/stack/*.sh "$W"/streams/*.conf "$W/hooks/pre-push" "$W/hooks/install.sh" 2>/dev/null
    for _ls_n in $_ls_repos; do
      if [ "$_ls_n" = . ]; then _ls_d=$ROOT; else _ls_d="$ROOT/$_ls_n"; fi
      _ls_h=$(git -C "$_ls_d" rev-parse --git-path hooks 2>/dev/null)
      case $_ls_h in ''|/*|[A-Za-z]:*) ;; *) _ls_h="$_ls_d/$_ls_h" ;; esac
      printf '%s %s\n' "$_ls_n" "$_ls_h"
      # Hook thường, hook kiểu husky (.husky/_/h gọi .husky/pre-push)
      [ -z "$_ls_h" ] || cat "$_ls_h/pre-push" "$_ls_h/h" "${_ls_h%/*}/pre-push" 2>/dev/null
      git -C "$_ls_d" for-each-ref --format='%(refname) %(objectname)' refs/heads refs/remotes/origin 2>/dev/null
    done
  } | cksum
}

# extra_parallel_files <id> <role>: tìm thêm việc fan-out (in_verify) và Test-First (suite_status: pending)
extra_parallel_files() {
  for _ep_fd in "$W"/F-*/; do
    [ -d "$_ep_fd" ] || continue
    _ep_sst=""
    [ -f "${_ep_fd}SPEC.md" ] && _ep_sst=$(fm "${_ep_fd}SPEC.md" status)
    [ "$_ep_sst" = "done" ] || [ "$_ep_sst" = "draft" ] && continue
    for _ep_f in "${_ep_fd}"tasks/*.md; do
      [ -f "$_ep_f" ] || continue
      _ep_st=$(fm "$_ep_f" status)
      if [ "$2" = "reviewer" ] && [ "$_ep_st" = "in_verify" ]; then
        if [ "$(fm "$_ep_f" reviewer)" = "$1" ]; then
          _ep_rs=$(fm "$_ep_f" review_status)
          [ "${_ep_rs:-pending}" = "pending" ] && echo "${_ep_f#$W/}"
        fi
      elif [ "$2" = "tester" ]; then
        if [ "$_ep_st" = "in_verify" ] && [ "$(fm "$_ep_f" tester)" = "$1" ]; then
          _ep_ts=$(fm "$_ep_f" test_status)
          [ "${_ep_ts:-pending}" = "pending" ] && echo "${_ep_f#$W/}"
        elif { [ "$_ep_st" = "ready" ] || [ "$_ep_st" = "in_progress" ]; } && [ "$(fm "$_ep_f" tester)" = "$1" ] && [ "$(fm "$_ep_f" suite_status)" = "pending" ]; then
          echo "${_ep_f#$W/}"
        fi
      fi
    done
  done
}

tick() {
  if [ "$AUTO_UNBLOCK" = 1 ] && [ -f "$W/transition.js" ] && command -v node >/dev/null 2>&1; then
    node "$W/transition.js" --auto-unblock >/dev/null 2>&1 || true
  fi
  data=$(scan)
  record_transitions "$data"
  # Đội và Master của từng tính năng: đọc một lần mỗi vòng, tra trong vòng lặp bằng case
  TEAMS_KV=$(teams_kv); FMASTERS_KV=$(feature_masters_kv)
  beat
  # Lượt auto vừa kết thúc vì lỗi công cụ, hạn mức: tạm dừng (hay tự chạy lại khi hết giờ chờ) trước khi đánh thức ai
  turn_pass
  # Agent trong agents.txt
  grep -v '^[[:space:]]*#' "$AGENTS" | grep -v '^[[:space:]]*$' | while read -r id role mode cmd; do
    # subagent: Master tự gọi trong phiên chat của nó, watch.sh không đánh thức và không báo
    [ "$mode" = "subagent" ] && continue
    # Dọn dấu "đang chạy" của tiến trình đã chết (ví dụ cửa sổ bị đóng bằng nút X)
    [ -f "$RUN/$id.pid" ] && ! running "$id" && rm -f "$RUN/$id.pid"
    files=$(echo "$data" | awk -F'|' -v a="$id" '$1==a {print $3}')
    if [ "$role" = "reviewer" ] || [ "$role" = "tester" ]; then
      _ep_extra=$(extra_parallel_files "$id" "$role")
      if [ -n "$_ep_extra" ]; then
        files=$(printf '%s\n%s\n' "$files" "$_ep_extra" | awk 'NF && !seen[$0]++')
      fi
    fi
    [ -n "$files" ] || { rm -f "$RUN/$id.sig" "$RUN/$id.queued" "$RUN/$id.served" "$RUN/$id.retried"; continue; }
    [ "$mode" = "auto" ] && running "$id" && continue
    # Chữ ký tính trên MỌI file đang chờ agent, trước khi lọc theo đội: người chung luân phiên Master nên danh sách đã
    # lọc đổi mỗi vòng, tính trên đó thì vòng nào cũng "có gì mới" và agent bị đánh thức, bị báo lặp mãi. Tính trên cả
    # danh sách thì chỉ đánh thức lại khi có file đổi thật (làm xong việc của Master này là tới lượt Master kia).
    all_files=$files
    PICK=""
    if [ "$role" = "master" ]; then
      # Master đang tự canh hộp thư (agent.sh inbox) thì nó tự nhận việc: không báo Đại ca, không chép clipboard.
      # Không ghi .sig, để vòng sau vẫn xét lại (lệnh canh chết hay Master không phản hồi thì báo như cũ).
      master_listening "$id" && continue
    else
      # Luật đội: chỉ việc của đúng Master; người chung mỗi lượt làm cho một Master
      narrow_files "$id" "$files"
      files=$NARROWED
      # Giữ lại task có bug đang disputed (chờ Master phán quyết) hoặc bị ngắt mạch ping-pong
      if [ -n "$files" ]; then
        files=$(printf '%s\n' "$files" | while IFS= read -r _cf_f; do
          [ -n "$_cf_f" ] || continue
          case "$_cf_f" in
            */tasks/*)
              has_disputed_bug "$_cf_f" && continue
              [ -n "$(pingpong_reason "$_cf_f")" ] && continue
              ;;
            */bugs/*)
              bug_blocked_by_task "$_cf_f" && continue
              ;;
            */questions/*)
              [ -n "$(clarify_exhausted "$_cf_f")" ] && continue
              ;;
          esac
          printf '%s\n' "$_cf_f"
        done)
      fi
      # Cổng kiểm tĩnh Tier-0 trước khi đánh thức Reviewer/Tester
      if [ -n "$files" ] && { [ "$role" = "reviewer" ] || [ "$role" = "tester" ]; } && \
         { [ "$mode" = "auto" ] || [ "$mode" = "window" ]; } && \
         [ "$PREFLIGHT_MODE" != "off" ] && [ -f "$W/preflight.js" ] && command -v node >/dev/null 2>&1; then
        _pf_kept=""
        for _pf_f in $files; do
          [ -n "$_pf_f" ] || continue
          case "$_pf_f" in
            */tasks/*)
              _pf_st=$(fm "$W/$_pf_f" status)
              if [ "$_pf_st" = "in_review" ] || [ "$_pf_st" = "in_test" ] || [ "$_pf_st" = "in_verify" ]; then
                if [ "$PREFLIGHT_MODE" = "block" ]; then
                  node "$W/preflight.js" "$_pf_f" --apply-block >/dev/null 2>&1
                  _pf_rc=$?
                  if [ "$_pf_rc" = 3 ]; then
                    say "Preflight CHẶN $_pf_f: trả về reopened cho Coder, không đánh thức $id."
                    : > "$RUN/watch.kick"
                    continue
                  fi
                else
                  node "$W/preflight.js" "$_pf_f" >/dev/null 2>&1 || say "Preflight CẢNH BÁO $_pf_f (chế độ warn, vẫn đánh thức $id)."
                fi
              fi
              ;;
          esac
          _pf_kept="${_pf_kept}${_pf_kept:+
}$_pf_f"
        done
        files=$_pf_kept
      fi
      [ -n "$files" ] || { rm -f "$RUN/$id.sig" "$RUN/$id.queued" "$RUN/$id.served" "$RUN/$id.retried"; continue; }
    fi
    if [ "$mode" = "window" ] && running "$id"; then
      # Cửa sổ đang mở: agent tự sửa file của nó là bình thường; chỉ báo khi có FILE MỚI chờ nó
      new=$(echo "$files" | while read -r f; do grep -qxF "$f" "$RUN/$id.list" 2>/dev/null || echo "$f"; done)
      if [ -n "$new" ]; then
        echo "$files" > "$RUN/$id.list"; job_of "$files" > "$RUN/$id.job"
        notify "Có việc mới cho $id ($role), cửa sổ của nó đang mở: gõ vào đó \"Xử lý việc đang chờ\". File mới: $(echo $new)"
      fi
      continue
    fi
    s=$(sig_of "$all_files")
    hint=""
    if [ -f "$RUN/$id.sig" ] && [ "$s" = "$(cat "$RUN/$id.sig")" ]; then
      # Không file nào đổi. Lượt auto vừa rồi bị ngắt giữa chừng (lỗi thoáng qua, quá giờ, hạn mức đã hồi): chạy lại
      # đúng một lần, kèm lời nhắc kiểm trạng thái dở dang (retry_hint).
      if [ "$mode" = "auto" ] && hint=$(retry_hint "$id" "$s"); then
        :
      else
        hint=""
        # Người chung có việc của nhiều Master: lượt trước chỉ làm cho một Master, Master còn lại chưa được giao lần
        # nào ở trạng thái này (kể cả khi lượt trước hỏng, không đổi file) thì giao; mỗi Master một lần mỗi trạng thái
        # (.run/<id>.served), hết thì thôi như cũ. Không có Master để chọn thì thôi luôn.
        [ -n "$PICK" ] || continue
        grep -qxF "$PICK" "$RUN/$id.served" 2>/dev/null && continue
      fi
    else
      rm -f "$RUN/$id.served"
    fi
    # Đủ trần agent chạy cùng lúc: chờ lượt sau, không ghi chữ ký nên vòng quét tới vẫn thấy việc này.
    if [ "$mode" = "auto" ] && [ "$MAX_RUNNING" -gt 0 ] && [ "$(running_auto_count)" -ge "$MAX_RUNNING" ]; then
      if [ ! -f "$RUN/$id.queued" ]; then
        : > "$RUN/$id.queued"
        say "$id có việc nhưng đã đủ $MAX_RUNNING agent chạy cùng lúc (MAX_RUNNING), chờ lượt sau."
      fi
      continue
    fi
    rm -f "$RUN/$id.queued"
    if [ "$mode" = "auto" ] || [ "$mode" = "window" ]; then
      # Đang tạm dừng: chờ chủ dự án xem rồi chạy --resume
      [ -f "$RUN/$id.paused" ] && continue
      if [ "$MAXWAKES" -gt 0 ] && [ "$(wake_count "$id")" -ge "$MAXWAKES" ]; then
        pause_agent "$id" "đánh thức $MAXWAKES lần trong 1 giờ mà vẫn còn việc chờ, có thể đang lặp"
        notify "Tạm dừng $id ($role): đã đánh thức $MAXWAKES lần trong 1 giờ mà vẫn còn việc chờ nó, có thể đang lặp. Xem log trong workflow/logs/ và các file: $(echo $files). Xong thì chạy: sh workflow/watch.sh --resume $id"
        continue
      fi
      date +%s >> "$RUN/$id.wakes"
    fi
    echo "$s" > "$RUN/$id.sig"
    # Ghi trước khi đánh thức: agent.js từ chối (mã 6) thì vòng sau không thử chạy lại mãi
    if [ -n "$hint" ]; then
      echo "$s" > "$RUN/$id.retried"
      say "Chạy lại $id một lần: $hint."
    fi
    case "$mode" in
      # .job của lượt chạy qua agent.js do agent.js ghi; wake ghi khi phải chạy lệnh thô. Không đánh thức được (mã 3, 6)
      # thì không tính là lượt của Master nào (không ghi .lastm)
      auto) wake "$id" "$role" "$cmd" "$files" "$hint" || continue ;;
      window) job_of "$files" > "$RUN/$id.job"; echo "$files" > "$RUN/$id.list"; open_window "$id" "$role" "$cmd" "$files" ;;
      *)
        make_prompt "$id" "$role" "$files" > "$RUN/$id.prompt"
        to_clipboard < "$RUN/$id.prompt"
        case $? in
          0) where="đã chép vào clipboard, mở công cụ rồi dán" ;;
          2) where="ở workflow/.run/$id.prompt" ;;
          *) where="không chép được vào clipboard (ứng dụng khác đang giữ hoặc máy đang khoá), lời nhắn ở workflow/.run/$id.prompt" ;;
        esac
        notify "Có việc cho $id ($role): $(echo $files). Lời nhắn $where." ;;
    esac
    [ -n "$PICK" ] && { echo "$PICK" > "$RUN/$id.lastm"; echo "$PICK" >> "$RUN/$id.served"; }
  done
  # Việc chờ chủ dự án: file to: owner, và Master đang "Chờ bạn" trong .now (chọn phương án, chờ push…)
  orows=$(echo "$data" | awk -F'|' '$1=="owner"')
  ofiles=$(echo "$orows" | awk -F'|' 'NF {print $3}')
  NOW_WAITS=$(now_waits "$orows")
  if [ -n "$ofiles" ] || [ -n "$NOW_WAITS" ]; then
    # Chữ ký theo ID và nội dung dòng .now, không theo giờ sửa: Master ghi lại đúng dòng cũ thì không báo lại
    s="$(sig_of "$ofiles") $(printf '%s\n' "$NOW_WAITS" | cut -d'|' -f2- | cksum | awk '{print $1}')"
    if [ ! -f "$RUN/owner.sig" ] || [ "$s" != "$(cat "$RUN/owner.sig")" ]; then
      echo "$s" > "$RUN/owner.sig"
      notify "Cần bạn:
$({ [ -z "$orows" ] || owner_lines "$orows"; [ -z "$NOW_WAITS" ] || now_wait_lines "$NOW_WAITS"; } | tr -d '`')"
    fi
  else
    rm -f "$RUN/owner.sig"
  fi
  owner_remind "$orows" "$NOW_WAITS"
  beat
  # Trạng thái bất thường: ghi cho STATUS.md và monitor, báo khi danh sách thay đổi. Đây là bước nặng nhất (nhiều lệnh
  # fm, git): chỉ chạy lại khi lint_sig đổi, khi quá LINT_EVERY giây (lint kiểm "chờ quá STALE giờ", theo đồng hồ), hay
  # chưa có lint.txt. Ghi file tạm rồi đổi tên, để monitor và STATUS.md không đọc phải file đang viết dở.
  sig=$(lint_sig); now=$(date +%s)
  if [ "$sig" != "$LAST_LINT_SIG" ] || [ $((now - LAST_LINT)) -ge "$LINT_EVERY" ] || [ ! -f "$RUN/lint.txt" ]; then
    LAST_LINT_SIG=$sig; LAST_LINT=$now
    lint > "$RUN/lint.tmp" && mv "$RUN/lint.tmp" "$RUN/lint.txt"
    beat
  fi
  lint_notify
  write_status "$data"
}

# lint_notify: chỉ báo khi tập dòng "!" (chặn tiến độ) đổi. Dòng agent tạm dừng đã được báo kèm cách sửa ngay lúc tạm
# dừng nên không tính. Dòng "~" (dọn dẹp) chỉ báo số dòng, tối đa một lần mỗi ngày (.run/lint.house ghi ngày đã báo):
# 41 dòng "nhánh đã merge" gửi lại cả danh sách mỗi lần đổi làm chìm dòng báo kẹt thật.
lint_notify() {
  _lnt_block=$(grep -v '^~ ' "$RUN/lint.txt" 2>/dev/null | grep -v '^! agent [^ ]* đang tạm dừng: ')
  if [ -n "$_lnt_block" ]; then
    _lnt_s=$(printf '%s\n' "$_lnt_block" | cksum | awk '{print $1}')
    if [ ! -f "$RUN/lint.sig" ] || [ "$_lnt_s" != "$(cat "$RUN/lint.sig")" ]; then
      echo "$_lnt_s" > "$RUN/lint.sig"
      notify "Bất thường cần xử lý (xem STATUS.md hoặc monitor; nói với Master \"Xử lý việc đang chờ\"):
$(printf '%s\n' "$_lnt_block" | sed 's/^! //; s/^/- /' | tr -d '`')"
    fi
  else
    rm -f "$RUN/lint.sig"
  fi
  _lnt_house=$(grep -c '^~ ' "$RUN/lint.txt" 2>/dev/null)
  case "$_lnt_house" in ''|*[!0-9]*) _lnt_house=0 ;; esac
  _lnt_day=$(date +%Y%m%d)
  if [ "$_lnt_house" -gt 0 ] && [ "$(cat "$RUN/lint.house" 2>/dev/null)" != "$_lnt_day" ]; then
    echo "$_lnt_day" > "$RUN/lint.house"
    notify "Dọn dẹp: $_lnt_house dòng (nhánh đã merge, việc treo tới lúc làm, khoá slot mồ côi…), không gấp. Xem STATUS.md mục Bất thường; Master dọn khi rảnh."
  fi
}

# ---------- Chạy liên tục: một bản duy nhất, nhịp tim, kèm monitor ----------

watch_alive() { [ -f "$RUN/watch.pid" ] && kill -0 "$(cat "$RUN/watch.pid" 2>/dev/null)" 2>/dev/null; }

# monitor_stop: dừng monitor đang chạy (do watch.sh mở hay bạn tự mở) bằng lệnh dừng của chính nó.
# Không cần tìm PID: monitor ghi cổng và mã bí mật vào .run/, chỉ ai đọc được thư mục này mới dừng được.
monitor_stop() {
  [ -f "$RUN/monitor.token" ] && [ -f "$RUN/monitor.port" ] || return 1
  command -v node >/dev/null 2>&1 || return 1
  node -e '
    const fs = require("fs"), http = require("http");
    let token = "", port = 0;
    try { token = fs.readFileSync(process.argv[1], "utf8").trim(); port = +fs.readFileSync(process.argv[2], "utf8").trim(); } catch { process.exit(1); }
    const r = http.request({ host: "127.0.0.1", port, path: "/api/stop", method: "POST", headers: { "X-Token": token }, timeout: 3000 },
      res => process.exit(res.statusCode === 200 ? 0 : 1));
    r.on("error", () => process.exit(1)); r.on("timeout", () => { r.destroy(); process.exit(1); }); r.end();
  ' "$RUN/monitor.token" "$RUN/monitor.port"
}

MON_PID=""; MON_SIG=""
monitor_start() {
  [ "$NOMON" = 1 ] && return
  command -v node >/dev/null 2>&1 || { say "Không có node (cần Node.js 18+), không mở monitor."; NOMON=1; return; }
  [ -f "$W/monitor.js" ] || { NOMON=1; return; }
  MON_SIG=$(cksum < "$W/monitor.js")
  node "$W/monitor.js" --port "$PORT" > "$RUN/monitor.log" 2>&1 &
  MON_PID=$!
  sleep 2
  if kill -0 "$MON_PID" 2>/dev/null; then
    say "Monitor: http://localhost:$PORT"
  else
    say "Không mở được monitor:"; sed 's/^/    /' "$RUN/monitor.log"
    say "watch.sh vẫn chạy, không có monitor. Sửa xong thì: sh workflow/watch.sh --restart"
    MON_PID=""; NOMON=1
  fi
}

# monitor_check: mỗi vòng quét, monitor chết thì mở lại, monitor.js đổi thì nạp bản mới
monitor_check() {
  [ "$NOMON" = 1 ] && return
  if [ -n "$MON_PID" ] && [ "$(cksum < "$W/monitor.js" 2>/dev/null)" != "$MON_SIG" ]; then
    say "monitor.js đã đổi, mở lại monitor."
    monitor_stop || kill "$MON_PID" 2>/dev/null
    sleep 1; monitor_start; return
  fi
  if [ -z "$MON_PID" ] || ! kill -0 "$MON_PID" 2>/dev/null; then say "Monitor đã dừng, mở lại."; monitor_start; fi
}

# ---------- Bot Telegram hai chiều (workflow/telegram.js) ----------
# wf_env_val <khoá>: giá trị trong workflow/.env. Không in ra màn hình. Không đọc .env ở gốc: đó là của sản phẩm
# (có thể là token bot Telegram của chính sản phẩm), bot hai chiều không được đụng tới.
wf_env_val() {
  [ -f "$W/.env" ] && grep -E "^$1=" "$W/.env" | head -n 1 | cut -d= -f2- | tr -d '\r" '
}

# Chat hai chiều chỉ bật khi Đại ca ghi rõ TELEGRAM_CHAT=1 (cấu hình cũ chỉ để gửi thông báo thì không tự bật)
tg_configured() {
  [ -n "$(wf_env_val TELEGRAM_BOT_TOKEN)" ] && [ -n "$(wf_env_val TELEGRAM_CHAT_ID)" ] && [ "$(wf_env_val TELEGRAM_CHAT)" = 1 ]
}

TG_PID=""; TG_SIG=""
tg_start() {
  [ "$NOTG" = 1 ] && return
  command -v node >/dev/null 2>&1 && [ -f "$W/telegram.js" ] || { NOTG=1; return; }
  tg_configured || { NOTG=1; return; }
  TG_SIG=$(cksum < "$W/telegram.js")
  node "$W/telegram.js" >> "$RUN/telegram.log" 2>&1 &
  TG_PID=$!
  echo "$TG_PID" > "$RUN/telegram.pid"
  say "Bot Telegram hai chiều đang chạy (gõ /help với bot). Log: workflow/.run/telegram.log"
}

tg_stop() {
  [ -n "$TG_PID" ] && kill "$TG_PID" 2>/dev/null
  if [ -f "$RUN/telegram.pid" ]; then kill "$(cat "$RUN/telegram.pid" 2>/dev/null)" 2>/dev/null; rm -f "$RUN/telegram.pid"; fi
  TG_PID=""
}

# tg_check: mỗi vòng quét, bot chết thì mở lại (tối đa mỗi vòng một lần), telegram.js đổi thì nạp bản mới
tg_check() {
  [ "$NOTG" = 1 ] && return
  if [ -n "$TG_PID" ] && [ "$(cksum < "$W/telegram.js" 2>/dev/null)" != "$TG_SIG" ]; then
    # Bot đang chờ kết quả của agent (Đại ca vừa nhắn): đợi xong mới nạp lại, kẻo mất câu trả lời
    if [ -s "$RUN/telegram.busy" ] && kill -0 "$TG_PID" 2>/dev/null; then
      [ -f "$RUN/telegram.reload" ] || { : > "$RUN/telegram.reload"; say "telegram.js đã đổi, bot đang chờ $(cat "$RUN/telegram.busy"): nạp lại khi xong."; }
      return
    fi
    rm -f "$RUN/telegram.reload"
    say "telegram.js đã đổi, mở lại bot."
    tg_stop; tg_start; return
  fi
  if [ -z "$TG_PID" ] || ! kill -0 "$TG_PID" 2>/dev/null; then tg_start; fi
}

# beat: nhịp tim "<giây> <chu kỳ> <pid> <số giây vòng quét trước>". Ghi cả giữa các bước của vòng quét (vòng quét chậm,
# nhất là trên Git Bash, có thể lâu hơn ngưỡng 3 chu kỳ của monitor); số giây vòng trước để monitor nới ngưỡng thay vì
# báo nhầm "đã dừng". Chỉ vòng lặp chính ghi (IN_LOOP), để --once, --lint không giả làm watch.sh đang chạy.
TICK_SECS=0; IN_LOOP=0
beat() { [ "$IN_LOOP" = 1 ] || return 0; echo "$(date +%s) $INTERVAL $$ $TICK_SECS" > "$RUN/watch.beat"; }

# fetch_if_due: cứ FETCH phút thì `git fetch --prune origin` một lần ở mỗi repo có remote origin (nhà chung: mọi repo
# trong repos.conf), để origin/<nhánh chính> mới và lint thấy MR vừa merge. Chỉ watch.sh fetch theo lịch (nhiều phiên
# cùng fetch trên Windows dễ va nhau). Lỗi thì chỉ báo một dòng, vòng quét chạy tiếp.
LAST_FETCH=0
fetch_if_due() {
  [ "$FETCH" -gt 0 ] || return 0
  _fid_now=$(date +%s)
  [ $((_fid_now - LAST_FETCH)) -ge $((FETCH * 60)) ] || return 0
  LAST_FETCH=$_fid_now
  # Đọc hết danh sách repo trước khi chạy git, không lặp `... | while read` (git có thể nuốt phần còn lại của stdin)
  if [ "$HOME_MODE" = 1 ]; then _fid_repos=$(repo_names 2>/dev/null); else _fid_repos=.; fi
  # nhịp tim trước mỗi lần fetch (không chỉ sau): fetch chậm không làm monitor tưởng watch.sh đã chết
  for _fid_repo in $_fid_repos; do
    beat
    fetch_repo "$_fid_repo"
  done
  beat
}

# fetch_repo <repo>: `git fetch --quiet --prune origin` ở repo ("." là gốc dự án), không bao giờ chờ người nhập: không hỏi
# mật khẩu (GIT_TERMINAL_PROMPT, GCM_INTERACTIVE của Git Credential Manager), ssh không hỏi gì (BatchMode; Đại ca đã có
# lệnh ssh riêng qua GIT_SSH_COMMAND, GIT_SSH hay core.sshCommand thì giữ nguyên, kẻo mất khoá riêng), quá 120 giây thì
# dừng (khi máy có lệnh timeout). Máy không có timeout (macOS) vẫn không treo mãi: ssh tự bỏ khi không nối được hay mất
# tín hiệu (ConnectTimeout, ServerAlive*), https bỏ khi chậm dưới 1 KB/s quá 30 giây (http.lowSpeed*). Các biến chỉ đặt
# cho riêng lệnh fetch này.
FETCH_SSH='ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=10 -o ServerAliveCountMax=3'
fetch_repo() {
  if [ "$1" = . ]; then _fr_dir=$ROOT; _fr_label=""; else _fr_dir="$ROOT/$1"; _fr_label="$1: "; fi
  git -C "$_fr_dir" remote get-url origin >/dev/null 2>&1 || return 0
  set -- GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never
  if [ -z "${GIT_SSH_COMMAND:-}" ] && [ -z "${GIT_SSH:-}" ] && ! git -C "$_fr_dir" config core.sshCommand >/dev/null 2>&1; then
    set -- "$@" "GIT_SSH_COMMAND=$FETCH_SSH"
  fi
  [ "$HAS_TIMEOUT" = 1 ] && set -- "$@" timeout 120
  _fr_out=$(env "$@" git -C "$_fr_dir" -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 fetch --quiet --prune origin 2>&1 < /dev/null)
  _fr_code=$?
  [ "$_fr_code" = 0 ] && return 0
  if [ "$_fr_code" = 124 ] && [ "$HAS_TIMEOUT" = 1 ]; then _fr_why="quá 120 giây"
  else _fr_why=$(printf '%s\n' "$_fr_out" | awk 'NF { print; exit }'); fi
  say "${_fr_label}git fetch lỗi (thử lại sau $FETCH phút): ${_fr_why:-mã $_fr_code}"
}

STOP_REASON=""
_slp_pid=""
on_exit() {
  [ -n "${_slp_pid:-}" ] && { kill "$_slp_pid" 2>/dev/null || true; }
  [ -n "$MON_PID" ] && { monitor_stop || kill "$MON_PID" 2>/dev/null; }
  tg_stop
  rm -f "$RUN/watch.beat" "$RUN/watch.pid" "$RUN/watch.kick"
  echo "$(date +%s) ${STOP_REASON:-thoát}" > "$RUN/watch.stopped"
}

do_stop() {
  any=0
  if watch_alive; then
    p=$(cat "$RUN/watch.pid"); kill "$p" 2>/dev/null
    i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
    if kill -0 "$p" 2>/dev/null; then
      kill -9 "$p" 2>/dev/null; rm -f "$RUN/watch.pid" "$RUN/watch.beat"
      echo "$(date +%s) lệnh --stop" > "$RUN/watch.stopped"
    fi
    echo "Đã dừng watch.sh (pid $p)."; any=1
  fi
  if monitor_stop; then echo "Đã dừng monitor."; any=1; fi
  if [ -f "$RUN/telegram.pid" ] && kill "$(cat "$RUN/telegram.pid" 2>/dev/null)" 2>/dev/null; then
    rm -f "$RUN/telegram.pid"; echo "Đã dừng bot Telegram."; any=1
  fi
  [ "$any" = 1 ] || echo "Không có watch.sh hay monitor nào đang chạy (monitor bản cũ, nếu có, phải đóng terminal của nó)."
}

# Khi khởi động: chỉ dọn dấu "đang chạy" của tiến trình đã chết
for p in "$RUN"/*.pid; do
  [ -f "$p" ] || continue
  a=$(basename "$p" .pid)
  [ "$a" = monitor ] && continue   # PID của node trên Windows, kill -0 trong Git Bash không nhận; monitor tự dọn
  running "$a" || rm -f "$p"
done

if [ "$STOP" = 1 ]; then do_stop; exit 0; fi
if [ "$LINT" = "1" ]; then
  out=$(lint)
  # Mã 1 khi có bất kỳ dòng nào (cả dòng dọn dẹp), như bản cũ
  if [ -n "$out" ]; then echo "Bất thường (! chặn tiến độ, ~ dọn dẹp, không gấp):"; echo "$out" | sed 's/^/- /'; exit 1; fi
  echo "Không có gì bất thường."; exit 0
fi
if [ "$ONCE" = "1" ]; then tick; exit 0; fi

[ "$RESTART" = 1 ] && do_stop
if watch_alive; then
  echo "watch.sh đang chạy rồi (pid $(cat "$RUN/watch.pid")). Dừng: sh workflow/watch.sh --stop. Chạy lại ở đây: sh workflow/watch.sh --restart"
  exit 1
fi
# Chạy từ bản sao trong .run/: sh đọc script dần dần trong lúc chạy, chép đè file đang chạy sẽ làm hỏng nó
if [ "${WATCH_SH_COPY:-}" != 1 ]; then
  cp "$W/watch.sh" "$RUN/watch.run.sh" || exit 1
  export WATCH_SH_COPY=1
  # shellcheck disable=SC2086
  exec sh "$RUN/watch.run.sh" $PASS_ARGS
fi
unset WATCH_SH_COPY

echo $$ > "$RUN/watch.pid"
rm -f "$RUN/watch.stopped"
trap on_exit EXIT
trap 'STOP_REASON="Ctrl+C"; exit 130' INT
trap 'STOP_REASON="lệnh --stop"; exit 143' TERM
trap 'STOP_REASON="terminal bị đóng"; exit 129' HUP
KICKED=0
trap 'KICKED=1' USR1
SRC_SIG=$(cksum < "$W/watch.sh")
IN_LOOP=1
beat
say "Bắt đầu theo dõi $W, quét mỗi $INTERVAL giây. Dừng: Ctrl+C, hoặc sh workflow/watch.sh --stop ở terminal khác."
monitor_start
tg_start
while true; do
  KICKED=0
  rm -f "$RUN/watch.kick"
  t0=$(date +%s)
  fetch_if_due
  beat
  tick
  TICK_SECS=$(( $(date +%s) - t0 ))
  beat
  monitor_check
  tg_check
  # watch.sh vừa được cập nhật (ví dụ chép bộ khởi đầu mới): nạp lại bản mới, nếu file đã chép xong và đúng cú pháp
  s=$(cksum < "$W/watch.sh" 2>/dev/null)
  if [ -n "$s" ] && [ "$s" != "$SRC_SIG" ]; then
    sleep 1
    if [ "$(cksum < "$W/watch.sh" 2>/dev/null)" = "$s" ] && sh -n "$W/watch.sh" 2>/dev/null; then
      say "watch.sh đã được cập nhật, nạp lại bản mới."
      trap - EXIT INT TERM HUP USR1
      [ -n "$MON_PID" ] && { monitor_stop || kill "$MON_PID" 2>/dev/null; sleep 1; }
      tg_stop
      rm -f "$RUN/watch.pid"
      # shellcheck disable=SC2086
      exec sh "$W/watch.sh" $PASS_ARGS
    fi
  fi
  if [ "$KICKED" = 1 ] || [ -f "$RUN/watch.kick" ]; then
    continue
  fi
  # sleep chạy nền rồi wait: Ctrl+C, --stop hay SIGUSR1 (từ agent.js/transition.js) đánh thức ngay lập tức
  sleep "$INTERVAL" &
  _slp_pid=$!
  wait "$_slp_pid" 2>/dev/null || true
  kill "$_slp_pid" 2>/dev/null || true
  wait "$_slp_pid" 2>/dev/null || true
  _slp_pid=""
done
