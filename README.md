# How to make a multiplayer game with OpenAI Codex

![Make Your Codex Game Multiplayer](docs/images/card.jpg)

A worked example you can follow step by step: **Codex** builds a single-player browser game with
OpenAI's Game Studio plugin, then, with the **Edgegap** plugin and MCP server, turns it into online
matches: one authoritative server per match on Edgegap, bots in the empty seats, a Find Match
button, and the solo mode still working offline.

Slime Sumo is the game: four slimes on a round platform that shrinks, bump each other off, dash on
Space, last slime standing wins the round, first to 3 rounds wins.

This repo is a recipe, not a live demo. You create your own Edgegap app version and matchmaker,
play, and remove them when you're done. Each server stops itself when its match ends or empties,
so you only pay while people play.

```
Codex + Game Studio ──writes──> solo Phaser game (tag: before)
                                  │
Codex + Edgegap plugin ──────────> src/rules.js  shared by the page and the server
                                   server/       authoritative Node.js server, 4 seats, bots
                                   Dockerfile    linux/amd64 image, port 7777 WebSocket
                                  │
your page ──Find Match──> Edgegap matchmaker ──starts──> one server per match
     <──────────── wss://<id>.pr.edgegap.net:<port> ──  stops itself when the match ends
```

## What happened, in order

Every prompt is in [PROMPTS.md](PROMPTS.md), word for word. The git history keeps each stage.

1. **Solo game** (commit tagged `before`). One prompt with `$game-studio`: Codex wrote a Phaser +
   Vite game in about 5 minutes and fixed one bug of its own (the arena wasn't drawn on the start
   screen). Playtesting found one it missed: when the timer reached 00:00 with two or more slimes
   left, the round never ended.
2. **Online multiplayer** (next commit). One prompt with `$edgegap-vibe-coded`, Edgegap plugin and
   MCP server connected. In about 30 minutes, with no further input, Codex:
   - moved the rules into `src/rules.js`, imported by both the page and the server, and fixed the
     timer bug (at 00:00 the slime closest to the centre wins);
   - added the server from the `edgegap-threejs` templates: four seats, bots for empty ones,
     self-stop when the match ends or empties, a matchmaker ticket check;
   - added Find Match with `@edgegap/sdk`, plus a `?server=` link for joining a server directly;
   - ran a two-tab local test with Playwright and a container test on a random external port;
   - validated the Dockerfile with `edgegap_validate_server_config`, built and pushed the image,
     created the app and its version (`20261125-1613`, WebSocket with TLS on 7777);
   - deployed a test server tagged `agent-test`, joined it from two browser tabs over `wss://`,
     and left nothing running;
   - wrote the matchmaker profile instead of creating a matchmaker, as asked.
3. **Review** (last commits, by hand): the matchmaker token moved to a git-ignored
   `src/config.local.js`, the profile uses the same sizes as the other games on the shared
   matchmaker (2 to 4 players, 1 after 20 s; Codex wrote 1 to 4), CI workflows, this README.

Verified on Edgegap on 2026-11-25: two browser tabs clicked **Find Match** on a shared matchmaker,
were matched onto one server in 16 seconds with two bots in the empty seats, and the server
stopped itself about 30 seconds after both tabs left.

## What you need

- OpenAI Codex (CLI, IDE extension or the ChatGPT desktop app) signed in with ChatGPT, with two
  plugins: **Game Studio** from the Plugins Directory, and **Edgegap**:

  ```bash
  codex plugin marketplace add edgegap/llm-agent-skills
  codex plugin add edgegap@edgegap
  codex mcp login edgegap
  ```

  The Edgegap plugin connects the hosted MCP server; `codex mcp login edgegap` opens the Edgegap
  sign-in in your browser. No API token is needed, and nothing goes into the project.
- An Edgegap account (app.edgegap.com). The free tier is enough: one matchmaker that stops about
  3 hours after each start, one server at a time.
- An Edgegap API token (dashboard: Account > API tokens) and Docker, for the setup script below, or
  GitHub Actions (`.github/workflows/server-image.yml`, secret `EDGEGAP_API_TOKEN`).
- Node.js 22.

On Windows, the Codex CLI's sandbox only allowed reading files here, so step 2 ran with
`--dangerously-bypass-approvals-and-sandbox`, started in this folder. In the ChatGPT desktop app or
on macOS and Linux, the normal workspace-write sandbox applies.

## Run it

```bash
npm install
npm run dev                       # solo game at http://localhost:5173
```

Online, against a server you deployed (Edgegap dashboard > Deployments: `wss://<fqdn>:<external port>`):

```
http://localhost:5173/?server=wss://<fqdn>:<port>
```

With a matchmaker: [Set up with the API](#set-up-with-the-api) creates it and prints its URL and token. Put
them in `src/config.local.js` (git-ignored):

```js
export default { url: 'https://<id>.edgegap.net', token: '<matchmaker auth token>' };
```

The matchmaker Auth Token is a client token, made to ship in game pages. Never put your Edgegap API
token in the page, the repo or the image.

Tests: `node tools/e2e-local.mjs` (local server, two headless Chrome tabs) and
`node tools/e2e-container.mjs ws://127.0.0.1:<port>` against `docker run -p <port>:7777`.

## Set up with the API

The online mode needs a server image, an app version and a matchmaker in your account. One script
does all of it with the Edgegap API (v3): it creates your container registry if needed, pushes the
image with short-lived credentials (deleted after the push), creates the app and a version named with
a UTC timestamp, creates and starts a matchmaker from [matchmaker/slime-sumo.json](matchmaker/slime-sumo.json)
and prints its URL and token. It needs Node.js 22 and Docker.

```bash
export EDGEGAP_API_TOKEN="token <your API token>"
docker build --platform linux/amd64 -t slime-sumo:local .
node scripts/edgegap-setup.mjs --image slime-sumo:local --origins https://<user>.github.io
```

PowerShell: `$env:EDGEGAP_API_TOKEN = "token <your API token>"`, then the same two commands.
`--origins` adds the origin that serves your page to the matchmaker's `allowed_cors_origins`
(`http://localhost:5173` is already there). The script is idempotent: it reuses the registry, the app
and a matchmaker with the same `--name` (default `slime-sumo`). `--app`, `--tag` and `--only` are in
the script header; `--delete` stops and removes the matchmaker. The free tier runs up to 3 matchmakers
per organization, and each runs about 3 hours per start.

Copy the printed URL and token into `src/config.local.js`, run `npm run dev` and click **Find Match**.
To check the whole path with two headless players:
`MM_URL=<url> MM_TOKEN=<token> node tools/e2e-matchmaker.mjs`.

### The same steps with curl

`$EDGEGAP_API_TOKEN` holds `token <your API token>`; `<tag>` is a UTC timestamp such as `20261217-1530`.

1. **Registry** (idempotent, no body; returns `registry_host` and `project`):

   ```bash
   curl -X POST https://api.edgegap.com/v3/container-registry -H "Authorization: $EDGEGAP_API_TOKEN"
   ```

2. **Short-lived credentials** (returns `id`, `username`, `secret`), then log in, tag, push, and delete them:

   ```bash
   curl -X POST https://api.edgegap.com/v3/container-registry/short-lived-credentials -H "Authorization: $EDGEGAP_API_TOKEN" -H "Content-Type: application/json" -d '{"label":"slime-sumo"}'
   ```

   ```bash
   echo "<secret>" | docker login registry.edgegap.com --username "<username>" --password-stdin
   ```

   ```bash
   docker build --platform linux/amd64 -t registry.edgegap.com/<project>/slime-sumo-server:<tag> .
   ```

   ```bash
   docker push registry.edgegap.com/<project>/slime-sumo-server:<tag>
   ```

   ```bash
   curl -X DELETE https://api.edgegap.com/v3/container-registry/short-lived-credentials/<id> -H "Authorization: $EDGEGAP_API_TOKEN"
   ```

3. **App and version**: 256 CPU units, 512 MB, one port `7777` named `gameport` with protocol WS and TLS Upgrade on, max duration 30 minutes. The script also sets the server's environment variables (`REQUIRE_TICKET=1`, the self-stop timeouts); see its `envs` list.

   ```bash
   curl -X POST https://api.edgegap.com/v1/app -H "Authorization: $EDGEGAP_API_TOKEN" -H "Content-Type: application/json" -d '{"name":"slime-sumo","is_active":true,"image":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="}'
   ```

   ```bash
   curl -X POST https://api.edgegap.com/v1/app/slime-sumo/version -H "Authorization: $EDGEGAP_API_TOKEN" -H "Content-Type: application/json" -d '{"name":"<tag>","is_active":true,"docker_repository":"registry.edgegap.com","registry_profile":"Edgegap","docker_image":"<project>/slime-sumo-server","docker_tag":"<tag>","req_cpu":256,"req_memory":512,"req_video":0,"max_duration":30,"restart_policy":"never","envs":[{"key":"REQUIRE_TICKET","value":"1","is_secret":false}],"ports":[{"name":"gameport","port":7777,"protocol":"WS","to_check":true,"tls_upgrade":true}]}'
   ```

4. **Matchmaker**: set `profiles.slime-sumo.application.version` in `matchmaker/slime-sumo.json` to `<tag>` (and add your page's origin to `allowed_cors_origins`), then create the instance with that file (without its `version` field) as `config`, start it, and read its URL and token:

   ```bash
   curl -X POST https://api.edgegap.com/v3/managed-services/matchmaking/instances -H "Authorization: $EDGEGAP_API_TOKEN" -H "Content-Type: application/json" -d '{"name":"slime-sumo","config":<contents of matchmaker/slime-sumo.json>,"tier":"free","location":null,"service_version":"3.3.3"}'
   ```

   ```bash
   curl -X POST https://api.edgegap.com/v3/managed-services/matchmaking/instances/<id>/start -H "Authorization: $EDGEGAP_API_TOKEN"
   ```

   ```bash
   curl https://api.edgegap.com/v3/managed-services/matchmaking/instances/<id>/access -H "Authorization: $EDGEGAP_API_TOKEN"
   ```

Prefer the dashboard? Container Registry, Applications and Matchmakers there offer the same steps.

## Keep Codex on track

Copy the Edgegap section from
[`skills/edgegap/assets/AGENTS.md`](https://github.com/edgegap/llm-agent-skills/blob/main/skills/edgegap/assets/AGENTS.md)
into your repo's `AGENTS.md`: authoritative server, token never in the repo, timestamped image tags,
ask before deploying.

## Clean up

Each server stops itself. When you're done: `node scripts/edgegap-setup.mjs --delete` stops and removes the
matchmaker; delete the app version and image if you don't need them.

## Licence

MIT. Phaser is MIT-licensed.
