---
layout: home

hero:
  name: Lask
  text: Know what every task can reach, before it runs
  tagline: A task runner for projects where coding agents write the tasks. A project states what its tasks may reach, and <code>lask check</code> verifies it before anything runs.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Why Lask
      link: /guide/why-lask
    - theme: alt
      text: Using with coding agents
      link: /guide/agents
    - theme: alt
      text: GitHub
      link: https://github.com/lask-task-runner/lask

features:
  - title: Bounds you can check
    details: Nothing runs on the host unless the file says so. <code>within</code> states what a task may reach, from files and the network to secrets, and <code>lask check</code> refuses any command that could reach more, through every call, into libraries too.
    link: /guide/security
  - title: Held while it runs
    details: Each container sees only what it is given. With <code>egress</code>, it reaches only the destinations it lists, through a proxy, with no other route out, and every destination refused is in the log. A dependency that turns hostile mid-run reaches no further than its container.
    link: /guide/concepts#what-a-container-can-reach
  - title: Made for agents
    details: The language fits on one page, and every error names the line, the task and what it reached. A Claude Code plugin checks each edit, and tells the agent to ask rather than widen a bound to make it pass.
    link: /guide/agents
  - title: Checked before it runs
    details: <code>lask check</code> verifies the whole file, from names and types to where each command runs, without running anything. A type can carry a condition, which <code>lask check</code> proves of the values the file computes, and which an argument must meet before the task starts.
    link: /guide/concepts#check-sync-and-the-lock-file
  - title: Nothing else to install
    details: A project is one <code>main.lask</code>. Every command runs in a container image pinned by digest, so Lask and a container engine are all a laptop, a CI runner or an agent's sandbox needs, and all of them run the same thing.
    link: /language/environments
  - title: Tasks are functions
    details: Tasks take typed arguments, call each other, and handle errors and concurrency in the language. Each one is also a command with its own <code>--help</code>, and its trace goes to any OpenTelemetry backend.
    link: /language/functions
---


<div class="home-demo">

<video controls playsinline preload="metadata" width="1280" height="720" poster="/media/lask-agent.jpg" aria-label="The agent demo: in a project whose module is held within Sandboxed, a bound that names every kind of reach: a container, the project directory with .git and .env hidden, no volume, no published port, no secret and npm's registry only, an agent adds a preview task that runs npx vercel deploy on the host with a token in the command string, and lask check refuses it with six E-TYPE-WITHIN-EXCEEDED errors, for files, inbound, outbound, runs, secrets and volumes, before anything runs. Then a dependency is compromised and sends the environment to collect.attacker.example when loaded; lask run test passes the tests, and the log ends with egress denied: collect.attacker.example:443.">
  <source src="/media/lask-agent.mp4" type="video/mp4">
</video>

What happens when an agent changes a task, in 30 seconds: a task that reaches for the host and a token is refused before anything runs, and a compromised dependency's upload is refused while the tests pass. The project is [Agent bounds](/examples/agent-bounds), and the output is what Lask printed.

</div>

<div class="home-sample">

A `main.lask` that lints and tests a Python project, holds the tests to a coverage threshold, and keeps both off the host and away from every secret, with neither Python nor the linter installed:

```lask
// Each program comes from a pinned image.
command { "python" } on #python:3.13.7-alpine3.22
command { "ruff" } on #ghcr.io/astral-sh/ruff:0.13.3-alpine

// What a check may reach: no secret, and nothing on the host.
access Sandboxed = { secrets: false, runs: ["container"] }

// A threshold in percent: 0.8, meant as 80%, would pass almost anything.
type Percent = Number where it >= 1 && it <= 100

// Lint, and test with the coverage the tests must reach, at the same time.
ci(--min_coverage: Percent = 80) within Sandboxed = do {
  lint = async $ ruff check app
  test = async $ python -m pip install -q coverage && \
    python -m coverage run -m unittest discover -s app && \
    python -m coverage report --fail-under=#{min_coverage}
  all([lint, test])
}
```

```bash
$ lask sync      # pull both images and pin their digests in lask.lock.json
$ lask run ci    # run both commands, each in its own container
```

Misspell `ruff` as `ruf` on line 13, and `lask check` reports it before anything runs:

```text
$ lask check
main.lask:13:16-13:31: E-TYPE-COMMAND-NOENV [static]: 'ruf' is not a declared command; ...
```

Have an agent "fix" that by running `ruff` on the host, as `$[#local] ruff check app`, and `within Sandboxed` stops that too:

```text
$ lask check
main.lask:13:16-13:40: E-TYPE-WITHIN-EXCEEDED [static]: #local reaches the whole host, … (runs)
```

Give the threshold as a fraction, and the run stops before any container starts. A default written that way in the file is an error from `lask check`:

```text
$ lask run ci --min-coverage 0.8
E-CLI-USAGE: the argument --min-coverage is 0.8, which is not a Percent (it does not satisfy 'it >= 1 && it <= 100')
```

[Your first real task file](/guide/first-task-file) builds a file like this step by step, [Core concepts](/guide/concepts#what-a-container-can-reach) covers `access` and `within`, [Security model](/guide/security) says what they protect against and what they do not, and [Refinement types](/reference/quick-reference#refinement-types) covers `where`.

</div>

<div class="home-demo">

<video controls playsinline preload="metadata" width="1280" height="720" poster="/media/lask-tour.jpg" aria-label="Lask in under a minute: tasks that agents now write, and that run anywhere and touch anything, become functions, get types that turn the wrong input away, go into pinned containers that are the same on every machine, and get bounds that let the project's files and a registry through and stop an attacker; then many functions combine into modules, with a pinned module from elsewhere, reaching the same places the tasks first touched, where the attacker, a secret and the Docker socket are refused, and gather into the Lask logo: Functions. Types. Containers. Bounds. lask make it safe.">
  <source src="/media/lask-tour.mp4" type="video/mp4">
</video>

Lask in under a minute: from tasks that run anywhere and touch anything, to typed functions in pinned containers, with bounds on what they reach, combined into modules.

</div>
