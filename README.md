# Ember Music

A calm, premium desktop player for YouTube Music, from the same family as Ember Notes.
Dark warm glass, a record that slides out of its sleeve and spins while it plays, synced lyrics and karaoke.

## Features

- **YouTube Music, signed in once.** Home, Explore, search, albums, artists, playlists, Liked songs, history and your library, all from your own account. Listening counts toward your YouTube Music recommendations.
- **The algorithm keeps going.** Playing a song starts its radio, and Autoplay adds similar songs when the queue runs out.
- **Library edits.** Like songs, create, rename and delete playlists, add and remove songs, save albums and subscribe to artists.
- **Now Playing.** Album sleeve and spinning vinyl, a glow tinted by the artwork that pulses with the bass, and time-synced lyrics you can click to jump to.
- **Karaoke.** Huge word-by-word lyrics with countdowns before each verse. A vocal reducer that cancels center-panned vocals, and full screen.
- **Queue.** Up next panel with drag to reorder, play next, add to queue, shuffle and repeat.
- **Desktop.** Media keys, taskbar thumbnail buttons, tray icon (closing the window keeps the music playing) and an always-on-top mini player.
- **Ctrl+K** command palette that searches YouTube Music and runs every command. Right-click anything for more.
- **Discord status** ("Listening to …") and an **MCP server**, so Claude can search, play, queue and build playlists.
- Light, dark and auto themes with any accent color. Auto-updates from GitHub Releases.

## Shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+K / Ctrl+F | Search and commands |
| Space | Play / pause |
| ← / → | Seek 10 s |
| Ctrl+← / Ctrl+→ | Previous / next song |
| Ctrl+↑ / Ctrl+↓ | Volume |
| Ctrl+L | Like the current song |
| Ctrl+Shift+N | Now Playing |
| Ctrl+Shift+M | Mini player |
| Alt+← / Alt+→ | Back / forward |
| Esc | Close the current view |

## Connect Claude (MCP)

Settings → Integrations shows the server address and a ready-made command:

```
claude mcp add --transport http ember-music http://127.0.0.1:39461/mcp/<token>
```

Tools: `now_playing`, `search`, `play_song`, `play_collection`, `control`, `queue_add`, `get_queue`, `queue_jump`, `get_lyrics`, `like`, `list_playlists`, `get_playlist`, `create_playlist`, `add_to_playlist`.

## Discord

Discord only shows "Listening to" for a registered application. Create one called **Ember Music** at
[discord.com/developers/applications](https://discord.com/developers/applications), then paste its Application ID in Settings → Integrations.

## How it works

A hidden `music.youtube.com` window on its own persistent session does the playback and makes YouTube Music's internal API calls with your cookies. Ember parses those responses (`src/core/parse.ts`) and draws its own interface. Synced lyrics come from [LRCLIB](https://lrclib.net), with YouTube Music's own lyrics as a fallback.

## Develop

```
npm install
npm run dev          # hot-reloading app
npm test             # parser + lyrics unit tests
npm run test:e2e     # drives the real app against live YouTube Music (muted)
npm run release      # bump version, tag and push → GitHub Actions builds and publishes
```
