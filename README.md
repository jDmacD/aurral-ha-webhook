# aurral-ha-webhook

[Aurral](https://github.com/lklynet/aurral) plugins. Install from
**Settings > Plugins > Install from a link** with
`https://github.com/jDmacD/aurral-ha-webhook`; Aurral offers each plugin
separately.

| Plugin | Folder | What it does |
|---|---|---|
| Home Assistant webhook | [`ha-webhook/`](ha-webhook/) | Posts playlist and flow changes to a [Home Assistant](https://www.home-assistant.io/) webhook |
| Library tools | [`library-tools/`](library-tools/) | Album checks and tag fixes from the album menu |

# Home Assistant webhook

Aurral's built-in webhooks don't cover playlists: the `playlist.changed` and
`playlist.removed` events only reach plugins. This plugin forwards them, so a
Home Assistant automation can react, for example by starting a
[Music Assistant](https://music-assistant.io/) playlist sync.

Set **Webhook URL** to `http://<home-assistant>:8123/api/webhook/<webhook_id>`
and press **Test**.

## What it sends

A JSON `POST` per event:

```json
{
  "event": "playlist.changed",
  "playlist": { "id": "…", "name": "…", "title": "…", "kind": "playlist", "tracks": 42 }
}
```

`event` is `playlist.changed`, `playlist.removed` or `test` (the **Test**
button). `kind` is `playlist` or `flow`. Fields Aurral doesn't send are
`null` (`playlist.removed` only carries `title`).

## Home Assistant and Music Assistant

[`home-assistant/`](home-assistant/) holds a working setup that keeps
[Music Assistant](https://music-assistant.io/) in step with Aurral (with
Aurral added to Music Assistant as an OpenSubsonic source):

- [`configuration.yaml`](home-assistant/configuration.yaml):
  `rest_command.music_assistant_sync_aurral`, which calls Music Assistant's
  `music/sync` for one source.
- [`automations.yaml`](home-assistant/automations.yaml): two automations.
  - **New tracks** use Aurral's built-in webhook (event `notifyTrackAdded`), not
    this plugin. They are debounced, so an album gives one sync 3 minutes after
    its last track. Sources sync 15 minutes apart, to stay under Aurral's
    limit of 5000 requests per client IP per 15 minutes.
  - **Playlists** use this plugin. Debounced by 1 minute, then a
    playlist-only sync of each source.

Both automations ignore other events, so the **Test** buttons in Aurral reach
Home Assistant without starting a sync.

Music Assistant only syncs sources the token's user can see. Use a token of
the source's owner, or share the sources with the token's user.

# Library tools

Three admin-only actions in each Library album's menu. They are also reachable
through Aurral's API (`POST /api/plugins/library-tools/actions/<action>` with
`{"albumId": <id>}`), so scripts and agents can use them.

- **Check album files** (`audit`, read-only): tracks with files, audio files
  in the album's folders that no track uses (strays, such as a second copy
  of a track), two files at one disc and track position, files missing a
  recording or release-group MBID, artist credits holding several values
  (NUL or BOM separated, lklynet/aurral#2195), and download jobs for the
  album: open, failed, and those for another edition (a recording the
  current tracklist doesn't have). The full report goes to Aurral's log
  under `plugin:library-tools`.
- **Cancel old-edition downloads** (`cancel-stale`): cancels pending and
  downloading jobs for another edition. Failed jobs can't be cancelled and
  monitoring may retry them, so keep such an album unmonitored.
- **Fill MusicBrainz tags** (`fix-tags`, runs in the background): writes the
  recording and release-group MBIDs and track and disc numbers Aurral already
  matched, only where a file's tag is empty, and reduces a multi-value artist
  or album-artist credit to its first value. Then it queues a rescan of the
  album.

Tags are read and written with Aurral's own module
(`/app/backend/services/audioTags.ts`), so the plugin bundles nothing but may
need an update when Aurral moves that file; it says so when it can't find it.
Writing a tag replaces the file: a hardlink to the download folder becomes a
copy, and Soulseek shares the new file.

# Licence

MIT
