# Astrillion — LAN + Internet Multiplayer

Single-player is unchanged. Multiplayer uses the existing room/lobby, shared-seed
game, live progress, disconnect handling, final leaderboard, **Play Again**, and
**Leave Room** flows.

Files: `index.html`, `server.js`, `3v75djskw90ln2.csv`, and optionally
`launch-public-multiplayer.sh`. Keep the game, server, and questions file in the
same folder. **No `npm install` is needed; Node.js is required.**

---

## 1. Players anywhere — recommended Cloudflare Tunnel

On the one computer that will host rooms:

```sh
cd astrillion
./launch-public-multiplayer.sh
```

If `cloudflared` is not installed, the script downloads the official binary into
`.tools/cloudflared`. Supported automatic downloads: macOS Apple Silicon,
macOS Intel, Linux x86_64, and Linux ARM64. On other systems, install
[`cloudflared`](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/)
yourself. No Cloudflare login or paid service is needed for a Quick Tunnel.

The script:

1. Starts `node server.js`.
2. Starts `cloudflared tunnel --url http://127.0.0.1:8787`.
3. Waits for a public address like `https://random-name.trycloudflare.com`.
4. Prints `wss://random-name.trycloudflare.com` as **Multiplayer server address**.
5. Prints a **Direct play URL** served by your laptop.
6. Optionally prints your **GitHub Pages** URL, configurable with
   `GITHUB_PAGES_URL=https://twelve12-max.github.io/astrillion/`.

### Join from any device anywhere

**Direct page**

Open the printed `https://random-name.trycloudflare.com` address.

**Existing GitHub Pages / static HTTPS page**

1. Open `https://twelve12-max.github.io/astrillion/`.
2. Click **Multiplayer**.
3. Enter `wss://random-name.trycloudflare.com`.
4. Choose **Host Room** or **Join Room**.
5. Share / enter the six-digit room code.

Enter **`wss://…`**, not `ws://…`, `https://…`, or `ws://…`. From HTTPS,
insecure `ws://` connections are blocked. The `wss://` address printed by the
script has no extra `:8787`; Cloudflare serves secure WebSockets on its public
port. Both `wss://…` and `wss://…/mp` are accepted; `/mp` is added internally.

### Requirements

- Keep the laptop **awake, online, and this script running**.
- Keep `node server.js` and `cloudflared` running.
- No player needs Node, the questions file, port forwarding, or installation.
- No inbound router port needs opening; `cloudflared` makes an outbound
  connection. `server.js` listens on `0.0.0.0`; cloudflared connects to
  `http://127.0.0.1`, and local/LAN clients can also connect directly.
- Players need internet access; LAN-only play does not.
- The host in the game is a **player connected to `server.js`**, not necessarily
  the person who started `cloudflared`. The laptop running `server.js` must stay
  online. If that host player leaves/closes the room, `server.js` sends
  **“The host has closed the room.”**; stopping `cloudflared` removes public
  access for everyone.

### Stop / cleanup

Press **Ctrl+C**, or kill the script with `SIGTERM`. Its cleanup trap:

- stops `cloudflared`, shutting down the public tunnel;
- sends `SIGTERM` to `server.js`, which sends `host-left`, removes active rooms,
  destroys sockets, and closes its HTTP/WebSocket + UDP listeners;
- closes local port `8787` (or `$PORT`);
- removes temporary logs; the downloaded `.tools/cloudflared` cache may remain;
- leaves gameplay files, repo history, and recorded data untouched.

Closing only a *player’s* app or browser does not stop `cloudflared`; stopping
this script stops public multiplayer. A match finishing does **not** kill the
server or room, because everyone can choose **Play Again** in the same lobby.

### Quick Tunnel vs stable address

`*.trycloudflare.com` is intended for testing; the random address changes when
`cloudflared` restarts. Players must receive the newly printed `wss://` address.
For stable production use a **named Cloudflare Tunnel + your own domain**, a
secure `wss://multiplayer.yourdomain.com` address, and optional Cloudflare
Access / invite protection.

---

## 2. Same Wi-Fi — LAN only

```sh
node server.js
```

No `npm install`. `PORT=8787` is the default. On startup, `server.js` prints:

```text
On this Wi-Fi: http://192.168.x.x:8787
```

On every phone/computer on the same Wi-Fi:

1. Open that printed `http://…` address, **or**
2. Open your HTTPS GitHub Pages site and enter that printed address in
   **Multiplayer server address**.
3. Choose **Host Room** / **Join Room** and share the six-digit code.

On GitHub Pages (HTTPS), insecure `ws://` is blocked. Enter the printed
`http://192.168.x.x:8787`, then choose **Open multiplayer page**, or open it
directly. The opened local `http://…:8787` page can host LAN multiplayer.

Same-Wi-Fi play does not need `cloudflared`, internet access, or a WSS relay.
Client/AP isolation, VPNs, sleep, and macOS/Windows firewalls can block it.

---

## 3. Gameplay

1. **Host Room** creates a random six-digit numeric room code.
2. Connected players appear in the live lobby; the host is marked **HOST**;
   **Copy Code** copies the invitation.
3. **Start Game** is host-only and requires at least two connected players.
4. Start broadcasts a shared seed. Everyone receives the same questions in the
   same order; all players enter simultaneously.
5. Players who finish early see **“Waiting for other players to finish…”** with
   live progress for remaining players. The match does not end for them.
6. Only after every connected player has **finished or disconnected** does every
   remaining player receive results.
7. Results rank 1st→last by score (tie-break on time), highlight the winner,
   and show each player’s score, feet, time, host status, or DNF. Everyone’s
   name/id appears in progress and results.
8. **Play Again** returns everyone to the same lobby/code without a new room.
   **Leave Room** returns to Mission Control.

### Disconnects

- A client leaving while waiting is removed; remaining players are not stuck.
- A client leaving mid-game is marked/removed as disconnected; once the rest
  have finished, results are sent.
- A disconnected player cannot block completion.
- If the **room host** disconnects or closes the app, clients receive
  **“The host has closed the room.”** and return to the main menu.
- Reconnecting after host closure requires a new room; Play Again requires the
  host to remain in the same room.

---

## 4. What works from a static HTTPS site — and what cannot

**Works**

- Single-player on GitHub Pages.
- Single-player + LAN/multiplayer from `http://LAN-IP:8787` served by `server.js`.
- Multiplayer from GitHub Pages or another HTTPS page by connecting to a public
  **`wss://`** relay, such as Cloudflare Tunnel.

**Cannot work without changing architecture**

- GitHub Pages + insecure `ws://LAN-IP`; browsers block mixed content.
- GitHub Pages + `ws://twelve12-max.github.io`, `ws://GitHub-Pages-domain`, or
  `ws://twelve12-max.github.io:8787`; those are not insecure LAN/WSS relays.
- GitHub Pages + `http://127.0.0.1:8787` or `ws://127.0.0.1:8787` from another
  device; `127.0.0.1` means *that device itself*.
- Static GitHub Pages alone; it cannot run `server.js`.
- UDP broadcast discovery across the internet. Browser pages cannot listen on
  `255.255.255.255`. `server.js` retains UDP announcements on the LAN for
  native/external listeners, but browser internet multiplayer discovers rooms
  by six-digit code through the relay. Same-Wi-Fi browser play uses the known
  printed address + code.

A truly serverless anywhere-anytime setup would require **Cloudflare Workers +
Durable Objects**, another hosted `wss://` relay, or a different realtime
backend; this repository’s `server.js` still needs a host machine.

---

## 5. Troubleshooting

The client tries explicitly supplied `ws://` / `wss://`, normalizes pasted
addresses, retains explicit ports, leaves implicit `wss://` port 443 untouched,
adds port `8787` only for local insecure `ws://` / `http://`, tries same-origin,
and on suitable local pages checks this device on port 8787. Every attempt has
a timeout; buttons are restored; errors list attempted addresses + page origin.

- **`wss://` relay unreachable:** restart `node server.js` + `cloudflared`;
  verify cloudflared still prints the same address; check DNS; check your laptop
  is online; verify cloudflared points at `http://127.0.0.1:$PORT`; verify
  `server.js` prints `Player connected from …`. Cloudflared may print a startup
  warning that does not matter once the generated URL appears.
- **Old `ws://twelve12-max.github.io` error:** clear stale **Multiplayer server
  address**, hard-reload, and use printed LAN `http://…` or public `wss://…`;
  `ws://twelve12-max.github.io` cannot work.
- **HTTPS mixed content:** switch to `wss://`, open printed local LAN `http://…`
  page, or serve the app itself from `server.js` for LAN.
- **`Room not found on this Wi-Fi network`:** verify six digits, host still in
  lobby, same relay/server address, correct `wss://`/LAN address, correct room
  code; for LAN verify same Wi-Fi, no client isolation, firewall, VPN; check
  host terminal. If server returns `Room has already started`, wait or ask host
  to Play Again.
- **Port already in use:** stop the old `node server.js`, choose `PORT=8788`
  (and point cloudflared at `http://127.0.0.1:8788`), or run
  `PORT=8788 ./launch-public-multiplayer.sh`. With the launcher, no process is
  killed automatically if port `8787` is occupied.
- **Questions fail to load:** verify `3v75djskw90ln2.csv`; serve over HTTP(S),
  not `file://`. Multiplayer connectivity and question loading are separate.
- **Page hosted on GitHub Pages:** repo `twelve12-max/astrillion`; page usually
  `https://twelve12-max.github.io/astrillion/`; verify GitHub Pages has deployed
  latest `main`, hard-reload/clear cached `astrillion_mp_server` if stale.
- **Stuck on Starting Server…:** current build resets buttons on success, error,
  timeout, mixed content, or constructor failure; reload latest `index.html`.
- **Cloudflared won’t start:** run `cloudflared --version`; check outbound
  internet; check OS/CPU; remove an incomplete `.tools/cloudflared`; install
  official `cloudflared`. No Cloudflare login is needed for Quick Tunnel.
- **Logs:** launcher prints recent `server.js` + `cloudflared` logs if a process
  exits; `server.js` logs accepted + rejected `/mp` upgrade attempts.

---

## Discovery implementation note

Web browsers cannot send/receive raw UDP broadcasts, and internet rooms cannot
be discovered by scanning `255.255.255.255`. `server.js` emits UDP every second
(`255.255.255.255`, `48710`) for native clients on supported LANs and maintains
the authoritative room registry. Web LAN + internet clients reach that registry
over `ws://` / `wss://…/mp`, identifying a room with its six-digit code.
