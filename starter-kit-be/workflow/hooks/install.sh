#!/usr/bin/env sh
# Cài hook pre-push chặn MỌI git push (chỉ Đại ca lách được bằng OWNER_PUSH=1 cho đúng lệnh push đó), và khi
# DELIVERY=mr còn chặn cả push thẳng lên nhánh chính (BASE_BRANCH), xem workflow/project.conf.
# Có tác dụng với mọi người và mọi công cụ AI, không riêng Claude Code.
# Chạy lại để cập nhật hook đã cài bản cũ.
#
# Dùng (ở thư mục dự án, Git Bash trên Windows):
#   sh workflow/hooks/install.sh           cài (chủ dự án chạy một lần)
#   sh workflow/hooks/install.sh --check   chỉ kiểm tra; mã 0 là đã cài
#
# Hook nằm trong thư mục hook chung của repo, nên mọi worktree đều bị chặn.
# - Repo thường: chép vào thư mục hook của git (tôn trọng core.hooksPath).
# - Repo dùng husky v9 (core.hooksPath = .husky/_): husky chạy .husky/pre-push, nên chép vào đó, và thêm
#   dòng /.husky/pre-push vào .git/info/exclude để hook này KHÔNG BAO GIỜ bị commit (nếu lên repo, nó
#   sẽ chặn push của cả team).
# - Nhà chung nhiều repo (có workflow/repos.conf): cài vào TỪNG repo khai trong repos.conf; hook ghi sẵn
#   đường dẫn nhà chung và tên repo để đọc nhánh chính, DELIVERY của repo đó.
# Không ghi đè hook pre-push có sẵn của dự án: khi đó in hướng dẫn gộp tay.

set -u
mark="workflow-multi-agent: block-push"
wf_dir=$(cd "$(dirname "$0")/.." 2>/dev/null && pwd -P) || { echo "Không mở được thư mục workflow/."; exit 1; }
src="$wf_dir/hooks/pre-push"
mode=install
[ "${1:-}" = "--check" ] && mode=check
# --refresh (update-kit dùng): chỉ làm mới hook ở repo đã cài, repo chưa cài thì bỏ qua (Đại ca tự cài)
[ "${1:-}" = "--refresh" ] && mode=refresh

# hook_target <repo>: in đường dẫn hook pre-push sẽ cài và cờ husky ("<đường dẫn> 0|1")
hook_target() {
  _ht_dir=$(git -C "$1" rev-parse --git-path hooks) || return 1
  case $_ht_dir in /*|[A-Za-z]:*) ;; *) _ht_dir="$1/$_ht_dir" ;; esac
  if [ "$(basename "$_ht_dir")" = "_" ] && [ -f "$_ht_dir/h" ]; then
    printf '%s 1\n' "$(dirname "$_ht_dir")/pre-push"
  else
    printf '%s 0\n' "$_ht_dir/pre-push"
  fi
}

installed() { [ -f "$1" ] && grep -qF "$mark" "$1"; }

# pure <hook>: file chỉ là hook của kit. Hook đã gộp tay với hook của team có dòng kết của phần kit
# ("rm -f $_wf_tmp") mà phía sau còn nội dung của team: không bao giờ ghi đè cả file, kẻo xoá mất phần của team.
# Bản kit rất cũ không có dòng kết đó vẫn tính là của kit, để update-kit làm mới được.
kit_end='rm -f "$_wf_tmp" 2>/dev/null'
pure() {
  grep -qxF "$kit_end" "$1" || return 0
  [ "$(awk 'NF { l = $0 } END { print l }' "$1")" = "$kit_end" ]
}

# merge_hint <nhà chung> <tên repo>: hai dòng Đại ca điền vào hook đã gộp tay (nhà chung)
merge_hint() {
  if [ -n "$sub_conf" ]; then
    echo "Repo con (UNIT_REPO): gộp lại phần của kit từ bản mới của $src, rồi sửa dòng thành:"
    echo "  _wf_conf_path='$sub_conf'"
    return 0
  fi
  [ -n "$1" ] || return 0
  echo "Nhà chung: trong phần của kit ở hook đó, sửa hai dòng thành:"
  echo "  _wf_home='$1'"
  echo "  _wf_repo='$2'"
}

# current <hook> <nhà chung> <tên repo>: hook của kit đã trỏ đúng nhà chung và tên repo hiện tại chưa
# (nhà chung bị dời hay đổi tên thì hook cũ trỏ chỗ cũ: coi như chưa cài để --check báo và lần cài sau ghi lại)
current() {
  installed "$1" || return 1
  if [ -n "$sub_conf" ]; then grep -qxF "_wf_conf_path='$sub_conf'" "$1"; return; fi
  [ -z "$2" ] && return 0
  grep -qxF "_wf_home='$2'" "$1" && grep -qxF "_wf_repo='$3'" "$1"
}

# up_to_date <hook>: phần của kit cùng phiên bản với workflow/hooks/pre-push hiện tại (dòng "version N")
kit_version() { sed -n 's/^# workflow-multi-agent: version \([0-9][0-9]*\).*/\1/p' "$1" | head -n 1; }
up_to_date() { [ "$(kit_version "$1")" = "$(kit_version "$src")" ]; }

# remerge_hint: phần kit trong hook đã gộp tay là bản cũ (logic chặn mới chưa có): gộp lại
remerge_hint() {
  echo "Phần của kit trong hook gộp tay ở $1 là bản cũ (phiên bản $(kit_version "$1"), kit hiện tại $(kit_version "$src"))."
  echo "Gộp lại: thay phần từ dòng '# workflow-multi-agent: block-push' tới dòng '$kit_end' bằng nội dung mới của $src."
}

# exclude_local <repo> <đường dẫn tuyệt đối trong repo>: cho git bỏ qua file này chỉ trên máy này
exclude_local() {
  _el_ex=$(git -C "$1" rev-parse --git-path info/exclude)
  case $_el_ex in /*|[A-Za-z]:*) ;; *) _el_ex="$1/$_el_ex" ;; esac
  _el_rel=${2#"$1"/}
  mkdir -p "$(dirname "$_el_ex")"
  grep -qxF "/$_el_rel" "$_el_ex" 2>/dev/null || printf '\n# workflow multi-agent: hook chặn push chỉ dùng trên máy này\n/%s\n' "$_el_rel" >> "$_el_ex"
}

# write_hook <đích> <nhà chung> <tên repo>: chép hook, điền đường dẫn nhà chung và tên repo nếu có; khi cài vào
# repo con ở chế độ một repo (biến sub_conf), điền đường dẫn project.conf của repo gốc
sub_conf=""
write_hook() {
  mkdir -p "$(dirname "$1")"
  awk -v home="$2" -v repo="$3" -v conf="$sub_conf" '
    $0 == "_wf_home='\'''\''" && home != "" { print "_wf_home='\''" home "'\''"; next }
    $0 == "_wf_repo='\'''\''" && repo != "" { print "_wf_repo='\''" repo "'\''"; next }
    $0 == "_wf_conf_path='\'''\''" && conf != "" { print "_wf_conf_path='\''" conf "'\''"; next }
    { print }' "$src" > "$1.tmp" && mv -f "$1.tmp" "$1" && chmod +x "$1"
}

# install_repo <repo> <nhà chung hoặc rỗng> <tên repo hoặc rỗng>: mã 0 là đã cài (hoặc đã có, khi --check)
install_repo() {
  _ir_t=$(hook_target "$1") || { echo "$1: không phải repo git."; return 1; }
  _ir_dst=${_ir_t% *}
  _ir_husky=${_ir_t##* }
  if [ "$mode" = check ]; then
    if current "$_ir_dst" "$2" "$3" && up_to_date "$_ir_dst"; then echo "Hook chặn push: đã cài ($_ir_dst)."; return 0; fi
    if current "$_ir_dst" "$2" "$3" && ! pure "$_ir_dst"; then
      remerge_hint "$_ir_dst"
      merge_hint "$2" "$3"
    elif current "$_ir_dst" "$2" "$3"; then
      echo "Hook chặn push ở $1 là bản cũ. Chủ dự án chạy lại: sh workflow/hooks/install.sh"
    elif installed "$_ir_dst" && ! pure "$_ir_dst"; then
      echo "Hook chặn push ở $1 (gộp tay với hook của team) chưa đúng cấu hình của kit."
      merge_hint "$2" "$3"
    elif installed "$_ir_dst"; then
      echo "Hook chặn push ở $1 trỏ nhà chung cũ. Chủ dự án chạy lại: sh workflow/hooks/install.sh"
    else
      echo "Hook chặn push: CHƯA cài ở $1. Chủ dự án chạy: sh workflow/hooks/install.sh"
    fi
    return 1
  fi
  # Hook đã gộp tay: không ghi đè; đúng chỗ thì thôi, sai thì chỉ đúng hai dòng cần sửa
  if installed "$_ir_dst" && ! pure "$_ir_dst"; then
    if current "$_ir_dst" "$2" "$3"; then
      up_to_date "$_ir_dst" && return 0
      remerge_hint "$_ir_dst"
      merge_hint "$2" "$3"
      return 1
    fi
    echo "$1: hook pre-push ($_ir_dst) đã gộp tay với hook của team, không ghi đè."
    merge_hint "$2" "$3"
    return 1
  fi
  if [ "$mode" = refresh ]; then
    installed "$_ir_dst" || return 0
    write_hook "$_ir_dst" "$2" "$3" || { echo "Không làm mới được hook ở $_ir_dst."; return 1; }
    return 0
  fi
  if [ -f "$_ir_dst" ] && ! installed "$_ir_dst"; then
    echo "$1: đã có hook pre-push riêng ($_ir_dst), không ghi đè."
    echo "Gộp tay: chép nội dung của $src (bỏ dòng đầu #!) vào ngay sau dòng #! của hook đó. Phần của team phía sau vẫn chạy như cũ."
    merge_hint "$2" "$3"
    [ "$_ir_husky" = 1 ] && echo "Lưu ý: $_ir_dst của husky thường được commit cho cả team. Đừng commit phần chặn push."
    return 1
  fi
  if [ "$_ir_husky" = 1 ] && git -C "$1" ls-files --error-unmatch "$_ir_dst" >/dev/null 2>&1; then
    echo "$_ir_dst đang được git theo dõi (của team), không chép đè. Gộp tay như trên, và đừng commit."
    return 1
  fi
  write_hook "$_ir_dst" "$2" "$3" || { echo "Không chép được hook vào $_ir_dst."; return 1; }
  # Hook nằm trong cây làm việc (husky, hay core.hooksPath tương đối như .githooks của team): bỏ qua cục bộ,
  # để không hiện thành file lạ và không bao giờ bị commit
  _ir_gd=$(git -C "$1" rev-parse --absolute-git-dir 2>/dev/null)
  case "$_ir_dst" in
    "$_ir_gd"/*) echo "Đã cài hook chặn push: $_ir_dst" ;;
    *)
      exclude_local "$1" "$_ir_dst"
      echo "$1: đã cài hook vào $_ir_dst (trong cây làm việc) và thêm vào .git/info/exclude (không bao giờ bị commit)." ;;
  esac
  return 0
}

[ -f "$src" ] || { echo "Thiếu $src."; exit 1; }

if [ -f "$wf_dir/repos.conf" ]; then
  home=$(dirname "$wf_dir")
  case $home in *\'*) echo "Đường dẫn nhà chung có dấu nháy đơn, không cài được hook: $home"; exit 1 ;; esac
  rc=0
  count=0
  # Đọc trước danh sách repo: vòng lặp chạy git, không để git nuốt stdin của read
  repos=$(awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ { print $1 }' "$wf_dir/repos.conf")
  set -f   # tên repo không được bung thành mẫu file
  for name in $repos; do
    count=$((count + 1))
    case $name in
      /*|..|../*|*/..|*/../*|*[*?[]*) echo "$name: tên repo không hợp lệ trong repos.conf (không tuyệt đối, không .., không ký tự mẫu)."; rc=1; continue ;;
    esac
    if [ ! -d "$home/$name" ]; then echo "$name: không có thư mục $home/$name."; rc=1; continue; fi
    install_repo "$home/$name" "$home" "$name" || rc=1
  done
  set +f
  [ "$count" -gt 0 ] || { echo "workflow/repos.conf chưa có repo nào."; exit 1; }
  if [ "$mode" = install ] && [ "$rc" = 0 ]; then
    echo "Từ giờ MỌI git push ở $count repo đều bị chặn, kể cả của AI agent và Master. Đại ca tự push ở terminal của mình:"
    echo "  OWNER_PUSH=1 git -C <repo> push -u origin <nhánh>"
    echo "Repo có DELIVERY=mr trong repos.conf: ngay cả với OWNER_PUSH=1 cũng không push thẳng được lên nhánh chính."
  fi
  exit "$rc"
fi

root=$(git -C "$wf_dir" rev-parse --show-toplevel 2>/dev/null) || { echo "Không phải repo git. Chạy git init trước."; exit 1; }
rc=0
install_repo "$root" "" "" || rc=1
# Một repo mà file unit trỏ repo con (UNIT_REPO, bố cục kiểu bản thử trước nhà chung): repo con cũng phải có hook,
# vì worktree của agent tạo trong repo con. Nên chuyển sang nhà chung (workflow/repos.conf).
for unit_file in "$wf_dir"/stack/*.sh; do
  [ -f "$unit_file" ] || continue
  case "$(basename "$unit_file")" in _*) continue ;; esac
  sub=$(sed -n 's/^UNIT_REPO=//p' "$unit_file" | tail -n 1 | sed 's/[[:space:]]#.*$//' | tr -d "\"' \r")
  case "$sub" in ''|.|/*|..|../*|*/..|*/../*) continue ;; esac
  [ -d "$root/$sub" ] || continue
  case " ${seen_subs:-} " in *" $sub "*) continue ;; esac
  seen_subs="${seen_subs:-} $sub"
  case "$wf_dir" in *\'*) echo "Đường dẫn có dấu nháy đơn, không cài được hook vào $root/$sub"; rc=1; continue ;; esac
  # Hook của repo con đọc BASE_BRANCH, DELIVERY của repo gốc (lớp chặn nhánh chính khi DELIVERY=mr)
  sub_conf="$wf_dir/project.conf"
  install_repo "$root/$sub" "" "" || rc=1
  sub_conf=""
done
[ "$rc" = 0 ] || exit 1
[ "$mode" = install ] || exit 0
base=$(sed -n 's/^BASE_BRANCH=//p' "$wf_dir/project.conf" 2>/dev/null | tail -n 1 | tr -d '" ')
delivery=$(sed -n 's/^DELIVERY=//p' "$wf_dir/project.conf" 2>/dev/null | tail -n 1 | tr -d '" ')
echo "Từ giờ MỌI git push đều bị chặn, kể cả của AI agent và Master. Đại ca tự push ở terminal của mình:"
echo "  OWNER_PUSH=1 git push -u origin <nhánh>"
if [ "$delivery" = mr ] && [ -n "$base" ]; then
  echo "DELIVERY=mr: ngay cả với OWNER_PUSH=1, không ai push thẳng được lên $base; push nhánh tính năng rồi mở MR/PR."
fi
