**剧透警告：文档内容包含《Outer Wilds》与《Echoes of the Eye》剧透。**

**Spoiler warning: The document contains spoilers for ***Outer Wilds*** and ***Echoes of the Eye***.**

# 星际拓荒 · 三维太阳系星图

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-online-brightgreen.svg)](https://daazb.github.io/ow-solar/)
[![CI](https://github.com/DAAZB/ow-solar/actions/workflows/ci.yml/badge.svg)](https://github.com/DAAZB/ow-solar/actions/workflows/ci.yml)

非官方同人三维太阳系星图：WebGL 2 绘制天体、光照、云层、轨道与沙柱，模拟 22 分钟循环，可离线运行；环境音、信号镜、合奏与循环尾声的声音由 Web Audio 在本地合成，默认开启。

本项目与 Mobius Digital 及发行商无隶属关系；本项目遵循 [Mobius Digital 同人内容政策](https://www.mobiusdigitalgames.com/fan-content-policy.html)。

## 在线预览

<https://daazb.github.io/ow-solar/>

![预览](docs/images/preview.jpg)

## 主要特性

- **交互式三维星图**：拖动旋转（放大后左键仍旋转，Shift 拖动平移）、滚轮/按钮缩放、天体索引、单击跟随；全图采用平行投影，聚焦时平滑切换到透视近景（常见宽屏的水平视场约为 90°）。轨道、悬停选中框与天体按深度互相遮挡，轨道线穿过天体时只露出近侧。聚焦时可直接点选画面中的其他可见天体；聚焦只改变镜头与主体位置，周围天体仍保持原亮度，右侧说明文字保留深色衬底。退出聚焦时（点空白处、关闭按钮或按 `Esc`）会恢复进入近景前的角度、平移与缩放，「重置视角」/`Home` 回到默认全图。默认真实轨道距离（按米制比例显示），可切换为便于浏览的间距；支持全屏与移动端。
- **界面与显示选项**：默认简体中文，齿轮菜单可切换 English（保留当前时间、视角与聚焦目标）；可独立开关天体名称、轨道、自转轴与两极、聚焦时显示在最前、真实轨道距离、反转拖动旋转、聚焦时保持相对朝向、闲置时隐藏界面与隐藏发现标记；支持星空亮度调节与重置发现进度。自转轴与两极、聚焦时显示在最前、隐藏发现标记默认关闭，真实轨道距离、反转拖动旋转、聚焦时保持相对朝向与闲置时隐藏界面默认开启。
- **隐藏界面与移动端**：闲置约 5 秒自动隐藏四角控件、详情、名称与极点标记，移动鼠标或触摸即可恢复；按 `H` 可手动隐藏界面并保持隐藏，再按 `H` 恢复。手机竖握时整张星图、文字与控件一起顺时针旋转 90°，按横屏方向操作；横握时直接使用横屏布局。
- **22 分钟循环**：公转、自转与可见事件（太阳变化、碎空星碎裂、深巨星风暴、探测器发射、陌生者号、量子卫星、深空卫星等）；支持暂停、0.25×–60× 倍速、时间轴拖动与重新开始。
- **声音**：默认开启。右上角扬声器可一键全部静音，再次点击按原音量恢复；设置中的「背景音量」控制环境音、《End Times》、太阳坍缩、超新星与面具转场音效，「音乐音量」控制信号镜与五至七人的合奏，两项均默认为 30%。常驻环境音的基础增益为 0.02；进入尾声时环境音在约 3 秒内淡出，回拨或重新开始后恢复。浏览器限制自动播放时，首次点击或按键后即可听到声音；页面不可见时自动挂起。
- **信号镜**：点击右上角单筒望远镜按钮或按 `S` 开关，移动圆环准星收听乐声。圆环无信号时为白色，随信号增强转为红色（中间强度）再到绿色（最强）；只要信号源落在准星范围内就会按距离发声，多个信号源同时发声并混合，不再由聚焦或悬停指定声源。在近场（`view.z ≥ 0.4`，即缩放不低于 40%）把准星直接压在天体上才会记为发现并显示角色名；更低缩放下的远距离混音只收听、不记发现（回声指引除外）。环境音会自动压低（最低约降至原音量四分之一）。在全图中对准太阳并缩小星图（最低 6%）直到五路信号进入范围，可听见五人合奏。木炉星与黑棘星共享费尔德斯巴的口琴声部与发现标记。量子卫星每次前往第六位置时，都会在原位留下约 6 秒的淡紫色光晕；未识别时还有同样持续 6 秒的纯文字提示「未识别的信号」（不可点击，需按 `S` 或点望远镜开镜）。光晕消失后，只要卫星仍在第六位置，在近场对准原位仍可收听；未发现前不显示隐藏演奏者的菱形标记与姓名。[寻找隐藏信号的方法](docs/usage.md#信号镜)含剧透。
- **发现标记、陌生者号与合奏**：信号镜波形上方和天体索引下方会显示七位演奏者的发现标记（圆形为五位初始探险家，菱形为两位隐藏演奏者）；未发现的隐藏演奏者不显示标记与问号，被发现后才出现姓名与标记。齿轮菜单可隐藏标记或重置发现进度。陌生者号的位置发现状态单独记录在 `localStorage` 的 `outerwilds.discoveries.locations` 中：首次点击日面阴影并「靠近观察」后，它才会出现在天体索引中并显示「陌生者号」；此前星图标注为「遮日异常」。这不会发现幽禁者；只有信号镜开启并在陌生者号近景识别弦声，才写入 `outerwilds.signalscope.discoveries`。两种状态都跨循环保留，点「重置发现进度」会一并清除。五位初始探险家全部发现后，右上角才会出现 **Travelers**；点击从头演奏一次（约 3 分 50 秒），班卓琴先开始，各声部约每 21 秒（32 拍）依次加入并在尾声淡出，只包含已发现的声部。每发现一位隐藏演奏者，合奏就多一个声部；七人全部发现后按钮变为 **Travelers’ encore**。发现进度跨循环保留，并写入 `localStorage`（禁用本地存储时只在当前页面内有效）。
- **太阳表面与热浪**：在进入红巨星阶段前，太阳表面已有实时翻涌的多层对流、缓慢呼吸般的球面起伏与明暗滚动的热浪；靠近观测时能看到边缘的等离子流焰，以及锚定在太阳球面、升起又回落的日珥，远景会自动收敛外沿细节。
- **循环尾声**：循环进度约 **20 分 35 秒** 时进入尾声，环境音在约 3 秒内淡出，信号镜与合奏静音，《End Times》接替播放；约 **22:10** 蓝白色超新星爆发，光浪随扩张按球面深度吞没天体，光晕与粒子按深度被前景天体遮挡。约 **22:38–22:43** 透过挪麦面具上方的发光眼孔可见下一轮星图，穿过眼孔即开始新循环。太阳表面、冲击波、粒子与面具均实时绘制，运行时不读取视频；总开关关闭或背景音量为零时尾声静音。
- **近景观测**：自转轴与两极、碎空星黑洞引力透镜、沙漏双星整体/单星、深巨星云层透明度、轨道探测炮/探测器（WebGL 下发射光晕与尾焰会被前景遮挡）、深空卫星角度读数与按深度遮挡的信标（不再提供「查看异常影像」）、量子卫星拍照/眨眼、陌生者号（在日面阴影处点击并「靠近观察」后完成位置发现，之后可从索引进入；含「查看环内」，太阳前阴影可点击，部分遮日也可命中）；沙柱与沙漏双星共用深度层，按前后关系相互遮挡。白洞站与碎空星不再提供「追踪高塔」，高塔被卷入白洞后也不会自动切换聚焦，高塔坠落与喷出仍会发生。
- **模型与回退**：主要天体与探测器使用 13 份 FBX 与 `Nomai_Probe.glb` 转换的网格与采样颜色；太阳、沙柱、海面、浮岛与环内场景等由脚本生成；WebGL 2 不可用时回退到程序几何与软件渲染。
- **离线与兼容**：无自动外部请求、无构建步骤，运行时不需要 `ref/` 或参考录音；支持减少动态效果自动暂停、全屏降级与页面隐藏时挂起声音。

## 快速开始

入口：`site/index.html`。

- **直接打开**：双击 `site/index.html`。
- **本地服务**：`npm run serve` 后访问 <http://127.0.0.1:8080/>；端口可用 `PORT` 或参数指定。
- **Python**：仓库根目录运行 `python -m http.server 8000` 后访问 `http://localhost:8000/site/`；或进入 `site/` 后访问 `http://localhost:8000/`。
- **单文件离线页**：`npm run build:single` 生成 `dist/ow-solar.html`（已忽略）。

## 操作

- 拖动旋转（全图与近景均可连续越过极点；放大后左键仍旋转，Shift 拖动才平移）、滚轮/加减号缩放（全图最低 6%）；单击天体或名称跟随，聚焦时也可直接点选其他可见天体；聚焦只改变镜头与主体位置，周围天体保持原亮度（说明面板仍有深色衬底）。退出聚焦（点空白处、关闭按钮或 `Esc`）恢复进入近景前的角度、平移与缩放，「重置视角」/`Home` 回到默认全图。
- 左下角为倒计时与末段正计时，点击可拖动进度条或重新开始；旁边可暂停与切换 0.25×–60× 倍速。尾声跟随暂停、跳转与倍速，回拨到尾声之前可恢复信号镜与合奏。
- 右上角扬声器控制全部声音；齿轮菜单调整语言、名称、轨道、自转轴与两极、聚焦时显示在最前、真实轨道距离、反转拖动、相对朝向、闲置时隐藏界面、隐藏发现标记、星空亮度、背景音量与音乐音量，并可重置发现进度。
- 闲置约 5 秒自动隐藏界面，移动鼠标或触摸即可恢复；按 `H` 手动隐藏/恢复。手机竖握时整页顺时针旋转 90°，按横屏方向操作。
- 键盘支持：空格暂停、方向键旋转、`Home` 回到默认全图、`B` 眨眼、`S` 信号镜、`H` 隐藏/恢复界面、`+`/`-` 缩放；`Esc` 关闭面板，聚焦时恢复进入近景前的视角、全图时重置视角。

完整操作、声音设置、信号镜与尾声说明见 [docs/usage.md](docs/usage.md)。

## 项目结构

```text
ow-solar/
├─ site/              入口与源码（Pages 发布目录）：index.html、map.css、js/*.js（16 个脚本）
├─ docs/              usage.md、simulation.md、architecture.md、images/preview.jpg
├─ tools/             bake.py、fbx.py、score.py、bundle.mjs、serve.cjs、requirements.txt
├─ tests/             run.cjs（Playwright，A–T 20 组；`--smoke` 精简）、layout.cjs（离线布局）
├─ .github/workflows/  pages.yml、ci.yml
├─ README.md  LICENSE  package.json  .gitignore  .gitattributes
├─ dist/              单文件构建输出（已忽略）
└─ ref/               本地模型与参考音频（已忽略，仅供烘焙与生成声音参数）
```

## 开发与测试

需要 Node.js 20+ 与 Playwright（`npm install`、`npx playwright install chromium`）；烘焙另需 Python 3.10+、NumPy、Pillow；重新分析音频另需 NumPy 与 FFmpeg。

| 命令 | 作用 |
| --- | --- |
| `npm run serve` | 本地服务 `site/`：<http://127.0.0.1:8080/> |
| `npm test` | 完整浏览器回归 A–T 共 20 组（站点入口、深空卫星、双星与沙柱遮挡、深巨星云层、探测炮、陌生者号、量子卫星、控件、循环逻辑、设置与语言、软件回退、信号镜与 Travelers、隐藏信号与七人 encore、尾声与声音控制、过场画面、末段遮挡与探测器深度、交互相机与 hover 深度、信号发现设置、剧透与发现状态、太阳热浪与去聚焦暗化）；不写截图/报告，建议本地运行 |
| `npm run test:smoke` | CI 精简浏览器回归 A、B、I、K 共 4 组（站点入口、深空卫星、循环逻辑、软件回退），本地实测约 10–15 秒，CI 无 GPU 环境更慢 |
| `npm run test:offline` | 纯 Node 离线布局回归：网格包络、投影净空、极轨、双星间距与跳变 |
| `npm run build:single` | 生成 `dist/ow-solar.html` |
| `python tools/bake.py` | 由本地 `ref/` 重新生成 `site/js/proxies.js` |
| `python tools/score.py` | 由本地 `ref/audio` 重新分析并生成 `site/js/score.js`（需 NumPy 与 FFmpeg） |

- **烘焙**：原始 FBX/GLB/贴图不入库：13 份 FBX 放 `ref/Proxies/Proxy_<key>.fbx`、`Nomai_Probe.glb` 放 `ref/` 下，运行 `python tools/bake.py` 输出 `site/js/proxies.js`；无 `ref/` 时站点、测试与离线布局回归仍可运行。
- **声音参数**：`python tools/score.py` 读取 `ref/audio/AudioClip/OW_TravelerTheme_*.wav` 与 `ref/audio/10 - End Times.mp3`，输出 `site/js/score.js`；参考录音与 `ref/final.mp4` 仅本地保留、不入库，运行时无需 `ref/`。`site/js/score.js` 与 `site/js/proxies.js` 都是生成文件，已在 `.gitattributes` 标记 `linguist-generated=true -diff`，请勿手改。
- **CI 与 Pages**：`.github/workflows/ci.yml` 在推送/PR 到 `main` 时运行离线布局回归 `test:offline` 与精简浏览器回归 `test:smoke`（A/B/I/K）；完整 A–T 请在本地运行 `npm test`。`pages.yml` 将 `site/` 部署到 GitHub Pages（首次启用需将 Settings → Pages 的 Source 设为 **GitHub Actions**）。

## 素材来源与权利声明

- **模型来源**：13 份 FBX 代理模型来自 Reddit 帖子 [Outer Wilds 3D Models](https://www.reddit.com/r/outerwilds/comments/1oadfjb/outer_wilds_3d_models/)；`Nomai_Probe.glb` 出自网站 Lore Map（项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）。`site/js/proxies.js` 中的网格与采样颜色由上述模型转换而来；原始模型与完整贴图不入库；模型与转换数据的权利归原作者及发行方所有，**不属 MIT 许可覆盖范围，不得用于商业用途**。
- **数据与设定来源**：Trifid 数据表、Eriksonn 模拟器与循环事件表均出自网站 Lore Map（项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）；另参考同一站点的 [Lore Map 页面](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html)、[biligame 时间轴](https://wiki.biligame.com/outerwilds/时间轴) 与 [Outer Wilds Wiki](https://outerwilds.fandom.com/wiki/Outer_Wilds_Wiki)。信号镜与合奏的天体/乐手对应参考了 [ludo.guide 探险家资料](https://www.ludo.guide/guide/outer-wilds/characters-builds/other-explorers)，信号叠加设计参考了 [biligame 信号镜介绍](https://wiki.biligame.com/outerwilds/信号镜)。各表/页面的直接链接与近似处理见 [docs/simulation.md](docs/simulation.md)，第三方资料权利归各自作者。
- **音频来源与权利**：环境音、七个独奏声部、《End Times》以及坍缩、超新星爆发与面具转场的声效均由网页在本地用 Web Audio 合成，不加载外部音频文件。`site/js/score.js` 中的振荡器频率、强度、相位与分频段噪声包络由 `tools/score.py` 从本地参考录音分析得到：独奏参考 `ref/audio/AudioClip/OW_TravelerTheme_*.wav`，末段参考 `ref/audio/10 - End Times.mp3`（Andrew Prahlow 为《Outer Wilds》创作的配乐）；`tools/score.py` 只分析 `ref/audio` 中的录音，不读取视频。参考视频 `ref/final.mp4` 不参与 `site/js/score.js` 的参数生成，用于核对《End Times》的截取与淡出时机（87.5 秒等）；`renderNova()` 中 inward/suction/pressure/wind/embers 五段振幅包络的断点则据该视频的宽带测量设定（见 `site/js/music.js` 的注释与包络定义）。七人合奏的相对声部电平与进入/淡出编排由 `site/js/signalscope.js` 人工设定，参照 Andrew Prahlow《Travelers’ encore》的合奏段，并非由 `tools/score.py` 提取。这些参考录音与视频仅本地保留、不入库，运行时无需它们；本项目与原作者、发行方无隶属关系，也不表示获得其授权、认可或背书。参考录音、原曲与视频的权利归原作者及权利人所有，**不属 MIT 许可覆盖范围**；环境音等不依赖参考素材的原创合成音频按 MIT 提供；`site/js/score.js` 的参数、由参考录音导出的合成音频，以及 `renderNova()` 中依据该视频宽带测量设定分段包络的尾声音效，仅就本项目可授权部分按 MIT 提供，不包含原曲、录音或游戏 IP，也不保证可脱离本项目单独商用。
- **原创内容与许可**：本项目原创、且不含第三方或游戏衍生内容的代码、文档、界面文案与脚本生成数据统一按 [MIT 许可](LICENSE) 提供（© 2026 DAAZB）。含游戏模型/场景/角色（如挪麦面具、陌生者号、太阳）的截图与程序生成美术仅按现状供本项目展示；`site/js/proxies.js` 模型数据、Outer Wilds 名称与知识产权、社区数据来源，不属本项目可单独授权范围，**不适用 MIT**，不得商用。`site/js/score.js` 中由参考录音分析得到的参数及其合成音频，以及 `renderNova()` 中依据 `ref/final.mp4` 宽带测量设定分段包络的尾声音效，仅就本项目可授权部分按 [MIT 许可](LICENSE) 提供：不包含原曲、录音或游戏 IP，受第三方权利约束的部分不适用 MIT，也不保证可脱离本项目单独商用。文中“非商业”仅指本项目及第三方内容，**不限制 MIT 原创内容的商业使用**；涉及第三方内容须另行取得授权，且不得暗示官方背书。
- **侵权删除**：如你是权利人并认为内容侵权，请通过 [Issues](https://github.com/DAAZB/ow-solar/issues) 或邮箱 `<zbo2000@qq.com>` 联系；核实后我们会尽快移除或停用相关内容。本项目遵循 [Mobius 同人内容政策](https://www.mobiusdigitalgames.com/fan-content-policy.html)。
- **参与贡献**：欢迎 Issue / PR；勿提交原始 FBX、GLB、贴图、参考录音、视频或未授权素材；原创贡献按 MIT，第三方素材须先确认授权。

## 文档

[使用说明](docs/usage.md) · [数据与模拟范围](docs/simulation.md) · [架构与实现](docs/architecture.md) · [许可证](LICENSE)

## English Overview

Unofficial fan-made interactive 3D map of the Outer Wilds planetary system, built with WebGL 2 as an offline-first static site and published on a non-commercial basis. The non-commercial statement describes the project itself and its third-party/game-derived content; original project content is MIT-licensed and MIT-licensed original code/docs may still be used commercially; third-party/game-derived content is excluded.

- **Live preview:** <https://daazb.github.io/ow-solar/>
- **Rendering:** meshes and sampled colors come from 13 proxy FBX files and `Nomai_Probe.glb` (`site/js/proxies.js`); the Sun, sand columns, sea, islands, the Stranger interior and other geometry are generated by `site/js/geometry.js`. Orbits, hover brackets and bodies share depth, so near geometry hides far geometry; the overview is parallel and focus switches to a perspective close-up (about 90° horizontal field of view on common widescreen sizes). Even before the red-giant stage the Sun's photosphere shows layered drifting convection, slow spherical swelling and rolling heat waves; its limb carries plasma streamers and anchored prominences that rise and fall, with detail converging at overview distances. The supernova's light shells engulf bodies by depth as they expand; halos and particles are depth-occluded by foreground bodies. On WebGL the probe's launch glow and trail are hidden by nearer bodies. Without WebGL 2, the page falls back to script-generated geometry and software rendering, including the Brittle Hollow lens and beacon occlusion.
- **Interaction and camera:** drag continuously across the poles; left-drag still rotates when zoomed in, while Shift-drag pans; click another visible body while focused — focus changes only the camera and subject placement, so surrounding bodies stay at full brightness while the caption keeps its dark veil — and leave focus with a blank click, the close button or `Esc` to restore the view, pan and zoom from before the first focus (`Reset view` or `Home` returns to the default overview). The Stranger's solar shadow is clickable, including partial eclipses; keep the focused object in front (off by default); the view-linked star field follows overview rotation and perspective focus. The interface auto-hides after about 5 s idle (on by default); `H` hides or restores it manually. A phone held upright rotates the map and controls 90°; bilingual Simplified Chinese / English UI, focus-follow camera, body index, orbit avoidance, real-distance mode; 22-minute loop with pause, speed, seeking and restart.
- **Sound:** Web Audio synthesis, on by default. The speaker button mutes or restores everything; **Background volume** controls ambience, *End Times*, collapse, supernova and mask sounds, while **Music volume** controls the signalscope and five-to-seven-player ensembles; both default to 30%. Ambient base gain is 0.02 and fades out over about 3 s when the finale begins. Browsers that block autoplay start audio on the first click or key press.
- **Signalscope and Travelers:** press `S` or click the spyglass. The ring reticle is white with no signal, red at mid strength and green at full strength; any source inside the ring sounds by its own distance, multiple sources mix, and focus or hover no longer picks a voice. At near-field zoom (`view.z ≥ 0.4`) aiming directly at a body discovers it (distant mixing only listens, except the echo clue); discovery markers (circles for the five explorers, diamonds for the two hidden players) appear above the waveform and in the catalog, and settings can hide them or reset discovery progress. **Travelers** appears only after all five initial explorers are found; its performance lasts about 3 min 50 s, starting with banjo and adding/fading voices about every 21 s (32 beats), including only discovered voices. Each hidden player found adds a voice; with all seven the button becomes **Travelers’ encore**. Each time the Quantum Moon enters the sixth location it leaves a pale violet glow at the previous spot for about 6 s; while Solanum is undiscovered, a plain, non-clickable “Unidentified signal” note lasts the same 6 s. The piano remains audible at that spot at near-field zoom after the glow fades, as long as the Moon stays there (on touch screens open the receiver first), and later arrivals still glow for 6 s without the note; undiscovered hidden players show neither markers nor question marks. The Stranger has a separate location discovery state in `localStorage` (`outerwilds.discoveries.locations`): only after the first “Move closer” at the solar shadow does it appear in the catalog as The Stranger (before that the map label reads “Solar Anomaly”). This does not discover the Prisoner; the Prisoner is recorded only by identifying the strings with the signalscope open. Both states survive loops and are cleared together by “Reset discovery progress”. The Deep Space Satellite no longer offers the anomaly shortcut, and tower tracking with its automatic switch to the White Hole Station was removed. Zoom out to 6% and aim at the Sun for the five-player distant mix; the Travelers/encore performance follows the discovered voices and does not depend on zoom; discoveries persist in `localStorage`. See [docs/usage.md](docs/usage.md#信号镜) for the spoiler-containing instructions.
- **Sun surface and heat waves:** before the red-giant stage, the Sun's photosphere shows layered drifting convection, slow spherical swelling and rolling heat waves; close range reveals plasma streamers and anchored prominences that rise and fall, while overviews converge the limb detail.
- **Finale:** around loop progress 20:35 *End Times* takes over while ambience fades out over about 3 s; the supernova erupts at 22:10; its expanding light shells engulf bodies by depth, while halos and particles are depth-occluded by foreground bodies. Around 22:38–22:43 the next loop’s map appears through the Nomai mask’s upper eye and the view passes through into the new loop. Visuals are drawn in real time; the finale is governed by the master mute and Background volume.
- **Sources:** the 13 proxy FBX files come from the [Outer Wilds 3D Models](https://www.reddit.com/r/outerwilds/comments/1oadfjb/outer_wilds_3d_models/) post; `Nomai_Probe.glb`, the Trifid data sheet, Eriksonn simulator and loop event calendar come from the [Lore Map project](https://github.com/LutiasKokopelli/stories); explorer/instrument mapping comes from [ludo.guide](https://www.ludo.guide/guide/outer-wilds/characters-builds/other-explorers), and the signalscope design from the [biligame Signalscope article](https://wiki.biligame.com/outerwilds/信号镜). See [素材来源与权利声明](#素材来源与权利声明).
- **Audio sources and rights:** ambience, seven solo stems, *End Times*, and the collapse/supernova/mask effects are synthesized locally in the browser. The oscillator, level, phase and noise-envelope parameters in `site/js/score.js` are analysed by `tools/score.py` from locally kept reference recordings (`ref/audio/AudioClip/OW_TravelerTheme_*.wav` and `ref/audio/10 - End Times.mp3`; Andrew Prahlow’s *Outer Wilds* score). `tools/score.py` reads only those recordings, never video: `ref/final.mp4` does not feed the `site/js/score.js` parameters; it is used for checking the *End Times* cut/fade timing (e.g. 87.5 s), and the amplitude breakpoints of the five `renderNova()` envelopes (inward/suction/pressure/wind/embers) are set from broad-band measurements of that video (see the comments and envelope definitions in `site/js/music.js`). The seven-player ensemble levels and their enter/fade arrangement in `site/js/signalscope.js` are set by hand with reference to *Travelers’ encore*, not extracted by the script. Those reference files are not in the repository and are not needed at runtime. No official authorisation, affiliation or endorsement is implied; third-party recordings remain the property of their authors and are not MIT-licensed. Ambient and other non-reference synthesised audio is MIT-licensed original audio; the `site/js/score.js` parameters, synthesised audio derived from reference recordings, and the finale sound effects whose segmented amplitude envelopes are set from broad-band measurements of `ref/final.mp4` are offered under MIT only to the extent this project can license them, contain no original recordings or game IP, and are not warranted for standalone commercial use.
- **Run and test:** open `site/index.html` or run `npm run serve` (<http://127.0.0.1:8080/>); tests: `npm test` (full browser A–T, 20 groups), `npm run test:smoke` (CI smoke: A/B/I/K), `npm run test:offline`; `npm run build:single` → `dist/ow-solar.html`; `python tools/bake.py` and `python tools/score.py` regenerate derived data from local `ref/` assets.
- **Licensing:** original code, documentation, UI text and script-generated data containing no third-party or game-derived material are MIT-licensed (© 2026 DAAZB), and MIT-licensed original code and documentation may be used commercially. Game-derived model data in `site/js/proxies.js`, screenshots or generated art depicting game models/scenes/characters (e.g. the Nomai mask, the Stranger, the Sun), Outer Wilds IP and third-party data are outside the project’s power to license and are excluded from the MIT grant (not for commercial use; shown as-is). Parameters in `site/js/score.js` analysed from reference recordings, the synthesised audio derived from them, and the finale sound effects whose segmented amplitude envelopes follow broad-band measurements of `ref/final.mp4` are offered under MIT only to the extent this project can license them; they contain no original recordings or game IP, any third-party rights remain with their holders, and they are not warranted for standalone commercial use (see [素材来源与权利声明](#素材来源与权利声明)).
- **Takedown:** open an issue on GitHub or email <zbo2000@qq.com>; valid requests will be removed promptly.

---

作者：DAAZB `<zbo2000@qq.com>` · 仓库：<https://github.com/DAAZB/ow-solar> · Issues：<https://github.com/DAAZB/ow-solar/issues>
