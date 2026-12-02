// Aurral plugin: album checks and tag fixes.
//
// Tags are read and written with Aurral's own tag module, imported from the
// app, so this plugin bundles nothing but is tied to where Aurral keeps it.

import { readdir } from "node:fs/promises";
import path from "node:path";

// AURRAL_TAGS_MODULE is for tests only: Aurral passes plugins a fixed set of
// environment variables, which doesn't include it.
const AURRAL_TAGS = process.env.AURRAL_TAGS_MODULE ?? "/app/backend/services/audioTags.ts";
const AUDIO = /\.(flac|mp3|m4a|mp4|aac|ogg|oga|opus|wav|aiff?|wma|ape|wv|dsf)$/i;
const OPEN = new Set(["pending", "downloading", "blocked", "cancel_requested"]);
const CANCELLABLE = new Set(["pending", "downloading"]);
const MAX_MESSAGE = 500;

const norm = (text) =>
  String(text ?? "")
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const lower = (text) => String(text ?? "").toLowerCase();
const position = (track) => `${track.discNumber || 1}.${track.trackNumber}`;
const BAD_CREDIT = /[\u0000﻿]/;

function cleanCredit(value) {
  if (!value || !BAD_CREDIT.test(value)) return null;
  const first = value
    .split("\u0000")
    .map((part) => part.replace(/﻿/g, "").trim())
    .find(Boolean);
  return first ?? null;
}

function clip(text) {
  return text.length <= MAX_MESSAGE ? text : `${text.slice(0, MAX_MESSAGE - 1)}…`;
}

async function tagModule() {
  try {
    return await import(AURRAL_TAGS);
  } catch (error) {
    throw new Error(
      `Aurral's tag module isn't at ${AURRAL_TAGS} (${error.message}). This plugin needs an update for this Aurral version.`,
    );
  }
}

async function call(api, method, route, body) {
  const response = await fetch(`${api.url}${route}`, {
    method,
    headers: { "X-Api-Key": api.key, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Aurral ${method} ${route} answered ${response.status} ${text.slice(0, 120)}`);
  }
  return response.status === 204 ? null : response.json();
}

// Download jobs that belong to the album: the same release group, or the same
// title and artist (old jobs whose MBID differs or is missing).
async function albumJobs(api, album) {
  const jobs = await call(api, "GET", "/playlists/jobs");
  const group = lower(album.releaseGroupMbid);
  const title = norm(album.title);
  const artist = norm(album.artist);
  const current = new Set(album.tracks.map((track) => lower(track.mbid)).filter(Boolean));
  return (Array.isArray(jobs) ? jobs : (jobs?.jobs ?? []))
    .filter(
      (job) =>
        (group && lower(job.albumMbid) === group) ||
        (title &&
          norm(job.albumName) === title &&
          (!artist || norm(job.artistName) === artist)),
    )
    .map((job) => ({
      ...job,
      // A job for a recording the album's current tracklist doesn't have was
      // queued for another edition. Unknown without MBIDs on both sides.
      stale: current.size > 0 && Boolean(job.trackMbid) && !current.has(lower(job.trackMbid)),
    }));
}

async function audioFiles(folder) {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && AUDIO.test(entry.name))
      .map((entry) => path.join(folder, entry.name));
  } catch {
    return [];
  }
}

async function inspect(album) {
  const withFiles = album.tracks.filter((track) => track.path);
  const known = new Set(withFiles.map((track) => track.path));
  const folders = [...new Set(withFiles.map((track) => path.dirname(track.path)))];
  const strays = [];
  for (const folder of folders)
    for (const file of await audioFiles(folder)) if (!known.has(file)) strays.push(file);

  const byPosition = new Map();
  for (const track of withFiles) {
    if (track.trackNumber == null) continue;
    const key = position(track);
    byPosition.set(key, [...(byPosition.get(key) ?? []), track]);
  }
  const duplicates = [...byPosition].filter(([, tracks]) => tracks.length > 1).map(([key]) => key);

  const tags = await tagModule();
  const missingMbids = [];
  const badCredits = [];
  const unreadable = [];
  for (const track of withFiles) {
    try {
      const current = await tags.readAudioTags(track.path);
      if (!current.recordingMbid || !current.releaseGroupMbid) missingMbids.push(track);
      if (cleanCredit(current.albumArtist) || cleanCredit(current.artist)) badCredits.push(track);
    } catch {
      unreadable.push(track);
    }
  }
  return { withFiles, folders, strays, duplicates, missingMbids, badCredits, unreadable };
}

export default {
  actions: {
    async audit({ album, api }) {
      const found = await inspect(album);
      const jobs = await albumJobs(api, album);
      const open = jobs.filter((job) => OPEN.has(job.status));
      const failed = jobs.filter((job) => job.status === "failed");
      const stale = jobs.filter((job) => job.stale && (OPEN.has(job.status) || job.status === "failed"));
      const report = {
        album: { id: album.id, title: album.title, artist: album.artist },
        tracks: album.tracks.length,
        withFiles: found.withFiles.length,
        folders: found.folders,
        strays: found.strays,
        duplicatePositions: found.duplicates,
        missingMbids: found.missingMbids.map((track) => track.path),
        badCredits: found.badCredits.map((track) => track.path),
        unreadable: found.unreadable.map((track) => track.path),
        jobs: { open: open.length, failed: failed.length, staleIds: stale.map((job) => job.id) },
      };
      console.log(JSON.stringify(report));

      const parts = [
        `${album.title}: ${found.withFiles.length}/${album.tracks.length} tracks have files`,
        `${found.strays.length} stray file(s)`,
        `${found.duplicates.length} duplicate position(s)${found.duplicates.length ? ` (${found.duplicates.join(", ")})` : ""}`,
        `${found.missingMbids.length} file(s) missing MBIDs`,
        `${found.badCredits.length} bad artist credit(s)`,
        `jobs: ${open.length} open, ${failed.length} failed, ${stale.length} for another edition`,
      ];
      if (found.unreadable.length) parts.push(`${found.unreadable.length} unreadable`);
      let message = `${parts.join("; ")}.`;
      if (found.strays.length)
        message += ` Strays: ${found.strays.map((file) => path.basename(file)).join(", ")}`;
      return { message: clip(message) };
    },

    async "cancel-stale"({ album, api }) {
      if (!album.tracks.some((track) => track.mbid))
        throw new Error("The album has no MusicBrainz tracklist, so other editions can't be told apart");
      const jobs = await albumJobs(api, album);
      const targets = jobs.filter((job) => job.stale && CANCELLABLE.has(job.status));
      const failed = jobs.filter((job) => job.stale && job.status === "failed").length;
      const blocked = jobs.filter((job) => job.stale && job.status === "blocked").length;
      let cancelled = 0;
      for (const job of targets) {
        await call(api, "POST", `/playlists/jobs/${encodeURIComponent(job.id)}/cancel`);
        cancelled += 1;
      }
      const notes = [];
      if (failed) notes.push(`${failed} failed one(s) stay; monitoring can retry them, so keep the album unmonitored`);
      if (blocked) notes.push(`${blocked} blocked one(s) wait for review`);
      return {
        message: clip(
          `Cancelled ${cancelled} old-edition download(s) for ${album.title}.${notes.length ? ` ${notes.join("; ")}.` : ""}`,
        ),
      };
    },

    async "fix-tags"({ album, api }) {
      const tags = await tagModule();
      let written = 0;
      let credits = 0;
      const errors = [];
      for (const track of album.tracks.filter((entry) => entry.path)) {
        try {
          const current = await tags.readAudioTags(track.path);
          const values = {};
          // Fill only what's empty, from Aurral's own match of the file.
          if (!current.recordingMbid && track.mbid) values.recordingMbid = track.mbid;
          if (!current.releaseGroupMbid && album.releaseGroupMbid)
            values.releaseGroupMbid = album.releaseGroupMbid;
          if (!current.trackNumber && track.trackNumber) values.trackNumber = track.trackNumber;
          if (!current.discNumber && track.discNumber) values.discNumber = track.discNumber;
          const albumArtist = cleanCredit(current.albumArtist);
          const artist = cleanCredit(current.artist);
          if (albumArtist) values.albumArtist = albumArtist;
          if (artist) values.artist = artist;
          if (!Object.keys(values).length) continue;
          await tags.writeAudioTags(track.path, values);
          written += 1;
          if (albumArtist || artist) credits += 1;
        } catch (error) {
          errors.push(`${path.basename(track.path)}: ${error.message}`);
        }
      }
      if (written) await call(api, "POST", "/library/refresh", { albumId: Number(album.id) });
      if (errors.length) console.warn(JSON.stringify({ album: album.id, errors }));
      const parts = [`Wrote tags to ${written} file(s) of ${album.title}`];
      if (credits) parts.push(`cleaned ${credits} artist credit(s)`);
      if (written) parts.push("album rescan queued");
      if (errors.length) parts.push(`${errors.length} failed: ${errors.join("; ")}`);
      return { message: clip(`${parts.join("; ")}.`) };
    },
  },
};
