// WebRTC details that make film and music sound and look right.

export const QUALITIES = {
  auto: { label: "Auto", height: 1080, bitrate: 8_000_000 },
  720: { label: "720p", height: 720, bitrate: 4_500_000 },
  1080: { label: "1080p", height: 1080, bitrate: 9_000_000 },
  1440: { label: "1440p", height: 1440, bitrate: 16_000_000 },
  2160: { label: "4K", height: 2160, bitrate: 30_000_000 },
};

// Voice-call defaults are mono at about 32 kbps. Ask for stereo at 192 kbps instead.
export function tuneSdp(sdp, { startKbps } = {}) {
  const opus = sdp.match(/a=rtpmap:(\d+) opus\/48000/i)?.[1];
  const videoTypes = new Set([...sdp.matchAll(/a=rtpmap:(\d+) (?:VP8|VP9|H264|AV1)\/90000/gi)].map((m) => m[1]));
  return sdp.split("\r\n").map((line) => {
    const type = line.match(/^a=fmtp:(\d+) /)?.[1];
    if (type && type === opus && !line.includes("stereo=1"))
      return `${line};stereo=1;sprop-stereo=1;maxaveragebitrate=192000`;
    // Skip the blurry first seconds while Chrome works its way up from 300 kbps.
    if (startKbps && type && videoTypes.has(type)) return `${line};x-google-start-bitrate=${startKbps}`;
    return line;
  }).join("\r\n");
}

// Puts codecs this laptop can encode in hardware first. Each viewer needs their own encode,
// so this is what decides whether several viewers are comfortable or the fan takes off.
export async function preferredCodecs(height) {
  const codecs = RTCRtpSender.getCapabilities?.("video")?.codecs;
  if (!codecs || !navigator.mediaCapabilities?.encodingInfo) return null;
  const width = Math.round((height * 16) / 9);
  for (const name of ["H264", "AV1", "VP9", "VP8"]) {
    for (const codec of codecs.filter((c) => c.mimeType.toUpperCase() === `VIDEO/${name}`)) {
      try {
        const info = await navigator.mediaCapabilities.encodingInfo({
          type: "webrtc",
          video: {
            contentType: codec.sdpFmtpLine ? `${codec.mimeType};${codec.sdpFmtpLine}` : codec.mimeType,
            width, height, bitrate: 8_000_000, framerate: 30,
          },
        });
        if (info.supported && info.smooth && info.powerEfficient)
          return [codec, ...codecs.filter((c) => c !== codec)];
      } catch {}
    }
  }
  return null; // nothing in hardware: keep the browser's own order
}

export async function applyQuality(sender, quality, video) {
  const { height, bitrate } = QUALITIES[quality];
  const params = sender.getParameters();
  if (!params.encodings?.length) return;
  const w = video.videoWidth || 1, h = video.videoHeight || 1;
  const scale = Math.max(1, h / height, w / ((height * 16) / 9));
  Object.assign(params.encodings[0], { maxBitrate: bitrate, scaleResolutionDownBy: scale, maxFramerate: 60 });
  params.degradationPreference = "maintain-framerate";
  await sender.setParameters(params).catch(() => {});
}

// Turns raw counters into the few numbers people care about.
export async function readStats(pc, direction, previous) {
  const report = await pc.getStats();
  const out = { kbps: 0, fps: 0, width: 0, height: 0, loss: 0, rtt: null, relay: false, limit: "none", at: performance.now() };
  let bytes = 0, lost = 0, packets = 0, waited = 0, shown = 0;
  const byId = {};
  report.forEach((s) => (byId[s.id] = s));
  report.forEach((s) => {
    if (s.type === `${direction}-rtp`) {
      bytes += (direction === "outbound" ? s.bytesSent : s.bytesReceived) || 0;
      if (s.kind === "video") {
        Object.assign(out, { fps: Math.round(s.framesPerSecond || 0), width: s.frameWidth || 0, height: s.frameHeight || 0 });
        out.limit = s.qualityLimitationReason || "none";
        out.hardware = s.powerEfficientEncoder;
        out.codec = byId[s.codecId]?.mimeType?.split("/")[1];
        out.dropped = s.framesDropped;
        waited = s.jitterBufferDelay || 0; shown = s.jitterBufferEmittedCount || 0;
      }
      if (direction === "inbound") { lost += s.packetsLost || 0; packets += s.packetsReceived || 0; }
    }
    if (s.type === "remote-inbound-rtp") out.loss = Math.max(out.loss, (s.fractionLost || 0) * 100);
    if (s.type === "transport" && s.selectedCandidatePairId) {
      const pair = byId[s.selectedCandidatePairId];
      out.rtt = pair?.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null;
      out.relay = [pair?.localCandidateId, pair?.remoteCandidateId].some((id) => byId[id]?.candidateType === "relay");
    }
  });
  if (previous) {
    out.kbps = Math.max(0, Math.round(((bytes - previous.bytes) * 8) / (out.at - previous.at)));
    if (direction === "inbound") {
      if (shown > previous.shown) out.buffered = (waited - previous.waited) / (shown - previous.shown);
      const total = packets - previous.packets + lost - previous.lost;
      out.loss = total > 0 ? Math.max(0, ((lost - previous.lost) / total) * 100) : 0;
    }
  }
  return { ...out, bytes, lost, packets, waited, shown };
}
