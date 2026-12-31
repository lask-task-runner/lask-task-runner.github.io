---
outline: [2,3]
---

# Lask Quick Reference

The whole language and CLI on one page, for someone who wants to write a task now and read the rules later. Every section links to the chapter of the [language specification](/reference/spec) that defines it; when this page is not enough, follow the link. Installation is on its [own page](/guide/installation).

## A module, end to end

```lask
// main.lask — the default target of every subcommand.

// Environments are values: pin an image once, reuse it everywhere.
go = #golang:1.25
node = #node:24.21.0-alpine3.24

// Declare which image provides each program. A command naming no
// environment is a static error, never a silent fall back to the host.
command { "go" } on go
command { "npm", "npx" } on node
command { "git" } on #local

// Run both suites concurrently, then build.
//
// @param dry_run  Report what would happen instead of building.
// @example lask run release --dry-run
release(--dry_run = false): String = do {
  api = async $ go test ./...
  web = async $ npm test
  await api
  await web
  if (dry_run) { "would build" } else {
    $ go build -o dist/app
    "released"
  }
}
```

```bash
$ lask check            # resolve every name, argument and type — nothing runs
$ lask run release      # execute
$ lask run release --help
```

## CLI

→ [spec ch. 11](/reference/spec#11-cli-specification)

| Command | What it does |
| --- | --- |
| `lask run <fn> [args...]` | Execute a task. Writes **nothing** to stdout. |
| `lask eval <fn> [args...]` | Same, and writes the return value to stdout (JSON by default). |
| `lask cmd <prog> [args...]` | Run a declared command in its declared image, stdio passed through. A `--` after `<prog>` reaches the program (`lask cmd kubectl run t -i --image=alpine -- sh -c 'id'`); one before it ends lask's own options. |
| `lask repl` | Evaluate expressions interactively. `:r` reloads the module, keeping what was typed. Without a `main.lask` it starts from an empty module. |
| `lask sync [--frozen] [--prune] [fn]` | Fetch dependencies, pull and build images and write the lock, showing progress and ending with a table of every module and image; with a function, only the images it uses, leaving the lock entries of the others as they are; `--frozen` fails instead of changing anything (CI); `--prune` removes dependencies no `.lask` file imports. |
| `lask deps list` | Every dependency, what `lask.json` requests and the lock pins, and its status: `ok`, `stale`, `unused`, `not cached`, … |
| `lask deps graph [name] [--depth n]` | The dependency graph from the entry module; with a name, only the paths that reach it. |
| `lask deps add \| rm <name>` | Add a dependency (`--git <url> [--rev <rev>]`, the latest release tag without `--rev`, or `--url <url>`); remove one no module imports. |
| `lask envs list [fn]` | The environments a module uses, the image the lock pins each to, what requires it, and whether it is on the Docker daemon. |
| `lask envs commands [--verbose] [fn]` | The programs the module's commands run in each environment, and which tasks run them; `--verbose` lists each command, where it is written. Commands whose environment a caller passes are under `(dynamic)`. |
| `lask envs files [--verbose] [fn]` | The host files each environment's commands may read or write: every mount, with `rw`, `ro` or `none`; `--verbose` adds the files the filesystem functions name. `!` marks what reaches past the project directory. |
| `lask envs network [fn]` | The network each environment's commands are on, what `egress` lets them reach, the ports they publish, and how names resolve. |
| `lask envs access [fn]` | Both in one line per environment, with `CHECK`: what the `within` constraints covering it find (`ok`, `exceeded`, `unproven`). |
| `lask envs secrets [fn]` | Each `!!` secret, how it reaches a container (`env NAME`, `option name`, `command` or `file`), the container's network, and `CHECK`. `!` marks a secret on a command line, and a network that reaches anywhere. |
| `lask secrets list \| check [fn]` | List the secret references in the environment; check that their stores can be reached and read. |
| `lask check` | Static validation only. Nothing is evaluated, no image is pulled. |
| `lask fmt [--check] [path...]` | Format the project's `.lask` files in place, listing the files it changed; `--check` changes nothing and fails if a file is not formatted (CI); `--stdin` formats standard input. |
| `lask lsp serve` | The language server (LSP), on stdin and stdout, as an editor starts it. |
| `lask otel serve [--detach]` | A local viewer for the traces and logs of runs: Grafana, Tempo and Loki in one container, on `127.0.0.1` (Grafana on port 3000, OTLP on 4318); `--detach` leaves it running in the background. Nothing is kept once it stops. |
| `lask otel stop` | Stop that viewer and remove it. |
| `lask completion <shell>` | Emit a completion script (bash, zsh, fish). |
| `lask version` | Print the version. |

Options come **before** the function name — everything after it belongs to the function. `--module <path>` (default `main.lask` in the current directory or the nearest one above), `--output text\|json\|pretty-json` for what goes to stdout (default `json` for the result of `eval`, `text` otherwise), `--log-format text\|json` for what goes to stderr, `--arg-decode text\|json\|auto` (default `auto`), `--trace-id`, `--no-color`, `--confirm`; and for `run`, `eval` and `cmd`, `--summary` to end the run with one row per command and how it ended, and `--otlp-endpoint <url>` to send its trace and logs to an OpenTelemetry collector (as does `OTEL_EXPORTER_OTLP_ENDPOINT`). → [11.2](/reference/spec#112-function-invocation)

A task's signature is its command line. `-` maps to `_`, so `release(--dry_run = false)` is reachable as `lask run release --dry-run`, and `show_version` as `lask run show-version`. A function in a namespace the module re-exports, `export * as db from "./lib/db.lask"`, is named by its path as words or joined by `.`: `lask run db migrate` and `lask run db.migrate` both call it, through any number of namespaces, and `lask run db --help` lists what `db` holds. A `Bool` keyword parameter is a flag: on its own it is `true`, and it takes the next word as its value only when that is `true` or `false`.

A task can ask for a typed confirmation before it runs, declared in `lask.json` rather than in code. It is a guard against mistakes, not a security boundary. `lask check` rejects an entry that names no function, parameter or fitting value. → [ch. 5](/reference/spec#5-declarations-and-modules), [11.2](/reference/spec#112-function-invocation)

```json
{"confirm": {"deploy": {"when": {"env": ["prod"]}}, "destroy": {}, "reset_db": {"phrase": "reset #{db}"}}}
```

At a terminal the phrase is typed; elsewhere `--confirm` approves, unless `LASK_CONFIRM=tty`. Refused is exit `4` (`E-CLI-NOT-CONFIRMED`). Only the function the CLI calls is asked about.

Exit codes: `0` success · `1` syntax or static error · `2` run-time error · `3` error outside the language (a missing image, no engine) · `4` CLI usage error · otherwise the `code` of the uncaught `Error` — a failed command passes its own exit code through. → [11.3](/reference/spec#113-inputoutput-contract), [14.8](/reference/spec#148-correspondence-to-cli-exit-codes)

## Declarations

→ [spec ch. 5](/reference/spec#5-declarations-and-modules)

```lask
name = "app"                        // value; evaluated lazily, once, on first use
tag: String = "latest"              // with a type annotation
greet(name: String, --prefix = "hi"): String = concat(prefix, name)
type Config = Record<name: String, port: Number>

internal helper() = 1               // not visible outside this module
export public_task() = 2            // the default; the marker just states it
```

One file is one module. Every top-level declaration is public unless marked `internal`. A declaration ends at a newline (or `;`); it continues across lines after `=`, `,`, `:`, `?`, `->`, `!`, an unclosed bracket, or a binary operator at either end of the break, and before a line-leading `?` or `:` of a conditional. In a top-level declaration whose `=` has not come yet, a line that begins with `where`, `within` or `=` continues the header, so a long signature can put each on a line of its own:

```lask
deploy(--version: Version, --replicas: Replicas = 2): String
  within Sandboxed
  = do { ... }

targets = [
  "linux-amd64",
  "darwin-arm64",                   // a trailing comma is allowed in any bracketed list
]
```

A list in brackets may end with a comma after its last item: parameters, arguments, array and object literals, run options, access constraints, import and export names, and the type arguments, type parameters and record fields in `<...>`. `[1, 2,]` is `[1, 2]`; a lone `,` is still an error, and `lask fmt` keeps a trailing comma only when the closing bracket is on its own line.

```lask
import { add, Config } from "./lib/math.lask"   // named, may rename with `as`
import * as m from "./lib/util.lask"            // namespace: m.symbol, m.TypeName
import { send } from "notify"                   // external dependency, by name
export { rollout } from "./lib/deploy.lask"     // re-export, parameter list intact
export * as db from "./lib/db.lask"             // namespace re-export: lask run db migrate
```

External dependencies are declared in `lask.json` (`git` + `rev`, or `url`) and pinned by content hash in the committed `lask.lock.json`. `check`, `run`, `eval` and `envs` never touch the network; `lask sync` is what fetches and verifies. The import graph must be acyclic, and an import reaches only a dependency's root `main.lask`. → [11.5](/reference/spec#115-dependency-management-deps), [11.7](/reference/spec#117-synchronization-sync)

## Types

→ [spec ch. 4](/reference/spec#4-type-system)

| Kind | Types |
| --- | --- |
| Base | `Any` `Number` `String` `Bool` `Null` `Void` `Environment` |
| Composite | `Array<T>` · `Map<K, T>` (`K` is `String` or `Number`) · `Record<a: T, b?: U>` · `AsyncHandle<T>` · `Function<T1, T2, R>` (last is the return type) |
| Union | `String \| Null` — the way a value that may be absent is typed |
| Built-in aliases | `CommandResult = Record<code: Number, stdout: String, stderr: String>` · `Error = Record<code: Number, message: String>` · `CommandSchema`, `CommandSpec`, `CommandOption` (command schemas, below) |

```lask
type Strings = Array<String>          // alias; may not reference itself
type Opt<A> = A | Null                // alias with type parameters
type Config = Record<
  name: String,                       // key required, value a String
  port: Number | Null,                // key required, value may be null
  tags?: Array<String>                // key may be absent; reads as T | Null
>
xs: Array<String | Null> = ["a", null]
env: Map<String, String> = { "APP_ENV": "prod" }   // object literals have string keys
codes: Map<Number, String> =                        // number keys: from_entries or set
  from_entries([{key: 404, value: "not found"}])

first_or<T>(xs: Array<T>, fallback: T): T =      // a type parameter, never
  is_empty(xs) ? fallback : xs[0]                // written at a call site
n = first_or([1, 2], 0)                          // instantiated at Number here

largest<T: orderable>(xs: Array<T>): T = last(sort(xs))   // a named bound
label<T: Number | String>(x: T): String = "#{x}"          // a type bound
show<T: orderable + stringifiable>(xs: Array<T>): String = "#{first(sort(xs))}"   // joined
ids<K: keyable, V>(m: Map<K, V>): Array<K> = keys(m)      // a map keyed by a parameter
```

Annotations are optional and inference fills the rest: a parameter with neither an annotation nor a default takes the type its uses in the body give it (`inc(x) = x + 1` takes a `Number`), and one used at no type is a type parameter (`identity(x) = x` is `identity<T>(x: T): T`). A mixed array literal is `Array<Any>`. A union is inferred only as the join of a type with `Null` (`c ? "x" : null` is `String | Null`), and an optional field never: each other one is something someone wrote.

`?` qualifies the key and the field's type qualifies the value: `a: String | Null` must be present and may be null, `a?: String` may be absent. A type parameter is opaque inside its own declaration — it conforms only to itself and `Any` — so a body may pass such a value around but not compare, order or interpolate one, unless a bound says so. `comparable` gives `==`, `stringifiable` gives `#{...}`, `orderable` gives `sort`, `<` and `==` — not `#{...}`, which takes `<T: orderable + stringifiable>` — and `keyable`, the key type of a map, is `String` or `Number` and gives all of these. Named bounds and classes join with `+`, and inference joins what a parameter's uses need. A type bound `<T: B>` admits what conforms to `B` and gives what `B` has, though `Any` gives nothing, and stands alone. Built-ins are bounded the same way (`sort<T: orderable>`), and a use outside a bound is `E-TYPE-BOUND`. → [4.2](/reference/spec#42-type-syntax)

### Refinement types

`Type where <condition>` puts a condition on the values of a type, with `it` for the value. It is written on the outermost type of an annotation or a type alias. To refine part of a type, such as an array's elements, name the refined type with an alias first.

```lask
type Port     = Number where it >= 1 && it <= 65535 && is_integer(it)
type NonEmpty = String where length(it) > 0

deploy(--port: Port = 8080, --replicas: Number where it > 0 = 1): String = "..."
window(xs: Array<String>, start: Number where it <= size(xs)) = drop(xs, start)  // reads an earlier parameter
bounded(x: Number, lo: Number): Number where it >= lo = max(x, lo)                // a result, in terms of the parameters
ports: Array<Port> = [80, 443]                                                    // nested through an alias
maybe: Port | Null = null
```

A refined type is still the type it refines (`Port` is a `Number` to the type checker). The condition is a contract, checked where a value enters the type: at each parameter, result, annotated value or binding, and on each element, field and union member that names a refined alias. A value that breaks it is `E-RUNTIME-REFINEMENT`, which `try` catches. A `case` arm `Port ->` is taken only when the condition holds. Arguments of `lask run` and `lask eval` are checked before anything runs (`E-CLI-USAGE`), and `--help` prints the condition. A constant that breaks a condition, such as `deploy(replicas = 0)`, is refused by `lask check` (`E-TYPE-REFINEMENT`; with `where!!`, below, the warning `W-REFINEMENT-REFUTED`). A condition uses only what the prover can reason about: literals; `it`, earlier parameters and fields of records (`it.kind`); arithmetic, comparisons, `&& || !` and `? :`; and `length`, `size`, `is_empty`, `floor`, `ceil`, `abs`, `min`, `max`, `clamp`, `is_integer`, `mod`, `contains`, `starts_with`, `ends_with`, `contains_array` with a literal array, and `regex_test` and `regex_full_test` with a literal pattern ([4.7](/reference/spec#47-refinement-types) has the whole list). A long condition may begin a line of its own:

```lask
type Config = Record<kind: String, path: String>
  where it.kind == "file"
    && length(it.path) > 0
```

To refine one member of a union, name it with an alias: `Name | Null` with `type Name = String where length(it) > 0`.

`lask check` also proves each contract where a value enters it inside the program, with Z3 linked into `lask`. A condition is written in one of two modes, which decide what happens when the prover cannot show it:

- `where` is **proved**: `lask check` must prove it at every place inside the program where a value enters the type. One that never satisfies it is `E-TYPE-REFINEMENT`; one the prover does not prove is `E-TYPE-REFINEMENT-UNPROVEN`, with values under which it breaks when it finds some (`it does not when n is 0`). Use it for the invariants you want `lask check` to hold you to.
- `where!!` is **assumed**: you vouch for it, as `name!!` vouches that a value is secret. Its values are taken to satisfy it, and the prover uses that as a fact, whether or not where they came from was proven. Only a place that can never satisfy it is reported, as the warning `W-REFINEMENT-REFUTED`; anything the prover cannot decide is not. Use it for a property that holds but the prover cannot show: a value that comes from a command or from data it knows nothing of, or arithmetic it does not follow, such as `/`, which rounds.

```lask
type Port   = Number where it >= 1 && it <= 65535 && is_integer(it)
type Ratio  = Number where!! it >= 0 && it <= 1        // true of done / total, but `/` rounds, so the prover cannot follow it
type Commit = String where!! length(it) == 40          // what git prints; the prover cannot know

serve(port: Port): String = "on #{port}"
next(port: Port): String = port < 65535 ? serve(port + 1) : "full"   // proven
ratio(done: Number where it >= 0, total: Number where it >= done && it > 0): Ratio = done / total   // assumed
head(): Commit = $[#local]{ git rev-parse HEAD } |> trim              // assumed: checked at run time, once git has printed it
```

A value from outside the program — an argument of `lask run`, a default read with `get_env` when the task is called from the command line, a `cast` (and so anything read with `from_json`), a `case` arm — is checked when it arrives, in either mode; nothing is asked of the prover there. A contract can mix modes, such as `Array<Port> where!! size(it) > 0`: each condition keeps its own. The prover follows arrays: an element taken out of an `Array<Port>` is a `Port`, and an array that `map`, `for` or `filter` builds is known element by element, so `for (p: ports) { p }` is proven to be an `Array<Port>`. Both modes are checked at run time as well, and a value that breaks either is `E-RUNTIME-REFINEMENT`. → [4.7](/reference/spec#47-refinement-types)

### Classes and instances

→ [spec 4.6](/reference/spec#46-classes-and-instances)

```lask
class labelled<T> {                    // a bound you declare: method signatures,
  label(x: T): String                  // and defaults an instance may leave out
  labels(xs: Array<T>): String = join(map(xs, \(x) -> label(x)), " ")
  shout: Function<T, String> = label >> to_upper  // a method written as a value
}
instance labelled<Number> { label(x) = "##{x}" }

type Version = Record<major: Number, minor: Number>
instance orderable<Version> {          // orderable is a class: sort, sort_by,
  compare(a, b) = a.major - b.major    // compare and < now order a Version
}
instance<T: orderable> orderable<Array<T>> {   // parametric: every Array<X>
  compare(a, b) = compare(a[0], b[0])           // whose X is orderable
}

tag<T: labelled>(x: T): String = label(x)      // a class is used as a bound
```

An instance is for a type after aliases are expanded, so it belongs to the shape and not to the name. A program has one instance per class and type: a second, or one whose type overlaps another's, is `E-NAME-DUPLICATE`. Instances are declared in the class's module or in the project, never in a dependency, so `orderable` instances live in the project. `comparable` and `stringifiable` are closed, and `Number` and `String` are already `orderable`. The instance is chosen while the program is checked, from the types: the CLI picks it from the decoded arguments (a JSON object is a record type), and a generic function runs specialized at each type it is used at, `within` checked for each. A method may be written as a value, `m: Function<T, R>`, with a default that is any function value of that type, and an instance may define one as `m = e`. A class bound goes on a top-level declaration, not on a local function. → [4.6](/reference/spec#46-classes-and-instances), [11.2](/reference/spec#112-function-invocation)

Conformance is small on purpose. Everything conforms to `Any`, and a member to its union. Containers and records follow their contents: `Array<String>` conforms to `Array<String | Null>`, and a `Record` to one with the same required and optional fields whose types it conforms to. A function conforms to one whose parameters conform to its own and whose result its result conforms to. Getting *out* of `Any` or a union takes a runtime check — `cast(v)` (fails on anything else) or `case` type dispatch (tests instead of failing). → [4.4](/reference/spec#44-type-semantics)

## Expressions and operators

→ [spec 6.2](/reference/spec#62-operators)

`!` `-` (unary) › `*` `/` › `+` `-` › `==` `!=` `<` `<=` `>` `>=` › `&&` › `||` › `>>` `<<` › `|>` `<|` › `c ? a : b` — left-associative except `<|`, `<<` and the conditional, which are right-associative, so each pipe and composition reads the way its arrow points. `a || b && c` is `a || (b && c)`, as in most languages, and `xs |> f >> g` is `xs |> (f >> g)`.

- `c ? a : b` is `if (c) { a } else { b }`: same typing, only the chosen branch runs. `a ? x : b ? y : z` chains; with more conditions prefer `case { ... }`.
- `x |> f` is `f(x)`; `f <| x` is `f(x)`, and `f <| g <| x` is `f(g(x))`.
- `f >> g` is `\(x) -> g(f(x))`; `f << g` is `\(x) -> f(g(x))`.
- `|>` and `<|` don't mix without parentheses, and neither do `>>` and `<<`: `x |> f <| y` is a syntax error.
- `&&` and `||` short-circuit.
- Arithmetic is `Number` only. **`+` does not concatenate strings** — use `concat`, or interpolation.
- `+`, `-` and `*` are exact; `/` divides as doubles do, so `10 / 3` is `3.3333333333333335`, and dividing by `0` is `E-RUNTIME-DIV-BY-ZERO`. A `Number` stays within the range of a finite double, up to `1.7976931348623157e308` either way: a literal beyond it is a syntax error, a result beyond it `E-RUNTIME-VALUE`, and one read from text (`to_number`, `from_json`) `E-IO-DATA-DECODE`.
- `<` `<=` `>` `>=` compare two `Number`s, or two `String`s by code point, as `sort` orders them.
- A negative number is written with unary minus: `-1`.
- `==` needs comparable types; `Any`, `Function` and `AsyncHandle` are not.

```lask
"#{name}:#{tag}"        // interpolation, interpreted strings only
'no #{interpolation}'   // raw string, verbatim, may span lines
user.name               // record field; the field set is fixed, so it cannot fail
xs[0]                   // array index, zero-based
m["APP_ENV"]            // map key, or a field whose name is not an identifier
\(x: Number) -> x + 1   // lambda
```

Records have a statically fixed field set and an absent optional key reads as null, so `.f` never fails at runtime; maps are for keys that vary, and `m[k]` fails on a missing key (`get_or` does not). A map's keys are traversed in the order `sort` gives them, and a number-keyed map is written as an object keyed by each number's text, which `cast` reads back. → [6.8](/reference/spec#68-accessor-expressions)

## Functions

→ [spec 6.1](/reference/spec#61-function-parameters-lambda-expressions-and-higher-order-functions)

```lask
f(a, b, ...rest: Array<Number>, --opt: String = "x") = [a, b, rest, opt]
```

Positional parameters are required and take no default. Keyword parameters (`--name`) are bound only by name — `f(1, opt = "y")` in the language, `--opt y` on the CLI. A keyword parameter with a default is optional; one without, `--target: String`, is required, and a call that leaves it out is an error. At most one variadic parameter, right after the positional ones; it collects what is left over, as `Array<T>`.

Declaration order is enforced: positional, variadic, keyword. `f(x) = body` is sugar for `f = \(x) -> body`. At the top level, either form takes `within`. Either may also be written in a `do` block, without `within`, where a function is in scope after its statement and so does not call itself; one that does is declared at the top level. Calling through a *function value* loses the parameter list: positional arguments only, every keyword parameter defaulted. A function with a required keyword parameter therefore cannot be used as a value, only called.

A declaration may bind type parameters before its parameter list ([Types](#types)); a default that mentions one must hold for every instantiation, so `--xs: Array<T> = []` is legal and `--y: T = 1` is not.

## Control flow

→ [spec 6.4](/reference/spec#64-control-structures), [6.5](/reference/spec#65-procedural-notation)

```lask
do {                          // sequence; the value is that of the last statement
  a = compute()               // a!!: String = ... marks a secret
  pad(s: String): String = "[#{s}]"   // a local function: pad = \(s: String): String -> ...
  if (a == "") { fail(error(2, "empty")) }   // stops here; there is no return
  log(a)
  "done"
}

if (c) { x } else { y }       // an expression: both branches have one type
c ? x : y                     // the same, for one-expression branches
if (c) { x }                  // no else: x or null, so T | Null (Void if x is)

case (shell) {                // value dispatch, scrutinee evaluated once
  "bash", "zsh" -> "posix"
  "fish"        -> "fish"
  else          -> fail(error(4, "unknown shell"))
}

case (v) {                    // type dispatch over a union or Any, with narrowing
  Null   -> "(none)"
  Number -> to_string(v)      // v: Number here
  else   -> v                 // v: String here, the only member left
}

case {                        // condition form, in place of a chained `else if`
  n >= 500 -> "error"
  n >= 400 -> "warn"
  else     -> "info"
}

for (x : xs) { concat("item:", x) }   // an Array<R>; Void body becomes for_each
```

Exactly one `else` arm, last, always — exhaustiveness is never inferred. An arm body is an *expression*: use `do { ... }` for several statements, and note that `{` right after `->` is an object literal. `for` iterates arrays only: count with `range(0, n)`, index with `enumerate(xs)`, traverse a map with `entries(m)`.

Narrowing is a property of `case` alone, and only when the scrutinee is written as a plain local name. `if (x == null) { ... }` narrows nothing.

## Commands and environments

→ [spec 6.6](/reference/spec#66-command-execution-expressions), [6.7](/reference/spec#67-environment-expressions), [ch. 10](/reference/spec#10-execution-environments)

```lask
$  go build          // String: stdout; fails (with the command's exit code) if code != 0
$1 go build          // same as $
$2 go build          // String: stderr, same failure rule
$* go build          // CommandResult {code, stdout, stderr} — never fails on exit code
$[#alpine:3.20] uname -a        // explicit environment
$[env] sh -lc 'echo hi'         // any expression of type Environment
${ git rev-parse HEAD } |> trim // braced: ends at its closing brace
$*[#local]{ ls dist }           // braced, with a stream and an environment
// Nothing after the head: the command string is the next line.
test_web() = $[#node:24-alpine]
  cd web && npm ci && npm test
```

A command string runs **to the end of the line** — nothing of the enclosing expression may follow it on that line. End the line with `\` to continue it, and put `|> trim` on the next line to keep piping. A command in the `?` branch of a conditional likewise needs the `: ...` on the next line. Writing `$ cmd |> trim` on one line is `E-TYPE-COMMAND-SYNTAX`, since the shell would read it as `| >`. When nothing follows the head (`$`, its stream and its `[env]`) on its line, the command string is the next line, which must be indented deeper than the head's line and not be blank; a long environment then leaves the command its own line. A command string is never empty.

A **braced** command, `${ ... }` (whitespace before the `{` is allowed), ends at its closing brace, so it can sit anywhere an expression can: `[${ uname -s }, ${ uname -m }]`, `c ? ${ echo a } : ${ echo b }`, `\() -> ${ make test }`. Braces inside are counted whatever the quoting, so JSON, `awk '{...}'` and `${HOME}` need nothing; `\{` and `\}` go through as written without being counted, and a lone brace inside quotes is written `#{"}"}`. It may span lines where the shell continues the command — after `|`, `&&`, `||` — but a newline between two commands is an error, because only the last one's exit code would be checked: join them with `&&`. `#{e}` interpolates a stringifiable value (`String | Null` is not one: resolve it first). In a command it is escaped for the quotes it sits in, so it reaches the program as text: one word outside quotes (`$ cp #{src} dist/`), and plain text inside `"..."` or `'...'`. `#!{e}` goes in unescaped, for the shell to parse — say, flags your code chose: `$ go build #!{flags}`. Never put an argument or a file's contents in it. It exists only in a command; in a string, `"#!{x}"` is just text, and `\#!{` writes a literal one in a command.

```lask
#local                          // the host
#alpine:3.20                    // an image in a registry
#ubuntu@sha256:9cee...          // a digest works too
#./infra/Dockerfile(context = ".", build_args = { "V": "1" }) // built from a recipe
#./Dockerfile(inputs = ["package.json"])                      // one that copies a file
#node:20-alpine(platform = "linux/amd64")                     // one platform's variant
#alpine:3.20{ memory: "4g" }    // run options in braces: a Runnable
#node:20-alpine{ env: { "CI": "1" }, network: "none", read_only: true }
runnable(e, memory = "8g")      // the same for an Environment value e
```

The head is the only place an image is named — no string or variable can name one — so every image a program uses is found by reading its source, and `lask sync` pins each. A registry reference may leave out its tag — a bare name means `latest` — since the lock pins the digest it resolved to, and runs use that. A recipe path starts with `.` and is relative to the module's directory, inside its own tree.

**Image options** in parentheses decide which image is used: `platform`, and `context`, `inputs`, `build_args` and `build_network` on a recipe. `inputs` lists the files and directories the build is given, relative to `context`: a `COPY` of anything else fails, and a change to one makes another image, which `lask sync` builds. `build_network = "none"` builds the recipe with no network, as an image of its own. They are literals. **Run options** in braces decide how it runs, and take any expression: `memory`, `memory_swap`, `memory_reservation`, `cpus`, `cpu_shares`, `cpuset_cpus`, `cpuset_mems`, `pids_limit`, `shm_size`, `blkio_weight`, `ulimits`; `workdir`, `user`, `env`, `hostname`, `init`; `read_only`, `tmpfs`, `cap_drop`; `network`, `egress`, `dns`, `dns_search`, `add_hosts`, `publish`; `base_mount`, `base_access`, `volumes`. Environment variable names are not `lower_id`, so quote them: `env: { "CI": "1" }`. An option given `null` is left out, as are the `null` elements of a list or table — `""` is a value and is passed on. → [10.2](/reference/spec#102-target-environment-profiles-and-their-options)

`#head{...}` is sugar for `runnable(#head, ...)`, which turns an `Environment` into a `Runnable`. An `Environment` is a `Runnable` with no options, so `$[...]`, `run` and `command ... on` take either. `runnable` takes an `Environment` only: options are given once. A function can take the image as `--image: Environment = #python:3.12` and return `runnable(image, env = {...})`, so a caller picks the version with `python(image = #python:3.13)`. → [6.7](/reference/spec#67-environment-expressions), [15.5](/reference/spec#155-command-execution-functions)

**One container for several commands.** Each `$[image]` starts a new container, so a file a command writes outside `/work`, a package it installs or a process it leaves running is gone by the next command. `with_container` keeps one container for the length of its body:

```lask
with_container(#alpine:3.20{ workdir: "/work/api", env: { "CI": "1" } }, \(box) -> do {
  $[box] apk add --no-cache curl         // still there for the next line
  $[box] ./server > /tmp/log 2>&1 &      // still running for the next line
  $[box] curl -fs localhost:8080/health
})                                       // container removed here, however the body ends
```

`box` is a `Runnable`, so `$[box]`, `run(box, ...)` and the filesystem functions take it. Each command is still a shell of its own, so a `cd` or an `export` ends with it: give `workdir` and `env` as run options. Using `box` after the body has returned is `E-RUNTIME-SESSION-CLOSED`, and so is a command still running in it then. Given `#local`, the body gets `#local` itself. → [15.5](/reference/spec#155-command-execution-functions)

**What a container reaches.** The project directory is mounted read-write at `/work` unless `base_access` narrows it or `base_mount` moves it. The network is Docker's default, which reaches anywhere, unless `network: "none"` removes it or `egress` limits it to the `<host>:<port>` entries it lists. With `egress`, the container goes through a proxy Lask starts beside it, reached at `lask-egress-proxy:3128`. `[]` reaches nothing, and `null` leaves the network as it is. → [10.2](/reference/spec#102-target-environment-profiles-and-their-options), [10.12](/reference/spec#1012-egress)

```lask
#node:24{ base_access: { ".": "ro", "dist": "rw", ".env": "none" } } // read-only, dist writable, .env hidden
#golang:1.25{ base_mount: "/src" }                                  // mounted, and started, at /src
```

A table's `"."` is required, and the longest key wins. A path given `rw` or `ro` must exist and stay inside the project directory, links followed, or the command does not run.

`volumes` mounts more: a host path (`"/srv/data:/data:ro"`), a path in the project directory (`"./cache:/root/.cache"`, which must stay inside it), or a named volume (`"lask-go-cache:/root/.cache"`).

**Constraining it with `within`.** A declaration, a function or a value, or a whole module, can state the most its commands may reach, and `lask check` holds it to that before anything runs. → [10.11](/reference/spec#1011-access-constraints)

```lask
within { volumes: false }                      // the module: every declaration in it

build() within { files: { ".": "ro", "dist": "rw" }, outbound: false } = $[node] npm run build
node_version: String within { outbound: false } = $[node] node --version   // a value, too
```

The fields are `files` (as `base_access` takes them), `volumes` (`false`, `true`, or the host paths and volumes allowed; only `true` admits a `./` path), `outbound` (`false`, `true`, or the `egress` entries allowed, as `["registry.npmjs.org:443"]`), `inbound` (`false`, `true`, or the host addresses a port may be published on, as `["127.0.0.1"]`), `secrets` (`false`, or the `!!` names a function's commands may be given, as `[token]`, and those only in `env`) and `runs` (`false`, or `["container"]` to keep commands off the host). A field left out is not bounded. `access Offline = { outbound: false, inbound: false }` names a constraint, written `within Offline`. `&` joins constraints, each checked as written: `within Offline & { files: "ro" }` refines a named one without copying it, and `access Sealed = Offline & Contained` names the result. A function's constraint can narrow its module's, never widen it. Every command a covered function can reach is checked, in any module, a library's included; `#local` exceeds any constraint, and so does a volume that gives what the host has: `/`, `/proc`, `/sys`, `/dev`, `/etc`, `/root`, `/boot`, the engine's socket or state, or a directory holding one, such as `/var/run`. An environment passed as an argument is checked at the call that passes it. What exceeds a constraint is `E-TYPE-WITHIN-EXCEEDED`; what cannot be known without running, such as an option read with `get_env`, is `E-TYPE-WITHIN-UNPROVEN`. `lask envs access` shows what each constraint finds. As it runs, each command is checked again against what the engine is actually given, and one that does not fit, which only a bug in the static check lets through, stops the run with `E-RUNTIME-WITHIN-MISSED`. `lask check` warns about terms that together admit no command (`W-WITHIN-EMPTY`; write `runs: false` when that is meant) and about a term another term, the module's included, already implies (`W-WITHIN-REDUNDANT`).

**Dispatch.** A `$` with no `[env]` gets its environment from the command words in the string, matched against the command words the module declares or imports. → [10.9](/reference/spec#109-command-dispatch)

```lask
command { "go" } on #golang:1.25
command { "node", "npm", "npx" } on node
command { "aws" } on tools.aws.env(profile = "dev") // any Environment expression
internal command { "ls" } on #local                 // not importable elsewhere

import command { "python", "pip" } from "tools"     // words another module exports
export command { "helm" } from "./lib/k8s.lask"     // import, and export again
```

Matching is lexical and exact: `cd web && npm ci` selects the Node image, `FOO=1 npm ci` still does, and `/usr/bin/npm` does not (never a basename). Selection is unanimity — `ls dist && npm publish` is `E-TYPE-COMMAND-CONFLICT`. Two words agree when their declarations name the same literal environment or the same binding; two separate calls do not, so declare such words together. Nothing matched is `E-TYPE-COMMAND-NOENV`, not a fall back to the host. A command word arrives only by `import command`, never by a named or namespace import.

A declaration's environment is evaluated when a command runs, and may not have effects — no command, file, `stdin`, `log` or random value, directly or through what it calls (`E-TYPE-COMMAND-EFFECT`); `get_env` is fine. → [5](/reference/spec#5-declarations-and-modules)

Images are materialized only by `lask sync`; `run` and `eval` never pull or build, and a missing image is `E-IO-IMAGE-MISSING` naming the command that would fix it. → [10.3](/reference/spec#103-container-image-resolution-and-materialization)

**Checked before anything runs.** A command that would certainly fail is rejected before it runs, and nothing that might work is:

- **Shell syntax.** `$ make &&`, `$ | grep x`, `$ cat >`, `$ ( )` and an unclosed quote are `E-TYPE-COMMAND-SYNTAX`, whatever gives the environment. Reading stops at what depends on the shell or on a value — `for`/`if`/`case`, a here-document, `#!{...}` — so nothing past it is reported. A hole `#{x}` where no escaping is safe is the same error: in a comment, a here-document, `$((...))`, `${...}` or `$'...'`. Give the value to a shell variable first, `v=#{x}; ...`, and write `"$v"` there; compute arithmetic in Lask. → [6.6](/reference/spec#66-command-execution-expressions)
- **Declared programs.** `lask sync` asks each image whether it has the programs declared on it (`command -v`), and records the answer in the lock (`"commands": {"go": "present"}`). A missing one is `E-IO-COMMAND-MISSING`, from `sync` and, before anything runs, from `run`, `eval` and `cmd` when the task can reach a command using it. `sync` evaluates each declaration's environment, as `lask cmd` does, and asks the image it names, run with its options; a word on `#local` is not asked about, since a task may install it first. → [5](/reference/spec#5-declarations-and-modules), [11.7](/reference/spec#117-synchronization-sync)
- **Options**, where a declaration gives a schema:

```lask
go_schema: CommandSchema = {
  root: { closed: true, style: "single-dash" },        // "gnu" (default): --long, -abc
  subcommands: {
    "test": {
      closed: true,                                    // nothing else exists: unknown is an error
      intermixed: true,                                // options may follow arguments
      options: [
        { names: ["-v"], description: "verbose output" },
        { names: ["-run"], value: "required" },        // "none" (default), "required", "optional"
        { names: ["-covermode"], value: "required", values: ["set", "count", "atomic"] }
      ]
    },
    "mod tidy": { options: [{ names: ["-v"] }] },      // a path; "mod" must be a key too
    "mod": {}
  }
}
command { "go" } on #golang:1.25 schema { "go": go_schema }

$ go tset ./...          // E-TYPE-COMMAND-OPTION: 'go' has no subcommand 'tset'
$ go test -run           // E-TYPE-COMMAND-OPTION: requires a value
$ go mod tidy -x         // W-COMMAND-OPTION: "mod tidy" is not closed, so only advised
```

A schema is written with literals and references to top-level values — no calls — and its binding is annotated `: CommandSchema`. Only commands whose environment dispatch chose are checked (not `$[env] go ...`), and checking stops at a word it cannot read: `$FLAGS`, `$(...)`, a hole in place of an option, `--`. The editor completes and describes options, subcommands and values from the schema. → [5](/reference/spec#5-declarations-and-modules)

## Concurrency

→ [spec 6.3](/reference/spec#63-asynchronous-invocation-and-awaiting)

```lask
a = async test_api()      // starts now, returns AsyncHandle<T>
b = async test_web()
r = { api: await a, web: await b }    // await joins; a failure inside is raised here
```

`async e` is `spawn(\() -> e)`. Awaiting the same handle twice gives the same result. `all(handles)` waits for every one and, if one fails, cancels the rest; `race(handles)` waits for the first and cancels the rest.

## Errors

→ [spec 6.9](/reference/spec#69-error-handling-expressions), [ch. 14](/reference/spec#14-error-system)

```lask
command { "make", "rm" } on #local

build(): String = try {
  $ make build
} catch (e) {                  // e: Error = {code, message}
  if (e.code == 2) {
    $ make clean
    $ make build
  } else {
    fail(e)
  }
} finally {
  $ rm -rf ./tmp               // runs exactly once, on both paths
}
```

`fail(error(4, "unknown shell"))` raises. Body and `catch` must have the same type; `finally`'s value is discarded. Static errors are found before evaluation and are never catchable. A failure inside `catch` or `finally` propagates outward.

## Retrying and waiting

→ [spec 15.7](/reference/spec#157-error-handling-functions)

```lask
command { "make", "curl" } on #local

build(): String = $ make build
probe(): CommandResult = $* curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/

a(): String = retry(backoff_exponential(1, 2, 3), \() -> build())          // waits 1, 2, 4; then re-raises the last failure
b(): String = retry_if([5, 5], \(e: Error) -> e.code == 75, \() -> build()) // retries only code 75
c(): String = timeout(60, \() -> build())                                  // fails with code 124 after 60s
d(): CommandResult = until(backoff_fixed(2, 30), \(r: CommandResult) -> r.stdout == "200", \() -> probe())
```

A strategy is the array of delays, so its length bounds the attempts: `backoff_fixed(2, 3)` is `[2, 2, 2]`, `backoff_linear(1, 2, 3)` is `[1, 3, 5]`, `backoff_jitter(ds)` randomizes each into `[0, d]`, and a cap is `map(ds, \(d) -> min(d, 30))`. `timeout` stops the body's commands and raises at the call, so a `try` inside the body never sees it. `until` gives up with code 124 too. A command passed straight to one of these is written braced, as in `\() -> ${ make build }`, so that it ends before the call's `)`.

## Input, output, secrets

→ [spec ch. 9](/reference/spec#9-standard-io-and-data-flow), [6.10](/reference/spec#610-secret-bindings)

`stdin` is a reserved identifier bound once per run, always `String`. Structure it in the language: `lines(stdin)`, `from_json(stdin)`, then `cast` or `case`.

`run` writes nothing to stdout, `eval` writes the return value there, and logs and diagnostics always go to stderr. That is what makes `lask eval a | lask run b` work. → [11.3](/reference/spec#113-inputoutput-contract)

```lask
deploy(--key!!: String = get_env("AWS_SECRET_ACCESS_KEY")) = do {
  aws = #amazon/aws-cli:2.31.9{ env: { "AWS_SECRET_ACCESS_KEY": key } }
  $[aws] aws sts get-caller-identity
}
```

`!!` marks a binding secret: the value is masked in the command execution log wherever it later appears. It is allowed on `String` and `String | Null` — a `null` registers nothing, so a secret can default to `null` like any optional parameter — carries no meaning in the type system, and never masks a `CommandResult` or `eval`'s own output. → [12.8](/reference/spec#128-protection-of-sensitive-information-and-retention-policy)

A secret is given to a container in `env`. Written into a command string, as `#{key}`, it is given to the programs the command runs as an argument, which the host's process list shows, and `lask check` warns of it (`W-SECRET-COMMAND-LINE`). The command string itself reaches the shell on its standard input, never on a command line. `lask envs secrets` lists where each secret goes, and `within { secrets: [key] }` makes `lask check` refuse any other: it names the secrets a function's commands may be given, by their `!!` names, and admits them only in `env`. → [10.11](/reference/spec#1011-access-constraints)

A variable whose whole value is a secret reference is resolved when `get_env`, `find_env` or `get_env_or` reads it, and the value is masked like a `!!` one. The program stays the same; only the environment changes. `LASK_SECRETS` lists the stores a run may use. `lask secrets check [fn]` tells you whether they can be reached and read before a task runs. → [9.8](/reference/spec#98-secret-references), [11.10](/reference/spec#1110-secret-references-secrets)

```bash
export LASK_SECRETS=vault VAULT_ADDR=https://vault.example.com VAULT_TOKEN=...
export AWS_SECRET_ACCESS_KEY="{vault://secret/aws#secret_key}"   # {vault://<path>[?version=n]#<field>}
```

## Documentation comments

→ [spec 3.1](/reference/spec#31-comments), [11.6](/reference/spec#116-help-display---help)

The unbroken run of comments directly above a declaration is its documentation, and it is the single source for both `--help` and the editor's hover.

```lask
// Build and publish the image.        <- summary (first paragraph)
//
// Longer description here.
//
// @param tag   The tag to publish.
// @return      The digest that was pushed.
// @example     lask run publish --tag v1.2.0
// @complete tag @keys known_tags
publish(--tag: String = "latest"): String =
  $[#docker:27.3.1-cli] docker push app:#{tag}
```

`@hidden` keeps a declaration out of listings while leaving help by name working. `@complete <param>` steers shell completion, as `@keys <map binding>`, `@file [*.ext]`, `@dir`, or a literal list of choices. Unknown tags are carried through rather than rejected, and `@param` matches after the `-`/`_` mapping, so `out_dir` and `out-dir` name the same parameter.

## Built-in library

→ [spec ch. 15](/reference/spec#15-built-in-library). No overloading: one name, one signature.

| Group | Functions |
| --- | --- |
| Numbers | `add` `sub` `mul` `div` `mod` `abs` `floor` `ceil` `round` `is_integer` `min` `max` `sum` `pow` `sqrt` `clamp` |
| Strings | `length` `concat` `trim` `to_lower` `to_upper` `split` `join` `replace` `contains` `starts_with` `ends_with` `index_of` `substring` `pad_start` `pad_end` `repeat` `lines` `to_string` `to_number` `regex_test` `regex_full_test` `regex_match` `regex_replace` |
| Arrays | `map` `filter` `reduce` `for_each` `append` `concat_array` `size` `is_empty` `first` `last` `slice` `take` `drop` `reverse` `sort` `sort_by` `contains_array` `index_of_array` `find` `find_index` `every` `any` `flatten` `flat_map` `zip` `unique` `range` `enumerate` |
| Maps | `get` `get_or` `has_key` `keys` `values` `set` `remove` `merge` `entries` `from_entries` `map_values` |
| Commands | `run` `shell_quote` `with_container` |
| Async | `spawn` `await` `all` `race` |
| Errors | `recover` `fail` `error` `retry` `retry_if` `until` `timeout` `backoff_fixed` `backoff_linear` `backoff_exponential` |
| Data | `to_json` `from_json` `encode` `decode` `cast` `base64_encode` `base64_decode` `sha256` `md5` |
| Environment | `get_env` `find_env` `has_env` `get_env_or` `mark_secret` |
| Paths | `path_join` `dirname` `basename` `extname` `normalize_path` `is_absolute_path` |
| Filesystem | `read_file` `write_file` `file_exists` `remove_file` `make_dir` `list_dir` `glob` — each takes the `Environment` as its last argument |
| Other | `log` `uuid` `random_string` `backoff_jitter` |

Absence is reported two ways, deliberately: a function that returns a *position* reports it as `-1` (`index_of`, `find_index`), and one that returns a *value* reports it as `Null` (`find`, `find_env`).

## Things that catch people out

- `+` is arithmetic only. Strings join with `concat` or `#{...}`.
- There is no `return`. A block's value is its last statement: stop with `if (bad) { fail(...) }`, and choose with `if`/`else`, `? :` or `case`.
- `if` without `else` is `null` when its condition is false, so its value is `T | Null` — which `#{...}` does not take. Give it an `else` where a value is needed.
- Every `case` needs an `else`, and it must be last.
- A command with no environment is an error, never the host. `#local` is something you write.
- A command string swallows the rest of its line, closing brackets included, so a `$` command cannot sit inside a call's parentheses. Bind it to a name on its own line first.
- A command runs in `/bin/sh` in its container, which reads the string on its standard input, with the project directory mounted at `/work` as the working directory. An image without `/bin/sh` cannot run a command.
- Each command gets a new container: what it leaves outside `/work` is gone by the next one. To keep it, run the commands in one `with_container`.
- A container can write to the whole project directory by default. `base_access: "ro"` makes it read-only; `within` makes `lask check` refuse a command that could write more than you allow.
- `!!` masks a secret in the log, not on the machine: written into a command string, it is an argument of the programs the command runs, which every user of the host can read in its process list. Give it in `env` to a program that reads the variable itself; `--password "$PASSWORD"` puts it back on that program's command line.
- `egress` works through proxy variables. A program that ignores `HTTPS_PROXY` fails to connect rather than going around the proxy. A JVM is given the proxy in `JAVA_TOOL_OPTIONS` by lask-module-tools, and ssh is not given it at all. Name resolution and UDP do not leave the container.
- `within` is checked without running anything, so the run options it depends on have to be known from the source. One read with `get_env` is `E-TYPE-WITHIN-UNPROVEN`. One that comes from a task's argument is checked when `lask run` is given it, before the task starts. A built-in such as `run` or `write_file` is called by its name there: bound to a name or passed to a function, it is `E-TYPE-WITHIN-UNPROVEN` too.
- `lask run` writes nothing to stdout: the return value is not printed, and the command log goes to stderr. To see the value, use `lask eval`.
- A `Bool` parameter is a flag on the command line: a bare `--verbose` is `true`. The word after it is its value only when it is `true` or `false`, so a positional argument that is the text `true` cannot directly follow a flag.
- A task that refers to `stdin` reads it to the end before it starts. Started from a script that leaves stdin open, it waits; give it `</dev/null`. A task that never refers to `stdin` does not read it.
- Conformance is invariant: `Array<Number>` is not an `Array<Any>`.
- Positional parameters cannot have defaults. A keyword parameter without one is required, and a function with a required keyword parameter cannot be passed as a value.
- `for` takes an array, not a number and not a map.
- Interpolating a `String | Null` is a type error — resolve it with `case` first.
- `a?: T` and `a: T | Null` are different questions: the first is about the key, the second about the value.
- A `where` refinement must be proven wherever the program gives it a value, so code that only happens to keep it is refused (`E-TYPE-REFINEMENT-UNPROVEN`). Add the check the prover needs (`n > 0 ? f(n) : ...`), or, for a property you know holds but the prover cannot show, write `where!!`. A predicate starting with a double negation is `where !(!x)`: `where!!` is one token.
- `Array<Number where it > 0>` is a syntax error: the `>` of the comparison would close the type arguments. Name the refined type first: `type Pos = Number where it > 0`, then `Array<Pos>`.
- A type parameter is opaque inside its own body: bound it (`<T: comparable>`), or take the operation you need on a `T` as an argument.

## Where to look next

| Question | Spec |
| --- | --- |
| What exactly is the grammar? | [ch. 3](/reference/spec#3-lexical-specification), [ch. 6](/reference/spec#6-expressions) |
| When does this type check? | [ch. 4](/reference/spec#4-type-system), [ch. 7](/reference/spec#7-static-semantics) |
| What order does this evaluate in? | [ch. 8](/reference/spec#8-dynamic-semantics) |
| How are images resolved and pinned? | [ch. 10](/reference/spec#10-execution-environments) |
| What does the CLI guarantee? | [ch. 11](/reference/spec#11-cli-specification) |
| What appears in the log, and what is masked? | [ch. 12](/reference/spec#12-observability) |
| What is this error code? | [ch. 14](/reference/spec#14-error-system) |
| Show me more complete programs. | [ch. 16](/reference/spec#16-examples), [example/](/examples/) |

Moving an existing project over? [Migrating from Make](/guide/migration/from-make) and [Migrating from GitHub Actions](/guide/migration/from-github-actions) map what you have onto the sections above, one task at a time.
