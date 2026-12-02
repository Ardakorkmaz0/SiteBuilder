# Editor performance benchmark

Run from a Linux checkout with installed frontend dependencies, the backend
virtual environment, Node 22+, PostgreSQL command-line tools, Firefox (with
WebDriver BiDi), curl, and setsid.

```sh
scripts/perf/run.sh > /tmp/sitebuilder-perf.jsonl
PERF_CASES=html-large PERF_PROFILES=wifi scripts/perf/run.sh
```

The default is three samples per fixture and network profile, followed by
their medians. Each sample opens a production build with its browser cache
bypassed, edits a heading in the real editor, waits for the successful save
and verifies the stored text through the API. The output records the cold
opening time, site-request time, save time, request method and body bytes.
The first canvas save can include the one-time normalization of mobile
layout. Later samples use the same project.

The fixtures are an 18-block canvas, an 880-block canvas over four pages,
a 15-section HTML page and five 180-section HTML pages with approximately
250 KB of deterministic extra data per page. Font requests to Google are
blocked to isolate the link model. The proxy allocates shared bandwidth per
direction and adds half of the RTT on each side. The profiles are loopback,
10/2 Mbit/s with 80 ms RTT, and 5/1 Mbit/s with 160 ms RTT. This model batches
delivery by resource and does not model TCP or HTTP/2 multiplexing.

The runner chooses and prints four free loopback ports for PostgreSQL, API,
the static web/API proxy and Firefox. It creates its own empty database,
synthetic account and Firefox profile in a temporary directory. On exit or
interrupt it stops only the processes it launched and deletes that directory.
The commands never connect to the live site or an existing database.

Use `PERF_REPEATS`, `PERF_CASES` and `PERF_PROFILES` to narrow a run.
`PERF_FRONTEND_SOURCE` and `PERF_BACKEND_SOURCE` can point to the frontend
and backend directories of other local checkouts for before/after or
compatibility runs. The default Python is `backend/.venv-linux/bin/python`;
override it with `PERF_PYTHON` if needed. Run on an idle machine. This is not
part of CI.
