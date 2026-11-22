import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

test('piano stem comparison on aligned corpus audio', async ({ page }, info) => {
    const corpus = process.env.PIANO_CORPUS;
    test.skip(!corpus, 'Set PIANO_CORPUS to the frozen corpus directory');
    test.setTimeout(1800000);
    const { songs } = JSON.parse(await fs.readFile(path.join(corpus!, 'manifest.json'), 'utf8'));
    const split = process.env.PIANO_SPLIT ?? 'dev';
    const sources = (process.env.PIANO_STEMS ?? 'clean,six,other,spleeter').split(',');
    // Keep the development server from reloading the page during a long inference run.
    await page.routeWebSocket('**/*', () => {});
    await page.goto('/tests/transcription/index.html');
    for (const song of songs.filter((s: { split: string }) => s.split === split)) {
        const directory = path.resolve('artifacts/evals/piano/probes', info.project.name, song.song);
        const baseline = path.resolve('artifacts/evals/piano/product/baseline', info.project.name, song.song);
        await fs.mkdir(directory, { recursive: true });
        const files: Record<string, string> = {
            clean: path.join(corpus!, split, song.song, 'piano.wav'),
            six: path.join(baseline, 'piano.wav'),
            other: path.join(baseline, 'other.wav'),
            spleeter: path.resolve('artifacts/evals/piano/spleeter', song.song, 'piano.wav'),
        };
        for (const input of sources) {
            const file = files[input];
            if (!file) throw Error('Unknown piano input ' + input);
            const bytes = await fs.readFile(file),
                sha256 = createHash('sha256').update(bytes).digest('hex');
            const answer = await page.evaluate(async data => {
                const buffer = Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer;
                const context = new OfflineAudioContext(2, 1, 44100);
                const pcm = await context.decodeAudioData(buffer);
                const channels = Array.from({ length: pcm.numberOfChannels }, (_, i) => pcm.getChannelData(i).slice());
                const worker = new Worker('/tests/transcription/piano/probe.worker.ts', { type: 'module' });
                try {
                    return await new Promise<{ results?: unknown; error?: string }>((resolve, reject) => {
                        worker.onmessage = e => resolve(e.data);
                        worker.onerror = e => reject(Error(e.message));
                        worker.postMessage(
                            { channels, sampleRate: pcm.sampleRate },
                            channels.map(c => c.buffer),
                        );
                    });
                } finally {
                    worker.terminate();
                }
            }, bytes.toString('base64'));
            expect(answer.error).toBeUndefined();
            expect(answer.results).toBeTruthy();
            await fs.writeFile(
                path.join(directory, input + '.json'),
                JSON.stringify({ input, sha256, song: song.song, ...answer }),
            );
        }
    }
});
