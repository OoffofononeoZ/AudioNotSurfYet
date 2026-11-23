import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { matchOnsets } from './score.mjs';

const root = path.resolve('artifacts/evals/piano');
const models = path.join(root, 'tools/magenta');
const weights = JSON.parse(await fs.readFile(path.join(models, 'weights_manifest.json'), 'utf8'));
const assets = new Set(['weights_manifest.json', ...weights.flatMap(group => group.paths)]);
const { songs } = JSON.parse(await fs.readFile(path.join(root, 'corpus/manifest.json'), 'utf8'));
const browser = await chromium.launch({ channel: 'chrome' });
const split = process.argv[2] ?? 'dev';
if (!['dev', 'test'].includes(split)) throw Error('Expected dev or test');
const server = await createServer({
    configFile: false,
    cacheDir: path.join(root, 'vite-specialist'),
    appType: 'custom',
    server: { middlewareMode: true, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
});
try {
    const { buildAcousticIndex } = await server.ssrLoadModule('/src/transcription/acousticIndex.ts');
    const { candidateAcoustics } = await server.ssrLoadModule('/src/transcription/candidateAcoustics.ts');
    const page = await browser.newPage();
    await page.route('http://localhost/**', async route => {
        const file = new URL(route.request().url()).pathname.slice(1);
        if (!file) return route.fulfill({ contentType: 'text/html', body: '<html></html>' });
        if (!assets.has(file)) return route.abort();
        return route.fulfill({ path: path.join(models, file) });
    });
    await page.goto('http://localhost/');
    await page.addScriptTag({ path: path.join(models, 'package/dist/magentamusic.js') });
    await page.evaluate(async () => {
        window.pianoModel = new window.mm.OnsetsAndFrames('http://localhost');
        await window.pianoModel.initialize();
    });
    if (process.argv.includes('--parity')) {
        const audio = await fs.readFile(path.join(root, 'spleeter/ensemble-13/piano.wav'));
        const reference = await page.evaluate(async data => {
            const model = window.pianoModel;
            const ctx = new OfflineAudioContext(2, 1, 44100);
            const buffer = await ctx.decodeAudioData(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer);
            const captured = {};
            const mel = model.transcribeFromMelSpec.bind(model),
                process = model.processBatches.bind(model);
            model.transcribeFromMelSpec = (input, ...rest) => {
                captured.mel = input;
                return mel(input, ...rest);
            };
            model.processBatches = (...inputs) => {
                const result = process(...inputs);
                captured.frames = Array.from(result[0].dataSync());
                captured.onsets = Array.from(result[1].dataSync());
                return result;
            };
            const notes = await model.transcribeFromAudioBuffer(buffer);
            return { ...captured, notes: notes.notes.map(n => [n.pitch, n.startTime, n.endTime]) };
        }, audio.toString('base64'));
        await fs.writeFile(path.join(root, 'oaf-original-reference.json'), JSON.stringify(reference));
        await page.evaluate(() => window.pianoModel.dispose());
    } else {
        const rows = [];
        for (const song of songs.filter(s => s.split === split)) {
            for (const [input, file] of Object.entries({
                clean: path.join(root, 'corpus', split, song.song, 'piano.wav'),
                six: path.join(root, 'product/baseline/chrome', song.song, 'piano.wav'),
                spleeter: path.join(root, 'spleeter', song.song, 'piano.wav'),
            })) {
                const observations = await page.evaluate(
                    async base64 => {
                        const pcm = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
                        const ctx = new OfflineAudioContext(2, 1, 44100);
                        const seq = await window.pianoModel.transcribeFromAudioBuffer(
                            await ctx.decodeAudioData(pcm.buffer),
                        );
                        return seq.notes.map(n => ({
                            pitch: n.pitch,
                            startSeconds: n.startTime,
                            endSeconds: n.endTime,
                        }));
                    },
                    (await fs.readFile(file)).toString('base64'),
                );
                rows.push({ song: song.song, input, observations, score: matchOnsets(song.notes, observations) });
                await fs.writeFile(path.join(root, 'specialist-' + split + '.json'), JSON.stringify(rows));
                const decoded = execFileSync(
                    'ffmpeg',
                    ['-v', 'error', '-i', file, '-f', 'f32le', '-ar', '44100', '-ac', '2', 'pipe:1'],
                    { maxBuffer: 32 * 1024 * 1024 },
                );
                const pcm = new Float32Array(decoded.buffer, decoded.byteOffset, decoded.byteLength / 4);
                const index = await buildAcousticIndex(
                    {
                        sampleRate: 44100,
                        frames: pcm.length / 2,
                        channels: 2,
                        read: async (c, start, count) =>
                            Float32Array.from({ length: count }, (_, i) => pcm[2 * (start + i) + c]),
                    },
                    new AbortController().signal,
                    () => {},
                );
                const notes = observations
                    .filter(n => n.startSeconds < song.duration)
                    .map(n => {
                        const endSeconds = Math.min(n.endSeconds, song.duration);
                        return {
                            ...n,
                            endSeconds,
                            strength: 1,
                            onsetStrength: 1,
                            acoustics: candidateAcoustics(index, n.startSeconds, endSeconds),
                        };
                    });
                const directory = path.join(root, 'probes/chrome', song.song);
                await fs.mkdir(directory, { recursive: true });
                // The specialist returns accepted binary note events; velocity is not a confidence probability.
                await fs.writeFile(
                    path.join(directory, input + 'Specialist.json'),
                    JSON.stringify({
                        song: song.song,
                        input,
                        sha256: createHash('sha256')
                            .update(await fs.readFile(file))
                            .digest('hex'),
                        results: [{ name: 'oaf', notes }],
                    }),
                );
            }
        }
        await page.evaluate(() => window.pianoModel.dispose());
    }
} finally {
    await server.close();
    await browser.close();
}
