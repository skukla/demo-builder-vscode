#!/bin/bash
# Markers this run's router drops go to a folder of its own, removed on exit (PL-86).
PROOF_TMP="$(mktemp -d)"; export TMPDIR="$PROOF_TMP"
# An idle process list for the jest-concurrent rule (15): a case like `npm run test -- -t ledger`
# starts jest, and when this proof runs INSIDE jest (rule-proofs.test.ts, the pre-push gate) that
# rule would see the live run and block it, so the case reads "other". Same seam as 10-jest-pipe.
_IDLE_PS="$PROOF_TMP/idle-ps.txt"; printf '%s\n' "99999 /bin/zsh -l" > "$_IDLE_PS"
trap 'rm -rf "$PROOF_TMP"' EXIT
# Proves 22-toolbox-scripts.rule refuses a hand-typed run of plainWords.mjs or ledger.py, names
# the right tool for each, and leaves alone every command that only MENTIONS them.
#
# ATTRIBUTES BY MESSAGE, not exit code: every rule shares one router and any of them can exit 2.
# Every case uses a FRESH session_id.
cd "$(git rev-parse --show-toplevel)" || exit 1

fired_rule() {
  case "$1" in
    *"declared pipeline tool \`plain_words\`"*) echo plain_words ;;
    *"declared pipeline tool \`ledger\`"*)      echo ledger ;;
    *"declared pipeline tool \`dead_code_scan\`"*) echo dead_code_scan ;;
    *"declared pipeline tool \`mcp_probe\`"*)   echo mcp_probe ;;
    "")                                         echo - ;;
    *)                                          echo other ;;
  esac
}

runcmd() {
  local cmd="$1" label="$2" expect="$3" session="${4:-toolbox-$RANDOM$RANDOM$$}"
  local payload out got verdict
  payload=$(C="$cmd" S="$session" python3 -c 'import json,os;print(json.dumps({"tool_name":"Bash","tool_input":{"command":os.environ["C"]},"session_id":os.environ["S"]}))')
  out=$(printf '%s' "$payload" | DBV_JEST_PS="$_IDLE_PS" bash .claude/hooks/router.sh 2>&1)
  got=$(fired_rule "$out")
  verdict="OK"; [ "$got" != "$expect" ] && verdict="*** WRONG ***"
  printf '%-58s expect=%-12s got=%-12s %s\n' "$label" "$expect" "$got" "$verdict"
}

# Assembled from parts: a proof that contains the literal blocks its own tool call.
PW="scripts/plain""Words.mjs"
LP="scripts/led""ger.py"
NL="npm run led""ger"
NP="npm run plain"":words"
DC=".claude/skills/dead-code-scan/sc""an.sh"
MP=".claude/skills/mcp-live-probe/pro""be.mjs"

echo "=== a hand-typed run is refused, and names the tool (every time) ==="
runcmd "node $PW"                          "node, bare"                         plain_words
runcmd "node $PW gaps --area eds"          "node, with a subcommand"            plain_words
runcmd "node ./$PW --drift"                "node ./, with a flag"               plain_words
runcmd "node /repo/$PW --json"             "node, absolute path"                plain_words
runcmd "$NP -- --list own"                 "the npm script"                     plain_words
runcmd "cd repo && node $PW > out.txt"     "after cd &&, redirected"            plain_words
runcmd "FOO=1 node $PW"                    "with an env prefix"                 plain_words
SAME="toolbox-same-$RANDOM$$"
runcmd "node $PW scan"                     "first run in one session"           plain_words "$SAME"
runcmd "node $PW scan"                     "AGAIN, same session: not once only" plain_words "$SAME"
runcmd "$NL -- check mutation"             "npm run ledger"                     ledger
runcmd "$NL"                               "npm run ledger, bare"               ledger
runcmd "python3 $LP check errors"          "python3 ledger.py"                  ledger
runcmd "git status; $NL -- list progress"  "after ;"                            ledger
runcmd "bash -c \"node $PW gaps\""         "inside bash -c, double quotes"      plain_words
runcmd "sh -c '$NL -- check errors'"       "inside sh -c, single quotes"        ledger

runcmd "node --no-warnings $PW gaps"       "a node flag before the script"      plain_words
runcmd "cd scripts && node plain""Words.mjs gaps" "run from inside scripts/"    plain_words
runcmd "npm run --silent led""ger -- list progress" "an npm flag before the script" ledger
runcmd "node \"$PW\" gaps"                 "a quoted script path"               plain_words
runcmd "python3 '$LP' check errors"        "a quoted ledger.py path"            ledger
runcmd "bash -c 'node \"$PW\" gaps'"       "a quoted path inside bash -c '…'"   plain_words
runcmd "bash -c \"node '$PW' gaps\""       "a quoted path inside bash -c \"…\"" plain_words
runcmd "npm run \"plain"":words\" -- gaps" "a quoted npm script name"           plain_words
runcmd "npm run 'led""ger'"                "a quoted ledger script name"        ledger
runcmd "grep -rn 'led""ger' docs"          "grep for the bare word ledger"      -
runcmd "npm run test -- -t 'led""ger'"     "a quoted test filter named ledger"  -
runcmd "npm run test -- -t led""ger"       "a test filter named ledger"         -
runcmd "npm run test -- -t plain"":words"  "a test filter named plain:words"    -
runcmd "npm run sweep -- \"led""ger\""     "a quoted argument to another script" -

echo
echo "=== the dead-code scan and the live MCP probe (R-287) ==="
runcmd "bash $DC src"                      "bash, the dead-code scan"           dead_code_scan
runcmd "sh $DC src"                        "sh, the dead-code scan"             dead_code_scan
runcmd "./$DC src"                         "run as a program"                   dead_code_scan
runcmd "$DC"                               "run as a program, no ./"            dead_code_scan
runcmd "cd repo && bash $DC src > o.txt"   "after cd &&, redirected"            dead_code_scan
runcmd "bash -c 'bash $DC src'"            "inside bash -c"                     dead_code_scan
runcmd "bash \"$DC\" src"                  "a quoted scan path"                 dead_code_scan
runcmd "node $MP info"                     "node, the live probe"               mcp_probe
runcmd "node ./$MP call get_current_project '{}'" "a probe call with JSON"      mcp_probe
runcmd "node --no-warnings $MP wait"       "a node flag before the probe"       mcp_probe
runcmd "git status; node \"$MP\" list"     "after ;, a quoted path"             mcp_probe
runcmd "P=$MP; node \$P call get_current_project '{}'" "through a variable (most used)" mcp_probe
runcmd "P=$MP
node \$P info"                             "a variable, run on the next line"   mcp_probe
runcmd "export P=\"$MP\"; node \"\$P\" info" "an exported, quoted variable"     mcp_probe
runcmd "PROBE=./$MP; node --no-warnings \${PROBE} list" "\${VAR} after a flag"  mcp_probe
runcmd "timeout 120 node $MP wait"         "under timeout"                      mcp_probe
runcmd "timeout -k 5 300s bash $DC src"    "under timeout with flags"           dead_code_scan
runcmd "cd .claude/skills/mcp-live-probe && node probe.mjs info" "from the probe's folder" mcp_probe
runcmd "cd .claude/skills/dead-code-scan && bash scan.sh src" "from the scan's folder" dead_code_scan
runcmd "cd .claude/skills/dead-code-scan && ./scan.sh src" "from its folder, as a program" dead_code_scan
runcmd "timeout -s KILL 10 node $MP info"  "under timeout, a flag with a word value" mcp_probe
runcmd "S=$DC; bash \$S src"               "the scan through a variable"        dead_code_scan
runcmd "S=\"$DC\"; \"\$S\" src"             "a quoted scan variable, run as a program" dead_code_scan
runcmd "cd \".claude/skills/mcp-live-probe\" && node probe.mjs info" "a quoted cd into its folder" mcp_probe
runcmd "P=scripts/other.mjs; node \$P"     "a variable holding another script"  -
runcmd "S=$DC; cat \$S"                    "a scan variable only read"          -
runcmd "P=$MP; cat \$P"                    "a variable only read"               -
runcmd "cd tests/hooks && node probe.mjs"  "probe.mjs in another folder"        -
runcmd "cd .claude/skills/dead-mock-scan && bash scan.sh tests" "scan.sh in another folder" -
runcmd "cat $DC"                           "reading the scan"                   -
runcmd "sed -n 1,40p $MP"                  "reading the probe"                  -
runcmd "grep -rn \"$MP\" docs"             "grep for the probe path"            -
runcmd "git commit -m \"docs: run $DC via the tool\"" "a commit message naming it" -
runcmd "node scripts/pro""be.mjs"          "another script called probe.mjs"    -
runcmd "grep -rn \"pro""be\\.mjs\\|$DC\" docs" "a grep alternation naming both"  -
runcmd "grep -rn \"x\\|dead-code-scan/sc""an.sh\" docs" "an alternation, bare folder" -
runcmd "bash .claude/skills/dead-mock-scan/sc""an.sh tests" "another skill's scan" -

echo
echo "=== what it gets wrong, pinned so a change is seen (see the rule header) ==="
runcmd "cd repo
node $PW gaps"                             "missed: a run on the second line"   -
runcmd "node \"/a b/$PW\" gaps"            "missed: a quoted path with a space" -
runcmd "D=.claude/skills/mcp-live-probe; node \$D/pro""be.mjs info" "missed: a variable holding the folder" -
runcmd "env FOO=1 node $MP info"           "missed: under env"                  -
runcmd "cat > notes.md <<'EOF'
| tool | node $PW |
EOF"                                       "refused: a table row in a heredoc"  plain_words

echo
echo "=== a command that only mentions them is left alone ==="
runcmd "grep -n \"$NL\" CLAUDE.md"         "grep for the npm words"             -
runcmd "cat $PW"                           "reading the script"                 -
runcmd "grep -rn \"$PW\" docs"             "grep for the quoted path"           -
runcmd "sed -n 1,40p $LP"                  "reading the ledger script"          -
runcmd "git commit -m \"docs: use $NL\""   "a commit message naming it"         -
runcmd "echo 'run node $PW by hand'"       "an echo in single quotes"           -
runcmd "npm run ledger-report"             "a different npm script"             -
runcmd "node scripts/check-test-file-sizes.js ."  "another script in scripts/"   -
runcmd "git diff -- $PW"                   "a diff of the script"               -
