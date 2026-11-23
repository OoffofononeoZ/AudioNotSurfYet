import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { assessPianoSong, summarise } from './score.mjs';

const root = path.resolve('artifacts/evals/piano');
const read = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const corpus = await read(path.join(root, 'corpus/manifest.json'));
const split = process.argv[2] ?? 'dev';
const inputs = (process.argv[3] ?? 'six,other,spleeter,clean').split(',');
const decoders = (process.argv[4] ?? 'fixed,sustained,distinct').split(',');
if (!['dev', 'test'].includes(split)) throw Error('Expected dev or test');
const mean = array => array.reduce((sum, x) => sum + x, 0) / array.length;

// Compare each FT-other note against labelled training excerpts using cepstral
// shape. Leave out the evaluated composition even when reporting tuning scores.
function prototype(notes) {
    if (!notes.length) throw Error('No training observations');
    const features = notes.map(note => note.acoustics.mfcc.slice(1));
    return features[0].map((_, i) => mean(features.map(v => v[i])));
}
function distance(note, center) {
    return Math.hypot(...center.map((x, i) => note.acoustics.mfcc[i + 1] - x));
}
async function otherTraining(heldOut) {
    const positive = [],
        negative = [];
    for (const song of corpus.songs.filter(s => s.split === 'dev' && s.song !== heldOut)) {
        const probe = await read(path.join(root, 'probes/chrome', song.song, 'other.json'));
        for (const note of probe.results.find(r => r.name === 'fixed').notes) {
            if (song.notes.some(n => n.pitch === note.pitch && Math.abs(n.startSeconds - note.startSeconds) <= 0.05))
                positive.push(note);
            else if (
                [...song.negativeRanges, ...song.electricRanges].some(
                    ([lo, hi]) => note.startSeconds >= lo && note.startSeconds < hi,
                )
            )
                negative.push(note);
        }
    }
    return { positive: prototype(positive), negative: prototype(negative) };
}

const server = await createServer({
    configFile: false,
    cacheDir: path.join(root, 'vite-cache'),
    appType: 'custom',
    server: { middlewareMode: true, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
});
try {
    const { deriveCandidateReview } = await server.ssrLoadModule('/src/transcription/candidateReview.ts');
    const { applySoundMarkers } = await server.ssrLoadModule('/src/transcription/applySoundMarkers.ts');
    const variants = new Map();
    const add = (name, row) => {
        if (!variants.has(name)) variants.set(name, []);
        variants.get(name).push(row);
    };
    for (const song of corpus.songs.filter(s => s.split === split)) {
        const baseDir = path.join(root, 'product/baseline/chrome', song.song);
        const { record, review } = await read(path.join(baseDir, 'snapshot.json'));
        const project = await read(path.join(baseDir, 'mix.audiosurf-editor.json'));
        const base = record.bundle.result;
        if (
            project.track.contentHash !== song.files['mix.wav'] ||
            base.identity.contentHash !== project.track.contentHash
        )
            throw Error('Mismatched song');
        add('baseline', assessPianoSong(song, base, review, project));
        const blank = { ...project, lanes: [] };
        for (const input of inputs) {
            const directory = path.join(root, 'probes/chrome', song.song);
            const probe = await read(path.join(directory, input + '.json'));
            const training = input === 'other' ? await otherTraining(song.song) : null;
            for (const decoding of probe.results.filter(r => decoders.includes(r.name))) {
                const notes = decoding.notes.filter(
                    n => !training || distance(n, training.positive) < distance(n, training.negative),
                );
                const role = input === 'other' ? 'other' : 'piano';
                const result = {
                    ...base,
                    candidates: base.candidates.filter(
                        c =>
                            c.instrument !== 'piano' &&
                            !(
                                role === 'other' &&
                                c.source.inputRole === 'other' &&
                                notes.some(
                                    n => n.pitch === c.pitch && Math.abs(n.startSeconds - c.startSeconds) <= 0.05,
                                )
                            ),
                    ),
                };
                result.candidates.push(
                    ...notes.map((n, i) => ({
                        ...n,
                        id: 'probe-' + i,
                        kind: 'note',
                        instrument: 'piano',
                        deleted: false,
                        source: {
                            inputRole: role,
                            resultId: base.id,
                            artifactId: role === 'other' ? base.identity.ftResultId : base.auxiliaryDirectory,
                            model: 'basic-pitch',
                        },
                    })),
                );
                // Temporary result exists only to exercise the real default selection
                // and project codec. The probe manifest, not this adapter, identifies its model.
                for (const sensitivity of ['conservative', 'balanced', 'sensitive']) {
                    const derived = deriveCandidateReview(result, { ...record.review, sensitivity }, record.thresholds);
                    const applied = derived.markers.length ? applySoundMarkers(blank, result, derived) : blank;
                    if (split === 'test' && input === 'spleeterSpecialist' && sensitivity === 'sensitive') {
                        const folder = path.join(root, 'experiments', 'spleeter-oaf', song.song);
                        await fs.mkdir(folder, { recursive: true });
                        const notes = result.candidates.filter(
                            c => c.instrument === 'piano' && derived.selectedIds.includes(c.id),
                        );
                        await fs.writeFile(
                            path.join(folder, 'review.json'),
                            JSON.stringify({
                                source: 'Local Spleeter five-stem PCM + Magenta Onsets and Frames; simulated editor review',
                                report: assessPianoSong(song, result, derived, applied),
                                notes: notes.map(n => ({
                                    pitch: n.pitch,
                                    startSeconds: n.startSeconds,
                                    endSeconds: n.endSeconds,
                                })),
                                project: applied,
                            }),
                        );
                    }
                    // Only piano lanes are scored. Other instruments keep their saved default
                    // in the product; alternate sensitivities here are treatment probes.
                    add([input, decoding.name, sensitivity].join('-'), assessPianoSong(song, result, derived, applied));
                }
            }
        }
    }
    const report = Object.fromEntries([...variants].map(([name, rows]) => [name, { summary: summarise(rows), rows }]));
    const filename = split + '-' + inputs.join('-') + '-' + decoders.join('-') + '.json';
    await fs.writeFile(path.join(root, filename), JSON.stringify(report, null, 2));
    console.table(Object.fromEntries(Object.entries(report).map(([name, r]) => [name, r.summary])));
} finally {
    await server.close();
}
