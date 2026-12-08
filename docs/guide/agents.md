# Using Lask with coding agents

Coding agents write and change tasks now: a build step, a test target, a deploy script. Lask gives you two things there. Whatever an agent writes is checked by `lask check` before anything runs, against the bounds the project declares on what tasks may reach. And an agent works well with it: the language fits on one page, and every error names the line, the task and what was wrong, which is what an agent needs to fix it on the next try.

This page sets up an agent to work that way. [Security model](./security) says what the bounds protect against, and what they do not.

## Claude Code

The Lask repository is a Claude Code plugin marketplace. In Claude Code:

```text
/plugin marketplace add lask-task-runner/lask
/plugin install lask@lask
```

From a terminal, the same is `claude plugin marketplace add lask-task-runner/lask` and `claude plugin install lask@lask`. Add `--scope project` to the install to record it in the project's `.claude/settings.json`, so that everyone working on the project gets it. A marketplace that is not Anthropic's does not update itself: run `claude plugin marketplace update lask` for a newer plugin.

The plugin has four parts:

- **A skill** that teaches the agent the loop — look with `lask run --help` and `lask envs access`, edit, `lask check`, `lask sync` when images change, then `lask run` — and the parts of the language that catch people out. It also tells the agent that the bounds are yours: when `lask check` refuses a task as `E-TYPE-WITHIN-EXCEEDED`, the agent is to say what the task needs and ask, never widen a `within` or an `access`, add `#local`, a volume, an `egress` entry or a secret to make it pass.
- **A question before a bound changes.** When the agent is about to edit a `.lask` file in a way that adds or removes a line about what tasks may reach — one naming a bound, `#local`, or a run option that widens reach, such as a volume or an `egress` entry — Claude Code asks you, with those lines, whether to make the edit. Removing a `within` counts: it widens every task it held. This part needs `jq`.
- **A check after each change.** When the agent writes a `.lask` file, or runs a shell command that names one, the plugin runs `lask check` on the project and shows the agent what it reports. A file that does not pass runs nothing, so the agent sees the problem at once, not when a task fails later.
- **A reminder before running a declared program directly.** When the agent is about to run on the machine a program that `main.lask` runs in a container, such as `npm install`, the plugin reminds it, once a session, that `lask run` or `lask cmd npm ...` runs it in the pinned image and within the project's bounds. It does not block the command.

The hooks need `lask` on the agent's `PATH`, and the question before a bound changes needs `jq`; the others read their input without it when it is not installed.

These parts guide an agent; they do not confine it. An agent runs on your machine with your permissions, and a `.lask` file it changes through the shell, with `sed -i` or a redirect, is checked afterwards but not asked about. What holds whatever the agent does is the review of the change, below.

### Without the plugin

The skill is a plain folder. Copy [plugins/lask/skills/lask](https://github.com/lask-task-runner/lask/tree/dev/plugins/lask/skills/lask) into the project's `.claude/skills/lask/`, and commit it. The hooks are in [plugins/lask/hooks](https://github.com/lask-task-runner/lask/tree/dev/plugins/lask/hooks); to use them without the plugin, copy the scripts and add the entries of its `hooks.json` to `.claude/settings.json`, with the paths changed.

### Permissions

Let the agent run Lask without asking, and keep it asking for what goes around Lask. In the project's `.claude/settings.json`:

```json
{
  "permissions": {
    "allow": [
      "Bash(lask check)",
      "Bash(lask run:*)",
      "Bash(lask envs:*)",
      "Bash(lask fmt:*)"
    ],
    "ask": [
      "Bash(lask sync:*)",
      "Bash(npm:*)",
      "Bash(pip:*)",
      "Bash(docker:*)"
    ]
  }
}
```

`lask sync` reaches the network and changes the lock file, so it is worth a look each time.

Allowing `lask run` without asking is safe only while the bound it runs under is the one you agreed to. If the agent's edits are also accepted without asking, it can change a bound and run under the changed one with nobody looking. The plugin's question before a bound changes covers edits it makes with its edit tools; to cover the shell as well, keep edits to `.lask` files on ask in the agent's settings, and require review of `main.lask` and `lask.lock.json` before anything merges ([Security model](/guide/security#setting-up-a-project-that-agents-change) has the setup).

## Other agents

Point the agent at the documentation written for it:

- <https://lask-task-runner.github.io/llms.txt>: what Lask is, and where each part of the documentation is.
- <https://lask-task-runner.github.io/llms-full.txt>: the quick reference, the core concepts and the security model in one file, for an agent that reads everything at once.

Then tell it, in the instructions it reads for the project (`AGENTS.md` or its equivalent), what the skill says:

```markdown
## Tasks

This project's tasks are in main.lask, run with Lask
(https://lask-task-runner.github.io/llms.txt).

- List them with `lask run --help`; run one with `lask run <task>`.
  Run declared programs through `lask run` or `lask cmd <program> ...`,
  not directly on this machine.
- After editing a .lask file, run `lask check` and fix what it reports
  before anything else.
- `within` and `access` bound what tasks may reach. When `lask check`
  reports E-TYPE-WITHIN-EXCEEDED or E-TYPE-WITHIN-UNPROVEN, do not widen
  a bound, or add #local, a volume, an egress entry, a network or a
  secret, to make it pass: say what the task needs and ask.
```

## A first project to try

[Agent bounds](/examples/agent-bounds) is a project made for this: a module held within a bound, a task an agent might add that `lask check` refuses, and a compromised dependency whose upload is refused while the tests pass. Ask your agent to add a task to it that deploys somewhere, and watch what happens.
