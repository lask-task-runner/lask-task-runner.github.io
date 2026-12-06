---
layout: home

hero:
  name: Lask
  text: Tasks in pinned containers, checked before they run
  tagline: Tasks are typed functions in one file. Their commands run in container images pinned by digest, the same on your laptop and in CI, and never on the host unless the file says so.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Why Lask
      link: /guide/why-lask
    - theme: alt
      text: GitHub
      link: https://github.com/lask-task-runner/lask

features:
  - title: Tasks are functions
    details: Tasks take typed arguments, call each other, and handle errors and concurrency in the language. Each one is also a command with its own <code>--help</code>.
    link: /language/functions
  - title: Checked before it runs
    details: <code>lask check</code> verifies the whole file, from names and types to where each command runs, before anything runs. Your editor shows the same errors as you type. A type can carry a condition, which <code>lask check</code> proves of every value the file makes, and which a value from the command line meets before the task starts.
    link: /guide/concepts#check-sync-and-the-lock-file
  - title: Nothing else to install
    details: A project is one <code>main.lask</code>. Every command runs in a container image pinned by digest, so Lask and a container engine are all a laptop or a CI runner needs, and both run the same thing.
    link: /language/environments
  - title: Bounds you can check
    details: Nothing runs on the host unless the file says so. <code>within</code> states what a task may reach, from files and the network to secrets, and <code>lask check</code> refuses any command that could reach more, in a library too.
    link: /guide/concepts#what-a-container-can-reach
  - title: See what ran
    details: Every command is logged, secrets masked. <code>--summary</code> ends a run with what ran and how it ended, and its trace and logs go to any OpenTelemetry backend, or to Grafana on your machine with <code>lask otel serve</code>.
    link: /guide/observing-runs
  - title: Reusable
    details: Import tasks, and the environments they run in, from other projects. The lock file pins each one.
    link: /language/dependencies
---


<div class="home-demo">

<video controls playsinline preload="metadata" width="1280" height="720" poster="/media/lask-tour.jpg" aria-label="Lask in under a minute: tasks that run anywhere and touch anything become functions, get types that turn the wrong input away, go into pinned containers that are the same on every machine, and get bounds that let the project's files and a registry through and stop an attacker; then many functions combine into modules, with a pinned module from elsewhere, reaching the same places the tasks first touched, where the attacker, a secret and the Docker socket are refused, and gather into the Lask logo: Functions. Types. Containers. Bounds. lask make it simple.">
  <source src="/media/lask-tour.mp4" type="video/mp4">
</video>

Lask in under a minute: from tasks that run anywhere and touch anything, to typed functions in pinned containers, with bounds on what they reach, combined into modules.

</div>

<div class="home-sample">

A `main.lask` that lints and tests a Python project, with neither Python nor the linter installed:

```lask
// Each program comes from a pinned image.
command { "python" } on #python:3.13.7-alpine3.22
command { "ruff" } on #ghcr.io/astral-sh/ruff:0.13.3-alpine

// What a check may reach: no secret, and nothing on the host.
access Sandboxed = { secrets: false, runs: ["container"] }

// Which test files to run: a pattern that names no Python file finds no test.
type TestFiles = String where ends_with(it, ".py")

// Lint and test at the same time.
ci(--tests: TestFiles = "test_*.py") within Sandboxed = do {
  lint = async $ ruff check app
  test = async $ python -m unittest discover -s app -p "#{tests}"
  all([lint, test])
}
```

```bash
$ lask sync      # pull both images and pin their digests in lask.lock.json
$ lask run ci    # run both commands, each in its own container
```

Misspell `python` as `pyhton` on line 14, and `lask check` reports it before anything runs:

```text
$ lask check
main.lask:14:16-14:66: E-TYPE-COMMAND-NOENV [static]: 'pyhton' is not a declared command; ...
```

Run `ruff` on the host instead, as `$[#local] ruff check app`, and `within Sandboxed` stops that too:

```text
$ lask check
main.lask:13:16-13:40: E-TYPE-WITHIN-EXCEEDED [static]: #local reaches the whole host, which within Sandboxed of 'ci' does not allow (runs)
```

Give `--tests` a pattern that is not a Python file, and the run stops before any container starts. A default in the file that is not one is an error from `lask check`:

```text
$ lask run ci --tests test_api
E-CLI-USAGE: the argument --tests is "test_api", which does not satisfy 'ends_with(it, ".py")'
```

[Your first real task file](/guide/first-task-file) builds a file like this step by step, [Core concepts](/guide/concepts#what-a-container-can-reach) covers `access` and `within`, and [Refinement types](/reference/quick-reference#refinement-types) covers `where`.

</div>
