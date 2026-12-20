# Installation

Lask is a single binary; it needs a container engine, such as Docker, to run containers. Pick your platform below, then take the [Getting started](/guide/getting-started) guide.

::: details macOS · Homebrew

```bash
$ brew tap lask-task-runner/tap
$ brew trust lask-task-runner/tap
$ brew install lask
```

:::

::: details macOS / Linux · download the binary

```bash
$ VERSION=$(curl -fsSL https://api.github.com/repos/lask-task-runner/lask/releases/latest | grep -m1 '"tag_name"' | cut -d '"' -f4)
$ TARGET=linux-amd64 # or linux-arm64, macos-amd64, macos-arm64
$ curl -fsSL -o lask.tar.gz "https://github.com/lask-task-runner/lask/releases/download/${VERSION}/lask-${VERSION}-${TARGET}.tar.gz"
$ tar -xzf lask.tar.gz
$ sudo mv ./lask /usr/local/bin
```

Uninstall with `sudo rm /usr/local/bin/lask`.

:::

::: details Debian / Ubuntu · .deb package

```bash
$ VERSION=$(curl -fsSL https://api.github.com/repos/lask-task-runner/lask/releases/latest | grep -m1 '"tag_name"' | cut -d '"' -f4)
$ ARCH=$(dpkg --print-architecture) # amd64 or arm64
$ curl -fsSL -o lask.deb "https://github.com/lask-task-runner/lask/releases/download/${VERSION}/lask-${VERSION}-linux-${ARCH}.deb"
$ sudo dpkg -i lask.deb
```

For amd64 and arm64 (from 0.25.0; earlier releases have an amd64 package only). Uninstall with `sudo apt remove lask`.

:::

::: details From source · Haskell toolchain

Needs [GHCup](https://www.haskell.org/ghcup/) or `brew install haskell-stack`, and, to build the [Z3](https://github.com/Z3Prover/z3) prover Lask links in, CMake, Python 3 and a C++20 compiler (GCC 13 or later, or a recent Clang).

```bash
$ tools/z3/build.sh                                 # once: Z3's static library
$ stack --local-bin-path /usr/local/bin/ install
```

:::

Verify with `lask version`. Lask runs containers through a container engine, which must be installed and running: Docker (Docker Desktop on macOS, Docker Engine on Linux), Podman, or nerdctl with containerd. It takes the first of `docker`, `podman` and `nerdctl` on your `PATH`; set `LASK_CONTAINER_ENGINE=podman` to choose one. Archives and packages for every platform are on the [latest release](https://github.com/lask-task-runner/lask/releases/latest); an APT repository is planned.

::: details Shell completion · bash, zsh, fish

Completion knows your module, not just the CLI: it completes the functions the repository you are standing in defines, each function's keyword parameters, and the commands it declares.

```bash
$ lask run <TAB>
build-on-docker     install             test                uninstall-completion
doctest             install-completion  uninstall           unittest
$ lask run install --<TAB>
--output  --env  --help
$ lask run install --env <TAB>
docker  local
$ lask cmd <TAB>
mv  rm  stack  uname
```

**fish** — nothing else to do:

```fish
$ lask completion fish > ~/.config/fish/completions/lask.fish
```

**bash** — write the script somewhere and source it:

```bash
$ mkdir -p ~/.bash_completion.d
$ lask completion bash > ~/.bash_completion.d/lask
```

then, in `~/.bash_profile` (macOS Terminal starts a login shell, which does not read `~/.bashrc`) or in `~/.bashrc` (Linux):

```bash
source ~/.bash_completion.d/lask
```

With the `bash-completion` package installed — most Linux distributions have it — writing the script to `~/.local/share/bash-completion/completions/lask` instead loads it on demand, with nothing added to your rc file. That directory does nothing on a system without the package, which includes a stock macOS. Note that `source <(lask completion bash)` cannot be used there either: the `source` builtin in bash 3.2, still macOS's `/bin/bash`, silently reads nothing from a process substitution.

**zsh** — the completion system has to be switched on, which macOS does not do for you:

```zsh
$ mkdir -p ~/.zsh/completions
$ lask completion zsh > ~/.zsh/completions/_lask
```

then, in `~/.zshrc`:

```zsh
fpath=(~/.zsh/completions $fpath)
autoload -Uz compinit && compinit
```

If `compinit` already runs in your `~/.zshrc` — every framework does it for you — only the `fpath` line is new, and any directory already on `$fpath` works just as well. `compinit` caches what it found, so after adding a file, delete `~/.zcompdump*` and open a new shell. If completion does nothing and `command not found: compdef` appears when zsh starts, `compinit` has not run.

The script only ever asks the binary, so it keeps working across upgrades. Completion reads your module without running it: no task, no default value, and no environment is ever evaluated to answer a `<TAB>`.

:::

## Editor support

`lask lsp serve` is a language server built into the same binary. Install the [Lask extension from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=ToruIkeda.lask), or search for "Lask" in VS Code.

The language server also formats a file, with the same rules as `lask fmt`: run **Format Document** in VS Code, or set `editor.formatOnSave` to format on every save.

It finds names the same way `lask check` does, in every module the project loads, including its dependencies:

- **Go to Definition** and **Find All References** work on functions, local bindings, types, access declarations, classes and their methods, namespaces, import paths, and command words.
- **Rename Symbol** renames a name in every module of the project that uses it. It refuses a rename that would change what the program means, such as renaming a declaration in a dependency or a keyword parameter that callers pass by name.
- An **inlay hint** shows the environment a command expression runs in when the code does not write one. The `lask.inlayHints` setting turns these hints off.

