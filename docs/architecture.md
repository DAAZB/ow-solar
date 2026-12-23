**剧透警告：文档内容包含《Outer Wilds》与《Echoes of the Eye》剧透。**

**Spoiler warning: The document contains spoilers for ***Outer Wilds*** and ***Echoes of the Eye***.**

# 架构与实现

本文面向需要修改站点、测试、声音参数或烘焙流程的开发者，说明模块职责、数据流、22 分钟循环、交互相机、渲染回退、声音合成与尾声调度、模型烘焙、测试与部署。操作说明见 [usage.md](usage.md)，数据来源与近似处理见 [simulation.md](simulation.md)，权利声明见 [README.md](../README.md#素材来源与权利声明) 与 [LICENSE](../LICENSE)。

## 1. 总览

- **纯静态、无需构建**：`site/` 直接由 GitHub Pages 发布；唯一入口 `site/index.html` 通过 `<script defer>` 按固定顺序加载 16 个经典脚本（非 ES Module、无打包器、无运行时依赖）。
- **单入口、单页面**：站点只提供 `site/index.html` 一个页面，加载 `site/js/proxies.js`（本地模型数据）、`site/js/geometry.js`（程序生成几何）与 `site/js/score.js`（声音合成参数），不提供其他入口。
- **四个层次**：
  1. **数据与计算**：`astronomy.js`（星历与事件时间）、`geometry.js`（程序生成几何）、`proxies.js` + `mesh.js`（本地模型解码与回退）、`cycle.js`（每轮随机事件与移动位姿）、`score.js`（合成参数）。
  2. **绘制**：`render3d.js`（WebGL 2 模型、轨道带、透镜与软件光栅回退）+ `effects.js`（Canvas 动态效果与极轴标记）+ `supernova.js`（太阳早段热浪/日珥、太阳末段、等离子体与爆发）+ `passage.js`（白光与面具过场）+ `sky.js`（星空）+ `map.js`（布局、轨道、天体、名称与主绘制）。
  3. **声音**：`music.js`（加性合成与尾声音效渲染）、`finale.js`（尾声时钟与调度）、`signalscope.js`（信号接收、发现与合奏）、`controls.js` 中的 AudioContext、总线、静音、音量与环境音压低。
  4. **交互与界面**：`controls.js`（输入、时间轴、设置、主循环与初始化）；`map.css` 负责界面样式。
- **脚本加载顺序**：

```text
sky.js → astronomy.js → geometry.js → proxies.js → mesh.js → cycle.js → supernova.js → passage.js →
render3d.js → effects.js → map.js → score.js → music.js → finale.js → signalscope.js → controls.js
```

脚本在同一全局作用域中共享顶层 `const`/`function`（例如 `TAU`、`clamp`、`mix`、`smooth`、`sim`、`options`、`meshLibrary`、`cycle`、`scene3D`、`byId`、`musicScore`、`synthesize`、`finale`、`signalscope`）。依赖顺序：`supernova.js`/`passage.js` 在 `map.js` 之前（`map.draw()` 调用 `supernova.*` 与 `drawPassage()`）；`score.js` 在 `music.js` 之前；`music.js` 在 `finale.js`/`signalscope.js` 之前；三者都在 `controls.js` 之前。调整顺序或新增脚本时，请同时检查 `site/index.html`、[tools/bundle.mjs](../tools/bundle.mjs) 与本文件；`tests/layout.cjs` 只加载布局所需的 7 个脚本（`sky`、`astronomy`、`geometry`、`proxies`、`mesh`、`cycle`、`map`），新增影响布局的脚本时再同步其 `source` 列表。

## 2. 模块职责

### 2.1 `site/js/sky.js`：共享工具与星空

- 定义全局工具：`TAU`、数学函数解构、`clamp`、`mix`、`rng(seed)`、`surface(w,h)`、`circle`、`halo`、`flare`。
- 生成固定种子的天球星场（约 4.2 万次采样，含银河带尘埃与少量亮星）。`sky.paint(canvas,w,h,dpr,m,cx,cy,focal)` 以 `cx/cy` 为光心、`focal` 为焦距，从 `m`（3×3 视线矩阵）逐像素反推天球方向：`u=((k+.5)·w/W−cx)/focal`、`v=(cy−(j+.5)·h/H)/focal`，再按星点到相机的深度投影为屏幕坐标；星云/银河带、星点与亮星光晕都随视角重投。仅当矩阵、画布尺寸、dpr 或 `(cx,cy,focal)` 变化时重绘。
- `sky.twinkle` 每帧只重绘少量前景星（`glints`），并在循环中让部分亮星变蓝、熄灭（时间 `t` 驱动）。
- `map.js` 在 `draw()` 中传入 `scene3D.rotate(focusRotation, scene3D.basis(-view.yaw, elevation, vertical ? -Math.PI/2 : 0))`、`lens.cx`、`lens.cy` 与 `mix(.42*max(W,H), lens.focal, blend)`：总览是近似平行投影的广角星场，聚焦时过渡到镜头的真实透视焦距，因而星空随总览旋转、聚焦与返回同步变化；平移、缩放或关闭「相对朝向」单独转动模型时矩阵不变。
- 被 `astronomy.js`、`geometry.js`、`supernova.js`、`passage.js`、`map.js`、`controls.js` 等复用；不直接依赖其他业务模块。

### 2.2 `site/js/astronomy.js`：星历与参数

- 无 DOM 依赖的常量与计算：`LOOP = 1363.314`（整轮秒数）、`schedule`（事件时间表）、`GD`（深巨星半径参数）、`solarMu`、`mapAngle`、`metresPerUnit = 38`。
- `schedule` 除发射、沙柱、太阳、陌生者号、大坝与高塔等节点外，新增尾声节点：`musicEnd: 1322.6`、`whiteout: LOOP - 9.5`（1353.814）、`mask: LOOP - 5.7`（1357.614）；`collapse: 1320` 与 `nova: 1330` 仍为坍缩与新星爆发时刻。
- `orbits`（主行星与太阳站圆轨道，由初始位置和 `solarPeriod` 求周期）、`satellites`（卫星相对母星的轨道）、`deepSatellite`（深空卫星三维初始状态与极轨）、`quantumRadii`（量子卫星 5 条候选轨道）、`interloper`（开普勒轨道）、`strangerStart/Tilt/Yaw/Distance`（陌生者号径向运动与姿态）。
- 姿态与显示：`modelMetres`、`spin`、`displayLongitude`、`surfaceLongitude`、`sunMetres`、`cometState`、`wavefront`/`waveRadius`；`deepPosition`/`deepDegrees` 用于深空卫星位置与轨道角度读数。
- `orbitalAngle` 默认读取 `sim.t`（`sim` 定义在 `map.js`，运行时可用）；`cycle.js` 与 `map.js` 都直接使用这里的 `schedule` 与轨道参数。

### 2.3 `site/js/geometry.js`：程序生成几何（辅助、内景与回退）

- 以右手机制（Y 向上、+Z 朝向观察者）的模型空间生成全部程序几何：`models` 中包含 `timber`、`ash`、`ember`、`stream`（沙柱）、`rock`、`sun`、`giant`（云壳）、`islands`、`quantum`、`lantern`、`brittle`、`dark`、`comet`、`sunstation`、`probe`、`tracker`、`scout`（探测器）、`hole`、`white`、`stranger`（环内河道场景）、`sea`、`deep`。
- 每个顶点 8 个 float：局部位置 `x,y,z`、反照率 `r,g,b`、材质类型 `kind`、动画参数 `motion`。`motion` 由着色器与 `cycle.js` 共同解释（如 `>0` 引用 `cycle.poses` 的移动组，负值表示沙面缩放、太阳帆、旋转等特殊动画，`-32` 及以下对应深空卫星读数位）。
- 使用固定种子的 `rng` 与解析式、带种子的随机扰动生成地形、环形世界、云壳、深空卫星等内容；不读取任何外部资源。
- 本项目中的用途：太阳、深空卫星、沙柱、深巨星海面与浮岛、陌生者号环内场景、黑洞、追踪器等未被 `proxies.js` 覆盖的模型；`mesh.js` 的覆盖层补充；以及软件渲染回退时的全部天体与移动组。

### 2.4 `site/js/proxies.js` 与 `site/js/mesh.js`：本地模型数据与解码

- `proxies.js` 是生成文件（见[第 7.1 节](#71-模型烘焙)），只定义 `const proxyData = {...}`。键为 `brittle`、`timber`、`rock`、`lantern`、`dark`、`comet`、`giant`、`quantum`、`probe`、`stranger`、`sunstation`、`white`、`ember`、`ash`、`scout` 共 15 组；每组是若干分块 `[顶点数, kind, motion, base64数据]`。
- `mesh.js` 构造 `meshLibrary`：对 `models` 中的每个键，若 `typeof proxyData !== 'undefined' && proxyData[id]` 存在，则调用 `decode()` 把分块解为 `Float32Array` 顶点（量化位置 `/10000`、8 位采样颜色）与 `Uint32Array` 索引；否则用 `sequential()` 直接把程序模型顶点包装成非索引网格。
- `extras()` 为本地模型补充辅助几何：`brittle` 的 `kind 5` 黑洞视界球、`dark` 的 `kind 6` 核心雾光（缩放 0.35），以及 `ash`、`ember`、`timber` 上的水面/沙面覆盖层（复用 `models.sun` 球体并按目标半径与颜色写入不同 `kind`/`motion`）。
- `meshLibrary.interior = sequential(models.stranger)`：陌生者号环内场景；`proxies.js` 的 `stranger` 是外壳，`interior` 是从程序几何包装出的环内场景。
- 页面始终加载 `geometry.js` 与 `mesh.js`；`proxies.js` 随站点分发，但代码保留 `typeof proxyData !== 'undefined'` 守卫：当数据缺失时 `mesh.js` 回退到程序模型，`controls.js` 也会隐藏「查看环内」。

### 2.5 `site/js/cycle.js`：每轮事件与移动位姿

- 定义 `smooth(start,end,t)` 并实现 `cycle`：`movementRig(library)` 从 `meshLibrary.brittle` 与 `meshLibrary.probe` 中按 `motion` 标签分组：碎空星岩块（`tag > 0`，含高塔 `tag === 999`；同一组顶点在 `id` 与 `id + 120` 槽位分别表示撞击前与白洞喷出后的位姿），以及 3 个轨道探测炮结构段（`-13/-12/-11` 标签）。
- `begin(seed)` 生成每轮随机序列：碎空星岩块撞击 `hit`（普通岩块 50–1276 秒，高塔 900–1080 秒）、到达 `arrival = hit + 7..15` 秒、下落与喷出后的落点、角度、深度与缩放；深巨星 4 座浮岛的风暴延迟与周期。事件按 `arrival` 排序后供 `map.js`/`effects.js` 与「观测下一次撞击/下一块岩石」使用。
- `update(t)` 计算 `poses`（`Float32Array(256 × 16)` 列主序矩阵）：碎空星岩块下落与白洞喷出（`id` 与 `id + 120` 槽位）；3 个轨道探测炮结构段的分离；陌生者号环内塔、低地、桥等地标（247–250 槽位）与深巨星浮岛（239–255 槽位）；`-1`（太阳帆折叠/展开，408–420 秒）、`-4`（大坝，780–782 秒）、`-19`（彗星融化）等负面 `motion` 则由着色器直接按时间/参数处理。位姿在 `render3d.js` 中作为 UBO 上传，软件光栅器也读取同一组矩阵，因此两条渲染路径的动画一致。
- `cycle.begin()` 在启动与每次进入新循环时调用；同一轮内拖动时间轴只改变 `t`，不会重掷随机序列。`useRig(accelerated)` 在 WebGL 2 与软件回退之间切换主/回退 rig（程序几何与本地模型的碎块分组不同；无 `proxies.js` 时两者相同）。

### 2.6 `site/js/supernova.js`：太阳末段与爆发画面

- 只负责视觉（时间为 `sim.t`），对应音频在 `music.js` 的 `renderNova()`；不读取外部资源。
- `createPlasma(gl,compile,noise)`：`render3d.js` 初始化时调用，创建全屏等离子体着色器；使用与行星着色器共享的噪声函数，按 `age`（爆发后秒数）演化多层湍流、热核、离子蓝与白色高光。着色器接收 `optics` 与太阳深度 `sunD`，按球面前表面求出 `gl_FragDepth`，因此光浪受深度测试：波前尚未越过的天体保持在前，越过后被光浪吞没。`scene3D.wave(x,y,r,age,sunD)` 在 WebGL 路径调用它。
- `corona(c,r)`：在 Canvas 上绘制太阳日冕与红巨星阶段的日珥/磁环，`age = smooth(750,1260,t)`，`s = t − collapse`，颜色按 `[-1,2,6,8.7,10]` 秒的色带由橙红转为蓝白；日冕/热光晕只在 `t < nova` 期间绘制，`t >= nova` 后 `corona()` 直接返回，由 `burst()`/`plasma()` 接管。`corona()` 先算 `boiling = 1 − smooth(700,940,t)`，在 `boiling>0` 时调用 `boilingCorona(c,r,t,boiling)`：在太阳网格之前绘制（会被太阳与前景天体遮挡）径向暖光、4 层反向旋转的起伏光带（半径约 1.035–1.158 倍太阳半径）、26 道由 `rng(6047)` 生成的流焰（角度、宽度、伸展、相位、速度、偏移固定）与 45 个锚定太阳球面方向的日珥（`surfaceAngles('sun')` + `focusRotation`，聚焦太阳且关闭相对朝向时随 `inspect` 转向；按 `(t·.054 + j·.618…) % 1` 各自升起又回落）。`close = smooth(48,155,byId.sun.sr)`、`detail = mix(.42,1,close)`：远景收敛到约 42% 伸展与 62%–100% 的细节亮度，近景展开更高更亮的日珥与流焰；`boiling` 到约 940 秒为 0。红巨星阶段（`age>0` 且 `t<nova`）随后仍绘制原有日冕与另一组日珥磁环，同样使用固定的 45 个球面方向。
- `radius()`：将 `waveRadius(t)` 换算成投影半径；在 `whiteout − 6` 至 `whiteout + .35` 秒间按 `smooth²` 放大到覆盖视口（观察者被吞没的白色）。`plasma()`：`t >= nova` 且太阳可见时调用 `scene3D.wave(b.sx,b.sy,radius(),t−nova,originDepth+b.depth*scale)`（仅 WebGL）。`nearSurfaceDepth(x,y)` 用与网格一致的透视投影求膨胀球面在屏幕点的前表面深度；`frontBodies()` 据此找出位于该球面前方、会遮挡 2D 光晕/粒子的天体。
- `burst(c)`：爆发后叠加透明冲击波、蓝色光晕、两波尘埃粒子（`rng(9193)` 生成 160×12 个球面抛射点，尺寸、方向与速度确定）与白色核心；软件路径额外画 5 层半透明波纹，代替 WebGL 等离子体。`frontBodies()` 非空时用 even-odd 裁剪把前方天体的圆盘区域从 2D 光晕/粒子中扣除。WebGL 路径在 `map.drawSystem()` 中把 `burst` 画在网格绘制之前（模型深度会逐像素遮挡它）；软件路径在网格之后调用并依赖上述轮廓裁切。
- 输出接口：`{createPlasma, plasma, burst, corona}`。

### 2.7 `site/js/passage.js`：白光过场与挪麦面具

- `preparePassage()`：在 `controls.render()` 每帧 `layout()` 之前调用。`sim.t < schedule.mask + eyeOpens`（`eyeOpens = 4.26`）时清空 `openingFrame`；到达后以 `[W,H,dpr,options.realScale,options.orbits,options.light]` 为键缓存一张离屏画布（`screenMap` 尺寸、按 dpr 缩放）。构建时暂存 `sim`/`view`/`blend`/`tracked`，把 `sim` 设为 `t:0,moon:3,focus:null,hover:null,quiet:true,inside:false,inspectScout:false,photo:false`，`view = homeView`，`blend=0`，再调用 `layout()`、`positionCamera()` 与 `drawSystem(c,0)`；随后恢复现场。这张图就是下一轮第 0 秒的全图首帧；倒回阈值之前会清空缓存。
- `nomaiMask(c,time)`：纯 Canvas 2D 程序绘制面具（`time = sim.t − schedule.mask`）。`end = LOOP − schedule.mask = 5.7`，`remaining = (end − time) × (1 − .84·smooth(eyeOpens,end,time))`，`distance = remaining + 1.64·unit·20/((W+H)/2+2) − .045`；`plane(z,draw)` 把画稿放在不同深度层；`opening = smooth(eyeOpens, eyeOpens+.36)`（4.26–4.62 秒）。上眼为菱形孔：`opening && openingFrame` 时用 `clip()` 把缓存的下一轮首帧 `drawImage` 到孔中，并叠加 `#c9faff` 发光描边。没有记忆回放；眼见即下一轮星图。
- `drawPassage(c,t)`：`flash = t − schedule.whiteout`。`flash < 0` 时以太阳屏幕位置（不可见时取画面中心）为中心叠加白色光晕；`map.draw()` 自 `whiteout − 4` 秒起调用它，太阳可见时强度在最后 1 秒内由 0 增至 1（太阳不可见、处于内景或查看探测器时则从 `whiteout − 4` 秒起渐增）；`flash >= 0` 时先把整屏填充为灰白（`252 × (1 − smooth(1.25,3.8,flash))`）并在 `t ≥ mask` 后叠加面具，随后黑色遮罩随 `1 − smooth(0,3.42,u)` 淡出。`mask + 4.26` 秒之后，面具的上眼孔中开始透出下一轮的首帧画面；循环在 1363.314 秒结束后由 `render` 重置为新一轮全图。
- `map.draw()` 在 `t > whiteout − 4` 时调用 `drawPassage`，在 `t >= whiteout` 时提前返回（只保留名称与过场）；`document.body.classList.toggle('transit', t > whiteout − 2.25)` 使界面淡出，但保留时间轴可操作。`passage.js` 不依赖音频，音频由 `finale.js` 按同一 `schedule` 调度。`preparePassage()` 会调用 `layout()`、`positionCamera()` 与 `drawSystem(c,0)`：除把 `#stars` 星场按 `homeView` 重绘（供眼孔处合成；`openingFrame.canvas` 本身不含星空层）外，画面只写入离屏 Canvas；它还在 `finally` 还原 `sim`/`view`/`blend`/`tracked` 并丢弃 `lastLayout`。`layout()` 会重建全局 `bodies`/`byId` 等，但紧随其后的本帧 `layout()` 会按当前现场重建；当前帧的时间轴与镜头不会被它改变。

### 2.8 `site/js/render3d.js`：WebGL 2、轨道深度、透镜与软件光栅

- 优先创建 `webgl2` 上下文并编译主顶点/片段着色器；顶点属性为位置、反照率、`kind/motion` 标志；`Movements` UBO 保存 256 个移动组矩阵。初始化时还创建轨道/信标用的简单着色器（32 字节顶点：屏幕位置 3、RGBA 4、虚线相位 1）与 `supernova.createPlasma(...)`。
- **太阳表面（静日与红巨星）**：顶点着色器在 `flags.x==2` 且 `t≤1240` 时叠加 `swell`/`counter`/`rise` 三个球面谐波造成的径向伸缩（`.0065/.0032/.0018`），幅度在 1120–1240 秒随 `1−smoothstep(1120,1240,time)` 淡出；1240 秒以后由原有坍缩/不稳定性项接管。片元 `kind==2` 的早期对流用 `warpA`/`warpB` 扭曲 `cells`、`billows`、`crests` 三层噪声，叠 `veins` 亮脉络与 `drift=time·.078`；颜色经暗红、橙到亮黄，`age=smooth(600,1260,t)` 后过渡到红巨星配色。软件 `raster()` 的太阳表面仍按 `t` 计算逐顶点 `cell` 明暗，因此两条路径都能看到早期表面对流。
- **统一投影**：`begin(c,w,h,pixelRatio,time,rotation=null,view=parallel)` 保存相机旋转 `rotation` 与投影 `view`（`map.js` 传入 `lens={cx,cy,invF,depthRate}`）。平行投影时 `invF=0`；透视时 `draw()` 计算 `w = 1 − invF·depth`、`sx = cx + (x−cx)/w`、`sr = r/w`，顶点着色器使用 `optics` 完成同样的透视除法，并裁剪包围球（`w + bound·invF <= .08`）。`pin()` 把深度范围设为 `0–.1`，供「聚焦时显示在最前」使用。
- **轨道线深度遮挡**：`track(a,b,color,size,alpha,period,start,length)` 把每条轨道分段为屏幕空间细带，顶点深度取 `0.8 − depthRate·p.z`，与模型共用深度测试；`flushTracks()` 在 `drawTracks()` 末尾统一提交，`depthMask(false)`、开启混合。`beacon(x,y,z,r,pulse,alpha)` 使用同一顶点格式与深度测试绘制深空卫星红灯，因此被前方天体遮挡时不会透出。软件路径没有 GPU 深度缓冲：`track()` 逐点采样已绘制瓦片的 `zbuf` 决定可见段，`paintTile()` 在透视时保存深度瓦片；`effects.navigationLight()` 在软件路径改用 Canvas 光晕并依赖由远到近的绘制顺序被前景覆盖。
- **碎空星引力透镜**：仅当 `id==='brittle'`、处于透视近景（`projection !== parallel`）、屏幕半径 `sr >= 32` 且不在拾取时启用。第一遍设 `lensPass=1`，丢弃黑洞与正对观察者的地壳（`world.z > 0`），只画背面；`captureLens()` 把以天体为中心 1.5r 范围（限制在 256×256）的星空、Canvas 场景与当前 WebGL 画面复制到离屏纹理；第二遍设 `lensPass=2`，黑洞球面按 `q=world.xy·(8,−8)`、`bend=(2.5+.18/(r−.96))(1−smoothstep(2,3.75,r))/r²`、`uv=.5+q·(1−bend)/12` 反向采样 `behind`，边缘叠加彩色爱因斯坦环；最后再以 `lensPass=0` 正常绘制近侧地壳，使黑洞只透过真实裂口可见。软件路径的 `refractTile()` 以同样公式对后方像素做局部采样。
- **双星共享深度层**：`beginTwins(x,y,half)` / `endTwins()` 把沙漏双星与沙柱放进同一深度合成；WebGL 路径只消耗一层 `layer`，按 `half` 归一化中心/顶点深度；软件路径在 `beginTile` / `paintTile` 中复用一块离屏画布与同一个 z 缓冲。`map.drawModel()` 中 `drawSand` 先画沙柱，再按 `twinOrder()` 画两颗星，`options.focusFront` 聚焦单颗双星时用 `scene3D.pin()` 把该星置前。
- **拾取**：`pickAt(x,y,redraw)` 在一个像素的 scissor 内用 `pick=id` 着色重绘全部可见网格并读取字节，返回对应天体 ID；用于 WebGL 路径的精确聚焦拾取（`map.hit(x,y,true)`）。软件路径退回到屏幕轮廓/深度判定。
- **其它绘制**：`giant` 按透明度分层绘制海面/浮岛/云壳（两层云壳的 alpha 与 `sqrt(transparency)` 关联）；`hole` 在碎块到达后追加白洞侧碎块绘制；`deep` 按当前角度写入读数码；`interior` 与软件回退时的 `stranger` 带缓慢自转；`scoutGlow()` 用场景深度与发光材质做局部紫色光晕。`wave(x,y,r,age,sunD)` 在 WebGL 路径开启深度测试（`depthMask(false)`、`depthFunc(LEQUAL)`、`depthRange(.1,1)`）并开启混合后调用等离子体；着色器把膨胀球面的前表面深度写入 `gl_FragDepth`，与模型深度缓冲比较，结束后恢复 `depthMask(true)`、`depthFunc(LESS)` 与主程序。
- 提供 `basis`、`cameraBasis`、`rotate` 供 `map.js`、`effects.js` 计算聚焦旋转与局部姿态；`begin/end` 管理画布与 `drawImage` 合成；`accelerated` getter 暴露当前是否使用 WebGL 2（`controls.js` 据此选择帧率上限与「查看环内」是否显示）。
- 回退：`getContext('webgl2')` 失败、着色器/程序初始化失败，或 `webglcontextlost` 时，`active=false`，改用 `raster()` 软件光栅器（逐三角形深度缓冲，按 `models` 程序几何绘制，支持 `giant` 分层、透镜、轨道带 z 缓冲与简单材质）；`webglcontextrestored` 时重新 `setup()`。`useRig(active)` 同步切换 `cycle`。
- 灯光、材质与细节为实时近似，不是游戏原始着色器；运行时不采样贴图，颜色来自顶点反照率（烘焙时按 UV 采样的颜色）与程序色调。

### 2.9 `site/js/effects.js`：动态效果与极轴标记

- 与 `cycle.js`/`map.js` 协作的 Canvas 叠加绘制：
  - `launchState`、`drawLaunchMeshes`、`launchLight`：轨道探测炮发射闪光、探测器（`scout`）、追踪器（`tracker`）、尾焰与碎屑；
  - `deepAngles`、`navigationLight`：深空卫星姿态与红色信标。WebGL 路径经 `scene3D.beacon()` 与轨道带共用深度测试；软件路径用 Canvas 光晕，随深度顺序被前景瓦片遮挡。信标脉冲为 `pow(.5+.5·cos(TAU·sim.t), 8)`（约每秒一次）。
  - `crustBasis`、`impacts`：碎空星撞击/熔岩拖尾；
  - `whiteFlash`：白洞喷出闪光；
  - `recordAxis`、`drawAxes`：自转轴虚线、N/S 极点与标签。透视近景中按与网格相同的透视除法计算轴线/极点屏幕位置（`slopeX = dx + (x−lens.cx)·depth·lens.invF` 等），实心/空心表示朝向，正对极点时的处理；白洞站/陌生者号只画旋转轴不标 N/S 文字；隐藏界面时 `recordAxis` 不记录极点，`drawAxes` 也不绘制；N/S 文本与 `#scene` 的 `aria-label` 摘要按当前界面语言输出；
  - `stationAngles`、`launchAngles` 等姿态计算。
- 极轴绘制所需旋转矩阵来自 `render3d` 的 `cameraBasis`，因此旋转视角时极点标注与模型保持一致；透视投影下极点位置也随相机焦距变化。

### 2.10 `site/js/map.js`：状态、布局、投影、拾取与主绘制

- **状态**：`options` 默认 `{language:'zh-CN', labels:true, orbits:true, poles:false, focusFront:false, realScale:true, inverted:true, orbitFocus:true, autoHide:true, hideMarks:false, level:30, scopeLevel:30, light:80}`；`sim` 含 `t, speed, paused, moon, inspectScout, transparency, photo, inside, interior, focus, hover, quiet, fps, skipped`（本实现无桌面宿主暂停字段）；`homeView` 保存默认全图（`yaw:0,pitch:0,z:1,dx:0,dy:0,dz:0,shiftX:0,shiftY:0,perspective:0`），`view`/`goal` 由它复制并随交互变化；`inspect = {yaw, pitch, zoom}`；另有 `blend`、`tracked`、`originX/Y/Depth`、`lens` 等相机状态。`sim.paused` 初始值取自 `matchMedia('(prefers-reduced-motion: reduce)')`；`overview`（首次聚焦前的 `goal` 快照）在 `controls.js`。
- **数据**：`bodiesInfo`（15 个天体的中英文名与中英文线索四元组）、`twinInfo`（灰烬/余烬，四元组）、`anomaly`（未发现位置时的「遮日异常」四元组）、`scoutInfo`（挪麦探测器，四元组）、`tr`/`bodyName` 语言辅助、`primary`/`moons`（浏览布局参数）、`bodies`/`byId`。
- **转向与移动端坐标**：`resize()` 中 `turned = innerWidth < innerHeight && (innerWidth <= 600 || matchMedia('(pointer:coarse)').matches)`；竖握手机时交换 `W/H` 为横屏坐标系并给 `body` 加 `turned` 类。`controls.mapPoint(x,y)` 把原始指针坐标换算为旋转后的横屏坐标，指针、滚轮、提示与触屏都经过它。`vertical`、`unit`、`base` 仍按画面比例计算。
- **布局**：`layout()` 依 `sim.t` 计算天体位置：轨道相位、沙漏双星分离、沙柱/白洞/深空卫星/陌生者号；浏览模式通过 `fitGroups()`（按轮廓缩放相邻天体组）、`separate()`（把彗星挪到最近空位）、深空卫星信标缩放与 `clearance` 保证投影净空；真实比例模式直接用米制尺寸、不做避让。`elevation = asin(base) + view.pitch`（不夹取）、`tilt = sin(elevation)`、`depthCos = cos(elevation)`，可连续越过极点。`orientScene()`/`inView()` 在保持相对朝向时把环境随聚焦旋转。陌生者号在 `(front && 与太阳投影重叠) || sim.focus || blend` 时加入 `byId`（`cloaked = !sim.inside`）；`positionCamera()` 末尾对 cloaked 陌生者号追加可见性条件：位于太阳前方、太阳可见且与日面投影相交（允许部分遮日）。
- **相机与投影**：`project()` 使用 `yaw` 与 `elevation/tilt/depthCos` 的平行投影；`unproject()` 同时用屏幕位置与深度反解世界坐标。`positionCamera()` 计算跟随偏移、`goal.perspective`（普通目标为 1，遮日的陌生者号为 0）、近景缩放倍率 `goal.z`（`1.25–360`，深空卫星可到 `10000`；基础倍率由目标 `extent`/`r` 得出，太阳站与双星不再另加特例系数；再乘 deep ×1.22、陌生者号内景 ×1.13、白洞站 ×.43/.64、深巨星、探测器、彗星 ×.7、遮日陌生者号与竖屏 ×.92 等系数，以及 `inspect.zoom`）、镜头中心与 `origin`、`lens.focal = max(.5·max(W,H), .68·min(W,H))`、`lens.invF = view.perspective / lens.focal`、`lens.depthRate = .16·(invF + 1/(2200·scale))`，再以 `screenPoint()` 回填每个天体的 `sx/sy/sr/w/depth`。`goal.shiftX/Y` 在聚焦时把目标略偏离中心，`sim.quiet` 时归零使目标居中。`tracked` 平移补偿的系数改用 `goal.z`（旧版按 `follow ? 0 : 1`），使缩放/聚焦过渡时目标平移连续。
- **拾取**：`hit(x,y,precise)` 首先检查遮日的陌生者号：`s?.cloaked && s.visible && hypot(x−s.sx,y−s.sy) <= max(18,s.sr+7)` 即返回 `stranger`，不要求点在太阳圆盘内（部分遮日的外沿也可命中）。`precise && sim.focus && scene3D.accelerated` 时调用 `scene3D.pickAt(x,y, ()=>drawMeshes(ordered))` 精确取像；否则按 `sceneObjects()` 的深度顺序测试屏幕轮廓。`pinned`（开启 focusFront 的聚焦目标）在屏幕拾取中取 `Infinity` 深度；双星按 `twinOrder()` 逐颗测试；深空卫星的名称/引线也依赖 `hit()` 判断是否被挡。
- **绘制顺序**：`draw(t)` 清屏；`t >= whiteout` 时只画名称与 `drawPassage` 并返回；否则调用 `drawSystem(c,t)`（可传入离屏 Canvas，供 `preparePassage` 渲染下一轮首帧）。`drawSystem`：`skyBasis = basis(-view.yaw, elevation, vertical ? -π/2 : 0)`，`sky.paint(..., lens.cx, lens.cy, mix(.42·max(W,H), lens.focal, blend))`、`sky.twinkle` → `sceneObjects()` → 熔岩、光晕/彗尾/量子照片环 → `focusAxes.length=0` → WebGL 且非内景/探测器时，先把 `launchLight`（`t<45`）与 `supernova.burst` 画在网格之前（模型深度会逐像素遮挡）→ `drawMeshes(ordered,c)`（含 `focusFront` 的 `pin()`）→ `drawTracks()` → `drawHover()` → 深空卫星信标 → `supernova.plasma()` → `scene3D.end()` → 发射/撞击/白洞闪光（WebGL 路径此时不再重画 `launchLight`）→ `drawAxes()` → 遮日黑盘/太阳帆闪光 → `drawNames()` → 软件路径的 `supernova.burst` → `drawPassage`（`t > whiteout − 4`）。`document.body.classList.toggle('transit', t > whiteout − 2.25)`。
- **聚焦不压暗场景**：`drawSystem()` 对所有天体都设 `c.globalAlpha=1` 与 `b.brightness=1`，不再按 `blend` 调暗非聚焦天体（`byId.probe.brightness` 等也恒为 1）；`blend` 只用于镜头、投影与返回过渡。右侧说明的深色衬底来自 `map.css` 的 `#detail:before` 径向渐变（`radial-gradient(ellipse closest-side,#03070df7 44%,transparent 100%)`），不压暗场景。
- **聚焦置前**：`sceneObjects()` 按深度排序，开启 `options.focusFront` 且聚焦组未 cloaked 时把该组移到最后（`ordered.splice`）；`drawMeshes()` 对 `b.id === sim.focus` 调用 `scene3D.pin()`；`twinOrder()` 在聚焦单颗双星且置前时把该星排到双星之前并 `pinned` 处理，整体聚焦时仍按 `pair.ashNear` 深度排序；陌生者号 cloaked 时不触发。`drawModel` 统一经 `scene3D.draw` 绘制，`drawSand` 与 `beginTwins/endTwins` 负责沙柱共享深度。
- **悬停选中框**：`drawHover()` 读取 `byId[sim.hover]`；当界面未隐藏、候选可见且不是当前聚焦组时，在候选中心深度平面上用 `scene3D.track` 画四段圆角弧并 `flushTracks()`。它与天体共用深度测试，因此被前景天体遮挡（WebGL 与软件路径一致）；`drawBody` 中旧的 Canvas 屏幕空间弧线已移除。
- **名称**：`labelNodes()` 创建 DOM 按钮（初始文本与 `widthEm` 由 `applyLanguage()` 按当前语言填充并测量），`drawNames()` 用 `el.widthEm` 做避让与引线；小天体（废岩星、空心灯、轨道探测炮、太阳站）仅在悬停或放大时显示；`sim.quiet`、`blend < .44`、`view.z < .4`、`t >= nova` 与深空卫星被遮挡时不显示。

### 2.11 `site/js/score.js` 与 `tools/score.py`：合成参数数据与生成

- `score.js` 是生成文件（约 4.3 MB；首行为 `'use strict';`，第 2 行为 `// Generated with tools/score.py ...` 注释）：`const musicScore={rate:24000, ...}`，包含 `ember`、`rock`、`brittle`、`giant`、`dark`、`sixth`、`stranger` 七条独奏与 `endTimes`。每条为 `{length, layers:[...]}`；`length` 对独奏为 1,001,739（64 拍 @92 BPM 的 24 kHz 采样数），`endTimes` 为 2,100,000（87.5 秒）；每层 `{channel, hop, tones, noise?}`：`channel` 0 为 mid、1 为 side，`tones` 为 base64 的逐帧振荡器参数（数量、频率、电平索引、相位），`noise` 为三频段噪声包络。
- `tools/score.py`：用 NumPy 与 FFmpeg 从本地参考文件分析——`ref/audio/AudioClip/OW_TravelerTheme_*.wav`（独奏）和 `ref/audio/10 - End Times.mp3`（末段）；24 kHz 立体声解码后取 mid/side；按各声部 hop（10–22 ms）、最大分音数与频段做 STFT 峰值跟踪，保存频率（0.2 Hz 单位）、电平（dB→0–255 索引）与相位，另按 1.2–2.6、2.6–5.3、5.3–11 kHz 三个频段保存噪声包络；末段截取 87.5 秒并在末尾 1.85 秒平滑淡出；以 ASCII/LF 写出 `site/js/score.js`。
- `score.js` 与 `proxies.js` 均在 `.gitattributes` 标记 `linguist-generated=true -diff`，不手改。`ref/audio/` 与 `ref/final.mp4` 仅本地保留（`ref/` 已忽略），运行时不读取；详见 [README.md](../README.md#素材来源与权利声明)。

### 2.12 `site/js/music.js`：加性合成与尾声音效

- `synthesize(audio,part,volume)`：按 `musicScore.rate` 创建单/立体声 `AudioBuffer`（只要任一层 `channel===1` 即立体声）。用 32768 项余弦表与电平表 `10^((i−240)/50)` 逐帧累加各分音；每帧 `hop` 进行，重叠 2×hop 的升余弦窗做衔接，相位以窗口中心计以在滑音时保持相干。三频段噪声由固定种子（`rng(74932)`）随机噪声经 1770、3700、7550 Hz 带通产生，按 `noise` 包络调制；每 16 帧若耗时超过约 8 ms 则 `scheduler.yield()` 或 `setTimeout(0)` 让出主线程。最后 `mid±side` 还原左右声道。
- `renderSignals(audio)`：按独奏响度增益（`ember .85、rock .62、brittle .76、giant .72、dark 3、sixth .47、stranger 1.02`）依次合成 7 条循环声部，返回 `{id: AudioBuffer}`。由 `signalscope.start()` 惰性调用并缓存（`score`）。
- `renderNova(audio)`：合成 `LOOP − collapse = 43.314` 秒立体声缓冲（时间轴从 `collapse − nova = −10` 秒到 `LOOP`）。用带通噪声与分段包络构造坍缩、冲击波、风、碎裂与面罩低鸣；inward/suction/pressure/wind/embers 五段振幅包络的线性断点据 `ref/final.mp4` 的宽带测量设定（见 `music.js` 的注释与 `envelope()` 调用）；关键偏移：`impact = whiteout − nova = 23.814` 秒、`mask − nova = 1357.614 − 1330 = 27.614` 秒；包含约 0.5 秒近真空、46/94 Hz 冲击、40.8 Hz 及泛音低鸣，以及相对 `mask` 的 5.14–5.56 秒吸气，最后 `0.87·tanh` 限幅。由 `finale` 按需调用。
- 依赖 `score.js`（`musicScore`）、`sky.js` 的 `rng` 与 `cycle.js` 的 `smooth`；不包含调度，也不访问 DOM。

### 2.13 `site/js/finale.js`：尾声时钟与调度

- 常量：`start = schedule.musicEnd − musicScore.endTimes.length/musicScore.rate = 1235.1`；两个 cue：`[start, musicEnd]` 用 `synthesize(audio, musicScore.endTimes, .30)`，`[collapse, LOOP]` 用 `renderNova(audio)`。`finale.active` 为 `sim.t >= start` 的 getter。
- `update(seek=false)`：若 `active` 变化则 `updateMix()`（尾声时 `musicBus` 为 0，`backgroundBus` 仍按背景音量；`finale` 输出接 `backgroundBus` 下增益 `1`，绕过环境音压低）。当 `soundOn && options.level > 0 && !audioBlocked()` 时，在距 cue 起点 `10 × speed` 秒内开始合成，完成后缓存；每个 cue 只合成一次（失败会 toast）。不满足条件（非 active、静音、暂停、音频未运行）则停止并清空 anchor。
- `scheduleCue()`：1× 时每个 cue 一个连续 `AudioBufferSource`；其它倍速时把 cue 切成 0.125 秒短片段、以 0.025 秒交叠、按原采样率播放（保持音高、只改变速度）；`fadeIn/fadeOut` 防止拼接爆音。`anchor={clock,time,speed}` 记录 `audio.currentTime` 与 `sim.t`；`seek`、速度变化或时钟漂移超过 0.12 秒时 `stop()` 并重锚。`stop()` 逐个停止 source。
- 接线：`controls.render()` 每帧在推进时间后调用 `finale.update()`；`seek` 的 `oninput`、`pauseState()` 与 `setSpeed()` 也调用 `finale.update(...)`；`updateMix()` 由 `controls.js` 定义并同时处理 `backgroundBus`、`musicBus` 与环境音。进入尾声时 `signalscope.update()` 将声部增益降为 0、`#ensemble` 设为 disabled；回拨后恢复。

### 2.14 `site/js/signalscope.js`：信号镜、发现标记与合奏

- **数据与状态**：`travelers = ['ember','rock','brittle','giant','dark']`，`ids = [...travelers,'sixth','stranger']`，信号源 `sources = [...ids,'timber']`；`playerFor(id)` 把 `timber` 映射为 `dark`、`twins` 映射为 `ember`。`players` 保存中英文角色名（埃斯科、所莱内姆等）；`ensembleLevels` 为人工设定的七人相对电平；`arrangement` 记录每个声部的 `[入场, 淡出开始, 结束]` 拍。发现集合从 `localStorage` 的 `outerwilds.signalscope.discoveries` 读取/写入（禁用存储时静默失败）。`markers` 在 `#discoveries`（波形上方）与 `#signalList`（天体索引）各建立 7 个 `.voice` 元素（`.secret` 为隐藏演奏者）；`glow = $('echo')`、`hint = $('signalHint')`。位置发现单独使用 `locationKey='outerwilds.discoveries.locations'`、`locationIds=['stranger']` 与 `locations` 集合；`echoLifetime=6000`、`echoExpires=0` 是引导光晕的毫秒计时。
- **解锁与发现标记**：`showUnlock()` 让 `#ensemble` 只在五位初始探险家全部发现后可见；标题在七人全发现后为 `Travelers’ encore`，否则 `Travelers`。对两处 `markers`，`secret = !travelers.includes(id)`、`known = found || !secret`；未发现的隐藏演奏者 `name=''`、`marker.hidden=true`、移除 `aria-label`（没有 `???` 占位），已发现或非隐藏者才显示姓名、`.found` 与 `aria-label`。`showUnlock()` 末尾调用 `controls.syncDiscoveryState()`（存在时）。`discover(id)` 首次发现时写入集合并持久化；`discoverLocation(id)` 只写 `locations` 与位置键（用于 stranger）；`resetDiscoveries()` 先 `finishEnsemble()`（若在合奏），清空 `discoveries` 与 `locations` 两个集合及两个 `localStorage` 键，再 `showUnlock()`。`hasDiscovered(id)`、`hasLocation(id)` 暴露给 `controls` 判断。
- **回声与引导**：`observeMoon(q)` 每帧由 `controls.render()` 调用：有量子卫星时 `lastMoon = unproject(q.original||q)` 并清空 `echoWorld`/`echoExpires`；无卫星且 `sim.moon===5` 且有 `lastMoon` 时令 `echoWorld=lastMoon`、`echoExpires=performance.now()+echoLifetime`（6000），`lastMoon=null`；`sim.moon!==5` 时清空 `echoWorld`、`echoExpires` 与 `lastMoon`。`echo = echoWorld && screenPoint(inView(project(...echoWorld)))`，`echo.sr=14`。因此每次到第六位置都会在上一可见位置生成新光晕，已发现后也如此。`updateGuide()`：`show = echoWorld && performance.now()<echoExpires && available('sixth')`；`#echo` 按 `show` 显隐；`#signalHint` 仅在 `show && !active && !discoveries.has('sixth')` 时显示（纯文字、不可点击）；两者各约 6 秒后自动隐藏。隐藏后 `echoWorld` 仍保留（`available('sixth')` 为真，近场仍可收听）直到卫星离开第六位置。`available(id)` 要求源可见、在屏内、未处于 `sim.inspectScout`；`available('sixth')` 只看回声是否可用；`available('stranger')` 只要求其可见（遮日异常或近景）；其余要求 `!sim.inside`。
- **接收与多源混合**：`update()` 每帧计算。准星取 `pointer`/触摸 `tap`/画面中心；`range = max(36, min(W,H)·.09)`。对 `sources` 中每个源按准星到其投影轮廓的距离 `edge` 独立求强度：`near = edge===0 ? 1 : (1−smooth(3,range,edge))·smooth(0,min(16,edge),gap)`；`silentGap` 跳过该源所属演奏者的源。`far` 只给五位初始探险家；`wide = onEcho ? 0 : 1−smooth(.13,.4,view.z)`，其中 `onEcho` 要求准星落在 `echo` 内且 `(view.z>=.4 || sim.focus || !discoveries.has('sixth'))`。`level = mix(near, far, wide)`；陌生者号在 `!sim.inside` 时 ×0.18。同一演奏者的两个源（dark / timber）取 `max`，不叠加；`total` 为各演奏者强度之和，`peak` 为单源最大强度。**聚焦与悬停不再决定声源，也不再决定能否发现。**
- **识别**：`!wide && cursor && level===1` 的源中取距离最近者（`identifiedNear`）作为 `identified`；若 `onEcho` 则 `identified='sixth'`；存在 `identified` 时调用 `discover()`。识别文本 `已识别的信号：<角色>`（英文 `Identified signal: …`）在 `active && !sim.quiet` 时更新。`#reticle` 随准星移动，圆环颜色 `reticleColor(peak)` 在白色 `#fff`（0）、`#a85f5f`（0.5）、`#80fea6`（1）之间线性插值；`#waveform` 从 `AnalyserNode` 取时域数据画正弦包络。
- **独奏与合奏**：`start()` 惰性 `renderSignals(audio)` 一次，`when = audio.currentTime + .02`。信号镜收听：为全部 7 个声部各建一个 `loop=true` 的循环源，全部在 `when` 同刻开始；`update()` 以 `levels[id] × mix(1/max(1,total), ensembleLevels[id], wide)` 写入增益（`setTargetAtTime`，陌生者号 0.16 s、其余 .045 s；陌生者号另经 400↔9000 Hz 低通，进入近景时打开）。合奏：只对已发现声部建源；按 `arrangement` 的拍数换算 `beat = buffer.duration/64`（约 0.652 秒），在 `when+enter*beat` 启动并以 `enter%64*beat` 为循环偏移、播放 `(end−enter)*beat`；淡入为首声部 .025 s、其余 .45 s，淡出区间为 `[fade,end]`；班卓琴 `onended = finishEnsemble`。合奏期间 `update()` 不再改声部增益，`#scope` 的开关不会打断正在进行的演奏。`syncPlayback()` 统一处理 `#receiver` 显示、`#scope`/`#ensemble` 的 `aria-pressed`、状态文字与启停。`toggleEnsemble()` 在按钮隐藏、`finale.active` 或音频不可用时直接返回；否则 `stop()` 后开启合奏，或在合奏时调用 `finishEnsemble()`；`finishEnsemble()` 停源、`ensemble=false` 并 `syncPlayback()`（若信号镜仍开则恢复循环收听）。
- **编排**：`arrangement` 的拍数为 `brittle [0,344,352]`、`dark [32,288,308]`、`giant [64,256,288]`、`ember [96,264,300]`、`rock [128,312,320]`、`sixth [160,256,280]`、`stranger [192,256,296]`。班卓琴先起，其余每 32 拍（按 92 BPM 约 20.87 秒）加入，未发现的隐藏声部不建源；各声部到自己的淡出拍开始淡出，班卓琴在 352 拍（约 229.57 秒，约 3 分 50 秒）结束并触发自动停止。
- **环境音与尾声联动**：`updateAmbience(finale.active ? 0 : ensemble ? 1 : peak)`；`#ensemble` 在 `finale.active` 时禁用，`toggleEnsemble()` 亦拒绝；尾声中 `musicBus` 为 0，因此信号镜与合奏静音。`drawWave()` 在静音、`scopeLevel` 为 0 或尾声时画零线。
- 暴露 `{active, enabled, toggle, update, available, observeMoon, toggleEnsemble, showUnlock, resetDiscoveries, discoverLocation, hasDiscovered, hasLocation}`。

### 2.15 `site/js/controls.js`：输入、界面、音频总线与主循环

- **启动与初始化**：依次执行 `resize()`、`labelNodes()`、`setupEvents()`、`catalog()`、`applyLanguage()`、`wake()`、`visibility()`；`catalog()` 生成带缩略图与 `dataset.id` 的 15 个索引按钮，但先只挂载除 stranger 外的 14 个（stranger 按钮存入 `catalogEntries`，位置发现后由 `syncDiscoveryState()` 追加），`applyLanguage()` 再填充各语言文本。`visibility()` 监听页面可见性与 `contentvisibilityautostatechange`，并在恢复可见时处理量子卫星转移（若当时聚焦量子卫星则先 `leaveFocus()`）；它还会调用 `updateSound()`。
- **输入**：拖动（总览旋转/平移、近景绕目标旋转或单独旋转模型、点击拾取）、滚轮、键盘、按钮、弹层；`pointer capture` 与 `pointerType` 处理触屏。所有指针/滚轮坐标先经 `mapPoint()` 转换，适配竖握旋转。拖动时若 `sim.focus` 则改 `inspect.yaw/pitch`（可连续越过极点），否则改 `goal.yaw/pitch`（全图拖动也允许越极）；`panning` 条件为 `e.shiftKey || e.button !== 0`——放大后左键拖动仍是旋转，平移始终要 Shift 或非左键。`pointerup` 未移动时：点中其他天体（`drag.id && drag.id !== sim.focus`）调用 `focusBody(drag.id, !!sim.focus)`；已在聚焦时点空白处调用 `leaveFocus()`（恢复首次聚焦前视角）；全图点空白不改变视角。`#resetDiscoveries` 调 `signalscope.resetDiscoveries()` 并 toast「已重置发现进度」；`#signalHint` 不再有事件（纯文字提示，`pointer-events:none`）。`#signal`、`#towerJump` 已移除；陌生者号未发现位置前没有索引入口，首次由日面阴影点击（`hit` 返回 `stranger`）或直接 `focusBody('stranger')` 进入，发现后才能从索引进入。
- **缩放**：`zoomTo(z,x,y)` 在总览把 `goal.z` 夹取到 `0.06–9`（6%–900%）并围绕指针缩放、平移；聚焦时只改 `inspect.zoom`，夹取 `0.53–1.63`。`#zoom` 显示百分比，聚焦深缩放时显示 `×`；点击 `#zoom` 在聚焦时调用 `leaveFocus()`（回到首次聚焦前视角），在总览时把 `goal.z` 归 1 并清平移。
- **时间与设置**：`updateTime(force)`（倒计时/循环末段/进度条/缩放百分比）、`setSpeed()`、`setOption()`、`pauseState()`、`restartLoop()`、`replay()`（观测按钮）、`updateObservation()`（读数、事件文案与按钮可见性）、`measurements()`（真实比例读数）。`replay()` 不再接受 `tower` 参数：`deep` 不再跳到 stranger（「查看异常影像」已移除）；`probe`/`brittle`/`white`/`giant`/`comet`/`stranger` 分别跳到对应时刻，`brittle`/`white` 使用 `nextFragment(id)`，恢复 1× 并 `wake()`。`updateObservation()` 对 `deep` 只显示轨道角度并使 `#eventJump` 隐藏；`#towerJump` 的 DOM、点击绑定、`sim.followTower` 与 `markTower()` 均已删除，高塔到达白洞时不再自动 `focusBody('white')`（高塔仍会坠落、经白洞喷出）。`setOption('language', ...)` 更新 `#language` 并调用 `applyLanguage()`；`realScale`/`orbitFocus` 变化刷新说明文字并清空 `frozenKey`；`level`/`scopeLevel` 调用 `updateSound()`；`autoHide` 调用 `wake()`；`hideMarks` 切换 `body.hideMarks`；`light` 只改 `#stars` 透明度。`#seek` 的 `oninput` 设置 `sim.t` 并调用 `finale.update(true)`。
- **声音总线**：全局 `soundOn=true`；`ensureAudio()` 首次创建 `AudioContext`：`master`（`Number(soundOn)`）→ destination；`backgroundBus`（`level/100`）与 `musicBus`（`finale.active ? 0 : scopeLevel/100`）均接 `master`；`ambience` 接 `backgroundBus`。`startAmbience()` 在音频运行后创建 7 个振荡器与慢速 LFO。`updateAmbience(strength)` 计算 `duck = .75·strength·min(1, scopeLevel/30)`、`gain = finale.active ? 0 : .02·(1−duck)`；先 `cancelScheduledValues(now)` 并把当前值钉住（`setValueAtTime(param.value,now)`），目标为 0 且 `soundOn && audio.state==='running'` 时用 `linearRampToValueAtTime(0, now+3)`（约 3 秒淡出），其余目标用 `setTargetAtTime` 平滑；回拨时重新按目标恢复。`updateMix()` 同步三条总线的目标值；`updateSound()` 设置 master、调用 `updateMix`/`finale.update`、在 `audioBlocked()`（`document.hidden || sim.skipped`）时挂起、否则按用户手势与状态恢复；`setSound()` 切换总开关并更新图标与 `aria-pressed`。`resumeOnInteraction` 在 `pointerdown/pointerup/keydown` 时恢复被自动播放策略挂起的音频（点击 `#sound` 除外）。
- **语言与文案**：`index.html` 中的 `[data-en]` 与 `[data-en-label]` 在启动时收集到 `translations`；`applyLanguage()` 只替换首文本节点或 `aria-label`，保留输入控件、SVG 图标、事件处理与键盘焦点，并刷新页面标题、`document.documentElement.lang`、`names`/`catalog` 文本、`optionLabels()`、`pauseState()`、`fullLabel()`、`soundLabel()`、`photoLabel()`、`updateTime(true)` 与当前 `#detail`（通过 `tr()`/`bodyName()` 选择中文或英文，标题、线索、读数、事件文案、按钮和 `aria-label` 同步更新），随后清空 `frozenKey`。切换语言不修改 `sim.t`、`paused`、`view`、`inspect` 或 `sim.focus`；不写入本地存储，刷新后回到默认 `zh-CN`。`applyLanguage()` 还会切换 `body.hideMarks` 并调用 `signalscope.showUnlock()`：刷新两处发现标记的文字/状态与 `#ensemble` 的显隐；`names` 与索引按钮的名称经 `nameInfo(id)` 取值（未知位置的 stranger 为 `anomaly`「遮日异常」，位置发现后为 `bodiesInfo.stranger`「陌生者号」），随后 `syncDiscoveryState()` 会再按当前语言更新一次。信号镜的识别文字与合奏标题由 `signalscope` 动态设置，标题固定为 `Travelers`/`Travelers’ encore`。
- **隐藏界面与自动隐藏**：`hideInterface(hidden)` 设置 `sim.quiet`、给 `#hud` 加 `asleep`、给 `#space` 加 `quiet`，把 `#hud/#names/#detail/#print` 设为 `inert`，清空悬停与 `frozenKey`。`wake()` 在 `manualHide` 为真时直接返回；否则恢复显示并重置 5 秒计时器；计时器仅在无打开面板且未拖动时隐藏。页面初始化时调用 `wake()`，因此默认 `autoHide=true` 时无需任何输入就会启动闲置计时。`H` 键切换手动隐藏（`manualHide`），期间拖动/指针移动不会唤醒；`Tab` 解除 `manualHide`。
- **近景交互**：`focusBody()`、`showDetail()`、双子目标切换、`cloudRange`、`inspectScout`、`interior`、`photo`/`print`、`blink()`、`approach`。`focusBody(id, keepView)` 在 `keepView && orbitFocus` 或双星组内切换时保留 `inspect.yaw/pitch`，其它情况将二者归零；`inspect.zoom` 总会重置为 1。`#interior` 的显示条件为 `sim.inside && typeof proxyData !== 'undefined' && scene3D.accelerated`。`blink()` 在拍照时不动卫星；若正在聚焦，则先 `leaveFocus()` 再调用 `stepMoon()`。`showDetail()` 把 `outside = id==='stranger' && !sim.inside`、`shadow = outside && !strangerKnown()`：未发现位置时显示 `anomaly`（「遮日异常」），已发现后在外部显示 `bodiesInfo.stranger`（「陌生者号」）；`#approach` 只要 `outside` 就显示，`#dragTip` 在 `outside` 时隐藏。`#approach` 的处理为 `sim.inside=true; signalscope.discoverLocation('stranger'); showDetail();`；`discoverLocation` → `showUnlock()` → `syncDiscoveryState()` 追加索引项、更新地图标签并重绘当前详情。
- **主循环**：`render(now)` 以 `sim.fps`（软件回退时上限 12）节流；推进 `sim.t`（暂停时不推进）；到达 `LOOP` 时 `sim.t %= LOOP; restartLoop(); Object.assign(view,goal); blend=0; returning=null; tracked=undefined; return;`，直接回到新一轮全图。随后 `finale.update()`、量子卫星自动切换、平滑相机与聚焦混合、`preparePassage()`（在 `layout()` 前构建过场首帧）、`layout()`（若聚焦目标已不在 `byId` 中则 `leaveFocus()`）、`positionCamera()`、量子卫星可见性检查、`signalscope.observeMoon()` 与 `signalscope.update()`、`draw()`、`updateTime()`、`updateObservation()`；暂停且画面稳定时用 `frozenKey` 跳过重复绘制（键包含 `options.language`、`options.focusFront`、`options.realScale` 等影响画面的状态；`hideInterface()` 与改变选项时会清空它；新增画面状态时请同步加入该键或清空）。
- **视角快照与清理**：`focusBody(id,keepView)` 在进入聚焦前（`!sim.focus`）把当前 `goal` 存到 `overview`；切换聚焦目标不覆盖它。`leaveFocus()` 保存返回动画（若开启 `orbitFocus`）、清除 `manualHide`、聚焦/近景/内部观察与 `inspect`，将 `goal` 恢复为 `overview`，用 `wrapAngle` 把 `view.yaw/pitch` 沿最短角度接回，再 `wake()`；它不清除 `options`、云层透明度、量子照片与已发现信号。`reset()` 先把 `overview=homeView` 再调用 `leaveFocus()`（回到默认全图）；`restartLoop()` 调用 `cycle.begin()`、`reset()`、收起照片并把 `sim.moon` 置 3，不触碰发现进度。

### 2.16 入口页面与样式

- 唯一入口 `site/index.html` 加载 `map.css` 与 16 个 `js/*.js` 脚本。界面新增/变化的元素包括：`#echo`（`#space` 内的淡紫回声光晕，默认隐藏）、`#signalHint`（纯文字 `<div role="status" aria-live="polite">`：「未识别的信号」，无图标/键帽，默认隐藏且 `pointer-events:none`）、`#ensemble`（**默认 `hidden`**，五位初始探险家全部发现后才显示）、`#scope`（信号镜，`aria-keyshortcuts=S`）、`#scopeHelp` 隐藏说明、`#receiver`（`#reticle` 为单个 `<circle r="39">` 圆环；`#tuner` 依次含 `#discoveries` 发现标记、`#waveform`、`#identified`）、`#sound`（默认 `aria-pressed=true`）、`#autoHide`（默认勾选）、`#hideMarks`（「隐藏发现标记」，默认未勾选）、`#level`（背景音量，默认 30）、`#scopeLevel`（音乐音量，默认 30）、`#resetDiscoveries`（「重置发现进度」按钮）及 `#backgroundNote`/`#musicNote`。天体索引新增 `#signalHeading`（「信号发现进度」）与 `#signalList`（七位演奏者标记，和 `#discoveries` 同步）；旧设置面板的 `#signal` 按钮与事件区的 `#towerJump` 均已移除，`#eventInfo` 只剩 `#eventText` 与 `#eventJump`（深空卫星不显示事件按钮）；未知位置时 `#entries` 只有 14 项，位置发现后 `syncDiscoveryState()` 追加 stranger 按钮至 15 项并更新名称。设置面板底部继续提供非官方同人声明、MIT 许可链接、素材来源与权利声明（含侵权删除）链接及 Mobius 同人内容政策链接。需要语言切换的文案使用 `data-en`（首个文本节点）或 `data-en-label`（`aria-label`）标记；新增可见文案请同步补上属性并在 `tr()` 中提供英文。
- `site/map.css` 负责布局、弹层、响应式断点与 `#print` 照片卡；新增 `#echo`（56px 径向淡紫光晕，`::after` 呼吸环；`prefers-reduced-motion` 下不动画）、`#signalHint` 纯文字提示（无边框/底色/悬停，`pointer-events:none`，`text-shadow` 阴影）、`#discoveries`/`#signalList` 与 `.voice` 标记（圆形；`.secret` 旋转 45° 为菱形；`.found` 点亮/变色），`body.hideMarks` 同时隐藏 `#discoveries`/`#signalList`/`#signalHeading`；`#reticle` 改为 3px 描边、默认白色并带三层 `drop-shadow` 发光（颜色由 JS 按强度设置）；`#tuner` 与 `#signalHint` 共用底部居中定位，并适配 `.turned` 与窄屏；`#options #resetDiscoveries` 单独设样式。原有的 `#ensemble`/`#receiver`/`#waveform`/`#identified`、`#hud.asleep`/`#space.quiet` 的淡出与禁用、`.transit` 过场时隐藏界面但保留时间轴（时钟可悬停/聚焦/暂停时重新可操作）、`body.turned` 的整页 90° 旋转与横屏布局坐标、`@media (max-width:360px)` 在未旋转的窄窗口隐藏时间表盘与全屏按钮（`.turned` 下恢复显示），以及手势与 `touch-action` 规则保留。

## 3. 数据流

```text
site/index.html（唯一入口，16 个 <script defer>）
├─ 星图与渲染
│   sky → astronomy → geometry → proxies → mesh → cycle → supernova → passage → render3d → effects → map
│                                  │            │
│                                  │            └─ meshLibrary：15 组由 proxies 解码 + extras；其余键用 models
│                                  └─ proxyData（约 9.8 MB，本地模型数据，权利见 README.md）
└─ 声音
    score.js → music.js ──┬─ renderSignals → signalscope.js（7 条循环声部、发现标记、回声引导与合奏编排）
                          └─ renderNova / End Times → finale.js（尾声音频时钟）
    finale / signalscope → controls.js（AudioContext、总线、静音、音量、环境音压低）→ 扬声器
```

```text
AudioContext
├─ master（soundOn 0/1）─→ destination
│    ├─ backgroundBus（level / 100）
│    │    ├─ ambience（.02 × 压低系数；进入尾声约 3 秒淡出）
│    │    └─ finale.output（1；End Times / 坍缩—新星缓冲）
│    └─ musicBus（finale.active ? 0 : scopeLevel / 100）
│         └─ signalscope output（.85；信号镜 7 条循环声部或已发现声部的合奏）
```

- **本地模型数据**：`typeof proxyData !== 'undefined'`，`meshLibrary` 用 `decode()` 替换 15 组网格并调用 `extras()`；`interior` 与太阳、深空卫星、沙柱、海面、浮岛、黑洞、追踪器等仍由 `geometry.js` 提供。渲染时 `stranger` 默认是 `proxyData` 的外壳，`interior` 是程序生成的内景。
- **软件渲染回退**：`scene3D.accelerated === false`，`render3d.raster()` 始终按 `models` 绘制，`#interior` 隐藏；`cycle.useRig(false)` 切到按 `models` 分组的回退 rig。此时 `proxies.js` 仍会加载（页面脚本的一部分），但绘制改用程序几何；`astronomy.js` 的轨道参数、`cycle.js` 的事件与时间轴、`map.js` 的布局/投影/交互（含悬停选中框深度）、`effects.js` 的效果、`supernova.js` 的 Canvas 爆发、`passage.js`（含 `preparePassage` 的下一轮首帧）、`controls.js` 的界面与全部声音逻辑保持一致。
- **共用部分**：`geometry.js` 始终加载（辅助几何、环内场景与回退）；`astronomy.js`、`cycle.js`、`map.js`、`effects.js`、`passage.js`、`controls.js` 不区分数据来源，统一处理本地模型与程序几何。
- **声音数据流**：`score.js` 提供 `musicScore`；`signalscope` 首次需要时调用 `renderSignals(audio)` 合成并缓存 7 条循环 `AudioBuffer`；合奏时只为已发现声部创建源并按 `arrangement` 在音频时钟上排程，`finale` 在接近尾声时调用 `synthesize`（End Times）或 `renderNova` 并缓存。`controls.render()` 每帧推进 `sim.t` 后调用 `finale.update()`；`finale` 用 `sim.t/speed/paused` 调度尾声音频，`signalscope.update()` 用 `byId` 的屏幕坐标、`view.z`、`pointer`/`tap`、`echoWorld` 计算声部增益与发现（聚焦/悬停不参与）。两条音频路径分别写入 `backgroundBus` 与 `musicBus`，由 `controls` 的总开关、两个音量滑块与环境音压低统一控制。
- **每帧顺序**：`render()` → 推进 `sim.t` →（到达 `LOOP` 则 `restartLoop()` 并切回新一轮）→ `finale.update()` → 自动切换/相机平滑 → `preparePassage()` → `layout()` → `positionCamera()` → 量子卫星可见性检查 → `signalscope.observeMoon()` → `setHover(hit(...))` → `signalscope.update()` →（冻结键判断）→ `draw()` → `updateTime()` → `updateObservation()`。
- **守卫写法**：依赖本地模型数据的代码通过 `typeof proxyData !== 'undefined'`（及必要时的 `scene3D.accelerated`）判断。仓库只提供 `site/index.html` 一个入口；守卫用于支撑软件回退与数据缺失时的降级路径，并让离线布局回归可以在真实网格上运行。

## 4. 22 分钟循环与状态

- **时间基准**：`sim.t` 为从苏醒开始的秒数；`LOOP = 1363.314`（22 分 43.314 秒），`schedule` 定义关键节点（`collapse = 1320` 对应界面上的 22:00 倒计时归零，之后显示「循环末段」正计时；`musicEnd = 1322.6`、`whiteout = 1353.814`、`mask = 1357.614`）。完整事件表与来源见 [simulation.md](simulation.md)。
- **主循环**（`controls.js` 的 `render`）：节流 → 推进 `sim.t`（暂停时不推进）→ 到达 `LOOP` 时取模、`restartLoop()` 并直接对齐 `view` 到 `goal` 返回新全图 → `finale.update()` → 量子卫星自动切换 → 平滑相机与聚焦混合 → `preparePassage()` → `layout()`（目标不可见时 `leaveFocus()`）→ `positionCamera()` → 量子卫星可见性检查 → `signalscope.observeMoon()`/`signalscope.update()` → 冻结键判断 → `draw()`、`updateTime()`、`updateObservation()`。
- **循环边界**：`restartLoop()` 调用 `cycle.begin()` 生成新一轮随机种子（碎空星碎裂、白洞喷出、深巨星风暴与浮岛时序）、`reset()` 清空聚焦/近景/观察状态与 `manualHide`，收起量子照片，并把量子卫星设为默认的深巨星附近（`sim.moon = 3`）；`sim.quiet` 由 `reset()` 的 `wake()` 恢复。自然到达 `LOOP` 与点「重新开始循环」都会触发。`restartLoop()` 不清理 `localStorage` 中的音乐发现进度与陌生者号的位置发现。
- **时间轴**：拖动 `#seek` 只设置 `sim.t`（清空布局缓存并调用 `finale.update(true)`），不调用 `cycle.begin()`，因此同一轮内的碎裂/漂移序列、量子照片与已选聚焦尽量保持；若新时刻某天体不在 `byId` 中，渲染循环会退出该聚焦。回拨到尾声之前会解除尾声对 `musicBus` 与合奏按钮的门控。
- **事件表现**：`cycle.poses` 驱动碎空星岩块、白洞喷出物、轨道探测炮结构段、陌生者号结构/太阳帆/洪水地标与深巨星浮岛；`map.js` 处理太阳半径、太阳站遮挡、彗星消融与离场、沙柱、轨道与标签；`effects.js` 处理发射、撞击、白洞闪光、极轴与信标；`render3d.js` 处理早期太阳表面（多层对流与球面呼吸）、云层透明度、白洞传送绘制、深空卫星读数码、轨道深度与碎空星透镜；`supernova.js` 处理早期边缘热浪/流焰/日珥、日冕、等离子体与爆发粒子；`passage.js` 处理白光与面具；`sky.js` 处理循环中亮星变蓝/熄灭。
- **声音与尾声状态**：`soundOn`（默认 true）、`options.level`/`options.scopeLevel`（默认 30）、`audio/musicBus/backgroundBus/ambience` 构成音频状态；环境音基础增益为 `0.02`，`finale.active`（`sim.t >= 1235.1`）时 `musicBus` 归零、`#ensemble` 禁用、信号镜独奏声部增益归零，环境音按 `updateAmbience` 在约 3 秒内线性淡到 0；`finale.update()` 调度《End Times》与尾声缓冲。合奏声部按预排的音频时钟自主淡入淡出，开关信号镜不打断；暂停时 `sim.t` 不前进，循环声部与合奏仍按音频时钟播放，`finale` 的 source 则暂停并在恢复后重锚；页面隐藏或 `sim.skipped` 时 `audioBlocked()` 为真，`updateSound()` 挂起 AudioContext。`options.hideMarks`（默认 false）只影响 `body.hideMarks` 下发现标记的显示，不改变发现数据。
- **量子卫星**：`sim.moon` 取 0–5（0–4 对应五颗主星附近的轨道，5 为暂时不可见）；`stepMoon()` 排除当前位置，且在 `t >= 900` 后排除沙漏双星（`sim.moon === 0` 时在 900 秒自动转移）；当它离开视野（`moonVisible && !seen`）、页面重新可见或执行眨眼时转移；`sim.photo` 为真时冻结转移并绘制虚线环；`blink()` 通过快门动画换位（若在聚焦则先 `leaveFocus()`）。`signalscope.observeMoon()` 独立记录最后一次世界坐标：卫星每次离开可见位置到第六位置时把上一位置存为 `echoWorld`，在屏幕原位生成 `sr=14` 的淡紫回声（`#echo`）并设 `echoExpires=now+6000`；光晕与「未识别的信号」纯文字各显示约 6 秒。已发现后仍会留下 6 秒光晕，但不再显示文字。光晕隐藏后 `echoWorld` 保持到卫星离开第六位置，近场仍可在原位收听 `sixth`。
- **减少动态效果**：`map.js` 初始化时 `sim.paused = matchMedia('(prefers-reduced-motion: reduce)').matches`，仅影响首次加载；之后由用户手动播放。声音不因减少动态效果自动静音。
- **状态清理与视角恢复**：`leaveFocus()` 清除聚焦、`inspectScout`、`inside`、`interior`、近景旋转与弹层，把 `goal` 恢复为首次聚焦前的 `overview` 快照（`reset()` 则先令 `overview=homeView`），沿最短角度接回 `view.yaw/pitch` 并清除 `manualHide`；它不清除 `options`、云层透明度、量子照片与已发现信号。`restartLoop()` 调用 `reset()`（回默认全图）并额外重置循环与照片、`sim.moon=3`。`hideMarks`、音乐发现与位置发现等应用状态不受聚焦/重置影响，只有「重置发现进度」或清除站点数据会清空这两类发现。`signalscope.discoverLocation('stranger')` 由 `#approach` 调用，位置状态写入 `outerwilds.discoveries.locations` 并让 `syncDiscoveryState()` 追加索引项、更新名称；它不会写入 `outerwilds.signalscope.discoveries`。

## 5. 交互与相机

- **全图（平行投影）**：`view` 是当前值，`goal` 是目标值，每帧按 `1 − exp(−dt·k)` 平滑（拖动时 `k=23`，否则 `7`）。`project()` 先按 `view.yaw` 旋转，再按 `elevation = asin(base) + view.pitch`、`tilt = sin(elevation)`、`depthCos = cos(elevation)` 投影并得到深度；`view.pitch` 不再夹取，越过极点时 `tilt`/`depthCos` 变号，可连续旋转任意多圈。进入/退出聚焦由 `overview` 快照与 `leaveFocus()` 恢复首次聚焦前视角（见下一条）；`reset()` 先把 `overview` 设为 `homeView` 再退出，因此回到默认全图并沿最短角度回正。`unproject()` 用屏幕位置与深度反解世界坐标，供回声与拾取使用。`resize()` 依视口计算 `unit`、`base`、`vertical`、`turned`。总览 `zoomTo` 的 `view.z` 夹取范围为 `0.06–9`（6%–900%），平移记录在 `goal.dx/dy`。
- **首次聚焦前视角与重置**：`focusBody()` 在 `!sim.focus` 时把当前 `goal` 复制到 `overview`；聚焦期间切换目标不覆盖它。点空白处、关闭按钮或 `Esc`、聚焦时点缩放百分比 `#zoom`、眨眼，均调用 `leaveFocus()`：把 `goal` 恢复为 `overview`，把 `view.yaw/pitch` 沿最短角度接回快照，并清除聚焦/内景等状态，所以回到首次聚焦前的角度、平移与缩放。「重置视角」与 `Home` 调用 `reset()`：先设 `overview = homeView` 再退出，回到默认全图；全图 `Esc` 也调用 `reset()`。
- **聚焦（透视近景）**：`positionCamera()` 令 `goal.perspective = follow.cloaked ? 0 : 1`，`blend` 在总览与近景间平滑；`lens.focal = max(.5·max(W,H), .68·min(W,H))`，`lens.invF = view.perspective / lens.focal`，`lens.depthRate = .16·(invF + 1/(2200·scale))`。1440×840 时 `focal = 720`、`invF·W = 2`，水平视场为 `2·atan(1) = 90°`。`screenPoint()` 与 `render3d` 都按 `w = 1 − invF·depth` 做透视除法；`w <= .08` 视为在相机后方，不绘制。`goal.z` 按目标 `extent/r` 计算并夹取在 `1.25–360`（深空卫星可到 `10000`），再乘 deep（×1.22）、内景（×1.13）、白洞站（×.43/.64）、深巨星、探测器、彗星（×.7）、遮日陌生者号、竖屏（×.92）等特例系数与 `inspect.zoom`（在 `zoomTo` 中夹取 `0.53–1.63`）；`originX/Y/Depth` 记录跟随平移。`tracked` 记录上一帧位置以在时间推进时平移相机、保持目标在画面中。聚焦只改变镜头与主体位置，不压暗周围天体：`drawSystem()` 对所有天体使用 `brightness=1`，右侧 `#detail:before` 的深色渐变是唯一的衬底。
- **聚焦时保持相对朝向（`options.orbitFocus`，默认开启）**：`orientScene()` 用 `scene3D.basis(inspect.yaw, inspect.pitch, 0)` 把其他天体、轨道与光照一起旋转（`inView()`），拖动改变 `inspect.yaw/pitch`，因此目标和周围环境保持相对位置；关闭后 `focusRotation` 为空，拖动只把 `inspect.yaw/pitch` 叠加到选中模型的姿态（`map.js` 的 `local` 分支），星图保持原视角，底部提示变为「拖动旋转模型」。总览拖动不受 `orbitFocus` 影响。
- **聚焦时显示在最前（`options.focusFront`，默认关闭）**：关闭时保持 `ordered` 的深度排序，前方天体可以遮住聚焦目标；开启时 `sceneObjects()` 把聚焦组移到最后，`drawMeshes()` 对聚焦组（或单颗聚焦双星）调用 `scene3D.pin()`，`hit()` 的精确拾取同样按 pin 后的深度工作。聚焦单颗双星时 `twinOrder()` 把该星放到其双星之前；整体聚焦沙漏双星时仍按 `pair.ashNear` 排序，双星与沙柱仍按各自深度互相遮挡；陌生者号处于 cloaked 遮日状态时不触发置前。
- **聚焦时点选其他可见天体**：`space.onpointerup` 在未移动的点击里调用 `focusBody(drag.id, !!sim.focus)`；`hit()` 先取深度上最靠前或精确拾取到的天体。传入 `keepView=true` 时，若开启 `orbitFocus` 或仍在双星组内，保留当前 `inspect.yaw/pitch`；切换其他目标会重置近景旋转与缩放。点击空白处、关闭按钮或 `Esc` 调用 `leaveFocus()` 恢复首次聚焦前视角；`reset()`/`Home` 才回到默认全图。
- **星空与视角**：总览旋转（改变 `view.yaw`/`view.pitch` → `elevation`）或开启「相对朝向」后在近景拖动（`focusRotation` 非空）都会改变 `sky.paint` 的视线矩阵与焦距并重投影星空；聚焦切换时 `lens.cx/cy` 与焦距随 `blend` 过渡到真实镜头，星空随之透视变化；平移、缩放或关闭「相对朝向」单独转动模型时矩阵/焦距不变，星空保持不动。星空重投影按矩阵、尺寸、dpr 与镜头参数缓存，不会每帧重采样。
- **悬停选中框**：`drawHover()` 在候选中心的深度平面上用 `scene3D.track` 画四段圆角弧，与天体和轨道共用深度测试，因此会被前景天体遮挡（WebGL 与软件路径均通过 `track()` 的深度逻辑）；界面隐藏或聚焦同一组时不画。
- **隐藏界面与自动隐藏**：`options.autoHide` 默认 `true`；`wake()` 重置 5 秒计时器，计时结束时若没有打开的面板且未拖动则 `hideInterface(true)`。隐藏后 `#hud` 淡出并 `inert`，`#detail/#print/#names` 与极点标记一并隐藏；`positionCamera()` 在 `sim.quiet` 时把 `goal.shiftX/Y` 归零，使聚焦目标移到画面中央。移动鼠标、触摸、滚轮或按键会 `wake()`；`H` 切换 `manualHide`，手动隐藏期间 `wake()` 不恢复界面，再按 `H` 或 `Tab` 解除。`autoHide` 关闭时不会自动隐藏，但 `H` 仍可手动隐藏。
- **移动端旋转**：`resize()` 中 `turned = innerWidth < innerHeight && (innerWidth <= 600 || matchMedia('(pointer:coarse)').matches)`。`body.turned` 采用 `position:fixed`、`width:100vh`、`height:100vw`、`transform:translateX(100vw) rotate(90deg)`（由左上角旋转），使画布、触控目标与文字共用一套横屏坐标；`W/H` 交换为 `innerHeight/innerWidth`。`mapPoint()` 把浏览器原始 `(x,y)` 映射为 `(y, H−x)`；指针、滚轮、提示定位与信号镜的触屏 `tap` 都使用该坐标。横握时不旋转，直接使用横屏布局。
- **陌生者号**：`layout()` 在 `(front && 与太阳投影重叠) || sim.focus || blend` 时加入陌生者号；在太阳前时 `cloaked=!sim.inside`，`positionCamera()` 仅当它位于太阳前方且与日面投影相交时保持可见（允许部分遮日），`draw()` 用太阳圆盘裁出黑色阴影。`hit()` 在阴影中心 `max(18,sr+7)` 像素内即可命中 `stranger`（含部分遮日外沿），因此可直接点击阴影聚焦；`focusBody('stranger')` 也会把相机对准并显示详情。`#approach` 置 `sim.inside = true` 后只绘制陌生者号，并切换为内景/外壳逻辑。未发现位置时索引中没有陌生者号条目，地图标签显示 `anomaly`（「遮日异常」）；`#approach` 同时调用 `signalscope.discoverLocation('stranger')`，写入 `outerwilds.discoveries.locations`，`syncDiscoveryState()` 才追加索引项并把名称改为「陌生者号」；这一步不写入音乐发现集合。遮日异常时恒有 `goal.perspective=0`。
- **输入映射**：`controls.js` 的 `setupEvents()` 绑定按钮与指针/键盘事件；`inverted` 只改变拖动方向（只影响指针拖动，不影响平移与方向键）；`#full` 调用 Fullscreen API 并在失败时 toast；`#print` 与 `#photo` 共用 `holdPhoto`；`#run`/空格切换暂停；`#scope`/`S` 开关信号镜（`#signalHint` 只是 `role="status"` 的纯文字，不绑定点击），`#ensemble` 切换合奏（仅五位初始集齐后可见），`#sound` 切换总开关；`#eventJump` 调用 `replay()`（仅 probe/brittle/white/giant/comet/stranger 显示），`#towerJump` 已移除；`#resetDiscoveries` 清空音乐与位置两类发现；`hideMarks` 由设置/`setOption` 控制；`H` 隐藏/恢复界面；聚焦时 `Esc` 离开近景、全图 `Esc` 重置，`Home` 重置；`+`/`-`、方向键、`B` 见 [usage.md](usage.md)。
- **名称与无障碍**：`labelNodes()` 用 `<button class="name">` 呈现天体名称；`drawAxes()` 同步更新 `#scene` 的 `aria-label`；`#scene` 带 `role="img"`；`#identified` 是 `aria-live="polite"` 的 `<output>`，`#reticle` 仅在信号镜开启且非过场时显示；`#echo` 为 `aria-hidden` 的视觉引导，`#signalHint` 是纯文字 `<div role="status" aria-live="polite">`（无点击、无键帽）；发现标记 `#discoveries`/`#signalList` 使用 `role=list` 与 `role=listitem`，仅可见项带 `aria-label`（已发现/未发现），未发现的隐藏演奏者 `hidden` 且无标签；弹层与按钮使用 `aria-label`/`aria-expanded`/`aria-pressed`。

## 6. 渲染与 WebGL 回退

- **WebGL 2 路径**：`render3d.js` 初始化主着色器程序与静态顶点/索引缓冲（`meshLibrary` 的全部网格合并上传，按 `offsets` 绘制），以及轨道/信标着色器与 `supernova` 等离子体程序；`Movements` UBO 每帧仅在 `cycle.update(t)` 报告变化时上传。`draw()` 为每个天体设置基矩阵、中心/半径/深度、光照方向、亮度、融化量、云层透明度等 uniform；`kind` 决定发光/水体/云层等材质行为，`motion` 在顶点着色器中执行移动组、沙面缩放、太阳帆、自转与读数码裁剪。等离子体程序额外接收 `optics` 与 `sunD`，把膨胀球面前表面的深度写入 `gl_FragDepth`；`scene3D.wave(x,y,r,age,sunD)` 期间启用深度测试（`depthMask(false)`、`LEQUAL`），调用结束恢复。
- **太阳表面与热浪、聚焦亮度**：WebGL 2 的 `kind==2` 以多层错流噪声与顶点呼吸表现早期太阳（参数见 §2.8）；`supernova.corona()` 在 `boiling>0` 时先调用 `boilingCorona()` 绘制边缘热浪、26 道流焰与 45 个锚定球面的日珥（见 §2.6），它们在 `drawBody()` 中先于网格绘制，会被太阳和前景天体遮挡。软件路径的 `raster()` 用逐顶点 `cell` 明暗保持表面流动，并共用同一 Canvas 热浪层。聚焦不改变场景亮度：`drawSystem()` 对所有天体设 `brightness=1` 与 `globalAlpha=1`，`#detail:before` 的径向渐变仍提供说明面板衬底。
- **投影与深度**：`draw()` 的屏幕位置与顶点着色器都按 `optics`（`lens.cx/cy/invF`）做透视除法；平行投影时 `invF=0` 退化为 `map.screenPoint` 的平行投影。`focusFront` 通过 `gl.depthRange(0,.1)` 的 `pin()` 让聚焦组处于近深度；轨道带、信标与悬停选中框以 `0.8 − depthRate·z` 作为深度并参与深度测试（`depthMask(false)`），因此被天体遮住的部分不会显示；`depthRate` 与 `lens.invF` 及世界尺度匹配。超新星等离子体通过 `gl_FragDepth` 与同一深度缓冲比较。
- **特殊合成**：`giant` 的云层使用半透明混合与深度写入关闭绘制近半云壳；`hole` 在首个碎块到达后追加白洞侧碎块绘制；`deep` 在 2D Canvas 上额外绘制信标与光晕（WebGL 信标经 `scene3D.beacon` 深度测试）；`stranger` 的 `interior` 带缓慢自转。
- **光浪、粒子与过场首帧**：WebGL 路径把 `launchLight`（`t < 45`）与 `supernova.burst` 放在 `drawMeshes` 之前，让模型深度遮住光晕、粒子与尾焰；`supernova.wave()` 用深度测试与 `gl_FragDepth` 使光浪前表面与天体互相遮挡；`drawHover()` 在 `drawTracks()` 之后用同一 `track()` 深度画四段弧。软件路径的 `supernova.burst` 在网格之后调用，用 `frontBodies()` 的圆盘并集（even-odd）裁切前景；`preparePassage()` 用 `drawSystem(offCtx,0)` 离屏渲染新循环首帧，`nomaiMask()` 在菱形眼孔中绘制同一尺寸/DPR 的画面。
- **碎空星引力透镜**：如 §2.8 所述，使用离屏 256×256 的后景纹理，`lensPass=1/2` 分别绘制背面与折射后的黑洞，再画近侧地壳；`sr < 32`、平行投影或拾取时跳过。软件 `refractTile()` 使用局部像素与 z 缓冲实现同样的径向弯曲；两者都只在近景（透视）启用。
- **双星与沙柱共享深度**：WebGL 路径的 `beginTwins(x,y,half)` 只减一次 `layer`，按 `half` 归一化中心/顶点深度；沙柱、两颗星的顶点深度都围绕同一质心尺度比较，因此沙流只覆盖较远的那颗星。软件路径的 `beginTile` 为整组双星分配一块离屏瓦片，`raster()` 把每颗星的 `depth` 换算为像素 z 偏移并使用同一 `zbuf`；`endTwins()` 才把瓦片绘回目标，双方保持一致的前后关系。
- **软件回退**：`raster()` 将每个三角形投影到离屏画布并做深度缓冲与平面着色，支持 `giant` 的分层（海面/浮岛/云壳）、`brittle`/`hole` 传送与透明叠加、`brittle` 透镜、轨道带采样瓦片 z 缓冲，并与 WebGL 路径共用双星/沙柱共享深度层逻辑；每帧最多按 `min(sim.fps, 12)` 节流（`controls.js`）。回退触发条件：WebGL 2 上下文不可用、着色器初始化异常、上下文丢失；上下文恢复会重试 WebGL 2。
- **回退时的差异**：全部使用 `geometry.js` 的程序几何与简化材质（本地模型数据仍已加载，但绘制不走 WebGL 网格）；`#interior` 隐藏；部分高细节效果（云层半透明分层、部分动态材质、超新星等离子体着色器）会被简化或改由 Canvas 近似；`cycle.useRig(false)` 切换到按程序几何分组的回退 rig。轨道/选中框深度、深空卫星信标遮挡、碎空星引力透镜、超新星粒子的轮廓裁切与尾声过场（含眼孔中的下一轮首帧）在软件路径保留；WebGL 等离子体以及探测器 2D 发射光晕/尾焰的深度遮挡只在加速路径生效（软件路径的发射光晕仍按 Canvas 绘制顺序叠加）。
- **不依赖外部资源**：无贴图/模型/音频文件请求，无外部字体；颜色、光照与纹理感均由顶点数据、程序噪声与着色器生成，声音由 `score.js` 参数在本地合成。

## 7. 生成文件流水线

### 7.1 模型烘焙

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
- **权利与仓库约束**：原始 FBX/GLB/贴图与 `ref/` 不提交；`proxies.js` 是生成文件且被 `.gitattributes` 标记为 `linguist-generated=true -diff`（单行约 9.8 MB）；模型数据属于第三方/游戏衍生内容，不在 MIT 许可范围内，不得商用；变更来源前请先阅读 [README.md](../README.md#素材来源与权利声明)。
- **依赖**：Python 3.10+、`numpy>=1.26`、`Pillow>=10.0`（`tools/requirements.txt`）；`tools/bake.py` 与 `tools/fbx.py` 均按仓库根目录定位 `ref/`，可在任意工作目录运行。

### 7.2 声音参数：`tools/score.py` → `site/js/score.js`

```text
ref/audio/AudioClip/OW_TravelerTheme_*.wav (7) ─┐
ref/audio/10 - End Times.mp3                    ─┴─→ tools/score.py ──→ site/js/score.js
                                              │                           │
                                              └─ FFmpeg + NumPy           └─ musicScore → music.js synthesize()
```

- **输入（不随仓库分发，运行时不需要）**：`ref/audio/AudioClip/OW_TravelerTheme_*.wav`（`drums`、`whistling`、`banjo`、`flute`、`harmonica`、`piano`、`newtraveler 061021 AP` 七条独奏）与 `ref/audio/10 - End Times.mp3`；`ref/final.mp4` 不参与 `score.js` 的参数生成，用于核对截取/淡出时机与画面节奏；但 `renderNova()` 的五段振幅包络断点据该视频的宽带测量设定（见 `music.js` 注释）。参考录音与视频仅本地保留。
- **`tools/score.py`**：依赖 NumPy 与 FFmpeg；按 `VOICES` 把每件乐器映射到 hop（10–22 ms）与最大分音数，用 STFT 峰值与对数抛物线插值提取频率（0.2 Hz 步进）、电平（`240 + dB·2.5`，夹取 0–255）与相位（0–255 对应整圈），另用三频段（1.2–2.6、2.6–5.3、5.3–11 kHz）中位功率估计噪声 RMS；以固定 base64 打包并写出 `site/js/score.js`；`End Times` 截取 87.5 秒（2,100,000 采样）并在末尾 1.85 秒做平滑淡出。
- **运行时**：`score.js` 只定义 `musicScore`；由 `music.js` 解码与合成，不读取 `ref/`。`score.js` 与 `proxies.js` 都在 `.gitattributes` 中标记 `linguist-generated=true -diff`，不要手改。
- **依赖**：`python tools/score.py` 需要 `numpy` 与可执行的 `ffmpeg`；参考录音需按上述路径放入本地 `ref/audio/`。

## 8. 测试

### 8.1 离线布局回归：`tests/layout.cjs`（`npm run test:offline`）

- 纯 Node、无浏览器与 Playwright。读取 `site/js/{sky,astronomy,geometry,proxies,mesh,cycle,map}.js` 并在同一作用域 `eval`，复用浏览器端同一份布局函数与真实网格数据（会读取约 9.8 MB 的 `proxies.js`）；不加载新音频与过场脚本，布局与声音无关。
- 覆盖：各天体 `meshLibrary`/`models` 的包络不超过布局半径；多组俯仰/偏航/横竖屏（含 390×844 竖屏）下遍历完整循环（步长 0.25 秒）与全部 6 个量子卫星位置，校验任意两投影轮廓的净空 `> 1.2`；双星最小间距；深空卫星按空余空间缩放且保持极轨相位；相邻帧位移 `< 20` 且偏移有限；跳过按设计遮日的陌生者号与仅信标的深空卫星重叠。
- 输出 `PASS: full loops {...}` 摘要；失败时以非 0 退出。

### 8.2 浏览器回归：`tests/run.cjs`（`npm test` / `npm run test:smoke`）

- 使用 Playwright 以 headless 模式运行 Chromium；默认使用 Playwright 自带的 Chromium，启动失败时依次尝试本机 `msedge`、`chrome`，也可用 `PLAYWRIGHT_CHANNEL` 指定（`chromium` 表示使用自带版本）。启动参数包含 `--enable-unsafe-swiftshader`，便于无 GPU 的 CI 环境运行 WebGL 2。
- runner 在 `127.0.0.1` 的随机端口启动一个仅服务 `site/` 的静态 HTTP 服务（不依赖 `tools/serve.cjs`，根路径为 `/`，`/favicon.ico` 返回 204 以避免控制台 404 噪声）；默认以 `1440×840` 视口、`deviceScaleFactor: 0.5` 与 `reducedMotion: 'reduce'` 打开页面，因此同时验证了「减少动态效果时初次加载暂停」。它记录 `pageerror`、控制台 error、HTTP ≥ 400 响应、请求失败与全部请求 URL，检查同源并核对预期资源清单 `LOCAL_ASSETS`（含 `/js/proxies.js`、`/js/score.js` 与 `/js/{supernova,passage,music,finale,signalscope}.js`，共 16 个脚本）；**不写截图或报告**。
- 默认依次执行 **A–T 共 20 组**检查（输出 `PASS/FAIL` 行与末尾汇总，失败时退出码为 1；`OW_TEST_TIMEOUT` 可调整硬超时，默认 `1800000` ms（30 分钟）；`DEBUG=1` 可打印失败栈；`page.waitForFunction` 统一 100 ms 轮询、默认 300000 ms 超时）；CLI 只有 `--smoke`，另可用环境变量 `OW_ONLY`（逗号分隔的组字母，如 `L,N`）只运行指定组，此时优先于 `--smoke`。传入 `--smoke`（`npm run test:smoke`）时只运行 A、B、I、K 四组，供 CI 使用。
- 执行结构：主 context 运行 A–J（`deviceScaleFactor: 0.5`、`1440×840`、`reducedMotion: 'reduce'`）；K 另开禁用 WebGL 2 的软件 context；L/M/N 共用一个独立的 `audioRun` context（M/N 中会多次 reload，`stems` 累积后按最后 7/6 个或固定索引断言）；O 另开 `deviceScaleFactor: 1` 的 context，并先把 `level` 设为 0 以免结尾音频合成影响像素测试；P 与 Q 共用一个独立 WebGL context（Q 末尾 `addInitScript` 禁用 `webgl2` 并 reload 后测软件 hover）；R 用独立 context；S 用独立 `audit` context（`addInitScript` 记录 stems 供音频与识别断言）；T 用独立 `solar` context 且 `deviceScaleFactor: 1`，末尾 `addInitScript` 禁用 `webgl2` 并 reload 后复测软件太阳。全部经内置 HTTP 服务 `page.goto` 加载，不使用 `file://`。
- `LOCAL_ASSETS` 为 `/`、`/map.css` 与 16 个 `/js/*.js`；A 组另用 `SCRIPT_ORDER` 断言 `document.scripts` 的 `src` 顺序与 `site/index.html` 完全一致（无前导斜杠的 16 项）。
  - **A. 站点入口**：同源、无错误与 4xx、`proxyData` 15 项（含 `scout`）、`models.deep` 非空、WebGL 2 可用、`#entries` 14 项（无 stranger）、无桌面宿主残留（`desktop` 未定义、`sim` 无 `sleeping`）、16 脚本精确顺序与 `LOCAL_ASSETS`；默认值（`language='zh-CN'`、`poles=focusFront=false`、`realScale=autoHide=true`、`hideMarks=false`（`orbitFocus=true` 由 J 组覆盖）、`level=scopeLevel=30`、`soundOn=true`、`html lang='zh-CN'`）与新 DOM：`#ensemble` 隐藏且文字 `Travelers`、`#signal` 计数 0、`#towerJump` 计数 0、无 `followTower`/`markTower`、`#signalHint` 为 `DIV`/`role=status`、无 onclick、无 button/kbd/svg、`pointer-events:none`、文案「未识别的信号」且默认隐藏、`#echo` 隐藏、`#discoveries`/`#signalList` 各 7 项（2 个 `.secret` 均 `hidden`、文字为空，合计 5 个可见 `.voice`，0 个 `.found`，无 `???`；首项「切特」）、`#reticle` 含 `<circle>` 且为白色、`#scope` 在 nav 内且 `aria-keyshortcuts='S'`、`#scopeHelp` 隐藏、`#receiver` 隐藏、`#waveform` 512×96、`#resetDiscoveries` 与声明区存在、`homeView`/`overview` 为对象、`#sound` 文案「关闭所有声音」；`names.get('stranger')` 为「遮日异常」、`#atlas` 不含「深空信号」、`signalscope.hasLocation/hasDiscovered` 可用；并校验 `bodiesInfo`/`twinInfo`/`anomaly`/`scoutInfo` 四方元组、`#language` 两项与 `#hideMarks` 未勾选；
  - **B. 深空卫星**：`40.0°` 读数、真实比例读数（26,000 m / 1317.08 s）；断言 `#eventJump` 隐藏、`#eventInfo` 不含「查看异常影像」且 `#eventText` 仍含「轨道角度」；`focusBody('stranger')` 直接进入遮日异常时保留 `sim.t=201.279` 与暂停状态，`#reset` 后清空；另在太阳前后两个位置投影深空卫星，断言位于太阳后方时信标不改变太阳像素（变化为 0）、位于前方时可见，且深空卫星名称的显隐与遮挡一致；
  - **C. 沙漏双星**：整体/灰烬/余烬切换、真实比例读数（5,000 m / 250 m）、`orbitFocus` 拖动保持相对朝向与 500 m 间距；末尾在 WebGL 路径上对比有/无沙柱的离屏渲染，断言沙柱只遮住远星（`far > 100` 且 `near < far * .05`）；
  - **D. 深巨星云层**：WebGL 2 路径下的滑块 50/100、关闭详情后隐藏、再次聚焦保留数值；
  - **E. 轨道探测炮**：查看/返回探测器与重置（校验本地探测器 GLB 网格的索引规模 `6060 × 3`）；
  - **F. 陌生者号**：确认 `#signal` 已移除（计数 0）、初始索引 14 项且无 stranger、`names.get('stranger')` 为「遮日异常」；点击太阳中心（`hit(...,true)==='stranger'`）进入遮日异常，详情标题「遮日异常」且有「靠近观察」（`sim.inside/interior=false`、`#interior` 隐藏，位置/音乐发现均未写入）；点「靠近观察」后 `sim.inside=true`、标题变「陌生者号」、`#interior` 文案「查看环内」，`localStorage['outerwilds.discoveries.locations']==='stranger'` 而音乐键仍为 null，`hasLocation('stranger') && !hasDiscovered('stranger')`，`names.get('stranger')` 为「陌生者号」，`#signalList [data-id=stranger]` 仍不可见；切换环内/外壳、`#reset` 后回总览；再开索引已有 15 项且 stranger 显示为「陌生者号」；
  - **G. 量子卫星**：拍照/眨眼保持、收起照片后离开并换位；
  - **H. 控件与设置**：名称/轨道/自转轴开关与可见性（自转轴默认关闭、打开后深巨星出现极轴、关闭后消失）、5× 倍率、时间轴拖动（`#seek` 500 → 08:20 / 13:40）、暂停与继续；默认声音开启，点击空星图激活音频后 `master > .99` 且环境音 >.018，点击扬声器静音后 `audio.state = 'suspended'`、再次点击恢复；总览拖动与连续越极拖动（`view.pitch` 超过 ±π、`depthCos < 0`）、`reset()` 归一化视角、总览缩放下限 6%、默认自动隐藏（5 秒后 `sim.quiet`/`inert`，移动鼠标恢复）、`H` 手动隐藏/恢复并把聚焦目标从偏置位置移到画面中心、循环末尾自动进入新循环（新种子、t 重置、高塔时段）；轨道开关用暂停态画布像素哈希比较（不落盘）；
  - **I. 时间循环逻辑**：在页面内验证太阳站朝向、12 个唯一发射方向、高塔撞击时段（900–1080 秒）、白洞传送配对、时间跳转一致性、3 个结构段对齐与大坝时序；
  - **J. 设置、语言与摄影机**：`language = 'zh-CN'`、`poles = focusFront = false` 与控件默认状态；方向键旋转总览后 `#stars` 像素哈希变化，重置后恢复同一哈希；通过 `#language` 切到 English 验证 `html lang`、设置/索引/详情标题与事件文案（`Ember Twin`），并检查英文下拉框中 `zh-CN` 与 `en` 两个选项均可见、可用键盘 `ArrowUp`/`ArrowDown` 往返切换，英文声明链接文案不残留中文；聚焦后星空随透视镜头变化，开启相对朝向时近景方向键旋转带动星空，关闭 `orbitFocus` 后星空复原；切回中文后 `inspect.yaw`、`sim.t`、`sim.focus`、暂停状态保持不变；遍历 8 个视口（含 320×568、390×844 与 568×320）检查全部天体英文详情不残留中文、不超出屏幕且不与相机栏重叠；在 t=962 的侧视下默认用深度顺序与精确拾取断言太阳遮住双星（`hit(..., true) === 'sun'`），勾选「聚焦时显示在最前」后再用像素与拾取断言双星显示在太阳之前；近景 `lens.invF × W = 2`（常见宽屏水平视场约 90°），聚焦木炉星时点击画面中可见的废岩星可切换目标；轨道深度采样（球体前方弦可见、球心处背面弦不可见、轮廓外两弦均可见）；390×844 竖屏时 `turned = true`、`W = 844`/`H = 390`，可经索引进入近景、拖动映射到 `inspect.yaw`、点击旋转后的深巨星坐标聚焦，转回 844×390 横握后 `turned = false`；
  - **K. 软件渲染回退**：通过 `addInitScript` 让 `getContext('webgl2')` 返回 `null`，验证 `scene3D.accelerated === false`、`#entries` 14 项、`proxyData` 15 项、默认设置、聚焦深巨星后先确认默认不显示极轴再开启 `poles`、云层滑块 50/100、探测器紫色光晕，以及软件路径的沙柱深度遮挡、深空卫星信标遮挡（太阳前后）与轨道带深度采样（前后弦）断言且无页面错误；
  - **L. 信号镜与 Travelers**：独立音频 context；先越极拖动、`reset` 后确认 `soundOn`、`master=1`、环境音有信号，`#ensemble` 仍隐藏且 `localStorage` 无发现。打开 `#scope` 后 7 个循环源同刻启动（7 个 `start` 相同、7 个不同 buffer、`loop`、时长 `64×60/92` 秒），`#ensemble` 仍隐藏、标题 `Travelers`、`#discoveries` 有 7 个子项。准星依次移到 ember/rock/brittle/giant/dark：目标声部独奏（>0.45 且为最大）、识别「切特/埃斯科/瑞拜克/加布罗/费尔德斯巴」、圆环居中原 pointer±1px 并变绿 `rgb(128,254,166)`；第 5 位 `dark` 发现后 `#ensemble` 才出现；准星在 rock 时相邻的木炉星声部（dark）亦 >0.2（多源同时发声）；准星偏离 dark 中心 55px 时声部落在 0.15–0.85、无识别文案、圆环为白/绿之间的中间色；移到 timber 也识别「费尔德斯巴」；sun/ash/lantern/probe 静音；移开空白后 `peak<.0001`、圆环回白。环境音基准 `0.02`：正对 dark 时 <0.28×、半程 0.45–0.9×、离开恢复 >0.95×，合奏时同样压低；`scopeLevel=0` 时 `musicBus=0`、环境音恢复到 >0.95×；之后 `level=0` 且 `scopeLevel=45` 时信号仍可发声（`peak>.002`、`musicBus>.44`、`backgroundBus=0`）。点 `#ensemble` 只创建已发现的 5 个合奏声部（累计 12），`scopeLevel`/静音/恢复后再次点 `#ensemble` 回到 7 个循环源（累计 19）；滚轮缩到 `<0.07` 后远距只混五人、`aria-pressed=false`、无识别、标题 `Travelers`，`#out` 与 `#zoom` 恢复。`#in` 放大后左键拖动仍旋转（`dx=dy=0`），Shift+拖动平移 `dx=60,dy=20`；`Escape` 回总览后信号镜保持开启；`t=795` 时 brittle 与 giant 的中点可同时听到两路；`t=0` 点击 dark 聚焦后拖动、方向键 ±.15、`H` 隐藏界面仍 `peak>.002`；切 English 并 `realScale=false` 后识别 `Identified signal: Feldspar`，`sim.t` 与暂停不变；在仅发现五位初始探险家时做 390×844→568×320→1440×840 视口往返；`sim.t=1357` 时 `#ensemble` disabled、`peak<.0001`，回 900 秒后 dark 独奏恢复；`Esc` 退出聚焦但保留信号镜、`s` 关闭；点索引 brittle 后 `s` 开、独奏 brittle、`s` 关且聚焦保留；静音中停止合奏、取消静音后无残留；
  - **M. 隐藏信号、发现持久化与七人 encore**：独立 `audioRun` context 记录每个 `start(when,offset,duration)`；清空音乐发现键重载后经 `#scope` 打开 7 个循环源（初始标题 `Travelers`、`#ensemble` 隐藏）。拍照期间 `blink()` 不动卫星且 `available('sixth')` 为假；收起照片并眨眼到 `sim.moon===5` 后：`!byId.quantum`、`available('sixth')`、`#signalHint` 为纯文字 DIV（无 onclick/button/kbd/svg、`pointer-events:none`、文案「未识别的信号」）、`#echo` 中心在原量子位置。点 `#scope`（不是提示）打开信号镜，`#signalHint` 隐藏且 `stems.length===14`；移到原位置发现 `sixth`，此时 `stems[12]` >0.4、识别「所莱内姆」、标题仍 `Travelers`，`#echo` 在 6 秒内仍可见（只是无文字提示）；让卫星返回后 `stems[12]`<.001 且 `#echo` 隐藏。随后 `focusBody('stranger')`（目录无入口）：指向它时 `stems[13]` 0.16–0.19、识别为空、`discoveries==='sixth'`；点「靠近观察」后指向陌生者号：`stems[13]`>.98、识别「幽禁者」、`#signalList .found` 为 2、`#ensemble` 仍隐藏。`#reset` 后找齐五位初始探险家，标题 `Travelers’ encore`；点 `#ensemble` 校核七声部编排 `[入场, offset, 结束]` 拍数（bank 顺序 ember/rock/brittle/giant/dark/sixth/stranger → `[[96,32,300],[128,0,320],[0,0,352],[64,0,288],[32,32,308],[160,32,280],[192,0,296]]`），初始只有班卓琴有增益；`sim.t=1245` 时 `#ensemble` disabled、`musicBus=0`，回 0 秒后恢复；`reset` 后手动停止最后收尾的班卓琴源（`stems[16]`），应自然结束并回到信号镜收听；重载后标题仍 `Travelers’ encore`、`!active && soundOn`，不开信号镜点 `#ensemble` 只建 7 个源（`stems[2]` 在响）、`#receiver` 隐藏；切 English 后标题不变；720×960 下按钮在导航栏内、顶部 <20% 且不压 logo，320×568 竖握下按钮宽高 >0、完全在视口内、在导航栏且不与 header 重叠；合奏结束后 `!signalscope.enabled`、环境音 >.018。清除 `signalscope.discoveries` 与 `discoveries.locations` 两键（内存中的发现仍在、标题暂为 encore）后 `openScope()` reload 回 `Travelers`，按「五位 → 幽禁者 → 第六位置」第二顺序重来：六人合奏只建 6 个声部（含 stranger，不含未发现的钢琴 buffer）；`sim.moon===5` 时从索引点选量子卫星只提示「星图上暂时找不到量子卫星」、标题仍 `Travelers`；用 `#echo` 的边界框中心命中发现 `sixth` 后变 `Travelers’ encore`；6% 远距仍只混五人；全程不请求 `.mp3` 或 `/ref/`；
  - **N. 尾声与声音控制**：独立音频 context；先清空两个发现键；默认开启与总静音/恢复（`audio.state` 为 `suspended`/`running`）；`sim.t = 1241` 静音状态下不启动尾声，取消静音后《End Times》cue 的 buffer 时长 87.5 秒、offset 与 `t − finale.start` 相符，且环境音与 `musicBus` 均为 0（只有背景总线）；`finale.start ≈ 1235.1`；信号镜/合奏在尾声前、中、回拨后的门控与恢复；`scopeLevel = 0`、`level = 0` 与双音量交叉验证；暂停时静音；`sim.t = 1319` 起播并观察《End Times》与 43.314 秒坍缩/超新星缓冲重叠 2.6 秒、`End Times` offset >83 秒，超新星缓冲在 4–8 秒有声、9.55–9.97 秒静默、10–11 秒爆发、41–43 秒面具低鸣；爆发前近乎无声、爆发后有声；总静音/恢复；2× 倍速时使用 <0.2 秒的短片段；`sim.t = 1361` 时 `transit` 生效且尾声继续，结束后 `sim.t < 5`、无聚焦、`musicBus` 恢复且环境音发声；`sim.t = 1245` 时只有尾声、`musicBus` 归零；静音中重开信号镜仍保持挂起，取消静音后恢复 `running` 并继续发声；`#seek` 1234 → 进入尾声，此时断言 `ambience.gain > 0`、650 ms 后仍 >0 且小于起始值、最终 `ambience.gain === 0`（约 3 秒淡出）；1300 → offset 落在 64–66 秒、300 → 退出尾声并恢复环境音；清空发现并重新载入后，五位探险家逐一发现才使 `#ensemble` 可见，五人合奏可开始、`sim.t=1241` 时 `musicBus=0`、回 300 秒后恢复并再次点击停止；
  - **O. 过场画面**：独立页面（`deviceScaleFactor: 1`，先 `level=0` 避免音频合成）中固定聚焦太阳并隐藏界面，暂停态逐时刻取样：1320 与 1329.95 秒太阳收束并变红（半径 <8%、中心红 > 蓝×2）；1332→1346 秒白屏比例增长超过 30 倍；1354 秒进入过场且白屏比例 >0.99，1357.65 秒面具暗场无墨迹；1361.45 秒面具可见、1362.65 秒上眼亮起（红 > 蓝×2）；1363.26 秒眼孔中央半幅与 `openingFrame.canvas` 逐像素一致（差值 <2）；倒回 1320 秒恢复同一太阳焦距并清空 `openingFrame`；390×844 竖屏仍显示面具；`LOOP − 0.08` 继续后直接回到新一轮总览（`sim.t < 4`、无聚焦、无 `transit`、`view.z = 1`、`blend = 0`、`sim.moon = 3`）；
  - **P. 末段遮挡与探测器深度**：独立 WebGL context（先 `setOption('realScale', true)` 按实景比例）。`sim.t≈1342.7` 起：1342.78 秒波前屏幕圆盘已覆盖余烬双星、但球面前表面仍在星体之后，余烬双星保持可见（红 > 蓝）；1342.86 秒被蓝白等离子吞没（蓝 >200、绿 >150）；聚焦余烬双星时同样：1342.5 仍在前、1344 被吞没。1343 秒关闭 `supernova.burst` 对比整帧：天空像素发生变化（diff >0），而仍可见的余烬双星圆内没有任何变化（粒子与光晕被深度遮挡）。`cycle.begin(485)` + `sim.t=.6` 时发射的探测器位于深巨星圆盘内且在其后方，该处像素不是紫色光晕；到 2 秒飞出遮挡后光晕恢复可见（对 scout 中心 9×9 设备像素取最亮值，断言 r>150、g>100、b>170）；
  - **Q. 交互相机与 hover 深度**：独立 WebGL context（与 P 共用）。先把 `goal`/`view` 设为 yaw≈TAU+.45、pitch −.33、z 1.52、dx 90、dy −40；点击深巨星聚焦、`focusBody('rock', true)` 切换目标，按 `Esc` 后 `view` 回到首次聚焦前快照；聚焦陌生者号→靠近→关闭详情也回到该快照；`#reset` 后 yaw/pitch/dx/dy 为 0、z 1。将视角对准遮日异常：`hit` 在阴影中心返回 `stranger`、太阳内缘返回 `sun`；在阴影半径外 4px 处悬停/点击仍命中 `stranger` 并聚焦；点空白返回后陌生者号仍位于太阳中心。开启信号镜并点击木炉星聚焦后，按 timber→rock→timber 移动准星，识别依次为「费尔德斯巴→埃斯科→费尔德斯巴」，`#discoveries .found[data-id=dark]` 计数为 1。最后离屏画太阳并调用 `drawHover()`：候选深度为 160 时选中框改变 >25 像素、−160 时 0 变化（被前景遮挡）；WebGL 下如此，随后 `addInitScript` 禁用 `webgl2` 并 reload，软件路径亦如此；
  - **R. 信号发现设置**：独立 context。`hideMarks` 默认 false 且 `#hideMarks` 未勾选、`#resetDiscoveries` 存在；默认 `#discoveries`/`#signalList`/`#signalHeading` 的 `display` 均非 none；勾选 `#hideMarks` 后 `options.hideMarks=true`、`body.hideMarks` 生效、三处均 `display:none`；取消勾选后恢复。向 `localStorage` 写入五位初始探险家后重载：`#signalList .found` 为 5、`#ensemble` 可见、标题 `Travelers`；点击 `#resetDiscoveries` 后 `localStorage` 被清空、found 0、`#ensemble` 隐藏、标题 `Travelers`；再次重载仍为 0 与隐藏；
  - **S. 剧透与发现状态**：独立 `audit` context（`addInitScript` 记录 stems）。清空两个存储键并 reload 后：`#entries` 14 项、无 stranger、`#atlas` 无「深空信号」；两处隐藏演奏者 `.secret` 初始 `hidden`、文字为空、没有 `???`，每处仅 5 个可见 `.voice`。`focusBody('deep')`：`#eventJump` 隐藏、`#eventInfo` 无「查看异常影像」、`#eventText` 含「轨道角度」；`focusBody('white')`/`focusBody('brittle')`：`#towerJump` 计数 0，无 `followTower` 与 `markTower`，把 `sim.t` 跳到高塔 `arrival+1` 后 `sim.focus` 仍为 `brittle`。`focusBody('stranger')` 时标题「遮日异常」、`#approach` 可见、位置/音乐发现均无；点「靠近观察」后 `#detail h2` 为「陌生者号」、`locationKey==='stranger'`、`musicKey===null`、`hasLocation && !hasDiscovered`、两个 secret 标记仍 hidden、`names.get('stranger')` 为「陌生者号」；`reset()` 后索引 15 项且 stranger 名称「陌生者号」；`restartLoop()` 仍保留；切 English 后显示 “The Stranger”，切回中文再 reload 仍保留；点「重置发现进度」后两 key 清空、stranger 从索引消失、地图名回「遮日异常」。`focusBody('stranger')`→「靠近观察」→`#scope` 开启后移到 stranger：音乐键写入 `stranger`、识别「幽禁者」、两个标记显示「幽禁者」且 `hasLocation && hasDiscovered`；再重置后两 key 清空、标记隐藏。其后 6 秒回声：reload 后 `blinkTo(true)` 首次到达 → `#echo` 中心在旧量子位置、`#signalHint` 为 DIV（无 onclick、无 button/kbd/svg、`pointer-events:none`、文案「未识别的信号」）、点击光晕不会开启信号镜；等待 5.4 秒时 echo 与 hint 仍可见，随后在 5.3–7.5 秒窗口内一起隐藏；`available('sixth')` 仍 true。点 `#scope` 开镜并移到旧位置：`stems[5]`>.4、识别「所莱内姆」，光晕/提示此时不可见；发现后 6.3 秒仍可听（`stems[5]`>.4、`#echo` hidden）。`blinkTo(false)`→移动→`blinkTo(true)`：新光晕位于新原位置、`#signalHint` 不显示（已发现），5.3 秒时仍可见并在 7.5 秒内消失；光晕消失后仍可在新位置收听、离开后 <0.001。重置后再 `blinkTo(true)`，`#signalHint` 再次出现（未识别文字）；
  - **T. 太阳热浪与去聚焦暗化**：独立 `solar` context（`deviceScaleFactor: 1`）先确认 WebGL 2；`sim.t=300` 聚焦太阳（`blend>.999`），取整帧像素，303.4 秒后 RGB 三通道绝对差之和 >24 的像素：`d<.72` 的日面 >1800、`1.03<d<1.46` 的边缘 >450，证明早期对流与边缘热浪实际在动。随后 `focusBody('timber')`、`sim.t=300` 重绘：`bodies` 中数值 `brightness` 的项数量 >2 且全为 1，`#detail::before` 的 `backgroundImage` 仍为 gradient（说明衬底还在）。之后 `addInitScript` 把 `getContext('webgl2')` 设为 null 并 reload，确认 `!scene3D.accelerated`，同样在 300→303.4 秒得到表面 >1800、边缘 >450（软件路径也有早期太阳运动与共用 Canvas 热浪层）；
- 说明：A、D、J、T 等组有意使用 WebGL 2 路径；T 末尾也在禁用 `webgl2` 后验证软件太阳。K 组是软件回退测试，Q 末尾在禁用 `webgl2` 后验证软件 hover 深度。L/M/N 复用 `audioRun` 的 AudioContext、分析器与 `localStorage`，其中声音断言依赖 `AudioBufferSourceNode` 与用户手势模拟；O 用 `deviceScaleFactor: 1` 做像素比较；P 验证末段遮挡与探测器深度；Q 验证视角恢复、命中与悬浮深度；R 验证发现设置持久化；S 使用独立 `audit` context（带 stems 录音源计数）验证位置/音乐两种发现状态与 6 秒引导；T 使用独立 `solar` context 验证太阳早期运动与去聚焦暗化。站点只保证 WebGL 2 与软件回退两条渲染路径。

### 8.3 持续集成

- `.github/workflows/ci.yml` 在推送到 `main` 或针对 `main` 的拉取请求时运行（`ubuntu-latest`，`timeout-minutes: 10`，`contents: read`），只做精简测试：
  1. `actions/checkout@v4`；
  2. `actions/setup-node@v4`（Node.js 20）；
  3. `npm install --no-audit --no-fund`；
  4. `npx playwright install --with-deps chromium`；
  5. `npm run test:offline`（离线布局回归）；
  6. `npm run test:smoke`（精简浏览器回归 A、B、I、K；`DEBUG=1`、`OW_TEST_TIMEOUT=300000`）。
- 冒烟集合仍为 A（站点入口）、B（深空卫星）、I（循环逻辑）、K（软件回退）四组，不包含 L–T 以及 H/J 等耗时或依赖音频、过场、遮挡、太阳画面、布局较多的组。GitHub Actions 的 Linux runner 无 GPU，headless Chromium 通过 SwiftShader 软件渲染，完整 A–T 耗时很长且容易受超时影响；完整回归请在本地运行 `npm test`。
- `package.json` 未新增测试脚本：`test`、`test:smoke`、`test:offline`、`serve`、`build:single` 保持原样，`--smoke` 仍按 `SMOKE_STEPS = {'A','B','I','K'}` 筛选；`OW_ONLY` 供本地只跑指定组，CI 不设置该变量。
- 本地提交前建议至少运行 `npm run test:offline`；改动交互、渲染、音频、尾声、太阳画面或入口时请运行 `npm test`（或至少 `npm run test:smoke`；调试单组可用 `OW_ONLY=P,Q` 或 `OW_ONLY=S,T`）。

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
- 新增的 6 个脚本（含 `score.js`）会自动按 `site/index.html` 的顺序内联，无需单独维护列表；单文件会包含约 9.8 MB 的 `proxies.js` 与约 4.3 MB 的 `score.js`，体积相应增大。`dist/` 已加入 `.gitignore`，不提交、不部署；用于需要离线单文件构建的场景。

### 9.3 本地静态服务（`tools/serve.cjs`）

- `npm run serve` 或 `node tools/serve.cjs [port]` 服务 `site/`；默认 `127.0.0.1:8080`，端口可由 `PORT` 环境变量或第一个参数指定；启动后打印 `Serving <site 路径>` 与 `Site: http://127.0.0.1:<port>/`，页面入口仅为 `/`（不提供其他页面入口）。
- 提供 HTML/CSS/JS/JSON/图片 MIME，`Cache-Control: no-store`，目录 `/` 映射到 `index.html`，并阻止路径越界（403）与缺失文件（404）；导出 `createStaticServer(rootDir)` 供复用。

### 9.4 工程配置

- `package.json`：`private`，版本 `0.4.0`，`license: MIT`，作者与仓库/主页/Issue 元数据；脚本 `test`、`test:smoke`、`test:offline`、`serve`、`build:single`；开发依赖 `playwright`。测试分组按本文 §8.2 的 **A–T 20 组**执行（`--smoke` 仍为 A/B/I/K，`OW_ONLY`、`OW_TEST_TIMEOUT`、`DEBUG` 用环境变量），未新增脚本或依赖。
- `.gitignore`：`node_modules/`、`dist/`、`coverage/`、`test-results/`、`playwright-report/`、日志、`/ref/`、Python 缓存与编辑器文件等。
- `.gitattributes`：统一 LF；图片为二进制；`site/js/proxies.js` 与 `site/js/score.js` 标记 `linguist-generated=true -diff`。
- 新增/重命名脚本时：同步更新 `site/index.html`（加载顺序见 §1）、`tests/run.cjs` 的断言与资源清单、`tools/bundle.mjs`、`site/map.css` 与本文件；若影响布局，再更新 `tests/layout.cjs` 的 `source` 列表。修改声音参数时运行 `python tools/score.py`，不要手改 `site/js/score.js`。
