import { Room, RoomEvent, Track, createLocalTracks } from "livekit-client";
import {
  BackgroundProcessor,
  supportsBackgroundProcessors,
} from "@livekit/track-processors";
export async function previewTracks(videoId, audioId, blur) {
  const tracks = await createLocalTracks({
    video: videoId !== false && { deviceId: videoId || undefined },
    audio: audioId !== false && { deviceId: audioId || undefined },
  });
  try {
    if (blur) {
      if (!supportsBackgroundProcessors())
        throw Error("Background blur is unavailable in this browser.");
      await tracks
        .find((t) => t.kind === "video")
        ?.setProcessor(BackgroundProcessor({ mode: "background-blur" }));
    }
    return tracks;
  } catch (e) {
    tracks.forEach((t) => t.stop());
    throw e;
  }
}
export function mediaSession(tiles, store, notice) {
  const room = new Room({ adaptiveStream: true, dynacast: true }),
    nodes = new Map();
  let featured = "",
    pin = "",
    speaker = false,
    closed = false;
  function person(id) {
    return [room.localParticipant, ...room.remoteParticipants.values()].find(
      (p) => p.identity === id,
    );
  }
  function update() {
    if (closed) return;
    const active = room.activeSpeakers[0]?.identity;
    const members =
      store.snapshot?.people.filter((p) => p.status === "active") || [];
    if (pin && !members.some((p) => p.id === pin)) pin = "";
    const spotlight = members.some((p) => p.id === store.snapshot?.spot)
      ? store.snapshot.spot
      : "";
    featured =
      pin ||
      spotlight ||
      active ||
      members.find((p) => p.id !== store.snapshot?.self)?.id ||
      members[0]?.id;
    const participantMedia = Object.fromEntries(
      members.map((info) => {
        const member = person(info.id);
        return [
          info.id,
          {
            mic: !!member?.isMicrophoneEnabled,
            camera: !!member?.isCameraEnabled,
            quality: member?.connectionQuality,
          },
        ];
      }),
    );
    store.media = {
      participants: participantMedia,
      speaker: active,
      mic: room.localParticipant.isMicrophoneEnabled,
      cam: room.localParticipant.isCameraEnabled,
      share: room.localParticipant.isScreenShareEnabled,
      quality: room.localParticipant.connectionQuality,
    };
    for (const [id, n] of nodes)
      if (!members.some((p) => p.id === id)) {
        n.remove();
        nodes.delete(id);
      }
    for (const info of members) {
      let tile = nodes.get(info.id);
      if (!tile) {
        tile = document.createElement("article");
        tile.className = "roomTile";
        tile.innerHTML =
          '<span class="avatar"></span><span class="tileName"></span>';
        nodes.set(info.id, tile);
        tiles.append(tile);
      }
      tile.querySelector(".avatar").textContent = info.name
        .slice(0, 1)
        .toUpperCase();
      const member = person(info.id);
      tile.querySelector(".tileName").textContent =
        info.name +
        (info.id === store.snapshot.self ? " · You" : "") +
        (info.hand ? " ✋" : "") +
        (store.media.participants[info.id].mic ? "" : " · muted");
      tile.classList.toggle("featured", featured === info.id);
      tile.classList.toggle("speaking", active === info.id);
      tile.classList.toggle("speakerOnly", speaker);
      const tracks = [...(member?.trackPublications.values() || [])].filter(
        (p) =>
          p.track &&
          !p.isMuted &&
          (p.kind === "video" || member !== room.localParticipant),
      );
      for (const item of tile.querySelectorAll("video,audio"))
        if (!tracks.some((pub) => pub.track === item.attached)) {
          item.attached.detach(item);
          item.remove();
        }
      for (const pub of tracks) {
        if (
          [...tile.querySelectorAll("video,audio")].some(
            (item) => item.attached === pub.track,
          )
        )
          continue;
        const item = pub.track.attach();
        item.attached = pub.track;
        item.muted = member === room.localParticipant;
        item.playsInline = true;
        if (pub.source === Track.Source.ScreenShare)
          item.className = "sharedScreen";
        tile.append(item);
      }
    }
    store.dispatchEvent(new Event("media"));
  }
  for (const key of [
    "TrackSubscribed",
    "TrackUnsubscribed",
    "LocalTrackPublished",
    "LocalTrackUnpublished",
    "TrackMuted",
    "TrackUnmuted",
    "ActiveSpeakersChanged",
    "ConnectionQualityChanged",
    "ParticipantDisconnected",
    "ParticipantConnected",
  ])
    room.on(RoomEvent[key], update);
  room.on(RoomEvent.Reconnecting, () => notice("Reconnecting media…"));
  room.on(RoomEvent.Reconnected, () => {
    notice("Media reconnected.");
    update();
  });
  room.on(RoomEvent.DataReceived, (bytes, participant, _kind, topic) => {
    if (topic !== "sheet-view" || bytes.length > 128 || !participant) return;
    const owner = store.snapshot?.people.find((p) => p.role === "Owner");
    if (owner?.id !== participant.identity) return;
    try {
      const view = JSON.parse(new TextDecoder().decode(bytes));
      store.dispatchEvent(new CustomEvent("presenter-view", { detail: view }));
    } catch {}
  });
  room.on(RoomEvent.Disconnected, () => {
    if (!closed)
      notice("Media disconnected. Choose Connect media to reconnect.");
    update();
  });
  return {
    room,
    update,
    pin: (id) => {
      pin = pin === id ? "" : id;
      update();
    },
    view: () => {
      speaker = !speaker;
      update();
    },
    sendView(view) {
      if (room.state === "connected")
        room.localParticipant
          .publishData(new TextEncoder().encode(JSON.stringify(view)), {
            topic: "sheet-view",
            reliable: false,
          })
          .catch(() => {});
    },
    async connect(data, tracks) {
      await room.connect(data.url, data.token);
      await room
        .startAudio()
        .catch(() => notice("Select Enable audio playback to hear the room."));
      for (const track of tracks)
        await room.localParticipant.publishTrack(track);
      update();
    },
    async toggle(kind, opts) {
      const me = room.localParticipant;
      if (kind === "mic")
        await me.setMicrophoneEnabled(!me.isMicrophoneEnabled, {
          deviceId: opts.audio || undefined,
        });
      if (kind === "cam") {
        if (!me.isCameraEnabled && opts.blur) {
          const tracks = await previewTracks(opts.video, false, true);
          try {
            await me.publishTrack(tracks[0]);
          } catch (e) {
            tracks[0].stop();
            throw e;
          }
        } else
          await me.setCameraEnabled(!me.isCameraEnabled, {
            deviceId: opts.video || undefined,
          });
      }
      if (kind === "share")
        await me.setScreenShareEnabled(!me.isScreenShareEnabled);
      update();
    },
    async sheet(draw) {
      const me = room.localParticipant;
      if (me.isScreenShareEnabled) {
        await me.setScreenShareEnabled(false);
        return;
      }
      const track = draw().captureStream(8).getVideoTracks()[0];
      const timer = setInterval(() => {
        if (closed || track.readyState === "ended") {
          clearInterval(timer);
          return;
        }
        draw();
      }, 250);
      try {
        await me.publishTrack(track, {
          source: Track.Source.ScreenShare,
          name: "Shared worksheet",
        });
      } catch (e) {
        clearInterval(timer);
        track.stop();
        throw e;
      }
    },
    close() {
      closed = true;
      return room.disconnect();
    },
  };
}
