**剧透警告：文档内容包含《Outer Wilds》与《Echoes of the Eye》剧透。**

**Spoiler warning: The document contains spoilers for ***Outer Wilds*** and ***Echoes of the Eye***.**

# 架构与实现

本文面向需要修改站点、测试或烘焙流程的开发者，说明模块职责、数据流、22 分钟循环、交互相机、渲染回退、模型烘焙、测试与部署。操作说明见 [usage.md](usage.md)，数据来源与近似处理见 [simulation.md](simulation.md)，权利声明见 [README.md](../README.md#素材来源与权利声明) 与 [LICENSE](../LICENSE)。

## 1. 总览

- **纯静态、无需构建**：`site/` 直接由 GitHub Pages 发布；唯一入口 `site/index.html` 通过 `<script defer>` 按固定顺序加载经典脚本（非 ES Module、无打包器、无运行时依赖）。
- **单入口、单页面**：站点只提供 `site/index.html` 一个页面，加载 `site/js/proxies.js`（本地模型数据）与 `site/js/geometry.js`（程序生成几何），不提供其他入口。
- **三个层次**：
  1. **数据与计算**：`astronomy.js`（星历与事件时间）、`geometry.js`（程序生成几何）、`proxies.js` + `mesh.js`（本地模型解码与回退）、`cycle.js`（每轮随机事件与移动位姿）。
  2. **绘制**：`render3d.js`（WebGL 2 模型与软件光栅回退）+ `effects.js`（Canvas 动态效果与极轴/追踪标记）+ `map.js`（布局、轨道、天体、名称与主绘制）。
  3. **交互与界面**：`controls.js`（输入、时间轴、设置、音频、主循环与初始化）；`sky.js` 提供共享工具与星空背景；`map.css` 负责界面样式。
- **脚本加载顺序**：

```text
sky.js → astronomy.js → geometry.js → proxies.js → mesh.js → cycle.js → render3d.js → effects.js → map.js → controls.js
```

脚本在同一全局作用域中共享顶层 `const`/`function`（例如 `TAU`、`clamp`、`sim`、`options`、`meshLibrary`、`cycle`、`scene3D`、`byId`）。调整顺序或新增脚本时，请同时检查 `site/index.html`、[tests/layout.cjs](../tests/layout.cjs) 中的作用域列表与 [tools/bundle.mjs](../tools/bundle.mjs)。

## 2. 模块职责

### 2.1 `site/js/sky.js`：共享工具与星空

- 定义全局工具：`TAU`、数学函数解构、`clamp`、`mix`、`rng(seed)`、`surface(w,h)`、`circle`、`halo`、`flare`。
- 生成固定种子的天球星场（约 4.2 万次采样，含银河带尘埃与少量亮星），由 `sky.paint(canvas,w,h,dpr,m)` 按传入的 3×3 视线矩阵 `m` 把星云/银河带、星点与亮星光晕投影到屏幕；仅在矩阵、画布尺寸或 dpr 变化时重绘（平移、缩放或单独转动模型不会触发）。`sky.twinkle` 每帧只重绘少量前景星（`glints`），并在循环中让部分亮星变蓝、熄灭（时间 `t` 驱动）。
- `map.js` 在 `draw()` 中以 `scene3D.rotate(focusRotation, scene3D.basis(-view.yaw, Math.asin(tilt), vertical ? -Math.PI/2 : 0))` 计算星空矩阵，使星空随总览视角及开启「相对朝向」的聚焦旋转一起转动。
- 被 `astronomy.js`、`geometry.js`、`map.js`、`controls.js` 等复用；不直接依赖其他业务模块。

### 2.2 `site/js/astronomy.js`：星历与参数

- 无 DOM 依赖的常量与计算：`LOOP = 1363.314`（整轮秒数）、`schedule`（事件时间表）、`GD`（深巨星半径参数）、`solarMu`、`mapAngle`、`metresPerUnit = 38`。
- `orbits`（主行星与太阳站圆轨道，由初始位置和 `solarPeriod` 求周期）、`satellites`（卫星相对母星的轨道）、`deepSatellite`（深空卫星三维初始状态与极轨）、`quantumRadii`（量子卫星 5 条候选轨道）、`interloper`（开普勒轨道）、`strangerStart/Tilt/Yaw/Distance`（陌生者号径向运动与姿态）。
- 姿态与显示：`modelMetres`、`spin`、`displayLongitude`、`surfaceLongitude`、`sunMetres`、`cometState`、`wavefront`/`waveRadius`。
- `orbitalAngle` 默认读取 `sim.t`（`sim` 定义在 `map.js`，运行时可用）；`cycle.js` 与 `map.js` 都直接使用这里的 `schedule` 与轨道参数。

### 2.3 `site/js/geometry.js`：程序生成几何（辅助、内景与回退）

- 以右手机制（Y 向上、+Z 朝向观察者）的模型空间生成全部程序几何：`models` 中包含 `timber`、`ash`、`ember`、`stream`（沙柱）、`rock`、`sun`、`giant`（云壳）、`islands`、`quantum`、`lantern`、`brittle`、`dark`、`comet`、`sunstation`、`probe`、`tracker`、`scout`（探测器）、`hole`、`white`、`stranger`（环内河道场景）、`sea`、`deep`。
- 每个顶点 8 个 float：局部位置 `x,y,z`、反照率 `r,g,b`、材质类型 `kind`、动画参数 `motion`。`motion` 由着色器与 `cycle.js` 共同解释（如 `>0` 引用 `cycle.poses` 的移动组，负值表示沙面缩放、太阳帆、旋转等特殊动画，`-32` 及以下对应深空卫星读数位）。
- 使用固定种子的 `rng` 与解析式、带种子的随机扰动生成地形、环形世界、云壳、深空卫星等内容；不读取任何外部资源。
- 本项目中的用途：太阳、深空卫星、沙柱、深巨星海面与浮岛、陌生者号环内场景、黑洞、追踪器等未被 `proxies.js` 覆盖的模型；`mesh.js` 的覆盖层补充；以及软件渲染回退时的全部天体与移动组。

### 2.4 `site/js/proxies.js` 与 `site/js/mesh.js`：本地模型数据与解码

- `proxies.js` 是生成文件（见[第 7 节](#7-模型烘焙流水线)），只定义 `const proxyData = {...}`。键为 `brittle`、`timber`、`rock`、`lantern`、`dark`、`comet`、`giant`、`quantum`、`probe`、`stranger`、`sunstation`、`white`、`ember`、`ash`、`scout` 共 15 组；每组是若干分块 `[顶点数, kind, motion, base64数据]`。
- `mesh.js` 构造 `meshLibrary`：对 `models` 中的每个键，若 `typeof proxyData !== 'undefined' && proxyData[id]` 存在，则调用 `decode()` 把分块解为 `Float32Array` 顶点（量化位置 `/10000`、8 位采样颜色）与 `Uint32Array` 索引；否则用 `sequential()` 直接把程序模型顶点包装成非索引网格。
- `extras()` 为本地模型补充辅助几何：`brittle` 的 `kind 5` 黑洞视界球、`dark` 的 `kind 6` 核心雾光（缩放 0.35），以及 `ash`、`ember`、`timber` 上的水面/沙面覆盖层（复用 `models.sun` 球体并按目标半径与颜色写入不同 `kind`/`motion`）。
- `meshLibrary.interior = sequential(models.stranger)`：陌生者号环内场景；`proxies.js` 的 `stranger` 是外壳，`interior` 是从程序几何包装出的环内场景。
- 页面始终加载 `geometry.js` 与 `mesh.js`；`proxies.js` 随站点分发，但代码保留 `typeof proxyData !== 'undefined'` 守卫：当数据缺失时 `mesh.js` 回退到程序模型，`controls.js` 也会隐藏「查看环内」。

### 2.5 `site/js/cycle.js`：每轮事件与移动位姿

- `movementRig(library)` 从 `meshLibrary.brittle` 与 `meshLibrary.probe` 中按 `motion` 标签分组：碎空星岩块（`tag > 0`，含高塔 `tag === 999`；同一组顶点在 `id` 与 `id + 120` 槽位分别表示撞击前与白洞喷出后的位姿），以及 3 个轨道探测炮结构段（`-13/-12/-11` 标签）。
- `begin(seed)` 生成每轮随机序列：碎空星岩块撞击 `hit`（普通岩块 50–1276 秒，高塔 900–1080 秒）、到达 `arrival = hit + 7..15` 秒、下落与喷出后的落点、角度、深度与缩放；深巨星 4 座浮岛的风暴延迟与周期。事件按 `arrival` 排序后供 `map.js`/`effects.js` 与「观测下一次撞击/下一块岩石/追踪高塔」使用。
- `update(t)` 计算 `poses`（`Float32Array(256 × 16)` 列主序矩阵）：碎空星岩块下落与白洞喷出（`id` 与 `id + 120` 槽位）；3 个轨道探测炮结构段的分离；陌生者号环内塔、低地、桥等地标（247–250 槽位）与深巨星浮岛（239–255 槽位）；`-1`（太阳帆折叠/展开，408–420 秒）、`-4`（大坝，780–782 秒）、`-19`（彗星融化）等负面 `motion` 则由着色器直接按时间/参数处理。位姿在 `render3d.js` 中作为 UBO 上传，软件光栅器也读取同一组矩阵，因此两条渲染路径的动画一致。
- `cycle.begin()` 在启动与每次进入新循环时调用；同一轮内拖动时间轴只改变 `t`，不会重掷随机序列。`useRig(accelerated)` 在 WebGL 2 与软件回退之间切换主/回退 rig（程序几何与本地模型的碎块分组不同；无 `proxies.js` 时两者相同）。

### 2.6 `site/js/render3d.js`：WebGL 2 与软件光栅

- 优先创建 `webgl2` 上下文并编译顶点/片段着色器；顶点属性为位置、反照率、`kind/motion` 标志；`Movements` UBO 保存 256 个移动组矩阵。
- `draw(id, x, y, r, yaw, pitch, roll, light, brightness, melt, transparency, radialScale, depth)`：按天体类型设置相机基矩阵、光照与特殊 uniform；`giant` 按透明度分层绘制海面/浮岛/云壳（两层云壳的 alpha 与 `sqrt(transparency)` 关联）；`hole` 在碎块到达后追加白洞传送绘制；`deep` 按当前角度写入读数码；`interior` 与软件回退时的 `stranger` 带缓慢自转；`depth` 为相对双星质心的深度，用于共享深度层。
- **双星共享深度层**：`beginTwins(x,y,half)` / `endTwins()` 把沙漏双星与沙柱放进同一深度合成。WebGL 路径只消耗一层 `layer`，增加 `depthScale` uniform，并按 `half` 归一化各星与沙柱的中心/顶点深度，避免沙柱以独立图层整条盖在双星前方；软件路径在 `beginTile` / `paintTile` 中复用一块离屏画布与同一个 z 缓冲，`depth` 换算到像素深度后写入共享瓦片。
- 提供 `basis`、`cameraBasis`、`rotate` 供 `map.js`、`effects.js` 计算聚焦旋转与局部姿态；`begin/end` 管理画布与 `drawImage` 合成，`beginTwins/endTwins` 管理双星深度层；`accelerated` getter 暴露当前是否使用 WebGL 2（`controls.js` 据此选择帧率上限与「查看环内」是否显示）。
- 回退：`getContext('webgl2')` 失败、着色器/程序初始化失败，或 `webglcontextlost` 时，`active=false`，改用 `raster()` 软件光栅器（逐三角形深度缓冲，按 `models` 程序几何绘制，支持 `giant` 分层与简单材质）；`webglcontextrestored` 时重新 `setup()`。`useRig(active)` 同步切换 `cycle`。
- 灯光、材质与细节为实时近似，不是游戏原始着色器；运行时不采样贴图，颜色来自顶点反照率（烘焙时按 UV 采样的颜色）与程序色调。

### 2.7 `site/js/effects.js`：动态效果、极轴与追踪标记

- 与 `cycle.js`/`map.js` 协作的 Canvas 叠加绘制：
  - `launchState`、`drawLaunchMeshes`、`launchLight`：轨道探测炮发射闪光、探测器（`scout`）、追踪器（`tracker`）、尾焰与碎屑；
  - `deepAngles`、`navigationLight`：深空卫星姿态与红色信标闪烁；
  - `crustBasis`、`impacts`：碎空星撞击/熔岩拖尾；
  - `whiteFlash`：白洞喷出闪光；
  - `recordAxis`、`drawAxes`：自转轴虚线、N/S 极点与标签（实心/空心表示朝向，正对极点时的处理；白洞站/陌生者号只画旋转轴与极点标记，不标 N/S 文字）；N/S 文本与 `#scene` 的 `aria-label` 摘要按当前界面语言输出；
  - `markTower`：`追踪高塔` 时的四角跟踪标记；
  - `stationAngles`、`launchAngles` 等姿态计算。
- 极轴绘制所需旋转矩阵来自 `render3d` 的 `cameraBasis`，因此旋转视角时极点标注与模型保持一致。

### 2.8 `site/js/map.js`：状态、布局、投影与主绘制

- 状态：`options`（language、labels、orbits、poles、focusFront、realScale、inverted、orbitFocus、autoHide、level、light；默认 language = `zh-CN`，poles 与 focusFront = `false`）、`sim`（`t`、`speed`、`paused`、`moon`、`inspectScout`、`transparency`、`photo`、`followTower`、`inside`、`interior`、`focus`、`hover`、`fps`、`skipped`）、`view`/`goal`（yaw、pitch、z、dx、dy）、`inspect`（yaw、pitch、zoom）。`sim.paused` 初始值取自 `matchMedia('(prefers-reduced-motion: reduce)')`。
- 数据：`bodiesInfo`（15 个天体的中英文名与中英文线索四元组）、`twinInfo`（灰烬/余烬，四元组）、`anomaly`（深空信号/遮日异常，四元组）、`scoutInfo`（挪麦探测器，四元组）、`tr`/`bodyName` 语言辅助、`primary`/`moons`（浏览布局参数）、`bodies`/`byId`。
- 布局：`layout()` 依 `sim.t` 计算天体位置：轨道相位、沙漏双星分离、沙柱/白洞/深空卫星/陌生者号；浏览模式通过 `fitGroups()`（按轮廓缩放相邻天体组）、`separate()`（把彗星挪到最近空位）、深空卫星信标缩放与 `clearance` 保证投影净空；真实比例模式直接用米制尺寸、不做避让。`orientScene()`/`inView()` 在保持相对朝向时把环境随聚焦旋转。
- 相机：`positionCamera()` 计算跟随偏移、近景缩放（含太阳站、双星、深空卫星、陌生者号等特例）、`view.z` 与 `inspect.zoom`，并回填每个天体的屏幕坐标 `sx/sy/sr`。
- 绘制：`draw()` 清屏 → 计算 `skyBasis` 并重投影星空（`sky.paint`）与星空闪烁 → 轨道/尾迹/熔岩/发射/撞击/白洞闪光 → 按深度排序绘制模型 → 极轴与高塔标记 → 名称标签 → 坍缩/新星冲击波与淡出。`ordered` 按深度排序；开启 `options.focusFront` 且聚焦组未 cloaked 时，把聚焦组移到最后绘制。`drawBody` 绘制光晕/彗尾/量子照片虚线环；`drawModel` 设置各天体姿态与光照并调用 `scene3D.draw`，沙漏双星经 `beginTwins/endTwins` 共享深度层绘制沙柱与双星（`drawSand(b,half,...)`）；`twinOrder()` 在置前开启且聚焦单颗双星时把该星排到其双星之前，整体聚焦时仍按 `pair.ashNear` 深度排序；`hit()` 做屏幕拾取（双星前后遮挡优先、陌生者号遮日区域可点）。
- 名称：`labelNodes()` 创建 DOM 按钮（初始文本与 `widthEm` 由 `applyLanguage()` 按当前语言填充并测量），`drawNames()` 用 `el.widthEm` 做避让与引线；小天体（废岩星、空心灯、轨道探测炮、太阳站）仅在悬停或放大时显示。

### 2.9 `site/js/controls.js`：输入、界面与主循环

- 启动与初始化：依次执行 `resize()`、`labelNodes()`、`setupEvents()`、`catalog()`、`applyLanguage()` 与 `visibility()`；`catalog()` 生成带缩略图与 `dataset.id` 的天体索引，`applyLanguage()` 再填充各语言文本。`visibility()` 监听页面可见性与 `contentvisibilityautostatechange`，并在恢复可见时处理量子卫星转移。
- 输入：拖动（星图旋转/平移、近景绕目标旋转或单独旋转模型、点击拾取）、滚轮、键盘、按钮、弹层；`pointer capture` 与 `pointerType` 处理触屏。
- 时间与设置：`updateTime(force)`（倒计时/循环末段/进度条/缩放百分比）、`setSpeed()`、`setOption()`、`pauseState()`、`restartLoop()`、`replay()`（观测按钮）、`updateObservation()`（读数、事件文案与按钮可见性）、`measurements()`（真实比例读数）。`setOption('language', 'en' | 'zh-CN')` 先更新 `#language` 并调用 `applyLanguage()`；其余设置按控件类型写入，`realScale`/`orbitFocus` 变化时调用 `optionLabels()` 刷新说明文字，`light` 只改 `#stars` 透明度。
- 语言与文案：`index.html` 中的 `[data-en]` 与 `[data-en-label]` 在启动时收集到 `translations`；`applyLanguage()` 只替换首文本节点或 `aria-label`，保留输入控件、SVG 图标、事件处理与键盘焦点，并刷新页面标题、`document.documentElement.lang`、`names`/`catalog` 文本、`optionLabels()`、`pauseState()`、`fullLabel()`、`soundLabel()`、`photoLabel()`、`updateTime(true)` 与当前 `#detail`（通过 `tr()`/`bodyName()` 选择中文或英文，标题、线索、读数、事件文案、按钮和 `aria-label` 同步更新），随后清空 `frozenKey`。切换语言不修改 `sim.t`、`paused`、`view`、`inspect` 或 `sim.focus`；不写入本地存储，刷新后回到默认 `zh-CN`。
- 近景交互：`focusBody()`、`showDetail()`、双子目标切换、`cloudRange`、`inspectScout`、`interior`、`photo`/`print`、`blink()`、`approach`。`#interior` 的显示条件为 `sim.inside && typeof proxyData !== 'undefined' && scene3D.accelerated`。
- 音频：`setSound()` 用 Web Audio 合成环境音（默认静音）；`updateSound()` 根据静音、页面隐藏与冻结状态挂起/恢复；`setOption('level')` 调节增益。
- 主循环：`render(now)` 以 `sim.fps`（软件回退时上限 12）节流；推进 `sim.t`（暂停时不推进；到达 `LOOP` 时取模并 `restartLoop()`）；处理量子卫星与「追踪高塔」自动切换；对 `view`、`blend` 做指数平滑；调用 `layout()`、`positionCamera()`、`draw()`、`updateTime()`、`updateObservation()`；暂停且画面稳定时用 `frozenKey` 跳过重复绘制（键包含 `options.focusFront`、`options.language` 等新增影响画面的状态；新增状态时请同步加入该键或清空 `frozenKey`）。
- 自动隐藏：`wake()` 在指针/键盘活动时重建 5 秒计时器；仅当没有打开的面板、没有聚焦且未拖动时隐藏 `#hud`。

### 2.10 入口页面与样式

- 唯一入口 `site/index.html` 加载 `map.css` 与 `js/*.js`（`sky.js`、`astronomy.js`、`geometry.js`、`proxies.js`、`mesh.js`、`cycle.js`、`render3d.js`、`effects.js`、`map.js`、`controls.js`）。界面元素包括：星图画布、天体名称层、四角 HUD（标题、工具、时间循环、视角）、天体索引、设置面板（语言下拉框 `#language`、默认未勾选的 `#poles` 与 `#focusFront` 等）、近景详情、量子照片、提示与快门；设置面板底部提供非官方同人声明、MIT 许可链接、素材来源与侵权删除链接及 Mobius 同人内容政策链接。需要语言切换的文案使用 `data-en`（首个文本节点）或 `data-en-label`（`aria-label`）标记；新增可见文案请同步补上属性并在 `tr()` 中提供英文。
- `site/map.css` 负责布局、弹层、响应式断点与 `#print` 照片卡等；新增 `select:focus-visible` 焦点样式、`:lang(en)` 下的字体/面板宽度/换行规则，以及 `max-height:900px` 的紧凑设置面板媒体查询；`@media (max-width:360px)` 隐藏时间表盘与全屏按钮，竖屏/窄屏下调整详情面板位置。

## 3. 数据流

```text
site/index.html（唯一入口）
  sky → astronomy → geometry → proxies → mesh → cycle → render3d → effects → map → controls
                                  │        │
                                  │        └─ meshLibrary：15 组由 proxies 解码 + extras；其余键用 models
                                  └─ proxyData（约 9.8 MB，本地模型数据，权利见 README.md）
```

- **本地模型数据**：`typeof proxyData !== 'undefined'`，`meshLibrary` 用 `decode()` 替换 15 组网格并调用 `extras()`；`interior` 与太阳、深空卫星、沙柱、海面、浮岛、黑洞、追踪器等仍由 `geometry.js` 提供。渲染时 `stranger` 默认是 `proxyData` 的外壳，`interior` 是程序生成的内景。
- **软件渲染回退**：`scene3D.accelerated === false`，`render3d.raster()` 始终按 `models` 绘制，`#interior` 隐藏；`cycle.useRig(false)` 切到按 `models` 分组的回退 rig。此时 `proxies.js` 仍会加载（页面脚本的一部分），但绘制改用程序几何；`astronomy.js` 的轨道参数、`cycle.js` 的事件与时间轴、`map.js` 的布局/投影/交互、`effects.js` 的效果、`controls.js` 的界面保持一致。
- **共用部分**：`geometry.js` 始终加载（辅助几何、环内场景与回退）；`astronomy.js`、`cycle.js`、`map.js`、`effects.js`、`controls.js` 不区分数据来源，统一处理本地模型与程序几何。
- **守卫写法**：依赖本地模型数据的代码通过 `typeof proxyData !== 'undefined'`（及必要时的 `scene3D.accelerated`）判断。仓库只提供 `site/index.html` 一个入口；守卫用于支撑软件回退与数据缺失时的降级路径，并让离线布局回归可以在真实网格上运行。

## 4. 22 分钟循环与状态

- **时间基准**：`sim.t` 为从苏醒开始的秒数；`LOOP = 1363.314`（22 分 43.314 秒），`schedule` 定义关键节点（`collapse = 1320` 对应界面上的 22:00 倒计时归零，之后显示「循环末段」正计时）。完整事件表与来源见 [simulation.md](simulation.md)。
- **主循环**（`controls.js` 的 `render`）：节流 → 推进 `sim.t`（暂停时不推进）→ 到达 `LOOP` 时取模并 `restartLoop()` → 量子卫星/追踪高塔的自动切换 → 平滑相机与聚焦混合 → `layout()` → `positionCamera()` → 量子卫星可见性检查 → 冻结键判断 → `draw()`、`updateTime()`、`updateObservation()`。
- **循环边界**：`restartLoop()` 调用 `cycle.begin()` 生成新一轮随机种子（碎空星碎裂、白洞喷出、深巨星风暴与浮岛时序）、`reset()` 清空聚焦/近景/观察状态、收起量子照片，并把量子卫星设为默认的深巨星附近（`sim.moon = 3`）。自然到达 `LOOP` 与点「重新开始循环」都会触发。
- **时间轴**：拖动 `#seek` 只设置 `sim.t`（并停止高塔跟随、清空布局缓存），不调用 `cycle.begin()`，因此同一轮内的碎裂/漂移序列、量子照片与已选聚焦尽量保持；若新时刻某天体不在 `byId` 中，渲染循环会退出该聚焦。
- **事件表现**：`cycle.poses` 驱动碎空星岩块、白洞喷出物、轨道探测炮结构段、陌生者号结构/太阳帆/洪水地标与深巨星浮岛；`map.js` 处理太阳半径、太阳站遮挡、彗星消融与离场、沙柱、轨道与标签；`effects.js` 处理发射、撞击、白洞闪光、极轴与追踪；`render3d.js` 处理云层透明度、白洞传送绘制与深空卫星读数码；`sky.js` 处理循环中亮星变蓝/熄灭。
- **量子卫星**：`sim.moon` 取 0–5（0–4 对应五颗主星附近的轨道，5 为暂时不可见）；`stepMoon()` 排除当前位置，且在 `t >= 900` 后排除沙漏双星（`sim.moon === 0` 时在 900 秒自动转移）；当它离开视野（`moonVisible && !seen`）、页面重新可见或执行眨眼时转移；`sim.photo` 为真时冻结转移并绘制虚线环；`blink()` 通过快门动画重置视角并立即换位。
- **减少动态效果**：`map.js` 初始化时 `sim.paused = matchMedia('(prefers-reduced-motion: reduce)').matches`，仅影响首次加载；之后由用户手动播放。
- **状态清理**：`reset()` 清除聚焦、`inspectScout`、`followTower`、`inside`、`interior`、近景旋转与弹层，恢复视角目标；不清除 `options`、云层透明度与量子照片。`restartLoop()` 额外重置循环与照片。

## 5. 交互与相机

- **星图（总览）**：`view` 是当前值，`goal` 是目标值，每帧按 `1 - exp(-dt * k)` 平滑（拖动时 `k=23`，否则 `7`）。`project()` 使用平行投影：先按 `view.yaw` 旋转，再按倾斜角 `tilt = clamp(base + view.pitch, 0.4, 0.99)` 压扁并产生深度；竖屏时交换屏幕轴。`resize()` 依视口计算 `unit`、`base`、`vertical`。缩放范围约 `0.52–9`，平移记录在 `goal.dx/dy`。
- **聚焦近景**：`positionCamera()` 以目标天体屏幕位置为中心，按 `extent`/`r` 计算目标缩放（`1.25–360`，深空卫星可到 `10000`，并带多种特例系数），叠加 `inspect.zoom`；`tracked` 记录上一帧位置以在时间推进时平移相机、保持目标在画面中。`blend` 在总览与近景之间平滑过渡，用于淡出其他天体与轨道。
- **聚焦时保持相对朝向（`options.orbitFocus`，默认开启）**：`orientScene()` 用 `scene3D.basis(inspect.yaw, inspect.pitch, 0)` 把其他天体、轨道与光照一起旋转（`inView()`），拖动改变 `inspect.yaw/pitch`，因此目标和周围环境保持相对位置；关闭后 `focusRotation` 为空，拖动只把 `inspect.yaw/pitch` 叠加到选中模型的姿态（`map.js` 的 `local` 分支），星图保持原视角，底部提示变为「拖动旋转模型」。
- **聚焦时显示在最前（`options.focusFront`，默认关闭）**：关闭时保持 `ordered` 的深度排序，前方天体可以遮住聚焦目标；开启时 `draw()` 把聚焦组移到有序列表末尾优先绘制。聚焦单颗双星时 `twinOrder()` 把该星放到其双星之前；整体聚焦沙漏双星时仍按 `pair.ashNear` 排序，双星与沙柱仍按各自深度互相遮挡；陌生者号处于 cloaked 遮日状态时不触发置前。
- **星空与视角**：总览旋转（改变 `view.yaw`/`view.pitch` → `tilt`）或开启「相对朝向」后在近景拖动（`focusRotation` 非空）都会改变 `sky.paint` 的视线矩阵并重投影星空；平移、缩放或关闭「相对朝向」单独转动模型时矩阵不变，星空保持不动。星空重投影按矩阵/尺寸/dpr 缓存，不会每帧重采样。
- **拾取与切换**：`hit()` 基于 `sx/sy/sr` 与天体轮廓；双星按前后面优先返回 `ash`/`ember`；`pointerup` 未移动时触发 `focusBody()`，点空白处返回总览；`focusBody()` 在双星组内切换时保留 `inspect.yaw/pitch`（缩放重置为 1）。
- **陌生者号**：总览中默认 `cloaked`（在太阳位置绘制黑色圆盘模拟「遮日异常」）；`focusBody('stranger')` 可将相机对准太阳附近并显示详情；`#approach` 置 `sim.inside = true` 后只绘制陌生者号，并切换为内景/外壳逻辑。
- **输入映射**：`controls.js` 的 `setupEvents()` 绑定按钮与指针/键盘事件；`inverted` 只改变拖动方向（只影响指针拖动，不影响平移与方向键）；`#full` 调用 Fullscreen API 并在失败时 toast；`#print` 与 `#photo` 共用 `holdPhoto`；`#run`/空格切换暂停；`+`/`-`/`Home`/`Esc`/方向键/`B` 见[usage.md](usage.md)。
- **名称与无障碍**：`labelNodes()` 用 `<button class="name">` 呈现天体名称；`drawAxes()` 同步更新 `#scene` 的 `aria-label`；`#scene` 带 `role="img"`；弹层与按钮使用 `aria-label`/`aria-expanded`/`aria-pressed`。

## 6. 渲染与 WebGL 回退

- **WebGL 2 路径**：`render3d.js` 初始化单个着色器程序与静态顶点/索引缓冲（`meshLibrary` 的全部网格合并上传，按 `offsets` 绘制）；`Movements` UBO 每帧仅在 `cycle.update(t)` 报告变化时上传。`draw()` 为每个天体设置基矩阵、中心/半径、光照方向、亮度、融化量、云层透明度等 uniform；`kind` 决定发光/水体/云层等材质行为，`motion` 在顶点着色器中执行移动组、沙面缩放、太阳帆、自转与读数码裁剪。
- **特殊合成**：`giant` 的云层使用半透明混合与深度写入关闭绘制近半云壳；`hole` 在首个碎块到达后追加白洞侧碎块绘制；`deep` 在 2D Canvas 上额外绘制信标与光晕；`stranger` 的 `interior` 带缓慢自转。
- **双星与沙柱共享深度**：WebGL 路径的 `beginTwins(x,y,half)` 只减一次 `layer`，将 `depthScale` 改为 `.016/twins.half*r`，中心深度减 `depth*k`；沙柱、两颗星的顶点深度都围绕同一质心尺度比较，因此沙流只覆盖较远的那颗星。软件路径的 `beginTile` 为整组双星分配一块离屏瓦片，`raster()` 把每颗星的 `depth` 换算为像素 z 偏移并使用同一 `zbuf`；`endTwins()` 才把瓦片绘回目标，双方保持一致的前后关系。
- **软件回退**：`raster()` 将每个三角形投影到离屏画布并做深度缓冲与平面着色，支持 `giant` 的分层（海面/浮岛/云壳）、`brittle`/`hole` 传送与透明叠加，并与 WebGL 路径共用双星/沙柱共享深度层逻辑；每帧最多按 `min(sim.fps, 12)` 节流（`controls.js`）。回退触发条件：WebGL 2 上下文不可用、着色器初始化异常、上下文丢失；上下文恢复会重试 WebGL 2。
- **回退时的差异**：全部使用 `geometry.js` 的程序几何与简化材质（本地模型数据仍已加载，但绘制不走 WebGL 网格）；`#interior` 隐藏；部分高细节效果（云层半透明分层、部分动态材质）会被简化；`cycle.useRig(false)` 切换到按程序几何分组的回退 rig。
- **不依赖外部资源**：无贴图/模型文件请求，无外部字体；颜色、光照与纹理感均由顶点数据、程序噪声与着色器生成。

## 7. 模型烘焙流水线

```text
ref/Proxies/Proxy_<key>.fbx (13)  ─┐
ref/**/Nomai_Probe.glb            ─┴─→ tools/bake.py ──→ site/js/proxies.js
                                         │                    │
                                         └─ tools/fbx.py       └─ 15 组 base64 分块 → mesh.js decode()
```

- **输入（不随仓库分发）**：`ref/Proxies/Proxy_<key>.fbx`（`BH`、`TH`、`THM`、`VM`、`DB`、`CO`、`GD`、`QM`、`OPC`、`IP`、`SS`、`WHS`、`HGT`）与 `ref/` 下任意位置的 `Nomai_Probe.glb`（出自聚合网站 Lore Map，项目地址：<https://github.com/LutiasKokopelli/stories>）；`ref/` 已加入 `.gitignore`。
- **`tools/fbx.py`**：解析二进制 FBX 7400（节点树、属性、压缩数组、变换与材质），`Scene` 提供 `nodes`、`under()`、`world()`、`props()` 等；可单独运行 `python tools/fbx.py BH` 输出节点、包围盒、材质与贴图信息。
- **`tools/bake.py`**：
  - 读取模型节点、世界变换、`Geometry`（顶点/索引/UV 域 UV/顶点色）、材质与内嵌贴图（FBX 的 `Video` 对象；GLB 内嵌图像）；
  - 按 `targets` 映射到页面 ID 与参考半径：`BH→brittle`、`TH→timber`、`THM→rock`、`VM→lantern`、`DB→dark`、`CO→comet`、`GD→giant`、`QM→quantum`、`OPC→probe`、`IP→stranger`、`SS→sunstation`、`WHS→white`、`HGT→ember` 并拆出 `ash`；`Nomai_Probe.glb→scout`；
  - 做必要的坐标/参考系处理：沙漏双星 ±250 m 拆分与节点旋转、陌生者号以固定太阳帆组件为参考系、探测炮偏移与多材质分组、探测器（GLB）比例与朝向；
  - 按 UV 采样贴图颜色（绝非完整贴图）、合并/简化相邻顶点（按 `step` 网格）、量化：位置 `×10000` 存为 `<i2`、颜色为 `u1`、索引为 `<u2`，每顶点 6 字节位置 + 3 字节颜色；分块载荷为 `位置 + 颜色 + 索引` 的 base64 字符串；
  - 每个分块为 `[顶点数, kind, motion, base64]`；`assert` 限定单块顶点数 `< 65536` 且坐标绝对值 `< 3.25`；
  - 输出 `site/js/proxies.js`（首行保留 `Generated by tools/bake.py from local ref/ assets. Model data rights belong to the original authors; see README.md.` 注释）。
- **格式与解码**：`mesh.js` 的 `decode()` 逐块 `atob`，按 `n` 读出位置（int16/10000）、颜色（uint8/255）与索引（从 `n*9` 字节起，uint16），并为本地模型附加 `extras()` 覆盖层。
- **权利与仓库约束**：原始 FBX/GLB/贴图与 `ref/` 不提交；`proxies.js` 是生成文件且被 `.gitattributes` 标记为 `linguist-generated -diff`（单行约 9.8 MB）；模型数据属于第三方/游戏衍生内容，不在 MIT 许可范围内，不得商用；变更来源前请先阅读 [README.md](../README.md#素材来源与权利声明)。
- **依赖**：Python 3.10+、`numpy>=1.26`、`Pillow>=10.0`（`tools/requirements.txt`）；`tools/bake.py` 与 `tools/fbx.py` 均按仓库根目录定位 `ref/`，可在任意工作目录运行。

## 8. 测试

### 8.1 离线布局回归：`tests/layout.cjs`（`npm run test:offline`）

- 纯 Node、无浏览器与 Playwright。读取 `site/js/{sky,astronomy,geometry,proxies,mesh,cycle,map}.js` 并在同一作用域 `eval`，复用浏览器端同一份布局函数与真实网格数据（会读取约 9.8 MB 的 `proxies.js`）。
- 覆盖：各天体 `meshLibrary`/`models` 的包络不超过布局半径；多组俯仰/偏航/横竖屏（含 390×844 竖屏）下遍历完整循环（步长 0.25 秒）与全部 6 个量子卫星位置，校验任意两投影轮廓的净空 `> 1.2`；双星最小间距；深空卫星按空余空间缩放且保持极轨相位；相邻帧位移 `< 20` 且偏移有限；跳过按设计遮日的陌生者号与仅信标的深空卫星重叠。
- 输出 `PASS: full loops {...}` 摘要；失败时以非 0 退出。

### 8.2 浏览器回归：`tests/run.cjs`（`npm test` / `npm run test:smoke`）

- 使用 Playwright 以 headless 模式运行 Chromium；默认使用 Playwright 自带的 Chromium，启动失败时依次尝试本机 `msedge`、`chrome`，也可用 `PLAYWRIGHT_CHANNEL` 指定（`chromium` 表示使用自带版本）。启动参数包含 `--enable-unsafe-swiftshader`，便于无 GPU 的 CI 环境运行 WebGL 2。
- runner 在 `127.0.0.1` 的随机端口启动一个仅服务 `site/` 的静态 HTTP 服务（不依赖 `tools/serve.cjs`，根路径为 `/`，`/favicon.ico` 返回 204 以避免控制台 404 噪声）；以 `1440×840` 视口与 `reducedMotion: 'reduce'` 打开页面，因此同时验证了「减少动态效果时初次加载暂停」。它记录 `pageerror`、控制台 error、HTTP ≥ 400 响应、请求失败与全部请求 URL，检查同源并核对预期资源清单（含 `/js/proxies.js`）；**不写截图或报告**。
- 默认依次执行 A–K 共 11 组检查（输出 `PASS/FAIL` 行与末尾汇总，失败时退出码为 1；`OW_TEST_TIMEOUT` 可调整硬超时，默认 180 秒；`DEBUG=1` 可打印失败栈）；传入 `--smoke`（`npm run test:smoke`）时只运行 A、B、I、K 四组，供 CI 使用。
  - **A. 站点入口**：同源、无错误与 4xx、`proxyData` 15 项（含 `scout`）、`models.deep` 非空、WebGL 2 可用、索引 15 项、无桌面宿主 API 残留（`desktop` 未定义、`sim` 无 `sleeping`）、默认设置（`language = 'zh-CN'`、`poles = focusFront = false`、`realScale = true`、`#language` 两项、`html lang = zh-CN`）、`bodiesInfo`/`twinInfo`/`anomaly`/`scoutInfo` 四方元组结构、资源加载清单匹配；
  - **B. 深空卫星**：`40.0°` 读数、真实比例读数（26,000 m / 1317.08 s）、「查看异常影像」跳转到深空信号并保持时间与暂停、重置；
  - **C. 沙漏双星**：整体/灰烬/余烬切换、真实比例读数（5,000 m / 250 m）、`orbitFocus` 拖动保持相对朝向与 500 m 间距；末尾在 WebGL 路径上对比有/无沙柱的离屏渲染，断言沙柱只遮住远星（`far > 100` 且 `near < far * .05`）；
  - **D. 深巨星云层**：WebGL 2 路径下的滑块 50/100、关闭详情后隐藏、再次聚焦保留数值；
  - **E. 轨道探测炮**：查看/返回探测器与重置（校验本地探测器 GLB 网格的索引规模 `6060 × 3`）；
  - **F. 陌生者号**：「深空信号」聚焦、靠近观察、「查看环内」切换与重置；
  - **G. 量子卫星**：拍照/眨眼保持、收起照片后离开并换位；
  - **H. 控件与设置**：名称/轨道/自转轴开关与可见性（自转轴默认关闭、打开后深巨星出现极轴、关闭后消失）、5× 倍率、时间轴拖动、暂停、声音、总览拖动、重置与循环末尾自动进入新循环；轨道开关用暂停态画布像素哈希比较（不落盘）；声音断言等待 `audio.state` 从 `running` 变为 `suspended`（最长 6 秒）；
  - **I. 时间循环逻辑**：在页面内验证太阳站朝向、12 个唯一发射方向、高塔撞击时段（900–1080 秒）、白洞传送配对、时间跳转一致性、3 个结构段对齐与大坝时序；
  - **J. 设置与语言**：`language = 'zh-CN'`、`poles = focusFront = false` 与控件默认状态；方向键旋转总览后 `#stars` 像素哈希变化，重置后恢复同一哈希；通过 `#language` 切到 English 验证 `html lang`、设置/索引/详情标题、事件文案与读数，并检查英文下拉框中 `zh-CN` 与 `en` 两个选项均可见、可用键盘 `ArrowUp`/`ArrowDown` 往返切换；聚焦不改变星空，开启相对朝向时近景方向键旋转带动星空，关闭 `orbitFocus` 后星空复原；切回中文后 `inspect.yaw`、`sim.t`、`sim.focus`、暂停状态保持不变；遍历 8 个视口（含 320×568、390×844 与 568×320）检查全部天体英文详情不残留中文、不超出屏幕且不与相机栏重叠；在 t=962 的侧视下用像素断言默认真实深度下太阳遮住双星、勾选「聚焦时显示在最前」后双星显示在太阳之前；
  - **K. 软件渲染回退**：通过 `addInitScript` 让 `getContext('webgl2')` 返回 `null`，验证 `scene3D.accelerated === false`、索引 15 项、`proxyData` 15 项、默认设置、聚焦深巨星后先确认默认不显示极轴再开启 `poles`、云层滑块 50/100、探测器紫色光晕，以及软件路径的沙柱深度遮挡断言且无页面错误。
- 说明：A、D 与 J 组有意使用 WebGL 2 路径；若运行环境无法提供 WebGL 2/SwiftShader，这些组会失败而不是静默走软件回退。K 组是软件回退测试。站点只保证 WebGL 2 与软件回退两条渲染路径。

### 8.3 持续集成

- `.github/workflows/ci.yml` 在推送到 `main` 或针对 `main` 的拉取请求时运行（`ubuntu-latest`，`timeout-minutes: 10`，`contents: read`），只做精简测试：
  1. `actions/checkout@v4`；
  2. `actions/setup-node@v4`（Node.js 20）；
  3. `npm install --no-audit --no-fund`；
  4. `npx playwright install --with-deps chromium`；
  5. `npm run test:offline`（离线布局回归）；
  6. `npm run test:smoke`（精简浏览器回归 A、B、I、K；`DEBUG=1`、`OW_TEST_TIMEOUT=300000`）。
- GitHub Actions 的 Linux runner 无 GPU，headless Chromium 通过 SwiftShader 软件渲染，完整 A–K（尤其 H 组控件与 J 组双语布局）耗时很长且容易受超时影响；因此 CI 只保留入口/WebGL、深空卫星、循环逻辑与软件回退四组冒烟检查，完整的控件、双语、云层、双星沙柱、陌生者号、量子卫星、探测炮等回归请在本地运行 `npm test`。
- 本地提交前建议至少运行 `npm run test:offline`；改动交互、渲染或入口时请运行 `npm test`（或至少 `npm run test:smoke`）。

## 9. 构建与部署

### 9.1 GitHub Pages（`pages.yml`）

- 触发：推送到 `main` 或手动 `workflow_dispatch`。
- 权限：`contents: read`、`pages: write`、`id-token: write`；`concurrency: pages`。
- 步骤：`actions/checkout@v4` → `actions/configure-pages@v5` → `actions/upload-pages-artifact@v3`（`path: site`）→ `actions/deploy-pages@v4`。
- 首次启用需在仓库 Settings → Pages 将 Source 设为 **GitHub Actions**；`site/` 原样发布，无构建步骤。部署后地址为 <https://daazb.github.io/ow-solar/>。
- `dist/`、`docs/`、`tools/`、`tests/`、`ref/` 不进入 Pages 站点。

### 9.2 单文件离线构建（`tools/bundle.mjs`）

- `npm run build:single` 读取 `site/index.html`，把 `<link rel="stylesheet">` 内联到 `<head>`，把 `<script defer src>` 按原顺序转为经典 `<script>` 并追加到 `</body>` 前，只生成 `dist/ow-solar.html`。
- 解析路径相对于入口页目录，且必须位于 `site/` 内；若内联内容包含 `</script`/`</style`、仍有未解析的资源引用、没有脚本或内联脚本不在 `<body>` 内，会抛错。生成文件会在 `<!doctype html>` 后写入一行 banner 注释（版权、MIT 许可与 `game-derived model data: see README.md` 提示），便于分发的单文件副本保留版权声明。
- `dist/` 已加入 `.gitignore`，不提交、不部署；用于需要离线单文件构建的场景。

### 9.3 本地静态服务（`tools/serve.cjs`）

- `npm run serve` 或 `node tools/serve.cjs [port]` 服务 `site/`；默认 `127.0.0.1:8080`，端口可由 `PORT` 环境变量或第一个参数指定；启动后打印 `Serving <site 路径>` 与 `Site: http://127.0.0.1:<port>/`，页面入口仅为 `/`（不提供其他页面入口）。
- 提供 HTML/CSS/JS/JSON/图片 MIME，`Cache-Control: no-store`，目录 `/` 映射到 `index.html`，并阻止路径越界（403）与缺失文件（404）；导出 `createStaticServer(rootDir)` 供复用。

### 9.4 工程配置

- `package.json`：`private`，版本 `0.4.0`，`license: MIT`，作者与仓库/主页/Issue 元数据；脚本 `test`、`test:smoke`、`test:offline`、`serve`、`build:single`；开发依赖 `playwright`。
- `.gitignore`：`node_modules/`、`dist/`、`coverage/`、`test-results/`、`playwright-report/`、日志、`/ref/`、Python 缓存与编辑器文件等。
- `.gitattributes`：统一 LF；图片为二进制；`site/js/proxies.js` 标记 `linguist-generated=true -diff`。
- 新增/重命名脚本时：同步更新 `site/index.html`、`tests/layout.cjs` 的 `source` 列表、`tests/run.cjs` 的断言（如适用）、`tools/bundle.mjs` 与本文件。
