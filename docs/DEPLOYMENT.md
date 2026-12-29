# Deployment & running

Three ways to run the board, easiest first. All of them assume you've done the one-time
[setup](SETUP.md) (a filled-in optional personal override at `~/.ai/config.json`; project
defaults are in `config/jira-board.config.json`). The Jira token is added in the board itself,
with the key button in the header — it is stored in `setup/.env`.

---

## Option A — Docker (recommended)

Self-contained: builds the app, runs the fetch on start, then refreshes on the schedules you set in
Preferences → **Background jobs**, and serves the board. Needs Docker; Node.js (22.12+) on the host
lets the script build the app there, which is the reliable path.

### One command

```bash
npm install                        # once, so the board can be built on your machine
bash scripts/start-jira-board.sh
```

Then open **http://localhost:4321/dist/index.html** (on macOS the script opens it for you). First run:
the empty board shows **Add API keys first** — paste your Jira token there (or use the key button in
the header), then **Refresh**.

No Node on the machine? `docker compose up -d --build` works too, but builds the app inside the image
(see the pitfalls below).

### What that does

The script builds `dist/` on the host, then `docker-compose.yml` builds the board image and starts
**JIRA-Board** and **AI-Intern**, plus **AI-Ollama** when local AI is wanted (Preferences → Features →
**AI-Ollama container** on and a model in `jira-intern/models/`; otherwise that container is created
but left stopped):

- Mounts `./setup` (the API keys, `setup/.env`) — read-write into JIRA-Board, because the API keys
  dialog writes it, and read-only into AI-Intern, which re-reads it on every cloud call. It is a
  **directory** mount: a save replaces the file (temp + rename) and a single-file bind would stay on
  the old inode. On a Linux host `./setup`, like `./jira-intern`, must be writable by uid 1000.
  Prefer environment variables? `env_file: setup/.env` or `-e JIRA_PERSONAL_TOKEN=…` still work and win
  over the file.
- Fetches once on start (`config/jira-board.config.json → refresh.onStart`; a `REFRESH_ON_START` set in
  the container's environment wins). Every later refresh is started by the board server's scheduler on the cadences in
  Preferences → **Background jobs** (active tickets, whole board, PR reports) — there is no fixed
  interval in the container.
- Persists data on the host via the `./jira-intern` bind mount; local model weights live in
  `./jira-intern/models` (AI-Ollama's store).

### Everyday commands

```bash
docker compose logs -f              # watch fetch + server logs
docker compose down                 # stop
bash scripts/start-jira-board.sh    # rebuild + redeploy after a code change
```

### Deploy pitfalls (read once, save hours)

- **Prefer `bash scripts/start-jira-board.sh` over raw compose.** It builds `dist/` on the HOST and passes
  `--build-arg DIST_SOURCE=prebuilt`. Building inside the image needs `npm ci` over the Docker
  VM's network, which can silently skip optional native packages — TypeScript 7's platform
  binaries among them — and the build then dies with
  `Unable to resolve @typescript/typescript-linux-arm64`. The script falls back to the in-image
  build when the host has no `npm` or no `node_modules` (run `npm install` once), or when the host
  build fails — look for `✓ Host build OK` in its output.
- **Never add `--pull`** to the image build: Docker Hub pulls can crawl from the VM, and the base
  image is already cached (`PULL=1 bash scripts/start-jira-board.sh` re-pulls on purpose). If BuildKit
  hides a build error, rerun with `docker build --progress=plain -f docker/Dockerfile .` to see the
  real message.
- **The data mount follows the deploy directory.** Compose bind-mounts `./jira-intern` and `./setup`, so your
  tickets and API keys live in whatever checkout you last deployed from — and a git worktree or a fresh clone has none
  of it (data.json, the cache and `setup/.env` are git-ignored). `scripts/start-jira-board.sh` now carries the **data**
  across for you (`scripts/seed-runtime-data.sh`): before it removes the old containers it finds the folder the running
  board reads from, else the repo's main checkout, and — only when this checkout has no `data.json` — copies
  `data.json`, `data.js`, `.state.json`, the dot-settings files, `cache/`, `reports/`, `tickets/`, `assets/` and
  `.health/`. It never overwrites a file, never copies a lock or a half-finished run, a log or the model store, and
  **never copies `setup/.env`** (credentials are the owner's to duplicate): when the keys are missing it prints the one
  `cp` to run, or add them again with the key button. Without the keys every refresh stops with "Intern could not run —
  no Jira token yet. Add it with the key button in the header." To do it by hand: `docker inspect JIRA-Board --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}'`
  shows where the current data is.

> **After changing any code in `src/`** you must rebuild — run `bash scripts/start-jira-board.sh`
> again; the app is baked into the image at build time. Changing only *data* does not need a
> rebuild; the container refetches.

### macOS: the double-click launcher

`scripts/start-jira-board.sh` wraps all of this: it starts Docker if needed (Docker Desktop on macOS; on Linux, WSL and
Git Bash it stops and says what to run — `sudo systemctl start docker`, or start Docker Desktop), frees the fixed port,
rebuilds, redeploys the same container on the same port, waits for health, and opens the board.
Clicking it repeatedly is always safe.

```bash
bash scripts/start-jira-board.sh
```

To make it a Desktop shortcut, use [`setup/Start Jira Board.command.template`](../setup/Start%20Jira%20Board.command.template).

---

## Option B — Static file (no server at all)

The production build is a single self-contained `dist/index.html`. If a data dump already exists
(`jira-intern/data.js`), just open it:

```bash
open dist/index.html          # macOS — or double-click "scripts/Open Board.html"
```

It reads the last dump straight off `file://`. The header's **Reload** button (or press `r`)
re-reads the latest `data.js`. To refresh the *data*, run a fetch in a terminal
(`bash jira-intern/local-runner/run-intern.sh`) — you never rebuild the app to see new data.

To produce `dist/index.html` yourself:

```bash
npm install
npm run build                 # → dist/index.html (single file, JS/CSS inlined)
```

---

## Option C — Live local server

Turns the header button into a real **Refresh** that runs the fetch on your machine, shows a
spinner, and reloads when fresh data lands.

```bash
npm run serve                 # prints http://localhost:4321/dist/index.html
```

If a run is already going (even one you started in a terminal), the button reattaches to it;
refresh the page mid-run and it reconnects instead of looking idle.

---

## Refreshing the data by hand

```bash
bash jira-intern/local-runner/run-intern.sh        # active tickets (daily)
bash jira-intern/local-runner/update-completed.sh  # full Completed archive (weekly)
```

Both rewrite `jira-intern/data.json` + `data.js`; reload the board to see the result.

## PR Readiness Reports

Generated automatically in the background after each fetch (see `config/jira-board.config.json → reports`). By hand:

```bash
bash jira-intern/local-runner/pr-report.sh PROJ-290           # one ticket (base + AI enrichment)
bash jira-intern/local-runner/pr-reports-backfill.sh --year 2026    # every 2026 ticket that has a PR
bash jira-intern/local-runner/pr-reports-backfill.sh --no-ai        # deterministic only — fast, no agent
bash jira-intern/local-runner/pr-reports-backfill.sh --force        # rebuild even if current
```

Output: `jira-intern/reports/<KEY>.json` (+ `reports/index.js` for `file://`). **Git-ignored** — real
PR/Jira content never leaves the machine. Docker writes the deterministic base in JIRA-Board, then
enqueues enrichment for AI-Intern while AI is on (Preferences → Features → **AI**). Download a local
model from Preferences, or, with the container running, `docker exec AI-Ollama ollama pull qwen2.5-coder:7b`.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Board loads but is empty | No dump yet. Run a fetch (Option A refetches on boot; or run `run-intern.sh`). |
| "no Jira key found (JIRA_PERSONAL_TOKEN or ATLASSIAN_TOKEN) — skipping fetch" / "no API keys yet" / the toast "Intern could not run — no Jira token yet" | No Jira token saved yet. Add it with the key button in the board header (stored in `setup/.env`), then Refresh. Check `./setup` is mounted (`docker inspect JIRA-Board`). |
| Saving a key fails ("could not write setup/.env") | `./setup` is not writable by the container's uid 1000 (Linux hosts): `sudo chown -R 1000 setup`. |
| No build chips / "Jenkins unreachable — builds carried forward" | Jenkins keys saved? `jenkins.jobs` set in `~/.ai/config.json`? The container must reach the Jenkins host (VPN, DNS, a private CA in `~/.ai/ca-bundle.pem`). See [`INTEGRATIONS.md`](INTEGRATIONS.md#jenkins-multibranch-pipelines-json-api). |
| The run notes / key window say "Checkmarx: … carried forward — …" (`unreachable`, `auth-failed`, `budget-exhausted`) or "Checkmarx not configured — missing …" | Check `CHECKMARX_API_KEY` + `CHECKMARX_BASE_URL` (https), and `CHECKMARX_AUTH_URL` when the IAM host differs. Only vulnerability-fix tickets with a PR are asked. Targets all "Not found"? `python3 jira-intern/checkmarx.py diagnose <KEY>` shows what Checkmarx returned. |
| The run notes / key window say "Dynatrace: … carried forward — …" (`unreachable`, `auth-failed`, `budget-exhausted`) or "Dynatrace not configured — missing …"; a drawer link says *Tenant not listed* | `DYNATRACE_PAT` (a platform token with `storage:spans:read`, `storage:events:read`, `storage:logs:read`, `storage:buckets:read`) and a listed tenant (`DYNATRACE_TENANTS=prod=abc12345`) in the key dialog; the container must reach `<tenant>.apps.dynatrace.com` (VPN, DNS, a private CA in `~/.ai/ca-bundle.pem`). A link to a tenant that is not in the list is never fetched — add it. Only tickets with a Dynatrace link are asked. `python3 jira-intern/dynatrace.py inspect "<link>"` shows what the board makes of a link and what the tenant returns ([`INTEGRATIONS.md`](INTEGRATIONS.md#dynatrace-links-in-a-ticket-read-only-dql)). |
| Port 4321 in use | `scripts/start-jira-board.sh` frees it automatically; otherwise `docker compose down` or stop the process on that port. |
| `Name or service not known` for your Jira host | Docker DNS (common on VPN). Uncomment the `dns:` block in `docker-compose.yml` and recreate. See [DNS](#dns). |
| A report's CI row says "`<host>` could not be resolved from the AI-Intern container" (formerly `<urlopen error [Errno -3] Temporary failure in name resolution>`) | Docker's DNS flapped inside **AI-Intern** — the container that builds the AI-enriched report. Retry once; if it repeats, pin the DNS server your VPN uses: see [DNS](#dns). |
| Container exits immediately | `docker logs JIRA-Board` — usually a bad token or unreachable host. |
| Changed `src/` but UI looks old | Rebuild and redeploy: `bash scripts/start-jira-board.sh` (builds on the host, then the image). |

### DNS

The containers resolve host names through Docker Desktop's DNS proxy, which can drop answers for a few
seconds (VPN connects, laptop wake, Wi-Fi changes). The symptoms:

- the board's fetch log: `Name or service not known` for the Jira or Bitbucket host;
- a PR report's **CI** row: "`<host>` could not be resolved from the AI-Intern container" (the AI-Intern
  worker asks Bitbucket for the build status of each PR on every enriched report; the message was a raw
  `[Errno -3] Temporary failure in name resolution` before).

A retry usually works. If it keeps happening, tell the container which DNS server to use — the one your
laptop uses on the VPN, **not** a public resolver (internal hosts do not resolve there):

1. Find it: macOS `scutil --dns | grep nameserver` · Linux `resolvectl status` · Windows `ipconfig /all`.
2. In `docker-compose.yml`, uncomment the `dns:` lines under **jira-ai** (and under **jira-board** when its
   fetch log shows the same error), put the server(s) in, and recreate:
   `docker compose up -d --force-recreate jira-ai` (add `jira-board` if you edited it).
3. Check from inside: `docker exec AI-Intern python3 -c "import socket; print(socket.gethostbyname('<your bitbucket host>'))"`.

The `dns:` blocks ship commented out on purpose: a hard-coded server breaks the moment you leave the VPN.
