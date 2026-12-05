#!/usr/bin/env sh
# Cửa duy nhất để agent chạy lệnh code của dự án: cài, test, build, chạy server, chạy thử.
# Vì sao: luật Bash (workflow/OWNER-RULES.md) cấm agent gõ cd, tiền tố biến môi trường và lệnh gốc của
# trình gói. run.sh lo các việc đó sau một lệnh đã cấp quyền; lệnh thật của từng unit nằm ở
# workflow/stack/<unit>.sh (Master viết, Đại ca duyệt), nên agent nào cũng chạy đúng lệnh đã duyệt.
#
# Dùng (ở thư mục gốc dự án; Windows dùng Git Bash):
#   sh workflow/run.sh <động từ> <worktree tuyệt đối> <unit> [n]
#     slot <n>                               giữ khoá slot n (workflow/.run/slots/<n>/) rồi ghi <worktree>/.slot.<unit>.env
#     slot-free                              in slot rảnh thấp nhất (từ UNIT_MIN_SLOT của unit): khoá trống, cổng rảnh
#     setup | migrate | seed | test | e2e | build | serve | smoke | lint   gọi stack_<động từ> của file unit
#     doctor                                 in cấu hình unit, slot, khoá slot, cổng, công cụ thiếu
#     teardown                               gọi stack_teardown (nếu có), xoá file slot, nhả khoá khi worktree hết dùng slot đó
#     suite [F-NNN] [lọc]                    chạy bộ script kiểm thử API (workflow/suite.mjs) vào server đang serve
#                                            của slot; F-NNN thêm ca của tính năng, lọc theo code/tiêu chí/tên ca
#     test | e2e | lint | build              chạy đúng lệnh của unit nhưng ghi đầu ra vào <worktree>/.run-logs/, chỉ in tóm tắt + dòng log=
# Đặc tả: workflow/stack/README.md. Mã thoát 2 là lỗi của run.sh; mã khác là của lệnh thật, trả nguyên.
#
# Hai chế độ:
#   - một repo (mặc định): gốc là worktree chính của repo chứa workflow/.
#   - nhà chung (có workflow/repos.conf): gốc là thư mục chứa workflow/, không cần là repo git; code nằm ở
#     các repo con khai trong repos.conf. File unit khai UNIT_REPO=<tên repo>, worktree phải thuộc repo đó.

set -u

# Biến nội bộ viết thường: dòng env của slot (chỉ chữ hoa) không đè được chúng.
stack_verbs='setup migrate seed test e2e build serve smoke lint'
slot_pattern='.slot.*.env'
max_port=65535
# Dạng dòng env hợp lệ theo đặc tả: không có ký tự nào để shell hiểu thành lệnh (tuyệt đối chặn & và ký tự điều khiển).
env_line_re='^[A-Z_][A-Z0-9_]*=[^`$();&|<>[:cntrl:]]*$'
# Biến run.sh đặt cho file unit: file slot mà đè thì lệnh chạy sai thư mục, sai cổng hay sai PATH.
reserved_re='^(ROOT|REPO_ROOT|HOME_MODE|WT|UNIT|UNIT_REPO|UNIT_DIR|UNIT_PATH|UNIT_KIND|PORT_OFFSET|HEALTH_PATH|UNIT_TOOLS|UNIT_MIN_SLOT|BASE_PORT|SLOT_STRIDE|PATH|IFS)='
# Ba biến header ở dòng 1-3 do run_slot() sinh: stack_slot_env và dòng 4+ của .slot.<unit>.env không được ghi đè.
slot_reserved_re='^(SLOT|SLOT_PORT|SLOT_NAME)='
usage='sh workflow/run.sh <slot|slot-free|setup|migrate|seed|test|e2e|build|serve|smoke|lint|doctor|teardown|suite> <worktree tuyệt đối> <unit> [n | F-NNN lọc]'
# Số slot slot-free dò tối đa trước khi bỏ cuộc (mỗi slot có thể phải kiểm cổng, tốn vài trăm ms).
slot_scan_max=200

log()  { printf '[run.sh] %s\n' "$*" >&2; }
fail() { log "lỗi=$1 gợi_ý=$2"; exit 2; }

# Số nguyên >= 0 không có số 0 đứng đầu: sh hiểu 010 là số bát phân.
is_uint() { case $1 in ''|*[!0-9]*|0?*) return 1 ;; esac; }

# Đường dẫn thật (bỏ symlink; Git Bash đổi C:/x thành /c/x) để so worktree cho đúng.
real_dir() { (cd "$1" 2>/dev/null && pwd -P); }

# command -v in đúng tên khi đó là hàm, in đường dẫn khi là chương trình ngoài.
has_function() { [ "$(command -v "$1")" = "$1" ]; }

check_verb() {
  case $1 in
    slot|slot-free|setup|migrate|seed|test|e2e|build|serve|smoke|lint|doctor|teardown|suite) ;;
    *) fail "động từ lạ: $1" "$usage" ;;
  esac
}

# Gốc tìm từ chỗ đặt run.sh chứ không từ thư mục hiện tại: file stack luôn đọc ở gốc, vì bản workflow/
# trong worktree là bản cũ. Nhà chung (có repos.conf): gốc là thư mục cha của workflow/, không cần git.
# Một repo: gốc là worktree chính (dòng đầu git worktree list).
resolve_root() {
  here=$(real_dir "$(dirname "$0")") || fail "không mở được thư mục chứa run.sh" "gọi từ thư mục gốc: $usage"
  if [ -f "$here/repos.conf" ]; then
    HOME_MODE=1
    ROOT=$(real_dir "$here/..") || fail "không mở được thư mục nhà chung" "kiểm quyền thư mục"
  else
    HOME_MODE=0
    main_wt=$(git -C "$here" worktree list --porcelain 2>/dev/null | sed -n '1s/^worktree //p')
    [ -n "$main_wt" ] || fail "$here không nằm trong repo git" "chạy git init ở thư mục gốc dự án, hoặc tạo workflow/repos.conf (nhà chung nhiều repo)"
    ROOT=$(real_dir "$main_wt") || fail "không mở được thư mục gốc $main_wt" "xem git worktree list"
  fi
  REPO_ROOT=$ROOT
  stack_dir="$ROOT/workflow/stack"
  # Khoá slot ở gốc (không ở worktree): mọi worktree, mọi repo của nhà chung cùng thấy một chỗ.
  slots_dir="$ROOT/workflow/.run/slots"
}

# Tên các repo khai trong workflow/repos.conf (nhà chung).
repo_names() {
  awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ { print $1 }' "$ROOT/workflow/repos.conf"
}

# repo_listed <tên>: tên có trong cột đầu của workflow/repos.conf không (bỏ dòng trống và chú thích).
repo_listed() {
  awk -v n="$1" '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ && $1 == n { found = 1 } END { exit !found }' "$ROOT/workflow/repos.conf"
}

list_worktrees() {
  git -C "$REPO_ROOT" worktree list --porcelain | sed -n 's/^worktree //p' |
    while IFS= read -r wt_path; do real_dir "$wt_path"; done
}

# Chỉ nhận worktree của đúng repo của unit: run.sh cài gói, xoá DB tạm, không được chạy trên thư mục lạ.
resolve_worktree() {
  case $1 in
    /*|[A-Za-z]:[\\/]*) ;;
    *) fail "worktree phải là đường dẫn tuyệt đối: $1" "dùng một dòng của git worktree list" ;;
  esac
  WT=$(real_dir "$1") || fail "không có thư mục $1" "tạo worktree trước: git -C $REPO_ROOT worktree add …"
  list_worktrees | grep -qxF "$WT" ||
    fail "$1 không thuộc git worktree list của $REPO_ROOT (repo của unit $UNIT)" "dùng đúng một dòng của: git -C $REPO_ROOT worktree list"
  # Nhà chung: repo gốc là chỗ làm việc của Đại ca (có .env thật, nhánh đang code); mọi lệnh chạy trong worktree.
  if [ "$HOME_MODE" = 1 ] && [ "$WT" = "$REPO_ROOT" ]; then
    fail "$1 là repo gốc của Đại ca, không chạy run.sh ở đó (AGENTS.md mục 9)" "tạo worktree: git -C $REPO_ROOT worktree add $ROOT/.worktrees/<tên> …"
  fi
}

# Tên _*.sh để dành cho file của kit (_slots.sh), không phải unit.
resolve_unit() {
  case $1 in
    ''|_*|*[!a-z0-9_-]*) fail "tên unit sai: $1" "chỉ a-z 0-9 _ -, không bắt đầu bằng _; xem DECISIONS.md mục 1" ;;
  esac
  UNIT=$1
  unit_file="$stack_dir/$UNIT.sh"
  [ -f "$unit_file" ] || fail "không có file unit workflow/stack/$UNIT.sh" "xem tên unit ở DECISIONS.md mục 1; thiếu thì hỏi Master"
}

# Lệnh trong file unit đã cố định nên chỉ slot (n) và suite (F-NNN, lọc) nhận đối số; test không được thêm cờ.
check_args() {
  if [ "$verb" = slot ]; then
    [ $# -eq 1 ] || fail "slot cần đúng một số n" "sh workflow/run.sh slot $WT $UNIT <n>"
    is_uint "$1" && [ "${#1}" -le 5 ] ||
      fail "n phải là số nguyên >= 0: $1" "dùng số Master ghi trong Ngữ cảnh từ Master, hoặc số in ra bởi sh workflow/run.sh slot-free $WT $UNIT"
    return 0
  fi
  if [ "$verb" = suite ]; then
    check_suite_args "$@"
    return 0
  fi
  [ $# -eq 0 ] || fail "$verb không nhận đối số thêm: $*" "sh workflow/run.sh $verb $WT $UNIT"
}

# suite nhận tối đa một mã tính năng (F-NNN, số 0 đứng đầu được) và một chữ lọc. Chỉ chữ an toàn: lệnh được
# cấp quyền theo tiền tố, ký tự lạ (khoảng trắng, &, ký tự lệnh) làm hỏng rule allow hoặc lọt sang shell.
check_suite_args() {
  suite_feature=
  suite_filter=
  suite_hint="sh workflow/run.sh suite $WT $UNIT [F-NNN] [lọc]"
  [ $# -le 2 ] || fail "suite nhận tối đa 2 đối số: $*" "$suite_hint"
  for _csa in "$@"; do
    case $_csa in
      F-*)
        case ${_csa#F-} in ''|*[!0-9]*) fail "mã tính năng sai: $_csa" "$suite_hint" ;; esac
        [ -z "$suite_feature" ] || fail "suite chỉ nhận một mã tính năng" "$suite_hint"
        suite_feature=$_csa ;;
      ''|*[!A-Za-z0-9_.-]*) fail "chữ lọc chỉ gồm A-Z a-z 0-9 _ . -: $_csa" "$suite_hint" ;;
      *)
        [ -z "$suite_filter" ] || fail "suite chỉ nhận một chữ lọc" "$suite_hint"
        suite_filter=$_csa ;;
    esac
  done
}

# Xoá giá trị thừa hưởng từ shell gọi trước khi nạp file unit: thiếu biến nào thì nhận mặc định,
# thiếu hàm nào thì báo "không hỗ trợ", không lấy nhầm của môi trường.
load_unit() {
  UNIT_REPO=
  UNIT_PATH=.
  UNIT_KIND=
  PORT_OFFSET=0
  HEALTH_PATH=
  UNIT_TOOLS=
  UNIT_MIN_SLOT=0
  unset SLOT SLOT_PORT SLOT_NAME
  unset -f stack_setup stack_migrate stack_seed stack_test stack_e2e stack_build stack_serve stack_smoke stack_lint stack_doctor stack_teardown stack_slot_env
  unset -f stack_test_summary stack_e2e_summary stack_lint_summary stack_build_summary
  . "$unit_file"
  [ -n "$UNIT_MIN_SLOT" ] || UNIT_MIN_SLOT=0
  is_uint "$UNIT_MIN_SLOT" && [ "${#UNIT_MIN_SLOT}" -le 5 ] ||
    fail "UNIT_MIN_SLOT=$UNIT_MIN_SLOT không hợp lệ" "Master sửa workflow/stack/$UNIT.sh: số nguyên >= 0, bỏ trống là 0"
  resolve_unit_repo
}

# Repo chứa code của unit. Nhà chung: bắt buộc UNIT_REPO, và tên phải có trong repos.conf.
# Một repo: UNIT_REPO tuỳ chọn (repo con nằm trong gốc), trống là chính repo gốc.
resolve_unit_repo() {
  if [ -z "$UNIT_REPO" ] || [ "$UNIT_REPO" = . ]; then
    [ "$HOME_MODE" = 0 ] ||
      fail "unit $UNIT chưa khai UNIT_REPO" "Master thêm UNIT_REPO=<tên repo trong workflow/repos.conf> vào workflow/stack/$UNIT.sh"
    return 0
  fi
  case $UNIT_REPO in
    /*|[A-Za-z]:*|..|../*|*/..|*/../*) fail "UNIT_REPO không hợp lệ: $UNIT_REPO" "dùng tên thư mục con của $ROOT, không tuyệt đối, không có .." ;;
  esac
  if [ "$HOME_MODE" = 1 ] && ! repo_listed "$UNIT_REPO"; then
    fail "repo $UNIT_REPO của unit $UNIT không có trong workflow/repos.conf" "Đại ca thêm một dòng cho repo này vào workflow/repos.conf"
  fi
  REPO_ROOT=$(real_dir "$ROOT/$UNIT_REPO") || fail "không có thư mục repo $ROOT/$UNIT_REPO" "kiểm UNIT_REPO trong workflow/stack/$UNIT.sh"
  _rur_top=$(git -C "$REPO_ROOT" rev-parse --show-toplevel 2>/dev/null) && _rur_top=$(real_dir "$_rur_top") &&
    [ "$_rur_top" = "$REPO_ROOT" ] ||
    fail "$REPO_ROOT không phải thư mục gốc của một repo git" "kiểm UNIT_REPO trong workflow/stack/$UNIT.sh"
}

# Repo đặt core.hooksPath tương đối (husky: .husky/_) thì git tìm hook trong TỪNG worktree, mà hook chặn push của
# kit chỉ được cài ở repo gốc (file không theo dõi): worktree của agent sẽ không bị chặn. Chép hook đã cài ở repo
# gốc sang đúng chỗ đó trong worktree (info/exclude dùng chung mọi worktree nên file không lọt vào commit).
ensure_worktree_hook() {
  [ "$WT" != "$REPO_ROOT" ] || return 0
  _ewh_hp=$(git -C "$REPO_ROOT" config --get core.hooksPath 2>/dev/null) || return 0
  case $_ewh_hp in ''|/*|[A-Za-z]:*) return 0 ;; esac
  _ewh_rel="$_ewh_hp/pre-push"
  _ewh_husky=0
  if [ "$(basename "$_ewh_hp")" = "_" ] && [ -f "$REPO_ROOT/$_ewh_hp/h" ]; then _ewh_rel="$(dirname "$_ewh_hp")/pre-push"; _ewh_husky=1; fi
  _ewh_src="$REPO_ROOT/$_ewh_rel"
  _ewh_dst="$WT/$_ewh_rel"
  grep -qF 'workflow-multi-agent: block-push' "$_ewh_src" 2>/dev/null || return 0
  # husky v9: git chạy $WT/.husky/_/pre-push (bộ chuyển tiếp husky tự sinh, bị .gitignore "*"), worktree mới chưa
  # có thư mục đó (chưa cài gói, hay cài với HUSKY=0) thì hook không bao giờ chạy: chép cả bộ chuyển tiếp sang
  if [ "$_ewh_husky" = 1 ] && [ ! -f "$WT/$_ewh_hp/pre-push" ] && [ -f "$REPO_ROOT/$_ewh_hp/pre-push" ]; then
    mkdir -p "$WT/$_ewh_hp" && cp -p "$REPO_ROOT/$_ewh_hp"/* "$WT/$_ewh_hp"/ 2>/dev/null &&
      cp -p "$REPO_ROOT/$_ewh_hp/.gitignore" "$WT/$_ewh_hp/" 2>/dev/null
    [ -f "$WT/$_ewh_hp/pre-push" ] || log "cảnh_báo=không dựng được $WT/$_ewh_hp (bộ chuyển tiếp của husky)"
  fi
  cmp -s "$_ewh_src" "$_ewh_dst" && return 0
  # File của team (được git theo dõi) thì không đụng: phần chặn push phải gộp tay ở đó
  if git -C "$WT" ls-files --error-unmatch "$_ewh_rel" >/dev/null 2>&1; then
    log "cảnh_báo=$_ewh_rel của worktree là file của team, không chép hook chặn push gợi_ý=Đại ca gộp tay (sh workflow/hooks/install.sh)"
    return 0
  fi
  mkdir -p "$(dirname "$_ewh_dst")" && cp "$_ewh_src" "$_ewh_dst" && chmod +x "$_ewh_dst" ||
    { log "cảnh_báo=không chép được hook chặn push vào $_ewh_dst"; return 0; }
  _ewh_ex=$(git -C "$REPO_ROOT" rev-parse --git-path info/exclude) || return 0
  case $_ewh_ex in /*|[A-Za-z]:*) ;; *) _ewh_ex="$REPO_ROOT/$_ewh_ex" ;; esac
  grep -qxF "/$_ewh_rel" "$_ewh_ex" 2>/dev/null ||
    printf '\n# workflow multi-agent: hook chặn push chỉ dùng trên máy này\n/%s\n' "$_ewh_rel" >> "$_ewh_ex"
  log "hook_chặn_push=đã chép vào $_ewh_dst"
}

resolve_unit_dir() {
  UNIT_DIR=$WT
  [ "$UNIT_PATH" = . ] || UNIT_DIR="$WT/$UNIT_PATH"
  [ -d "$UNIT_DIR" ] || fail "không có thư mục unit $UNIT_DIR" "kiểm UNIT_PATH trong workflow/stack/$UNIT.sh"
}

# In số dòng sai dạng hoặc đè biến dành riêng (rỗng là file tốt). Không in nội dung: có thể là khoá thử.
bad_env_lines() {
  LC_ALL=C grep -aq '^$' /dev/null 2>/dev/null
  if [ $? -ne 2 ]; then
    { LC_ALL=C grep -anvE "$env_line_re" "$1"; LC_ALL=C grep -anE "$reserved_re" "$1"; } |
      cut -d: -f1 | sort -un | tr '\n' ' '
    return 0
  fi
  {
    _bel_m=$(LC_ALL=C grep -nvE "$env_line_re" "$1" 2>/dev/null)
    _bel_rc=$?
    if [ "$_bel_rc" -eq 0 ] && [ -z "$_bel_m" ]; then
      printf '1:\n'
    elif [ -n "$_bel_m" ]; then
      printf '%s\n' "$_bel_m"
    fi
    LC_ALL=C grep -nE "$reserved_re" "$1" 2>/dev/null
  } | cut -d: -f1 | sort -un | tr '\n' ' '
}

# Kiểm dòng 1-3 là header SLOT=/SLOT_PORT=/SLOT_NAME= và dòng 4+ không ghi đè slot_reserved_re.
bad_slot_lines() {
  LC_ALL=C awk -v re="$slot_reserved_re" '
    NR == 1 && $0 !~ /^SLOT=/ { print NR }
    NR == 2 && $0 !~ /^SLOT_PORT=/ { print NR }
    NR == 3 && $0 !~ /^SLOT_NAME=/ { print NR }
    NR >= 4 && $0 ~ re { print NR }
    END { if (NR < 3) print "EOF" }
  ' "$1" | tr '\n' ' '
}

# Nạp file slot thành biến môi trường (thay cho tiền tố FOO=bar mà agent bị cấm gõ). Kiểm hết file trước,
# một dòng sai là dừng, không nạp gì. Gán từng dòng bằng export, tương đương set -a … set +a nhưng an toàn
# hơn `. file`: `. file` vẫn chạy dòng như "A=1 lệnh", export chỉ gán chữ.
load_slot_env() {
  [ -f "$slot_file" ] || return 0
  bad=$(bad_env_lines "$slot_file")
  [ -z "$bad" ] || fail "file slot có dòng sai dạng (dòng ${bad% }): $slot_file" "không sửa tay; chạy lại: sh workflow/run.sh slot $WT $UNIT <n>"
  bad_slot=$(bad_slot_lines "$slot_file")
  [ -z "$bad_slot" ] || fail "file slot bị sửa header hoặc ghi đè SLOT/SLOT_PORT/SLOT_NAME (dòng ${bad_slot% }): $slot_file" "không sửa tay; chạy lại: sh workflow/run.sh slot $WT $UNIT <n>"
  while IFS= read -r line || [ -n "$line" ]; do export "$line"; done < "$slot_file"
}

# File slot tạo trước khi unit khai UNIT_MIN_SLOT (hay chép từ worktree khác) có thể trỏ tài nguyên dùng chung:
# slot 0 của unit dùng Redis DB 0 chung thì migrate, e2e, serve sẽ ghi lên dữ liệu dev của cả nhóm. Dừng trước.
check_slot_floor() {
  [ -n "${SLOT:-}" ] && is_uint "$SLOT" && [ "${#SLOT}" -le 5 ] || return 0
  [ "$SLOT" -lt "$UNIT_MIN_SLOT" ] || return 0
  fail "file slot ghi slot $SLOT, nhỏ hơn UNIT_MIN_SLOT=$UNIT_MIN_SLOT của unit $UNIT (lý do ở workflow/stack/$UNIT.sh)" \
    "sh workflow/run.sh teardown $WT $UNIT, rồi sh workflow/run.sh slot-free $WT $UNIT và sh workflow/run.sh slot $WT $UNIT <số in ra>"
}

# Kiểm trước khi in dòng log, để agent thấy lỗi rõ thay vì lệnh chạy dở.
check_supported() {
  case $verb in slot|slot-free|doctor|teardown) return 0 ;; esac
  check_slot_floor
  if [ "$verb" = suite ]; then
    [ -n "${SLOT_PORT:-}" ] ||
      fail "suite cần slot, chưa có $slot_file" "sh workflow/run.sh slot $WT $UNIT <n>, rồi serve ở nền"
    command -v node >/dev/null 2>&1 || fail "suite cần node (>= 20)" "cài Node.js rồi chạy lại"
    return 0
  fi
  has_function "stack_$verb" ||
    fail "unit $UNIT không hỗ trợ $verb" "cần thì hỏi Master thêm stack_$verb vào workflow/stack/$UNIT.sh"
  # Động từ chạm DB hoặc mở server cần slot để cô lập DB và cổng giữa các agent.
  case $verb in
    migrate|seed|e2e)
      [ -n "${SLOT_NAME:-}" ] ||
        fail "$verb cần slot, chưa có $slot_file" "sh workflow/run.sh slot $WT $UNIT <n> (n theo Ngữ cảnh từ Master)" ;;
    serve)
      [ -n "${SLOT_NAME:-}" ] && [ -n "${SLOT_PORT:-}" ] ||
        fail "serve cần slot, chưa có $slot_file" "sh workflow/run.sh slot $WT $UNIT <n> (n theo Ngữ cảnh từ Master)" ;;
  esac
}

# Khối cổng ở một chỗ cho cả repo (_slots.sh). Kiểm số trước khi tính để lỗi cấu hình hiện rõ.
load_port_config() {
  slots_file="$stack_dir/_slots.sh"
  [ -f "$slots_file" ] || fail "thiếu workflow/stack/_slots.sh" "chép lại từ kit (BASE_PORT=4000, SLOT_STRIDE=10)"
  BASE_PORT=
  SLOT_STRIDE=
  unset -f slot_port_at
  . "$slots_file"
  is_uint "$BASE_PORT" && [ "${#BASE_PORT}" -le 5 ] && [ "$BASE_PORT" -ge 1 ] && [ "$BASE_PORT" -le "$max_port" ] &&
    is_uint "$SLOT_STRIDE" && [ "$SLOT_STRIDE" != 0 ] ||
    fail "BASE_PORT=$BASE_PORT SLOT_STRIDE=$SLOT_STRIDE không hợp lệ" "sửa workflow/stack/_slots.sh: số nguyên, 1 <= BASE_PORT <= $max_port, SLOT_STRIDE > 0"
  is_uint "$PORT_OFFSET" && [ "${#PORT_OFFSET}" -le 5 ] && [ "$PORT_OFFSET" -le "$max_port" ] &&
    { [ "${#SLOT_STRIDE}" -gt 5 ] || [ "$PORT_OFFSET" -lt "$SLOT_STRIDE" ]; } ||
    fail "PORT_OFFSET=$PORT_OFFSET phải là số nguyên nhỏ hơn SLOT_STRIDE=$SLOT_STRIDE" "Master sửa workflow/stack/$UNIT.sh"
  [ $((BASE_PORT + PORT_OFFSET)) -ge 1 ] && [ $((BASE_PORT + PORT_OFFSET)) -le "$max_port" ] ||
    fail "BASE_PORT=$BASE_PORT + PORT_OFFSET=$PORT_OFFSET phải trong 1..$max_port" "điều chỉnh BASE_PORT trong workflow/stack/_slots.sh hoặc PORT_OFFSET trong workflow/stack/$UNIT.sh"
}

port_of() {
  is_uint "${1:-}" || return 1
  if [ "$1" = 0 ]; then
    echo $((BASE_PORT + PORT_OFFSET))
    return 0
  fi
  [ "${#1}" -le 5 ] && [ "${#SLOT_STRIDE}" -le 5 ] || return 1
  [ "$1" -le $(((max_port - BASE_PORT - PORT_OFFSET) / SLOT_STRIDE)) ] || return 1
  echo $((BASE_PORT + $1 * SLOT_STRIDE + PORT_OFFSET))
}

# Kiểm tra cổng TCP localhost có đang lắng nghe không. Trả: 0 = đang bận, 1 = rảnh, 2 = không kiểm được.
port_status() {
  [ $# -eq 1 ] && is_uint "$1" && [ "${#1}" -le 5 ] && [ "$1" -ge 1 ] && [ "$1" -le "$max_port" ] || return 2
  if command -v ss >/dev/null 2>&1; then
    if _ps_out=$(ss -H -ltn "sport = :$1" 2>/dev/null); then
      case $_ps_out in *[![:space:]]*) return 0 ;; esac
      return 1
    fi
  fi
  _ps_lsof_ok=0
  if command -v lsof >/dev/null 2>&1; then
    _ps_out=$(lsof -t -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null)
    _ps_rc=$?
    if [ "$_ps_rc" -eq 0 ]; then
      case $_ps_out in *[![:space:]]*) return 0 ;; esac
      return 1
    elif [ "$_ps_rc" -eq 1 ]; then
      _ps_lsof_ok=1
    fi
  fi
  if command -v node >/dev/null 2>&1; then
    node -e '
      const net = require("net");
      const port = Number(process.argv[1]);
      const hosts = ["127.0.0.1", "::1"];
      let i = 0;
      function next() {
        if (i >= hosts.length) process.exit(10);
        const s = net.createConnection({ host: hosts[i++], port });
        s.setTimeout(300);
        s.once("connect", () => { s.destroy(); process.exit(0); });
        s.once("timeout", () => { s.destroy(); next(); });
        s.once("error", () => { s.destroy(); next(); });
      }
      next();
    ' "$1" >/dev/null 2>&1
    case $? in
      0) return 0 ;;
      10) return 1 ;;
    esac
  fi
  if command -v python3 >/dev/null 2>&1; then
    python3 -c '
import socket, sys
port = int(sys.argv[1])
for fam, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
    s = None
    try:
        s = socket.socket(fam, socket.SOCK_STREAM)
        s.settimeout(0.3)
        if s.connect_ex((host, port)) == 0:
            sys.exit(0)
    except OSError:
        pass
    finally:
        if s is not None:
            s.close()
sys.exit(10)
' "$1" >/dev/null 2>&1
    case $? in
      0) return 0 ;;
      10) return 1 ;;
    esac
  fi
  if command -v nc >/dev/null 2>&1; then
    _ps_nc_ok=0
    for _ps_host in 127.0.0.1 ::1; do
      _ps_nc_rc=0
      nc -z -w 1 "$_ps_host" "$1" >/dev/null 2>&1 || _ps_nc_rc=$?
      case $_ps_nc_rc in
        0) return 0 ;;
        1) _ps_nc_ok=1 ;;
      esac
    done
    [ "$_ps_nc_ok" -eq 1 ] && return 1
  fi
  [ "$_ps_lsof_ok" -eq 1 ] && return 1
  return 2
}

check_prereqs() {
  if [ "$verb" = serve ]; then
    _cp_rc=0
    port_status "$SLOT_PORT" || _cp_rc=$?
    case $_cp_rc in
      0) fail "cổng $SLOT_PORT đang có tiến trình lắng nghe" "dừng server cũ hoặc chạy sh workflow/run.sh teardown $WT $UNIT" ;;
      2) log "cảnh_báo=không kiểm được trạng thái cổng $SLOT_PORT, vẫn tiếp tục serve" ;;
    esac
  fi
  case $verb in
    test|build|serve|lint|e2e)
      if [ -f "$UNIT_DIR/package.json" ] && [ ! -d "$UNIT_DIR/node_modules" ] && [ ! -d "$WT/node_modules" ]; then
        fail "thiếu node_modules ở $UNIT_DIR (đã có package.json)" "sh workflow/run.sh setup $WT $UNIT"
      fi ;;
  esac
}

# Thêm một mẫu vào info/exclude nếu chưa có: file run.sh sinh trên máy này (slot, log) không lọt vào commit, mà
# không đụng .gitignore của dự án. info/exclude dùng chung cho mọi worktree.
ensure_excluded() {
  exclude=$(git -C "$REPO_ROOT" rev-parse --git-path info/exclude) || fail "không tìm được .git/info/exclude" "xem git -C $REPO_ROOT status"
  case $exclude in /*|[A-Za-z]:*) ;; *) exclude="$REPO_ROOT/$exclude" ;; esac
  grep -qxF "$1" "$exclude" 2>/dev/null && return 0
  mkdir -p "$(dirname "$exclude")"
  printf '\n# workflow multi-agent: %s\n%s\n' "$2" "$1" >> "$exclude" ||
    fail "không ghi được $exclude" "kiểm quyền ghi thư mục .git"
}

exclude_slot_files() { ensure_excluded "$slot_pattern" 'file slot do run.sh sinh, không commit'; }

# ---------- Khoá slot ----------
# Khoá = thư mục workflow/.run/slots/<n>/ tạo bằng mkdir (nguyên tử: hai agent cùng giành thì chỉ một người thắng).
# Trong đó file holder, mỗi dòng khoá=giá_trị: worktree=<đường dẫn tuyệt đối> (người giữ), shared=<worktree> (nhà chung:
# worktree cùng nhóm kiểm ghép nối, xem slot_group), unit=<unit> (mỗi unit đang dùng một dòng), at=<giây epoch>.
# watch.sh --lint đọc cùng định dạng này để báo khoá mồ côi.
# Vì sao khoá cả slot chứ không theo unit: slot n là một khối cổng và DB, Redis DB n dùng chung mọi unit; hai worktree cùng
# slot thì teardown của người này xoá dữ liệu của người kia.

lock_users() { sed -n -e 's/^worktree=//p' -e 's/^shared=//p' "$1/holder" 2>/dev/null; }
lock_owner() { sed -n 's/^worktree=//p' "$1/holder" 2>/dev/null | sed -n 1p; }
lock_units() { sed -n 's/^unit=//p' "$1/holder" 2>/dev/null | awk 'NF && !seen[$0]++' | tr '\n' ',' | sed 's/,$//'; }

# Worktree còn sống: thư mục còn và vẫn nằm trong git worktree list của repo chứa nó (bị xoá tay hay đã prune thì không).
worktree_alive() {
  [ -d "$1" ] || return 1
  git -C "$1" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p' |
    while IFS= read -r _wa_p; do real_dir "$_wa_p"; done | grep -qxF "$1"
}

# Mọi worktree mà slot có thể đụng: một repo là repo gốc (và repo con của unit), nhà chung là mọi repo trong repos.conf.
all_worktrees() {
  if [ "$HOME_MODE" = 1 ]; then
    for _aw_r in $(repo_names); do
      [ -d "$ROOT/$_aw_r" ] || continue
      git -C "$ROOT/$_aw_r" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p'
    done
  else
    git -C "$ROOT" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p'
    [ "$REPO_ROOT" = "$ROOT" ] || git -C "$REPO_ROOT" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p'
  fi | while IFS= read -r _aw_p; do real_dir "$_aw_p"; done
}

# Nhà chung: việc kiểm ghép nối chạy mọi unit của nhiều repo cùng một slot, mỗi repo một worktree tên <tên>-<repo>
# (master-home.md). Hai worktree cùng thư mục cha, tên chỉ khác hậu tố -<repo> thì là một nhóm, dùng chung khoá.
# In khoá nhóm (thư mục cha/tên bỏ hậu tố repo dài nhất khớp); không thuộc nhóm nào thì trả 1.
slot_group() {
  [ "$HOME_MODE" = 1 ] || return 1
  _sg_base=${1##*/}
  _sg_best=
  for _sg_r in $(repo_names); do
    case $_sg_base in
      ?*-"$_sg_r") [ "${#_sg_r}" -le "${#_sg_best}" ] || _sg_best=$_sg_r ;;
    esac
  done
  [ -n "$_sg_best" ] || return 1
  printf '%s/%s\n' "${1%/*}" "${_sg_base%-"$_sg_best"}"
}

same_group() {
  _sgp_a=$(slot_group "$1") || return 1
  _sgp_b=$(slot_group "$2") || return 1
  [ "$_sgp_a" = "$_sgp_b" ]
}

# slot_units_at <worktree> <n>: tên các unit có .slot.<unit>.env ghi SLOT=n ở worktree đó (bỏ file tạm của run_slot).
slot_units_at() {
  for _sua_f in "$1"/.slot.*.env; do
    [ -f "$_sua_f" ] || continue
    case $_sua_f in *.tmp.env) continue ;; esac
    [ "$(sed -n 1p "$_sua_f")" = "SLOT=$2" ] || continue
    _sua_u=${_sua_f##*/.slot.}
    printf '%s\n' "${_sua_u%.env}"
  done
}

# Dòng "<n> <worktree>" cho mỗi file slot ở worktree khác (không cùng nhóm): slot đã dùng từ trước khi có khoá
# (run.sh cũ), hay khoá bị xoá tay. Coi như đang bị giữ để không ai lấy trùng.
foreign_slot_pairs() {
  all_worktrees | while IFS= read -r _fsp_w; do
    [ "$_fsp_w" != "$WT" ] || continue
    same_group "$_fsp_w" "$WT" && continue
    for _fsp_f in "$_fsp_w"/.slot.*.env; do
      [ -f "$_fsp_f" ] || continue
      case $_fsp_f in *.tmp.env) continue ;; esac
      _fsp_n=$(sed -n '1s/^SLOT=//p' "$_fsp_f")
      is_uint "$_fsp_n" && printf '%s %s\n' "$_fsp_n" "$_fsp_w"
    done
  done
}

# write_holder <thư mục khoá> <người giữ> <các worktree dùng chung> <các unit> <at>: danh sách cách nhau bằng xuống dòng.
# Ghi file tạm rồi mv: người khác đọc holder không bao giờ thấy file dở.
write_holder() {
  _wh_tmp="$1/holder.tmp.$$"
  {
    printf 'worktree=%s\n' "$2"
    printf '%s\n' "$3" | awk -v me="$2" 'NF && $0 != me && !seen[$0]++ { print "shared=" $0 }'
    printf '%s\n' "$4" | awk 'NF && !seen[$0]++ { print "unit=" $0 }'
    printf 'at=%s\n' "$5"
  } > "$_wh_tmp" && mv -f "$_wh_tmp" "$1/holder"
}

# lock_state <n>: đặt lock_st = free | mine | busy, lock_who = worktree còn sống đang giữ (khi busy).
# mine: worktree này (hay worktree cùng nhóm) đang giữ. Khoá mà mọi người giữ đã mất worktree là khoá bỏ lại: free.
# Thư mục khoá chưa có holder: người khác vừa mkdir, chưa kịp ghi; chờ một nhịp, vẫn trống thì là khoá hỏng.
lock_state() {
  lock_st=free
  lock_who=
  _lst_dir="$slots_dir/$1"
  [ -d "$_lst_dir" ] || return 0
  _lst_users=$(lock_users "$_lst_dir")
  if [ -z "$_lst_users" ]; then
    sleep 1
    _lst_users=$(lock_users "$_lst_dir")
    [ -n "$_lst_users" ] || return 0
  fi
  if printf '%s\n' "$_lst_users" | grep -qxF "$WT"; then lock_st=mine; return 0; fi
  while IFS= read -r _lst_u; do
    [ -n "$_lst_u" ] || continue
    worktree_alive "$_lst_u" || continue
    lock_who=$_lst_u
    if same_group "$_lst_u" "$WT"; then lock_st=mine; else lock_st=busy; fi
    return 0
  done <<EOF
$_lst_users
EOF
  return 0
}

# find_free_slot: in slot rảnh thấp nhất từ UNIT_MIN_SLOT: khoá trống (hay của worktree này, cùng nhóm), không worktree
# khác có file slot số đó, cổng của unit ở slot đó không có tiến trình lắng nghe. Không tìm được thì trả 1.
find_free_slot() {
  _ffs_taken=" $(foreign_slot_pairs | awk '{ print $1 }' | sort -un | tr '\n' ' ')"
  _ffs_n=$UNIT_MIN_SLOT
  _ffs_i=0
  while [ "$_ffs_i" -lt "$slot_scan_max" ]; do
    _ffs_port=$(port_of "$_ffs_n") || return 1
    lock_state "$_ffs_n"
    if [ "$lock_st" = mine ]; then
      echo "$_ffs_n"
      return 0
    fi
    if [ "$lock_st" = free ]; then
      case $_ffs_taken in
        *" $_ffs_n "*) ;;
        *)
          _ffs_ps=0
          port_status "$_ffs_port" || _ffs_ps=$?
          if [ "$_ffs_ps" != 0 ]; then
            echo "$_ffs_n"
            return 0
          fi ;;
      esac
    fi
    _ffs_n=$((_ffs_n + 1))
    _ffs_i=$((_ffs_i + 1))
  done
  return 1
}

# Lời gợi ý khi slot n không dùng được: kèm slot rảnh thấp nhất nếu tìm ra.
free_slot_hint() {
  if _fsh_n=$(find_free_slot); then
    printf 'dùng slot rảnh %s: sh workflow/run.sh slot %s %s %s (tìm bằng sh workflow/run.sh slot-free %s %s); cần đúng slot này thì hỏi Master' \
      "$_fsh_n" "$WT" "$UNIT" "$_fsh_n" "$WT" "$UNIT"
  else
    printf 'không còn slot rảnh từ %s; hỏi Master dọn slot cũ (sh workflow/run.sh teardown <worktree> <unit>)' "$UNIT_MIN_SLOT"
  fi
}

# acquire_slot_lock <n>: giữ khoá cho worktree này. Trả 0 khi giữ được (mới, đã giữ từ trước, hay dùng chung nhóm),
# 1 khi đang bị giữ: lock_err, lock_hint là lời báo cho fail. Khoá bỏ lại (worktree giữ đã mất) thì lấy lại, có báo.
acquire_slot_lock() {
  mkdir -p "$slots_dir" || { lock_err="không tạo được $slots_dir"; lock_hint="kiểm quyền ghi thư mục workflow/.run"; return 1; }
  _asl_dir="$slots_dir/$1"
  _asl_try=0
  while [ "$_asl_try" -lt 3 ]; do
    _asl_try=$((_asl_try + 1))
    if [ ! -d "$_asl_dir" ]; then
      _asl_legacy=$(foreign_slot_pairs | awk -v n="$1" '$1 == n { sub(/^[^ ]* /, ""); print; exit }')
      if [ -n "$_asl_legacy" ]; then
        lock_err="slot $1 đang có file slot ở worktree $_asl_legacy (chưa có khoá)"
        lock_hint="$(free_slot_hint); hoặc chạy teardown ở worktree đó nếu đã xong việc"
        return 1
      fi
    fi
    if mkdir "$_asl_dir" 2>/dev/null; then
      write_holder "$_asl_dir" "$WT" "" "$UNIT" "$(date +%s)" ||
        { rm -rf "$_asl_dir"; lock_err="không ghi được $_asl_dir/holder"; lock_hint="kiểm quyền ghi thư mục workflow/.run"; return 1; }
      return 0
    fi
    lock_state "$1"
    case $lock_st in
      mine)
        printf '%s\n' "$(lock_users "$_asl_dir")" | grep -qxF "$WT" && return 0
        # Cùng nhóm kiểm ghép nối: ghi thêm worktree này vào shared=
        write_holder "$_asl_dir" "$(lock_owner "$_asl_dir")" "$(lock_users "$_asl_dir")
$WT" "$(sed -n 's/^unit=//p' "$_asl_dir/holder")
$UNIT" "$(sed -n 's/^at=//p' "$_asl_dir/holder" | sed -n 1p)" && return 0 ;;
      busy)
        lock_err="slot $1 đang do worktree $lock_who giữ (unit $(lock_units "$_asl_dir"))"
        lock_hint=$(free_slot_hint)
        return 1 ;;
      free)
        [ -d "$_asl_dir" ] || continue
        _asl_old=$(lock_owner "$_asl_dir")
        log "thông_báo=khoá slot $1 bị bỏ lại (worktree ${_asl_old:-không rõ} không còn), lấy lại cho $WT"
        rm -rf "$_asl_dir" ;;
    esac
  done
  lock_err="không giữ được khoá slot $1 sau 3 lần thử (có agent khác đang giành)"
  lock_hint="chạy lại sau ít giây, hoặc dùng slot khác: sh workflow/run.sh slot-free $WT $UNIT"
  return 1
}

# sync_slot_lock <n>: ghi lại holder theo file slot thật của những worktree đang giữ; không còn ai dùng slot n thì nhả
# khoá. Gọi sau khi ghi hay xoá file slot (slot, teardown), chỉ khi worktree này có trong khoá: không đụng khoá của người khác.
sync_slot_lock() {
  _ssl_dir="$slots_dir/$1"
  [ -d "$_ssl_dir" ] || return 0
  _ssl_users=$(lock_users "$_ssl_dir")
  printf '%s\n' "$_ssl_users" | grep -qxF "$WT" || return 0
  _ssl_at=$(sed -n 's/^at=//p' "$_ssl_dir/holder" | sed -n 1p)
  _ssl_keep=
  _ssl_units=
  while IFS= read -r _ssl_u; do
    [ -n "$_ssl_u" ] || continue
    if [ "$_ssl_u" != "$WT" ]; then worktree_alive "$_ssl_u" || continue; fi
    _ssl_us=$(slot_units_at "$_ssl_u" "$1")
    [ -n "$_ssl_us" ] || continue
    _ssl_keep="$_ssl_keep$_ssl_u
"
    _ssl_units="$_ssl_units$_ssl_us
"
  done <<EOF
$_ssl_users
EOF
  if [ -z "$_ssl_keep" ]; then
    rm -rf "$_ssl_dir" || { log "cảnh_báo=không xoá được khoá $_ssl_dir"; return 0; }
    log "khoá_slot=$1 đã_nhả"
    return 0
  fi
  _ssl_owner=$(printf '%s' "$_ssl_keep" | sed -n 1p)
  write_holder "$_ssl_dir" "$_ssl_owner" "$_ssl_keep" "$_ssl_units" "${_ssl_at:-$(date +%s)}" ||
    log "cảnh_báo=không ghi lại được $_ssl_dir/holder"
}

write_slot_lines() {
  printf 'SLOT=%s\nSLOT_PORT=%s\nSLOT_NAME=%s\n' "$SLOT" "$SLOT_PORT" "$SLOT_NAME"
  if has_function stack_slot_env; then stack_slot_env; fi
}

# Ghi ra file tạm, kiểm, giữ khoá, rồi mới thay file cũ: lỗi giữa chừng không để lại file nửa vời cho động từ sau
# nạp, và không để lại khoá mà không có file slot nào dùng.
run_slot() {
  [ "$1" -ge "$UNIT_MIN_SLOT" ] ||
    fail "slot $1 nhỏ hơn UNIT_MIN_SLOT=$UNIT_MIN_SLOT của unit $UNIT (slot thấp chạm tài nguyên dùng chung, lý do ở workflow/stack/$UNIT.sh)" \
      "dùng slot từ $UNIT_MIN_SLOT trở lên: sh workflow/run.sh slot-free $WT $UNIT"
  # Kiểm giới hạn qua port_of để tránh tràn số 64-bit và bảo đảm cổng <= max_port.
  SLOT_PORT=$(port_of "$1") ||
    fail "slot $1 cho cổng vượt $max_port" "dùng n nhỏ hơn, hoặc giảm BASE_PORT trong workflow/stack/_slots.sh"
  SLOT=$1
  SLOT_NAME="s$1"
  exclude_slot_files
  _rs_old=$(sed -n '1s/^SLOT=//p' "$slot_file" 2>/dev/null)
  tmp="$WT/.slot.$UNIT.tmp.env"
  write_slot_lines > "$tmp" || { rm -f "$tmp"; fail "stack_slot_env lỗi" "Master xem workflow/stack/$UNIT.sh"; }
  bad=$(bad_env_lines "$tmp")
  if [ -n "$bad" ]; then
    rm -f "$tmp"
    fail "stack_slot_env in dòng sai dạng (dòng ${bad% })" "Master sửa workflow/stack/$UNIT.sh: mỗi dòng TÊN=giá_trị, không ký tự lệnh của shell"
  fi
  bad_slot=$(bad_slot_lines "$tmp")
  if [ -n "$bad_slot" ]; then
    rm -f "$tmp"
    fail "stack_slot_env không được ghi đè SLOT/SLOT_PORT/SLOT_NAME (dòng ${bad_slot% })" "Master sửa workflow/stack/$UNIT.sh: bỏ SLOT, SLOT_PORT, SLOT_NAME khỏi stack_slot_env"
  fi
  if ! acquire_slot_lock "$SLOT"; then
    rm -f "$tmp"
    fail "$lock_err" "$lock_hint"
  fi
  if ! mv -f "$tmp" "$slot_file"; then
    rm -f "$tmp"
    sync_slot_lock "$SLOT"
    fail "không ghi được $slot_file" "kiểm quyền ghi worktree"
  fi
  sync_slot_lock "$SLOT"
  # Đổi sang slot khác: slot cũ không còn unit nào của worktree này dùng thì nhả.
  if is_uint "$_rs_old" && [ "$_rs_old" != "$SLOT" ]; then sync_slot_lock "$_rs_old"; fi
  log "slot=$SLOT slot_port=$SLOT_PORT slot_name=$SLOT_NAME file=$slot_file khoá=$slots_dir/$SLOT"
}

# slot-free: in đúng một số ra stdout (dễ đọc lại), chi tiết ra stderr.
run_slot_free() {
  _rsf_n=$(find_free_slot) ||
    fail "không còn slot rảnh từ $UNIT_MIN_SLOT (đã dò $slot_scan_max slot hoặc tới giới hạn cổng)" "hỏi Master dọn slot cũ: sh workflow/run.sh teardown <worktree> <unit>"
  log "slot_rảnh=$_rsf_n cổng=$(port_of "$_rsf_n") slot_tối_thiểu=$UNIT_MIN_SLOT gợi_ý=sh workflow/run.sh slot $WT $UNIT $_rsf_n"
  echo "$_rsf_n"
}

supported_verbs() {
  verbs='slot slot-free doctor teardown'
  for v in $stack_verbs; do
    if has_function "stack_$v"; then verbs="$verbs $v"; fi
  done
  echo "$verbs"
}

print_slot_state() {
  if [ -z "${SLOT:-}" ]; then
    printf 'slot=- slot_tối_thiểu=%s gợi_ý=sh workflow/run.sh slot-free %s %s rồi sh workflow/run.sh slot %s %s <n>\n' \
      "$UNIT_MIN_SLOT" "$WT" "$UNIT" "$WT" "$UNIT"
  else
    printf 'slot=%s slot_name=%s slot_port=%s slot_tối_thiểu=%s file=%s\n' "$SLOT" "${SLOT_NAME:-}" "${SLOT_PORT:-}" "$UNIT_MIN_SLOT" "$slot_file"
    if ! _pss_port=$(port_of "$SLOT") || [ "${SLOT_PORT:-}" != "$_pss_port" ]; then
      printf 'cảnh_báo=cổng trong file slot khác cấu hình hiện tại gợi_ý=chạy lại sh workflow/run.sh slot %s %s <n>\n' "$WT" "$UNIT"
    fi
    if is_uint "$SLOT" && [ "${#SLOT}" -le 5 ] && [ "$SLOT" -lt "$UNIT_MIN_SLOT" ]; then
      printf 'cảnh_báo=slot %s nhỏ hơn UNIT_MIN_SLOT=%s gợi_ý=sh workflow/run.sh teardown %s %s rồi slot-free\n' "$SLOT" "$UNIT_MIN_SLOT" "$WT" "$UNIT"
    fi
    if is_uint "$SLOT" && ! printf '%s\n' "$(lock_users "$slots_dir/$SLOT")" | grep -qxF "$WT"; then
      printf 'cảnh_báo=worktree này chưa giữ khoá slot %s gợi_ý=chạy lại sh workflow/run.sh slot %s %s %s\n' "$SLOT" "$WT" "$UNIT" "$SLOT"
    fi
  fi
  if [ -n "${SLOT_PORT:-}" ]; then
    _pss_rc=0
    port_status "$SLOT_PORT" || _pss_rc=$?
    case $_pss_rc in
      0) printf 'cổng_trạng_thái=đang_bận cổng=%s gợi_ý=nếu không phải server của slot này thì dừng tiến trình cũ trước khi serve\n' "$SLOT_PORT" ;;
      1) printf 'cổng_trạng_thái=rảnh cổng=%s\n' "$SLOT_PORT" ;;
      *) printf 'cổng_trạng_thái=không_kiểm_được cổng=%s\n' "$SLOT_PORT" ;;
    esac
  fi
}

# Mọi khoá slot trên máy, để Master thấy slot nào đang bị ai giữ (còn_sống=không là khoá bỏ lại, slot lấy lại được).
print_slot_locks() {
  _psl_any=0
  for _psl_d in "$slots_dir"/*; do
    [ -d "$_psl_d" ] || continue
    _psl_n=${_psl_d##*/}
    is_uint "$_psl_n" || continue
    _psl_any=1
    _psl_owner=$(lock_owner "$_psl_d")
    _psl_alive=không
    [ -z "$_psl_owner" ] || ! worktree_alive "$_psl_owner" || _psl_alive=có
    _psl_shared=$(sed -n 's/^shared=//p' "$_psl_d/holder" 2>/dev/null | tr '\n' ',' | sed 's/,$//')
    printf 'khoá_slot=%s worktree=%s dùng_chung=%s unit=%s lúc=%s còn_sống=%s\n' "$_psl_n" "${_psl_owner:--}" "${_psl_shared:--}" \
      "$(lock_units "$_psl_d")" "$(sed -n 's/^at=//p' "$_psl_d/holder" 2>/dev/null | sed -n 1p)" "$_psl_alive"
  done
  [ "$_psl_any" = 1 ] || printf 'khoá_slot=-\n'
}

# Công cụ đoán từ chữ đầu của các hàm stack_* viết một dòng, bỏ exec/env/VAR=val ở đầu.
# Hàm nhiều dòng hay lệnh bắt đầu bằng biến thì khai báo thêm ở UNIT_TOOLS="...".
unit_tools() {
  sed -n '/^stack_[a-z0-9_]*()[[:space:]]*{/{
    s/^[^{]*{[[:space:]]*//
    :strip
    s/^exec[[:space:]][[:space:]]*//
    s/^env[[:space:]][[:space:]]*//
    s/^[A-Za-z_][A-Za-z0-9_]*="[^"]*"[[:space:]][[:space:]]*//
    s/^[A-Za-z_][A-Za-z0-9_]*='\''[^'\'']*'\''[[:space:]][[:space:]]*//
    s/^[A-Za-z_][A-Za-z0-9_]*=[^[:space:];]*[[:space:]][[:space:]]*//
    t strip
    s/^\([^[:space:];}"$#'\''(]\{1,\}\).*/\1/p
  }' "$unit_file" | sort -u
}

# Mã 1 khi thiếu công cụ, để Master biết máy chưa đủ trước khi giao việc.
print_tools() {
  found=
  missing=
  for tool in git ${UNIT_TOOLS:-} $(unit_tools); do
    case $tool in ''|-*|u_*|stack_*) continue ;; esac
    case " $found $missing " in *" $tool "*) continue ;; esac
    case $(command -v -- "$tool") in
      '') missing="$missing $tool" ;;
      *) found="$found $tool" ;;
    esac
  done
  found=${found# }
  missing=${missing# }
  printf 'công_cụ_có=%s công_cụ_thiếu=%s\n' "${found:--}" "${missing:--}"
  [ -z "$missing" ]
}

run_doctor() {
  _dr_rc=0
  printf 'unit=%s loại=%s repo=%s unit_dir=%s port_offset=%s health_path=%s\n' \
    "$UNIT" "${UNIT_KIND:--}" "${UNIT_REPO:-.}" "$UNIT_DIR" "$PORT_OFFSET" "${HEALTH_PATH:--}"
  printf 'động_từ=%s\n' "$(supported_verbs)"
  print_slot_state
  print_slot_locks
  print_tools || _dr_rc=1
  if has_function stack_doctor; then
    stack_doctor || _dr_rc=$?
  fi
  return "$_dr_rc"
}

# Không có file slot thì không dọn gì: stack_teardown thiếu SLOT_NAME có thể xoá nhầm tài nguyên.
# Dọn lỗi thì giữ file slot (và khoá) để chạy lại teardown sau.
# Slot dưới UNIT_MIN_SLOT trỏ tài nguyên dùng chung (Redis DB 0 của cả nhóm): không gọi stack_teardown, chỉ xoá file slot.
run_teardown() {
  if [ ! -f "$slot_file" ]; then
    log "teardown=bỏ_qua lý_do=không có $slot_file"
    return 0
  fi
  if is_uint "${SLOT:-}" && [ "${#SLOT}" -le 5 ] && [ "$SLOT" -lt "$UNIT_MIN_SLOT" ]; then
    log "cảnh_báo=slot $SLOT nhỏ hơn UNIT_MIN_SLOT=$UNIT_MIN_SLOT: không gọi stack_teardown (dọn sẽ xoá dữ liệu dùng chung), chỉ xoá file slot"
  elif has_function stack_teardown; then
    stack_teardown || return $?
  fi
  rm -f "$slot_file" || fail "không xoá được $slot_file" "kiểm quyền ghi worktree"
  log "teardown=xong đã_xoá=$slot_file"
  if is_uint "${SLOT:-}" && [ "${#SLOT}" -le 5 ]; then sync_slot_lock "$SLOT"; fi
  if [ -n "${SLOT_PORT:-}" ] && port_status "$SLOT_PORT"; then
    log "cảnh_báo=cổng $SLOT_PORT vẫn đang có tiến trình lắng nghe gợi_ý=dừng server cũ nếu còn chạy"
  fi
  return 0
}

# Bộ script đọc ở gốc (workflow/suites, workflow/F-*), không ở worktree: file trong workflow/ chỉ có bản đúng ở gốc.
# Mã thoát của suite.mjs trả nguyên (0 đạt, 1 có ca trượt, 2 lỗi cấu hình).
run_suite() {
  set -- --root "$ROOT" --unit "$UNIT" --port "$SLOT_PORT"
  [ -z "$suite_feature" ] || set -- "$@" --feature "$suite_feature"
  [ -z "$suite_filter" ] || set -- "$@" --filter "$suite_filter"
  node "$ROOT/workflow/suite.mjs" "$@"
}

# ---------- Tóm tắt đầu ra (test, e2e, lint, build) ----------
# Vì sao: đầu ra test/build dài hàng trăm dòng làm agent tốn ngữ cảnh mà thứ cần đọc chỉ vài dòng. run.sh vẫn chạy
# đúng stack_<động từ> như cũ (cùng lệnh, cùng mã thoát) nhưng ghi toàn bộ đầu ra vào <worktree>/.run-logs/ và chỉ in
# phần tóm tắt; cần chi tiết thì đọc file log in ở dòng cuối. Unit muốn tóm tắt riêng thì khai stack_<động từ>_summary
# (nhận đường dẫn log ở $1), run.sh dùng hàm đó thay cho bộ lọc có sẵn.
run_log_keep=20
# Tên log: <động từ>-<unit>-<YYYYmmdd-HHMMSS>[-n].log; mẫu số này để dọn log không lẫn unit có tên là tiền tố của unit khác.
run_log_stamp='[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]'
summary_fallback_lines=80
summary_failure_tail_lines=40

# Các nhánh gốc có thể của việc: nhánh làm việc (WORK_BRANCH trong project.conf hoặc streams/*.conf ở nhà chung)
# và nhánh chính (BASE_BRANCH trong project.conf hoặc cột 2 repos.conf). Mỗi dòng một tên nhánh, không trùng.
run_base_branches() {
  if [ "$HOME_MODE" = 1 ]; then
    for _rbb_f in "$ROOT"/workflow/streams/*.conf; do
      [ -f "$_rbb_f" ] || continue
      awk -v n="$UNIT_REPO" '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ && $1 == n && NF >= 2 && $2 !~ /^#/ { print $2 }' "$_rbb_f"
    done
    awk -v n="$UNIT_REPO" '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ && $1 == n && NF >= 2 { print $2; exit }' "$ROOT/workflow/repos.conf"
  else
    awk '{ sub(/\r$/, "") }
      /^WORK_BRANCH=/ { v = substr($0, 13); sub(/[[:space:]]*#.*/, "", v); gsub(/[[:space:]"]/, "", v); wb = v }
      /^BASE_BRANCH=/ { v = substr($0, 13); sub(/[[:space:]]*#.*/, "", v); gsub(/[[:space:]"]/, "", v); bb = v }
      END { if (wb != "") print wb; if (bb != "") print bb }' "$ROOT/workflow/project.conf" 2>/dev/null
  fi | awk 'NF && !seen[$0]++'
}

# File đổi so với nhánh gốc gần HEAD nhất (WORK_BRANCH của luồng/dự án hoặc BASE_BRANCH), mỗi dòng một đường dẫn
# (tính từ gốc repo). Không biết nhánh gốc thì in rỗng, không báo lỗi.
run_changed_files() {
  _rcf_branches=$(run_base_branches)
  [ -n "$_rcf_branches" ] || return 0
  _rcf_best=
  _rcf_best_n=
  while IFS= read -r _rcf_b; do
    [ -n "$_rcf_b" ] || continue
    for _rcf_ref in "$_rcf_b" "origin/$_rcf_b"; do
      git -C "$WT" rev-parse --verify --quiet "$_rcf_ref^{commit}" >/dev/null 2>&1 || continue
      _rcf_n=$(git -C "$WT" rev-list --count "$_rcf_ref..HEAD" 2>/dev/null) || continue
      case $_rcf_n in ''|*[!0-9]*) continue ;; esac
      if [ -z "$_rcf_best_n" ] || [ "$_rcf_n" -lt "$_rcf_best_n" ]; then
        _rcf_best=$_rcf_ref
        _rcf_best_n=$_rcf_n
      fi
    done
  done <<EOF
$_rcf_branches
EOF
  [ -n "$_rcf_best" ] || return 0
  git -C "$WT" -c core.quotePath=false diff --name-only "$_rcf_best...HEAD" -- 2>/dev/null || return 0
}

# Bỏ màu ANSI và CR của log để bộ lọc và đoạn đuôi in ra là chữ thuần.
plain_log() {
  _pl_esc=$(printf '\033')
  tr -d '\r' < "$1" | LC_ALL=C sed "s/${_pl_esc}\[[0-9;]*[A-Za-z]//g"
}

# Bộ lọc có sẵn cho Jest/Vitest/Go. Mã thoát của awk báo cho shell: bit 1 = lọc được dòng nào đó, bit 2 = có khối test hỏng.
# Khối hỏng (● của Jest, FAIL ... > của Vitest, --- FAIL của Go) cắt ở 40 dòng; Jest in lại khối hỏng ở mục
# "Summary of all failing tests" nên bỏ từ chỗ đó. Bảng coverage chỉ giữ tiêu đề, dòng All files và file đổi so với nhánh
# gốc (ưu tiên khớp đường dẫn tương đối / hậu tố đường dẫn, kể cả cây thư mục Istanbul; chỉ rơi về basename khi không trùng).
run_summary_awk='
function trim(s) { sub(/^[[:space:]]+/, "", s); sub(/[[:space:]]+$/, "", s); return s }
function norm_path(p) { gsub(/\\/, "/", p); sub(/^\.\//, "", p); return p }
function base_of(p,   n, a) { n = split(p, a, "/"); return a[n] }
function lead_spaces(s,   m) { m = s; sub(/[^ ].*$/, "", m); return length(m) }
function path_matches(ch, cand,   cut) {
  if (ch == cand) return 1
  if (index(cand, "/") > 0) {
    cut = length(ch) - length(cand)
    if (cut > 0 && substr(ch, cut + 1) == cand && substr(ch, cut, 1) == "/") return 1
  }
  return 0
}
function flush_cov(   k, i, cur_dir, c, cand, is_dir, bare_cnt, keep, matched_ch, sep_out) {
  if (nraw == 0) return
  cur_dir = ""
  split("", is_dir)
  split("", cand)
  split("", bare_cnt)
  split("", keep)
  split("", matched_ch)
  for (k = 1; k <= nraw; k++) {
    if (raw_kind[k] == "all") { cur_dir = ""; continue }
    if (raw_kind[k] != "row") continue
    if (k < nraw && raw_kind[k + 1] == "row" && raw_ind[k + 1] > raw_ind[k]) {
      is_dir[k] = 1
      cur_dir = norm_path(raw_cell[k])
      continue
    }
    c = norm_path(raw_cell[k])
    if (raw_ind[k] >= 2 && cur_dir != "" && index(c, "/") == 0) cand[k] = cur_dir "/" c
    else {
      if (raw_ind[k] <= 1) cur_dir = ""
      cand[k] = c
    }
    if (cand[k] != "" && index(cand[k], "/") == 0) bare_cnt[cand[k]]++
  }
  for (k = 1; k <= nraw; k++) {
    if (cand[k] == "") continue
    for (i = 1; i <= nchanged; i++) {
      if (path_matches(changed[i], cand[k])) {
        keep[k] = 1
        matched_ch[i] = 1
      }
    }
  }
  for (k = 1; k <= nraw; k++) {
    if (cand[k] == "" || keep[k] || index(cand[k], "/") > 0) continue
    if (bare_cnt[cand[k]] != 1) continue
    for (i = 1; i <= nchanged; i++) {
      if (!matched_ch[i] && changed_base[i] == cand[k]) {
        keep[k] = 1
        break
      }
    }
  }
  sep_out = 0
  for (k = 1; k <= nraw; k++) {
    if (ncovs >= max_cov) break
    if (raw_kind[k] == "hdr" || raw_kind[k] == "all" || keep[k]) {
      covs[++ncovs] = raw_line[k]
    } else if (raw_kind[k] == "sep" && !sep_out) {
      covs[++ncovs] = raw_line[k]
      sep_out = 1
    }
  }
  nraw = 0
}
function block_ends(s) {
  if (s ~ /^[[:space:]]*●/) return 1
  if (s ~ /^(Test Suites|Tests|Snapshots|Time):/) return 1
  if (s ~ /^(Summary of all failing tests|Ran all test suites)/) return 1
  if (s ~ /^(PASS|FAIL|ok)[[:space:]]/ || s == "FAIL" || s ~ /^panic:/) return 1
  if (s ~ /^-+\|/ || s ~ /^[[:space:]]*⎯/) return 1
  if (s ~ /^[[:space:]]*(Test Files|Duration)[[:space:]]/) return 1
  if (s ~ /^[[:space:]]*--- FAIL/ || s ~ /^[[:space:]]*FAIL[[:space:]]+[^[:space:]]+ > /) return 1
  return 0
}
function add_block(s) {
  if (s == "" && last_blank) return
  if (nblock >= max_block) { block_cut = 1; return }
  blk[++nblock] = s
  last_blank = (s == "")
}
function section_gap() { if (printed) print ""; printed = 1 }
BEGIN {
  max_block = 40
  max_ok = 20
  max_cov = 60
  n = split(ENVIRON["RUN_SUMMARY_CHANGED"], tmp_ch, "\n")
  nchanged = 0
  for (i = 1; i <= n; i++) {
    c = norm_path(trim(tmp_ch[i]))
    if (c != "") {
      changed[++nchanged] = c
      changed_base[nchanged] = base_of(c)
    }
  }
}
{
  line = $0
  prev_line = last_line
  last_line = line
  if (line ~ /^Summary of all failing tests/) in_summary = 1
  if (in_block && (block_ends(line) || (btype == 2 && (line == "" || line !~ /^[[:space:]]/)))) in_block = 0

  if (line ~ /^(Tests|Test Suites|Snapshots|Time):/ || line ~ /^[[:space:]]*(Test Files|Tests|Duration)[[:space:]]+[0-9]/) { sums[++nsums] = line; next }

  if (line ~ /^[[:space:]]*● Console/) next
  if (!in_summary && (line ~ /^[[:space:]]*●/ || line ~ /^[[:space:]]*FAIL[[:space:]]+[^[:space:]]+ > /)) {
    in_block = 1; btype = 1; found_block = 1; add_block(line); next
  }
  if (!in_summary && line ~ /^[[:space:]]*--- FAIL/) {
    in_block = 1; btype = 2; found_block = 1; add_block(line); next
  }
  if (in_block) {
    if (line !~ /node_modules/) add_block(line)
    next
  }

  if (line ~ /^ok[[:space:]]/) {
    if (nok < max_ok) gos[++ngos] = line; else ok_extra++
    nok++
    next
  }
  if (line ~ /^FAIL([[:space:]]|$)/ || line ~ /^panic:/) { if (!seen_go[line]++) gos[++ngos] = line; next }

  if (line ~ /% Stmts/ && line ~ /\|/) {
    if (in_cov) flush_cov()
    in_cov = 1
    if (prev_line ~ /^-+\|/) { raw_kind[++nraw] = "hdr"; raw_line[nraw] = prev_line }
    raw_kind[++nraw] = "hdr"; raw_line[nraw] = line
    next
  }
  if (in_cov) {
    if (line !~ /\|/) { flush_cov(); in_cov = 0; next }
    if (line ~ /^-+\|/) { raw_kind[++nraw] = "sep"; raw_line[nraw] = line; next }
    raw_cell_str = substr(line, 1, index(line, "|") - 1)
    cell = trim(raw_cell_str)
    if (cell == "All files") {
      raw_kind[++nraw] = "all"; raw_line[nraw] = line
    } else {
      raw_kind[++nraw] = "row"; raw_line[nraw] = line
      raw_ind[nraw] = lead_spaces(raw_cell_str)
      raw_cell[nraw] = cell
    }
  }
}
END {
  if (in_cov) flush_cov()
  matched = (nsums + ngos + ok_extra + nblock + ncovs > 0)
  while (nblock > 0 && blk[nblock] == "") nblock--
  if (nsums) { section_gap(); for (i = 1; i <= nsums; i++) print sums[i] }
  if (ngos || ok_extra) {
    section_gap()
    for (i = 1; i <= ngos; i++) print gos[i]
    if (ok_extra) print "ok ... (và " ok_extra " dòng ok nữa)"
  }
  if (nblock) {
    section_gap()
    for (i = 1; i <= nblock; i++) print blk[i]
    if (block_cut) print "... (cắt bớt, xem file log)"
  }
  if (ncovs) { section_gap(); for (i = 1; i <= ncovs; i++) print covs[i] }
  exit (matched ? 1 : 0) + (found_block ? 2 : 0)
}'

# In phần tóm tắt có sẵn của log $1 (mã thoát của lệnh thật là $2): dòng tổng kết, khối hỏng, coverage; lọc không ra
# gì thì in 80 dòng cuối, lệnh hỏng mà không thấy khối hỏng nào thì thêm 40 dòng cuối.
print_builtin_summary() {
  _pbs_changed=$(run_changed_files)
  _pbs_out=$(plain_log "$1" | RUN_SUMMARY_CHANGED=$_pbs_changed LC_ALL=C awk "$run_summary_awk")
  _pbs_rc=$?
  [ -z "$_pbs_out" ] || printf '%s\n' "$_pbs_out"
  case $_pbs_rc in
    0) plain_log "$1" | tail -n "$summary_fallback_lines" ;;
    1) [ "$2" -eq 0 ] || plain_log "$1" | tail -n "$summary_failure_tail_lines" ;;
  esac
}

print_run_summary() {
  printf 'exit code: %s\n' "$2"
  if has_function "stack_${verb}_summary"; then
    ( "stack_${verb}_summary" "$1" ) || log "cảnh_báo=stack_${verb}_summary lỗi (mã $?), xem file log"
  else
    print_builtin_summary "$1" "$2"
  fi
  printf 'log=%s\n' "$1"
}

# Giữ run_log_keep log mới nhất (theo giờ sửa) của đúng cặp động từ + unit; không bao giờ xoá log vừa ghi ($1).
prune_run_logs() {
  ls -t "$WT/.run-logs/$verb-$UNIT-"$run_log_stamp*.log 2>/dev/null | sed -n "$((run_log_keep + 1)),\$p" |
    while IFS= read -r _prl_old; do
      [ "$_prl_old" = "$1" ] || rm -f "$_prl_old"
    done
}

# Chạy stack_<động từ> như cũ nhưng đầu ra vào file log; mã thoát trả nguyên của lệnh thật. Chạy trong subshell để
# `exec`/`exit` trong hàm của unit không giết run.sh trước khi kịp in tóm tắt. Không ghi được log thì chạy trực tiếp như trước.
run_summarized() {
  _rsm_dir="$WT/.run-logs"
  _rsm_stamp=$(date +%Y%m%d-%H%M%S)
  _rsm_log="$_rsm_dir/$verb-$UNIT-$_rsm_stamp.log"
  _rsm_n=1
  while [ -e "$_rsm_log" ]; do
    _rsm_n=$((_rsm_n + 1))
    _rsm_log="$_rsm_dir/$verb-$UNIT-$_rsm_stamp-$_rsm_n.log"
  done
  if ! mkdir -p "$_rsm_dir" 2>/dev/null || ! : > "$_rsm_log" 2>/dev/null; then
    log "cảnh_báo=không ghi được log vào $_rsm_dir, chạy không tóm tắt"
    "stack_$verb"
    return $?
  fi
  ensure_excluded '.run-logs/' 'log chạy lệnh do run.sh sinh, không commit'
  ( "stack_$verb" ) > "$_rsm_log" 2>&1
  _rsm_rc=$?
  prune_run_logs "$_rsm_log"
  print_run_summary "$_rsm_log" "$_rsm_rc"
  return "$_rsm_rc"
}

main() {
  [ $# -ge 3 ] || fail "thiếu đối số" "$usage"
  verb=$1
  check_verb "$verb"
  resolve_root
  resolve_unit "$3"
  load_unit
  resolve_worktree "$2"
  resolve_unit_dir
  ensure_worktree_hook
  shift 3
  check_args "$@"
  slot_file="$WT/.slot.$UNIT.env"
  [ "$verb" = slot ] || load_slot_env
  check_supported
  load_port_config
  check_prereqs
  slot_label=${SLOT:--}
  [ "$verb" != slot ] || slot_label=$1
  log "verb=$verb unit=$UNIT slot=$slot_label wt=$WT"
  # Lệnh của unit chạy tại thư mục unit (đường dẫn tương đối như `go test ./...` cần vậy).
  cd "$UNIT_DIR" || fail "không vào được $UNIT_DIR" "kiểm quyền thư mục"
  case $verb in
    slot) run_slot "$1" ;;
    slot-free) run_slot_free ;;
    doctor) run_doctor ;;
    teardown) run_teardown ;;
    suite) run_suite ;;
    # Đầu ra dài: lệnh thật chạy y như cũ, đầu ra vào .run-logs/, chỉ in tóm tắt.
    test|e2e|lint|build) run_summarized ;;
    # Gọi ngay trong tiến trình này, không subshell: exec trong stack_serve thay chính run.sh,
    # nên dừng tác vụ nền là dừng server. Mã thoát của lệnh thật trả nguyên.
    *) "stack_$verb" ;;
  esac
}

main "$@"
