# Astrillion LAN Multiplayer

Multiplayer uses the included Node.js server on the host's local Wi-Fi. There
are no server address fields in the game and no external matchmaking service.

## Start a game

1. Connect the host computer and every player device to the same Wi-Fi.
2. On the host computer, open this folder in a terminal and run `node server.js`.
3. The server prints a Wi-Fi address such as `http://192.168.1.20:8787`.
4. Open that exact address in a browser on every device.
5. The host chooses Multiplayer → Host Room and shares the six digit code.
6. Other players choose Multiplayer → Join Room and enter that code.
7. The host starts the game after everyone appears in the lobby. Keep the
   terminal and host computer running until the match ends.

The server serves the page and holds room state. It generates unique six digit
codes, synchronizes answers and progress, and shows per question results to all
players. If a device cannot open the host's address, check that it is on the
same Wi-Fi and that the host computer's firewall allows local connections on
port 8787.

To stop the server, press Ctrl+C in the host terminal.
