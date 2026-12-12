# Why Lask

Lask (lambda + task) is a task runner. You write tasks as typed functions in a `main.lask` file. Each command in a task runs in an environment the file names, usually a container image pinned by digest, and the file can state what each task may reach: files, network destinations, secrets, the host. `lask check` checks the whole file, those bounds included, before anything runs. To use it, you install Lask and a container engine such as Docker.

That matters most where coding agents write and change the tasks. An agent's change to a build or deploy step is code that runs on your machines and in CI, with whatever those can reach. In a Lask project, a change that reaches further than the project allows fails `lask check` before it runs, and widening the bound is itself a change a reviewer sees.

## Where it fits

Make and Taskfile run commands with whatever tools the machine has installed, and check little before they start. Dagger runs every step in a container, but you write the pipeline in Go, Python or TypeScript against its SDK, and run its engine.

Lask sits between them. Steps run in pinned containers, the file is type-checked before anything runs, and the definition is a short file in a small language rather than a program built against an SDK. It is most useful when your tasks take arguments, call each other, need specific tool versions, or run steps in parallel. Make and YAML pipelines tend to push that kind of logic into shell scripts, where nothing checks it before it runs, and where nothing says what a script may reach.

## What you get

### Bounds you can check

`within` states the most a task's commands may reach: which files they may read or write, what the network may reach, which secrets they may be given, and whether they may run on the host. `lask check` follows every call, into libraries too, and refuses the project if any command could reach more, before anything runs:

```lask
node = #node:24.21.0-alpine3.24{
  base_access: { ".": "ro", "dist": "rw" },
  network: "none"
}

access Offline = { outbound: false, runs: ["container"] }

build(): String within Offline & { files: { ".": "ro", "dist": "rw" } } =
  $[node] npm run build
```

Take `network: "none"` off `node`, and the project no longer passes:

```text
main.lask:8:3-8:24: E-TYPE-WITHIN-EXCEEDED [static]: the network is "default", which within Offline of 'build' does not allow (outbound)
```

`egress` limits a container's network to the destinations it lists. It is enforced by where the container is placed, not by what its programs choose to do: the container is on a network with no route out, and its only way out is a proxy Lask runs, which forwards a connection only to a listed destination and logs each one it refuses. So a dependency that turns hostile while a task runs reaches no further than its container:

```text
[#node:24.21.0-alpine3.24:1] exit 0
[#node:24.21.0-alpine3.24:1] 2| egress denied: collect.attacker.example:443
```

`lask envs access` shows, for each environment, what it can reach and what each constraint finds. See [Core concepts](./concepts#what-a-container-can-reach), and [Security model](./security) for what the bounds protect against and what they do not.

### Checked before it runs

`lask check` resolves every name, argument and type, and finds the environment of every command, without running anything or contacting Docker. A type can carry a condition, `type Port = Number where it >= 1 && it <= 65535`: `lask check` proves that the values the file computes meet it, and an argument from the command line is checked before the task starts. Your laptop and CI run the same file, and what passes `lask check` locally is what CI runs. The [VS Code extension](./installation#editor-support) shows the same errors as you type, so you see a typo in the editor before it reaches CI.

### Pinned environments

Each command runs in the environment the file gives it: written on the command as `$[#image]`, or once per program with a declaration. `command { "go" } on #golang:1.25` says that `go` comes from that image, and every `$ go ...` in the file runs there. `lask sync` records each image's digest in `lask.lock.json`, and every machine runs those exact images.

Running on the host is possible, by writing `#local`, but it is never a default. A command whose program has no declared environment is a `lask check` error, so a missing declaration or a misspelled program name doesn't quietly run whatever the host has installed.

### Made for agents

An agent writes Lask well when it can check its own work, and `lask check` is that check: it needs no network and runs nothing, and every error names the line, the task, and, for a bound, what was reached and which field of the bound refused it. The whole language fits on the [Quick reference](/reference/quick-reference), and [llms.txt](https://lask-task-runner.github.io/llms.txt) points an agent at the rest.

The [Claude Code plugin](./agents) runs `lask check` after each edit to a `.lask` file and shows the agent what it reports, and its skill tells the agent that the bounds are yours: when a task needs more than they allow, it is to say so and ask, not widen them.

### A project starts as one file

A directory with a `main.lask` file is a project. There is no scaffolding and no configuration file to start with. The syntax borrows from languages you probably know: C-style braces, `try`/`catch`, `async`/`await`, and TypeScript-like type notation. The whole language and CLI fit on the [Quick reference](/reference/quick-reference), which takes about ten minutes to read.

### Tasks are functions

A task is a function with typed parameters, defaults and a return value. `if`, `case`, `try`/`catch` and `async`/`await` are part of the language, so you don't need `set -e`, `&&` chains or background jobs. Tasks call each other like functions, and modules import tasks and their environments from other projects, pinned by content hash in the lock file.

### Every task has a command line

A task's signature is its command line: calling `release(dry_run = true)` in Lask is the same call as `lask run release --dry-run` from the shell. `--help` and the editor's hover both show the comment above the task, its `@param` and `@example` tags, the inferred return type, and the images the task needs. `lask cmd go test ./...` runs a single declared program in its image, and `lask repl` evaluates expressions.

### Secrets and isolation

A parameter or binding marked secret with `!!`, like `--token!!: String = get_env("TOKEN")`, is masked as `***` wherever its value appears in the command log. An environment variable can hold a reference such as `{vault://secret/aws#secret_key}`, which Lask resolves from the store it names when the task reads it, so the same file works with and without a secret store. HashiCorp Vault, AWS Secrets Manager and Parameter Store, 1Password and the system keychain are supported, each configured the way its own CLI is. Masking covers the log only: a command's captured output and the value `lask eval` prints are not masked.

Containers can be locked down with run options such as `{network: "none", read_only: true, cap_drop: ["ALL"]}`.

Separately, `lask.json` can make a task such as `deploy` ask for a typed confirmation before it runs. That guards against running the wrong task by mistake; it is not a security boundary.

### See what ran

Every command is logged with the environment it ran in and a number that tells concurrent commands apart. `--summary` ends a run with one row per command and how it ended, which is what a CI log is read for afterwards. With `--otlp-endpoint`, or the standard `OTEL_EXPORTER_OTLP_ENDPOINT`, the run's trace and logs go to any OpenTelemetry backend: each function call and each command is a span, so you see what ran at the same time and where the time went. `lask otel serve` runs Grafana on your machine to look at them:

![The trace of a release task in Grafana: test with go vet and go test side by side, then four builds running at the same time, each with its go build command.](/media/otel-trace.png)

The log, the summary and what is sent are masked alike: a `!!` secret is `***` in each. See [Seeing what ran](./observing-runs).

## Not a CI service

Lask is not a build system or a CI service. You keep GitHub Actions, GitLab CI or Jenkins for triggers, permissions and secrets, and your CI job calls `lask run`. The tasks themselves live in `main.lask`, so you can run them locally, and moving to another CI provider means rewriting one step. See [Running in CI](./ci).

## How Lask compares

|  | Lask | make | Taskfile | Dagger |
| --- | --- | --- | --- | --- |
| Checks before running | Names, arguments, types and their conditions, and the bounds on what tasks reach (`lask check`) | None | Schema only | Through the SDK's language |
| Typed task arguments with defaults | Yes: `--name: String = "World"` | No | Untyped variables | Yes, in the SDK's language |
| Where commands run | The environment the file names; host only with `#local` | The host | The host | Containers |
| Bounds on what a task reaches | Files, volumes, network destinations, ports, secrets and the host, stated in the file and checked before running (`within`) | None | None | What each container is given, in the SDK; no bound checked across the pipeline |
| Concurrency | `async` / `await` | `-j`, per target | `deps` run in parallel | Implicit in the DAG |
| Reuse across projects | Module imports, pinned by hash | `include` | `includes` | Git modules |
| Incremental rebuilds | No | File targets | Checksum or timestamp | Content-addressed cache |
| Written in | A small typed language | Makefile | YAML | Go, Python or TypeScript |
| What you install | Lask and Docker | make, and every tool a task uses | One binary, and every tool a task uses | The Dagger CLI, Docker, and an SDK toolchain |

## When to use something else

- If your tasks are mostly "rebuild only what changed" over files, use make or a build system such as Bazel. Lask does not track whether files are up to date.
- If you need artifact caching at build-system scale, or want to write the pipeline in Go or TypeScript with a full SDK, Dagger goes further than Lask. In exchange, you run its engine and maintain code against its SDK.
- If every task is a single command with no arguments, a Makefile is shorter.
- If you need to contain code you do not trust at all, Lask is only as strong as the container engine it uses. Run the engine in a VM, or use a sandboxing runtime such as gVisor, and let Lask decide what each container is given. [Security model](./security) lists what else is outside what Lask bounds.

## Status

Lask is before 1.0. Every feature is experimental until then, and breaking changes are still possible. The [compatibility policy](/reference/compatibility) says what "stable" will mean after 1.0. Feedback in [GitHub Discussions](https://github.com/lask-task-runner/lask/discussions) helps decide what becomes stable.
