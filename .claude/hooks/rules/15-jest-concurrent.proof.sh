#!/bin/bash
# Markers this run's router drops go to a folder of its own, removed on exit (PL-86): in the
# shared temp folder they outlived the run, and a later session of the same name went silent.
PROOF_TMP="$(mktemp -d)"; export TMPDIR="$PROOF_TMP"; trap 'rm -rf "$PROOF_TMP"' EXIT
# Proves 15-jest-concurrent.rule blocks a second jest run only when one is really
# in flight, and recognises every spelling of "start jest".
#
# What it guards: two jest runs on one machine starve each other, and the result is
# not an error but a FLAKE — a wall-clock assertion missing its bound, a suite
# timing out. This repo has four logged occurrences of exactly that shape, one of
# which refused a push on a tree that was green.
#
# Written 2026-09-08. The rule already carries the scar this proof pins: its first
# cut matched `jest` as a word anywhere in the command and fired on
# `ps -Ao pid=,command= | grep jest`, an inspection command that starts nothing and
# is very close to the one its own message recommends. A peer session hit it within
# minutes. The MENTION cases below are that fix, held in place.
#
# The rule reads a process list, so it takes a test seam: DBV_JEST_PS names a file
# holding a snapshot in `pid command` form, used instead of live `ps`. Without that
# this proof would depend on whatever happens to be running.
#
# Written with the Write tool rather than a shell heredoc: a heredoc carrying these
# cases puts `npx jest` into a real Bash command, which is exactly what the rule
# under test watches for.
cd "$(git rev-parse --show-toplevel)" || exit 1

TMP=$(mktemp -d)
trap 'rm -rf "$TMP" "$PROOF_TMP"' EXIT

# Fixture pids are above 99999, which no macOS process can have: the rule skips a pid
# that is one of its own ancestors, and a made-up 99005 once matched a real one under a
# full suite and read as "nothing running" (PL-74, 2026-10-12).
#
# A jest that is genuinely running. The rule keys on the resolved binary path, so a
# snapshot line must carry node_modules/.bin/jest to count.
printf '%s\n' "900001 node /repo/node_modules/.bin/jest --ci --no-coverage" > "$TMP/live"
# A machine with nothing running.
printf '%s\n' "900002 /bin/zsh -l" > "$TMP/idle"
# Watch mode is deliberately excluded: it is a long-lived editor companion, not a
# competing run, so it must not block a one-shot suite.
printf '%s\n' "900003 node /repo/node_modules/.bin/jest --watch" > "$TMP/watch"
# A shell whose TEXT names the jest binary — a status watcher grepping ps for it.
# Counted as a live run on 2026-10-08, with no jest anywhere on the machine.
printf '%s\n' "900004 /bin/zsh -c while true; do ps -Ao args= | python3 -c \"import sys; print(any('node_modules/.bin/jest' in l for l in sys.stdin))\"; sleep 45; done" > "$TMP/mention"
# A node binary named by full path still counts.
printf '%s\n' "900005 /opt/homebrew/bin/node /repo/node_modules/.bin/jest --ci" > "$TMP/pathed"

run() {
  local cmd="$1" snap="$2" label="$3" expect="$4"
  local payload out code got verdict
  payload=$(CMD="$cmd" python3 -c 'import json,os;print(json.dumps({"tool_name":"Bash","tool_input":{"command":os.environ["CMD"]},"session_id":"proof"}))')
  # A payload that was not built, or a router that never reached its rules, is its own
  # answer: the router exits 0 on both, which read as "pass" (PL-74, 2026-10-19).
  if [ -z "$payload" ]; then
    printf '%-56s expect=%-5s got=%-5s %s\n' "$label" "$expect" "none" "*** WRONG *** (payload not built)"
    return
  fi
  out=$(printf '%s' "$payload" | DBV_HOOK_TRACE=1 DBV_JEST_PS="$snap" bash .claude/hooks/router.sh 2>&1); code=$?
  got="pass"; [ "$code" -ne 0 ] && got="BLOCK"
  verdict="OK"; [ "$got" != "$expect" ] && verdict="*** WRONG ***"
  # Every case reaches the router; one whose command names jest passes its pre-filter, so
  # it must reach the rules too, or the router gave up part-way and read as "pass".
  case "$out" in *"router: started"*) ;; *) verdict="*** WRONG *** (the router did not run)" ;; esac
  case "$cmd" in *jest*)
    case "$out" in *"router: evaluating"*) ;; *) verdict="*** WRONG *** (the router stopped before its rules)" ;; esac ;;
  esac
  # A block counts only when it is THIS rule's: another rule's block is not this proof's answer.
  if [ "$got" = "BLOCK" ]; then
    case "$out" in *"jest run is already in flight"*) ;; *) verdict="*** WRONG *** (blocked, but not by this rule)" ;; esac
  fi
  printf '%-56s expect=%-5s got=%-5s %s\n' "$label" "$expect" "$got" "$verdict"
}

# Every spelling of "this command starts jest".
NPX='npx jest --no-coverage'
BARE='jest --ci'
NPM_TEST='npm test'
NPM_RUN='npm run test:sop'
NODE_BIN='node --max-old-space-size=4096 node_modules/.bin/jest --ci'
ENV_PREFIX='TMPDIR=/tmp/x npx jest --no-coverage'
YARN='yarn jest --ci'
CHAINED='npm run lint && npx jest --no-coverage'

# Commands that MENTION jest without starting it.
MENTION_PS='ps -Ao pid=,command= | grep jest'
MENTION_GREP='grep -rn "jest" package.json'
UNRELATED='npm run lint'

echo "=== a run really is in flight: every way of starting a second one ==="
run "$NPX"        "$TMP/live" 'npx jest'                              BLOCK
run "$BARE"       "$TMP/live" 'bare jest'                             BLOCK
run "$NPM_TEST"   "$TMP/live" 'npm test (the wrapper)'                BLOCK
run "$NPM_RUN"    "$TMP/live" 'npm run test:sop'                      BLOCK
run "$NODE_BIN"   "$TMP/live" 'node … node_modules/.bin/jest'         BLOCK
run "$ENV_PREFIX" "$TMP/live" 'VAR=value prefix stripped first'       BLOCK
run "$YARN"       "$TMP/live" 'yarn jest'                             BLOCK
run "$CHAINED"    "$TMP/live" 'jest in the second half of a chain'    BLOCK

echo
echo "=== mentioning jest is not running jest ==="
run "$MENTION_PS"   "$TMP/live" 'ps | grep jest — the fixed false positive' pass
run "$MENTION_GREP" "$TMP/live" 'grep jest in a file'                 pass
run "$UNRELATED"    "$TMP/live" 'a command with no jest at all'       pass

echo
echo "=== nothing in flight, or nothing that competes ==="
run "$NPX" "$TMP/idle"  'npx jest with an idle machine'               pass
run "$NPX" "$TMP/watch" 'a --watch jest does not count as competing'  pass
run "$NPX" "$TMP/mention" 'a shell whose text names the binary is not a run' pass
run "$NPX" "$TMP/pathed"  'a node named by full path still counts'    BLOCK

# The refusal names who holds jest and the next step (R-280). The job case needs REAL
# processes: the rule walks the jest pid's parents with ps until it meets a job's pid.
# A bash that waits on a sleep stands in for the job runner (parent) and its jest (child).
named() {
  local snap="$1" jobs="$2" label="$3"; shift 3
  local payload out want verdict="OK"
  payload=$(CMD="$NPX" python3 -c 'import json,os;print(json.dumps({"tool_name":"Bash","tool_input":{"command":os.environ["CMD"]},"session_id":"proof"}))')
  out=$(printf '%s' "$payload" | DBV_JEST_PS="$snap" DBV_JEST_JOBS_DIR="$jobs" bash .claude/hooks/router.sh 2>&1)
  for want in "$@"; do
    case "$out" in *"$want"*) ;; *) verdict="*** WRONG *** (missing: $want)" ;; esac
  done
  printf '%-56s %s\n' "$label" "$verdict"
}

echo
echo "=== the refusal names the run holding jest, and what to do next ==="
mkdir -p "$TMP/nojobs"
named "$TMP/live" "$TMP/nojobs" 'a run no job started: named' \
  'pid 900001' 'belongs to no dev-pipeline job'

# A run whose parent is gone (the subshell ends at once, so pid 1 adopts the sleep).
(sleep 300 >/dev/null 2>&1 </dev/null & printf '%s' "$!" > "$TMP/orphan.pid")
ORPHAN=$(cat "$TMP/orphan.pid")
printf '%s\n' "$ORPHAN node /repo/node_modules/.bin/jest --ci" > "$TMP/orphan"
named "$TMP/orphan" "$TMP/nojobs" 'a run with no parent left: how to stop a stray' \
  "pid $ORPHAN" 'what started it is gone' "kill $ORPHAN"
kill "$ORPHAN" 2>/dev/null

# The same, started through npm from an agent's shell: pid 1 adopts the `bash -c`, which
# still has npm below it, which still has jest below it.
(bash -c '(exec -a npm bash -c "sleep 300 & echo \$! > \"$0\"; wait" "$0"); true' "$TMP/npm-child.pid" \
  >/dev/null 2>&1 </dev/null & printf '%s' "$!" > "$TMP/npm.pid")
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s "$TMP/npm-child.pid" ] && break; sleep 0.1; done
NPM_CHILD=$(cat "$TMP/npm-child.pid" 2>/dev/null)
printf '%s\n' "${NPM_CHILD:-none} node /repo/node_modules/.bin/jest --ci" > "$TMP/npm-orphan"
named "$TMP/npm-orphan" "$TMP/nojobs" 'an orphan started through npm: still a stray' \
  "pid ${NPM_CHILD:-none}" 'what started it is gone' "kill ${NPM_CHILD:-none}"
[ -n "$NPM_CHILD" ] && kill "$NPM_CHILD" 2>/dev/null
kill "$(cat "$TMP/npm.pid")" 2>/dev/null

# Its output goes nowhere: a sleep left holding this script's stdout keeps a reader waiting.
bash -c 'sleep 300 & wait' >/dev/null 2>&1 </dev/null &
RUNNER=$!
CHILD=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  CHILD=$(ps -Ao pid=,ppid= | awk -v p="$RUNNER" '$2 == p { print $1; exit }')
  [ -n "$CHILD" ] && break
  sleep 0.1
done
if [ -z "$CHILD" ]; then
  printf '%-56s %s\n' 'a run a checks job started' '*** WRONG *** (the stand-in job did not start)'
else
  printf '%s\n' "$CHILD node /repo/node_modules/.bin/jest --ci" > "$TMP/owned"
  JOB="20261201-000000-checks"
  mkdir -p "$TMP/jobs/$JOB"
  printf '%s' "$RUNNER" > "$TMP/jobs/$JOB/pid"
  printf '%s' '{"repo": "/r", "tool": "checks", "commands": []}' > "$TMP/jobs/$JOB/spec.json"
  named "$TMP/owned" "$TMP/jobs" 'a run a checks job started: named, and how to wait' \
    "pid $CHILD" "belongs to dev-pipeline job $JOB (checks)" "job_status with job $JOB"
  # A finished job keeps its pid file, so it must not claim the run; and a run with a living
  # parent may be another session's, so the refusal must not offer to kill it.
  printf '%s' '{}' > "$TMP/jobs/$JOB/result.json"
  named "$TMP/owned" "$TMP/jobs" 'a run of another session: wait, never kill' \
    "pid $CHILD" 'belongs to no dev-pipeline job' 'do not kill it' "ps -p $CHILD"
fi
# The child first: once its parent is gone it is no longer findable by parent.
[ -n "$CHILD" ] && kill "$CHILD" 2>/dev/null
kill "$RUNNER" 2>/dev/null
wait "$RUNNER" 2>/dev/null || true  # killed on purpose: its exit status is not the proof's
