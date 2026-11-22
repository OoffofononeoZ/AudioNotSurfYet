import test from 'node:test';
import assert from 'node:assert/strict';
import { matchOnsets, activityScore, assessPianoSong } from './score.mjs';

const note = (pitch, startSeconds) => ({ pitch, startSeconds, endSeconds: startSeconds + 0.2 });
test('repeated notes maximize one-to-one cardinality within pitch and inclusive 50 ms', () => {
    const result = matchOnsets(
        [note(60, 1.0), note(60, 1.05), note(64, 1.0)],
        [note(64, 1.051), note(60, 1.001), note(60, 0.95), note(72, 1.0)],
    );
    assert.equal(result.hits, 2);
    assert.equal(result.missed, 1);
    assert.equal(result.extra, 2);
    assert.equal(new Set(result.pairs.map(p => p.observed)).size, 2);
});

test('activity unions chord overlap and charges leaked silence once', () => {
    assert.deepEqual(
        activityScore(
            [
                [1, 3],
                [2, 4],
            ],
            [
                [2, 5],
                [4, 6],
            ],
        ),
        { coveredSeconds: 2, missedSeconds: 1, extraSeconds: 2, recall: 2 / 3, precision: 0.5 },
    );
});

test('a merged chord retains every selected pitch and counts as one applied event', () => {
    const notes = [60, 64, 67].map(p => ({ ...note(p, 1), keyEndSeconds: 1.2 }));
    const candidates = notes.map((n, i) => ({ ...n, id: String(i), kind: 'note', instrument: 'piano' }));
    const selectedIds = candidates.map(n => n.id);
    const report = assessPianoSong(
        { song: 'chord', split: 'dev', notes, negativeRanges: [[2, 3]], electricRanges: [] },
        { candidates },
        { selectedIds, markers: [{ instrument: 'piano', startSeconds: 1, rawIds: selectedIds }] },
        { lanes: [{ id: 'automatic-123-piano-point', eventKind: 'point', events: [{ atSeconds: 1 }] }] },
    );
    assert.equal(report.selected.f1, 1);
    assert.equal(report.pointOnsets.hits, 1);
    assert.equal(report.negative.count, 0);
    assert.equal(report.contributingIds[0].length, 3);
});
