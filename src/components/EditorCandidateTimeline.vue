<template>
    <section class="candidate-timeline" aria-label="候选时间预览">
        <div class="timeline-controls">
            <label
                >窗口
                <input
                    type="number"
                    aria-label="预览窗口秒数"
                    :value="windowSeconds"
                    :min="minimumSpan"
                    :max="duration"
                    step="any"
                    @change="changeSpan" />
                秒</label
            >
            <span>{{ Math.max(0, windowStart).toFixed(2) }} — {{ Math.min(duration, windowEnd).toFixed(2) }} 秒</span>
        </div>
        <div
            ref="viewport"
            class="timeline-scroll app-scrollbar"
            @scroll="scrollTop = viewport?.scrollTop ?? 0"
            @wheel="wheel">
            <div class="timeline-body" :style="{ height: contentHeight + 'px' }">
                <div class="row-labels">
                    <div :style="{ transform: 'translateY(' + rowOffset + 'px)' }">
                        <span v-for="row in visibleRows" :key="row.id" :title="row.label">{{ row.label }}</span>
                    </div>
                </div>
                <div
                    ref="surface"
                    class="timeline-surface"
                    role="slider"
                    tabindex="0"
                    aria-label="候选预览，跳转当前试听"
                    :aria-valuemin="0"
                    :aria-valuemax="duration"
                    :aria-valuenow="playback.currentTimeSeconds"
                    @pointerdown="down"
                    @pointermove="move"
                    @pointerup="up"
                    @pointercancel="scrub.cancel"
                    @lostpointercapture="scrub.lostCapture"
                    @keydown="seekKeyboard">
                    <canvas
                        ref="canvas"
                        :style="{ height: height + 'px', transform: 'translateY(' + rowOffset + 'px)' }"
                        aria-hidden="true" />
                    <span class="candidate-cursor" :style="{ left: MARKER_PLAYHEAD_RATIO * 100 + '%' }" />
                </div>
            </div>
        </div>
        <p>单击跳转 · 左键横拖调整播放时间 · 滚轮上下浏览轨道 · Shift + 滚轮调整窗口</p>
    </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { SoundMarker } from '../transcription/candidateReview';
import type { PlaybackSnapshot } from '../types/audio';
import { MARKER_PLAYHEAD_RATIO } from '../editor/markerTimeView';
import { useMarkerScrubbing } from '../editor/useMarkerScrubbing';
const props = defineProps<{
    markers: readonly SoundMarker[];
    duration: number;
    playback: PlaybackSnapshot;
    active: boolean;
    trackId: string;
}>();
const emit = defineEmits<{ seek: [seconds: number] }>();
const rows = computed(() => {
    const groups = new Map<string, { id: string; label: string; markers: SoundMarker[] }>();
    for (const marker of props.markers) {
        let group = groups.get(marker.groupId);
        if (!group) {
            group = { id: marker.groupId, label: marker.label, markers: [] };
            groups.set(marker.groupId, group);
        }
        group.markers.push(marker);
    }
    return [...groups.values()];
});
const rowHeight = 24,
    scrollTop = ref(0),
    viewport = ref<HTMLDivElement | null>(null);
const firstRow = computed(() => Math.min(Math.max(0, rows.value.length - 1), Math.floor(scrollTop.value / rowHeight)));
const visibleRows = computed(() => rows.value.slice(firstRow.value, firstRow.value + 13));
const rowOffset = computed(() => firstRow.value * rowHeight);
const height = computed(() => Math.max(1, visibleRows.value.length) * rowHeight);
const contentHeight = computed(() => Math.max(1, rows.value.length) * rowHeight);
const span = ref(30),
    canvas = ref<HTMLCanvasElement | null>(null),
    surface = ref<HTMLDivElement | null>(null);
const minimumSpan = computed(() => Math.min(1, props.duration));
const clampSpan = (value: number) => Math.max(minimumSpan.value, Math.min(props.duration, value));
const windowSeconds = computed(() => clampSpan(span.value));
const windowStart = computed(() => props.playback.currentTimeSeconds - MARKER_PLAYHEAD_RATIO * windowSeconds.value);
const windowEnd = computed(() => windowStart.value + windowSeconds.value);
function changeSpan(event: Event) {
    const input = event.target as HTMLInputElement;
    if (Number.isFinite(input.valueAsNumber)) span.value = clampSpan(input.valueAsNumber);
    input.value = String(windowSeconds.value);
}
function wheel(event: WheelEvent) {
    if (!event.shiftKey || event.ctrlKey || event.metaKey) return;
    const delta = event.deltaY || event.deltaX;
    if (!delta) return;
    event.preventDefault();
    if (!scrub.dragging.value)
        span.value = clampSpan(Number((windowSeconds.value * (delta < 0 ? 1 / 1.2 : 1.2)).toFixed(3)));
}
let observer: ResizeObserver | null = null,
    frame: number | null = null;
function draw(): void {
    frame = null;
    if (!props.active || !canvas.value || !surface.value) return;
    const width = surface.value.clientWidth,
        h = height.value,
        dpr = Math.min(2, window.devicePixelRatio || 1);
    const wPixels = Math.round(width * dpr),
        hPixels = Math.round(h * dpr);
    if (canvas.value.width !== wPixels) canvas.value.width = wPixels;
    if (canvas.value.height !== hPixels) canvas.value.height = hPixels;
    const ctx = canvas.value.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a1510';
    ctx.fillRect(0, 0, width, h);
    ctx.strokeStyle = '#223b2c';
    ctx.lineWidth = 1;
    for (let i = 1; i < visibleRows.value.length; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * 24);
        ctx.lineTo(width, i * 24);
        ctx.stroke();
    }
    for (let i = 0; i <= 10; i++) {
        ctx.beginPath();
        ctx.moveTo((width * i) / 10, 0);
        ctx.lineTo((width * i) / 10, h);
        ctx.stroke();
    }
    const occupied = new Set<string>();
    for (const [row, group] of visibleRows.value.entries())
        for (const marker of group.markers) {
            if (marker.endSeconds < windowStart.value || marker.startSeconds > windowEnd.value) continue;
            const x = Math.max(0, ((marker.startSeconds - windowStart.value) / windowSeconds.value) * width),
                y = row * 24 + 12,
                range = marker.eventKind === 'range';
            const key = `${row}:${Math.floor(x)}:${range}`;
            if (!range && occupied.has(key)) continue;
            occupied.add(key);
            ctx.fillStyle =
                marker.instrument === 'drums' ? '#e9bc79' : marker.instrument === 'unknown' ? '#9ca49f' : '#9cdbb4';
            if (range)
                ctx.fillRect(
                    x,
                    y - 3,
                    Math.max(
                        2,
                        Math.min(width, ((marker.endSeconds - windowStart.value) / windowSeconds.value) * width) - x,
                    ),
                    6,
                );
            else {
                ctx.beginPath();
                ctx.arc(x, y, 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
}
function schedule(): void {
    if (frame === null) frame = requestAnimationFrame(draw);
}
let press: { id: number; x: number; target: number; dragged: boolean } | null = null;
const scrub = useMarkerScrubbing({
    active: () => props.active,
    trackId: () => props.trackId,
    span: () => windowSeconds.value,
    changed(held) {
        if (!held) press = null;
    },
});
watch(
    () =>
        [
            props.playback.audition?.kind,
            props.playback.audition?.resultId,
            props.playback.audition?.roles.join(','),
        ].join('|'),
    scrub.cancel,
    { flush: 'sync' },
);
function down(e: PointerEvent) {
    if (press || e.button !== 0) return;
    const rect = surface.value!.getBoundingClientRect();
    scrub.down(e);
    if (scrub.dragging.value)
        press = {
            id: e.pointerId,
            x: e.clientX,
            target: Math.max(
                0,
                Math.min(
                    props.duration,
                    windowStart.value + ((e.clientX - rect.left) / rect.width) * windowSeconds.value,
                ),
            ),
            dragged: false,
        };
}
function move(e: PointerEvent) {
    if (!press || press.id !== e.pointerId) return;
    if (Math.abs(e.clientX - press.x) > 4) press.dragged = true;
    if (press.dragged) scrub.move(e);
}
function up(e: PointerEvent) {
    if (!press || press.id !== e.pointerId || e.button !== 0) return;
    move(e);
    if (!press) return;
    if (press.dragged) scrub.up(e);
    else {
        const target = press.target;
        scrub.cancel();
        emit('seek', target);
    }
}
function seekKeyboard(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    emit(
        'seek',
        event.key === 'Home'
            ? Math.max(0, windowStart.value)
            : event.key === 'End'
              ? Math.min(props.duration, windowEnd.value)
              : Math.max(
                    0,
                    Math.min(props.duration, props.playback.currentTimeSeconds + (event.key === 'ArrowRight' ? 1 : -1)),
                ),
    );
}
watch(
    () => [props.markers, props.duration, props.active, windowStart.value, windowSeconds.value, firstRow.value],
    schedule,
);
onMounted(() => {
    observer = new ResizeObserver(schedule);
    if (surface.value) observer.observe(surface.value);
    schedule();
});
onBeforeUnmount(() => {
    observer?.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
});
</script>
<style scoped>
.candidate-timeline {
    overflow: hidden;
    border: 1px solid var(--divider);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
}
.timeline-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 12px;
    padding: 12px;
    color: var(--body);
    font-size: 12px;
}
.timeline-controls label {
    display: flex;
    align-items: center;
    gap: 6px;
}
.timeline-controls input {
    width: 62px;
}
.timeline-controls input:focus-visible,
.timeline-surface:focus-visible {
    outline: 2px solid var(--accent-soft);
    outline-offset: -2px;
}
.timeline-controls > span {
    color: var(--mute);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
}
.timeline-scroll {
    max-height: 288px;
    overflow-y: auto;
}
.timeline-body {
    display: flex;
}
.row-labels {
    width: 96px;
    flex: none;
    background: var(--surface-3);
    color: var(--body);
    font-size: 11px;
}
.row-labels span {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    height: 24px;
    line-height: 24px;
    padding: 0 7px;
}
.timeline-surface {
    position: relative;
    min-width: 0;
    flex: 1;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
}
.timeline-surface canvas {
    position: absolute;
    top: 0;
    display: block;
    width: 100%;
}
.candidate-cursor {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--ink-strong);
    pointer-events: none;
}
.candidate-timeline p {
    margin: 0;
    padding: 10px 12px;
    color: var(--mute);
    font-size: 11px;
    line-height: 1.7;
}
</style>
