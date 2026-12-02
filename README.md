# aurral-ha-webhook

An [Aurral](https://github.com/lklynet/aurral) plugin that posts playlist and
flow changes to a [Home Assistant](https://www.home-assistant.io/) webhook.

Aurral's built-in webhooks don't cover playlists: the `playlist.changed` and
`playlist.removed` events only reach plugins. This plugin forwards them, so a
Home Assistant automation can react, for example by starting a
[Music Assistant](https://music-assistant.io/) playlist sync.

## Install

In Aurral, **Settings > Plugins > Install from a link**:
`https://github.com/jDmacD/aurral-ha-webhook`. Set **Webhook URL** to
`http://<home-assistant>:8123/api/webhook/<webhook_id>` and press **Test**.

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

## Licence

MIT
