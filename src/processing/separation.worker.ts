import { separateDemucsRows } from '../transcription/auxiliarySeparation';
import { writeSpleeterStems } from '../transcription/pianoStem';
import { initializeRuntime } from './runtime';
import { hashBytes } from './sha256';
import runtimeManifest from './runtime-manifest.json';
import { configHash, modelRows, models, separationConfig, FIVE_ROLES, SIX_ROLES } from './separationModels';
import { ORT_VERSION } from './modelManifest';
import { separate } from './kernel';
import { ProcessingError, FT_MODELS } from './modelManifest';
import { removeJob } from './storage';
import type { StagedPcm } from './storage';
import type { ProcessingJob, WorkerCommand, WorkerEvent } from './workerProtocol';
let active: { job: ProcessingJob; abort: AbortController } | null = null;
const send = (event: WorkerEvent) => postMessage(event);
self.onmessage = async (event: MessageEvent<WorkerCommand>) => {
    const command = event.data;
    if (command.type === 'cancel') {
        if (active && command.job.jobId === active.job.jobId && command.job.generation === active.job.generation)
            active.abort.abort();
        return;
    }
    if (active) {
        send({
            type: 'error',
            job: command.job,
            code: 'invalid-request',
            message: 'Worker already has an active job.',
        });
        return;
    }
    const job = command.job,
        abort = new AbortController();
    active = { job, abort };
    let phase = 'pcm-staging',
        done = 0,
        total: number | null = null,
        role: string | null = null;
    const start = performance.now();
    let phaseStart = start,
        downloadElapsed = 0;
    const report = () => {
        const now = performance.now(),
            download = downloadElapsed + (phase === 'model-download' ? now - phaseStart : 0);
        send({
            type: 'progress',
            job,
            phase,
            completedUnits: done,
            totalUnits: total,
            elapsedMs: now - start,
            downloadElapsedMs: download,
            processingElapsedMs: now - start - download,
        });
    };
    const heartbeat = setInterval(report, 500);
    try {
        if (!matches(job, command.pcm))
            throw new ProcessingError('source-identity-mismatch', 'Job and PCM identity mismatch.');
        const progress = (p: string, d: number, t: number | null) => {
            if ((job.model ?? 'ft') === 'ft' && p === 'model-load') role = FT_MODELS[d]?.role ?? null;
            if (p !== phase) {
                const now = performance.now();
                if (phase === 'model-download') downloadElapsed += now - phaseStart;
                phaseStart = now;
                phase = p;
            }
            done = d;
            total = t;
            report();
        };
        const model = job.model ?? 'ft';
        const runAlternative = async () => {
            const { stems } =
                model === '6s'
                    ? await separateDemucsRows(
                          command.pcm,
                          job.directory,
                          abort.signal,
                          progress,
                          SIX_ROLES,
                          command.modelBase,
                      )
                    : await writeSpleeterStems(
                          (await initializeRuntime(abort.signal, true)).ort,
                          command.pcm,
                          job.directory,
                          abort.signal,
                          progress,
                          FIVE_ROLES,
                          command.modelBase,
                      );
            return {
                source: command.pcm,
                model,
                config: separationConfig(model),
                stems,
                adapter: null,
                timeline: [],
                provenance: {
                    configHash: configHash(model),
                    runtimeVersion: ORT_VERSION,
                    runtimeManifestHash: hashBytes(new TextEncoder().encode(JSON.stringify(runtimeManifest))),
                    backend: models[model].backend,
                    models: modelRows(model),
                },
            };
        };
        const result =
            model === 'ft'
                ? await separate(command.pcm, abort.signal, progress, command.modelBase)
                : await runAlternative();
        if (abort.signal.aborted) throw new ProcessingError('job-cancelled', 'Cancelled.');
        send({ type: 'result', job, result });
    } catch (error) {
        const detail = error as { name?: unknown; message?: unknown };
        const diagnostic = {
            name: String(detail?.name ?? typeof error),
            message: String(detail?.message ?? error).slice(0, 1500),
            phase,
            role,
            done,
            total,
        };
        if (!abort.signal.aborted) console.error('FT failure diagnostic', JSON.stringify(diagnostic));
        const residual = await removeJob(command.pcm.directory);
        if (abort.signal.aborted) send({ type: 'cancel', job, residualArtifactIds: residual });
        else
            send({
                type: 'error',
                job,
                code:
                    error instanceof ProcessingError
                        ? error.code
                        : error instanceof DOMException && error.name === 'QuotaExceededError'
                          ? 'quota-exceeded'
                          : 'inference-failed',
                message: error instanceof ProcessingError ? error.message : 'FT processing failed.',
                residualArtifactIds: residual,
                diagnostic,
            });
    } finally {
        clearInterval(heartbeat);
        active = null;
    }
};
function matches(job: ProcessingJob, pcm: StagedPcm) {
    return job.trackId === pcm.descriptor.trackId && job.sourceHash === pcm.hash && job.directory === pcm.directory;
}
