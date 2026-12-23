**剧透警告：文档内容包含《Outer Wilds》与《Echoes of the Eye》剧透。**

**Spoiler warning: The document contains spoilers for ***Outer Wilds*** and ***Echoes of the Eye***.**

# 数据与模拟范围

本文说明星图的参数来源、近似处理、方位与自转约定、声音与尾声的时间参数，以及已知差异。操作说明见 [usage.md](usage.md)，模块与渲染实现见 [architecture.md](architecture.md)，素材来源与权利声明见 [README.md](../README.md#素材来源与权利声明)。

## 范围与参数

- **范围**：本项目只提供一个实现，入口为 `site/index.html`，加载 `site/js/` 下的 16 个脚本。`site/js/proxies.js` 提供由 13 份 FBX 与 `Nomai_Probe.glb` 转换的网格与采样颜色（`Nomai_Probe.glb` 出自聚合网站 Lore Map，项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）；太阳、深空卫星、沙柱、海面、浮岛、陌生者号环内场景等由 `site/js/geometry.js` 程序生成。环境音、独奏、合奏与尾声的声音由 Web Audio 在本地合成；`site/js/score.js` 是 `tools/score.py` 生成的合成参数数据，运行时不读取参考录音。
- **软件回退**：WebGL 2 不可用或初始化失败时，页面改用 `geometry.js` 的程序几何绘制全部天体；时间轴、轨道参数与事件时间保持不变，按同一坐标约定与沿轴采样的轮廓重建移动网格。碎空星引力透镜、深空卫星信标遮挡、轨道带与悬停选中框在软件路径有对应实现，超新星等离子体改用 Canvas 近似（光晕与粒子按前景轮廓裁切）；太阳的早期表面明暗与共用的 Canvas 热浪、流焰、日珥层在软件路径仍会流动。声音合成、信号镜与尾声调度不依赖渲染路径。
- **参数位置**：长度以米计，时间从苏醒开始以秒计（`sim.t`，循环约 22 分 43 秒）。主要轨道与时间参数集中在 `site/js/astronomy.js`（`LOOP`、`schedule`）；事件位姿与随机序列在 `site/js/cycle.js`；投影、布局、镜头与避让在 `site/js/map.js` 与 `site/js/render3d.js`；动态效果与极轴标注在 `site/js/effects.js`；尾声画面在 `site/js/supernova.js`（太阳末段、早期热浪/日珥与爆发）与 `site/js/passage.js`（白光与面具）；太阳早期的表面明暗与顶点起伏在 `site/js/render3d.js`；合成参数在 `site/js/score.js`，合成与尾声调度在 `site/js/music.js`、`site/js/finale.js`，信号接收、发现标记与合奏编排在 `site/js/signalscope.js`（`arrangement`、`echoWorld` 等）；全图视角快照 `homeView`/`overview` 与视角恢复在 `site/js/map.js`、`site/js/controls.js`。相关脚本随站点静态文件分发，运行时不请求外部数据。

## 数据和模拟范围

下列资料含游戏剧情，建议游玩后再阅读。其中 Trifid 数据表、Eriksonn 模拟器与循环事件表均出自聚合网站 Lore Map（项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）；另参考 biligame 时间轴与 Outer Wilds Wiki。

- [Trifid 的太阳系数据表](https://docs.google.com/spreadsheets/d/18N8-L_x8c0Fk8-7kymO0dtDwOE3Qy4SFenQMlGvGa20) 提供初始位置、速度、轨道、天体尺寸和自转数据。主行星与太阳站采用圆轨道近似，周期根据轨道半径和太阳引力参数计算（`solarMu = 4e8`）。闯入者通过开普勒方程求解。量子卫星的各条轨道半径来自表格，具体相位与周期为近似值。
- [Eriksonn 的太阳系模拟器](https://www.desmos.com/calculator/cx2vcrh8sf) 用于核对轨道方向、初始相位、双星相对运动和太阳半径曲线。
- 深空卫星按 [Trifid 数据表 S 列](https://docs.google.com/spreadsheets/d/18N8-L_x8c0Fk8-7kymO0dtDwOE3Qy4SFenQMlGvGa20/edit#range=S1:S14) 的三维初始位置和速度计算极轨。轨道半径 26,000 米，周期 1,317.08 秒，镜头随公转朝向太阳。以升交点为 0°，循环开始时约为 345°，在 [Lore Map 记录的 03:21.279](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html) 附近经过 40°。页面按截图和 6.5 × 4.4 × 2.9 米的外形尺寸生成三维模型，零件细节、机身绕镜头方向的转角和信标闪烁频率为近似值。
- [循环事件表](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/calendar_timeloop.html) 用于确定可见事件时间。不同来源有出入时，可见变化采用事件表的时间。陌生者号的径向运动独立使用 [Lore Map](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html) 的距离公式：从 405 秒起以 0.2 m/s² 加速（`strangerDistance = 11894.5368659 + 0.1 × max(0, t − 405)²`）。太阳半径在 600–1260 秒间平滑扩张、1320–1330 秒收缩；1330 秒后的新星冲击波波前按 `wavefront` 记录的到达时刻分段插值。
- **信号镜与乐手对应**：天体/乐手/乐器的对应关系参考 [ludo.guide 探险家资料](https://www.ludo.guide/guide/outer-wilds/characters-builds/other-explorers)（废岩星为埃斯科 Esker；黑棘星与木炉星共用费尔德斯巴 Feldspar 的口琴与发现标记；量子卫星第六位置为所莱内姆 Solanum）；圆环准星、发现标记、隐藏信号引导以及远距离/七人合奏叠加的设计参考 [biligame 信号镜介绍](https://wiki.biligame.com/outerwilds/信号镜)。二者均为第三方游戏资料，权利归各自作者；具体角色、乐器与合奏规则见 [usage.md](usage.md#信号镜)。
- **音频来源**：独奏参考 `ref/audio/AudioClip/OW_TravelerTheme_*.wav`，末段参考 `ref/audio/10 - End Times.mp3`；这些录音与参考视频 `ref/final.mp4` 仅在本地保留、不随仓库分发，运行时不读取。`tools/score.py` 只分析上述 `ref/audio` 录音并生成 `site/js/score.js`，不读取 `final.mp4`；`ref/final.mp4` 不参与 `score.js` 参数，用于核对《End Times》的截取/淡出时机（87.5 秒等）与画面节奏，并作为 `renderNova()` 五段振幅包络断点的宽带测量来源（见 `site/js/music.js` 注释）。七人合奏的相对声部电平与进入/淡出编排（`arrangement`）在 `site/js/signalscope.js` 中人工设定，参照 Andrew Prahlow《Travelers’ encore》的合奏段，并非由 `score.py` 从音频提取。本项目不宣称官方授权、归属或背书，参考录音与视频的权利归原作者与权利人。详见[声音、信号与尾声](#声音信号与尾声)与 [README.md](../README.md#素材来源与权利声明)。
- 地壳碎裂、浮岛随风暴运动、探测器飞行与碎片漂移保留可重复的近似动画：碎空星碎裂/白洞喷出的随机序列与深巨星 4 座浮岛的风暴时序由 `cycle.begin()` 按每轮种子生成，同一轮内可反复回看；沙漏双星沙柱只由固定的 `schedule.sandStart`/`sandEnd`（120/1220 秒）控制，不含随机序列；软件回退时按 `geometry.js` 的程序几何重建移动网格，时间轴与事件时间不变。沙漏双星与沙柱共用同一深度层，沙流按与两颗星的前后深度相互遮挡（WebGL 与软件回退一致）；这是显示层的修正，不改变沙柱形成、沙流与退去的时序。眨眼功能不使用摄像头。

- **陌生者号入口与位置发现**：位置发现状态放在 `localStorage` 的 `outerwilds.discoveries.locations`（`locations` 只含 `stranger`），与 `outerwilds.signalscope.discoveries` 的音乐发现互不替代。首次在遮日异常处「靠近观察」调用 `discoverLocation('stranger')` 后，`controls.strangerKnown()` 为真：天体索引从 14 项变为 15 项（追加「陌生者号」），地图与索引名称由 `anomaly`「遮日异常」改为 `bodiesInfo.stranger`「陌生者号」。未发现位置前索引中没有陌生者号入口，深空卫星也不再提供「查看异常影像」跳转；首次由日面阴影点击或 `focusBody('stranger')` 进入。重置发现进度会同时清空 `discoveries`、`locations` 与两个 `localStorage` 键。
- **追踪高塔已移除**：碎空星高塔的 `hit`（900–1080 秒）、`arrival` 与坠落、白洞喷出仍按 `cycle` 的事件发生；但 `sim.followTower`、`effects.markTower`、`#towerJump`、从白洞站/碎空星跳转塔的 `replay(true)` 与高塔到达白洞时自动 `focusBody('white')` 均已删除。`replay()` 只按当前聚焦的天体跳到对应事件。

### 事件时间（`site/js/astronomy.js` 的 `schedule`）

| 时间（秒） | 可见事件 |
| --- | --- |
| 0–45 | 轨道探测炮发射，探测器飞离星图；清晨闪光与探测器光迹 |
| 120–1220 | 沙漏双星沙柱形成、沙流与退去 |
| 405 | 陌生者号启程并加速远离 |
| 408 / 420 | 太阳帆开始展开 / 完全展开 |
| 600 | 太阳开始扩张 |
| 690 | 太阳站被吞没（672 秒起在浏览模式中转到太阳背后） |
| 780 / 790 / 810 / 820 / 1230 | 陌生者号内景：大坝垮塌，洪水依次抵达低地、高塔与桥所在河段（高塔倾斜），以及高塔坠落 |
| 900–1080 | 碎空星高塔撞击时刻随机落在该区间；约 7–15 秒后经白洞喷出 |
| 1188 | 闯入者不再显示（接近近日点，冰面消融） |
| 1235.1 | 尾声开始：`finale.start = musicEnd − 87.5`（20:35.1）；环境音在约 3 秒内淡出，信号镜（含已解锁的合奏）静音，《End Times》开始播放 |
| 1260 | 太阳进入红巨星阶段 |
| 1320 | `collapse`：坍缩开始，倒计时归零并改为「循环末段」正计时；从坍缩到循环结束的尾声缓冲与《End Times》同时在播 |
| 1322.6 | `musicEnd`：《End Times》结束（22:02.6）；尾声缓冲已与其重叠 2.6 秒 |
| 1330 | `nova`：新星爆发（22:10），冲击波向外扩散 |
| 1351.564 起 | `whiteout − 2.25`：页面进入过场状态，界面淡出；`drawPassage` 自 1349.814 秒（`whiteout − 4`）起调用，太阳可见时白光在最后 1 秒内渐强 |
| 1353.814 | `whiteout = LOOP − 9.5`（22:33.814）：白光淹没画面；随后约 3.8 秒由白转黑 |
| 1357.614 | `mask = LOOP − 5.7`（22:37.614）：挪麦面具浮现；`eyeOpens = 4.26`，其后 4.26–4.62 秒上眼渐开并显出下一轮星图首帧（`preparePassage()` 在约 1361.87 秒起缓存）；1363.314 秒穿过眼孔并进入新循环 |
| 1363.314 | `LOOP`：循环结束，直接切换到下一轮全图 |

说明：碎空星岩块的实际撞击与到达时间、陌生者号内景洪水地标和浮岛风暴的延迟/周期带有每轮随机量；上表给出固定节点与取值范围。陌生者号的径向运动、深空卫星极轨、闯入者开普勒轨道与太阳/冲击波曲线为解析近似，其余行星与卫星以圆轨道与固定相位近似。尾声节点中，`whiteout = LOOP − 9.5 = 1353.814`，`mask = LOOP − 5.7 = 1357.614`，`musicEnd = 1322.6`；`End Times` 从 `1322.6 − 87.5 = 1235.1` 秒开始。`draw()` 在 `sim.t >= whiteout` 时改走白光/面具过场；`drawPassage` 自 `whiteout − 4` 秒起被调用，太阳可见时白光在最后约 1 秒内渐强，否则提前到约 4 秒渐变。`preparePassage()` 在 `mask + 4.26` 秒（约 1361.87 秒）起把新循环第 0 秒全图渲染并缓存为 `openingFrame`，`nomaiMask()` 的 `opening = smooth(4.26, 4.62)` 控制上眼菱形孔渐开并在孔中显示该画面；倒回阈值前会清空缓存。

## 太阳表面、热浪与聚焦亮度

- **早期对流（`render3d.js`）**：在红巨星阶段前，太阳网格的片元着色器以多层错流噪声表现翻涌的对流：`warpA`/`warpB` 扭曲 `cells`、`billows` 与 `crests`，并叠加亮脉络 `veins`；`drift = time × .078` 驱动整体流动，配色从暗红、橙到亮黄，`age = smooth(600,1260,t)` 后过渡到红巨星配色。顶点着色器在 `t ≤ 1240` 时给太阳球面叠加三种球面简谐起伏（`swell`、`counter`、`rise`，幅度 `.0065/.0032/.0018`）造成的径向伸缩，并在 1120–1240 秒间随 `1 − smoothstep(1120,1240,time)` 淡出；1240 秒后由原有的坍缩/不稳定性位移接管。
- **边缘热浪、流焰与日珥（`supernova.js` 的 `boilingCorona`）**：`corona()` 计算 `boiling = 1 − smooth(700,940,sim.t)`；`boiling > 0` 时在太阳网格之前叠加（因此会被太阳与前景天体遮挡）：径向暖光；4 层反向旋转的起伏光带（半径约 1.035–1.158 倍太阳半径）；26 道由 `rng(6047)` 生成、参数固定的流焰（角度、宽度、伸展、相位、速度与偏移）；以及 45 个锚定在太阳球面方向上的日珥（`surfaceAngles('sun')` + `focusRotation`；聚焦太阳并关闭相对朝向时随 `inspect` 转向）。日珥按 `(t × .054 + j × .618…) % 1` 各自升起又回落。`close = smooth(48,155,byId.sun.sr)`、`detail = mix(.42,1,close)`：远景只保留约 42% 的伸展与 62%–100% 的细节亮度，近景展开更高、更亮的流焰与日珥。
- **软件回退**：WebGL 2 的太阳表面使用上述 GLSL；软件路径的太阳表面沿用 `raster()` 中随 `t` 变化的逐顶点 `cell` 明暗（早期表面的像素变化见 `tests/run.cjs` 的 T 组），并共用同一 Canvas 的 `boilingCorona` 边缘热浪、流焰与日珥层。两条路径在早期都有可见的表面对流与边缘热浪。
- **聚焦亮度**：`map.drawSystem()` 不再按 `blend` 降低非聚焦天体的 `globalAlpha` 或 `brightness`；所有天体都以亮度 1 绘制（测试过滤出 `brightness` 为数值的天体，断言其数量 >2 且 `every(... === 1)`）。`blend` 仍用于镜头、投影与返回过渡；`#detail` 的显隐由聚焦/隐藏界面状态控制；右侧说明的深色衬底来自 CSS 的 `#detail:before` 径向渐变，不压暗场景。

## 声音、信号与尾声

所有声音由 Web Audio 在浏览器本地合成，运行时只读取站点内的 `site/js/score.js` 与代码中的频率、包络和调度参数；不请求外部音频，也不需要 `ref/`。参考录音与视频只用于本地分析和核对。

### 环境音

- 环境音是一个安静的七音和弦：基频为 73.42、110、146.83、220.3、277.18、329.63、440 Hz，每个声部叠加一条约 0.027–0.083 Hz 的慢速振荡器调制音量。
- 背景音量（`options.level`，默认 30%）决定 `backgroundBus` 的增益；环境音在该总线上的基准增益为 0.02。收听信号或合奏时，环境音随接收强度压低，最多降低约 75%（即最低约为原音量的四分之一）；压低量还乘以 `min(1, 音乐音量 / 30)`，所以音乐音量为 0 时环境音不会被压低。进入尾声时环境音在约 3 秒内线性淡出到 0（`updateAmbience` 在目标为 0 时 `linearRampToValueAtTime(0, now+3)`），回拨到尾声前或重新开始后恢复。

### 独奏、合奏与信号镜

- **声部与信号源**：`score.js` 保存 7 条独奏循环——余烬双星（切特，鼓）、废岩星（埃斯科，口哨）、碎空星（瑞拜克，班卓琴）、深巨星（加布罗，长笛）、黑棘星（费尔德斯巴，口琴）、量子卫星第六位置（所莱内姆，钢琴）、陌生者号（幽禁者，弦声）。即 **5 位探险家 + 2 位隐藏演奏者**；信号的物理源有 8 处（`sources = [...ids, 'timber']`）：七位演奏者的常规源，加上木炉星这一处与黑棘星共用费尔德斯巴口琴声部的源。`playerFor()` 把 timber 归到 dark、twins 归到 ember；发现标记与本地存档仍按 7 位演奏者计。
- **节拍与长度**：92 BPM，64 拍一个循环 = `64 × 60 / 92 ≈ 41.739 秒`；24 kHz 下为 1,001,739 个采样（`score.js` 中各声部 `length` 相同）。信号镜独奏时，7 条循环声部在同一个 `audio.currentTime + 0.02` 秒启动并设置 `loop = true`，因此彼此保持同步；暂停星图或拖动时间轴不会改变它们自带的节拍。合奏时则按编排在各自的拍点启动，只播放对应片段（见下）。
- **响度**：`renderSignals()` 先按 `ember .85、rock .62、brittle .76、giant .72、dark 3、sixth .47、stranger 1.02` 平衡独奏响度；七人合奏的相对电平为 `ember .274、rock .395、brittle .288、giant .321、dark .078、sixth .429、stranger .43`，由 `site/js/signalscope.js` 人工设定以参照 Andrew Prahlow《Travelers’ encore》的合奏段（并非 `tools/score.py` 从参考录音提取）。五位初始探险家全部发现后按钮才出现；合奏只创建已发现的声部：未发现的隐藏声部会被跳过，每发现一位隐藏演奏者就多一个声部；七人全部发现后标题变为 **Travelers’ encore**。
- **圆环准星与接收**：准星是圆环，颜色按当前峰值强度从白 `#fff`（无信号）经红 `#a85f5f`（中等）到绿 `#80fea6`（最强）平滑插值。接收不再由聚焦或悬停选定目标：`sources` 中每个源都按圆环准星到其投影轮廓的距离独立计算强度，近场半径 `range = max(36, min(W, H) × 0.09)`；靠近轮廓时渐强，移远后淡出，并受“是否有更靠前非信号天体”的静音间隔影响。多个源同时落在范围内时同时发声并按强度混合；同一演奏者的两处源（木炉星与黑棘星）取 `max`，不叠加。`view.z` 约 0.13 以下为远距离混音，0.13–0.40 之间平滑过渡；远距离只混入五位探险家的信号（`far` 仅对 `ember`、`rock`、`brittle`、`giant`、`dark` 生效），隐藏声部不参与；全图缩放最低 6%。
- **发现规则**：`!wide`（近场，`view.z ≥ 0.4`）且 `cursor && level === 1` 时把距离最近（`identifiedNear`）的源记为发现并写入 `localStorage` 的 `outerwilds.signalscope.discoveries`（逗号分隔的 7 个 ID）；聚焦或悬停不再自动发现，微弱/边缘强度也不会发现。所莱内姆：`observeMoon()` 在卫星于星图内时把 `lastMoon = unproject(q.original||q)`；卫星位于第六位置（`sim.moon===5`）且有 `lastMoon` 时令 `echoWorld=lastMoon`、`echoExpires=performance.now()+6000`，再以 `screenPoint(inView(project(...echoWorld)))` 得到回声点（`sr = 14`）；卫星回到任意可见位置时清空 `echoWorld`/`echoExpires`。以后每次再进入第六位置，都会在上一可见位置重新生成回声。`updateGuide()` 在 `echoWorld && performance.now()<echoExpires && available('sixth')` 时显示 `#echo` 光晕；`#signalHint` 仅在光晕可见、信号镜未开启且 `sixth` 未发现时显示纯文字（不可点击，`pointer-events:none`）。光晕与提示各持续约 6 秒；已发现后仍会留下 6 秒光晕，但不再显示提示。6 秒后 `echo` 数据仍在（直到卫星离开第六位置），近场对准原位仍可收听并识别。准星落在回声上（`onEcho`）时按近场处理并记为 `sixth`。幽禁者：`available('stranger')` 在陌生者号可见（含部分遮日）时为真；未进入近景时强度 ×0.18、低通 400 Hz，进入近景后低通 9000 Hz。`discover('stranger')` 只在信号镜开启并识别到 `level === 1` 时发生，未开镜进入近景不会记录发现。合奏不会增加发现进度。
- **合奏编排**：`arrangement` 以 92 BPM 的拍为单位记录 `[入场, 淡出开始, 结束]`：班卓琴 `[0,344,352]`、口琴 `[32,288,308]`、长笛 `[64,256,288]`、鼓 `[96,264,300]`、口哨 `[128,312,320]`、钢琴 `[160,256,280]`、弦乐 `[192,256,296]`。班卓琴先起，其余每 32 拍（约 20.87 秒）加入；各声部到自己的淡出拍开始淡出。合奏固定到 352 拍（`352 × 60 / 92 ≈ 229.57 秒`，约 3 分 50 秒）由班卓琴的结束事件停止；未发现的隐藏声部跳过，合奏长度不变。开关信号镜不重新调度合奏（保持音频时钟上的进度）；再次点击合奏按钮或结束后停止。环境音压低强度取信号镜接收峰值与合奏开关（合奏按 1 计）；进入尾声时全部为 0。
- **位置发现与音乐发现分离**：位置状态存放在 `localStorage` 的 `outerwilds.discoveries.locations`（`locationIds=['stranger']`、`locations` Set）。`discoverLocation('stranger')` 由「靠近观察」调用，只写位置状态；`hasLocation('stranger')` 才让天体索引出现陌生者号条目并把星图/索引名称从「遮日异常」改为「陌生者号」，但不点亮幽禁者的音乐标记。`discover('stranger')` 只写音乐发现集合；`hasDiscovered('stranger')` 为真后才显示幽禁者的菱形与姓名。`resetDiscoveries()` 同时清空两个集合与两个 `localStorage` 键，`showUnlock()` 随后调用 `syncDiscoveryState()` 更新目录与名称。
- **发现进度、标记与重置**：两组发现状态跨循环、刷新与重新打开保留；禁用本地存储时仅保存在当前页面内存。发现标记渲染在 `#discoveries`（波形上方）与 `#signalList`（天体索引）两处：圆形为五位初始探险家，菱形为两位隐藏演奏者（`.secret`）。未发现的隐藏演奏者 `marker.hidden = true`、文字为空、无 `aria-label`（没有问号占位）；被发现后才显示标记、姓名与 `.found`。`options.hideMarks`（默认 `false`）只隐藏标记显示，不清除进度。`resetDiscoveries()` 会先结束正在播放的合奏，再清空 7 个 ID、位置状态与对应的 `localStorage`；按钮 `#ensemble` 在五位初始探险家未集齐时保持隐藏，集齐后标题为 `Travelers`，七人全发现后为 `Travelers’ encore`。

### 尾声：End Times、坍缩、超新星与面具

- **时间表**：`finale.start = musicEnd − 87.5 = 1322.6 − 87.5 = 1235.1`（20:35.1）；`collapse = 1320`；`musicEnd = 1322.6`（22:02.6）；`nova = 1330`（22:10）；`whiteout = LOOP − 9.5 = 1353.814`（22:33.814）；`mask = LOOP − 5.7 = 1357.614`（22:37.614）；`LOOP = 1363.314`。完整节点见[事件时间](#事件时间sitejsastronomyjs-的-schedule)。
- **End Times 截取**：参考视频 `ref/final.mp4` 的开头对应原曲约第 9.42 秒；按视频中音乐淡出的位置，截取原曲前 **87.5 秒**（24 kHz 下 2,100,000 个采样），末尾 1.85 秒做平滑淡出。`musicScore.endTimes.length` 即 87.5 秒。`End Times` 从 1235.1 秒播放到 1322.6 秒；从 `collapse` 到 `LOOP` 的 43.314 秒尾声缓冲（1320 起）与其重叠 2.6 秒，对应原曲淡出与坍缩开始的重叠。
- **坍缩与新星**：`renderNova()` 生成 43.314 秒立体声缓冲（`collapse` = 1320 秒至 `LOOP` = 1363.314 秒；相对 `nova` = 1330 秒的偏移为 −10 至 +33.314 秒，即覆盖爆发前 10 秒与爆发后至循环结束）。以 1330 秒为界，前段包含吸气/下压、压力、风声、余烬等分频段噪声包络，以及 48、85、205、395 Hz 等带通噪声；新星冲击后叠加 46 Hz 冲击、94 Hz 扫频、噪声与碎裂声。爆发前约 0.5 秒近乎无声。其中 inward/suction/pressure/wind/embers 五段振幅包络的线性断点据 `ref/final.mp4` 的宽带测量设定（见 `music.js` 注释）；声音与白光在同一时间段内独立合成。
- **面具与循环**：`mask = 1357.614` 起叠加约 40.8 Hz 及泛音（81.6、122.4、65、488.8 Hz 等）的低鸣，从 −0.4 秒渐入，5.55–5.7 秒淡出；5.14–5.56 秒加入一口吸气声。它与 `passage.js` 的眼孔对齐：`eyeOpens = 4.26`，4.26–4.62 秒上眼渐开，并在菱形孔中显示 `preparePassage()` 缓存的下一轮第 0 秒全图首帧（`t=0`、`moon=3`、`homeView`、无聚焦）；1363.314 秒（距面具 5.7 秒）穿过眼孔并直接进入新循环，无记忆回放。
- **调度**：`finale.js` 以音频时钟锚定 `sim.t` 与倍速。1× 时每个 cue 是一个连续 source；非 1× 时以 0.125 秒短片段按原速拼接并交叠 0.025 秒，只改变速度、保持音高。暂停或离开尾声会停止 source，恢复后重新锚定；时钟漂移超过 0.12 秒或拖动时间轴时重新对齐。尾声只输出到 `backgroundBus`（受总开关与背景音量控制，不受音乐音量影响）；进入尾声后 `musicBus` 为 0、合奏按钮禁用。首次进入或直接跳入尾声时按需合成，可能短暂等待；回拨到 1235.1 秒之前会恢复环境音与信号镜/合奏。
- **参考与近似**：`ref/final.mp4` 只作视觉、节奏与 `renderNova()` 包络断点的参考，运行时不读取。为保留整轮约 22 分 43 秒的时长并展示更远的轨道，星图中的光浪比参考录像多传播约 6 秒；面具段约 5.7 秒。波前、面具与音效均为程序模拟，不是录像或原曲的逐帧还原。参考录音与视频不入库，权利说明见 [README.md](../README.md#素材来源与权利声明)。

### 合成参数与来源

- `tools/score.py` 用 NumPy 与 FFmpeg 从参考录音生成 `site/js/score.js`：独奏读取 `ref/audio/AudioClip/OW_TravelerTheme_*.wav`（`ember`→drums、`rock`→whistling、`brittle`→banjo、`giant`→flute、`dark`→harmonica、`sixth`→piano、`stranger`→newtraveler 061021 AP），末段读取 `ref/audio/10 - End Times.mp3`；解码为 24 kHz 立体声并取 mid/side，按各乐器不同的 hop（10–22 ms）与最大谐波数做短时傅里叶分析，将每帧主要峰值保存为频率（0.2 Hz 单位）、电平（dB 索引）和相位，另按约 1.2–2.6、2.6–5.3、5.3–11 kHz 三个频段保存噪声包络。
- `music.js` 用加性合成重建：余弦查找表累加各分音，重叠 2×hop 的升余弦窗平滑衔接；分频段噪声由固定种子随机噪声经 1770、3700、7550 Hz 带通滤波生成，并按三频段包络调制；最后以 mid ± side 还原立体声。每 16 帧在耗时超过阈值时让出事件循环，以保持页面响应。
- **近似与限制**：合成依据参考录音测得的参数近似重建，保留音高滑动、泛音、力度与立体声变化，但并非原录音；角色/乐器对应与信号叠加参考上述 ludo.guide 与 biligame 资料。参考音轨为 Andrew Prahlow 的《Outer Wilds》配乐与《Travelers’ encore》，权利归原作者及权利人；本项目不宣称官方授权或归属，参考录音与视频不随仓库分发。

## 方位与自转

- `Proxy_HGT.fbx` 中余烬双星位于局部 Z 轴的 +250 米处，灰烬双星位于 −250 米处；两星共用 Y 轴方向。转换时已经保留灰烬双星节点的 90° 旋转。网页将模型的初始连线对准模拟器给出的初始位置，随后分别计算互绕和自转。沙柱半径沿用原模型沿轴采样的轮廓。浏览模式只沿两星连线拉开间距。软件回退时按同一坐标约定与沿轴采样的沙柱轮廓，用 `geometry.js` 重建双星与沙柱网格。
- [Trifid 数据表第 10 行](https://docs.google.com/spreadsheets/d/18N8-L_x8c0Fk8-7kymO0dtDwOE3Qy4SFenQMlGvGa20/edit) 给出余烬双星 +0.05、灰烬双星 +0.07、木炉星 −0.01、碎空星 +0.02、空心灯 −0.2 rad/s。网页将这些值换算为渲染坐标中的角度（`spin`），废岩星则始终以同一面朝向木炉星。深巨星、黑棘星和量子卫星没有额外的整体自转，云层仍会流动。
- 校验方向时，木炉星相邻两次日出相隔约 415.9 秒，灰烬双星上同一经线朝向余烬双星的间隔约 145.7 秒，与 [Lore Map 的日出和双星对齐记录](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html) 相符。白洞站的转速在两个来源中不同，采用数据表的 0.15 rad/s，与 41.89 秒的自转周期一致。
- 资料没有给出全部天体在循环开始时的地表朝向。木炉星、碎空星和黑棘星保留了为展示地貌选定的初始经度，见 `site/js/astronomy.js` 中的 `displayLongitude`。普通行星自转轴按轨道面法线处理。太阳站两舱连线垂直于黄道面，较大舱室在北侧，两座尖端随公转始终朝向太阳；探测炮、陌生者号和彗尾使用单独的近似姿态。量子卫星的轨道平面和方向也仍是简化处理。
- **投影与布局**：全图采用平行投影；聚焦时平滑切换到透视投影，镜头焦距取 `max(0.5 × max(W,H), 0.68 × min(W,H))`，常见宽屏的水平视场约 90°（1440×840 时 `invF × W = 2`，即 2·atan(1) = 90°）。全图缩放范围为 6%–900%；近景另有缩放倍率与相机距离。轨道相位与显示布局分离：默认真实轨道距离模式使用统一米制换算（`38 米 = 1 单位`），不做避让；关闭后进入浏览模式，为可读性放大天体、缩小相邻天体组并挪开彗星/遮挡（见 `map.js` 的 `fitGroups`、`separate`）。两种模式的轨道相位、时间轴与事件完全一致。
- **连续旋转与深度**：`view.pitch` 不设上限，`elevation = asin(base) + view.pitch`、`tilt = sin(elevation)`、`depthCos = cos(elevation)`，因此可连续越过极点、`depthCos` 也可为负；`unproject()` 同时用屏幕位置与深度反解世界坐标，使拾取与画面一致。轨道带与天体共用深度：WebGL 路径中轨道带受深度缓冲遮挡，软件路径采样瓦片 z 缓冲；穿过天体时只露出近侧，内部和背侧被表面遮挡。深空卫星信标同样按深度遮挡。
- **聚焦与星空**：背景星空是独立的视觉层，随总览视角与开启「相对朝向」的聚焦旋转一起重投影；平移、缩放或关闭「相对朝向」单独转动模型时星空保持不动。「聚焦时显示在最前」只改变绘制/拾取顺序与深度测试范围，不改变布局、遮挡与深度计算。碎空星近景的黑洞引力透镜是局部画面采样近似（见 [architecture.md](architecture.md) 第 6 节）。

## 视角恢复、缩放与遮挡

- **首次聚焦前视角**：`homeView = {yaw:0,pitch:0,z:1,dx:0,dy:0,dz:0,shiftX:0,shiftY:0,perspective:0}` 是默认全图；`view` 初值由它复制，`overview` 最初也指向它。进入聚焦前（`!sim.focus` 时调用 `focusBody()`）会把当时的 `goal` 快照到 `overview`；之后切换聚焦目标不会覆盖这份快照。点空白处、关闭按钮、按 `Esc`、近景中点击缩放百分比、眨眼或目标不可见自动退出时调用 `leaveFocus()`：把 `goal` 恢复为 `overview`，用最短角度把 `view.yaw/pitch` 接回快照，并清除聚焦/内景/极轴等状态，于是回到首次聚焦前的角度、平移与缩放。`reset()`（「重置视角」、`Home`、全图按 `Esc`）先把 `overview` 设回 `homeView` 再退出，因此回到默认全图；`restartLoop()` 也会回默认全图。
- **缩放与平移**：总览 `view.z` 范围为 0.06–9。缩放不会改变主拖动：左键拖动在所有缩放级别都是旋转，平移只由 `Shift + 拖动` 或非左键触发（`panning = e.shiftKey || e.button !== 0`），不再在放大到 100% 以上后自动改为平移。
- **深度遮挡**：轨道带、悬停四角选中框与天体共用深度；选中框以 `scene3D.track()` 在候选人中心平面上的四段圆弧绘制，前后关系与天体一致（WebGL 与软件路径均按深度遮挡）。WebGL 路径中，探测器发射的紫色光晕与尾焰在模型之前绘制，由深度缓冲遮挡；超新星的光浪等离子体用 `gl_FragDepth` 参与深度测试，光晕与粒子画在模型之下；软件路径的等离子体以 Canvas 近似，光晕与粒子按 `frontBodies()` 算出的前景天体轮廓裁切。太阳日珥锚定在太阳球面，随视角与太阳（含太阳局部旋转）转动并在升起后回落；早段的边缘热浪、流焰见上一节。
- **陌生者号日面阴影**：`layout()` 在 `(front && 与太阳投影重叠) || sim.focus || blend` 时加入陌生者号；`positionCamera()` 中 cloaked 的可见性要求它位于太阳前方、太阳可见且与日面相交，因此允许部分遮日。`hit()` 只要在阴影中心 `max(18, sr+7)` 像素内即返回 `stranger`（不要求点在太阳圆盘内），所以阴影及其外沿可点选；`draw()` 仍把黑盘裁剪在太阳圆内。

## 待办

- [ ] 找到深巨星内部模型后，按实际地形替换程序生成的浮岛、植被、建筑与极地高塔，并检查水线、运动轨迹和风暴遮挡。
- [ ] 对照内部场景补齐水下结构。数据表里的深度参数已保留（`GD` 中的 `terrainTop`、`terrainBottom`、`current`、`barrier`、`coralTop`、`coralBottom` 等），目前透明度观察范围到海面为止。

## 延伸阅读

以下资料包含游戏剧情，建议游玩后再阅读。

[游戏时间轴](https://wiki.biligame.com/outerwilds/时间轴) · [太阳站](https://wiki.biligame.com/outerwilds/太阳站) · [轨道探测炮](https://wiki.biligame.com/outerwilds/轨道探测炮) · [碎空星](https://outerwilds.fandom.com/wiki/Brittle_Hollow) · [深巨星](https://outerwilds.fandom.com/wiki/Giant%27s_Deep) · [闯入者](https://outerwilds.fandom.com/wiki/Interloper) · [陌生者号](https://outerwilds.fandom.com/wiki/Stranger) · [探险家资料](https://www.ludo.guide/guide/outer-wilds/characters-builds/other-explorers) · [信号镜](https://wiki.biligame.com/outerwilds/信号镜)
