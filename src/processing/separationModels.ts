import { FT_CONFIG, FT_CONFIG_HASH, FT_MODELS, FT_ROLES } from './modelManifest';
import { hashBytes } from './sha256';
import weights from '../transcription/piano-artifacts.json';
import { transcriptionModel } from '../transcription/modelManifest';
export type SeparationModel = 'ft' | 'spleeter' | '6s';
export type SeparationRole = (typeof FT_ROLES)[number] | 'guitar' | 'piano';
export const SIX_ROLES = [...FT_ROLES, 'guitar', 'piano'] as const;
export const FIVE_ROLES = [...FT_ROLES, 'piano'] as const;
const six = transcriptionModel('htdemucs-6s');
export const models = {
    ft: { label: 'HT-Demucs FT · 4 轨', roles: FT_ROLES, assets: FT_MODELS, backend: 'webgpu' },
    spleeter: { label: 'Spleeter · 5 轨', roles: FIVE_ROLES, assets: weights.separation, backend: 'wasm' },
    '6s': { label: 'HT-Demucs 6s · 6 轨', roles: SIX_ROLES, assets: [six], backend: 'webgpu' },
} as const;
export function separationConfig(model: SeparationModel) {
    if (model === 'ft') return FT_CONFIG;
    return {
        version: model === '6s' ? 'htdemucs-6s-all-v1' : 'spleeter-5stems-all-v1',
        sampleRate: 44100,
        resampler: FT_CONFIG.resampler,
        sourceHash: FT_CONFIG.sourceHash,
    };
}
export function configHash(model: SeparationModel) {
    return model === 'ft'
        ? FT_CONFIG_HASH
        : hashBytes(new TextEncoder().encode(JSON.stringify(separationConfig(model))));
}
export function modelRows(model: SeparationModel) {
    if (model === 'ft') return FT_MODELS.map(({ role, row, revision, sha256 }) => ({ role, row, revision, sha256 }));
    if (model === '6s')
        return SIX_ROLES.map((role, row) => ({ role, row, revision: six.revision, sha256: six.sha256 }));
    return weights.separation.map(({ stem, file, sha256 }, row) => ({ role: stem, row, revision: file, sha256 }));
}
