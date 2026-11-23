import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { assessPianoSong, matchOnsets, summarise } from './score.mjs';

const root = path.resolve('artifacts/evals/piano');
const run = process.argv[2];
if (!run || !/^[\w-]+$/.test(run) || run === 'baseline') throw Error('Supply a distinct product run name');
const read = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const write = (file, data) => fs.writeFile(file, JSON.stringify(data, null, 2));
const out = path.join(root, 'review', run);
const manifest = await read(path.join(root, 'corpus/manifest.json'));
const server = await createServer({
    configFile: false,
    cacheDir: path.join(root, 'vite-review'),
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
});
try {
    const { validateEditorProjectV2 } = await server.ssrLoadModule('/src/editor/projectCodec.ts');
    const rows = [],
        windows = [];
    for (const song of manifest.songs.filter(s => s.split === 'test')) {
        const folder = path.join(out, song.song);
        await fs.mkdir(folder, { recursive: true });
        const mix = path.join(root, 'corpus', song.split, song.song, 'mix.wav');
        const track = async name => {
            if (process.argv.includes('--experiment') && name === run) {
                const experiment = await read(path.join(root, 'experiments', name, song.song, 'review.json'));
                if (experiment.project.track.contentHash !== song.files['mix.wav'])
                    throw Error('Experiment song identity mismatch');
                return experiment;
            }
            const dir = path.join(root, 'product', name, 'chrome', song.song);
            const { record, review } = await read(path.join(dir, 'snapshot.json'));
            const project = await read(path.join(dir, 'mix.audiosurf-editor.json'));
            if (project.track.contentHash !== song.files['mix.wav']) throw Error('Song identity changed');
            const result = record.bundle.result;
            const selected = new Set(review.selectedIds);
            const adjacent = Object.fromEntries(
                ['guitar', 'drums'].map(role => [
                    role,
                    {
                        raw: result.candidates
                            .filter(c => c.source.inputRole === role)
                            .map(c => [c.pitch ?? c.customPitch, c.startSeconds, c.endSeconds]),
                        selected: result.candidates
                            .filter(c => c.source.inputRole === role && selected.has(c.id))
                            .map(c => [c.pitch ?? c.customPitch, c.startSeconds, c.endSeconds]),
                        markers: review.markers
                            .filter(m => m.instrument === role)
                            .map(m => [m.groupId, m.eventKind, m.startSeconds, m.endSeconds]),
                    },
                ]),
            );
            const performance = await read(path.join(dir, 'performance.json'));
            return {
                project,
                report: assessPianoSong(song, result, review, project),
                adjacent,
                resource: {
                    elapsedMs: performance.elapsedMs,
                    pianoSeparationMs: result.timings.pianoSeparationMs,
                    pianoMs: result.timings.pianoMs,
                    peakBrowserPrivateBytes: performance.memory.peakBrowserPrivateBytes,
                    peakBrowserWorkingSetBytes: performance.memory.peakBrowserWorkingSetBytes,
                    peakDeviceGpuMiB: performance.memory.peakGpuUsedMiB,
                },
                notes: result.candidates.filter(
                    c => c.kind === 'note' && c.instrument === 'piano' && selected.has(c.id),
                ),
            };
        };
        const before = await track('baseline'),
            after = await track(run);
        const lanes = (product, label) =>
            product.project.lanes
                .filter(l => l.id.includes('-piano-'))
                .map(l => ({
                    ...l,
                    id: label + l.id,
                    name: label + ' · ' + l.name,
                    innerClasses: l.innerClasses.map(c => ({ ...c, id: label + c.id })),
                    events: l.events.map(e => ({ ...e, id: label + e.id, innerClassId: label + e.innerClassId })),
                }));
        const pitches = [...new Set(song.notes.map(n => n.pitch))].sort((a, b) => a - b);
        const truth = {
            id: 'midi-reference',
            name: '乐谱 · 原声钢琴起音',
            eventKind: 'point',
            innerClasses: pitches.map(p => ({ id: 'pitch-' + p, label: 'MIDI ' + p })),
            events: song.notes.map((n, i) => ({
                id: 'reference-' + i,
                innerClassId: 'pitch-' + n.pitch,
                atSeconds: n.startSeconds,
            })),
        };
        const project = validateEditorProjectV2({
            ...after.project,
            lanes: [truth, ...lanes(before, '修改前'), ...lanes(after, '修改后')],
        });
        await write(path.join(folder, 'mix.audiosurf-editor.json'), project);
        await fs.copyFile(mix, path.join(folder, 'mix.wav'));
        const adjacent =
            after.adjacent &&
            Object.fromEntries(
                ['guitar', 'drums'].map(role => [
                    role,
                    Object.fromEntries(
                        ['raw', 'selected', 'markers'].map(key => [
                            key,
                            JSON.stringify(before.adjacent[role][key]) === JSON.stringify(after.adjacent[role][key]),
                        ]),
                    ),
                ]),
            );
        rows.push({
            song: song.song,
            before: before.report,
            after: after.report,
            adjacent,
            resources: { before: before.resource, after: after.resource },
        });
        for (let start = 0; start + 4 <= song.duration; start += 0.5) {
            const inside = n => n.startSeconds >= start && n.startSeconds < start + 4;
            const expected = song.notes.filter(inside);
            if (!expected.length) continue;
            const old = before.notes.filter(inside),
                next = after.notes.filter(inside);
            windows.push({
                song: song.song,
                start,
                delta: matchOnsets(expected, next).f1 - matchOnsets(expected, old).f1,
                expected,
                before: old.map(n => ({ pitch: n.pitch, startSeconds: n.startSeconds })),
                after: next.map(n => ({ pitch: n.pitch, startSeconds: n.startSeconds })),
            });
        }
    }
    windows.sort((a, b) => a.delta - b.delta);
    for (const [name, clip] of [
        ['lowest', windows[0]],
        ['highest', windows.at(-1)],
    ]) {
        execFileSync('ffmpeg', [
            '-v',
            'error',
            '-y',
            '-ss',
            String(clip.start),
            '-i',
            path.join(out, clip.song, 'mix.wav'),
            '-t',
            '4',
            path.join(out, name + '.wav'),
        ]);
        await write(path.join(out, name + '.json'), {
            ...clip,
            timeBase: 'absolute seconds in full mix',
            durationSeconds: 4,
        });
    }
    await write(path.join(out, 'paired-results.json'), rows);
    const before = summarise(rows.map(r => r.before)),
        after = summarise(rows.map(r => r.after));
    const passed =
        after.f1 > before.f1 && after.markerF1 > before.markerF1 && after.noPianoPerMinute <= before.noPianoPerMinute;
    await write(path.join(out, 'summary.json'), {
        before,
        after,
        passed,
        improvedSongs: rows.filter(r => r.after.selected.f1 > r.before.selected.f1).length,
        songs: rows.length,
    });
    const keys = ['f1', 'precision', 'recall', 'missed', 'extra'];
    const values = r => [
        ...keys.map(k => r.selected[k]),
        r.markerOnsets.f1,
        r.activity.coveredSeconds,
        r.activity.extraSeconds,
        r.negative.count,
        r.electric.count,
    ];
    const fields = [...keys, 'markerF1', 'coveredSeconds', 'extraSeconds', 'negativeCount', 'electricCount'];
    const csv = [
        ['song', ...fields.map(k => 'before_' + k), ...fields.map(k => 'after_' + k), 'deltaF1'],
        ...rows.map(r => [r.song, ...values(r.before), ...values(r.after), r.after.selected.f1 - r.before.selected.f1]),
    ];
    await fs.writeFile(path.join(out, 'paired-results.csv'), csv.map(line => line.join(',')).join('\n') + '\n');
} finally {
    await server.close();
}
