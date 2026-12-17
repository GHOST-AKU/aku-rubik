# 3D 扭魔方

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/Q0V82CLC7G)
[![Liberapay](https://img.shields.io/badge/Liberapay-Donate-F6C915?logo=liberapay&logoColor=black)](https://liberapay.com/GHOST_AKU/)

一个基于 Vite、TypeScript 和 Three.js 的浏览器 3D 魔方小游戏。

## 运行

```powershell
npm install
npm run dev -- --port 5173
```

然后打开：

```text
http://127.0.0.1:5173/
```

Windows 下也可以双击 `start-dev.bat`。

## 操作

- 拖拽空白处旋转视角，魔方不会自动转动。
- 按住魔方色块并拖动，可直接用鼠标扭动对应行、列或层。
- 点击色块后按 `Space` 转动当前层。
- 使用 `U D L R F B` 或右侧按钮转动固定层。
- 使用 `Shift + U/D/L/R/F/B` 执行反向转动。
- 支持打乱、撤销、重置和复原检测。
