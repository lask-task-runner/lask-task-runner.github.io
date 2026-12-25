# Troubleshooting

This page explains how to read a Lask error, then lists the errors newcomers meet most often, with the message you will see and what to do about it.

## Reading an error

An error found by `lask check`, or before a task starts, names the file, the line and column, the error code, and the stage that found it:

```text
main.lask:5:19-5:20: E-TYPE-MISMATCH [static]: type mismatch
  expected: Bool
  actual:   Number
```

An error during a run gives the code and message, then the chain of calls that led to it, innermost first:

```text
E-RUNTIME-COMMAND-NONZERO: ...
stack trace (innermost first):
  at lint (main.lask:11:10)
  at ci (main.lask:17:3)
```

Each line is a function, with the line and column in it where the failure was: in the innermost one, the expression that failed, and in the others, the call it came out of. A function you didn't name is shown by what made it: `async` for the work an `async` started, `lambda` for `\(x) -> ...`, and `try` or `finally` for those blocks.

The code tells you what kind of problem it is:

- `E-SYNTAX-`: the file doesn't parse. Every command that reads the file reports it.
- `E-NAME-`: a name that isn't defined, or is defined twice. Found by `check`, and by `run` and `eval` before they start.
- `E-TYPE-`: a type mismatch, a wrong argument, a command with no environment, a condition (`where`) not proven, or a `within` bound exceeded. Found by `check`, and by `run` and `eval` before they start.
- `E-MODULE-`: an import or dependency can't be resolved, or the lock is out of date. Found by `check` and `sync`.
- `E-CLI-`: the `lask` command line is wrong. Any `lask` command can report it.
- `E-IO-`: something outside the language failed: an image, Docker, a file, stdin, a secret store. Found by `sync`, `run` and `eval`.
- `E-RUNTIME`: a command failed, `fail` was called, or a built-in got a bad value. Found by `run` and `eval`.
- `W-`: a warning. It doesn't change the result or the exit code.

`lask check` reports every error of the same kind it finds, but an earlier kind can hide a later one: fix the undefined names, and type errors may appear on the next run. The full list of codes is in [chapter 14 of the specification](/reference/spec#14-error-system), and the exit codes are on [Core concepts](./concepts#exit-codes).

## Images and Docker

### "is not pinned in lask.lock.json"

```text
E-IO-IMAGE-MISSING: image 'rancher/cowsay' is not pinned in lask.lock.json; run 'lask sync'
```

The file names an image the lock file doesn't have yet: you added it, or changed its tag. Run `lask sync`. `run` and `eval` never pull images themselves.

### "is not in the cache"

```text
(no location): E-MODULE-UNRESOLVED [static]: dependency 'tools' is not in the cache; run 'lask sync'
```

A dependency in `lask.json` hasn't been fetched on this machine yet, which is the case after every fresh clone. Run `lask sync`. `check`, `run` and `eval` never fetch dependencies themselves.

### "is not on the Docker daemon"

```text
E-IO-IMAGE-MISSING: image 'rancher/cowsay' (pinned as rancher/cowsay@sha256:5dab61268bc1...) is not on the Docker daemon; run 'lask sync'
```

The lock pins the image, but this machine doesn't have it: a fresh clone, a new CI runner, or images removed with `docker image prune`. `lask sync` pulls it by the pinned digest.

### "is not materialized"

```text
E-IO-IMAGE-MISSING: image for recipe 'Dockerfile' is not materialized; run 'lask sync'
```

The image comes from a Dockerfile, and this machine hasn't built it in its current form. The Dockerfile or a file in its `inputs` changed, you upgraded [to Lask 0.26](./migration/to-0.26), or it was never built here. Run `lask sync`.

### `COPY` fails with "not found" during sync

```text
ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ...: "/requirements.txt": not found
note: a build is given only the files the recipe's 'inputs' name, as #./Dockerfile(inputs = ["package.json"]) (spec 10.2)
```

The Dockerfile copies a file that its environment doesn't list. Add it: `#./Dockerfile(inputs = ["requirements.txt"])`. The path is relative to the build context, which is the Dockerfile's directory unless `context` names another.

### "not found" during sync

```text
#ghcr.io/astral-sh/ruff:0.6.9-alpine: E-IO-IMAGE-MISSING: Error response from daemon: failed to resolve reference "ghcr.io/astral-sh/ruff:0.6.9-alpine": ghcr.io/astral-sh/ruff:0.6.9-alpine: not found
```

The registry has no image with that name or tag. The reason is on the image's progress line; the summary table at the end shows only `failed: E-IO-IMAGE-MISSING`, and `lask sync` exits with code 3. `lask check` can't catch this, because it doesn't contact the registry; it only checks that every command has an environment. Look up the right tag on the image's registry page.

A failed `lask sync` leaves the images in `lask.lock.json` as they were, and its summary says `lask.lock.json unchanged`. If you replaced a working tag with a bad one, the old tag's pin is still there.

### "cannot reach the Docker daemon"

```text
E-IO-ENV-RESOLVE: cannot reach the Docker daemon: failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running: ...
```

Docker isn't running, or the `docker` command can't reach it. Start Docker Desktop or the Docker service, and check that `docker info` works in the same shell. Tasks that run no command, and `lask check`, work without Docker.

### No such file: /bin/sh {#no-such-file-bin-sh}

```text
[#ghcr.io/astral-sh/ruff:0.13.3:1] 2| docker: Error response from daemon: ... exec: "/bin/sh": stat /bin/sh: no such file or directory
[#ghcr.io/astral-sh/ruff:0.13.3:1] exit 127
```

Lask runs every command with `/bin/sh` in the container, and this image has no shell. Minimal ("distroless" or `scratch`-based) images often contain only the tool's binary. Use a variant that has a shell, usually tagged `-alpine`, `-slim` or with a distribution name. For Ruff, `ghcr.io/astral-sh/ruff:0.13.3-alpine` works and `ghcr.io/astral-sh/ruff:0.13.3` doesn't.

### A platform warning on Apple silicon

```text
2| WARNING: The requested image's platform (linux/amd64) does not match the detected host platform (linux/arm64/v8) and no specific platform was requested
```

The image is built only for `linux/amd64`, so Docker runs it under emulation. It works, more slowly. To state the platform and remove the warning, add it to the image: `#rancher/cowsay(platform = "linux/amd64")`, then run `lask sync`.

### `Exec format error` on ARM Linux

```text
2| WARNING: The requested image's platform (linux/amd64) does not match the detected host platform (linux/arm64/v8) and no specific platform was requested
2| [FATAL tini (7)] exec /bin/sh failed: Exec format error
```

The image is built only for `linux/amd64`, and Docker Engine on Linux, unlike Docker Desktop, does not come with emulation. Use an image that is also published for `linux/arm64`, or install the emulator, as [Docker's documentation](https://docs.docker.com/build/building/multi-platform/#qemu) describes:

```bash
$ docker run --privileged --rm tonistiigi/binfmt --install amd64
```

It lasts until the machine restarts.

## Commands

### A command fails and "wrote nothing to stderr"

```text
E-RUNTIME-COMMAND-NONZERO: the command exited with code 1 and wrote nothing to stderr; its output is in the command log
stack trace (innermost first):
  at lint (main.lask:11:10)
```

When a `$` command exits with a non-zero code, the error message is the command's stderr. Many tools, linters especially, print their findings on stdout and nothing on stderr, so the error can only point you to the command log above it, where the output is. A program that catches the error with `try` sees an empty `message`. To put it in the error, run the command with `$*` and fail with your own message, as in [Your first real task file](./first-task-file#step-5-a-readable-failure).

### "is not a declared command"

```text
main.lask:8:16-8:52: E-TYPE-COMMAND-NOENV [static]: 'pyhton' is not a declared command; declare it with `command { "<name>" } on <environment>`, import it with `import command { "<name>" } from "<module>"`, or give the environment explicitly with $[...]
```

A `$` command with no `[environment]` runs where a `command` declaration says its program comes from, and nothing declares this program. Either it's a typo, as here, or the declaration is missing. Lask never falls back to running it on the host.

### "which are not known to be one environment"

```text
main.lask:14:14-14:40: E-TYPE-COMMAND-CONFLICT [static]: this command runs both 'git' (#local) and 'go' (#golang:1.25), which are not known to be one environment; ...
```

One command line calls programs declared in different environments. A command runs as one process in one place, so split it into two commands, or write the environment explicitly with `$[...]`.

### "unexpected" on a line with a command

```text
main.lask:6:7: E-SYNTAX-UNEXPECTED-TOKEN [syntax]: unexpected =
```

A `$` command takes the rest of its line, closing brackets included. `passed($* ruff check app)` sends `ruff check app)` to the shell and leaves the call unclosed; the note under the error says so. Brace the command, `passed($*{ ruff check app })`, so that it ends at its closing brace, or put it on a line of its own, bound to a name (`r = $* ruff check app`), and use the name. For the same reason, a `//` comment after a command is passed to the shell.

## The language

### "Lask has no return"

```text
main.lask:2:18: E-SYNTAX-UNEXPECTED-TOKEN [syntax]: Lask has no return: the value of a block is its last statement; choose between values with if/else, case, or c ? a : b
```

There is no `return`. A function's value is the value of its body, and a block's value is its last statement. To stop when something is wrong, fail: `if (token == "") { fail(error(2, "no token")) }`. To choose a value, put the rest of the function in the `else`:

```lask
release(--dry_run = false): String = do {
  if (dry_run) { "skipped" } else {
    $[#local] ./release.sh
    "released"
  }
}
```

### "an if without else is null when its condition is false"

```text
main.lask:2:3-2:29: E-TYPE-MISMATCH [static]: an if without else is null when its condition is false, and Null does not conform to String; add an else block
```

An `if` without `else` gives `null` when its condition is false, so its type is `String | Null`, not `String`. Add the `else` the function needs, or declare the result `String | Null` if absence is a real answer.

### "expected: Void, actual: Null"

You wrote `else { null }`, or a branch that ends in `null`, where the other branch returns nothing, such as a `log` call:

```lask
note(--verbose = false): Void =
  if (verbose) { log("verbose") } else { null }
```

```text
main.lask:2:42-2:46: E-TYPE-MISMATCH [static]: type mismatch
  expected: Void
  actual:   Null
```

`Void` is the type of "no value", such as what `log` returns. `null` is a value, of type `Null`. Leave the `else` out, or write an empty block, `else {}`: either is a `Void` branch.

### A type mismatch on a parameter you didn't annotate

```lask
release(--dry_run = "no"): String =
  dry_run == 1 ? "skipped" : "released"
```

```text
main.lask:2:3-2:15: E-TYPE-MISMATCH [static]: type mismatch
  expected: String
  actual:   Number
```

A keyword parameter without a type annotation gets its type from its default. `--dry_run = "no"` makes `dry_run` a `String`, so comparing it with a number is the error, and the message points at the comparison. Change the default (`--dry_run = false`), or annotate the parameter (`--dry_run: Bool = false`) so a wrong default is the error instead.

### "is not proven to satisfy"

```lask
type Count = Number where it >= 0 && is_integer(it)

previous(n: Count): Count = n - 1
```

```text
main.lask:3:29-3:34: E-TYPE-REFINEMENT-UNPROVEN [static]: the result of previous is not proven to satisfy 'it >= 0 && is_integer(it)': it does not when n is 0
```

A `where` refinement is proved: `lask check` asks the prover to show that every value entering the type satisfies the condition, and a place it cannot show is an error. When it finds values under which the condition breaks, it names them, here `n is 0`. Handle that case where the value enters, `n > 0 ? n - 1 : 0`, or narrow what comes in, `n: Number where it >= 1 && is_integer(it)`. When the property holds but the prover cannot show it, such as a value a command prints, or a quotient, write the refinement as `where!!`: it is assumed, checked at run time, and only reported when no value could ever satisfy it, as the warning `W-REFINEMENT-REFUTED`. → [Refinement types](/reference/quick-reference#refinement-types)

### "environment variable is not set"

```text
E-RUNTIME-ACCESS: environment variable is not set: 'API_TOKEN'
```

`get_env("API_TOKEN")` fails when the variable is unset. As a parameter default, it is evaluated even when the task returns early, so a dry run fails too. Use `get_env_or("API_TOKEN", "")` and decide in the task what an empty value means; [Core concepts](./concepts#secrets) shows the pattern for a secret.

## The command line

### Usage errors

All of these exit with code 4, before anything runs:

```text
E-CLI-USAGE: no such function: 'hellp'
E-CLI-USAGE: keyword argument '--target' needs a value
E-CLI-USAGE: missing keyword argument: '--target'
E-CLI-USAGE: keyword argument '--fix' 'maybe' does not fit the parameter type: expected Bool, got String
E-CLI-USAGE: unknown keyword argument: '--fixx'
E-CLI-USAGE: too many positional arguments: expected 0, got 1
E-CLI-USAGE: the argument --port is 0, which is not a Port (it does not satisfy 'it >= 1 && it <= 65535')
```

`lask run --help` lists the tasks and `lask run <task> --help` shows a task's parameters. A keyword parameter declared without a default, such as `--target: String`, must be given. A `Bool` parameter is a flag: `--fix` on its own is `true`, and `--fix false` or `--fix=false` sets it to `false`. Options for `lask` itself, such as `--module`, go before the task name; everything after it belongs to the task.

### "no main.lask in this directory or any directory above it"

```text
E-CLI-USAGE: no main.lask in this directory or any directory above it; a Lask project is a directory with a main.lask file, and --module names another entry module
```

`lask` looks for `main.lask` in the current directory, then in each directory above it. None of them has one, so you are outside any Lask project. Change into the project, create its `main.lask`, or pass `--module <path>` to name the module. A `--module` that names no file is `E-CLI-USAGE: no such module: <path>`.

### `lask` starts and nothing happens

A task that uses `stdin` reads it to the end before it starts, so it can use what was piped in. If stdin is open and nothing writes to it, which happens when another program or a script starts `lask`, the task waits. Add `</dev/null` to the command. A task that never refers to `stdin` doesn't read it, so this doesn't happen to it.

### `--frozen` fails in CI

```text
E-MODULE-LOCK-STALE: the images in the lock file are out of date (--frozen)
```

`main.lask` names an image that `lask.lock.json` doesn't pin, or a Dockerfile or its `inputs` list changed. Run `lask sync` locally and commit the lock file.

With a function name, `--frozen` also reports images the function doesn't use:

```text
E-MODULE-LOCK-STALE: the lock file is out of date on images 'lint' does not use: Dockerfile (--frozen); run 'lask sync'
```

Run `lask sync` without a name: `lask sync lint` leaves the entries of the other images as they are, so it wouldn't fix this.

## Concurrency

### W-ASYNC-UNAWAITED

```text
W-ASYNC-UNAWAITED: the async at main.lask:31:7 was never awaited; it was waited for at the end of the run and completed
```

A task started with `async` was never awaited, usually because an earlier `await` failed and the task stopped there. Lask waits for it before exiting and reports it. If it completed, that is all. If it failed, the run fails with its error and exit code, even when the task itself succeeded, so a failure nobody awaited is never lost. To start something whose failure does not matter, catch it where it starts: `async try { ... } catch (e) { null }`.

It is expected when you `await` handles in turn, as [Your first real task file](./first-task-file#step-5-a-readable-failure) describes. `all([a, b])` stops at the first failure without this warning: it stops the other steps, and the log shows them as `killed`.

## Getting help

Ask in [GitHub Discussions](https://github.com/lask-task-runner/lask/discussions), or open an [issue](https://github.com/lask-task-runner/lask/issues) if Lask did something its documentation says it shouldn't.
