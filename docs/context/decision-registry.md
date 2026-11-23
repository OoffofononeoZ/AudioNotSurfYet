# 当前决策与授权

核查日期：2026-10-31。本文保存仍有效的决定和必要批准来源；具体行为只在对应专题维护。旧过程和被替代的详细方案可从Git的`0bd2a67:docs/context/decision-registry.md`查回，不再作为当前指令。

## 持续边界

- 2026-11-23：owner 选择原声钢琴独立分轨、产品单一 ONNX Runtime，并要求对照原模型数值。对桌面模型网络单独回复“允许固定模型下载并重打包”。范围为五个 Spleeter Release 资产入口及其 GitHub release-assets 重定向、Magenta 官方 15 个固定权重分片。实测 GitHub 重定向缺少浏览器 CORS 后，owner 选择五个 Spleeter 资产随 Web 静态资源和桌面包提供，首次分析从本应用按需读取。此交付方式替代前述 GitHub 运行时下载；宿主只新增 Magenta 的 15 个精确 URL。每个文件校验 SHA-256，音频在本机处理。固定清单见[钢琴模型](../../src/transcription/piano-artifacts.json)。

- 2026-11-10 / DEC-116 质量复核：owner 在收到 Black Hole 默认鼓标记对照工程、6 个试听短片及受控钢琴/吉他前后对照后，明确回复“改善可以接受，保留文档中的已知限制”。接受当前鼓标记与乐器候选作为可编辑结果；保留未完成鼓区间、未复核其他声音、来源分类错误、原曲示例检索漏召回及范围边界限制，不宣称达到 95% 正确率或精确乐器/合成器身份。性能与双端技术验收仍按原计划独立完成。
- DEC-116 / 2026-11-08：owner 以 Goal“执行上述计划”批准自动标记完整优化：鼓 WebGPU／显式慢速 WASM、批处理和一次有界局部重试、完整鼓类、主要音色与去重、other 主旋律候选及同曲正反示例检索。保持 FT／六轨辅助分离模型和逻辑、Editor V2、本机处理与现有发布边界；示例等存本机缓存。参考机 Black Hole 已缓存鼓转录目标 10 分钟；质量量化值为优先目标，达不到时允许用配对实测改善与试听材料复核，不自动视为接受。当前阶段见[自动标记](../architecture/processing/editor-auto-marking.md#优化-goal2026-11-08)。

- 2026-11-07：owner 要求 MusicBar 倍速弹窗右下角增加“变速时变调”开关，明确选择默认关闭，并以“Implement the plan.”批准共享原曲／分轨保调链、持久化、Signalsmith Stretch 1.3.2 本地依赖及双端验证方案；不改变离线导出的原曲时间和音高规则。当前行为见[应用外壳](app-shell.md)。

- DEC-110 / 2026-10-30：实际 ASAR 的 Worker 证明 Basic Pitch 固定文件被 connect-src 拦截后，owner 回复“允许此固定文件来源并重打包”。仅批准宿主 connect-src 增加 `https://raw.githubusercontent.com/spotify/basic-pitch/9991303bba609a3b93089d13ec80d1d495083596/basic_pitch/saved_models/icassp_2022/nmp.onnx`；宿主及处理 Worker 因而可连接该文件，不放开整个 GitHub origin 或其他路径。算法隔离层 connect-src none、sandbox/contextIsolation/无 Node 不变；模型 revision/hash/许可未改。验证见[桌面实施](desktop.md)。
- DEC-109 / 2026-10-30：owner 对具体 CSP 问题回复“允许这项修改”，批准 `electron/appResources.ts` 的宿主 `script-src` 增加 `blob:` 并重新打包，以允许既有隔离 Worker 导入算法模块；知悉宿主也因此可执行 blob 模块。仅此宿主规则变更；算法 iframe 的 opaque origin、nonce/blob 脚本、`connect-src 'none'` 及 sandbox/contextIsolation/无 Node 不变，不扩大其他网络或权限边界。验证见[桌面实施](desktop.md)。
- DEC-111 / 2026-10-29：owner 以“实施上述计划”批准 Web/Electron 双端长期 Goal；新增 Windows x64、本地原生访问与位置恢复、按需模型缓存、退出保护及未签名本地安装升级验证。保留 Web、工程格式及既有隐私/质量边界；不含其他系统、签名、自动更新、托盘或公开发布。覆盖 DEC-003/006 的浏览器单端范围限制，未扩大云端/部署授权；完整合同与里程碑见[桌面实施](desktop.md)。原登记为 DEC-108，与 2026-10-28 分析优化决定重号；本次仅修正登记号，授权内容不变。
- DEC-003/006：中文文档与skill、代码标识保留原文；本地MP3/WAV/FLAC、桌面Chrome/Edge、安全上下文。上传/云端/移动端/非Chromium和生产部署未获得当前授权。
- DEC-007/018：数值/时钟/反馈门槛、owner 3/3学习边界及项目Flux保持；Meyda上游错误不伪称修复。见[Analyzer验证](../quality/validation.md)。
- 单engine/clock、序列化store、Worker/cache/stale和原子草稿理由见[共享运行时](../architecture/shared-runtime-contracts.md)及其链接ADR；最新页面规则优先于旧布局/接口。
- 历史canonical和批准只覆盖原候选，不能冻结以后源码或自动证明当前readiness；关键候选/批准保存在各领域evidence/readiness。

## 仍影响工作的决定

| ID / 日期                | 当前有效内容与来源                                                                                                                                                                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DEC-050 / 2026-09-04     | 可见滚动容器复用app-scrollbar，Visualizer单工作区/独立侧栏滚动；见[应用外壳](app-shell.md)和[组合](visualizer-composition.md)                                                                                                                                                                                                   |
| DEC-051–053 / 2026-09-04 | 紧凑BPM条、内部boundary删除与E9 revised canonical获批；有效几何/删除语义见[Editor交互](../architecture/editor/interaction-contracts.md)，旧独立tempo模块已删除                                                                                                                                                                  |
| DEC-054/055 / 2026-09-04 | 旧E9/pre-E10 readiness保留provisional24/24及clean14/24失败，browser gap和W-ED-001–006由owner自行审阅；不再申请该旧评审沙箱外重跑，见[Editor readiness](../quality/editor/release-readiness.md)                                                                                                                                  |
| DEC-057 / 2026-09-04     | E10小节批量/复制/移动与原子冲突要求保留，历史E9不改写；当前模式按最新[交互](../architecture/editor/interaction-contracts.md)                                                                                                                                                                                                    |
| DEC-058 / 2026-09-04     | 原生Fullscreen API、同Canvas和2秒隐藏/唤醒；旧候选人工缺口保留，见[Visualizer readiness](../quality/visualizer/release-readiness.md)                                                                                                                                                                                            |
| DEC-063/064 / 2026-10-04 | 本地四FT原图、官方ORT/WebGPU、IDB/OPFS；TS逐拍mix主输入/drums辅助和人工小节/meter确认目标，见[处理契约](../architecture/processing/worker-and-project-contracts.md)                                                                                                                                                             |
| DEC-065/066 / 2026-10-04 | 只读proposal、逐项确认、compact处理数据和tempo显式刷新仍有效；旧V2迁移/实时录制部分已由DEC-081/084替代                                                                                                                                                                                                                          |
| DEC-067/068 / 2026-10-04 | 已批准处理路线及验收：逐拍70ms/F1≥0.95、完整链参考机目标等保存在[processing验证](../quality/processing/validation.md)；文档批准不代表实测通过                                                                                                                                                                                   |
| DEC-069/070 / 2026-10-04 | 已批P1–P6在适用证据/人工输入满足后自主关闭和推进、验证后本地提交；新范围/架构/兼容/阈值和发布仍须owner决定，不要求逐阶段重复审批                                                                                                                                                                                                |
| DEC-071 / 2026-10-04     | owner明确“批准0.0015，继续完整验证”；四原模型对应row短段跨后端max absolute≤1.5e-3，其余门槛保留，见[numeric review](../quality/processing/numeric-review.md)                                                                                                                                                                    |
| DEC-072 / 2026-10-05     | 允许先把成功FT接入现有Editor，布局/设计/动效由agent决定，先于完整P1性能/人工质量收口；不是后续完整链豁免，见[FT接入](../architecture/processing/editor-separation.md)                                                                                                                                                           |
| DEC-073 / 2026-10-11     | 停用9个Harness文档skills，维护源skills/、生成.agents/skills和CODEMAP；按需文档与风险验证，替代DEC-001/002安装及通用阶段门禁                                                                                                                                                                                                     |
| DEC-074 / 2026-10-12     | owner接受当前汇总听感/复杂音乐部分串音（drums最好），第三首耗时视作通过、长曲可更久；本地链路无问题且适用测试通过后收尾。旧900秒失败、OS缺口和完整P1 clean证据仍保留，见[owner验收](../quality/processing/evidence-index.md#owner-acceptance--2026-10-12)                                                                       |
| DEC-075 / 2026-10-12     | 授权四轨共同transport、ADT_STR鼓、Basic Pitch及六轨钢琴/吉他辅助分析、候选修正和V1显式应用；不含MIDI/P3/新工程格式/readiness/发布，新增识别质量待owner复核；见[自动标记](../architecture/processing/editor-auto-marking.md)                                                                                                     |
| DEC-076 / 2026-10-13     | 可收起/窄屏导航、MusicBar和歌曲详情首页，见[应用外壳](app-shell.md)                                                                                                                                                                                                                                                             |
| DEC-077 / 2026-10-13     | Analyzer单列/FIFO置顶、可调高度、图表内缩放，替代旧masonry/featureOrder工作区；见[列表](analyzer-list.md)                                                                                                                                                                                                                       |
| DEC-078 / 2026-10-16     | Editor公共顶栏/页签/常驻MusicBar、单草稿和换歌保护，见[工作区](editor-workspace.md)                                                                                                                                                                                                                                             |
| DEC-079 / 2026-10-17     | Wallpaper Engine风格近似频谱首位注册，独立立体声DFT、平滑与单位，不冒称官方实现；原子组合工程沿用后续DEC-084，见[频谱](wallpaper-spectrum.md)                                                                                                                                                                                   |
| DEC-080 / 2026-10-17     | 历史实时输出曾按源事件/时长另行开放档位；原fps/packet-gap失败不改写，测量保存在[输出说明](visualizer-output.md)，当前链路按DEC-081                                                                                                                                                                                              |
| DEC-081 / 2026-10-17     | owner明确离线确定性导出替代实时录制：同renderer、固定帧/PCM、WebCodecs/Mediabunny/OPFS；保留真实媒体与同步阈值，见[离线导出](visualizer-offline-export.md)                                                                                                                                                                      |
| DEC-082 / 2026-10-18     | 当时要求新增元素/预设先批准具体合同；该审批已由DEC-096替代，visualizer-content-generator替代旧SceneBrief/注册步骤；见[内容合同](../architecture/visualizer/content-generation.md)                                                                                                                                               |
| DEC-083 / 2026-10-18     | 手写代码建议≤1000、>1300警告、>2000阻断；禁止压行、按完整功能区域拆Vue、Prettier渐进显式文件格式化；见[模块skill](../../skills/audiosurf-file-modularization/SKILL.md)                                                                                                                                                          |
| DEC-084 / 2026-10-18     | 分组预设、共同处理参数及旧草稿不提示保持；V4/V1和仅应用内核限制由DEC-087替代                                                                                                                                                                                                                                                    |
| DEC-085 / 2026-10-19     | owner批准按分类行1–9/0播放录入点/范围、当前细分吸附和取消/停止规则；工程V1及鼠标暂停限制不变，见[Editor交互](../architecture/editor/interaction-contracts.md#数字键实时录入dec-085)                                                                                                                                             |
| DEC-086 / 2026-10-19     | owner要求文档建议≤500、>500提示、≥800禁提交，压缩文字且可能损失关键信息时汇报/不提交；本轮又明确冲突采用最新、删除旧规定、保留有效内容，并以“Implement the plan.”批准清理及页面契约拆分                                                                                                                                         |
| DEC-087 / 2026-10-19     | owner选择算法资源包、工程内嵌算法、浏览器原生隔离、新格式替换及暂时隐藏磁盘资源包入口，并以“Implement the plan.”批准实施；仅项目内资源，不接后端/外部源，不改内容生成skill。见[V5](../architecture/visualizer/project-format-v5.md)和[V2](../architecture/visualizer/resource-packages-v2.md)，不含发布/readiness授权           |
| DEC-088 / 2026-10-20     | owner 以实施本轮外部资源库计划授权迁移现有 13 元素/两预设到 WheresYourElements/assets、只读目录选择/句柄恢复/刷新、清理内置资源和升级独立 skill 2.0.0；替代 DEC-087 的仅项目内目录及暂不升级 skill 限制。V5 自包含与算法隔离不变，不含 ZIP、外部 Git/历史目录、未来内容合同或发布授权                                           |
| DEC-089 / 2026-10-20     | owner 要求开放 Editor 标记响应并以“Implement the plan.”批准 ABI 2 markerInputs/timingInput、V5 可选 markerBindings、项目内单点/单范围及轨道分类集合查询；外部包仅声明，初始化无标记权限。仅升级既有 fade，保留插值/终值/重叠语义，其余 14 资源不变；独立 skill 2.1.0 同步到外部，未来新内容仍逐项批准，不含 BPM、识别候选或发布 |

## DEC-092 — 空 Seed 自动随机 — 2026-10-21

工程级 Seed 已由 DEC-097 的逐元素 Seed 替代；本条保留原批准来源，文件选择器修复仍有效。

owner 选择工程每次打开自动随机、同次预览/seek/导出一致，并要求首页、展示页和壁纸也保留自动随机；随后以“Implement the plan.”批准实施。V5/RealtimeStyleV1 的 seed 扩展为 uint32 或 null，保留版本；运行时解析为数字，不改资源 ABI 或外部元素。文件选择器改用合法 .json 过滤，完整导出文件名保留。见 [V5](../architecture/visualizer/project-format-v5.md)与[实时样式](visualizer-realtime.md)，不含发布或旧 readiness 重跑。

## DEC-090 — 点标记直线测试元素 — 2026-10-20

DEC-091 / 2026-10-20：owner 以“Implement the plan.”批准本轮实时预设分类、首页可视化模式、本地 `/display/:styleId` 和 Wallpaper Engine 项目目录导出；完整有效画面保存独立样式快照，实际播放信号在主音量前分析。首轮仅无历史查询元素，整曲时段转常驻，局部分镜/Editor 标记阻止应用；壁纸仅 WE 特征/常量。不改 V5/V2/ABI，不含外部浏览器音源、跨浏览器分享或发布。见[实时样式](visualizer-realtime.md)。

DEC-090 / 2026-10-20：owner 批准两份点标记直线具体内容合同，并以“Implement the plan.”批准实施：输入限定轨道内一个分类、每点独立叠加、相邻位置至少差 5%、点时刻最亮及 40/60/100ms 包络。新增可选 categorySelection 单分类约束与点查询 includeEnd，保留 ABI 2/V2/V5 及既有输入语义；skill 2.2.0 同步外部。资源放外部 assets，不创建 Git/历史目录，不授权其他新内容或发布。

## DEC-075 — Editor Audition and Limited Transcription — 2026-10-12

DEC-075新增能力验证曾被自动审批引用DEC-055拒绝，owner随后明确“允许本轮新增能力验证，旧readiness限制保留”：允许本轮模型/试听及回归使用本地端口与Chrome/Edge，含必要沙箱外执行；不将其扩展为旧Editor readiness重跑或发布授权。

DEC-074只接受当前功能与汇总听感/长曲时间。第三首没有精确秒数、未提供逐曲逐轨12行或完整OS保存/取消/回放记录，不补造。Chrome十五分钟1011.9541秒超900秒和完整P1/P2 clean缺口保留；P3/P6完整链指标、支持范围和生产发布独立。

多目标任务按小目标分别验证、本地提交，不推送/发布/重写历史。普通工作不生成阶段三件套、canonical或readiness；重大技术取舍遵守相应批准边界，具体内容审批已由 DEC-096 替代为自主生成。

## DEC-093 — osu 导入与 Editor V2 — 2026-10-21

owner 选择 10–1200 BPM、V1 显式迁移、包内原音频、追加新轨道及可选书签／休息／Kiai，并以“Implement the plan.”批准实施。V2 增加独立节拍锚点与 imported 来源；V1 工程、草稿及 Visualizer V5 内嵌快照按明确规则转换。首轮 v14 标准／太鼓／mania，原工程与换歌保护保留，三个小目标分别验证及本地提交；不含 catch、其他版本、发布或正式 readiness。当前格式见 [V2](../architecture/editor/project-format-v2.md)。

## DEC-094 — Editor 图表精度与时间对齐 — 2026-10-21

owner 确认上方图为顶部绿色波形，并以“Implement the plan.”批准叠加层按真实时间对齐轨道、曲首／曲尾保留留白，以及按可见窗口补充 PCM 波形和未聚合分析帧。播放及暂停均自动更新；连续缩放时现有图跟随，结束 150ms 后补算。保留既有特征参数与 Wallpaper 原生 30Hz，不改工程或持久化分析格式；复用既有 Worker／播放时钟、按窗口缓存并取消旧请求。按对齐及自适应细节两个小目标分别验证和本地提交，不重开正式 readiness。

## DEC-095 — 四轨特征与来源选择 — 2026-10-22

owner 以“Implement the plan.”批准四轨 energy、幅度谱、buffer、Wallpaper 频谱接入。Analyzer 顶部切换来源，各来源独立最多四项 FIFO，只分析当前来源置顶项；Editor 叠加层改为来源／特征 Cascader，顶部波形保持原曲。Visualizer 频谱输入可混用原曲与四角色，各来源最多四种特征，原选项称 analyzer（原曲）。来源切换只改变展示，三处独立，共用绝对时间。Editor V2／Visualizer V5 以可选 stemRole 保存来源引用，Analyzer 会话保存来源队列；单分析 Worker、有界 PCM、完整身份、取消及缓存容量边界保留。分离完成并校验后开放入口，缺失引用不回退；不含新原子元素／预设、实时分轨、推送或发布。当前契约见[Analyzer](analyzer-list.md)、[Editor](editor-marking.md)、[Visualizer 输入](visualizer-native-input.md)。

## DEC-096 — 外部内容生成自主执行 — 2026-10-22

owner 明确取消 SKILL.md 和 content-rules 的强制内容批准，并以“Implement the plan.”批准本轮调整。开放创意自主设计生成，明确需求仅在关键条件不足、冲突或无法实现时询问；Content Contract 改为设计记录，替代 DEC-082 及 DEC-088/089/090 后续沿用的具体内容审批门禁，历史已批准内容不改写。预设仍仅组合已有元素，缺失时先生成并验证元素。正常交付至少一张实际展示图且填写 previewPath；owner 选择仅修改 skill 要求，封装与图片容错不变。允许外部仓库正常 Git 管理，skill 2.4.0 仅保留于 WheresYourElements/skill，删除项目维护及发现副本。ABI、工程格式、隐私、许可、支持范围和发布等独立边界不扩张。

## DEC-097 — 支持随机效果的元素独立 Seed — 2026-10-22

owner 将位置更正为右侧属性，选择新元素默认留空、旧数据一次性迁移，并明确仅迁移现有 Seed 作用、不为其他 Shader 噪声新增控制；以“Implement the plan.”批准修订方案。删除工程/样式顶层 Seed，元素以 usesSeed:true 声明能力，实例独立保存数字或空值；外部声明、版本、引用及封装器同步，算法/Shader 和 ABI 不变。旧已知快照按精确算法身份迁移，只向支持元素复制旧值；未知或混合结构不猜测，失败保留原文。V5/V1 版本保留，取代 DEC-092 全局 Seed 行为，不含推送、发布或正式 readiness。

## DEC-098 — Circular Visualizer 与媒体输入 — 2026-10-22

owner 要求复刻本地 893418273 壁纸并至少拆分粒子、可变背景、中心圆与音乐 bar，默认 responsiveness=50；补充要求图片／视频及同步宿主和外部 skill，选择全部既有使用场景与自包含 JSON，并以“Implement the plan.”批准七元素、ABI 3、可选媒体字段、受控宿主纹理、双模式响应和两仓库同步。保留 V2/V5/V1 与 ABI 1/2 行为，不含推送、发布或正式 readiness。见[媒体输入](visualizer-media.md)。

## DEC-099 — 导出音画同步补偿 — 2026-10-25

owner 要求下侧栏“输出”增加“音画同步补偿”，范围 -500～1000ms、步长 10ms，负值音频提前、正值延后，标注“推荐调整范围是0-120ms”；明确选择保留完整音频、延长视频并停留首尾帧，以及随工程保存、扩展 V5 缺字段补 0，并以“Implement the plan.”批准实施。默认 0ms，仅作用于离线导出；保留原曲 PCM、固定输出帧率和既有同步误差阈值，不改 Editor/预览时间基准、资源 ABI 或发布边界。见 [V5](../architecture/visualizer/project-format-v5.md)和[离线导出](visualizer-offline-export.md)。

## DEC-100 — 当前画面导出为资源库预设 — 2026-10-26

owner 要求添加元素按钮前新增预设导出，明确修正为按实时样式规则筛选，选择跨歌曲复用、名称/说明/作者/封面、保存到当前选择资源库的 presets 后刷新添加；缺少精确依赖时阻止，不改 elements，完整保留 Seed 和用户媒体。以“Implement the plan.”批准实施 V2 可选字段、宿主/外部 codec 与格式参考同步及目录写入。仅显式导出新增唯一预设目录，替代 DEC-088 在该操作上的浏览器只读限制；其余加载、已有资源、算法 ABI 和发布边界保留。见[用户预设导出](visualizer-presets.md#用户预设导出dec-100)。补偿提示移到标题后括号小字，数值和导出语义不变。

## DEC-101 — 属性编辑与元素历史状态失效 — 2026-10-26

owner 确认刷新后、歌曲后半段单次／连续调值仍等待，选择宿主与外部资源库协同修复，并明确选择可选 stateParameters 声明；以“Implement the plan.”批准实施。全局帧失效与每元素状态版本分离，过期历史／标记查询只取消当前帧；同步弦线及五个有历史状态的 Circular 算法、元素版本、依赖预设及独立 codec／参考。V5/V2/ABI 版本保留；未声明的已有快照按全部参数失效，旧工程不自动替换资源，不含推送、发布或正式 readiness。见[状态依赖](../architecture/visualizer/resource-packages-v2.md#属性编辑与状态依赖dec-101)。

## DEC-102 — 按键标记补偿与整轨移动 — 2026-10-26

owner 要求“区间操作”后新增按键标记补偿和“轨道操作”，选择逐标记/范围两端按当前网格跨 BPM 移动、越界拒绝、补偿仅当前页面保留，并以“Implement the plan.”批准实施。补偿默认 0 格，仅播放数字录入；整轨按暂停编辑条件一次校验/提交全部分类，冲突整批拒绝。不改工程 V2、共享播放所有权或发布边界，按录入补偿、整轨移动两个小目标分别验证和本地提交。见[标记工作区](editor-marking.md)与[交互契约](../architecture/editor/interaction-contracts.md)。

## DEC-103 — 导出保留播放与进度展示 — 2026-10-26

owner 要求可行时导出保留原播放状态，并优化状态页导出进度条；明确选择开放同歌播放/暂停、seek、倍速和音量，保留单曲循环，上一首/下一首重播本曲，继续锁定换歌、导入、删除、清空队列及工程编辑，并以“Implement the plan.”批准实施。导出不恢复旧播放检查点；预览失效与离线逐帧渲染隔离。进度展示覆盖准备、导出与封装，使用既有主题和真实帧进度，遵循减少动态效果设置。替代旧离线导出合同中暂停歌曲与独占播放的交互约束，保留单 renderer、PCM、WebCodecs、工程格式、媒体阈值及发布边界。见[离线导出](visualizer-offline-export.md)。

## DEC-104 — 共享镜头与深度的三维场景 — 2026-10-26

owner 以“Implement the plan.”批准场景容器、宿主管理共享 camera 和容器内共享深度；镜头定义随资源与工程保存。选定参数/关键帧表、独立轨迹秒数与循环/末帧停留、不透明/透明裁剪。Project V6、RealtimeStyle V2 显式迁移旧数据并保留算法快照，资源包保持 V2，新世界元素使用 ABI 4。固定镜头的既有资源不批量改写，当前新增移动镜头立方体及组合示例。同步外部 skill、codec 与文档，不含半透明排序、模型导入、阴影、PBR 或发布；完整契约见[三维场景](../architecture/visualizer/scene3d.md)。

## DEC-105 — Circular 粒子原版运动还原 — 2026-10-28

owner 要求相关元素尽可能接近原项目，选择固定30fps运动基准、保留当前默认配置、一并恢复纵深淡出，并允许“壁纸预设暂存”同步引用修正版；以“Implement the plan.”批准实施。两个粒子内容版本升至3，纵深按逐粒子共享速度及先绘制后更新的原顺序执行，粒子30Hz模拟与宿主60Hz历史接口分离；尺寸参与淡出历史状态。Circular预设升至3，暂存预设升至2且保留参数与媒体。其他元素、WE近似提取、资源包/ABI/工程格式不变，既有工程及输出不自动更新，不含发布或推送。见[Circular预设](visualizer-presets.md#circular-visualizer)。

## DEC-106 — 反向纵深粒子与歌词队列 — 2026-10-28

owner 选择现有纵深粒子增加默认关闭的反向运动、新增独立歌词元素，明确 30% 为钟点范围笔误，确认右 2–4／左 8–10 点钟、首词中心 x=25%／75%、提前入场且按时间到达、非空句左右交替与双向首词先出现；以“Implement the plan.”批准实施。歌词限歌曲预览和离线视频，宿主解析 UTF-8 LRC、栅格化有界图集，ABI 5 提供只读 cue/token 与受控纹理；V6 可选歌词素材和绑定，V2 模板仅 unbound。英文按词、中文按字，行内均分到下一更晚记录、末句 4 秒，正 LRC offset 提前、面板正时移延后。深度资源 3→4、Circular 3→4、暂存预设 2→3 保留配置与媒体；新歌词不加入既有预设，用户歌词不进入公共包。同步外部 skill 2.7、codec、文档及展示图；不扩展首页、展示页、WE、预设导出或发布范围。详见[歌词输入](visualizer-lyrics.md)。

## DEC-107 — 预设导出保留隐藏元素 — 2026-10-28

owner 要求隐藏元素也保存，明确隐藏不影响其他校验、按正常元素校验，并选择只修后续导出、不补回已有“壁纸预设暂存”遗漏项；以“Implement the plan.”批准实施。保存全部元素与隐藏状态、关联依赖和媒体，展平时将隐藏预设组状态下沉，三维场景保留独立启用状态与成员。全部内容在独立校验副本中执行现有规则，原预览与封面不显示隐藏项。替代 DEC-100 仅保留有效显示内容的筛选，不改 V6/V2、其他实时输出规则、已有资源或发布边界。见[用户预设导出](visualizer-presets.md#用户预设导出dec-100)。

## DEC-108 — 分析加载与顶部 BPM 波形优化 — 2026-10-28

owner 选择保持当前缓存上限，并以“Implement the plan.”批准预算调度、时域快速路径、逐桶聚合、同歌单份 PCM 复用、四项活跃优先缓存、单项就绪及可分批 BPM。顶部波形与叠加层不再等待整组/自动 BPM，单 Worker 切片边界优先处理精确值和可见窗口；保留完整来源/lease/request 身份、取消、原算法/精度、150ms 缩放防抖及工程/缓存格式。后台优先级调度避免连续 yield 饿死入站消息；BPM 同源特征变化可继续，手动修改/换源/离页不回填旧结果。按小目标验证后分别本地提交，不扩缓存、预计算全部特征、增加 Worker、推送或发布。当前行为见[共享运行时](../architecture/shared-runtime-contracts.md#分析租约与时间)及[Editor 图表](editor-marking.md#图表细节与时间对齐dec-094)。

## DEC-112 — 跨预设移动与图层排序 — 2026-11-02

owner 要求解决预设与独立元素不能交错排序，明确选择跨组移动同时改变归属、拖放与上下按钮都支持、三维场景整体移动保留镜头与深度，并以“Implement the plan.”批准实施。共享 Web/Electron 原子移动保留 ID/配置/引用，移出解除原组共同控件、移入不自动套用或加入控件，空组清理；预设不嵌套，三维成员继续既有归属操作。替代旧列表“只在同父级排序/禁止跨组拖放”，保持 V6/V2 与 items/children 派生层级、外部资源、单 renderer、媒体阈值及发布边界。见[组合工作区](visualizer-composition.md#跨预设移动dec-112)。

## DEC-113 — Analyzer 原曲 3D 与正交切片 — 2026-11-02

owner 要求新增“原曲（3d图表）”、最多一项、左键平移/右键中心旋转、滚轮时间缩放、相机加减与正交伪 2D，选择七项全部支持、切片点击/拖动后固定、模式与选择独立保存，并以“Implement the plan.”批准实施。3D 复用原曲数据、单分析 Worker、缓存和时间视口；独立保存原曲展示模式及单项，不覆盖既有 2D 四项队列。响度含分离的 total 曲线，复数谱含幅度/相位。局部 renderer 按图表生命周期释放，不改 Visualizer 渲染拓扑、工程/缓存版本、宿主权限或发布范围。当前契约见[Analyzer 列表](analyzer-list.md#原曲-3ddec-113)。

## DEC-114 — BPM 波形锁定与上下绘图区对齐 — 2026-11-02

owner 要求波形右上角新增锁定轨道按钮，选择锁定时手势同标记时间行、仅当前 Editor 页面保留、解锁恢复独立视图，并要求未锁定也统一左右边界；以“Implement the plan.”批准实施。共享标记视口及既有相对拖动，播放线 15%，不改工程格式、播放时钟或新增持久化开关；Web/Electron 共用实现。按布局与组件整理、锁定联动两个小目标分别验证并本地提交，不含安装升级或发布。当前行为见[标记工作区](editor-marking.md)。

## DEC-115 — 属性 Tooltip 与共享帮助组件 — 2026-11-04

owner 要求圆圈感叹号悬停说明、导入属性可选 tooltip 及自动定位，明确选择覆盖普通参数、标记/媒体/歌词输入和预设共同控件，按全视窗最大可用空间定位；以“执行上述计划”批准实施，并要求同步外部仓库 skill 的字段说明。共享组件保留纯文本、键盘/点击访问与单浮层，迁移音画同步补偿长说明；新增展示元数据参与既有资源身份，V2/V6/算法 ABI 不变，不写入算法 contract 或改写既有资源库。按数据链路、界面两个小目标验证并本地提交，外部 skill 文档/codec 在其仓库本地交付，不推送或发布。当前契约见[组合工作区](visualizer-composition.md#属性说明dec-115)。

## DEC-116 — 整曲 3D 与共享 2D 波形 — 2026-11-11

owner 以“执行上述计划”批准 3D 整曲数据、仅相机/屏幕裁剪及投影细化，保留 512×256 网格上限，复用单 Worker 窗口原生帧和取消机制；替代 DEC-113 仅生成当前时间窗口的显示行为。另选择 14 项标量与 buffer 统一为 Editor 顶部绿色波形，非负标量中线镜像，有符号值保留方向，Editor 叠加层同步。两项目标分别验证和本地提交，工程/会话/持久化分析格式、宿主权限及发布边界不变。当前合同见[Analyzer 列表](analyzer-list.md)。
