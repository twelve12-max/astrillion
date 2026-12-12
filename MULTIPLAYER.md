# Astrillion — LAN Multiplayer

Files: `index.html` (game, unchanged single-player), `server.js` (LAN server),
and your questions CSV (e.g. `3v75djskw90ln2.csv`) — keep all three in this folder.

## Run (host device, once)

```sh
node server.js
```

No `npm install` needed (Node.js standard library only). It prints e.g.:

```
Astrillion LAN server ready.
  On this Wi-Fi:   http://192.168.x.x:8787
```

## Play

1. **Host:** open the printed `http://192.168.x.x:8787` address → tap the
   Multiplayer icon → **Host Room**. Share the large 6-digit code (Copy Code
   button included) and that same address with everyone.
2. **Others (same Wi-Fi):** open that address → Multiplayer → **Join Room** →
   enter the 6-digit code → land in the same waiting room.
3. **Host** presses **Start Game** (enabled at 2+ players). Everyone gets the
   same 7 questions in the same order (shared seed) at the same time.
4. Players who finish early see live progress of the rest in a
   "Waiting for other players to finish…" screen. When everyone has
   finished, a ranked leaderboard appears, with **Play Again** (back to the
   same lobby/code) and **Leave Room**.

## How discovery works (browser limitation)

Web browsers cannot send/receive raw UDP broadcasts, so a web page alone
cannot literally listen for `255.255.255.255` packets. `server.js` therefore:

- emits the UDP broadcast every 1 second (`255.255.255.255:48710`) announcing
  each active room's code, LAN IP, and port, for native/external listeners, and
- keeps the authoritative room registry, so joining by the 6-digit code
  connects you to the host through the same server the page was served from.

When the host leaves/closes the app (or Ctrl+C the server), the room is
deleted, announcements stop, sockets close, and clients are returned to the
main menu with "The host has closed the room."

Single-player works exactly as before (including from `file://` or any static
host); multiplayer requires opening the page via `node server.js`.

## Troubleshooting: "Multiplayer server unreachable"

The client tries, in order: your typed LAN server address → same origin →
same device on port 8787, and the error message lists what it tried plus
where the page was opened from.

- **Page opened from `file://`, python (`:8000`), or another port:** the
  fallback to `:8787` on the same device now handles this if `node server.js`
  is running there. Otherwise just open the `http://192.168.x.x:8787` address
  printed by `server.js` directly.
- **Server on another device:** enter its address in
  *Multiplayer → LAN server address* (e.g. `192.168.1.20:8787`), or open the
  game from that server's printed address on each phone/computer.
- **Page hosted on HTTPS (GitHub Pages etc.):** browsers block `ws://` LAN
  connections from HTTPS pages. Open the game via the server's
  `http://192.168.x.x:8787` address instead — that is the multiplayer entry
  point. Static hosting alone cannot run LAN rooms; `server.js` must be
  running on a device on your Wi-Fi.
- The `server.js` terminal logs each player connection
  (`Player connected from 192.168.x.x`) and rejected wrong-path upgrades, so
  you can tell whether the browser reached it at all.
