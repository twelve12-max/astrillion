# Astrillion — Multiplayer (no server required)

Single-player is unchanged. Multiplayer now runs entirely in the browser over
**WebRTC** (via the [PeerJS](https://peerjs.com) library, loaded from a CDN).
There is **no `server.js` to run, no address to type, and no `cloudflared`**.
The only thing anyone enters is the 6-digit room code.

## How it works

1. The host taps **Host Room**. The page opens a direct peer-to-peer
   connection point keyed by a random 6-digit code, and shows that code.
2. Anyone else — on the same Wi-Fi, or anywhere on the internet — opens this
   same page, taps **Join Room**, and enters the code.
3. Each device briefly reaches PeerJS's free public signaling service so the
   devices can find each other and agree on how to connect directly.
   **After that handshake, all game traffic (lobby, questions, scores,
   results) flows straight between the players' own devices** — not through
   any server you run.
4. Gameplay — shared seed, live progress, disconnect handling, final
   leaderboard, **Play Again**, **Leave Room** — is the same flow as before.

The host's browser tab acts as the authority for the room (same role
`server.js` used to play), but it's just a tab the host keeps open — nothing
to install, start, or keep running in a terminal.

### What you need

- An ordinary modern browser (Chrome, Safari, Firefox, Edge) on each device.
- A **brief moment of internet access** for every device, just to find each
  other through the signaling service. Home Wi-Fi almost always has this even
  though the actual game data never leaves the local network once connected.
- The host keeps their tab open/foregrounded for the room to stay alive — if
  they close it, everyone else sees "The host has closed the room."

### What you don't need anymore

- No `node server.js`, no `npm install`, no Node.js at all.
- No `cloudflared` tunnel, no typing LAN IP addresses or `wss://` relays.
- No "Multiplayer server address" field — it's gone.

### If a connection won't go through

- **"Could not reach the matchmaking relay"** — one or both devices has no
  internet access at the moment of connecting (captive Wi-Fi portal not yet
  accepted, airplane mode, etc.). Reconnect to Wi-Fi/data and try again.
- **"Room ... was not found"** — double check the 6-digit code, and make sure
  the host is still sitting in the lobby (closing the host's tab ends the
  room).
- **Strict corporate/campus networks** can block the peer-to-peer connection
  itself (symmetric NAT, blocked UDP). Most home and phone-hotspot networks
  work fine; if a venue's Wi-Fi is locked down, try a phone hotspot instead.
- **A fully offline LAN party (no internet uplink at all)** can't use this
  path, because the initial handshake needs the public signaling service.
  `server.js` (included in this folder) still works for that specific case —
  run `node server.js` and open the printed `http://192.168.x.x:8787` address
  — but it is no longer needed for normal same-Wi-Fi or internet play.

## Gameplay reference

1. **Host Room** opens a room with a random six-digit code.
2. Connected players appear in the live lobby; the host is marked **HOST**;
   **Copy Code** copies it for sharing.
3. **Start Game** is host-only and requires at least two connected players.
4. Start sends everyone the same shared seed — same questions, same order,
   everyone starts together.
5. Players who finish early see "Waiting for other players to finish…"
   with live progress for everyone still racing.
6. Once every connected player has finished or disconnected, results go out
   to everyone still in the room.
7. Results rank 1st→last by score (ties broken by time), highlight the
   winner, and show each player's score, feet, time, host status, or DNF.
8. **Play Again** returns everyone to the same lobby/code. **Leave Room**
   returns to Mission Control.

### Disconnects

- A player leaving the lobby is removed; the rest aren't stuck.
- A player leaving mid-game is marked disconnected; once the rest finish,
  results are sent anyway.
- If the room's host disconnects or closes their tab, everyone else gets
  "The host has closed the room." and returns to the main menu. Reconnecting
  needs a new room.
