# Editor transcription model notices

原始权重不随源码提交。五个钢琴分离模型随构建产物分发，其余模型按需下载并缓存。固定 revision、实际 bytes 和 SHA-256 见
`model-artifacts.json`；下列说明是归因与许可边界，不是本项目质量验证。

## ADT_STR — CC BY-SA 4.0

Original authors: Melucci, Merialdo, Akama, **ADT_STR** (2026).
Original code and weights: https://github.com/pier-maker92/ADT_STR
License: https://creativecommons.org/licenses/by-sa/4.0/
Upstream weights: `Pierfrancesco/adt-str`, `setting-tau-0.8`, revision
`a33c5c6b191a4ca1e0f6dc22140947485eb36ce8`.

Conversion source: Bengisu Ozaydin / Coming Undone,
https://github.com/swwallowws/coming-undone/tree/ce82cf0841ddfb1157ab3928415e212ae97297b0/browser
Distributed conversion:
https://huggingface.co/swwallowws/coming-undone-browser-models/tree/89a917875e272bb492311624d7536b5e27604a64

The encoder and decoder weights were changed by the converter: exported to ONNX
with explicit attention and quantized to int8. These adapted weights retain
CC BY-SA 4.0. AudioNotSurfYet uses those files unchanged and verifies their bytes.
Any further adaptations of the weights must preserve attribution, identify changes,
and be shared under CC BY-SA 4.0. The separate model license does not describe the
license of user audio or imply blanket relicensing of this application's code.

This project's preprocessing and token adapters implement the published tensor,
spectral and custom vocabulary contracts in TypeScript. No upstream Python runtime,
training/export tool or conversion service is required by the product.

WebGPU inference reconstructs static `DequantizeLinear` initializers as float32
constants in memory, after validating the unchanged downloaded bytes. This further
adaptation is deterministic and versioned as `adt-static-dequant-f32-v1`; it does
not overwrite the source files or introduce a different trained checkpoint.
The adapted model remains under CC BY-SA 4.0.

The static-expansion and batched-inference approach references Coming Undone's
browser implementation at revision `5188633e9fbdf5812c943214385f065b73260f80`:
https://github.com/swwallowws/coming-undone/tree/5188633e9fbdf5812c943214385f065b73260f80/browser
Copyright 2026 Bengisu Ozaydin. Code is MIT; retained text is in
`licenses/ComingUndone-LICENSE.txt`. The local protobuf reader is dependency-free;
this code notice does not replace the separate ADT_STR model attribution.

## Basic Pitch — Apache 2.0

Copyright 2022–2024 Spotify AB. Original model and reference inference:
https://github.com/spotify/basic-pitch/tree/9991303bba609a3b93089d13ec80d1d495083596

The ONNX file is the official v0.4.0 model, used unchanged. Its upstream Git blob
and the downloaded SHA-256 are both pinned. The reference note decoding algorithm
is adapted to TypeScript where indicated in source headers. License text:
`licenses/BasicPitch-LICENSE.txt`.

## HT-Demucs 6s — MIT

HT-Demucs: Meta Platforms, Inc. and affiliates,
https://github.com/facebookresearch/demucs/blob/v4.0.1/LICENSE

ONNX export and fp16-stored weights: StemSplit,
https://huggingface.co/StemSplitio/htdemucs-6s-onnx/tree/49df9b6989cf2150840ea65b0bef77a2e471b678
and https://github.com/StemSplit/demucs-onnx

The original and conversion licenses are MIT. The file is used unchanged; this
auxiliary analysis retains the guitar row for the editor and does not replace existing FT
stems. MIT text and shared ONNX Runtime attribution are preserved in
`../processing/THIRD_PARTY_NOTICES.md`.

## Spleeter 五轨钢琴分离

Deezer Research 的 Romain Hennequin、Anis Khlif、Felix Voituret 和 Manuel Moussallam 发布五轨预训练权重，采用 MIT 许可。[原作者论文](https://joss.theoj.org/papers/10.21105/joss.02154.pdf)

模型转换来自 Matthew Bae 的 `spleeter-5stems-onnx-v1`。转换发布者将原权重列为 MIT，转换工具采用 Apache-2.0。构建阶段按固定资产 ID 准备五个 FP16 ONNX 文件，Web/Electron 从随包资源读取并验证，只保留钢琴波形。完整 MIT 文本随包保存在 `licenses/Spleeter-LICENSE.txt`。归因及完整许可见[转换仓库](https://github.com/matthewbae/spleeter-onnx-models)和[Deezer MIT 许可](https://github.com/deezer/spleeter/blob/master/LICENSE)。

## Magenta Onsets and Frames

Copyright The Magenta Authors. 本地 ONNX 图重建自 Magenta.js 1.23.1 的钢琴转录网络。15 个 `onsets_frames_uni` 权重分片从作者服务器按需读取并原样校验，运行时作为 ONNX external data 使用。项目代码采用 Apache-2.0，许可全文见 `licenses/BasicPitch-LICENSE.txt`。官方 checkpoint 说明明确允许应用直接加载、下载到本地或自行托管这些权重，未为此 checkpoint 单列 SPDX 标识。[模型使用说明](https://magenta.tensorflow.org/oaf-js) · [官方权重目录及使用条件](https://github.com/magenta/magenta-js/blob/master/music/checkpoints/README.md)
