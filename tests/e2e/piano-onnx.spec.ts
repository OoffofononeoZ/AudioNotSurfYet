import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

test('piano separator preserves upstream stereo PCM in the browser', async ({ page }, info) => {
    test.skip(!process.env.PIANO_CORPUS, 'Requires frozen Spleeter references');
    test.setTimeout(600000);
    const root = path.resolve('artifacts/evals/piano');
    const assets = JSON.parse(await fs.readFile('src/transcription/piano-artifacts.json', 'utf8'));
    for (const item of assets.separation)
        await page.route('**/piano-parity/' + item.file, route =>
            route.fulfill({ path: path.join(root, 'tools/spleeter-onnx', item.file) }),
        );
    for (const [file, target] of [
        ['mix.wav', 'corpus/dev/ensemble-13/mix.wav'],
        ['ref.wav', 'spleeter/ensemble-13/piano.wav'],
    ] as const)
        await page.route('**/piano-parity/' + file, route => route.fulfill({ path: path.join(root, target) }));
    await page.goto('/tests/transcription/index.html');
    const result = await page.evaluate(async () => {
        const runtimeUrl = '/src/processing/runtime.ts',
            separatorUrl = '/src/transcription/pianoSeparation.ts';
        const { initializeRuntime } = await import(runtimeUrl),
            { separatePiano } = await import(separatorUrl);
        const signal = new AbortController().signal,
            { ort } = await initializeRuntime(signal, true);
        const ctx = new OfflineAudioContext(2, 1, 44100);
        const decode = async (name: string) =>
            ctx.decodeAudioData(await (await fetch('/piano-parity/' + name)).arrayBuffer());
        const mix = await decode('mix.wav'),
            ref = await decode('ref.wav');
        let cursor = 0,
            error = 0,
            energy = 0,
            max = 0;
        await separatePiano(
            ort,
            {
                sampleRate: 44100,
                frames: mix.length,
                channels: 2,
                read: async (c: number, s: number, n: number) => mix.getChannelData(c).slice(s, s + n),
            },
            signal,
            () => {},
            async (channels: Float32Array[]) => {
                channels.forEach((data, c) => {
                    const truth = ref.getChannelData(c);
                    for (let i = 0; i < data.length; i++) {
                        const v = truth[cursor + i]!,
                            d = data[i]! - v;
                        error += d * d;
                        energy += v * v;
                        max = Math.max(max, Math.abs(d));
                    }
                });
                cursor += channels[0]!.length;
            },
            '/piano-parity',
        );
        return { cursor, expected: ref.length, max, relativeRms: Math.sqrt(error / energy) };
    });
    await fs.writeFile(path.join(root, 'spleeter-' + info.project.name + '.json'), JSON.stringify(result));
    expect(result.cursor).toBe(result.expected);
    expect(result.max).toBeLessThan(0.002);
    expect(result.relativeRms).toBeLessThan(0.03);
});

test('piano ONNX preserves Magenta frame decisions and decoded events', async ({ page }, info) => {
    test.skip(!process.env.PIANO_CORPUS, 'Requires the frozen Magenta reference and external weights');
    test.setTimeout(300000);
    const root = path.resolve('artifacts/evals/piano');
    await page.route('**/piano-parity/piano.wav', route =>
        route.fulfill({ path: path.join(root, 'spleeter/ensemble-13/piano.wav') }),
    );
    for (const name of ['piano.onnx', 'weights.bin']) {
        await page.route('**/piano-parity/' + name, route =>
            route.fulfill({ path: path.join(root, 'tools/oaf-onnx', name) }),
        );
    }
    await page.goto('/tests/transcription/index.html');
    const reference = JSON.parse(await fs.readFile(path.join(root, 'oaf-original-reference.json'), 'utf8'));
    const actual = await page.evaluate(async (ref: { mel: number[][]; onsets: number[]; frames: number[] }) => {
        const runtimeUrl = '/src/processing/runtime.ts',
            rollUrl = '/src/transcription/pianoRoll.ts';
        const { initializeRuntime } = await import(runtimeUrl);
        const { transcribePianoRoll } = await import(rollUrl);
        const melUrl = '/src/transcription/pianoMel.ts';
        const { pianoMelReader } = await import(melUrl);
        const signal = new AbortController().signal;
        const ctx = new OfflineAudioContext(2, 1, 44100);
        const audio = await ctx.decodeAudioData(await (await fetch('/piano-parity/piano.wav')).arrayBuffer());
        const mel = pianoMelReader(
            {
                sampleRate: audio.sampleRate,
                frames: audio.length,
                channels: audio.numberOfChannels,
                read: async (c: number, s: number, n: number) => audio.getChannelData(c).slice(s, s + n),
            },
            signal,
        );
        const { ort } = await initializeRuntime(signal, true);
        async function bytes(file: string) {
            return new Uint8Array(await (await fetch('/piano-parity/' + file)).arrayBuffer());
        }
        const session = await ort.InferenceSession.create(await bytes('piano.onnx'), {
            executionProviders: ['wasm'],
            externalData: [{ path: 'weights.bin', data: await bytes('weights.bin') }],
        });
        const maximum = [0, 0];
        let offset = 0,
            disagreements = 0;
        try {
            const notes = await transcribePianoRoll(
                ort,
                session,
                mel.frameCount,
                audio.duration,
                mel.read,
                signal,
                () => {},
                (onsets: Float32Array, frames: Float32Array) => {
                    [onsets, frames].forEach((v, k) => {
                        const expected = k === 0 ? ref.onsets : ref.frames;
                        for (let i = 0; i < v.length; i++) {
                            maximum[k] = Math.max(maximum[k]!, Math.abs(v[i]! - expected[offset + i]!));
                            disagreements += Number(v[i]! > 0.5 !== expected[offset + i]! > 0.5);
                        }
                    });
                    offset += onsets.length;
                },
            );
            return {
                maximum,
                disagreements,
                offset,
                notes: notes.map((n: { pitch: number; startSeconds: number; endSeconds: number }) => [
                    n.pitch,
                    n.startSeconds,
                    n.endSeconds,
                ]),
            };
        } finally {
            await session.release();
        }
    }, reference);
    await fs.writeFile(path.join(root, 'oaf-onnx-' + info.project.name + '.json'), JSON.stringify(actual));
    expect(actual.offset).toBe(reference.frames.length);
    expect(actual.disagreements).toBe(0);
    expect(Math.max(...actual.maximum)).toBeLessThan(1e-4);
    expect(actual.notes.sort()).toEqual(reference.notes.sort());
});
