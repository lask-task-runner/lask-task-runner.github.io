# Upgrading to 0.26

If your project builds an image from a Dockerfile, 0.26 needs you to do two things: list the files the Dockerfile copies, and run `lask sync` once. A project with no Dockerfile has nothing to change, unless it uses `egress`, which can [change the lock](#run-lask-sync-once).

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
