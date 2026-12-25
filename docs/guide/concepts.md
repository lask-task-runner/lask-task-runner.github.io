# Core concepts

This page defines the terms the rest of the documentation uses, one short section each. Each section links to the page that covers its subject in full.

## Project, module and task

A **project** is a directory with a `main.lask` file. Every `lask` command reads that `main.lask`: the one in the current directory, or in the nearest directory above it, so you can run a task from anywhere in the project, `app/` say. Paths in the project, the mount at `/work` and `lask.json` are relative to the directory of `main.lask`, not to where you run `lask`, so a task does the same thing wherever you start it. `--module <path>` names another module, and is not looked for above.

A **module** is one `.lask` file. `main.lask` is the entry module, and it can import other modules by relative path:

```lask
import { lint, test } from "./lib/steps.lask"
```

A **task** is a top-level function that the command line can call. Every top-level function is one, unless it is marked `internal`. There is no separate task syntax: a function that returns a string from a computation and one that deploys a service are declared the same way.

```lask
// Two tasks. The first runs no command, the second runs one.
greeting(--name = "World") = "Hello, #{name}!"
kernel() = $[#alpine:3.22.2] uname -r
```

More: [Functions](/language/functions), [Modules and imports](/language/modules).

## Environments

An **environment** is where a command runs. Lask has three ways to write one, all starting with `#`:

| Written as | Means |
| --- | --- |
| `#alpine:3.22.2` | A container from an image in a registry. A digest works too: `#alpine@sha256:...`. |
| `#./Dockerfile` | A container from an image Lask builds from that Dockerfile. |
| `#local` | The host, outside any container. |

Run options for a container go in braces after the image, such as `#alpine:3.22.2{ memory: "256m", network: "none" }`. An environment with options has the type `Runnable`.

There is **no default environment**. A command that names no environment, and whose program no `command` declaration covers, is an error that `lask check` reports. A command runs on the host only when its environment is `#local`.

An image is always written out after `#` in the source. The result is a value: you can bind it to a name (`python = #python:3.13.7-alpine3.22`), pass it as an argument, keep several in a map and pick one at run time by a string key. What you can't do is build an image name from a string: `$[#alpine:#{tag}]` is a syntax error, and a `String` where an environment belongs is a type error. That is how `lask sync` finds every image a project uses without running anything.

More: [Execution environments](/language/environments).

## Commands and command declarations

A **command** is a line of shell after `$`. Its value is the command's stdout, and a non-zero exit code is an error.

```lask
// Runs in the alpine:3.22.2 image.
alpine_release() = $[#alpine:3.22.2] cat /etc/alpine-release
```

Writing the environment on every command gets repetitive, so a **command declaration** says once where a program comes from:

```lask
command { "go" } on #golang:1.25
command { "git" } on #local

// Runs in the Go image.
build() = $ go build ./...
```

A `$` with no `[...]` looks at the programs its command line calls (`go` above) and runs in the environment declared for them. The spec calls this **dispatch**. It happens when the file is checked, so `lask check` reports a misspelled program name (`E-TYPE-COMMAND-NOENV`) before anything runs. A command line that calls programs from two different environments, such as `ls dist && npm publish` with `ls` on `#local` and `npm` in a container, is an error too (`E-TYPE-COMMAND-CONFLICT`).

`$` has variants: `$*` returns `{code, stdout, stderr}` and never fails on the exit code, `$2` returns stderr. More: [Commands](/language/commands).

## How a command runs

In a container, Lask:

- mounts the project directory (the one holding the entry module) at `/work`, read-write, and makes `/work` the working directory (the run options `base_access` and `base_mount` [narrow or move it](#what-a-container-can-reach));
- runs the command with `/bin/sh`, so the image must contain `/bin/sh`;
- starts the container with the image digest the lock file pins, and removes the container when the command ends.

A `#local` command runs on the host, also in the project directory.

Because each command gets a new container, anything a command leaves outside `/work` is gone by the next one. That includes a package it installed and a server it started in the background. To run several commands in one container, use `with_container`:

```lask
test_api(): String = with_container(#node:24.21.0-alpine3.24{ workdir: "/work/api" }, \(box) -> do {
  $[box] apk add --no-cache curl
  $[box] npm start > /tmp/server.log 2>&1 &
  $[box] npm test
})
```

Every command run with `box` runs in the same container, and Lask removes that container when the body finishes, however it finishes. Each command still gets its own shell, so a `cd` or an `export` doesn't carry over to the next command. Set the working directory and environment variables as run options instead, as `workdir` is set above. More: [Environments](/language/environments).

While a command runs, its output is copied to stderr as the **command log**, one line at a time:

```text
2026-10-08T16:07:52.630Z [#ghcr.io/astral-sh/ruff:0.13.3-alpine:1] $ ruff check --fix app
2026-10-08T16:07:52.790Z [#ghcr.io/astral-sh/ruff:0.13.3-alpine:1] 1| Found 1 error (1 fixed, 0 remaining).
2026-10-08T16:07:53.118Z [#ghcr.io/astral-sh/ruff:0.13.3-alpine:1] exit 0
```

`1|` is the command's stdout and `2|` its stderr. The number after the environment counts commands within one run, which tells concurrent commands apart.

## What a container can reach

By default a container can read and write the whole project directory, and reach any host on the network. Run options narrow that:

```lask
// The project read-only, dist writable, .env hidden, and no network.
node = #node:24.21.0-alpine3.24{
  base_access: { ".": "ro", "dist": "rw", ".env": "none" },
  network: "none"
}
```

`base_access` takes `"rw"`, `"ro"`, `"none"`, or a table of paths like the one above, where `"."` is the project directory and the longest matching path wins. `base_mount` mounts the directory somewhere other than `/work`. `volumes` and `publish` go the other way: they let a container reach more of the host. A volume whose source begins with `.`, as `"./cache:/root/.cache"`, is a path in the project directory, and must stay inside it. A volume of `/`, of `/proc`, `/sys`, `/dev`, `/etc`, `/root` or `/boot`, of the engine's socket or state, such as `/var/run/docker.sock`, or of a directory holding one of them, such as `/var/run`, gives the container what the host has, and Lask takes it as the host itself, as it does `#local`: no `within` admits it, and `lask envs files` marks it `! (host)`.

**`egress`** lets a container reach only the destinations it lists, as `<host>:<port>`:

```lask
curl = #curlimages/curl:8.17.0{ egress: ["example.com:443", "*.github.com:443"] }
```

The container runs on a network with no route out, next to a proxy that Lask starts. The proxy forwards only to what the list names. Lask sets `HTTPS_PROXY` and the other proxy variables, which most tools read, so nothing in the task changes. A program that ignores them reaches nothing at all. Each destination the proxy refuses appears in the command log:

```text
2026-11-06T13:44:15.671Z [#curlimages/curl:8.17.0:1] $ curl -s -o /dev/null -w "%{http_code}" --max-time 5 https://github.com/
2026-11-06T13:44:15.785Z [#curlimages/curl:8.17.0:1] 1| 000
2026-11-06T13:44:15.785Z [#curlimages/curl:8.17.0:1] exit 56
2026-11-06T13:44:15.796Z [#curlimages/curl:8.17.0:1] 2| egress denied: github.com:443
```

`*.github.com` covers `api.github.com` but not `github.com` itself, and the port is always written. `[]` reaches nothing. Leaving `egress` out, or setting it to `null`, leaves the network as it was. `lask sync` pulls the proxy, pinned like any other image. A JVM reads no proxy variable, so [lask-module-tools](/modules/tools/)' `java`, `maven` and `gradle` pass it the proxy themselves, and `node`, `python`, `go`, `maven` and `gradle` export `registry_egress`, the hosts of their default registry:

```lask
$[tools.node.env(egress = tools.node.registry_egress)] npm ci
```

`lask envs files`, `lask envs network` and `lask envs access` list, for each environment a task's commands may run in, the host paths it may read or write and the network it is on, without running anything. `lask envs network` shows what `egress` lists in its `EGRESS` column.

**`within`** states the most a function's commands may reach, and `lask check` refuses the project if any command it can reach could do more. It is written after the return type, or once at the top of a module for every declaration in it:

```lask
within { volumes: false }

build(): String within { files: { ".": "ro", "dist": "rw" }, outbound: false } = do {
  $[node] npm run build
  read_file("dist/manifest.json", node)
}
```

The fields are `files`, `volumes`, `outbound` (what the network may reach), `inbound` (where a port may be published), `secrets` and `runs`; a field left out is not bounded, `false` admits nothing, and an array admits what it lists. `within { outbound: [...] }` takes `egress` entries, and admits a container whose `egress` they all cover: `["*.github.com:443"]` admits `egress: ["api.github.com:443"]`, and no container on the default network. The check follows every function the task calls, in other modules and dependencies too, and an environment passed as an argument is checked where it is passed. A command on `#local` never fits a constraint, since the host cannot be narrowed. A run option the check cannot know without running, such as one read with `get_env`, is an error too (`E-TYPE-WITHIN-UNPROVEN`): a constraint holds only of what is shown to hold. More: [Access constraints](/reference/spec#1011-access-constraints).

What `lask check` accepts is held to its constraints once more as it runs. Just before a command starts, Lask reads what the container is actually given, from the arguments it passes the container engine, and checks it against every constraint that covers the command: those of each function being called, and of the function that wrote the lambda being run. A command that does not fit is not started, and the run ends with `E-RUNTIME-WITHIN-MISSED`, which no `try` catches. A program `lask check` accepted meets this only through a bug in the check itself, so the error asks you to report it. So `within` is enforced by the static check, with this run-time check behind it. `secrets` is the one field checked only statically.

A constraint can be given a name with `access`, and the name written after `within`, so that a task reads by what it may do and several share one definition:

```lask
// No network either way, and nothing on the host.
access Offline = { outbound: false, inbound: false, runs: ["container"] }

build(): String within Offline = $[node] npm run build
```

An `access` declaration is imported and exported like a type alias. It can give `secrets` only as `false`: a list of secrets names the `!!` bindings of one function, so it is written in that function's own `within`.

`lask check` also reads the constraints themselves, apart from what they cover, and warns about two kinds of mistake. `W-WITHIN-EMPTY` means the terms a function is held to admit no command at all: `within { runs: ["local"] } & { outbound: false }` is one, since no constraint that bounds the network fits the host. Write `runs: false` when a function is meant to run nothing, and the warning goes away. `W-WITHIN-REDUNDANT` means a term adds nothing because another term already implies it. That other term may be the module's: under a module `within { outbound: false }`, a function's `within { outbound: ["*.github.com:443"] }` is redundant. Each is a warning, not an error, and `lask check` still passes.

## check, sync and the lock file

`lask check` reads the whole project and reports syntax errors, undefined names, wrong argument counts and types, commands with no environment, values it cannot prove meet the [condition of their type](/reference/quick-reference#refinement-types), and commands that could reach more than a `within` allows. It runs nothing, pulls nothing, and does not need Docker. In a project with [dependencies](#dependencies), it needs `lask sync` to have fetched them once; it never fetches them itself.

`lask sync` pulls every image the project uses, builds every image it has a Dockerfile for, fetches any [dependencies](#dependencies), and writes **`lask.lock.json`**. The lock file records the digest of each image and the content hash of each dependency. Commit it: `run` and `eval` use exactly what it pins, and never pull or build anything themselves. A missing image is an error that tells you to run `lask sync`.

`lask sync <function>` pulls and builds only the images that function uses, and leaves the others alone. It still fetches every dependency.

A Dockerfile that copies files from the project lists them in `inputs`, as files or directories relative to the build context:

```lask
app = #./Dockerfile(inputs = ["package.json", "package-lock.json"])
```

The build gets those files and nothing else, so a `COPY` of any other file fails. When one of them changes, tasks that use the image stop with `E-IO-IMAGE-MISSING` until `lask sync` builds it again, so a task never runs in an image made from old files. The lock file doesn't change with their contents, only with the Dockerfile and the list itself.

A build reaches the network by default, as `docker build` does. A recipe that needs nothing from it can say so, and is built with no network at all:

```lask
app = #./Dockerfile(build_network = "none")
```

It is a different image from the same recipe built online, so a lock written for one is not taken for the other, and `lask envs list` shows it as `#./Dockerfile (no network)`. A build cannot be given `egress`: the steps of a build do not run on a network Lask can place them on.

`lask sync --frozen` fails instead of changing the lock file, which is what you want in CI. See [Running in CI](./ci).

## run, eval, cmd and repl

| Command | Does | stdout |
| --- | --- | --- |
| `lask run <task> [args]` | Runs a task. | Nothing. |
| `lask eval <task> [args]` | Runs a task. | Its return value, as JSON. |
| `lask cmd <program> [args]` | Runs one declared program in its environment, like `lask cmd ruff --version`. | The program's own stdout. |
| `lask repl` | Evaluates expressions you type. | Each result, as you type. |

In all of them, logs, the command log and errors go to stderr. Because `run` keeps stdout empty and `eval` prints only the value, you can pipe one task into another: `lask eval a | lask run b`, where `b` reads `stdin`.

A task's parameters are its command-line arguments. `deploy(target: String, --dry_run = false)` is called as `lask run deploy prod --dry-run`. Positional parameters come first, then keyword parameters by name, and `-` and `_` in names are interchangeable. A `Bool` keyword parameter is a flag: on its own it is `true`, and `--dry-run false` sets it explicitly. Options for `lask` itself, such as `--module`, go before the task name.

A keyword parameter without a default is required. `deploy(--region: String)` must be called with `--region`, and leaving it out is an error before anything runs. Use one for a value that has no sensible default, but that reads better by name than by position.

More: [Documentation and the command line](/language/docs-and-cli), [Input, output and secrets](/language/io-and-secrets).

## Secrets

Mark a parameter or binding as secret with `!!`. Its value is then masked as `***` in the command log, wherever it appears. Masking covers the log only: the value `lask eval` prints and the output a command returns are not masked.

To hand a secret to a container, put it in the container's environment rather than in the command string:

```lask
// The token reaches the container as an environment variable, so it is
// never part of the command string.
internal with_token(token: String): Runnable =
  runnable(#alpine:3.22.2, env = { "API_TOKEN": token })

// Publish, or only say what would happen.
//
// @param dry_run  Report what would happen instead of publishing.
publish(--dry_run = false, --token!!: String = get_env_or("API_TOKEN", "")): String = do {
  log("publishing, dry run: #{dry_run}")
  if (dry_run) { "would publish" } else {
    if (token == "") { fail(error(2, "API_TOKEN is not set")) }
    $[with_token(token)] sh -c 'echo "token has ${#API_TOKEN} characters: $API_TOKEN"'
  }
}
```

```text
$ API_TOKEN=s3cr3t-value lask run publish
2026-10-08T17:01:24.329Z info publishing, dry run: false
2026-10-08T17:01:24.371Z [#alpine:3.22.2:1] $ sh -c 'echo "token has ${#API_TOKEN} characters: $API_TOKEN"'
2026-10-08T17:01:24.532Z [#alpine:3.22.2:1] 1| token has 12 characters: ***
2026-10-08T17:01:24.838Z [#alpine:3.22.2:1] exit 0
$ lask eval publish --dry-run
2026-10-08T17:01:24.256Z info publishing, dry run: true
"would publish"
```

- `runnable(image, env = {...})` sets variables in the container. Lask passes only the variable's name on the `docker` command line, never its value, and the single-quoted `$API_TOKEN` is expanded by the shell inside the container.
- A keyword parameter's default is evaluated before the task starts, even on a dry run that never uses it. With `get_env("API_TOKEN")` as the default, a dry run would fail with `E-RUNTIME-ACCESS: environment variable is not set` when the variable is unset. `get_env_or("API_TOKEN", "")` gives `""` instead, and the task decides what an empty token means. This also covers a CI system that sets the variable to an empty string when the secret is missing.
- Pass secrets through the environment, not as `--token` on the command line, where other processes and your shell history can see them.
- A value of 8 characters or more is masked wherever it appears in the log. A shorter one is masked only where it stands as a word of its own, so a one-letter token doesn't mask that letter inside other words.

### Where a secret goes

Masking hides a secret in the log, not from the machine. Lask hands a command string to the container's shell on its standard input, so the string itself is on no command line. The programs the command runs are another matter: in `$[alpine] echo #{token}`, `echo` is given the token as an argument, and on Linux a container's processes are processes of the host, whose process list every user of the host can read. Lask follows each `!!` value, through every function it is passed to, to the containers it reaches, without running anything, so it can tell you where that happens.

`lask check` warns of a secret in a command string, or in a run option other than a value of `env`:

```lask
// Don't: the token is written into the command.
leak(--token!!: String = get_env_or("API_TOKEN", "")): String = $[#alpine:3.22.2] echo #{token}
```

```text
main.lask:18:65-18:96: W-SECRET-COMMAND-LINE [static]: the secret 'main.lask: leak --token' is in the command string, from which the programs the command runs are given it as arguments, which the host's process list shows; give it in 'env' to a program that reads the variable itself
```

`lask envs secrets` lists every secret, how it reaches a container, and that container's network. `!` marks a secret on a command line, and a container that may send it anywhere:

```text
$ lask envs secrets
SECRET                      CHANNEL        ENVIRONMENT          NETWORK    CHECK  REQUIRED BY
main.lask: publish --token  env API_TOKEN  #alpine:3.22.2{env}  default !  ok     main.lask: publish
main.lask: leak --token     command !      #alpine:3.22.2       default !  —      main.lask: leak
```

**`within { secrets: [...] }`** makes it a rule. It names the secrets a function's commands may be given, by the names they are marked with `!!` — the function's own parameters and bindings, and its module's values — and admits them only in `env`:

```lask
publish(--dry_run = false, --token!!: String = get_env_or("API_TOKEN", "")): String within { secrets: [token] } = do {
  ...
}
```

`lask check` then refuses the project if `token` could reach a command string, a secret it does not name could reach a container, or a name in the list is not a secret binding. `within { secrets: false }` admits none. A function that takes a secret from its caller marks the parameter, `show(v!!: String) within { secrets: [v] }`, and names it by that: a secret keeps every name it is bound to on its way.

The analysis sees only what is marked: a value read with `get_env` that is not bound with `!!` is not followed. A value that has passed through a function that returns a `Bool` or a `Number`, such as `length(token)`, is not a secret any more. More: [Secret flow](/reference/spec#1011-access-constraints).

More: [Input, output and secrets](/language/io-and-secrets), which also covers secret references such as `{vault://secret/app#token}`.

## Dependencies

A project can import modules from another repository. `lask deps add` records a dependency in `lask.json` (a Git URL and a tag or commit, or a URL; without `--rev` it takes the repository's latest release tag), and `lask sync` fetches it into `.lask/` in the project directory and records its hash in the lock file. `import` then refers to it by name:

```bash
lask deps add tools --git https://github.com/lask-task-runner/lask-module-tools.git --rev v0.8.0
```

```lask
import * as tools from "tools"

// The Go version in the image tools.go.env() returns.
go_version() = $[tools.go.env()] go version
```

```text
$ lask sync
...
$ lask eval go-version 2>/dev/null
"go version go1.27.1 linux/arm64\n"
```

Add `.lask/` to `.gitignore`; `lask sync` fetches it again from what the lock pins. A module's command declarations come with it only through `import command { ... } from ...`, so each file says which programs it takes from elsewhere.

To see what a dependency exports, point the help at its entry module. Each dependency is in a directory of `.lask/deps/` named after its hash, which `lask deps list` shows; with a single dependency, a `*` finds it:

```bash
lask run --module .lask/deps/sha256-*/main.lask --help        # its functions
lask run --module .lask/deps/sha256-*/main.lask go --help     # one function's parameters
lask cmd --module .lask/deps/sha256-*/main.lask --help        # the command words it declares
```

The tools module used here also documents itself in its [README](https://github.com/lask-task-runner/lask-module-tools).

More: [External dependencies](/language/dependencies).

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | A static error in the file, found by `check`, `run` or `eval` before any task ran; or a stale lock under `lask sync --frozen`. |
| `2` | The default for other run-time errors. |
| `3` | The default for errors outside the language, such as a missing image or an unreachable Docker daemon. |
| `4` | The command line was wrong: unknown task, missing or mistyped argument. |
| Anything else | A failed command's own exit code, or the code passed to `fail(error(code, ...))`. |

A command that exits with 1 or 4 gives the same code, so read the error code on stderr when the distinction matters. [Troubleshooting](./troubleshooting) explains the error codes.
