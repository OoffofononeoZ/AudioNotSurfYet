import { interleave, StemSummary, wavHeader } from '../processing/dsp';
import { prepareModelInput } from '../processing/modelInput';
import { FT_RATE, checkCancelled } from '../processing/modelManifest';
import { openPcm, jobDirectory, type StagedPcm } from '../processing/storage';
import type { OrtModule } from '../processing/runtime';
import { auxiliaryProvenance, type AuxiliaryResult } from './auxiliarySeparation';
import type { TranscriptionProgress } from './modelSession';
import { separateSpleeter } from './pianoSeparation';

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
    const { stems, timings } = await writeSpleeterStems(
        ort,
        source,
        id,
        signal,
        progress,
        ['piano'] as const,
        modelBase,
    );
    return {
        directory: id,
        source,
        stems,
        timings,
        provenance: auxiliaryProvenance({ piano: 'spleeter-5stems-wasm' }),
    };
}
export async function writeSpleeterStems<R extends string>(
    ort: OrtModule,
    source: StagedPcm,
    id: string,
    signal: AbortSignal,
    progress: TranscriptionProgress,
    roles: readonly R[],
    modelBase?: string,
) {
    const start = performance.now(),
        directory = await jobDirectory(id),
        pcm = await openPcm(source, signal);
    const sourceMs = performance.now() - start,
        frames = Math.round(source.descriptor.durationSeconds * FT_RATE);
    const tracks = roles.map(role => ({
        stem: {
            role,
            frames,
            sampleRate: FT_RATE,
            left: role + '-left.f32',
            right: role + '-right.f32',
            wav: role + '.wav',
        },
        writers: [] as FileSystemWritableFileStream[],
        summary: new StemSummary(frames),
    }));
    const prepared = await prepareModelInput(pcm, frames, directory, signal, progress);
    const at = performance.now();
    let persistMs = 0;
    try {
        for (const { stem, writers } of tracks) {
            for (const name of [stem.left, stem.right, stem.wav])
                writers.push(await (await directory.getFileHandle(name, { create: true })).createWritable());
            await writers[2]!.write(wavHeader(frames));
        }
        const { modelMs } = await separateSpleeter(
            ort,
            prepared.reader,
            signal,
            progress,
            roles,
            async (role, [left, right]) => {
                const since = performance.now(),
                    { summary, writers } = tracks.find(track => track.stem.role === role)!;
                summary.append(left, right);
                await writers[0]!.write(left);
                await writers[1]!.write(right);
                await writers[2]!.write(interleave(left, right));
                persistMs += performance.now() - since;
            },
            modelBase,
        );
        checkCancelled(signal);
        for (const { writers } of tracks) for (const writer of writers) await writer.close();
        return {
            stems: tracks.map(({ stem, summary }) => ({ ...stem, ...summary.finish() })),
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
        await Promise.allSettled(tracks.flatMap(t => t.writers.map(w => w.abort())));
        await Promise.allSettled(
            tracks.flatMap(({ stem }) => [stem.left, stem.right, stem.wav].map(name => directory.removeEntry(name))),
        );
        throw error;
    } finally {
        await prepared.cleanup();
    }
}
