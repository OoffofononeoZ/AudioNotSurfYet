// One match per note. Within each pitch, ordered earliest-feasible matching
// maximizes cardinality for a fixed symmetric onset window.
export function matchOnsets(expected, observed, tolerance = 0.05) {
    const order = notes =>
        notes
            .map((note, index) => ({ ...note, index }))
            .sort((a, b) => a.pitch - b.pitch || a.startSeconds - b.startSeconds);
    const truth = order(expected),
        predictions = order(observed),
        pairs = [];
    let i = 0,
        j = 0;
    while (i < truth.length && j < predictions.length) {
        const a = truth[i],
            b = predictions[j];
        const delta = b.startSeconds - a.startSeconds;
        if (a.pitch < b.pitch || (a.pitch === b.pitch && delta > tolerance + 1e-9)) i++;
        else if (b.pitch < a.pitch || delta < -tolerance - 1e-9) j++;
        else {
            pairs.push({ truth: a.index, observed: b.index, onsetError: delta });
            i++;
            j++;
        }
    }
    const hits = pairs.length;
    return {
        hits,
        missed: expected.length - hits,
        extra: observed.length - hits,
        precision: observed.length ? hits / observed.length : null,
        recall: expected.length ? hits / expected.length : null,
        f1: expected.length + observed.length ? (2 * hits) / (expected.length + observed.length) : null,
        pairs,
    };
}

function union(ranges) {
    const output = [];
    for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
        const previous = output.at(-1);
        if (previous && start <= previous[1]) previous[1] = Math.max(end, previous[1]);
        else output.push([start, end]);
    }
    return output;
}

export function activityScore(truth, observed) {
    const a = union(truth),
        b = union(observed);
    const duration = ranges => ranges.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
    let overlap = 0;
    for (const [lo, hi] of a)
        for (const [start, end] of b) overlap += Math.max(0, Math.min(hi, end) - Math.max(lo, start));
    return {
        coveredSeconds: overlap,
        missedSeconds: duration(a) - overlap,
        extraSeconds: duration(b) - overlap,
        recall: duration(a) ? overlap / duration(a) : null,
        precision: duration(b) ? overlap / duration(b) : null,
    };
}

export function assessPianoSong(song, result, review, project) {
    const raw = result.candidates.filter(c => c.kind === 'note' && c.instrument === 'piano');
    const ids = new Set(review.selectedIds);
    const selected = raw.filter(c => ids.has(c.id));
    const scored = matchOnsets(song.notes, selected);
    const pianoMarkers = review.markers.filter(m => m.instrument === 'piano');
    const pianoLanes = project.lanes.filter(lane => /^automatic-[a-f0-9]+-piano-(point|range)$/.test(lane.id));
    const ranges = pianoLanes
        .filter(l => l.eventKind === 'range')
        .flatMap(l => l.events.map(e => [e.startSeconds, e.endSeconds]));
    const points = pianoLanes.filter(l => l.eventKind === 'point').flatMap(l => l.events.map(e => e.atSeconds));
    if (points.length + ranges.length !== pianoMarkers.length) throw Error('Applied piano lanes do not match review');
    const countZone = zones => {
        const minutes = zones.reduce((sum, [lo, hi]) => sum + hi - lo, 0) / 60;
        const inZone = time => zones.some(([lo, hi]) => time >= lo && time < hi);
        const count = selected.filter(note => inZone(note.startSeconds)).length;
        return {
            minutes,
            count,
            perMinute: minutes ? count / minutes : null,
            markerCount: pianoMarkers.filter(marker => inZone(marker.startSeconds)).length,
            leakedRangeSeconds: activityScore(zones, ranges).coveredSeconds,
        };
    };
    const starts = [...new Set(song.notes.map(n => n.startSeconds))].map(startSeconds => ({ pitch: 0, startSeconds }));
    return {
        song: song.song,
        split: song.split,
        raw: matchOnsets(song.notes, raw),
        selected: scored,
        offsetErrors: scored.pairs.map(p => ({
            key: selected[p.observed].endSeconds - song.notes[p.truth].keyEndSeconds,
            pedal: selected[p.observed].endSeconds - song.notes[p.truth].endSeconds,
        })),
        negative: countZone(song.negativeRanges),
        electric: countZone(song.electricRanges),
        pointOnsets: matchOnsets(
            starts,
            points.map(startSeconds => ({ pitch: 0, startSeconds })),
        ),
        markerOnsets: matchOnsets(
            starts,
            [...points, ...ranges.map(range => range[0])].map(startSeconds => ({ pitch: 0, startSeconds })),
        ),
        activity: activityScore(
            song.notes.map(n => [n.startSeconds, n.endSeconds]),
            ranges,
        ),
        markerCount: pianoMarkers.length,
        contributingIds: pianoMarkers.map(m => m.rawIds),
    };
}

export function summarise(rows) {
    const mean = items => items.reduce((sum, x) => sum + x, 0) / items.length;
    const sum = fn => rows.reduce((total, r) => total + fn(r), 0);
    const minutes = sum(r => r.negative.minutes);
    return {
        f1: mean(rows.map(r => r.selected.f1)),
        markerF1: mean(rows.map(r => r.markerOnsets.f1)),
        precision: mean(rows.map(r => r.selected.precision ?? 0)),
        recall: mean(rows.map(r => r.selected.recall)),
        noPianoPerMinute: minutes ? sum(r => r.negative.count) / minutes : null,
        negativeCount: sum(r => r.negative.count),
        negativeSeconds: minutes * 60,
        electricCount: sum(r => r.electric.count),
        electricSeconds: sum(r => r.electric.minutes) * 60,
        leakedSeconds: sum(r => r.activity.extraSeconds),
        missedSeconds: sum(r => r.activity.missedSeconds),
    };
}
