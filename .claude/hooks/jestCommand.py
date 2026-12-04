"""What a shell command does with jest, for rules 10, 11 and 15 (reflect proposal R-281).

Reads the command on stdin, newlines kept, and prints the facts that are true, one per line:

  test-run   it runs jest, or an `npm run test*` script of any kind (rule 15: those contend)
  pager      a jest run is piped into tail, head or grep (rule 10)
  redirect   a jest run has `2>&1` before its `> file` (rule 11)

Mentioning jest is not running jest: `grep jest f | head` was refused as a jest pipe, so each
simple command is judged by its COMMAND WORD. Matching on text cannot do that and still see
a run on a second line, in a loop, behind `timeout`, or inside `$(...)`, so this reads the
command as a shell would: quotes, comments, heredoc bodies (data, unless a shell reads them),
`$(...)`, backticks, `bash -c`, `eval`, and groups, loops, `if`, `case` and functions as
commands of their own, so `for ...; done | tail` is a jest pipe when the loop prints a jest run.

Not a full shell grammar. Known misses: a pager that is not the first command of the group jest
is piped into (`| { echo x; tail; }`), a pager in `> >(tail)`, zsh's `if [[ a ]] { ... }`, a
command kept in a variable, and a script file that runs jest. The router fails open if this
errors.
"""

import json
import os
import re
import sys

OPERATORS = ["&>>", "<<<", "<<-", "&&", "||", "|&", ";;", "&>", ">>", ">&", ">|", "<<", "<&",
             "<>", ";", "|", "&", ">", "<", "(", ")", "\n"]
REDIRECTS = {"&>>", "&>", ">>", ">&", ">|", ">", "<", "<&", "<>", "<<<", "<<", "<<-"}
KEYWORDS = {"if", "then", "elif", "else", "while", "until", "do", "!", "{", "}"}
# The word that opens a compound command, and the one that closes it.
COMPOUNDS = {"{": "}", "if": "fi", "while": "done", "until": "done", "for": "done",
             "select": "done", "case": "esac"}
SHELLS = {"bash", "sh", "zsh"}
WRAPPERS = {"time", "timeout", "gtimeout", "env", "nice", "nohup", "command", "exec",
            "caffeinate", "xargs", "sudo"}
# Per wrapper, the options whose value is the next word.
VALUED = {
    "timeout": {"-s", "--signal", "-k", "--kill-after"},
    "gtimeout": {"-s", "--signal", "-k", "--kill-after"},
    "env": {"-u", "-S", "-C"},
    "nice": {"-n"},
    "time": {"-o", "-f"},
    "exec": {"-a"},
    "caffeinate": {"-t", "-w"},
    "xargs": {"-n", "-I", "-P", "-L", "-d", "-s", "-E", "-J", "-R"},
    "sudo": {"-u", "-g"},
}
ASSIGNMENT = re.compile(r"[A-Za-z_]\w*\+?=")
PAGERS = {"tail", "head", "grep"}
JEST_FILE = re.compile(r"node_modules/(\.bin/jest|jest/bin/jest)")

# group: the pipelines inside a compound command. function: the name it defines.
NO_COMMAND = {"words": [], "redirects": [], "group": [], "function": None, "heredoc": ""}


class Frame:
    """A list of pipelines being read: the whole text, or the inside of one compound command."""

    def __init__(self, closer=None, opener=None):
        self.closer, self.pipelines = closer, []
        self.pattern_due = closer == "esac"  # a case pattern comes next, not a command
        self.start_pipeline()
        if opener:
            self.command["words"].append(opener)

    def start_pipeline(self):
        self.pipeline = []
        self.start_command()

    def start_command(self):
        self.command = {**NO_COMMAND, "words": [], "redirects": [], "group": []}

    def mid_line(self):
        only_keywords = {**self.command, "words": []} == NO_COMMAND and all(
            w in KEYWORDS for w in self.command["words"])
        return only_keywords and bool(self.pipeline or self.command["words"])

    def end_command(self):
        if self.command != NO_COMMAND:
            self.pipeline.append(self.command)
        self.start_command()

    def end_pipeline(self):
        self.end_command()
        if self.pipeline:
            self.pipelines.append(self.pipeline)
        self.start_pipeline()


class Reader:
    """`read` returns the pipelines, each a list of commands (see NO_COMMAND).

    `asides` collects the pipelines inside `$(...)` and backticks: their output is captured, so
    it never reaches the pipe the surrounding command feeds.
    """

    def __init__(self, src):
        self.src, self.at, self.asides, self.frames, self.heredocs = src, 0, [], [], []

    def read(self, nested=False):
        """Read to the end, or to the `)` that closes a `$(`."""
        outer = self.frames, self.heredocs
        self.frames, self.heredocs = [Frame()], []
        while self.at < len(self.src):
            if self.skip_blank():
                continue
            op = self.operator()
            if op is None:
                self.take_word()
            elif op in REDIRECTS:
                self.redirect(op, "")
            elif op == ")":
                if not self.close_paren(nested):
                    break
            else:
                self.take_operator(op)
        while len(self.frames) > 1:
            self.close_frame()
        self.frames[0].end_pipeline()
        pipelines = self.frames[0].pipelines
        self.frames, self.heredocs = outer
        return pipelines

    def skip_blank(self):
        """Step over a blank, a continued line or a comment."""
        if self.src[self.at] in " \t\r":
            self.at += 1
        elif self.src.startswith("\\\n", self.at):
            self.at += 2
        elif self.src[self.at] == "#":
            end = self.src.find("\n", self.at)
            self.at = len(self.src) if end < 0 else end
        else:
            return False
        return True

    def take_word(self):
        start, frame = self.at, self.frames[-1]
        word = self.word()
        plain = self.src[start:self.at] == word  # no quotes or escapes
        if plain and word.isdigit() and self.src[self.at:self.at + 1] in ("<", ">"):
            self.redirect(self.operator(), word)
            return
        if plain and not real_words(frame.command["words"]):
            if word == frame.closer:
                self.close_frame()
                return
            if frame.command["group"] and word in KEYWORDS:
                frame.end_pipeline()  # `if (a) then ...`: no `;` is needed after a `)`
            if word in COMPOUNDS and not frame.pattern_due:
                self.name_function(frame.command)
                self.frames.append(Frame(COMPOUNDS[word], word))
                return
        frame.command["words"].append(word)

    def name_function(self, command):
        """`function name` before a body."""
        if command["words"][-2:-1] == ["function"]:
            command["function"] = command["words"][-1]
            command["words"] = []

    def take_operator(self, op):
        frame = self.frames[-1]
        if op == "(":
            if not frame.pattern_due:  # else the optional `(` of a case pattern
                self.open_paren(frame)
        elif op in ("|", "|&"):
            frame.end_command()
        else:
            # A line that ends in `|`, `{` or `do` goes on with the next one.
            if not (op == "\n" and frame.mid_line()):
                frame.end_pipeline()
            if op == ";;" and frame.closer == "esac":
                frame.pattern_due = True
            if op == "\n":
                self.skip_heredocs()

    def open_paren(self, frame):
        """A function's `()`, a subshell, or text: an array, a regex, a glob, arithmetic."""
        words = frame.command["words"]
        value = bool(words) and ASSIGNMENT.match(words[-1])  # `a=(x y)`, `a=()`
        if not value and self.src[self.at:].lstrip(" \t").startswith(")"):  # `name()`
            frame.command["function"] = (words or [None])[-1]
            frame.command["words"] = []
            self.at = self.src.index(")", self.at) + 1
            while self.src[self.at:self.at + 1] in (" ", "\t", "\n"):
                self.at += 1
        elif value or real_words(words):
            self.skip_parens()
            if words[0] in ("for", "select"):
                frame.end_pipeline()  # zsh's `for t (a b) command`
        elif self.src.startswith("(", self.at) and self.skip_parens(closing="))"):
            words.append("(())")
        else:
            self.name_function(frame.command)
            self.frames.append(Frame(")"))

    def skip_parens(self, closing=")"):
        """Step past the `)` that matches a `(` just read. If it is not `closing`, stay put."""
        start, depth = self.at, 1
        while depth and self.at < len(self.src):
            char = self.src[self.at]
            if char in " \t\r\n;|&<>()":
                depth += {"(": 1, ")": -1}.get(char, 0)
                self.at += 1
            else:
                self.word()
        if not self.src.endswith(closing, 0, self.at):
            self.at = start
            return False
        return True

    def close_paren(self, nested):
        """Take a `)`. False when it closes the `$(` being read."""
        frame = self.frames[-1]
        if frame.closer == "esac":  # the `a)` of a case arm
            if frame.pattern_due:
                frame.start_pipeline()
                frame.pattern_due = False
            else:
                frame.end_pipeline()
        elif any(f.closer == ")" for f in self.frames):
            while self.frames[-1].closer != ")":
                self.close_frame()
            self.close_frame()
        elif nested:
            return False
        else:
            frame.end_pipeline()
        return True

    def close_frame(self):
        frame = self.frames.pop()
        frame.end_pipeline()
        self.frames[-1].command["group"] += frame.pipelines

    def operator(self):
        for op in OPERATORS:
            if self.src.startswith(op, self.at):
                self.at += len(op)
                return op
        return None

    def redirect(self, op, fd):
        command = self.frames[-1].command
        if op in ("<", ">") and self.src.startswith("(", self.at):  # an argument: `<(command)`
            self.at += 1
            self.asides += self.read(nested=True)
            command["words"].append("<()")
            return
        while self.src[self.at:self.at + 1] in (" ", "\t"):
            self.at += 1
        target = self.word()
        if op in ("<<", "<<-"):
            self.heredocs.append((target, command))
        command["redirects"].append((fd, op, target))

    def skip_heredocs(self):
        while self.heredocs:
            delimiter, command = self.heredocs.pop(0)
            while self.at < len(self.src):
                end = self.src.find("\n", self.at)
                end = len(self.src) if end < 0 else end
                line = self.src[self.at:end]
                self.at = min(end + 1, len(self.src))
                if line.strip() == delimiter:
                    break
                command["heredoc"] += line + "\n"

    def word(self):
        """One word with its quotes taken off; a command inside it is read on its own."""
        out = []
        while self.at < len(self.src):
            char = self.src[self.at]
            if char in " \t\r\n;|&<>()":
                break
            if char == "'":
                end = self.src.find("'", self.at + 1)
                end = len(self.src) if end < 0 else end
                out.append(self.src[self.at + 1:end])
                self.at = end + 1
            elif char == '"':
                self.at += 1
                while self.at < len(self.src) and self.src[self.at] != '"':
                    out.append(self.piece())
                self.at += 1
            else:
                out.append(self.piece())
        return "".join(out)

    def piece(self):
        """One escape, substitution or plain character."""
        char = self.src[self.at]
        if char == "\\":
            self.at += 2
            escaped = self.src[self.at - 1:self.at]
            return "" if escaped == "\n" else escaped
        if self.src.startswith("$(", self.at):
            self.at += 2
            self.asides += self.read(nested=True)
            return "$()"
        if char == "`":
            end = self.src.find("`", self.at + 1)
            end = len(self.src) if end < 0 else end
            self.read_aside(self.src[self.at + 1:end])
            self.at = end + 1
            return "$()"
        self.at += 1
        return char

    def read_aside(self, src):
        reader = Reader(src)
        self.asides += reader.read()
        self.asides += reader.asides


def real_words(words):
    """The words from the real command word on, past keywords, VAR=value and wrappers."""
    words, wrapper, duration_due = list(words), None, False
    while words:
        word = words[0]
        if word in KEYWORDS or ASSIGNMENT.match(word):
            words.pop(0)
        elif word == "function":
            words = words[2:]
        elif word in WRAPPERS:
            wrapper = words.pop(0)
            duration_due = wrapper in ("timeout", "gtimeout")
        elif wrapper and word.startswith("-"):
            if wrapper == "command" and word in ("-v", "-V"):
                return []
            words.pop(0)
            if word in VALUED.get(wrapper, ()) and words:
                words.pop(0)
        elif duration_due:
            words.pop(0)  # 600, 10m or "$T"
            duration_due = False
        else:
            break
    return words


def inner_source(words, heredoc):
    """The command text `bash -c TEXT`, `eval TEXT` or `bash <<EOF` runs, or None."""
    name = os.path.basename(words[0])
    if name == "eval":
        return " ".join(words[1:])
    if name in SHELLS:
        for i, word in enumerate(words[1:-1], start=1):
            if re.match(r"-[a-z]*c$", word):
                return words[i + 1]
        if heredoc and all(w.startswith("-") for w in words[1:]):
            return heredoc  # with a script file named, the heredoc is that script's input
    return None


def npm_scripts():
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
    try:
        with open(os.path.join(root, "package.json"), encoding="utf-8") as f:
            return json.load(f).get("scripts", {})
    except (OSError, ValueError):
        return {}


def kind_of(words):
    """"jest" for a jest run, "test" for an npm test script that is not jest, else None."""
    if not words:
        return None
    name, rest = os.path.basename(words[0]), words[1:]
    if name == "jest":
        return "jest"
    if name in ("npx", "pnpm", "yarn"):
        return "jest" if "jest" in rest else None
    if name == "node":
        return "jest" if any(JEST_FILE.search(w) for w in rest) else None
    if name == "npm":
        args = [w for w in rest if not w.startswith("-")]
        if args[:1] == ["test"] or (args[:1] in (["exec"], ["x"]) and "jest" in args):
            return "jest"
        if args[:1] == ["run"] and len(args) > 1 and args[1].startswith("test"):
            # A script this package.json does not have is taken for jest, the careful reading.
            return "jest" if JEST_FILE.search(npm_scripts().get(args[1], "node_modules/.bin/jest")) else "test"
    return None


def stderr_lost(redirects):
    """`2>&1` before stdout goes to a file: stderr stays on the terminal."""
    duplicated = False
    for fd, op, target in redirects:
        if (fd, op, target) == ("2", ">&", "1"):
            duplicated = True
        elif duplicated and fd in ("", "1") and op in (">", ">>", ">|"):
            return True
    return False


def stdout_to_file(redirects):
    return any(op in ("&>", "&>>") or (fd in ("", "1") and (
        op in (">", ">>", ">|") or (op == ">&" and not target.isdigit())))
        for fd, op, target in redirects)


def starts_with_pager(command):
    words = real_words(command["words"])
    if words:
        return os.path.basename(words[0]) in PAGERS
    return bool(command["group"]) and starts_with_pager(command["group"][0][0])


def facts(src, depth=0):
    """The facts above, and `prints`: a jest run whose output reaches this text's own stdout."""
    reader, functions = Reader(src), {}
    pipelines = reader.read()
    found = judge(pipelines, functions, depth)
    return found | (judge(reader.asides, functions, depth) - {"prints"})


def judge(pipelines, functions, depth):
    """The facts of some pipelines. `functions`: the ones defined so far that print a jest run."""
    found = set()
    for pipeline in pipelines:
        jest_before = prints = False  # prints: its output is still in the pipe, not in a file
        for command in pipeline:
            if jest_before and starts_with_pager(command):
                found.add("pager")
            inside = judge_command(command, functions, depth)
            found |= inside - {"prints", "jest"}
            if "jest" in inside:
                jest_before = prints = True
                if stderr_lost(command["redirects"]):
                    found.add("redirect")
            prints = prints and not stdout_to_file(command["redirects"])
        if prints:
            found.add("prints")
    return found


def judge_command(command, functions, depth):
    """One command's facts, and `jest` when it is a jest run or prints one."""
    words, found = real_words(command["words"]), set()
    kind = kind_of(words)
    if kind:
        found.add("test-run")
    if kind == "jest" or (words and functions.get(words[0])):
        found.add("jest")
    inner = inner_source(words, command["heredoc"]) if words and depth < 5 else None
    if inner is not None:
        inside = facts(inner, depth + 1)
        found |= inside | ({"jest"} if "prints" in inside else set())
    if command["group"]:
        inside = judge(command["group"], functions, depth)
        found |= inside
        if command["function"]:
            functions[command["function"]] = "prints" in inside  # it prints when called
        elif not words and "prints" in inside:
            found.add("jest")
    return found


if __name__ == "__main__":
    for fact in sorted(facts(sys.stdin.read()) - {"prints"}):
        print(fact)
