**剧透警告：文档内容包含《Outer Wilds》与《Echoes of the Eye》剧透。**

**Spoiler warning: The document contains spoilers for ***Outer Wilds*** and ***Echoes of the Eye***.**

# 星际拓荒 · 三维太阳系星图

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-online-brightgreen.svg)](https://daazb.github.io/ow-solar/)
[![CI](https://github.com/DAAZB/ow-solar/actions/workflows/ci.yml/badge.svg)](https://github.com/DAAZB/ow-solar/actions/workflows/ci.yml)

非官方同人三维太阳系星图：WebGL 2 绘制天体、光照、云层、轨道与沙柱，模拟 22 分钟循环，可离线运行。

本项目与 Mobius Digital 及发行商无隶属关系；本项目遵循 [Mobius Digital 同人内容政策](https://www.mobiusdigitalgames.com/fan-content-policy.html)。

## 在线预览

<https://daazb.github.io/ow-solar/>

![预览](docs/images/preview.jpg)

## 主要特性

- **三维星图**：拖动旋转、滚轮/按钮缩放、天体索引、单击跟随；背景星空随视角旋转；默认真实轨道距离（按米制比例显示），可切换为便于浏览的间距；支持全屏与移动端。
- **22 分钟循环**：公转、自转与可见事件（太阳变化、碎空星碎裂、深巨星风暴、探测器发射、陌生者号、量子卫星、深空卫星等）；支持暂停、0.25×–60× 倍速、时间轴拖动与重新开始。
- **中英双语与显示选项**：默认简体中文，齿轮菜单可切换 English（保留当前时间、视角与聚焦目标）；可选「聚焦时显示在最前」；「聚焦时显示自转轴与两极」与「聚焦时显示在最前」默认关闭，「聚焦时保持相对朝向」默认开启。
- **近景观测**：自转轴与两极、双星整体/单星、深巨星云层透明度、轨道探测炮/探测器、深空卫星角度读数、量子卫星拍照/眨眼、陌生者号「深空信号」与「查看环内」；沙柱与沙漏双星共用深度层，按前后关系相互遮挡。
- **模型与回退**：主要天体与探测器使用 13 份 FBX 与 `Nomai_Probe.glb` 转换的网格与采样颜色；太阳、沙柱、海面、浮岛与环内场景等由脚本生成；WebGL 2 不可用时回退到程序几何与软件渲染。
- **离线与兼容**：无自动外部请求、无构建步骤；支持减少动态效果自动暂停、全屏降级、环境音（默认静音）、自动隐藏与亮度/音量调节。

## 快速开始

入口：`site/index.html`。

- **直接打开**：双击 `site/index.html`。
- **本地服务**：`npm run serve` 后访问 <http://127.0.0.1:8080/>；端口可用 `PORT` 或参数指定。
- **Python**：仓库根目录运行 `python -m http.server 8000` 后访问 `http://localhost:8000/site/`；或进入 `site/` 后访问 `http://localhost:8000/`。
- **单文件离线页**：`npm run build:single` 生成 `dist/ow-solar.html`（已忽略）。

## 操作

- 拖动旋转、滚轮/加减号缩放、Shift 拖动平移；单击天体或名称跟随，点空白处或 `Esc` 返回。
- 左下角为倒计时与末段正计时，点击可拖动进度条或重新开始；旁边可暂停与切换 0.25×–60× 倍速。
- 右上角齿轮调整语言（简体中文 / English）、名称、轨道、自转轴与两极、聚焦时显示在最前、真实轨道距离、反转拖动、相对朝向、自动隐藏、亮度与音量；键盘支持空格暂停、方向键旋转、`Home` 复位、`B` 眨眼、`+`/`-` 缩放、`Esc` 返回。

完整操作与常见问题见 [docs/usage.md](docs/usage.md)。

## 项目结构

```text
ow-solar/
├─ site/              入口与源码（Pages 发布目录）：index.html、map.css、js/*.js
├─ docs/              usage.md、simulation.md、architecture.md、images/preview.jpg
├─ tools/             bake.py、fbx.py、bundle.mjs、serve.cjs、requirements.txt
├─ tests/             run.cjs（Playwright，A–K 11 组；`--smoke` 精简）、layout.cjs（离线布局）
├─ .github/workflows/  pages.yml、ci.yml
├─ README.md  LICENSE  package.json  .gitignore  .gitattributes
├─ dist/              单文件构建输出（已忽略）
└─ ref/               本地模型（已忽略，仅烘焙用）
```

## 开发与测试

需要 Node.js 20+ 与 Playwright（`npm install`、`npx playwright install chromium`）；烘焙另需 Python 3.10+、NumPy、Pillow。

| 命令 | 作用 |
| --- | --- |
| `npm run serve` | 本地服务 `site/`：<http://127.0.0.1:8080/> |
| `npm test` | 完整浏览器回归 A–K 共 11 组（站点入口、深空卫星、双星与沙柱遮挡、深巨星云层、探测炮、陌生者号、量子卫星、控件、循环逻辑、设置与语言、软件回退）；不写截图/报告，建议本地运行 |
| `npm run test:smoke` | CI 精简浏览器回归 A、B、I、K 共 4 组（站点入口、深空卫星、循环逻辑、软件回退），约 1–2 分钟 |
| `npm run test:offline` | 纯 Node 离线布局回归：网格包络、投影净空、极轨、双星间距与跳变 |
| `npm run build:single` | 生成 `dist/ow-solar.html` |
| `python tools/bake.py` | 由本地 `ref/` 重新生成 `site/js/proxies.js` |

- **烘焙**：原始 FBX/GLB/贴图不入库：13 份 FBX 放 `ref/Proxies/Proxy_<key>.fbx`、`Nomai_Probe.glb` 放 `ref/` 下，运行 `python tools/bake.py` 输出 `site/js/proxies.js`；无 `ref/` 时站点、测试与离线布局回归仍可运行。
- **CI 与 Pages**：`.github/workflows/ci.yml` 在推送/PR 到 `main` 时运行离线布局回归 `test:offline` 与精简浏览器回归 `test:smoke`（A/B/I/K）；完整 A–K 请在本地运行 `npm test`。`pages.yml` 将 `site/` 部署到 GitHub Pages（首次启用需将 Settings → Pages 的 Source 设为 **GitHub Actions**）。

## 素材来源与权利声明

- **模型来源**：13 份 FBX 代理模型来自 Reddit 帖子 [Outer Wilds 3D Models](https://www.reddit.com/r/outerwilds/comments/1oadfjb/outer_wilds_3d_models/)；`Nomai_Probe.glb` 出自网站 Lore Map（项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）。`site/js/proxies.js` 中的网格与采样颜色由上述模型转换而来；原始模型与完整贴图不入库；模型与转换数据的权利归原作者及发行方所有，**不属 MIT 许可覆盖范围，不得用于商业用途**。
- **数据来源**：Trifid 数据表、Eriksonn 模拟器与循环事件表均出自网站 Lore Map（项目地址：[LutiasKokopelli/stories](https://github.com/LutiasKokopelli/stories)）；另参考同一站点的 [Lore Map 页面](https://lutiaskokopelli.github.io/stories/outerwilds/owhtml/owdoc/loremap.html)、[biligame 时间轴](https://wiki.biligame.com/outerwilds/时间轴) 与 [Outer Wilds Wiki](https://outerwilds.fandom.com/wiki/Outer_Wilds_Wiki)。各表/页面的直接链接与近似处理见 [docs/simulation.md](docs/simulation.md)，第三方资料权利归各自作者。
- **原创内容与许可**：代码、文档、截图、程序生成美术与音频、界面文案统一按 [MIT 许可](LICENSE) 提供（© 2026 DAAZB）。`site/js/proxies.js` 模型数据、Outer Wilds 名称与知识产权、社区数据来源不属本项目可授权范围、不适用 MIT，不得商用。文中“非商业”仅指本项目及第三方内容，**不限制 MIT 原创内容的商业使用**；涉及第三方内容须另行取得授权，且不得暗示官方背书。
- **侵权删除**：如你是权利人并认为内容侵权，请通过 [Issues](https://github.com/DAAZB/ow-solar/issues) 或邮箱 `<zbo2000@qq.com>` 联系；核实后我们会尽快移除或停用相关内容。本项目遵循 [Mobius 同人内容政策](https://www.mobiusdigitalgames.com/fan-content-policy.html)。
- **参与贡献**：欢迎 Issue / PR；勿提交原始 FBX、GLB、贴图或未授权素材；原创贡献按 MIT，第三方素材须先确认授权。

## 文档

[使用说明](docs/usage.md) · [数据与模拟范围](docs/simulation.md) · [架构与实现](docs/architecture.md) · [许可证](LICENSE)

## English Overview

Unofficial, non-commercial fan-made interactive 3D map of the Outer Wilds planetary system, built with WebGL 2 as an offline-first static site. The non-commercial statement describes the project itself; original project content is MIT-licensed and third-party/game-derived content is excluded.

- **Live preview:** <https://daazb.github.io/ow-solar/>
- **Rendering:** meshes and sampled colors come from 13 proxy FBX files and `Nomai_Probe.glb` (`site/js/proxies.js`); the Sun, sand columns, sea, islands, the Stranger interior and other geometry are generated by `site/js/geometry.js`. Without WebGL 2, the page falls back to script-generated geometry and software rendering.
- **Sources:** the 13 proxy FBX files come from the [Outer Wilds 3D Models](https://www.reddit.com/r/outerwilds/comments/1oadfjb/outer_wilds_3d_models/) post; `Nomai_Probe.glb`, the Trifid data sheet, Eriksonn simulator and loop event calendar come from the [Lore Map project](https://github.com/LutiasKokopelli/stories). See [素材来源与权利声明](#素材来源与权利声明).
- **Highlights:** bilingual Simplified Chinese / English UI (switchable in settings, keeping the current time, view and focus), view-linked star field, focus-in-front option, focus-follow camera, body index, orbit avoidance, real-distance mode; 22-minute loop with pause, speed, seeking and restart; axis/poles (off by default), twins focus with depth-correct sand columns, cloud opacity, probe inspection, satellite readout, quantum moon photo/blink, Stranger interior.
- **Run and test:** open `site/index.html` or run `npm run serve` (<http://127.0.0.1:8080/>); tests: `npm test` (full A–K), `npm run test:smoke` (CI smoke: A/B/I/K), `npm run test:offline`; `npm run build:single` → `dist/ow-solar.html`.
- **Licensing:** original content (code, docs, screenshots, programmatically generated art/audio, UI text) is MIT-licensed (© 2026 DAAZB); game-derived model data in `site/js/proxies.js`, Outer Wilds IP and third-party data are excluded and must not be used commercially (see [素材来源与权利声明](#素材来源与权利声明)).
- **Takedown:** open an issue on GitHub or email <zbo2000@qq.com>; valid requests will be removed promptly.

---

作者：DAAZB `<zbo2000@qq.com>` · 仓库：<https://github.com/DAAZB/ow-solar> · Issues：<https://github.com/DAAZB/ow-solar/issues>
