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
# Tuỳ chọn thêm:
#   --max-wakes 6    số lần đánh thức tối đa cho MỘT agent trong 1 giờ (auto, window); vượt thì tạm dừng
#                    agent đó và báo bạn, để agent bị kẹt không đốt token mãi. 0 = không giới hạn
#   --timeout 60     số phút tối đa cho một lần chạy agent auto; quá thì dừng nó và báo. 0 = không giới hạn
#   --stale 24       số giờ một file chờ agent mà không đổi thì báo là bất thường. 0 = không kiểm
#   --port 4300      cổng của trang monitor
#   --no-monitor     không mở kèm monitor
#   --no-telegram    không mở kèm bot Telegram hai chiều (workflow/telegram.js)
#
# Trần số agent auto chạy cùng lúc: MAX_RUNNING trong workflow/project.conf (0 hay trống = không giới hạn).
# Đủ trần thì agent có việc chờ lượt quét sau, không bị tính là một lần đánh thức.
#
# Chạy liên tục thì watch.sh:
#   - chỉ cho một bản chạy cùng lúc (ghi .run/watch.pid);
#   - ghi nhịp tim vào .run/watch.beat mỗi vòng quét; monitor báo đỏ khi nhịp tim cũ (watch.sh chết ngang);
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
# Script không tốn token khi không có việc: chỉ đọc file và so sánh.
# Một agent chỉ được đánh thức lại khi các file chờ nó THAY ĐỔI, để tránh vòng lặp.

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
MAXWAKES=6
TIMEOUT=60
STALE=24
PORT=4300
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
    --port) need_num "$1" "${2:-}"; shift; PORT="$1" ;;
    --no-monitor) NOMON=1 ;;
    --no-telegram) NOTG=1 ;;
    --stop) STOP=1 ;;
    --restart) RESTART=1 ;;
    *) echo "Tham số không hiểu: $1"; exit 1 ;;
  esac
  shift
done
PASS_ARGS="--interval $INTERVAL --max-wakes $MAXWAKES --timeout $TIMEOUT --stale $STALE --port $PORT"
[ "$NOMON" = 1 ] && PASS_ARGS="$PASS_ARGS --no-monitor"
[ "$NOTG" = 1 ] && PASS_ARGS="$PASS_ARGS --no-telegram"

# conf_get <khoá>: giá trị cuối của KHOÁ=… trong project.conf (bỏ nháy, khoảng trắng, \r)
conf_get() { [ -f "$W/project.conf" ] && sed -n "s/^$1=//p" "$W/project.conf" | tail -n 1 | tr -d '\r" '; }
MAX_RUNNING=$(conf_get MAX_RUNNING)
case "$MAX_RUNNING" in ''|*[!0-9]*) MAX_RUNNING=0 ;; esac

[ -f "$AGENTS" ] || { echo "Thiếu $AGENTS. Xem README.md."; exit 1; }
mkdir -p "$RUN" "$LOGS"

if [ -n "$RESUME" ]; then
  rm -f "$RUN/$RESUME.paused" "$RUN/$RESUME.wakes" "$RUN/$RESUME.sig"
  echo "Đã cho $RESUME chạy lại. watch.sh sẽ đánh thức nó ở lần quét tới nếu còn việc chờ."
  exit 0
fi

# Lệnh timeout kiểu GNU (Git Bash, Linux có sẵn; macOS cần coreutils). Trên Windows, timeout.exe của
# hệ thống có cú pháp khác nên thử chạy một lần để chắc đúng loại.
HAS_TIMEOUT=0
timeout 5 true >/dev/null 2>&1 && HAS_TIMEOUT=1

say() { echo "[$(date '+%H:%M:%S')] $*"; }

# running <id>: agent đang chạy thật (tiến trình ghi trong file .pid còn sống)
running() { [ -f "$RUN/$1.pid" ] && kill -0 "$(cat "$RUN/$1.pid" 2>/dev/null)" 2>/dev/null; }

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

# Liệt kê mọi file trao đổi: <to>|<status>|<đường dẫn tương đối>|<tiêu đề>
scan() {
  for f in "$W"/F-*/SPEC.md "$W"/F-*/tasks/*.md "$W"/F-*/questions/*.md "$W"/F-*/bugs/*.md; do
    [ -f "$f" ] || continue
    to=$(fm "$f" to); st=$(fm "$f" status); ti=$(fm "$f" title)
    [ -n "$to" ] || to="none"
    echo "$to|$st|${f#$W/}|$ti"
  done
}

# wake_count <id>: số lần agent được đánh thức trong 1 giờ qua (bỏ các mốc cũ hơn)
wake_count() {
  f="$RUN/$1.wakes"
  [ -f "$f" ] || { echo 0; return; }
  awk -v n="$(date +%s)" '$1 > n - 3600' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  grep -c . "$f"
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

# lint: in các trạng thái bất thường, mỗi dòng một chỗ (không in gì là ổn).
# Cách chuyền lượt bằng to: hỏng nhất ở chỗ một việc không còn ai cầm; hàm này tìm những chỗ đó.
lint() {
  # Hook chặn mọi git push là lớp bảo vệ cho mọi công cụ AI; chưa cài thì Đại ca phải cài (agent không tự cài)
  if [ -f "$W/hooks/install.sh" ] && ! (cd "$ROOT" && sh workflow/hooks/install.sh --check) >/dev/null 2>&1; then
    echo "hook chặn git push chưa cài (hay bản cũ, trỏ sai nhà chung): Đại ca chạy sh workflow/hooks/install.sh --check để xem, rồi sh workflow/hooks/install.sh (agent không tự cài)"
  fi
  ids=" owner none $(grep -v '^[[:space:]]*#' "$AGENTS" | awk 'NF {printf "%s ", $1}')"
  for fd in "$W"/F-*/; do
    [ -d "$fd" ] || continue
    fd=${fd%/}
    sst=""; [ -f "$fd/SPEC.md" ] && sst=$(fm "$fd/SPEC.md" status)
    for f in "$fd/SPEC.md" "$fd"/tasks/*.md "$fd"/questions/*.md "$fd"/bugs/*.md; do
      [ -f "$f" ] || continue
      rel=${f#$W/}
      to=$(fm "$f" to); [ -n "$to" ] || to="none"
      st=$(fm "$f" status)
      # Người được giao (assignee, reviewer, tester, master) phải có trong agents.txt, kể cả khi chưa đến lượt họ:
      # bắt lỗi ngay lúc Master viết file việc, trước khi to: chuyển tới một ID không ai đánh thức được
      for k in assignee reviewer tester master; do
        v=$(fm "$f" "$k")
        [ -n "$v" ] || continue
        case "$ids" in *" $v "*) ;; *) echo "\`$rel\`: $k: $v không có trong agents.txt" ;; esac
      done
      case "$ids" in
        *" $to "*) ;;
        *) echo "\`$rel\`: to: $to không có trong agents.txt"; continue ;;
      esac
      # Tính năng đang viết tài liệu hoặc đã xong: chỉ kiểm ID
      case "$sst" in draft|done) continue ;; esac
      case "$rel" in
        */tasks/*)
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
          esac ;;
        */bugs/*)
          case "$st" in open|fixed) [ "$to" = "none" ] && echo "\`$rel\`: lỗi $st mà to: none, không ai cầm" ;; esac ;;
      esac
      if [ "$STALE" -gt 0 ] && [ "$to" != "none" ] && [ "$to" != "owner" ] && [ -n "$(find "$f" -mmin +$((STALE * 60)) 2>/dev/null)" ]; then
        echo "\`$rel\`: chờ $to đã hơn $STALE giờ mà không đổi"
      fi
    done
  done
  lint_slots
  lint_port_offsets
  [ "$HOME_MODE" = 1 ] && lint_home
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
lint_slots() {
  for f in "$W"/F-*/tasks/*.md; do
    [ -f "$f" ] || continue
    case "$(fm "$f" status)" in ready|in_progress|in_review|in_test|reopened) ;; *) continue ;; esac
    grep -oE 'Slot( Tester)?:[`* ]*[0-9]+' "$f" | grep -oE '[0-9]+$' | sort -u | sed "s#\$# ${f#$W/}#"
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

# to_clipboard: chép stdin vào clipboard nếu máy có công cụ phù hợp (Windows, macOS, Linux)
to_clipboard() {
  if command -v clip.exe >/dev/null 2>&1 && command -v iconv >/dev/null 2>&1; then
    # clip.exe chỉ hiểu đúng tiếng Việt khi nhận UTF-16LE
    iconv -f UTF-8 -t UTF-16LE | clip.exe
  elif command -v pbcopy >/dev/null 2>&1; then pbcopy
  elif command -v wl-copy >/dev/null 2>&1; then wl-copy
  elif command -v xclip >/dev/null 2>&1; then xclip -selection clipboard
  else cat >/dev/null; return 1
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

wake() { # wake <id> <vai> <lệnh> <danh sách file>
  id="$1"; role="$2"; cmd="$3"; files="$4"
  # Nếu agent dùng claude, agy hoặc opencode và có agent.js, đánh thức qua agent.js để lưu & dùng lại session cũ.
  if [ -f "$W/agent.js" ] && command -v node >/dev/null 2>&1; then
    for tok in $cmd; do
      case "$(basename "$tok" 2>/dev/null)" in
        claude|agy|opencode)
          file_csv=$(printf '%s\n' "$files" | awk 'NF { printf "%s%s", (n++ ? "," : ""), $0 }')
          if node "$W/agent.js" wake "$id" --files "$file_csv" --timeout "$TIMEOUT"; then
            return 0
          fi
          break ;;
      esac
    done
  fi
  prompt=$(make_prompt "$id" "$role" "$files")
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
    if [ -n "$owner" ]; then owner_lines "$owner"; else echo "Không có."; fi
    echo
    echo "## Bất thường"
    echo
    if [ -s "$RUN/lint.txt" ]; then sed 's/^/- /' "$RUN/lint.txt"; else echo "Không có."; fi
    echo
    echo "## Agent"
    echo
    echo "| Agent | Vai | Đánh thức | Đang chạy | File đang chờ |"
    echo "|---|---|---|---|---|"
    grep -v '^[[:space:]]*#' "$AGENTS" | grep -v '^[[:space:]]*$' | while read -r id role mode rest; do
      n=$(echo "$data" | awk -F'|' -v a="$id" '$1==a' | grep -c . )
      running="không"; running "$id" && running="**đang chạy**"
      [ -f "$RUN/$id.paused" ] && running="⏸ **tạm dừng** từ $(cat "$RUN/$id.paused"), chạy lại: \`sh workflow/watch.sh --resume $id\`"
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

tick() {
  data=$(scan)
  # Agent trong agents.txt
  grep -v '^[[:space:]]*#' "$AGENTS" | grep -v '^[[:space:]]*$' | while read -r id role mode cmd; do
    # subagent: Master tự gọi trong phiên chat của nó, watch.sh không đánh thức và không báo
    [ "$mode" = "subagent" ] && continue
    # Dọn dấu "đang chạy" của tiến trình đã chết (ví dụ cửa sổ bị đóng bằng nút X)
    [ -f "$RUN/$id.pid" ] && ! running "$id" && rm -f "$RUN/$id.pid"
    files=$(echo "$data" | awk -F'|' -v a="$id" '$1==a {print $3}')
    [ -n "$files" ] || { rm -f "$RUN/$id.sig" "$RUN/$id.queued"; continue; }
    [ "$mode" = "auto" ] && running "$id" && continue
    if [ "$mode" = "window" ] && running "$id"; then
      # Cửa sổ đang mở: agent tự sửa file của nó là bình thường; chỉ báo khi có FILE MỚI chờ nó
      new=$(echo "$files" | while read -r f; do grep -qxF "$f" "$RUN/$id.list" 2>/dev/null || echo "$f"; done)
      if [ -n "$new" ]; then
        echo "$files" > "$RUN/$id.list"; job_of "$files" > "$RUN/$id.job"
        notify "Có việc mới cho $id ($role), cửa sổ của nó đang mở: gõ vào đó \"Xử lý việc đang chờ\". File mới: $(echo $new)"
      fi
      continue
    fi
    s=$(sig_of "$files")
    [ -f "$RUN/$id.sig" ] && [ "$s" = "$(cat "$RUN/$id.sig")" ] && continue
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
        date '+%d/%m %H:%M' > "$RUN/$id.paused"
        notify "Tạm dừng $id ($role): đã đánh thức $MAXWAKES lần trong 1 giờ mà vẫn còn việc chờ nó, có thể đang lặp. Xem log trong workflow/logs/ và các file: $(echo $files). Xong thì chạy: sh workflow/watch.sh --resume $id"
        continue
      fi
      date +%s >> "$RUN/$id.wakes"
    fi
    echo "$s" > "$RUN/$id.sig"
    case "$mode" in auto|window) job_of "$files" > "$RUN/$id.job" ;; esac
    case "$mode" in
      auto) wake "$id" "$role" "$cmd" "$files" ;;
      window) echo "$files" > "$RUN/$id.list"; open_window "$id" "$role" "$cmd" "$files" ;;
      *)
        make_prompt "$id" "$role" "$files" > "$RUN/$id.prompt"
        if to_clipboard < "$RUN/$id.prompt"; then where="đã chép vào clipboard, mở công cụ rồi dán"; else where="xem workflow/.run/$id.prompt"; fi
        notify "Có việc cho $id ($role): $(echo $files). Lời nhắn $where." ;;
    esac
  done
  # Việc chờ chủ dự án
  ofiles=$(echo "$data" | awk -F'|' '$1=="owner" {print $3}')
  if [ -n "$ofiles" ]; then
    s=$(sig_of "$ofiles")
    if [ ! -f "$RUN/owner.sig" ] || [ "$s" != "$(cat "$RUN/owner.sig")" ]; then
      echo "$s" > "$RUN/owner.sig"
      notify "Cần bạn:
$(owner_lines "$(echo "$data" | awk -F'|' '$1=="owner"')" | tr -d '`')"
    fi
  else
    rm -f "$RUN/owner.sig"
  fi
  # Trạng thái bất thường: ghi cho STATUS.md và monitor, báo khi danh sách thay đổi
  lint > "$RUN/lint.txt"
  if [ -s "$RUN/lint.txt" ]; then
    s=$(cksum < "$RUN/lint.txt" | awk '{print $1}')
    if [ ! -f "$RUN/lint.sig" ] || [ "$s" != "$(cat "$RUN/lint.sig")" ]; then
      echo "$s" > "$RUN/lint.sig"
      notify "Bất thường trong workflow (xem STATUS.md hoặc monitor; nói với Master \"Xử lý việc đang chờ\"):
$(sed 's/^/- /' "$RUN/lint.txt" | tr -d '`')"
    fi
  else
    rm -f "$RUN/lint.sig"
  fi
  write_status "$data"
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

beat() { echo "$(date +%s) $INTERVAL $$" > "$RUN/watch.beat"; }

STOP_REASON=""
on_exit() {
  [ -n "$MON_PID" ] && { monitor_stop || kill "$MON_PID" 2>/dev/null; }
  tg_stop
  rm -f "$RUN/watch.beat" "$RUN/watch.pid"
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
  if [ -n "$out" ]; then echo "Bất thường:"; echo "$out" | sed 's/^/- /'; exit 1; fi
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
SRC_SIG=$(cksum < "$W/watch.sh")
beat
say "Bắt đầu theo dõi $W, quét mỗi $INTERVAL giây. Dừng: Ctrl+C, hoặc sh workflow/watch.sh --stop ở terminal khác."
monitor_start
tg_start
while true; do
  tick
  beat
  monitor_check
  tg_check
  # watch.sh vừa được cập nhật (ví dụ chép bộ khởi đầu mới): nạp lại bản mới, nếu file đã chép xong và đúng cú pháp
  s=$(cksum < "$W/watch.sh" 2>/dev/null)
  if [ -n "$s" ] && [ "$s" != "$SRC_SIG" ]; then
    sleep 1
    if [ "$(cksum < "$W/watch.sh" 2>/dev/null)" = "$s" ] && sh -n "$W/watch.sh" 2>/dev/null; then
      say "watch.sh đã được cập nhật, nạp lại bản mới."
      trap - EXIT INT TERM HUP
      [ -n "$MON_PID" ] && { monitor_stop || kill "$MON_PID" 2>/dev/null; sleep 1; }
      tg_stop
      rm -f "$RUN/watch.pid"
      # shellcheck disable=SC2086
      exec sh "$W/watch.sh" $PASS_ARGS
    fi
  fi
  # sleep chạy nền rồi wait: Ctrl+C hay --stop được xử lý ngay, không phải chờ hết chu kỳ
  sleep "$INTERVAL" & wait $!
done
