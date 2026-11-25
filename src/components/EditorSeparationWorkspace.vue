<template>
    <section
        class="stem-workspace"
        data-testid="editor-separation"
        :data-state="state.status"
        :data-active="active"
        aria-label="音频分离">
        <div class="stem-intro">
            <div class="intro-copy">
                <span class="section-kicker"><span class="local-dot" /> SOURCE SEPARATION</span>
                <h2>音频分离</h2>
                <div class="intro-actions">
                    <label
                        >分离模型
                        <select
                            aria-label="分离模型"
                            :value="model"
                            :disabled="busy || switching"
                            @change="selectModel">
                            <option v-for="(entry, id) in models" :key="id" :value="id">{{ entry.label }}</option>
                        </select></label
                    >
                    <button
                        v-if="!busy"
                        class="separate-button"
                        type="button"
                        data-testid="editor-separate-start"
                        :disabled="!state.trackId || switching"
                        @click="service.start()">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 3v18M5 7v10M19 7v10M2 10v4M22 10v4" />
                        </svg>
                        {{ state.result ? '重新分离' : '开始分离' }}<span aria-hidden="true">↗</span>
                    </button>
                    <button
                        v-else
                        class="cancel-button"
                        type="button"
                        data-testid="editor-separate-cancel"
                        :disabled="['cancelling', 'clearing'].includes(state.status)"
                        @click="service.cancel()">
                        {{
                            state.status === 'cancelling'
                                ? '正在取消…'
                                : state.status === 'clearing'
                                  ? '正在清理…'
                                  : '取消任务'
                        }}
                    </button>
                    <span class="download-hint" data-testid="editor-model-download-size">
                        {{
                            model === 'spleeter'
                                ? '五个权重随应用内置，按需加载'
                                : state.storage
                                  ? state.storage.missingModelBytes
                                      ? `待下载模型 ${formatBytes(state.storage.missingModelBytes)}`
                                      : model === 'ft'
                                        ? '四个模型已缓存 · 校验后复用'
                                        : '模型已缓存 · 校验后复用'
                                  : '正在检查本地缓存…'
                        }}
                    </span>
                </div>
                <span class="intro-footnote">处理可能需要较长时间，可切回标记编辑继续工作。</span>
            </div>
            <div v-if="model === 'ft'" class="separation-art" aria-hidden="true">
                <div class="source-orb">
                    <svg viewBox="0 0 40 40"><path d="M8 18v4m6-10v16m6-21v26m6-19v12m6-9v6" /></svg><span>MIX</span>
                </div>
                <div
                    v-for="role in roles"
                    :key="role"
                    class="art-stem"
                    :class="`art-${role}`"
                    :style="{ '--stem-color': STEM_PRESENTATION[role].color }">
                    <span>{{ STEM_PRESENTATION[role].short }}</span
                    >{{ role }}
                </div>
                <svg class="art-connections" viewBox="0 0 340 190">
                    <path
                        d="M120 95H160Q180 95 180 40H228M160 95Q180 95 180 77H228M160 95Q180 95 180 114H228M160 95Q180 95 180 151H228" />
                </svg>
            </div>
        </div>

        <div
            v-if="busy && state.status !== 'clearing'"
            class="processing-panel"
            data-testid="editor-separation-progress"
            aria-live="polite">
            <div class="processing-heading">
                <span class="activity-ring" /><strong>{{ phaseLabel }}</strong
                ><span v-if="currentRole && state.status === 'running'" class="role-pill">{{ currentRole }}</span
                ><span class="processing-time">{{ clockTime((state.progress?.elapsedMs ?? 0) / 1000) }}</span>
            </div>
            <div
                class="phase-progress"
                role="progressbar"
                :aria-label="phaseLabel"
                :aria-valuemin="0"
                :aria-valuemax="100"
                :aria-valuenow="determinate ? Math.round(phaseRatio * 100) : undefined">
                <span
                    :class="{ indeterminate: !determinate }"
                    :style="determinate ? { width: `${phaseRatio * 100}%` } : {}" />
            </div>
            <div class="processing-detail">
                <span>{{ progressDetail }}</span
                ><span
                    >下载 {{ clockTime((state.progress?.downloadElapsedMs ?? 0) / 1000) }} · 处理
                    {{ clockTime((state.progress?.processingElapsedMs ?? 0) / 1000) }}</span
                >
            </div>
            <div v-if="model === 'ft'" class="model-steps">
                <span
                    v-for="(role, index) in roles"
                    :key="role"
                    :class="{
                        current: role === currentRole,
                        complete: index < activeRoleIndex || state.progress?.phase === 'result-verify',
                    }"
                    :style="{ '--stem-color': STEM_PRESENTATION[role].color }"
                    ><span class="step-dot" />{{ role }}</span
                >
            </div>
        </div>

        <div
            v-if="state.message"
            class="stem-message"
            :class="{ 'is-error': state.status === 'error' }"
            :role="state.status === 'error' ? 'alert' : 'status'"
            data-testid="editor-separation-message">
            <span>{{ state.message }}</span
            ><button type="button" @click="storageOpen = true">查看缓存</button>
        </div>

        <div :inert="switching" class="results-heading">
            <div>
                <span class="section-kicker">STEMS / {{ state.result ? '0' + roles.length : '00' }}</span>
                <h3>{{ state.result ? models[model].label + '分离结果' : '输出音轨' }}</h3>
            </div>
            <div class="results-tools">
                <span v-if="state.result" class="result-badge" data-testid="editor-separation-saved">{{
                    state.restored ? '已恢复本地结果' : '已保存到本地'
                }}</span
                ><button
                    type="button"
                    class="storage-toggle"
                    data-testid="editor-separation-storage-toggle"
                    :aria-expanded="storageOpen"
                    @click="storageOpen = !storageOpen">
                    缓存设置 <span aria-hidden="true">{{ storageOpen ? '−' : '+' }}</span>
                </button>
            </div>
        </div>

        <div v-if="state.result" :inert="switching" class="stem-results" data-testid="editor-stem-results">
            <div
                class="audition-bar"
                role="group"
                aria-label="分轨试听"
                :data-source="playback.audition?.kind ?? 'original'">
                <button
                    type="button"
                    class="audition-play"
                    data-testid="editor-stem-play"
                    :disabled="state.status === 'clearing'"
                    @click="service.toggleAudition()">
                    {{
                        state.auditionPreparing
                            ? '取消试听准备'
                            : ftSelected && ['playing', 'buffering'].includes(playback.state)
                              ? '暂停分轨'
                              : '播放未静音分轨'
                    }}
                </button>
                <button
                    type="button"
                    data-testid="editor-audition-original"
                    :disabled="playback.audition?.kind === 'original' && !state.auditionPreparing"
                    @click="service.returnToOriginal()">
                    返回原曲
                </button>
                <span role="status" data-testid="editor-audition-source"
                    >{{ playback.audition?.label ?? '原曲'
                    }}<template v-if="playback.state === 'buffering'"> · 等待音频数据</template
                    ><template v-else-if="state.auditionPreparing"> · 准备分轨</template></span
                >
            </div>
            <p
                v-if="state.auditionMessage || playback.error?.code === 'audition-read'"
                class="audition-error"
                role="alert"
                data-testid="editor-audition-error">
                {{ state.auditionMessage || playback.error?.message }}，可重试试听或返回原曲。
            </p>
            <div class="shared-time-labels">
                <span>0:00</span><span>{{ clockTime(duration / 2) }}</span
                ><span>{{ clockTime(duration) }}</span>
            </div>
            <article
                v-for="(stem, index) in state.result.stems"
                :key="`${state.result.source.directory}-${stem.role}`"
                class="stem-track"
                :style="{ '--stem-color': STEM_PRESENTATION[stem.role].color, '--entry-delay': `${index * 55}ms` }"
                :data-testid="`editor-stem-${stem.role}`">
                <div class="stem-identity">
                    <span class="stem-number">0{{ index + 1 }}</span>
                    <div class="stem-name">
                        <strong>{{ stem.role }}</strong
                        ><span>{{ STEM_PRESENTATION[stem.role].label }}</span>
                    </div>
                </div>
                <div
                    class="stem-visual"
                    role="slider"
                    tabindex="0"
                    :aria-label="`${STEM_PRESENTATION[stem.role].label}概览，跳转当前试听`"
                    :aria-valuemin="0"
                    :aria-valuemax="duration"
                    :aria-valuenow="Math.min(duration, playback.currentTimeSeconds)"
                    :aria-valuetext="clockTime(playback.currentTimeSeconds)"
                    @click="seekFromPointer"
                    @keydown="seekFromKeyboard">
                    <svg class="stem-waveform" viewBox="0 0 800 80" preserveAspectRatio="none" aria-hidden="true">
                        <path v-for="x in [0, 200, 400, 600, 800]" :key="x" :d="`M${x} 0V80`" class="wave-grid" />
                        <path d="M0 40H800" class="wave-zero" />
                        <path :d="plots[stem.role]?.waveform" class="wave-fill" />
                    </svg>
                    <svg class="stem-energy" viewBox="0 0 800 24" preserveAspectRatio="none" aria-hidden="true">
                        <path :d="plots[stem.role]?.energy" />
                    </svg>
                    <span class="stem-cursor" :style="{ left: `${cursorRatio * 100}%` }" aria-hidden="true" />
                </div>
                <div class="stem-export">
                    <span>{{ liveEnergy(stem) }} dBFS</span
                    ><button
                        type="button"
                        class="stem-mute"
                        :class="{ 'is-muted': state.mutedRoles.includes(stem.role) }"
                        :aria-label="`${state.mutedRoles.includes(stem.role) ? '取消静音' : '静音'}${STEM_PRESENTATION[stem.role].label}`"
                        :aria-pressed="state.mutedRoles.includes(stem.role)"
                        :data-testid="`editor-mute-${stem.role}`"
                        :disabled="state.status === 'clearing'"
                        @click="service.toggleMuted(stem.role)">
                        {{ state.mutedRoles.includes(stem.role) ? '已静音' : '静音' }}</button
                    ><PlatformDownload
                        :href="state.urls[stem.role]"
                        :name="exportName(stem.role)"
                        purpose="wav"
                        :disabled="state.status === 'clearing'"
                        :load="signal => service.readStemFile(stem.role, state.result!.source.directory, signal)"
                        :aria-label="`导出${STEM_PRESENTATION[stem.role].label} WAV`"
                        :data-testid="`editor-export-${stem.role}`"
                        ><svg viewBox="0 0 20 20" aria-hidden="true">
                            <path d="M10 2v10m-4-4 4 4 4-4M3 12v5h14v-5" /></svg
                        >WAV</PlatformDownload
                    >
                </div>
            </article>
            <div class="result-footnote">
                <span>点击波形跳转当前试听 · 下方曲线为 30 Hz 能量</span><span>44.1 kHz · Stereo · Float32 WAV</span>
            </div>
        </div>
        <div v-else class="stem-preview">
            <div
                v-for="(role, index) in roles"
                :key="role"
                class="preview-row"
                :style="{ '--stem-color': STEM_PRESENTATION[role].color }">
                <span class="stem-number">0{{ index + 1 }}</span
                ><strong>{{ role }}</strong
                ><span>{{ STEM_PRESENTATION[role].label }}</span>
                <div class="preview-line" />
                <span class="preview-state">等待分离</span>
            </div>
        </div>

        <Transition name="storage-reveal">
            <section
                v-if="storageOpen"
                :inert="switching"
                class="storage-panel"
                data-testid="editor-separation-storage"
                aria-label="分离缓存设置">
                <div class="storage-summary">
                    <div>
                        <span class="section-kicker">LOCAL STORAGE</span>
                        <h3>你的设备，你的音频</h3>
                        <p>仅清理分离缓存，工程标记保留。缓存不会自动驱逐。</p>
                    </div>
                    <div class="storage-numbers">
                        <strong
                            >{{ formatBytes(state.storage?.usage ?? 0)
                            }}<small>
                                /
                                {{
                                    formatBytes(Math.min(state.cacheLimit, state.storage?.quota ?? state.cacheLimit))
                                }}</small
                            ></strong
                        ><span
                            >浏览器报告的站点占用 · 模型 {{ state.storage?.modelCount ?? 0 }}/{{
                                models[model].assets.length
                            }}
                            · 结果 {{ state.storage?.resultCount ?? 0
                            }}<template v-if="state.storage?.orphanCount">
                                · 残留 {{ state.storage.orphanCount }}</template
                            ></span
                        >
                    </div>
                </div>
                <div class="storage-controls">
                    <label
                        >缓存上限
                        <input
                            v-model.number="cacheGiB"
                            type="number"
                            min="1"
                            max="100"
                            step="0.5"
                            :disabled="busy"
                            aria-label="分离缓存上限GiB" />
                        GiB</label
                    ><button type="button" :disabled="busy" @click="saveLimit">保存上限</button
                    ><span class="storage-spacer" /><button
                        type="button"
                        data-testid="editor-clear-stem-results"
                        :disabled="busy || !state.storage"
                        @click="pendingClear = 'results'">
                        清理分离结果</button
                    ><button
                        type="button"
                        data-testid="editor-clear-stem-models"
                        :disabled="busy || !state.storage"
                        @click="pendingClear = 'models'">
                        清理模型缓存
                    </button>
                </div>
                <p v-if="settingsMessage" role="status" class="settings-message">{{ settingsMessage }}</p>
                <div v-if="pendingClear" class="clear-confirm" role="group" aria-label="确认清理">
                    <span>{{
                        pendingClear === 'results'
                            ? '删除所有歌曲的 ' + models[model].label + ' 分离结果及残留文件？'
                            : '清除 ' +
                              models[model].label +
                              ' 的缓存权重？分离和使用这些权重的自动标记下次需要重新加载。'
                    }}</span
                    ><button
                        type="button"
                        :disabled="busy"
                        data-testid="editor-confirm-stem-clear"
                        @click="confirmClear">
                        确认清理</button
                    ><button type="button" @click="pendingClear = null">取消</button>
                </div>
            </section>
        </Transition>
    </section>
</template>

<script setup lang="ts">
import PlatformDownload from './platform/PlatformDownload.vue';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { PlaybackSnapshot } from '../types/audio';
import type { StemArtifact } from '../processing/kernel';
import { models, type SeparationModel, type SeparationRole } from '../processing/separationModels';
import { useEditorSeparationService } from '../processing/editorSeparationService';
import {
    STEM_PRESENTATION,
    PHASE_LABELS,
    clockTime,
    formatBytes,
    stemPaths,
    currentModelRole,
} from '../processing/presentation';
const props = defineProps<{ trackId: string; trackName: string; playback: PlaybackSnapshot; active: boolean }>();
const emit = defineEmits<{ seek: [seconds: number] }>();
const rootService = useEditorSeparationService(),
    service = shallowRef(rootService.workspaceService);
const state = shallowRef(service.value.getSnapshot()),
    model = computed(() => service.value.model),
    roles = computed<readonly SeparationRole[]>(() => models[model.value].roles),
    switching = ref(false);
let unsubscribe = () => {},
    mounted = true;
function observe() {
    unsubscribe();
    service.value = rootService.workspaceService;
    unsubscribe = service.value.subscribe(snapshot => {
        state.value = snapshot;
    });
}
observe();
async function selectModel(event: Event) {
    if (switching.value) return;
    switching.value = true;
    try {
        await rootService.selectModel((event.target as HTMLSelectElement).value as SeparationModel, () => {
            if (mounted) observe();
        });
    } finally {
        if (mounted) {
            observe();
            switching.value = false;
            pendingClear.value = null;
        }
    }
}
const storageOpen = ref(false),
    pendingClear = ref<'results' | 'models' | null>(null),
    cacheGiB = ref(state.value.cacheLimit / 1024 ** 3),
    settingsMessage = ref('');
const busy = computed(() => ['restoring', 'running', 'cancelling', 'clearing'].includes(state.value.status));
const phaseLabel = computed(() =>
    state.value.status === 'restoring'
        ? '检查本地分离结果'
        : state.value.status === 'cancelling'
          ? '取消并清理本次任务'
          : model.value === 'spleeter' && state.value.progress?.phase === 'model-download'
            ? '读取内置权重'
            : (PHASE_LABELS[state.value.progress?.phase ?? ''] ?? '准备开始分离'),
);
const determinate = computed(
    () =>
        state.value.status === 'running' &&
        !!state.value.progress?.totalUnits &&
        !['model-load'].includes(state.value.progress.phase),
);
const phaseRatio = computed(() =>
    Math.min(1, Math.max(0, (state.value.progress?.completedUnits ?? 0) / (state.value.progress?.totalUnits ?? 1))),
);
const currentRole = computed(() =>
    model.value === 'ft' ? currentModelRole(state.value.progress?.phase, state.value.role) : null,
);
const activeRoleIndex = computed(() => (currentRole.value ? roles.value.indexOf(currentRole.value) : -1));
const progressDetail = computed(() => {
    const p = state.value.progress;
    if (!p || !determinate.value) return '完成当前阶段后继续更新';
    return p.phase === 'model-download' || p.phase === 'model-verify'
        ? `${formatBytes(p.completedUnits)} / ${formatBytes(p.totalUnits!)}`
        : `本阶段 ${Math.round(phaseRatio.value * 100)}%`;
});
const duration = computed(
    () => state.value.result?.source.descriptor.durationSeconds ?? props.playback.durationSeconds,
);
const cursorRatio = computed(() => Math.min(1, Math.max(0, props.playback.currentTimeSeconds / (duration.value || 1))));
const ftSelected = computed(
    () =>
        props.playback.audition?.kind === (model.value === 'ft' ? 'ft' : 'separation') &&
        props.playback.audition.resultId === state.value.result?.source.directory,
);
const plots = computed(
    () =>
        Object.fromEntries(state.value.result?.stems.map(stem => [stem.role, stemPaths(stem)]) ?? []) as Partial<
            Record<SeparationRole, ReturnType<typeof stemPaths>>
        >,
);
function liveEnergy(stem: StemArtifact): string {
    const index = Math.min(stem.energy.length - 1, Math.max(0, Math.floor(props.playback.currentTimeSeconds * 30)));
    return ((stem.energy[index] ?? 0) * stem.energyScale + stem.energyOffset).toFixed(1);
}
function exportName(role: SeparationRole): string {
    return `${
        props.trackName
            .replace(/\.[^.]+$/, '')
            .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
            .slice(0, 100) || 'audio'
    }-${model.value}-${role}.wav`;
}
function seekFromPointer(event: MouseEvent): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    emit(
        'seek',
        Math.min(duration.value, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * duration.value)),
    );
}
function seekFromKeyboard(event: KeyboardEvent): void {
    let value = props.playback.currentTimeSeconds;
    const step = event.shiftKey ? 10 : 1;
    if (event.key === 'ArrowRight') value += step;
    else if (event.key === 'ArrowLeft') value -= step;
    else if (event.key === 'Home') value = 0;
    else if (event.key === 'End') value = duration.value;
    else return;
    event.preventDefault();
    emit('seek', Math.min(duration.value, Math.max(0, value)));
}
function saveLimit(): void {
    try {
        service.value.setCacheLimit(cacheGiB.value * 1024 ** 3);
        settingsMessage.value = '缓存上限已保存，实际可用空间仍受浏览器限制。';
    } catch (error) {
        settingsMessage.value = error instanceof Error ? error.message : '无法保存上限。';
    }
}
function confirmClear(): void {
    const kind = pendingClear.value;
    pendingClear.value = null;
    if (kind) void service.value.clear(kind);
}
watch(
    () => props.trackId,
    id => {
        const binding = rootService.restoreWorkspace(id);
        observe();
        void binding.then(() => {
            if (mounted && props.trackId === id) observe();
        });
    },
    { immediate: true },
);
onBeforeUnmount(() => {
    mounted = false;
    unsubscribe();
    if (rootService.getSnapshot().trackId === props.trackId) void rootService.bind(null);
});
</script>

<style scoped>
.audition-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin: 0 0 18px;
}
.audition-bar button,
.stem-mute {
    border: 1px solid #34493b;
    border-radius: 5px;
    background: #112218;
    color: #c1d1c7;
    padding: 7px 10px;
    font-size: 11px;
}
.audition-bar .audition-play {
    background: #b6e8cc;
    color: #13281d;
    border-color: #b6e8cc;
}
.audition-bar > span {
    font-size: 11px;
    color: #9eb3a5;
    margin-left: auto;
}
.audition-error {
    font-size: 12px;
    color: #edc1a2;
    line-height: 1.7;
    margin: 0 0 14px;
}
.stem-mute {
    padding: 5px 10px;
    font-size: 10px;
}
.stem-mute.is-muted {
    color: #edc1a2;
    border-color: #795440;
    background: #251b13;
}
@media (max-width: 540px) {
    .audition-bar > span {
        margin-left: 0;
        flex-basis: 100%;
    }
    .stem-mute {
        padding: 5px 7px;
    }
}
.stem-workspace {
    --stem-line: rgba(155, 184, 170, 0.12);
    --stem-muted: #879b91;
    color: #e4eee8;
    padding-top: 22px;
}
.stem-intro {
    position: relative;
    overflow: hidden;
    display: flex;
    justify-content: space-between;
    gap: 24px;
    padding: 30px 34px;
    border: 1px solid var(--stem-line);
    border-radius: 14px;
    background: radial-gradient(ellipse at 80% 5%, rgba(113, 197, 151, 0.07), transparent 65%), #0a1510;
}
.section-kicker {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 10px;
    letter-spacing: 0.18em;
    color: var(--stem-muted);
    font-weight: 600;
}
.local-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #8edbb4;
    box-shadow: 0 0 10px #8edbb444;
}
.intro-copy {
    position: relative;
    z-index: 1;
}
.intro-copy h2 {
    font-size: clamp(23px, 2.2vw, 32px);
    font-weight: 500;
    letter-spacing: -0.04em;
    margin: 14px 0 10px;
    line-height: 1.3;
}
.intro-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 15px;
    margin-top: 24px;
}
button,
a {
    transition:
        background 0.18s,
        color 0.18s,
        border-color 0.18s,
        transform 0.18s;
}
button {
    font: inherit;
    cursor: pointer;
}
button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}
.separate-button,
.cancel-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 40px;
    padding: 0 17px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 600;
}
.separate-button {
    background: #b6e8cc;
    color: #13281d;
    border: 1px solid #b6e8cc;
    box-shadow: 0 3px 16px #8edbb410;
}
.separate-button:hover:not(:disabled) {
    background: #d0f0dd;
    transform: translateY(-1px);
}
.separate-button svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
}
.separate-button > span {
    margin-left: 6px;
    font-size: 16px;
}
.cancel-button {
    background: #14231c;
    color: #d5e3da;
    border: 1px solid #34483b;
}
.download-hint {
    font-size: 11px;
    color: #91a69a;
}
.intro-footnote {
    display: block;
    font-size: 10px;
    color: #718a7b;
    margin-top: 13px;
}
.separation-art {
    flex: 0 0 340px;
    position: relative;
    height: 190px;
    align-self: center;
}
.source-orb {
    position: absolute;
    left: 47px;
    top: 61px;
    width: 72px;
    height: 72px;
    border-radius: 50%;
    border: 1px solid #577663;
    background: radial-gradient(circle, #213f2c, #102319);
    box-shadow:
        0 0 0 14px #a7deb607,
        0 0 0 30px #a7deb603;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 1;
}
.source-orb svg {
    height: 31px;
    width: 31px;
    fill: none;
    stroke: #b7e9ce;
    stroke-width: 1.5;
    stroke-linecap: round;
}
.source-orb > span {
    font-size: 8px;
    letter-spacing: 0.16em;
    color: #90b69d;
}
.art-stem {
    position: absolute;
    left: 229px;
    display: flex;
    align-items: center;
    gap: 9px;
    color: #c0ccc4;
    font-size: 10px;
    z-index: 1;
}
.art-stem > span {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 5px;
    border: 1px solid color-mix(in srgb, var(--stem-color) 30%, transparent);
    color: var(--stem-color);
    background: color-mix(in srgb, var(--stem-color) 6%, #0a1510);
    font:
        9px ui-monospace,
        monospace;
}
.art-drums {
    top: 28px;
}
.art-bass {
    top: 65px;
}
.art-other {
    top: 102px;
}
.art-vocals {
    top: 139px;
}
.art-connections {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    fill: none;
    stroke: #42624e;
    stroke-width: 1;
    opacity: 0.7;
}
.processing-panel {
    margin-top: 12px;
    border: 1px solid #2f4b3c;
    background: #0d1b13;
    padding: 18px 22px;
    border-radius: 10px;
}
.processing-heading {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
}
.activity-ring {
    width: 12px;
    height: 12px;
    border: 1px solid #355a43;
    border-top-color: #9fdfb7;
    border-radius: 50%;
    animation: rotate 1.1s linear infinite;
}
.processing-heading strong {
    font-weight: 500;
}
.role-pill {
    font:
        10px ui-monospace,
        monospace;
    color: #a8c4b3;
    border: 1px solid #34513e;
    padding: 2px 7px;
    border-radius: 4px;
}
.processing-time {
    margin-left: auto;
    color: #b6c5bd;
    font:
        12px ui-monospace,
        monospace;
}
.phase-progress {
    height: 3px;
    background: #20342a;
    border-radius: 2px;
    overflow: hidden;
    margin-top: 16px;
}
.phase-progress > span {
    display: block;
    height: 100%;
    background: #aadfbd;
    transition: width 0.25s;
}
.phase-progress > .indeterminate {
    width: 25%;
    animation: scan 1.7s ease-in-out infinite;
}
.processing-detail {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 9px;
    color: #8ba191;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
}
.model-steps {
    display: flex;
    gap: 30px;
    margin-top: 15px;
    font:
        10px ui-monospace,
        monospace;
    color: #687e70;
}
.model-steps > span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}
.step-dot {
    height: 5px;
    width: 5px;
    border: 1px solid currentColor;
    border-radius: 50%;
}
.model-steps > .current,
.model-steps > .complete {
    color: var(--stem-color);
}
.model-steps > .complete > .step-dot {
    background: currentColor;
}
.stem-message {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    background: #12271b;
    border: 1px solid #365843;
    border-radius: 7px;
    padding: 12px 16px;
    font-size: 12px;
    margin-top: 12px;
    line-height: 1.7;
}
.stem-message.is-error {
    background: #281c17;
    border-color: #684b39;
    color: #edc1a2;
}
.stem-message button {
    color: inherit;
    background: transparent;
    border: 0;
    white-space: nowrap;
    font-size: 11px;
    text-decoration: underline;
    text-underline-offset: 3px;
}
.results-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 28px 2px 16px;
}
.results-heading h3 {
    font-size: 16px;
    font-weight: 500;
    margin: 5px 0 0;
    letter-spacing: -0.02em;
}
.results-tools {
    display: flex;
    align-items: center;
    gap: 15px;
}
.result-badge {
    font-size: 10px;
    color: #9bc4aa;
    white-space: nowrap;
}
.result-badge:before {
    content: '';
    display: inline-block;
    height: 4px;
    width: 4px;
    border-radius: 50%;
    background: #9bc4aa;
    margin-right: 6px;
}
.storage-toggle {
    border: 0;
    background: transparent;
    color: #96aa9e;
    font-size: 11px;
    padding: 8px 0 8px 8px;
}
.storage-toggle > span {
    margin-left: 8px;
}
.shared-time-labels {
    display: flex;
    justify-content: space-between;
    margin: 0 114px 7px 158px;
    font:
        9px ui-monospace,
        monospace;
    color: #728779;
}
.stem-track {
    display: grid;
    grid-template-columns: 140px minmax(0, 1fr) 96px;
    gap: 18px;
    align-items: center;
    border: 1px solid var(--stem-line);
    border-radius: 9px;
    background: #0b1610;
    padding: 14px 18px;
    margin-bottom: 8px;
    position: relative;
    overflow: hidden;
}
.stem-track:before {
    content: '';
    position: absolute;
    left: 0;
    top: 20%;
    bottom: 20%;
    width: 2px;
    background: var(--stem-color);
    opacity: 0.6;
}
.stem-identity {
    display: flex;
    align-items: center;
    gap: 15px;
}
.stem-number {
    font:
        9px ui-monospace,
        monospace;
    color: #587362;
}
.stem-name {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.stem-name strong {
    font-size: 14px;
    font-weight: 500;
    color: var(--stem-color);
    letter-spacing: -0.02em;
}
.stem-name > span {
    font-size: 10px;
    color: #8b9f92;
}
.stem-visual {
    position: relative;
    height: 88px;
    cursor: crosshair;
    overflow: hidden;
    border-radius: 3px;
}
.stem-visual:focus-visible {
    outline: 1px solid var(--stem-color);
    outline-offset: 4px;
}
.stem-waveform {
    width: 100%;
    height: 64px;
    display: block;
}
.wave-grid {
    stroke: #a2c3ae10;
    stroke-width: 1;
}
.wave-zero {
    stroke: #a2c3ae18;
    stroke-width: 1;
}
.wave-fill {
    fill: var(--stem-color);
    opacity: 0.72;
}
.stem-energy {
    width: 100%;
    height: 18px;
    display: block;
    margin-top: 6px;
    opacity: 0.27;
    fill: var(--stem-color);
}
.stem-cursor {
    position: absolute;
    width: 1px;
    top: 0;
    bottom: 0;
    background: #def0e5;
    opacity: 0.8;
    pointer-events: none;
}
.stem-cursor:before {
    content: '';
    position: absolute;
    left: -2px;
    top: 0;
    width: 5px;
    height: 3px;
    background: #def0e5;
}
.stem-export {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
}
.stem-export > span {
    font:
        9px ui-monospace,
        monospace;
    color: #7e9386;
}
.stem-export a {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px 10px;
    border: 1px solid #34493b;
    border-radius: 5px;
    color: #c1d1c7;
    font:
        10px ui-monospace,
        monospace;
    text-decoration: none;
}
.stem-export a:hover {
    border-color: var(--stem-color);
    color: var(--stem-color);
    background: #13231a;
}
.stem-export svg {
    height: 14px;
    width: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.2;
}
.result-footnote {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin: 13px 2px;
    color: #768d7e;
    font-size: 10px;
}
.preview-row {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 18px 20px;
    border-bottom: 1px solid var(--stem-line);
    font-size: 11px;
}
.preview-row:first-child {
    border-top: 1px solid var(--stem-line);
}
.preview-row > strong {
    color: var(--stem-color);
    font-size: 12px;
    font-weight: 500;
    width: 56px;
}
.preview-row > span:not(.stem-number) {
    color: #7c9284;
    font-size: 10px;
}
.preview-line {
    height: 1px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--stem-color) 18%, transparent), transparent);
    flex: 1;
    margin: 0 10px;
}
.preview-state {
    white-space: nowrap;
}
.storage-panel {
    margin-top: 20px;
    padding: 22px;
    border: 1px solid #314638;
    border-radius: 10px;
    background: #0c1911;
}
.storage-summary {
    display: flex;
    justify-content: space-between;
    gap: 20px;
}
.storage-summary h3 {
    font-size: 15px;
    font-weight: 500;
    margin: 7px 0;
}
.storage-summary p {
    font-size: 11px;
    color: #8a9f91;
    margin: 0;
    line-height: 1.7;
}
.storage-numbers {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 7px;
    align-items: flex-end;
}
.storage-numbers strong {
    font:
        18px ui-monospace,
        monospace;
    color: #c4d9cb;
}
.storage-numbers small {
    font-size: 11px;
    color: #718a79;
}
.storage-numbers > span {
    font-size: 10px;
    color: #829989;
}
.storage-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 20px;
    padding-top: 15px;
    border-top: 1px solid var(--stem-line);
    font-size: 11px;
    color: #a8baae;
}
.storage-controls label {
    display: flex;
    align-items: center;
    gap: 8px;
}
.storage-controls input {
    width: 58px;
    color: #d9e5dd;
    background: #16291c;
    border: 1px solid #35533f;
    border-radius: 4px;
    padding: 6px;
    font:
        11px ui-monospace,
        monospace;
}
.storage-controls button,
.clear-confirm button {
    border: 1px solid #334d3c;
    background: #112218;
    color: #bfd0c5;
    border-radius: 5px;
    padding: 7px 10px;
    font-size: 11px;
}
.storage-controls button:hover:not(:disabled) {
    background: #1c3425;
}
.storage-spacer {
    flex: 1;
}
.clear-confirm {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 15px;
    padding: 12px;
    border: 1px solid #795440;
    border-radius: 6px;
    font-size: 11px;
    color: #dabda7;
    background: #251b13;
    line-height: 1.7;
}
.clear-confirm > span {
    flex: 1;
}
.clear-confirm button:first-of-type {
    border-color: #956449;
    color: #edc1a2;
    background: #38281c;
}
.settings-message {
    color: #a8c6b1;
    font-size: 11px;
    margin-top: 10px;
}
.stem-workspace[data-active='true'] .stem-intro {
    animation: entry 0.32s ease both;
}
.stem-workspace[data-active='true'] .stem-track {
    animation: entry 0.32s ease both;
    animation-delay: var(--entry-delay);
}
.storage-reveal-enter-active,
.storage-reveal-leave-active {
    transition:
        opacity 0.2s,
        transform 0.2s;
}
.storage-reveal-enter-from,
.storage-reveal-leave-to {
    opacity: 0;
    transform: translateY(-6px);
}
button:focus-visible,
a:focus-visible {
    outline: 2px solid #a3dbbb;
    outline-offset: 3px;
}
@keyframes entry {
    from {
        opacity: 0;
        transform: translateY(7px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}
@keyframes rotate {
    to {
        transform: rotate(360deg);
    }
}
@keyframes scan {
    from {
        transform: translateX(-100%);
    }
    to {
        transform: translateX(500%);
    }
}
@media (min-width: 1600px) {
    .stem-workspace {
        max-width: 1480px;
        margin: 0 auto;
    }
    .stem-intro {
        padding: 38px 44px;
    }
    .separation-art {
        margin-right: 8%;
    }
}
@media (max-width: 850px) {
    .stem-intro {
        padding: 24px;
    }
    .separation-art {
        display: none;
    }
    .stem-track {
        grid-template-columns: 106px minmax(0, 1fr) 72px;
        gap: 12px;
        padding: 12px;
    }
    .stem-identity {
        gap: 9px;
    }
    .shared-time-labels {
        margin-left: 130px;
        margin-right: 94px;
    }
    .stem-export a {
        padding: 7px;
    }
    .storage-summary {
        flex-direction: column;
    }
    .storage-numbers {
        align-items: flex-start;
    }
    .model-steps {
        gap: 20px;
    }
}
@media (max-width: 540px) {
    .stem-workspace {
        padding-top: 14px;
    }
    .stem-intro {
        padding: 22px 18px;
        border-radius: 10px;
    }
    .intro-copy h2 {
        font-size: 24px;
    }
    .intro-actions {
        gap: 11px;
        margin-top: 20px;
    }
    .download-hint {
        font-size: 10px;
    }
    .processing-panel {
        padding: 15px;
    }
    .processing-detail {
        flex-direction: column;
        gap: 5px;
    }
    .results-tools {
        gap: 8px;
    }
    .result-badge {
        font-size: 9px;
    }
    .stem-track {
        grid-template-columns: minmax(0, 1fr) 72px;
        gap: 8px;
        padding: 12px;
    }
    .stem-identity {
        grid-column: 1;
        grid-row: 1;
    }
    .stem-name {
        flex-direction: row;
        align-items: baseline;
        gap: 8px;
    }
    .stem-export {
        grid-column: 2;
        grid-row: 1;
        gap: 5px;
    }
    .stem-export > span {
        display: none;
    }
    .stem-visual {
        grid-column: 1/-1;
        grid-row: 2;
        height: 75px;
        margin-top: 8px;
    }
    .stem-waveform {
        height: 55px;
    }
    .stem-energy {
        height: 14px;
    }
    .shared-time-labels {
        margin-left: 12px;
        margin-right: 12px;
    }
    .result-footnote {
        flex-direction: column;
        gap: 5px;
    }
    .storage-panel {
        padding: 17px;
    }
    .storage-spacer {
        display: none;
    }
    .storage-controls {
        gap: 10px;
    }
    .clear-confirm {
        flex-wrap: wrap;
    }
    .clear-confirm > span {
        flex-basis: 100%;
    }
    .preview-row {
        gap: 10px;
        padding: 16px 10px;
    }
    .preview-line {
        margin: 0;
    }
    .model-steps {
        justify-content: space-between;
        gap: 8px;
    }
}
@media (prefers-reduced-motion: reduce) {
    *,
    *:before,
    *:after {
        animation: none !important;
        transition: none !important;
    }
}
</style>
