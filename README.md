<p align="center">
  <img src="public/assets/ui/emblem.webp" width="96" alt="">
  &nbsp;&nbsp;
  <img src="public/assets/ui/emblem_neon.webp" width="96" alt="">
</p>

<h1 align="center">Hold'em Saloon · Neon Hold'em</h1>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  A No-Limit Texas Hold'em game with two complete visual themes — a gritty <b>Wild West saloon</b> and a <b>neon cyberpunk casino</b>.<br>
  Play against AI opponents, pass-and-play with friends on one screen, or host an online/LAN table where AI fills empty seats.
</p>

<p align="center">
  <a href="../../releases/latest"><b>⬇ Download for Windows</b></a>
</p>

> **Play money only.** All chips are free virtual points that can be claimed at any time. They cannot be bought, sold, or exchanged for anything of real value. This project is for entertainment only.

| Wild West | Neon |
|---|---|
| ![Wild West menu](docs/screenshots/menu-west.jpg) | ![Neon menu](docs/screenshots/menu-neon.jpg) |
| ![Wild West table](docs/screenshots/table-west.jpg) | ![Neon table](docs/screenshots/table-neon.jpg) |

> The in-game text is currently **Chinese only**.

## Features

- **Standard No-Limit Hold'em rules** — blinds, side pots, split pots, short all-in reopening rules, and heads-up button/blind rules.
- **2–9 players per table** with three AI difficulty levels (easy / normal / hard).
- **Three ways to play**
  - **Single player** against AI opponents
  - **Hot-seat**: several people share one screen and take turns; AI fills the other seats
  - **Online / LAN**: one machine hosts, everyone else joins from the desktop app *or any web browser*; AI fills empty seats and players can reconnect after a drop
- **Two full themes, chosen on the main menu and never mixed** — each has its own UI, backgrounds, 12 player avatars, 3 dealers, chips, table, card faces, wording, background music and sound effects.
  - **Wild West**: parchment letters, wooden signboards, brass, clay chips, a saloon-band soundtrack of upright piano, clarinet and fiddle.
  - **Neon**: holographic HUD panels, a light-ring table, hex-grid felt, a late-night jazz soundtrack of electric piano, tenor sax and vibraphone.
- **Swappable dealers** — pick one of three per theme or upload your own picture.
- **Quality-of-life touches** — hand-strength label with optional equity, four-color deck, animation speed, separate music and SFX volume, emotes and table chat online.
- **Recorded score, synthesized effects** — each theme has its own looping score, written for MuseScore Studio and played with its Muse Sounds instruments; every sound effect is still synthesized live with the Web Audio API.

## Download and play (Windows)

Grab the latest build from the [Releases page](../../releases/latest):

| File | What it is |
|---|---|
| `HoldemSaloon-Portable-x.y.z.exe` | Single file, no install. Double-click to play. Starts a bit slower because it unpacks itself each launch. |
| `HoldemSaloon-Setup-x.y.z.exe` | Installer with Start-menu/desktop shortcuts and an uninstaller. Starts faster. |
| `HoldemSaloon-Share-x.y.z.zip` | Share pack: the portable exe plus a Chinese quick-start note, ready to send to friends. |

The builds are not code-signed, so Windows SmartScreen may warn you on first launch: click **More info → Run anyway**.

## Play online

### Same Wi-Fi / LAN

1. **Host:** open the game (it starts a small game server in the background). Allow it through Windows Firewall when asked. Open **Online** — the lobby shows the address to share, e.g. `192.168.1.23:7777`. Create a room.
2. **Everyone else:** either
   - open the game, go to **Online**, enter the host's address and join, **or**
   - just open `http://192.168.1.23:7777` in a web browser — no download needed.

Public Wi-Fi (libraries, cafés, hotels) and "guest" networks usually block devices from talking to each other, so LAN play won't work there.

### Over the internet

Run the server on any machine with a public address (for example a small cloud VPS) and put it behind an HTTPS reverse proxy:

```bash
# on the server (Node.js 18+)
npm install --omit=dev
PORT=7777 node server/server.js        # or keep it running with pm2 / systemd
```

```caddyfile
# /etc/caddy/Caddyfile — Caddy obtains the HTTPS certificate and proxies WebSockets automatically
poker.example.com {
    reverse_proxy 127.0.0.1:7777
}
```

Players then open `https://poker.example.com` in a browser, or enter `wss://poker.example.com` in the desktop app's server field.

## Run from source

Requires [Node.js](https://nodejs.org/) 18 or newer.

```bash
git clone https://github.com/xingcanchen/holdem-saloon.git
cd holdem-saloon
npm install

npm start          # desktop app (Electron)
npm run server     # web version + multiplayer server at http://localhost:7777
npm test           # rules engine, online play and server tests
npm run dist       # build the Windows portable exe and installer into dist/
```

You can also open `public/index.html` directly in a browser for single-player and hot-seat (online play needs the server).

## How the AI plays

Each AI seat is a fixed **persona** (name + avatar) with a fixed **playing style**, adjusted by the table difficulty. Within that style, every decision has controlled randomness, so the bots are consistent in character but not predictable hand to hand.

| Style | Character |
|---|---|
| Rock | Very tight, rarely bluffs |
| TAG (tight-aggressive) | Selective, bets and raises its good hands |
| LAG (loose-aggressive) | Plays many hands and applies pressure |
| Calling station | Calls far too often, rarely raises |
| Maniac | Raises and bluffs constantly |
| Novice | Loose, passive, makes mistakes |
| Pro | Disciplined and accurate, mixes in bluffs |

- **Preflop:** hand-strength percentiles adjusted for table size and position, with open/3-bet/call thresholds from the style, plus push/fold play when short-stacked.
- **Postflop:** Monte Carlo equity simulation against each opponent's estimated range (narrowed by how they've bet this hand), compared with pot odds. Bet sizing, slow-plays, continuation bets, traps and bluffs follow the style's aggression and bluff frequency.
- **Skill** controls how accurate the equity estimate is and how much noise enters decisions — easy bots misjudge more; hard bots are sharper and play stronger styles.

## Project structure

```
public/                 the game client (plain HTML/CSS/JS, no build step)
  js/shared/            rules engine, hand evaluator, AI, room logic — shared by browser and server
  js/client/            UI, themes, texts for both skins, music player and synthesized sound effects, networking
  css/                  base layout + one stylesheet per theme
  assets/               images (avatars, dealers, backgrounds, card backs, UI) and the two music loops
  fonts/                bundled web fonts with their licenses
server/server.js        static file server + WebSocket multiplayer server
electron/main.js        desktop wrapper (starts the server and opens the game window)
test/                   engine, online and server tests
tools/build-fonts.js    copies the web fonts and their licenses into public/fonts
```

## Credits

- **Art:** the avatars, dealers, backgrounds and UI images were generated with AI image tools (OpenAI Codex image generation) and then edited. The themes are inspired by the Western and cyberpunk genres in general; no characters, names, logos or other assets from any existing game are used.
- **Music:** both themes' scores were written for this game and played with the Muse Sounds instruments in [MuseScore Studio](https://musescore.org/) 4.
- **Fonts:** Noto Serif SC, LXGW WenKai, ZCOOL QingKe HuangYou, Rye, Orbitron, Share Tech Mono and Rajdhani (SIL Open Font License 1.1), and Special Elite (Apache License 2.0). License texts are in `public/fonts/*/`.
- **Libraries:** [ws](https://github.com/websockets/ws) for the multiplayer server, [Electron](https://www.electronjs.org/) and [electron-builder](https://www.electron.build/) for the desktop app.

## License

Released under the [MIT License](LICENSE): the code and the game's own art may be used, modified and redistributed, as long as the copyright and license notice are kept. The bundled fonts remain under their own licenses (see `public/fonts/*/`).
