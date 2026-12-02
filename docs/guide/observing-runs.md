# Seeing what ran

A run's log shows what is running while it runs. Lask can also tell you afterwards what ran, how long each part took and how it ended: in a few lines at the end of the log, or as a trace and logs in an OpenTelemetry backend such as Grafana.

This page uses a task that tests a Go program, builds it for four platforms at once, and writes checksums:

```lask
command { "go" } on #golang:1.27.2-trixie
command { "sha256sum", "rm" } on #alpine:3.22

// Test, build for every platform, and write checksums.
release(--version: String = "dev"): Array<String> = do {
  test()
  $ rm -rf dist
  binaries = all(map(platforms, \(p: Platform) -> async build(p.os, p.arch, version = version)))
  concat_array(binaries, [checksums()])
}
```

## A summary at the end of the run

`--summary` ends the run with a summary on stderr: how the run ended, how long it took, and one row per command.

```console
$ lask run --summary release --version v1.2.0
...
summary: release (main.lask) succeeded after 9.6s
  #1  #golang:1.27.2-trixie  go vet ./...                                                  3.7s  exit 0
  #2  #golang:1.27.2-trixie  go test ./...                                                 4.2s  exit 0
  #3  #alpine:3.22           rm -rf dist                                                   0.1s  exit 0
  #4  #golang:1.27.2-trixie  go build -trimpath -ldflags "-X main.version=v1.2.0" -o '...  4.9s  exit 0
  #5  #golang:1.27.2-trixie  go build -trimpath -ldflags "-X main.version=v1.2.0" -o '...  4.9s  exit 0
  #6  #golang:1.27.2-trixie  go build -trimpath -ldflags "-X main.version=v1.2.0" -o '...  4.9s  exit 0
  #7  #golang:1.27.2-trixie  go build -trimpath -ldflags "-X main.version=v1.2.0" -o '...  4.9s  exit 0
  #8  #alpine:3.22           cd dist && sha256sum hello_* > checksums.txt                  0.1s  exit 0
  8 commands: 8 succeeded
```

The summary is written however the run ends, when it fails or is stopped with Ctrl-C too, and it does not change the exit code. The numbers are the ones in the log (`[#golang:1.27.2-trixie:4]`), so a failed row leads to its lines above. It is masked as the log is: a `!!` secret is `***` here too. Under `--log-format json`, the summary is one JSON object with a `summary` field. `--summary` works with `run`, `eval` and `cmd`; in CI, it puts what ran and what failed at the end of the job's log, where you look first.

## Traces and logs in Grafana

`lask otel serve` starts a local viewer on Docker: Grafana, with Tempo for traces, Loki for logs and an OpenTelemetry collector, in one container. `--detach` returns once it is up:

```console
$ lask otel serve --detach
starting lask-otel (Grafana, Tempo and an OTLP collector)
Grafana:    http://localhost:3000
OTLP/HTTP:  http://localhost:4318
...
```

It also prints links to the traces and the logs of lask runs in Grafana. Then send a run to it with `--otlp-endpoint`, or set `OTEL_EXPORTER_OTLP_ENDPOINT` to send every run in the shell:

```console
$ lask run --otlp-endpoint http://localhost:4318 release --version v1.2.0
```

The run is one trace. The root span is the run, each call of a function you declared is a span inside the call it was made from, and each command is a span inside the function that ran it. Calls started with `async` sit side by side, so you see what ran at the same time and where the time went:

![The trace of lask run release in Grafana: the run, release inside it, test with go vet and go test side by side, rm -rf dist, then four build spans running at the same time, each with its go build command, and checksums at the end.](/media/otel-trace.png)

**Related logs** opens the run's log in Loki. Each line carries the trace and the span it belongs to, so the lines of one span are a click away from the span, and the other way around:

![The logs of the same run in Grafana, oldest first: the start line of each command, its output, and its exit line.](/media/otel-logs.png)

A span ends in error when its command exits non-zero or its function fails, and a failed run's diagnostic, with its stack trace, is in its logs. What is sent is what stderr shows: secrets are masked before anything leaves the machine.

`lask otel stop` stops the viewer and removes it. Nothing is kept: the viewer is for looking at runs as you work, not for storing them. It listens on `127.0.0.1` only, since its Grafana lets in anyone who reaches it without signing in.

## Sending runs to your own backend

Any backend that accepts OTLP over HTTP takes the same trace and logs: Grafana Cloud, Honeycomb, Datadog, Jaeger, or a collector of your own. Lask reads the standard OpenTelemetry variables, so a CI job sets them once:

```yaml
env:
  OTEL_EXPORTER_OTLP_ENDPOINT: https://otlp.example.com
  OTEL_EXPORTER_OTLP_HEADERS: authorization=Bearer ${{ secrets.OTLP_TOKEN }}
  OTEL_RESOURCE_ATTRIBUTES: ci.run.id=${{ github.run_id }}
```

`OTEL_RESOURCE_ATTRIBUTES` attaches the job's own identifiers to every span and log line. `OTEL_SERVICE_NAME` changes the service name from `lask`. The protocol is OTLP/HTTP with JSON. When a job's own trace context is in `TRACEPARENT`, the run's trace becomes part of it.

Exporting never fails a run. If the backend cannot be reached, the run ends as it would have, with the warning `W-OBS-EXPORT` at the end.

## Where to look next

- [Running in CI](./ci) sets Lask up in a CI job.
- The specification has the details: the summary in [12.9](/reference/spec#129-run-summary), the trace in [12.10](/reference/spec#1210-trace-export), the logs in [12.11](/reference/spec#1211-log-export), and `lask otel` in [11.13](/reference/spec#1113-servers-lsp-otel).
