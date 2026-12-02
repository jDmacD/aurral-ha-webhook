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

## Home Assistant example

Aurral rewrites a flow's M3U as tracks arrive, so debounce with
`mode: restart`:

```yaml
- alias: Aurral playlist changed -> Music Assistant playlist sync
  triggers:
    - trigger: webhook
      webhook_id: <webhook_id>
      allowed_methods: [POST]
      local_only: true
  conditions:
    - condition: template
      value_template: "{{ trigger.json is mapping and trigger.json.event in ['playlist.changed', 'playlist.removed'] }}"
  actions:
    - delay: {minutes: 1}
    - action: rest_command.music_assistant_sync   # POST music/sync to MA's /api
      data: {media_types: [playlist]}
  mode: restart
```

## Licence

MIT
