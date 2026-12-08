# Security model

Lask bounds the commands a project runs. A `main.lask` can state what its tasks may reach, `lask check` verifies from the file that every command stays inside that, and the container engine holds each command to it while it runs. This page says what that protects against, what it does not, and how to set a project up when agents write its tasks.

In short: Lask makes what a task can reach a property of the file, checked before anything runs, and keeps a command from reaching past it while it runs. It does not make the file trustworthy, the images safe, or the destinations you allow harmless.

## The model

- **The bounds are in the file.** `within` on a module, a function or a value states the most its commands may reach, and `access` names a bound to reuse. A bound has six fields: `files` (the project directory, by path, `rw`, `ro` or `none`), `volumes` (other host paths and named volumes), `outbound` (no network, the `egress` destinations listed, or any), `inbound` (where ports may be published), `secrets` (which `!!` secrets, and only in `env`) and `runs` (`container`, `local` or neither). A field left out is not bounded. See [Core concepts](./concepts#what-a-container-can-reach) and [spec 10.11](/reference/spec#1011-access-constraints).
- **`lask check` verifies them.** It follows every call, into imported modules too, and reads what each command's environment reaches from its run options, without running anything. A command that reaches further is `E-TYPE-WITHIN-EXCEEDED`; one whose reach depends on something only a run can know, such as an option read with `get_env`, is `E-TYPE-WITHIN-UNPROVEN`. A bound holds only of what is shown to hold it. `lask run`, `eval`, `cmd` and the editor make the same check first, so a file that fails it runs nothing.
- **The engine enforces them.** A container sees the files mounted into it and the network it is placed on, whatever its programs do. A container given `egress` is placed on a network with no route out, beside a proxy Lask runs that forwards a connection only to a listed `<host>:<port>` ([spec 10.12](/reference/spec#1012-egress)).
- **Each command is checked again as it starts**, against the arguments the engine client is actually given. One that does not fit, which only a fault in the static check could let through, does not start (`E-RUNTIME-WITHIN-MISSED`).

The bound is a property of where a command runs, not of its text. What a shell command does inside its container, whatever it interpolates, stays inside what that container is given.

## What it protects against

| Threat | What Lask does |
| --- | --- |
| A task, written by a person or an agent, that reaches the host, a secret, a host path or the network beyond what the project allows | `lask check` refuses it before anything runs, and names the bound, the task, the line and what it reaches. |
| A command whose program is not declared, or is misspelled, running whatever the host has | A command with no environment is an error, never the host. The host is reached only by writing `#local`, which `runs: ["container"]` refuses. |
| A compromised dependency, or a program an agent was tricked into running, sending data away while a task runs | With `egress`, the container reaches only the destinations listed, through the proxy: no other address, no name resolution outside the container, no UDP, and not the host. Loopback and link-local addresses, such as a cloud's metadata endpoint `169.254.169.254`, are refused unless listed by address. Each refused destination is written into the command's log as `egress denied: <host>:<port>`. |
| A container given the host through a mount | A volume that gives what the host has — `/`, `/proc`, `/sys`, `/dev`, `/etc`, `/root`, the container engine's socket or state, or a directory holding one — is counted as running on the host, so any bound on `files`, `volumes`, `outbound` or `inbound`, or `runs: ["container"]`, refuses it. |
| A container given privileges | The language has no run option for a privileged container, a device, an added capability or a namespace of the host: `privileged`, `cap_add`, `devices` and the like are `E-TYPE-ENV-CONSTRUCT`. |
| A secret leaking into logs | A `!!` secret is masked as `***` in the command log, the run summary and what is sent to OpenTelemetry. A secret written into a command string is on the program's command line, which other users of the host can read; `lask check` warns of it (`W-SECRET-COMMAND-LINE`), and a bound on `secrets` refuses it. |
| An image or a module changing under you | Images are pinned by digest and modules by content hash in `lask.lock.json`. `run` never pulls; `lask sync --frozen` fails rather than changing the lock. |

## What it does not protect against

**A project with no bound, or a bound that leaves something out.** Only what a `within` covers is checked, and `lask check` passes a module that has none without a word. Without one, a container reaches the project directory read-write and Docker's default network, which reaches anywhere. Within one, each kind of reach — `files`, `volumes`, `outbound`, `inbound`, `secrets`, `runs` — is bounded only if the bound gives it: `{ runs: ["container"], outbound: [...] }` still lets a task mount your home directory as a volume. Put a `within` on the module, and give it every field.

**Values that are not marked as secrets.** A secret is a value bound to a name marked `!!`. A token read with `get_env` and passed straight into an environment's `env`, or into a command, is to Lask a string like any other: `secrets: false` does not refuse it, and the log does not mask it. Bind every credential to a `!!` name where it is read.

**Changes to the bounds themselves.** A bound is code in the repository. Whoever, or whatever, can edit `main.lask` can widen it, and Lask has no policy that lives outside the file. What Lask changes is that widening is visible: it is a change to a `within` or an `access` line, or to an environment's options, in the diff, rather than a command that quietly does more. Review changes to `.lask` files, `lask.json` and `lask.lock.json` as you review changes to CI configuration, and make CI run `lask check` itself.

**What the allowed destinations accept.** `egress` decides where a connection may go, not what is sent there, and the proxy does not decrypt TLS. A destination that accepts uploads — a package registry you can publish to, a code host, an object store — is a way out for whatever the container can read. List the narrowest destinations a task needs, and give a task that needs credentials for one only those credentials.

**What a container is given.** A program in a container can read and change everything mounted into it: by default, the whole project directory, `.env` files and `.git` included, and it can use any secret it is given, against any destination it may reach. Narrow the files with `base_access` (`{ ".": "ro", "dist": "rw", ".git": "none", ".env": "none" }`), and give secrets only to the tasks that need them. Changing the project's files is itself a way to reach the host later, through code that git, a later `#local` command, an editor or a person runs: a hook written into `.git/hooks` runs at the next checkout. Hiding `.git` closes that one, and a read-only project directory closes the rest.

**The contents of an image.** A digest makes every machine run the same image, not a safe one. Choose images as you would choose dependencies.

**The container engine and the kernel.** A container is the engine's isolation, and Lask is no stronger than it. A kernel vulnerability, or a rootful engine's daemon, is outside what Lask can bound. For code you do not trust at all, run the engine itself in a VM or use a sandboxing runtime such as gVisor.

**Commands on the host.** A command in `#local`, where a bound allows it or no bound covers it, runs with your privileges and reaches what you can.

**`lask sync`.** A bound covers the commands of a program. `sync`, which pulls images, fetches modules and builds recipes, runs no task and is not bounded; a recipe is built with the network unless it gives `build_network = "none"`.

**Anything not run through Lask.** Lask bounds what goes through `lask run`, `eval` and `cmd`. An agent with a shell can run `npm install` on the host directly. Give the agent its own limits as well: its tool permissions, and a sandbox where its runtime has one. The [Claude Code plugin](./agents) reminds the agent to go through Lask; it does not stop it.

**Where a port is reached from.** `inbound` bounds the host addresses a port is published on, not who connects to it.

## Setting up a project that agents change

1. **Bound the module.** Hold every task to what the tasks need together, and narrow each task to what it needs alone. A function's `within` can narrow the module's, never widen it:

   ```lask
   token!!: String | Null = find_env("DEPLOY_TOKEN")

   // What any task here may reach. Every field is given: one left out is not
   // bounded. Only the token may be given, and only in env.
   access Sandboxed = {
     runs: ["container"], files: { ".": "rw", ".git": "none", ".env": "none" },
     volumes: false, inbound: false,
     outbound: ["registry.npmjs.org:443", "api.example.com:443"]
   }
   within Sandboxed & { secrets: [token] }

   npm = #node:24.21.0-alpine3.24{
     egress: ["registry.npmjs.org:443"],
     base_access: { ".": "ro", "dist": "rw", ".git": "none", ".env": "none" }
   }
   api = #alpine:3.22.2{
     egress: ["api.example.com:443"],
     base_access: { ".": "ro", ".git": "none", ".env": "none" },
     env: { "TOKEN": token }
   }

   // Tests get no secret and npm's registry only.
   test() within { secrets: false, outbound: ["registry.npmjs.org:443"] } =
     $[npm] npm test
   deploy() =
     $[api] sh -c 'wget --header "Authorization: Bearer $TOKEN" https://api.example.com/deploy'
   ```

   Changing `test` to run in `api` fails `lask check`, and so does a new environment that reaches more of the network or the files than the bound gives. An `access` declaration gives `secrets` only as `false`, since the secrets a bound names are bindings of the code it covers, so the token is named in the module's `within` itself.

2. **Give each environment only its network.** `egress: [...]` with the destinations its programs need, or `network: "none"`. A bound on `outbound` makes `lask check` hold you to it.

3. **Narrow the files.** `base_access: { ".": "ro", "dist": "rw", ".git": "none", ".env": "none" }` on each environment, and a `files` field in the bound that holds them to it.

4. **Review the bounds.** Require review, for example with `CODEOWNERS`, of `*.lask`, `lask.json` and `lask.lock.json`. `lask envs access` and `lask envs secrets` show, for each environment, what it reaches and what the bounds find, which is what a reviewer needs to read.

5. **Check in CI.** `lask sync --frozen`, then `lask check`, then the tasks. A change that widens a bound fails nowhere by itself, so the review in step 4 is what catches it; a change that reaches past one fails here.

6. **Point the agent at Lask.** Install the [Claude Code plugin](./agents), which asks you before an edit changes a bound, or give another agent the [index for agents](https://lask-task-runner.github.io/llms.txt). Let it run `lask check` and `lask run`, keep its permission to run other commands narrow, and do not let it both edit `.lask` files and run tasks without asking: then it can change a bound and run under the changed one with nobody looking.

## Reporting a problem

A command that reaches past a bound `lask check` accepted, a way out of `egress`, or a secret shown unmasked is a security problem. Please report it privately, as [SECURITY.md](https://github.com/lask-task-runner/lask/blob/dev/SECURITY.md) describes, not in an issue.
