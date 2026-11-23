import { interleave, StemSummary, wavHeader } from '../processing/dsp';
import { prepareModelInput } from '../processing/modelInput';
import { FT_RATE, checkCancelled } from '../processing/modelManifest';
import { openPcm, jobDirectory, type StagedPcm } from '../processing/storage';
import type { OrtModule } from '../processing/runtime';
import { auxiliaryProvenance, type AuxiliaryResult } from './auxiliarySeparation';
import type { TranscriptionProgress } from './modelSession';
import { separatePiano } from './pianoSeparation';

export async function writePianoStem(
    ort: OrtModule,
    source: StagedPcm,
    id: string,
    signal: AbortSignal,
    progress: TranscriptionProgress,
    modelBase?: string,
): Promise<AuxiliaryResult> {
    if (!/^transcription-[a-f0-9-]{36}$/.test(id) || id === source.directory)
        throw Error('Invalid piano output directory');
    const start = performance.now(),
        directory = await jobDirectory(id),
        pcm = await openPcm(source, signal);
    const sourceMs = performance.now() - start,
        frames = Math.round(source.descriptor.durationSeconds * FT_RATE);
    const stem = {
        role: 'piano' as const,
        frames,
        sampleRate: FT_RATE,
        left: 'piano-left.f32',
        right: 'piano-right.f32',
        wav: 'piano.wav',
    };
    const prepared = await prepareModelInput(pcm, frames, directory, signal, progress);
    const writers: FileSystemWritableFileStream[] = [],
        summary = new StemSummary(frames),
        at = performance.now();
    let persistMs = 0;
    try {
        for (const name of [stem.left, stem.right, stem.wav])
            writers.push(await (await directory.getFileHandle(name, { create: true })).createWritable());
        await writers[2]!.write(wavHeader(frames));
        const { modelMs } = await separatePiano(
            ort,
            prepared.reader,
            signal,
            progress,
            async ([left, right]) => {
                const since = performance.now();
                summary.append(left, right);
                await writers[0]!.write(left);
                await writers[1]!.write(right);
                await writers[2]!.write(interleave(left, right));
                persistMs += performance.now() - since;
            },
            modelBase,
        );
        checkCancelled(signal);
        const stats = summary.finish();
        for (const writer of writers) await writer.close();
        return {
            directory: id,
            source,
            stems: [{ ...stem, ...stats }],
            provenance: auxiliaryProvenance({ piano: 'spleeter-5stems-wasm' }),
            timings: {
                sourceMs,
                runtimeMs: 0,
                modelMs,
                inputMs: at - start - sourceMs,
                inferenceMs: performance.now() - at - persistMs - modelMs,
                persistMs,
                totalMs: performance.now() - start,
            },
        };
    } catch (error) {
        await Promise.allSettled(writers.map(w => w.abort()));
        await Promise.allSettled([stem.left, stem.right, stem.wav].map(name => directory.removeEntry(name)));
        throw error;
    } finally {
        await prepared.cleanup();
    }
}
