import type { PcmReader } from '../processing/dsp';
import { loadModel, verifyBlob } from '../processing/modelCache';
import { checkCancelled } from '../processing/modelManifest';
import type { OrtModule } from '../processing/runtime';
import type { TranscriptionProgress } from './modelSession';
import manifest from './piano-artifacts.json';
import { pianoMelReader } from './pianoMel';
import { transcribePianoRoll } from './pianoRoll';

export async function transcribePiano(
    ort: OrtModule,
    source: PcmReader,
    signal: AbortSignal,
    progress: TranscriptionProgress,
    modelBase?: string,
) {
    const weights = new Uint8Array(manifest.transcription.reduce((sum, item) => sum + item.bytes, 0));
    let cursor = 0;
    for (const item of manifest.transcription) {
        const { bytes } = await loadModel(item, signal, progress, modelBase ? modelBase + '/' + item.file : item.url);
        weights.set(bytes, cursor);
        cursor += bytes.length;
    }
    const response = await fetch(new URL('./piano.onnx', import.meta.url), { signal });
    if (!response.ok) throw Error('钢琴转录模型结构读取失败。');
    const graph = await response.blob();
    await verifyBlob(graph, 61781, manifest.graphSha256, signal);
    const session = await ort.InferenceSession.create(new Uint8Array(await graph.arrayBuffer()), {
        executionProviders: ['wasm'],
        externalData: [{ path: 'weights.bin', data: weights }],
    });
    try {
        checkCancelled(signal);
        const mel = pianoMelReader(source, signal),
            at = performance.now();
        const notes = await transcribePianoRoll(
            ort,
            session,
            mel.frameCount,
            source.frames / source.sampleRate,
            mel.read,
            signal,
            done => progress('pitch-inference', done, mel.frameCount),
        );
        return { notes, inferenceMs: performance.now() - at };
    } finally {
        await session.release();
    }
}
