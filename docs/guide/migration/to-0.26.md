# Upgrading to 0.26

Most projects need little or no change. Run these in order; the rest of this page says what to do about what they report.

```sh
lask check    # what 0.26 no longer accepts
lask sync     # builds the images of your Dockerfiles again
```

`lask check` does not find four of the changes. Look for these yourself:

- [a Dockerfile that copies files](#list-the-files-a-dockerfile-copies), which `lask sync` reports
- [a hole in `$(...)` that relied on its value being split into words](#a-value-in--is-one-argument)
- [JSON that repeats a key](#json-may-not-repeat-a-key)
- [a variadic function passed as a value](#a-variadic-function-passed-as-a-value)

0.26 also fixes two security problems: a value in a command could be run by the shell in some places, and `lask check` could accept a function that reaches past its `within`. That is why it refuses some code that 0.25 accepted. Every version up to 0.25.0 is affected; see the advisory, [GHSA-vqc5-gfv6-4xjp](https://github.com/lask-task-runner/lask/security/advisories/GHSA-vqc5-gfv6-4xjp).

## List the files a Dockerfile copies

A Dockerfile that copies files from the project needs them named in `inputs`:

```lask
app = #./Dockerfile                                   // 0.25
app = #./Dockerfile(inputs = ["requirements.txt"])    // 0.26
```

- Each entry is a file or a directory. The path is relative to the build context, which is the Dockerfile's directory unless `context` names another.
- List everything `COPY`, `ADD` and `RUN --mount=type=bind` read from the context. `COPY --from=<stage or image>` reads from another image and needs no entry.
- A Dockerfile that copies nothing from the context needs no `inputs`.

Up to 0.25, Lask did not notice when a copied file changed: `lask sync` found the old image and reported it `present`, and tasks kept running in it. Now the contents of the `inputs` decide which image is used, so a change to one of them means a new build.

If you miss a file, `lask sync` fails and says why:

```text
ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ...: "/requirements.txt": not found
note: a build is given only the files the recipe's 'inputs' name, as #./Dockerfile(inputs = ["package.json"]) (spec 10.2)
```

`lask check` does not read Dockerfiles, so it cannot find this for you.

## Run `lask sync` once

Every image built from a Dockerfile gets a new name in 0.26, whether or not it has `inputs`. Until it is built again, a task that uses it stops:

```text
E-IO-IMAGE-MISSING: image for recipe 'Dockerfile' is not materialized; run 'lask sync'
```

Run `lask sync` on each machine after upgrading. Commit `lask.lock.json` if it changed, which it does when you add `inputs`; otherwise `lask sync --frozen` fails in CI. The images 0.25 built stay on the machine under their old names, `lask/<hash>`, until you remove them.

The lock can also change if you use [`egress`](/guide/concepts#what-a-container-can-reach). 0.26 corrects when it pins the proxy: not for a declaration nothing uses, and also for a `command` declaration that only `lask cmd` runs.

## Move a value out of the places it cannot be escaped

A hole `#{x}` reaches the command as text, whatever characters it holds. In a few places of a shell script no escaping can promise that, and a hole there is now `E-TYPE-COMMAND-SYNTAX`:

```text
main.lask:2:3-2:7: E-TYPE-COMMAND-SYNTAX [static]: a value cannot be written in a here-document, which a line of the value could end; give the value to a shell variable before it (v=#{...}; ...) and write "$v" there
```

| Hole in | Write instead |
|---|---|
| a here-document, `<<EOF` | a shell variable, as below |
| a parameter expansion, `"${NAME:-#{x}}"` | a shell variable: `fallback=#{x}; echo "${NAME:-$fallback}"` |
| arithmetic, `$((#{n} + 1))` | the result, computed in Lask: `#{n + 1}` |
| `$'#{x}\n'` | `'#{x}'` or `"#{x}"`, with `printf` for the newline: `printf '%s\n' #{x}` |
| a comment, `# building #{x}` | nothing: take the hole out |
| right after an unquoted `$`, `$#{x}` | `\$#{x}`, for a dollar sign before the value |

A shell variable carries a value into a here-document unchanged:

```lask
// 0.25
show(text: String): String = $[#local]{ cat <<EOF
#{text}
EOF
}

// 0.26
show(text: String): String = $[#local]{ text=#{text}; cat <<EOF
$text
EOF
}
```

Do not use a shell variable for arithmetic: the shell evaluates what the variable holds.

A few rarer places are refused too, such as a hole after a `case` inside `$(...)`; the message says what to write, and the [language specification](/reference/spec) (6.6) lists them all. Raw holes, `#!{x}`, work as before, and are not a way around this error for a value that comes from outside the program.

## A value in `"$(...)"` is one argument

A hole inside a quoted command substitution is now escaped for its place inside the substitution. `lask check` reports nothing, but the command can receive something else:

```lask
f(x: String): String = $[#local] echo "$(printf '[%s]' #{x})"
```

| `x` | 0.25 | 0.26 |
|---|---|---|
| `a b` | `[a][b]` | `[a b]` |

- If you added quotes to keep the value together, `"$(printf '[%s]' "#{x}")"`, they are no longer needed, and do no harm.
- If you relied on the split, to pass several flags in one string, take an array and write one hole for each, or use a raw hole `#!{flags}` for flags your own code chose.

## Fix what `within` now reports

`lask check` follows more of what a function reaches, so a `within` that passed can now fail. There are two errors.

**`E-TYPE-WITHIN-EXCEEDED`: the function does reach past its bound**, and 0.25 missed it. This can happen where the use is in the default of a keyword parameter, in a function that calls itself with other arguments, or in an instance of a [class](/reference/spec):

```lask
access Contained = { runs: ["container"] }

name(--of: String = $[#local]{ uname }): String = of
show(): String within Contained = name()   // name() runs uname on the host
```

Change the function, or widen the `within` if the use is intended. The note `reached through show → name` says where it is.

**`E-TYPE-WITHIN-UNPROVEN`: a built-in such as `run`, `read_file` or `write_file` is used as a value**, so what it is called with is not known. Call it by its name:

```lask
// 0.25
go(cmd: String): String within Contained = do {
  f = run
  f(#alpine:3.22.2, cmd).stdout
}

// 0.26
go(cmd: String): String within Contained = run(#alpine:3.22.2, cmd).stdout
```

Where a function is wanted, as in `map`, write a lambda that makes the call. Without a `within`, using `run` as a value is still fine.

## JSON may not repeat a key

`{"a": 1, "a": 2}` is now an error; 0.25 used the first value and ignored the rest. It applies to an argument on the command line (`E-CLI-USAGE`), and to `from_json` and `decode` (`E-IO-DATA-DECODE`):

```text
E-CLI-USAGE: argument '{"a":1,"a":2}' has an object with the key 'a' more than once
```

Correct what writes the JSON. YAML is read as before.

## A variadic function passed as a value

A variadic function given to another function, such as `map`, received its array wrapped in another one. It now receives the array itself, as its type says:

```lask
s(...xs: Array<Number>): String = to_json(xs)
f(): Array<String> = map([[1], [2, 3]], s)
// 0.25: ["[[1]]","[[2,3]]"]
// 0.26: ["[1]","[2,3]"]
```

If you unwrapped the extra array yourself, with `xs[0]` for example, remove that. Calls by name, `s(1, 2)`, work as before.

In a function that calls itself, `f(drop(xs, 1))` with a variadic `f` is now `E-TYPE-MISMATCH`: 0.25 wrapped the array again on each call, and such a function could run forever. Move the recursion to a function that takes an array:

```lask
total(...xs: Array<Number>): Number = total_of(xs)
total_of(xs: Array<Number>): Number = is_empty(xs) ? 0 : first(xs) + total_of(drop(xs, 1))
```
