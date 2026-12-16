#!/usr/bin/env bash
# Check every skill folder (skills/<name>/SKILL.md).
#
# 1. Shape: front matter with `name` and `description`, then at least 3 lines
#    of steps, none of them starting with a TODO/TBD/FIXME/placeholder marker.
#    This is the same rule the agentbrew revamp check (X02, X03) applies.
# 2. gh commands: every `gh issue <verb> ...` the skills tell an agent to run
#    (a line that starts with it, or an inline `code` span) uses a verb and
#    flags that the installed gh accepts. Needs gh on PATH; CI fails without it,
#    a local run warns and skips this part.
#
# Usage: bash scripts/check-skills.sh [skills-dir]
# Runs under macOS /bin/bash 3.2.
set -u

dir="${1:-$(cd "$(dirname "$0")/.." && pwd)/skills}"
fail=0

for f in "$dir"/*/SKILL.md; do
  [ -e "$f" ] || { echo "✗ no skill folders under $dir"; exit 1; }
  name="$(basename "$(dirname "$f")")"
  if ! awk '
    NR == 1 { if ($0 != "---") exit 1; next }
    !body && $0 == "---" { body = 1; next }
    !body && /^name:[[:space:]]*[^[:space:]]/ { n = 1 }
    !body && /^description:[[:space:]]*[^[:space:]]/ { d = 1 }
    body && tolower($0) ~ /^[[:space:]#*-]*(todo|tbd|fixme|placeholder)/ { ph = 1 }
    body && NF { lines++ }
    END { exit !(n && d && !ph && lines >= 3) }' "$f"; then
    echo "✗ skills/$name/SKILL.md needs name and description front matter and at least 3 lines of steps (no line may start with TODO, TBD, FIXME or placeholder)"
    fail=1
  fi
done

if ! command -v gh >/dev/null 2>&1; then
  if [ -n "${CI:-}" ]; then echo "✗ gh is not installed; cannot check the skills' gh commands"; exit 1; fi
  echo "⚠ gh is not installed; skipped the gh command check"
else
  pass=0
  while IFS= read -r line; do
    verb="$(printf '%s\n' "$line" | sed -E 's/^[[:space:]]*(\$[[:space:]]+)?gh issue ([a-z-]+).*/\2/')"
    if ! help="$(gh issue "$verb" --help 2>&1)"; then
      echo "✗ unknown gh issue verb \"$verb\": $line"; fail=1; continue
    fi
    bad=""
    for flag in $(printf '%s\n' "$line" | grep -oE -- '--[a-z][a-z-]*' | sort -u); do
      printf '%s\n' "$help" | grep -qE -- "(^|[ ,])$flag([ =]|$)" || bad="$bad $flag"
    done
    if [ -n "$bad" ]; then echo "✗ gh issue $verb has no flag$bad: $line"; fail=1; else pass=$((pass + 1)); fi
  done < <({
    grep -rhE '^[[:space:]]*(\$[[:space:]]+)?gh issue [a-z]' "$dir"
    grep -rhoE '`gh issue [a-z][^`]*`' "$dir" | tr -d '`'
  } | sort -u)
  echo "gh $(gh --version | sed -n '1s/^gh version \([0-9.]*\).*/\1/p'): $pass gh issue commands checked"
fi

[ "$fail" -eq 0 ] && echo "✓ skills check passed"
exit "$fail"
