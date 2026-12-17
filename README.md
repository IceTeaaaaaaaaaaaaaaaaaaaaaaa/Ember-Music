# Ember Music

A calm, premium player for YouTube Music on Windows and Android, from the same family as Ember Notes.
Dark warm glass, a record that slides out of its sleeve and spins while it plays, synced lyrics and karaoke.

## Features

- **YouTube Music, signed in once.** Home, Explore, search, albums, artists, playlists, Liked songs, history and your library, all from your own account. Listening counts toward your YouTube Music recommendations.
- **The algorithm keeps going.** Playing a song starts its radio, and Autoplay adds similar songs when the queue runs out.
- **Library edits.** Like songs, create, rename and delete playlists, add and remove songs, save albums and subscribe to artists.
- **Now Playing.** Album sleeve and spinning vinyl, a glow tinted by the artwork that pulses with the bass, and time-synced lyrics you can click to jump to.
- **Karaoke.** Huge word-by-word lyrics with countdowns before each verse. A vocal reducer that cancels center-panned vocals, and full screen.
- **Sleep timer.** Stop after 15 minutes to 1½ hours or at the end of the song, with a gentle fade.
- **Equalizer.** Five bands with presets (Bass boost, Vocals, Treble, Loudness, Late night …) in Settings → Sound.
- **Your listening.** Minutes, plays, top songs and artists and a 14-day chart, kept on your device only.
- **Queue.** Save the queue as a playlist. Up next panel with drag to reorder, play next, add to queue, shuffle and repeat.
- **Desktop.** Media keys, taskbar thumbnail buttons, tray icon (closing the window keeps the music playing) and an always-on-top mini player.
- **Ctrl+K** command palette that searches YouTube Music and runs every command. Right-click anything for more.
- **Discord status** ("Listening to …") and an **MCP server**, so Claude can search, play, queue and build playlists.
- **Android app.** The same player on your phone, with background playback and lock-screen controls.
- Song-change notifications and start with Windows (both optional).
- Light, dark and auto themes with any accent color. Auto-updates from GitHub Releases.

## Android

Each release has an `Ember-Music-<version>.apk`. Open it on your phone to install (allow installing from your browser or file manager when Android asks). Sign in once inside the app. The app checks GitHub for newer versions and offers the new APK; installing it over the old one keeps your sign-in.

The phone app runs the same engine as desktop: a hidden YouTube Music page plays the music, and a media notification keeps it going with the screen off.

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
npm run apk          # Android APK → mobile/android/app/build/outputs/apk/release (needs JDK 21 + Android SDK 37)
npm run release      # bump version, tag and push → GitHub Actions builds and publishes
```
