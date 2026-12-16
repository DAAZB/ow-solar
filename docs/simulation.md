**剧透警告：文档内容包含《Outer Wilds》与《Echoes of the Eye》剧透。**

**Spoiler warning: The document contains spoilers for ***Outer Wilds*** and ***Echoes of the Eye***.**

# 数据与模拟范围

本文说明星图的参数来源、近似处理、方位与自转约定，以及已知差异。操作说明见 [usage.md](usage.md)，模块与渲染实现见 [architecture.md](architecture.md)，素材来源与权利声明见 [README.md](../README.md#素材来源与权利声明)。

## 范围与参数

- **范围**：本项目只提供一个实现，入口为 `site/index.html`，加载 `site/js/` 下的全部脚本。`site/js/proxies.js` 提供由 13 份 FBX 与 `Nomai_Probe.glb` 转换的网格与采样颜色（`Nomai_Probe.glb` 出自聚合网站 Lore Map，项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）；太阳、深空卫星、沙柱、海面、浮岛、陌生者号环内场景等由 `site/js/geometry.js` 程序生成。
- **软件回退**：WebGL 2 不可用或初始化失败时，页面改用 `geometry.js` 的程序几何绘制全部天体；时间轴、轨道参数与事件时间保持不变，按同一坐标约定与沿轴采样的轮廓重建移动网格。
- **参数位置**：长度以米计，时间从苏醒开始以秒计（`sim.t`，循环约 22 分 43 秒）。主要参数集中在 `site/js/astronomy.js`；事件位姿与随机序列在 `site/js/cycle.js`；投影、布局与避让在 `site/js/map.js`；动态效果与极轴标注在 `site/js/effects.js`。相关脚本随站点静态文件分发，运行时不请求外部数据。

## 数据和模拟范围

下列资料含游戏剧情，建议游玩后再阅读。其中 Trifid 数据表、Eriksonn 模拟器与循环事件表均出自聚合网站 Lore Map（项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）；另参考 biligame 时间轴与 Outer Wilds Wiki。

- [Trifid 的太阳系数据表](https://docs.google.com/spreadsheets/d/18N8-L_x8c0Fk8-7kymO0dtDwOE3Qy4SFenQMlGvGa20) 提供初始位置、速度、轨道、天体尺寸和自转数据。主行星与太阳站采用圆轨道近似，周期根据轨道半径和太阳引力参数计算（`solarMu = 4e8`）。闯入者通过开普勒方程求解。量子卫星的各条轨道半径来自表格，具体相位与周期为近似值。
- [Eriksonn 的太阳系模拟器](https://www.desmos.com/calculator/cx2vcrh8sf) 用于核对轨道方向、初始相位、双星相对运动和太阳半径曲线。
- 深空卫星按 [Trifid 数据表 S 列](https://docs.google.com/spreadsheets/d/18N8-L_x8c0Fk8-7kymO0dtDwOE3Qy4SFenQMlGvGa20/edit#range=S1:S14) 的三维初始位置和速度计算极轨。轨道半径 26,000 米，周期 1,317.08 秒，镜头随公转朝向太阳。以升交点为 0°，循环开始时约为 345°，在 [Lore Map 记录的 03:21.279](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html) 附近经过 40°。页面按截图和 6.5 × 4.4 × 2.9 米的外形尺寸生成三维模型，零件细节、机身绕镜头方向的转角和信标闪烁频率为近似值。
- [循环事件表](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/calendar_timeloop.html) 用于确定可见事件时间。不同来源有出入时，可见变化采用事件表的时间。陌生者号的径向运动独立使用 [Lore Map](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html) 的距离公式：从 405 秒起以 0.2 m/s² 加速（`strangerDistance = 11894.5368659 + 0.1 × max(0, t − 405)²`）。太阳半径在 600–1260 秒间平滑扩张、1320–1330 秒收缩；1330 秒后的新星冲击波波前按 `wavefront` 记录的到达时刻分段插值。
- 地壳碎裂、浮岛随风暴运动、探测器飞行与碎片漂移保留可重复的近似动画：碎空星碎裂、白洞喷出与沙漏双星沙柱的随机序列由 `cycle.begin()` 按每轮种子生成，同一轮内可反复回看；软件回退时按 `geometry.js` 的程序几何重建移动网格，时间轴与事件时间不变。沙漏双星与沙柱共用同一深度层，沙流按与两颗星的前后深度相互遮挡（WebGL 与软件回退一致）；这是显示层的修正，不改变沙柱形成、沙流与退去的时序。眨眼功能不使用摄像头。

### 事件时间（`site/js/astronomy.js` 的 `schedule`）

| 时间（秒） | 可见事件 |
| --- | --- |
| 0–45 | 轨道探测炮发射，探测器飞离星图；清晨闪光与追踪标记 |
| 120–1220 | 沙漏双星沙柱形成、沙流与退去 |
| 405 | 陌生者号启程并加速远离 |
| 408 / 420 | 太阳帆开始展开 / 完全展开 |
| 600 | 太阳开始扩张 |
| 690 | 太阳站被吞没（672 秒起在浏览模式中转到太阳背后） |
| 780 / 790 / 810 / 820 / 1230 | 陌生者号内景：大坝垮塌，洪水依次抵达低地、高塔与桥所在河段（高塔倾斜），以及高塔坠落 |
| 900–1080 | 碎空星高塔撞击时刻随机落在该区间；约 7–15 秒后经白洞喷出 |
| 1188 | 闯入者不再显示（接近近日点，冰面消融） |
| 1260 | 太阳进入红巨星阶段 |
| 1320 | 坍缩开始，倒计时归零并改为「循环末段」正计时 |
| 1330 | 新星爆发，冲击波向外扩散 |
| 1360 | 画面淡出重置 |
| 1363.314 | 循环结束（`LOOP`），自动开始下一轮 |

说明：碎空星岩块的实际撞击与到达时间、陌生者号内景洪水地标和浮岛风暴的延迟/周期带有每轮随机量；上表给出固定节点与取值范围。陌生者号的径向运动、深空卫星极轨、闯入者开普勒轨道与太阳/冲击波曲线为解析近似，其余行星与卫星以圆轨道与固定相位近似。

## 方位与自转

- `Proxy_HGT.fbx` 中余烬双星位于局部 Z 轴的 +250 米处，灰烬双星位于 −250 米处；两星共用 Y 轴方向。转换时已经保留灰烬双星节点的 90° 旋转。网页将模型的初始连线对准模拟器给出的初始位置，随后分别计算互绕和自转。沙柱半径沿用原模型沿轴采样的轮廓。浏览模式只沿两星连线拉开间距。软件回退时按同一坐标约定与沿轴采样的沙柱轮廓，用 `geometry.js` 重建双星与沙柱网格。
- [Trifid 数据表第 10 行](https://docs.google.com/spreadsheets/d/18N8-L_x8c0Fk8-7kymO0dtDwOE3Qy4SFenQMlGvGa20/edit) 给出余烬双星 +0.05、灰烬双星 +0.07、木炉星 −0.01、碎空星 +0.02、空心灯 −0.2 rad/s。网页将这些值换算为渲染坐标中的角度（`spin`），废岩星则始终以同一面朝向木炉星。深巨星、黑棘星和量子卫星没有额外的整体自转，云层仍会流动。
- 校验方向时，木炉星相邻两次日出相隔约 415.9 秒，灰烬双星上同一经线朝向余烬双星的间隔约 145.7 秒，与 [Lore Map 的日出和双星对齐记录](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html) 相符。白洞站的转速在两个来源中不同，采用数据表的 0.15 rad/s，与 41.89 秒的自转周期一致。
- 资料没有给出全部天体在循环开始时的地表朝向。木炉星、碎空星和黑棘星保留了为展示地貌选定的初始经度，见 `site/js/astronomy.js` 中的 `displayLongitude`。普通行星自转轴按轨道面法线处理。太阳站按径向定向；探测炮、陌生者号和彗尾使用单独的近似姿态。量子卫星的轨道平面和方向也仍是简化处理。
- 太阳系使用平行投影，轨道相位与显示布局分离：默认真实轨道距离模式使用统一米制换算（`38 米 = 1 单位`），不做避让；关闭后进入浏览模式，为可读性放大天体、缩小相邻天体组并挪开彗星/遮挡（见 `map.js` 的 `fitGroups`、`separate`）。两种模式的轨道相位、时间轴与事件完全一致。背景星空是独立的视觉层，随视角与开启「相对朝向」的聚焦旋转投影，不参与轨道、事件或读数计算；「聚焦时显示在最前」只改变绘制顺序，不改变布局与深度计算。

## 待办

- [ ] 找到深巨星内部模型后，按实际地形替换程序生成的浮岛、植被、建筑和极地高塔，并检查水线、运动轨迹和风暴遮挡。
- [ ] 对照内部场景补齐水下结构。数据表里的深度参数已保留（`GD` 中的 `terrainTop`、`terrainBottom`、`current`、`barrier`、`coralTop`、`coralBottom` 等），目前透明度观察范围到海面为止。

## 延伸阅读

以下资料包含游戏剧情，建议游玩后再阅读。

[游戏时间轴](https://wiki.biligame.com/outerwilds/时间轴) · [太阳站](https://wiki.biligame.com/outerwilds/太阳站) · [轨道探测炮](https://wiki.biligame.com/outerwilds/轨道探测炮) · [碎空星](https://outerwilds.fandom.com/wiki/Brittle_Hollow) · [深巨星](https://outerwilds.fandom.com/wiki/Giant%27s_Deep) · [闯入者](https://outerwilds.fandom.com/wiki/Interloper) · [陌生者号](https://outerwilds.fandom.com/wiki/Stranger)
