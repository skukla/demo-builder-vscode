#!/bin/bash
# Markers this run's router drops go to a folder of its own, removed on exit (PL-86): in the
# shared temp folder they outlived the run, and a later session of the same name went silent.
PROOF_TMP="$(mktemp -d)"; export TMPDIR="$PROOF_TMP"; trap 'rm -rf "$PROOF_TMP"' EXIT
# Proves 10-jest-pipe.rule blocks a jest run piped into a pager, and leaves
# everything else alone.
#
# The rule is the oldest hard stop here and shipped without a harness. What it
# guards is genuinely silent: piping jest into tail buffers the output, so the run
# looks HUNG rather than piped, and the reflex is to kill it and try again.
#
# Written 2026-09-08. Note the shape it must NOT match, which is the reason the
# pattern is anchored the way it is: `ps -Ao pid=,command= | grep jest` mentions
# jest at the END and starts nothing. A rule that fired on inspection commands
# would block the very command its own message recommends — the mistake rule 15
# actually made and had to fix.
#
# CASES LIVE IN VARIABLES, and this file is written with the Write tool rather than
# a shell heredoc. Both for the same reason: the hook inspects the outer Bash
# command, so a literal `jest … | tail` anywhere in the creating command trips the
# rule under test.
cd "$(git rev-parse --show-toplevel)" || exit 1

# ISOLATE FROM RULE 15. These cases invoke jest, and `15-jest-concurrent` reads the
# LIVE process list unless DBV_JEST_PS names a snapshot. During a full `npm run gate`
# there ARE real jest workers running, so rule 15 blocked the cases below that expect
# to pass — reported four times as a "flake", once refusing a push on a green tree.
# It was never flaky: it is deterministic, and it fires exactly when the full suite
# runs this proof. An idle snapshot pins what rule 15 sees so this proof tests only
# the rule it is named after.
_IDLE_PS=$(mktemp)
printf '%s\n' "99999 /bin/zsh -l" > "$_IDLE_PS"
trap 'rm -f "$_IDLE_PS"; rm -rf "$PROOF_TMP"' EXIT

run() {
  local cmd="$1" label="$2" expect="$3"
  local payload out code got verdict
  payload=$(CMD="$cmd" python3 -c 'import json,os;print(json.dumps({"tool_name":"Bash","tool_input":{"command":os.environ["CMD"]},"session_id":"proof"}))')
  out=$(printf '%s' "$payload" | DBV_JEST_PS="$_IDLE_PS" bash .claude/hooks/router.sh 2>&1); code=$?
  got="pass"; [ "$code" -ne 0 ] && got="BLOCK"
  verdict="OK"; [ "$got" != "$expect" ] && verdict="*** WRONG ***"
  printf '%-54s expect=%-5s got=%-5s %s\n' "$label" "$expect" "$got" "$verdict"
}

# --- a jest run feeding a pager: must BLOCK ---
P_TAIL='npx jest --no-coverage | tail -20'
P_HEAD='npx jest --no-coverage | head -40'
P_GREP='npx jest --no-coverage | grep FAIL'
P_SPACED='npx jest src/thing |   tail -5'
P_BARE='jest --watchAll=false | tail'
P_PATH='./node_modules/.bin/jest --ci | grep -E "Tests:"'

# --- correct, or nothing to do with a jest run: must PASS ---
REDIRECT='npx jest --no-coverage > out.txt 2>&1'
PLAIN='npx jest --no-coverage'
MENTION='ps -Ao pid=,command= | grep jest'
OTHER_TOOL='cat notes.txt | grep jest'
NOT_JEST='ls src | tail -5'

echo "=== a jest run piped into a pager: buffered, and reads as hung ==="
run "$P_TAIL"   "jest | tail"                                  BLOCK
run "$P_HEAD"   "jest | head"                                  BLOCK
run "$P_GREP"   "jest | grep"                                  BLOCK
run "$P_SPACED" "jest |   tail (extra spacing)"                BLOCK
run "$P_BARE"   "bare jest, no npx"                            BLOCK
run "$P_PATH"   "node_modules/.bin/jest path form"             BLOCK

echo
echo "=== redirect, plain run, or jest merely MENTIONED ==="
run "$REDIRECT"   "jest > file 2>&1 — the correct form"        pass
run "$PLAIN"      "jest with no pipe at all"                   pass
run "$MENTION"    "ps | grep jest — inspection, starts nothing" pass
run "$OTHER_TOOL" "cat | grep jest — not a jest run"           pass
run "$NOT_JEST"   "ls | tail — no jest anywhere"               pass

# Reflect proposal R-281: jest as a grep pattern or a path is not a jest run, and a jest
# run in an earlier statement (joined by ;, && or ||) does not make a later statement's
# pipe a jest pipe. A wrapper (time, timeout, env, a subshell) still runs jest.
PS_GREP='ps -Ao pid=,command= > f; grep jest f | head'
PATH_WORD='ls node_modules/.bin/jest | head -1'
SPLIT='npx jest x > out.txt 2>&1; grep FAIL out.txt | head'
ENV_RUN='TMPDIR=/x npx jest x | tail'
NPM_RUN='npm test -- x | grep Tests'
TIME_RUN='time npx jest x | tail'
TIMEOUT_RUN='timeout 600 npx jest x | tail'
ENV_CMD='env CI=1 npx jest x | tail'
SUBSHELL='(npx jest x) | tail'
TIME_GREP='time grep jest notes.txt | head'
echo
echo "=== jest only named, or run in another statement (R-281) ==="
run "$PS_GREP"   "ps > f; grep jest f | head"                  pass
run "$PATH_WORD" "ls .../.bin/jest | head — a path"            pass
run "$SPLIT"     "jest > file; grep file | head"               pass
run "$ENV_RUN"   "VAR=x npx jest | tail"                       BLOCK
run "$NPM_RUN"   "npm test | grep"                             BLOCK
run "$TIME_RUN"    "time npx jest | tail"                      BLOCK
run "$TIMEOUT_RUN" "timeout 600 npx jest | tail"               BLOCK
run "$ENV_CMD"     "env CI=1 npx jest | tail"                  BLOCK
run "$SUBSHELL"    "(npx jest) | tail"                         BLOCK
run "$TIME_GREP"   "time grep jest | head — not a jest run"    pass

# The command is read as a shell reads it (jestCommand.py). Matching on split text let every
# BLOCK case here through for a day, and refused most of the pass ones.
NL=$'\n'
echo
echo "=== a jest run anywhere a shell would run one ==="
run "cd /repo${NL}npx jest x | tail -5"            "on the second line"        BLOCK
run "# don't wait${NL}npx jest x | tail"           "after a comment line"      BLOCK
run "npx jest x \\${NL}  --ci | tail"              "over a continued line"     BLOCK
run 'for i in 1 2; do npx jest x | tail -3; done'  "in a for loop"             BLOCK
run 'if npx jest x | grep -q FAIL; then date; fi'  "in an if"                  BLOCK
run '! npx jest x | grep FAIL'                     "after !"                   BLOCK
run 'timeout -s KILL 600 npx jest x | tail'        "timeout with an option"    BLOCK
run 'ls t | xargs -n 1 npx jest | tail'            "through xargs"             BLOCK
run 'NODE_OPTIONS="--a --b" npx jest x | tail'     "quoted VAR value"          BLOCK
run 'echo "$(npx jest x | tail)"'                  "in a quoted \$( )"         BLOCK
run 'npx jest $(ls t; ls u) | tail'                "with a \$( ) argument"     BLOCK
run 'bash -c "cd /r && npx jest x | tail"'         "in bash -c"                BLOCK
run 'bash -c "npx jest x" | tail'                  "bash -c piped outside"     BLOCK
run 'npx jest x 2>&1 | tail'                       "2>&1 before the pipe"      BLOCK
run 'npm run test:unit | tail'                     "an npm script that is jest" BLOCK
run "npx jest x |${NL}  tail -5"                   "pipe at the end of a line" BLOCK
run 'timeout "$T" npx jest x | tail'               "timeout with a variable"   BLOCK
run 'case $x in a) npx jest x | tail;; esac'       "in a case arm"             BLOCK
run 'caffeinate -s npm test | tail'                "caffeinate -s npm test"    BLOCK
run 'run() { npx jest "$1" | tail -5; }; run a'    "in a function body"        BLOCK
run 'npm exec jest x | tail'                       "npm exec jest"             BLOCK

echo
echo "=== jest as text, or an npm test script that is not jest ==="
run "npx jest x > o 2>&1${NL}grep FAIL o | head"   "pager on the next line"    pass
run 'ps -A | grep -E "stryker|jest" | head'        "jest after | in quotes"    pass
run 'grep -E "a|npx jest x" f | head'              "npx jest in quotes"        pass
run "cat > n.md <<'EOF'${NL}npx jest x | tail${NL}EOF" "in a heredoc body"     pass
run 'bash -c "npx jest x > o 2>&1; grep T o" | head' "bash -c, jest to a file" pass
run 'command -v jest | head'                     "command -v jest"           pass
run 'npm run test:typecheck | tail -5'             "npm script that is tsc"    pass

# A group, loop, `if` or function is one command to the pipe after it (2026-12-02).
echo
echo "=== a whole group or loop piped into a pager ==="
run '{ npx jest x; } | tail'                       "{ } | tail"                BLOCK
run '(cd /r; npx jest x; date) 2>&1 | tail'        "( ) | tail"                BLOCK
run 'for t in a b; do npx jest $t; done | tail -5' "for loop | tail"           BLOCK
run "for t in a b; do${NL}  npx jest \$t 2>&1${NL}done | grep Tests" "for loop over lines | grep" BLOCK
run 'while read t; do npx jest $t; done < f | tail' "while loop | tail"        BLOCK
run 'if true; then npx jest x; fi | tail'          "if | tail"                 BLOCK
run 'case $x in a|b) npx jest x;; esac | tail'     "case | tail"               BLOCK
run 'for t in a; do if true; then npx jest $t; fi; done | tail' "if inside a loop | tail" BLOCK
run "npx jest x | {${NL}  tail -5; }"              "jest | { tail }"           BLOCK
run 'run() { npx jest "$1"; }; run a | tail'       "a function that runs jest | tail" BLOCK
run "function run {${NL}npx jest x${NL}}${NL}run | tail" "function keyword form | tail" BLOCK
run "bash <<'EOF'${NL}npx jest x | tail${NL}EOF"   "in a script fed to bash"   BLOCK
run "bash <<'EOF' | tail${NL}npx jest x${NL}EOF"   "a script fed to bash | tail" BLOCK

echo
echo "=== the same shapes with jest's output in a file, or no jest run ==="
run 'for t in a b; do npx jest $t > o 2>&1; tail -3 o; done | head' "loop, jest to a file" pass
run '{ npx jest x; } > o 2>&1; tail o'             "{ } > file, then tail"     pass
run '{ npx jest x; } > o 2>&1; { cat o; } | tail'  "another group piped"       pass
run 'for t in a; do npx jest x > o 2>&1; done; for f in o; do cat $f; done | tail' "another loop piped" pass
run 'for jest in a b; do echo $jest; done | tail'  "a loop variable named jest" pass
run 'case $x in jest) ls;; esac | tail'            "a case pattern named jest" pass
run 'run() { npx jest x; }; ls | tail'             "function defined, not piped" pass
run 'run() { npx jest x > o 2>&1; }; run | tail'   "function with jest to a file" pass
run 'echo { npx jest x | cat; echo } done | tail'  "braces as arguments"       pass
run 'out=$(npx jest x); { echo "$out"; } | tail'   "jest captured in a variable" pass
run "bash s.sh <<'EOF' | tail${NL}npx jest x${NL}EOF" "a heredoc read as data"  pass

echo
echo "=== brackets: no ; before a closing word, zsh loops, and brackets that run nothing ==="
run 'for t in a; do (npx jest x) done | tail'      "( ) done | tail"           BLOCK
run 'if test -f a; then { npx jest x; } fi | tail' "{ } fi | tail"             BLOCK
run 'for t in a; do if true; then npx jest x; fi done | tail' "fi done | tail" BLOCK
run 'if (test -f a) then (npx jest x) fi | tail'   "if ( ) then ( ) fi | tail" BLOCK
run 'for t (a b) { npx jest $t; } | tail'          "zsh: for t (a b) { } | tail" BLOCK
run 'for t (a b) npx jest $t | tail'               "zsh: for t (a b) command | tail" BLOCK
run 'for ((i=0;i<2;i++)); do npx jest x; done | tail' "for (( )) | tail"       BLOCK
run '((npx jest x) | tail)'                        "a subshell in a subshell"  BLOCK
run "((n = 1 << 2))${NL}npx jest x | tail"         "after a bit shift"         BLOCK
run 'diff <(npx jest x | tail) b'                  "in <( )"                   BLOCK
run 'for t in a; do npx jest $t | tee o >/dev/null; tail o; done | head' "loop, jest to a file by tee" pass
run 'if [[ $c =~ (jest|grep) ]]; then ls; fi'      "a regex group naming jest" pass
run 'cmd=(npx jest x | tail); ls'                  "an array naming jest"      pass
run "a=()${NL}for t in a; do npx jest x; done | tail" "after an empty array"   BLOCK
