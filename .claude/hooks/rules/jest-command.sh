# Whether a shell command RUNS jest, shared by 10-jest-pipe, 11-jest-redirect and
# 15-jest-concurrent. Not a rule (the router sources only `*.rule`); each of those
# sources this file.
#
# Mentioning jest is not running jest. Rule 15 learned that first: matching `jest` as a
# word anywhere fired on `ps -Ao pid=,command= | grep jest`, which starts nothing. Rules
# 10 and 11 kept the word match until reflect proposal R-281: `grep jest f | head` was
# refused as "jest piped into head" in two sessions (2026-11-30 to 2026-12-01). So all
# three now ask the same question of each pipeline segment's COMMAND WORD, after
# stripping env assignments.
#
# Splitting is plain text: a `;` or `|` inside quotes splits too. That errs towards
# seeing more segments, and a segment only counts when its command word runs jest.
#
# Statements are split on `;`, `&&` and `||` only. The router turns every newline into
# a space before any rule runs, so two commands on separate lines read as one line
# here: a redirected jest run with `grep FAIL out | head` on the NEXT line is still
# refused. Join them with `;` instead.

# Statements of a command, one per line: split on `;`, `&&` and `||`, not on `|`.
_jest_statements() {
    local norm="$1"
    norm="${norm//&&/$'\n'}"
    norm="${norm//||/$'\n'}"
    norm="${norm//;/$'\n'}"
    printf '%s\n' "$norm"
}

# The segment from its real command word on: leading space, `(` and `{`, VAR=value
# prefixes, and wrappers that run the command after them (`time`, `timeout 600`,
# `env CI=1`, `nice -n 5` ...) taken off. The old word-match rules caught a wrapped
# jest run, so the command-word test must too.
_jest_strip() {
    local seg="$1" word wrapped=0
    while :; do
        seg="${seg#"${seg%%[![:space:]({]*}"}"
        word="${seg%%[[:space:]]*}"
        { [ -n "$word" ] && [ "$word" != "$seg" ]; } || break
        case "$word" in
            time|timeout|env|nice|nohup|command|exec|caffeinate) wrapped=1 ;;
            [A-Za-z_]*=*) ;;
            -*|[0-9]*) [ "$wrapped" = 1 ] || break ;;
            *) break ;;
        esac
        seg="${seg#"$word"}"
    done
    printf '%s' "$seg"
}

# True when one pipeline segment's command word runs jest: `jest`, a path to it,
# `npx|pnpm|yarn jest`, `npm test` / `npm run test*`, or node on node_modules/.bin/jest.
jest_segment_runs() {
    local seg first rest
    seg=$(_jest_strip "$1")
    first="${seg%%[[:space:]]*}"
    case "$seg" in *[[:space:]]*) rest="${seg#*[[:space:]]}" ;; *) rest="" ;; esac
    case "$first" in
        jest|*/jest) return 0 ;;
        npx|pnpm|yarn) case " $rest " in *" jest "*) return 0 ;; esac ;;
        npm) case "$rest" in test|test\ *|run\ test*) return 0 ;; esac ;;
        node|*/node) case "$rest" in *node_modules/.bin/jest*) return 0 ;; esac ;;
    esac
    return 1
}

# True when some segment of the command runs jest.
jest_invoked_in() {
    local stmt seg
    while IFS= read -r stmt; do
        while IFS= read -r seg; do
            jest_segment_runs "$seg" && return 0
        done <<<"${stmt//|/$'\n'}"
    done < <(_jest_statements "$1")
    return 1
}

# True when a segment that runs jest pipes into a later segment whose command word is
# tail, head or grep.
jest_piped_to_pager() {
    local stmt seg first running=0
    while IFS= read -r stmt; do
        running=0
        while IFS= read -r seg; do
            if [ "$running" = 1 ]; then
                first=$(_jest_strip "$seg"); first="${first%%[[:space:]]*}"
                case "$first" in tail|head|grep|*/tail|*/head|*/grep) return 0 ;; esac
            fi
            jest_segment_runs "$seg" && running=1
        done <<<"${stmt//|/$'\n'}"
    done < <(_jest_statements "$1")
    return 1
}

# The segments that run jest, one per line, so a rule can test their redirections.
jest_segments() {
    local stmt seg
    while IFS= read -r stmt; do
        while IFS= read -r seg; do
            jest_segment_runs "$seg" && printf '%s\n' "$seg"
        done <<<"${stmt//|/$'\n'}"
    done < <(_jest_statements "$1")
}
