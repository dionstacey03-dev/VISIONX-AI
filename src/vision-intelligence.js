const HISTORY_LIMIT = 12;
const MATCH_IOU = 0.2;

function intersectionOverUnion(a, b) {
  const [ax, ay, aw, ah] = a;
  const [bx, by, bw, bh] = b;
  const left = Math.max(ax, bx);
  const top = Math.max(ay, by);
  const right = Math.min(ax + aw, bx + bw);
  const bottom = Math.min(ay + ah, by + bh);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const union = aw * ah + bw * bh - intersection;
  return union > 0 ? intersection / union : 0;
}

export function createVisionSession() {
  return { nextId: 1, frames: 0, objectsSeen: 0, totals: new Map(), tracks: [], history: [] };
}

export function getVisionSessionInsights(session) {
  return {
    tracked: [...session.tracks], frames: session.frames, objectsSeen: session.objectsSeen,
    uniqueClasses: session.totals.size,
    totals: [...session.totals].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    history: [...session.history],
  };
}

export function updateVisionSession(session, predictions, timestamp = Date.now()) {
  // Resolve the strongest overlaps across the whole frame before assigning IDs.
  // Per-detection greedy matching can consume a track that is a much better
  // match for a later detection, making IDs depend on model output ordering.
  const candidates = [];
  for ( (let predictionIndex = 0; predictionIndex < predictions.length; predictionIndex += 1) {
    const prediction = predictions[predictionIndex];
    for (let trackIndex = 0; trackIndex < session.tracks.length; trackIndex += 1) {
      const previous = session.tracks[trackIndex];
      if (previous.class !== prediction.class) continue;
      const overlap = intersectionOverUnion(previous.bbox, prediction.bbox);
      if (overlap > MATCH_IOU) candidates.push({ predictionIndex, trackIndex, overlap });
    }
  }
  candidates.sort((a, b) => b.overlap - a.overlap
    || a.trackIndex - b.trackIndex
    || a.predictionIndex - b.predictionIndex);

  const matchedPredictions = new Set();
  const matchedTracks = new Set();
  const matches = new Map();
  for (const candidate of candidates) {
    if (matchedPredictions.has(candidate.predictionIndex) || matchedTracks.has(candidate.trackIndex)) continue;
    matchedPredictions.add(candidate.predictionIndex);
    matchedTracks.add(candidate.trackIndex);
    matches.set(candidate.predictionIndex, session.tracks[candidate.trackIndex]);
  }

  const tracked = predictions.map((prediction, index) => {
    const previous = matches.get(index);
    return { ...prediction, id: previous ? previous.id : session.nextId++ };
  });

  session.frames += 1;
  session.objectsSeen += tracked.length;
  for (const item of tracked) {
    session.totals.set(item.class, (session.totals.get(item.class) ?? 0) + 1);
  }
  session.tracks = tracked;
  const counts = Object.fromEntries(
    [...new Set(tracked.map((item) => item.class))].map((label) => [
      label,
      tracked.filter((item) => item.class === label).length,
    ]),
  );
  session.history.push({ timestamp, counts, total: tracked.length });
  if (session.history.length > HISTORY_LIMIT) session.history.shift();

  return getVisionSessionInsights(session);
}

export function resetVisionSession() {
  return createVisionSession();
}
