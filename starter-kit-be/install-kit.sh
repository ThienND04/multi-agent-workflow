#!/usr/bin/env sh
# install-kit.sh: cài đặt hoặc cập nhật kit vào một dự án git.
#
# Dùng (chạy từ thư mục kit):
#   sh install-kit.sh <thư mục dự án>              cài mới kit; workflow/ có thể commit cùng dự án
#   sh install-kit.sh <thư mục dự án> --local      cài mới kit và ẩn khỏi git (dự án của team)
#   sh install-kit.sh <thư mục dự án> --update     cập nhật các file core của kit vào dự án đã cài
#   sh install-kit.sh <thư mục dự án> --update --dry-run   xem trước những gì sẽ được cập nhật
#   sh install-kit.sh <thư mục cha> --home [--repo <tên>]...   cài NHÀ CHUNG cho nhiều repo con (không cần git):
#        tạo workflow/repos.conf liệt kê các repo con tìm thấy; repo nêu bằng --repo được bật sẵn, còn lại để
#        dạng chú thích cho Đại ca bỏ dấu # khi cần. --update tự nhận ra nhà chung (có workflow/repos.conf).
#
# Chế độ --update ghi đè file core của kit (agent.js, agent.sh, watch.sh, monitor.js, run.sh, suite.mjs, learn.js, metrics.js, preflight.js, transition.js, notify.sh, .env.example,
# suites/README.md, suites/_example/*, roles/*, hooks/* (gồm hàng rào lệnh guard.cjs), stack/README.md, stack/examples/*, .claude/agents/*, skills/mr7-review/*,
# AGENTS.md), gộp thêm rule mới và hook PreToolUse của kit vào .claude/settings.json (không xoá rule hay hook riêng của
# dự án), và GIỮ NGUYÊN toàn bộ cấu hình/dữ liệu dự án (project.conf, agents.txt, OWNER-RULES.md, DECISIONS.md,
# stack/<unit>.*, F-*, .run/, logs/, .env).

set -u
KIT=$(cd "$(dirname "$0")" && pwd)
TARGET=""
LOCAL=0
UPDATE=0
DRY_RUN=0
HOME_INSTALL=0
HOME_REPOS=""
usage_msg="Dùng: sh install-kit.sh <thư mục dự án> [--local] [--update] [--dry-run] | sh install-kit.sh <thư mục cha> --home [--repo <tên>]..."

fail() { echo "install-kit: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --local)
      [ "$LOCAL" = 0 ] || fail "trùng cờ --local. $usage_msg"
      LOCAL=1
      ;;
    --update)
      [ "$UPDATE" = 0 ] || fail "trùng cờ --update. $usage_msg"
      UPDATE=1
      ;;
    --dry-run)
      [ "$DRY_RUN" = 0 ] || fail "trùng cờ --dry-run. $usage_msg"
      DRY_RUN=1
      ;;
    --home)
      [ "$HOME_INSTALL" = 0 ] || fail "trùng cờ --home. $usage_msg"
      HOME_INSTALL=1
      ;;
    --repo)
      [ $# -ge 2 ] || fail "--repo thiếu tên repo. $usage_msg"
      # Bỏ dấu / cuối (tab tự điền tên thư mục); repos.conf chỉ nhận thư mục con trực tiếp của nhà chung
      want=$2
      while [ "${want%/}" != "$want" ]; do want=${want%/}; done
      case "$want" in ''|-*|*/*|*..*|*' '*|*[*?[]*) fail "tên repo không hợp lệ: $2 (chỉ tên thư mục con trực tiếp)" ;; esac
      HOME_REPOS="$HOME_REPOS $want"
      shift
      ;;
    -*)
      fail "tham số không hợp lệ: $1. $usage_msg"
      ;;
    *)
      [ -z "$TARGET" ] || fail "dư tham số: $1. $usage_msg"
      TARGET="$1"
      ;;
  esac
  shift
done

[ -n "$TARGET" ] || fail "thiếu thư mục dự án. $usage_msg"
[ -d "$TARGET" ] || fail "không có thư mục $TARGET"
[ "$DRY_RUN" = 0 ] || [ "$UPDATE" = 1 ] || fail "--dry-run chỉ dùng cùng --update. $usage_msg"

# Đường dẫn thật (bỏ symlink, ví dụ /tmp của macOS là /private/tmp): git trả đường dẫn thật, so mới khớp
TARGET=$(cd "$TARGET" && pwd -P)
[ "$(cd "$KIT" && pwd -P)" != "$TARGET" ] || fail "thư mục dự án trùng thư mục kit"
[ "$HOME_INSTALL" = 0 ] || [ "$UPDATE" = 0 ] || fail "--home chỉ dùng khi cài mới; --update tự nhận ra nhà chung"
[ "$HOME_INSTALL" = 0 ] || [ "$LOCAL" = 0 ] || fail "--home không đi cùng --local (nhà chung vốn nằm ngoài các repo)"
[ -z "$HOME_REPOS" ] || [ "$HOME_INSTALL" = 1 ] || fail "--repo chỉ dùng cùng --home"
# Kiểm --repo trước khi chép gì, để gõ sai tên không để lại một nhà chung cài dở (không cài lại được)
for want in $HOME_REPOS; do
  top=$(git -C "$TARGET/$want" rev-parse --show-toplevel 2>/dev/null) && top=$(cd "$top" && pwd -P) &&
    [ "$top" = "$(cd "$TARGET/$want" && pwd -P)" ] || fail "--repo $want: $TARGET/$want không phải thư mục gốc của một repo git"
done

# Nhà chung: cài mới bằng --home, hoặc cập nhật một nơi đã có workflow/repos.conf. Không cần là repo git.
IS_HOME=$HOME_INSTALL
[ "$UPDATE" = 1 ] && [ -f "$TARGET/workflow/repos.conf" ] && IS_HOME=1

exclude=""
if [ "$IS_HOME" = 0 ]; then
  ROOT=$(git -C "$TARGET" rev-parse --show-toplevel 2>/dev/null) || fail "$TARGET không phải repo git (chạy git init trước, hoặc dùng --home cho nhà chung nhiều repo)"
  [ "$ROOT" = "$TARGET" ] || fail "hãy trỏ vào thư mục gốc repo: $ROOT"
  exclude=$(git -C "$TARGET" rev-parse --git-path info/exclude)
  case "$exclude" in /*) ;; *) exclude="$TARGET/$exclude" ;; esac
fi

# home_repos: tên các repo đang bật trong repos.conf của nhà chung
home_repos() { awk '{ sub(/\r$/, "") } $0 !~ /^[[:space:]]*(#|$)/ { print $1 }' "$TARGET/workflow/repos.conf" 2>/dev/null; }

# exclude_in_repo <repo>: file máy cục bộ mà agent sinh trong worktree của repo con (slot, báo cáo review)
# không bao giờ được commit; ghi vào .git/info/exclude của repo đó (không đụng .gitignore của team).
exclude_in_repo() {
  _eir_ex=$(git -C "$1" rev-parse --git-path info/exclude 2>/dev/null) || return 0
  case "$_eir_ex" in /*) ;; *) _eir_ex="$1/$_eir_ex" ;; esac
  mkdir -p "$(dirname "$_eir_ex")"
  append_excludes "$_eir_ex" '# multi-agent workflow (nhà chung)' '.mr-review/' '.slot.*.env'
}

# append_excludes <file> <header> <entry...>: thêm từng dòng chưa có (không lặp tiêu đề hay dòng cũ)
append_excludes() {
  excl_file="$1"
  excl_header="$2"
  shift 2
  need_header=0
  for entry in "$@"; do
    if ! grep -qxF "$entry" "$excl_file" 2>/dev/null; then
      need_header=1
      break
    fi
  done
  [ "$need_header" = 1 ] || return 0
  if [ -s "$excl_file" ] && [ "$(tail -c 1 "$excl_file" 2>/dev/null | wc -l)" -eq 0 ]; then
    printf '\n' >> "$excl_file"
  fi
  if ! grep -qxF "$excl_header" "$excl_file" 2>/dev/null; then
    [ -s "$excl_file" ] && printf '\n' >> "$excl_file"
    printf '%s\n' "$excl_header" >> "$excl_file"
  fi
  for entry in "$@"; do
    grep -qxF "$entry" "$excl_file" 2>/dev/null || printf '%s\n' "$entry" >> "$excl_file"
  done
}

# copy_core <rel>: ghi đè 1 file core từ kit sang dự án đích (chỉ ghi khi khác nội dung).
copy_core() {
  src="$KIT/$1"
  dst="${2:-$TARGET/$1}"
  [ -f "$src" ] || return 0
  if [ -f "$dst" ] && cmp -s "$src" "$dst"; then
    return 0
  fi
  if [ -f "$dst" ]; then label="cập nhật"; else label="thêm mới"; fi
  if [ "$DRY_RUN" = 1 ]; then
    echo "[$label] ${dst#"$TARGET/"}"
    return 0
  fi
  mkdir -p "$(dirname "$dst")" || fail "không tạo được thư mục cho $dst"
  cp "$src" "$dst" || fail "không chép được $1"
  [ -x "$src" ] && chmod +x "$dst" 2>/dev/null || true
  echo "đã $label ${dst#"$TARGET/"}"
}

# copy_core_dir <rel_dir>: đồng bộ toàn bộ file trong thư mục core của kit sang dự án đích.
copy_core_dir() {
  src_dir="$KIT/$1"
  [ -d "$src_dir" ] || return 0
  for item in "$src_dir"/*; do
    [ -e "$item" ] || continue
    rel="${item#"$KIT/"}"
    if [ -d "$item" ]; then
      copy_core_dir "$rel"
    elif [ -f "$item" ]; then
      copy_core "$rel"
    fi
  done
}

# print_kit_changes: in các mục của KIT-CHANGES.md (tiêu đề "## <phiên bản> …", mới nhất trước) có phiên bản lớn hơn
# bản ghi ở <dự án>/workflow/.kit-version (chưa có file thì in hết). Phiên bản dạng YYYY.MM.DD.NN nên so chuỗi là đúng.
print_kit_changes() {
  changes="$KIT/KIT-CHANGES.md"
  [ -f "$changes" ] || return 0
  installed=$(sed -n 1p "$TARGET/workflow/.kit-version" 2>/dev/null | tr -d '\r ')
  newest=$(sed -n 1p "$KIT/workflow/.kit-version" 2>/dev/null | tr -d '\r ')
  [ "$installed" != "$newest" ] || return 0
  echo
  echo "=== Thay đổi của kit từ bản ${installed:-chưa ghi} tới ${newest:-?}: làm phần \"Việc cho dự án\" của từng mục ==="
  awk -v inst="$installed" '/^## / { show = (inst == "" || $2 > inst) } show' "$changes"
  echo "=== hết thay đổi của kit ==="
  echo
}

# merge_claude_settings: thêm các rule allow/deny mới và hook PreToolUse của kit vào .claude/settings.json mà không xoá
# rule hay hook riêng của dự án.
merge_claude_settings() {
  src="$KIT/.claude/settings.json"
  dst="$TARGET/.claude/settings.json"
  [ -f "$src" ] || return 0
  if [ ! -f "$dst" ]; then
    copy_core ".claude/settings.json"
    return 0
  fi
  if cmp -s "$src" "$dst"; then
    return 0
  fi
  if ! command -v node >/dev/null 2>&1; then
    echo "giữ nguyên .claude/settings.json (thiếu node để tự gộp; đối chiếu thêm từ $src)"
    return 0
  fi
  res=$(node -e '
    const fs = require("fs");
    const src = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const dst = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    const dry = process.argv[3] === "1";
    dst.permissions = dst.permissions || {};
    let added = 0;
    for (const key of ["allow", "deny"]) {
      const sArr = Array.isArray(src.permissions && src.permissions[key]) ? src.permissions[key] : [];
      const dArr = Array.isArray(dst.permissions[key]) ? dst.permissions[key] : [];
      const set = new Set(dArr);
      for (const item of sArr) {
        if (!set.has(item)) { dArr.push(item); set.add(item); added++; }
      }
      if (dArr.length) dst.permissions[key] = dArr;
    }
    // Rule allow cũ mà kit nay đã chuyển sang deny (ví dụ Bash(git push:*)) thì gỡ khỏi allow cho khỏi mâu thuẫn.
    const denySet = new Set(Array.isArray(src.permissions && src.permissions.deny) ? src.permissions.deny : []);
    if (Array.isArray(dst.permissions.allow)) {
      const kept = dst.permissions.allow.filter(x => !denySet.has(x));
      added += dst.permissions.allow.length - kept.length;
      dst.permissions.allow = kept;
    }
    // Hook PreToolUse của kit (hàng rào lệnh workflow/hooks/guard.cjs): thêm mục của kit khi chưa mục nào của dự án có
    // cùng lệnh (team gộp tay vào mục khác cũng tính), giữ nguyên mọi hook khác của team. Khối hooks hỏng (không phải
    // object, PreToolUse không phải mảng) thì để nguyên cho người gộp tay.
    const commandsOf = entry => (entry && Array.isArray(entry.hooks) ? entry.hooks : []).map(h => h && h.command).filter(Boolean);
    const kitPre = src.hooks && Array.isArray(src.hooks.PreToolUse) ? src.hooks.PreToolUse : [];
    const hooksOk = dst.hooks === undefined || (dst.hooks !== null && typeof dst.hooks === "object" && !Array.isArray(dst.hooks));
    if (hooksOk && (!dst.hooks || dst.hooks.PreToolUse === undefined || Array.isArray(dst.hooks.PreToolUse))) {
      const have = new Set(((dst.hooks && dst.hooks.PreToolUse) || []).flatMap(commandsOf));
      for (const entry of kitPre) {
        const cmds = commandsOf(entry);
        if (!cmds.length || cmds.some(c => have.has(c))) continue;
        dst.hooks = dst.hooks || {};
        dst.hooks.PreToolUse = dst.hooks.PreToolUse || [];
        dst.hooks.PreToolUse.push(entry);
        cmds.forEach(c => have.add(c));
        added++;
      }
    }
    // sandbox.excludedCommands của kit (agent.sh, watch.sh phải chạy ngoài sandbox để worker nền không bị giết): thêm
    // mục còn thiếu, không đụng các khoá sandbox khác của dự án. Khối sandbox hỏng (không phải object) thì để nguyên.
    const kitExcluded = src.sandbox && Array.isArray(src.sandbox.excludedCommands) ? src.sandbox.excludedCommands : [];
    const sandboxOk = dst.sandbox === undefined || (dst.sandbox !== null && typeof dst.sandbox === "object" && !Array.isArray(dst.sandbox));
    if (sandboxOk && kitExcluded.length && (!dst.sandbox || dst.sandbox.excludedCommands === undefined || Array.isArray(dst.sandbox.excludedCommands))) {
      const excluded = (dst.sandbox && dst.sandbox.excludedCommands) || [];
      const haveExcluded = new Set(excluded);
      for (const item of kitExcluded) {
        if (haveExcluded.has(item)) continue;
        excluded.push(item);
        haveExcluded.add(item);
        added++;
        dst.sandbox = dst.sandbox || {};
        dst.sandbox.excludedCommands = excluded;
      }
    }
    if (added > 0 && !dry) {
      fs.writeFileSync(process.argv[2], JSON.stringify(dst, null, 2) + "\n", "utf8");
    }
    console.log(added);
  ' "$src" "$dst" "$DRY_RUN" 2>/dev/null) || {
    echo "giữ nguyên .claude/settings.json (không parse được JSON; gộp tay từ $src)"
    return 0
  }
  if [ "${res:-0}" -gt 0 ]; then
    if [ "$DRY_RUN" = 1 ]; then
      echo "[gộp +$res rule/hook] .claude/settings.json"
    else
      echo "đã gộp thêm $res rule/hook mới vào .claude/settings.json"
    fi
  fi
}

# ---------- Chế độ --update ----------
if [ "$UPDATE" = 1 ]; then
  [ -d "$TARGET/workflow" ] || fail "$TARGET chưa có thư mục workflow/. Hãy chạy cài mới (bỏ --update)."
  [ "$DRY_RUN" = 1 ] && echo "=== XEM TRƯỚC CẬP NHẬT (--dry-run): $TARGET ==="

  # 1. File core trong workflow/
  for f in workflow/agent.js workflow/agent.sh workflow/watch.sh workflow/monitor.js workflow/run.sh workflow/notify.sh workflow/telegram.js workflow/suite.mjs workflow/learn.js workflow/metrics.js workflow/preflight.js workflow/transition.js workflow/.gitignore workflow/.env.example workflow/repos.conf.example workflow/streams/README.md workflow/stack/README.md workflow/suites/README.md; do
    copy_core "$f"
  done
  copy_core_dir "workflow/suites/_example"
  copy_core_dir "workflow/roles"
  copy_core_dir "workflow/monitor-ui"
  copy_core_dir "workflow/hooks"
  copy_core_dir "workflow/stack/examples"
  if [ ! -f "$TARGET/workflow/stack/_slots.sh" ]; then
    copy_core "workflow/stack/_slots.sh"
  fi

  # 2. Subagent và skill của Claude Code + Antigravity
  for f in .claude/agents/coder.md .claude/agents/coder-pro.md .claude/agents/tester.md .claude/agents/reviewer.md; do
    copy_core "$f"
  done
  copy_core_dir ".claude/skills/mr7-review"
  copy_core_dir ".agents/skills/mr7-review"
  merge_claude_settings

  # 3. Tài liệu gốc AGENTS.md (hoặc AGENTS-WORKFLOW.md nếu dự án giữ AGENTS.md riêng)
  if [ -f "$TARGET/AGENTS-WORKFLOW.md" ]; then
    copy_core "AGENTS.md" "$TARGET/AGENTS-WORKFLOW.md"
  else
    copy_core "AGENTS.md"
  fi

  for f in CLAUDE.md GEMINI.md; do
    if [ ! -e "$TARGET/$f" ]; then
      copy_core "$f"
    elif ! cmp -s "$KIT/$f" "$TARGET/$f"; then
      echo "giữ nguyên $f (có thể đối chiếu điểm mới từ $KIT/$f nếu cần)"
    fi
  done

  # Thay đổi của kit từ bản đã cài tới nay, kèm "Việc cho dự án" của từng mục; rồi ghi bản mới vào workflow/.kit-version
  print_kit_changes
  copy_core "workflow/.kit-version"
  # DECISIONS.md còn khuôn cũ (luật chung kiểm thật, slot, review nằm trong đó): để bản mới cạnh đó cho Master tách,
  # không ghi đè vì có dữ liệu của dự án (watch.sh --lint nhắc tới khi xoá file này)
  if [ -f "$TARGET/workflow/DECISIONS.md" ] && grep -q 'Nguồn duy nhất; file vai chỉ trỏ về đây' "$TARGET/workflow/DECISIONS.md"; then
    copy_core "workflow/DECISIONS.md" "$TARGET/workflow/DECISIONS.kit-new.md"
    echo "DECISIONS.md của dự án còn khuôn cũ: Master tách luật chung ra theo workflow/DECISIONS.kit-new.md (xem mục \"Cập nhật kit\" trong workflow/roles/master.md)"
  fi

  echo "giữ nguyên cấu hình/dữ liệu dự án: workflow/project.conf, agents.txt, OWNER-RULES.md, DECISIONS.md, stack/<unit>.*, repos.conf, streams/*.conf, F-*, .run/, logs/, .env"

  # 4. Nhà chung: exclude và hook theo từng repo con, không đụng git của thư mục nhà (nếu có)
  if [ "$IS_HOME" = 1 ] && [ "$DRY_RUN" = 0 ]; then
    for name in $(home_repos); do
      [ -d "$TARGET/$name" ] && exclude_in_repo "$TARGET/$name"
    done
    # Làm mới từng repo đã có hook (một repo thiếu hook không làm các repo khác giữ bản cũ), rồi nhắc phần còn thiếu
    ( cd "$TARGET" && sh workflow/hooks/install.sh --refresh ) >/dev/null || echo "cảnh báo: có repo không làm mới được hook; chạy tay: sh workflow/hooks/install.sh"
    if ( cd "$TARGET" && sh workflow/hooks/install.sh --check ) >/dev/null 2>&1; then
      echo "đã làm mới hook chặn push ở mọi repo trong repos.conf"
    else
      echo "nhắc: còn repo chưa có hook chặn push (hay hook trỏ nhà chung cũ), Đại ca chạy: sh workflow/hooks/install.sh (trong $TARGET)"
    fi
  fi
  if [ "$IS_HOME" = 1 ]; then
    echo
    if [ "$DRY_RUN" = 1 ]; then echo "Xong xem trước. Chạy lại không có --dry-run để áp dụng cập nhật."; else echo "Cập nhật nhà chung hoàn tất. watch.sh/monitor.js đang chạy sẽ tự nạp bản mới."; fi
    exit 0
  fi

  # 4. Đồng bộ exclude & git hook nếu không phải --dry-run
  in_git=$(sed -n 's/^WORKFLOW_IN_GIT=//p' "$TARGET/workflow/project.conf" 2>/dev/null | tail -n 1 | tr -d '\r" ')
  [ "$LOCAL" = 1 ] && in_git="no"
  if [ "$DRY_RUN" = 0 ]; then
    mkdir -p "$(dirname "$exclude")"
    if [ "$in_git" = "no" ]; then
      dot_agents_excl='/.agents/skills/mr7-review/'
      grep -qxF '/.agents/' "$exclude" 2>/dev/null && dot_agents_excl='/.agents/'
      set -- '/workflow/' '/AGENTS-WORKFLOW.md' '/CLAUDE.md' '/GEMINI.md' '/.claude/' '/.worktrees/' '.mr-review/' '.slot.*.env' "$dot_agents_excl"
      [ -f "$TARGET/AGENTS-WORKFLOW.md" ] || set -- "$@" '/AGENTS.md'
      append_excludes "$exclude" '# multi-agent workflow: chỉ trên máy này' "$@"
    else
      append_excludes "$exclude" '# multi-agent workflow' '/.worktrees/' '.mr-review/' '.slot.*.env'
    fi

    # Nếu trước đó dự án đã cài git hook của workflow thì làm mới hook luôn.
    hook_path=$(git -C "$TARGET" config --get core.hooksPath 2>/dev/null || true)
    # install.sh làm việc theo thư mục hiện tại nên chạy trong $TARGET. --refresh làm mới mọi hook của kit đã cài
    # (kể cả bản cũ, kể cả repo con của UNIT_REPO), không cài vào chỗ chưa có, không đụng hook gộp tay.
    if [ "$hook_path" = "workflow/hooks" ]; then
      ( cd "$TARGET" && sh workflow/hooks/install.sh ) || echo "cảnh báo: không tự cài lại được hook; chạy tay: sh workflow/hooks/install.sh"
    else
      ( cd "$TARGET" && sh workflow/hooks/install.sh --refresh ) >/dev/null || echo "cảnh báo: có hook không làm mới được; chạy tay: sh workflow/hooks/install.sh"
    fi
    ( cd "$TARGET" && sh workflow/hooks/install.sh --check ) >/dev/null 2>&1 ||
      echo "nhắc: hook chặn push chưa cài đủ hay cần gộp lại, Đại ca xem: sh workflow/hooks/install.sh --check"
  fi

  echo
  if [ "$DRY_RUN" = 1 ]; then
    echo "Xong xem trước. Chạy lại không có --dry-run để áp dụng cập nhật."
  else
    echo "Cập nhật hoàn tất. Nếu watch.sh/monitor.js đang chạy, chúng sẽ tự nạp bản mới."
  fi
  exit 0
fi

# ---------- Chế độ cài mới ----------
[ ! -e "$TARGET/workflow" ] || fail "$TARGET/workflow đã có. Dùng --update để cập nhật, hoặc xoá tay trước khi cài lại"

# copy_if_absent <đường dẫn tương đối>: chép file hay thư mục nếu dự án chưa có
copy_if_absent() {
  if [ -e "$TARGET/$1" ]; then
    echo "bỏ qua $1 (dự án đã có, gộp tay)"
  else
    cp -R "$KIT/$1" "$TARGET/$1" || fail "không chép được $1"
    echo "đã chép $1"
  fi
}

cp -R "$KIT/workflow" "$TARGET/workflow" || fail "không chép được workflow/"
echo "đã chép workflow/"

# .claude/: dự án đã có thì chỉ thêm phần chưa có, không đụng settings.json
if [ -d "$TARGET/.claude" ]; then
  mkdir -p "$TARGET/.claude/agents" "$TARGET/.claude/skills"
  for d in agents/coder.md agents/coder-pro.md agents/tester.md agents/reviewer.md skills/mr7-review; do
    if [ -e "$TARGET/.claude/$d" ]; then echo "bỏ qua .claude/$d (đã có)"; else cp -R "$KIT/.claude/$d" "$TARGET/.claude/$d" && echo "đã chép .claude/$d"; fi
  done
  if [ -e "$TARGET/.claude/settings.json" ]; then
    echo "bỏ qua .claude/settings.json (đã có): gộp tay allow, deny và khối hooks (hàng rào lệnh workflow/hooks/guard.cjs) từ $KIT/.claude/settings.json (hoặc chạy --update; team giữ settings.json thì gộp vào .claude/settings.local.json)"
  else
    cp "$KIT/.claude/settings.json" "$TARGET/.claude/settings.json" && echo "đã chép .claude/settings.json"
  fi
else
  cp -R "$KIT/.claude" "$TARGET/.claude" || fail "không chép được .claude/"
  echo "đã chép .claude/"
fi

# .agents/skills/mr7-review/: hỗ trợ Antigravity; không ghi đè .agents/ hoặc skill đã có của dự án
had_dot_agents=0
[ -e "$TARGET/.agents" ] && had_dot_agents=1
if [ -e "$TARGET/.agents/skills/mr7-review" ]; then
  echo "bỏ qua .agents/skills/mr7-review (đã có)"
else
  mkdir -p "$TARGET/.agents/skills" || fail "không tạo được .agents/skills/"
  cp -R "$KIT/.agents/skills/mr7-review" "$TARGET/.agents/skills/mr7-review" || fail "không chép được .agents/skills/mr7-review/"
  echo "đã chép .agents/skills/mr7-review/"
fi

# Dự án của team (--local) và nhà chung: không chép .gitattributes vì file workflow không lên git của dự án
if [ "$LOCAL" = 1 ] || [ "$IS_HOME" = 1 ]; then files="AGENTS.md CLAUDE.md GEMINI.md"; else files="AGENTS.md CLAUDE.md GEMINI.md .gitattributes"; fi
had_agents=0
[ -e "$TARGET/AGENTS.md" ] && had_agents=1
for f in $files; do copy_if_absent "$f"; done

# Dự án đã có AGENTS.md riêng: kit vào AGENTS-WORKFLOW.md để CLAUDE.md, GEMINI.md của kit nạp đúng luật của kit
if [ "$had_agents" = 1 ]; then
  cp "$KIT/AGENTS.md" "$TARGET/AGENTS-WORKFLOW.md" || fail "không chép được AGENTS-WORKFLOW.md"
  for f in CLAUDE.md GEMINI.md; do
    # chỉ sửa bản vừa chép từ kit (dòng bắt đầu bằng @), không đụng file dự án đã có
    if grep -q '^@\(\./\)\{0,1\}AGENTS.md$' "$TARGET/$f" 2>/dev/null && cmp -s "$KIT/$f" "$TARGET/$f"; then
      awk '/^@(\.\/)?AGENTS\.md$/ { sub(/AGENTS\.md/, "AGENTS-WORKFLOW.md") } { print }' "$TARGET/$f" > "$TARGET/$f.tmp" && mv "$TARGET/$f.tmp" "$TARGET/$f"
    fi
  done
  echo "đã chép AGENTS.md của kit thành AGENTS-WORKFLOW.md. Thêm vào cuối AGENTS.md của dự án dòng: Đọc và làm theo AGENTS-WORKFLOW.md."
fi

# base_branch_of <repo>: nhánh chính đoán từ origin/HEAD, rồi develop, rồi nhánh hiện tại
base_branch_of() {
  _bb=$(git -C "$1" symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null)
  if [ -n "$_bb" ]; then echo "${_bb#origin/}"; return; fi
  if git -C "$1" show-ref --verify --quiet refs/heads/develop; then echo develop; return; fi
  _bb=$(git -C "$1" symbolic-ref --short HEAD 2>/dev/null)
  echo "${_bb:-main}"
}

# write_repos_conf: liệt kê repo con (thư mục con có .git); repo nêu bằng --repo thì bật, còn lại để dạng chú thích
write_repos_conf() {
  conf="$TARGET/workflow/repos.conf"
  for want in $HOME_REPOS; do
    git -C "$TARGET/$want" rev-parse --git-dir >/dev/null 2>&1 || fail "--repo $want: $TARGET/$want không phải repo git"
  done
  {
    echo "# Repo của nhà chung. Đại ca điền; agent chỉ đọc. Có file này là chế độ nhà chung (README.md của kit)."
    echo "# Mỗi dòng một repo, các cột cách nhau bằng khoảng trắng:"
    echo "#   tên (= thư mục con)   nhánh chính (đích MR, thước đo review)   giao hàng (merge | mr)   tiền tố nhánh"
    echo "# Bỏ dấu # đầu dòng để bật một repo; thêm repo sau này thì chạy lại: sh workflow/hooks/install.sh"
    echo
    for d in "$TARGET"/*/; do
      name=$(basename "$d")
      [ -e "$d/.git" ] || continue
      case "$name" in *' '*) echo "bỏ qua $name (tên có khoảng trắng)" >&2; continue ;; esac
      line=$(printf '%-28s %-14s %-6s %s' "$name" "$(base_branch_of "$d")" mr feature/)
      case " $HOME_REPOS " in *" $name "*) echo "$line" ;; *) echo "# $line" ;; esac
    done
  } > "$conf"
  echo "đã tạo workflow/repos.conf ($(home_repos | wc -l | tr -d ' ') repo bật)"
}

if [ "$IS_HOME" = 1 ]; then
  write_repos_conf
  mkdir -p "$TARGET/workflow/streams"
  for name in $(home_repos); do exclude_in_repo "$TARGET/$name"; done
  # Thư mục nhà là repo git (tuỳ chọn, để giữ lịch sử SPEC) thì bỏ qua worktree và file chạy
  home_ex=$(git -C "$TARGET" rev-parse --git-path info/exclude 2>/dev/null) && {
    case "$home_ex" in /*) ;; *) home_ex="$TARGET/$home_ex" ;; esac
    [ "$(git -C "$TARGET" rev-parse --show-toplevel 2>/dev/null)" = "$TARGET" ] &&
      append_excludes "$home_ex" '# multi-agent workflow (nhà chung)' '/.worktrees/' '.mr-review/'
  }
  echo
  echo "Xong nhà chung. Bước tiếp theo (chi tiết: README.md của kit, mục Nhà chung nhiều repo):"
  echo "  1. Sửa workflow/repos.conf: bật repo cần dùng, kiểm nhánh chính và cách giao (merge | mr) của từng repo."
  echo "  2. Đại ca chạy: sh workflow/hooks/install.sh (cài hook chặn push vào từng repo đã bật)."
  echo "  3. Mở claude TRONG $TARGET, nói với Master: \"Bạn là master-01. Làm phần lần đầu theo workflow/roles/master-first-run.md\"."
  echo "  4. Chat qua Telegram (tuỳ chọn): cp workflow/.env.example workflow/.env, điền token, chat ID, giữ TELEGRAM_CHAT=1, chạy sh workflow/watch.sh."
  exit 0
fi

# set_conf <khoá> <giá trị>: sửa một dòng KHOÁ=giá trị trong project.conf (awk + mv, chạy được trên Linux, macOS, Git Bash)
set_conf() {
  conf="$TARGET/workflow/project.conf"
  awk -v k="$1" -v v="$2" 'index($0, k "=") == 1 { print k "=" v; next } { print }' "$conf" > "$conf.tmp" && mv "$conf.tmp" "$conf"
}

branch=$(git -C "$TARGET" symbolic-ref --short HEAD 2>/dev/null)
if [ -n "$branch" ]; then
  set_conf BASE_BRANCH "$branch"
  case "$branch" in
    main|master|develop|trunk) echo "BASE_BRANCH=$branch (nhánh hiện tại)" ;;
    *) echo "BASE_BRANCH=$branch (nhánh hiện tại) có vẻ là nhánh tính năng: đặt BASE_BRANCH là nhánh đích của MR (ví dụ develop) và WORK_BRANCH=$branch trong workflow/project.conf" ;;
  esac
fi

mkdir -p "$(dirname "$exclude")"

if [ "$LOCAL" = 1 ]; then
  set_conf WORKFLOW_IN_GIT no
  dot_agents_excl='/.agents/'
  [ "$had_dot_agents" = 1 ] && dot_agents_excl='/.agents/skills/mr7-review/'
  set -- '/workflow/' '/AGENTS-WORKFLOW.md' '/CLAUDE.md' '/GEMINI.md' '/.claude/' '/.worktrees/' '.mr-review/' '.slot.*.env'
  [ "$had_agents" = 1 ] || set -- "$@" '/AGENTS.md'
  set -- "$@" "$dot_agents_excl"
  append_excludes "$exclude" '# multi-agent workflow: chỉ trên máy này' "$@"
  echo "đã ẩn kit khỏi git qua $exclude, WORKFLOW_IN_GIT=no"
else
  # Kit kèm theo vẫn cần bỏ qua worktree và báo cáo review, vì chúng không bao giờ được commit
  append_excludes "$exclude" '# multi-agent workflow' '/.worktrees/' '.mr-review/' '.slot.*.env'
fi

echo
echo "Xong. Bước tiếp theo (chi tiết: README.md của kit):"
echo "  1. Sửa workflow/project.conf (DELIVERY) và workflow/OWNER-RULES.md nếu cần."
echo "  2. Mở claude hoặc agy TRONG $TARGET, dán lời nhắn lần đầu cho Master (README.md, mục Chép vào dự án, bước 4)."
echo "  3. Cài thư viện của dự án TRƯỚC, rồi mới: sh workflow/hooks/install.sh"
