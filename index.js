// Aurral plugin: forwards playlist events to a Home Assistant webhook.
// Aurral gives each event 10 seconds, so the POST times out after 8.

const TIMEOUT_MS = 8000;

async function post(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Home Assistant answers 200 to any webhook POST, even with no automation
  // behind it, so a non-2xx status means the URL is wrong or HA is down.
  if (!response.ok) throw new Error(`Home Assistant answered ${response.status}`);
}

function describe(playlist = {}) {
  return {
    id: playlist.id ?? null,
    name: playlist.name ?? null,
    title: playlist.title ?? null,
    kind: playlist.kind ?? null,
    tracks: Array.isArray(playlist.tracks) ? playlist.tracks.length : null,
  };
}

export default {
  async test({ settings }) {
    await post(settings.url, { event: "test" });
    return { message: "Home Assistant accepted the test event" };
  },
  events: {
    async "playlist.changed"({ settings, playlist }) {
      await post(settings.url, { event: "playlist.changed", playlist: describe(playlist) });
    },
    async "playlist.removed"({ settings, playlist }) {
      await post(settings.url, { event: "playlist.removed", playlist: describe(playlist) });
    },
  },
};
