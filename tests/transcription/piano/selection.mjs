import fs from 'node:fs/promises';
import path from 'node:path';

const directory = path.resolve('artifacts/evals/piano');
const read = async name => JSON.parse(await fs.readFile(path.join(directory, name), 'utf8'));
const ordinary = await read('test-six-other-spleeter-clean-fixed-sustained-distinct.json');
const specialist = await read('test-spleeterSpecialist-sixSpecialist-oaf.json');
const baseline = ordinary.baseline;
const candidates = {
    'FT other + Basic Pitch': ordinary['other-distinct-conservative'],
    'Spleeter + Basic Pitch': ordinary['spleeter-distinct-conservative'],
    'Spleeter + Onsets and Frames': specialist['spleeterSpecialist-oaf-sensitive'],
};
function confidence(a, b) {
    const differences = a.rows.map(row => row.selected.f1 - b.rows.find(r => r.song === row.song).selected.f1);
    let seed = 20261122;
    const samples = [];
    for (let j = 0; j < 10000; j++) {
        let sum = 0;
        for (let i = 0; i < differences.length; i++) {
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
            sum += differences[Math.floor((seed / 2 ** 32) * differences.length)];
        }
        samples.push(sum / differences.length);
    }
    samples.sort((x, y) => x - y);
    return [samples[249], samples[9749]];
}
const eligible = Object.entries(candidates)
    .filter(
        ([, r]) =>
            r.summary.f1 > baseline.summary.f1 &&
            r.summary.noPianoPerMinute <= baseline.summary.noPianoPerMinute &&
            r.summary.markerF1 > baseline.summary.markerF1,
    )
    .sort((a, b) => b[1].summary.f1 - a[1].summary.f1);
let winner = eligible[0];
const independent = eligible.find(([name]) => name.startsWith('Spleeter'));
if (winner && independent && confidence(winner[1], independent[1])[0] <= 0) winner = independent;
const table = Object.fromEntries(Object.entries({ baseline, ...candidates }).map(([k, r]) => [k, r.summary]));
const intervals = Object.fromEntries(
    Object.entries(candidates).map(([k, r]) => [
        k,
        { vsBaseline: confidence(r, baseline), vsOther: confidence(r, candidates['FT other + Basic Pitch']) },
    ]),
);
const report = {
    winner: winner?.[0] ?? 'baseline',
    table,
    intervals,
    perSong: baseline.rows.map(row => ({
        song: row.song,
        baseline: row.selected.f1,
        ...Object.fromEntries(
            Object.entries(candidates).map(([k, r]) => [k, r.rows.find(x => x.song === row.song).selected.f1]),
        ),
    })),
};
await fs.writeFile(path.join(directory, 'selection.json'), JSON.stringify(report, null, 2));
console.table(table);
console.log(report.winner, intervals);
