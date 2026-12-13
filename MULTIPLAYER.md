# Astrillion GitHub Pages Multiplayer

The game is a static GitHub Pages site. Multiplayer uses PeerJS 1.5.4 and the
public PeerJS cloud broker to signal direct browser-to-browser WebRTC data
connections. There is no game server to install or run for this mode.

## Play online

1. Open the game and choose Multiplayer → Host Room.
2. Share the six digit code, or click the invite text in the host lobby to copy
   a link such as `https://twelve12-max.github.io/astrillion/#room=042917`.
3. A guest can open that link to join automatically, or choose Join Room and
   type the six digits.
4. The host starts after the guest appears in the lobby.

Before starting, the host can choose a 15, 20, 30, 45, or 60 second question
window. The selected duration is sent with the match start so every player
uses the same timer. The default is 30 seconds.

Room codes contain digits only, including leading zeroes. The game retries
with a new code when the broker reports that a host ID is already in use.
Guests get a ten second connection attempt before seeing a room-not-found
message. Every device needs internet access to reach PeerJS. WebRTC connections
can still be blocked by strict firewalls or networks that disallow peer-to-peer
traffic; a static site cannot override those network restrictions.

## Included server files

`server.js` and `launch-public-multiplayer.sh` are retained from the supplied
project for reference and for a separate server-backed setup. They are not
needed by the GitHub Pages PeerJS build. For this Pages build, do not start the
launcher and do not enter a server URL; use Host Room or Join Room in the game.

`3v75djskw90ln2.csv` is the game's question base and must stay beside
`index.html`. `debug.html` is a standalone question-data diagnostic page.
