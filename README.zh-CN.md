<p align="center">
  <img src="public/assets/ui/emblem.webp" width="96" alt="">
  &nbsp;&nbsp;
  <img src="public/assets/ui/emblem_neon.webp" width="96" alt="">
</p>

<h1 align="center">德州酒馆 · 霓虹德州</h1>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>

<p align="center">
  一款无限注德州扑克游戏，有两套完整的视觉主题：粗犷的<b>西部荒野酒馆</b>和<b>赛博霓虹赌场</b>。<br>
  可以和 AI 对战，可以几个人在同一台电脑上轮流玩，也可以开局域网 / 在线牌桌，空位由 AI 补上。
</p>

<p align="center">
  <a href="../../releases/latest"><b>⬇ 下载 Windows 版</b></a>
</p>

> **仅限虚拟积分。** 游戏里所有筹码都是可以随时免费领取的虚拟积分，不能购买、出售，也不能兑换任何有现实价值的东西，仅供娱乐。

| 西部荒野 | 赛博霓虹 |
|---|---|
| ![西部荒野主菜单](docs/screenshots/menu-west.jpg) | ![赛博霓虹主菜单](docs/screenshots/menu-neon.jpg) |
| ![西部荒野牌桌](docs/screenshots/table-west.jpg) | ![赛博霓虹牌桌](docs/screenshots/table-neon.jpg) |

## 功能

- **标准无限注德州扑克规则**：盲注、边池、平分底池、短码全下是否重开加注、单挑时的按钮位和盲注规则。
- **每桌 2–9 人**，AI 有简单、普通、困难三档难度。
- **三种玩法**
  - **单机**：和 AI 对战
  - **同屏多人**：几个人共用一个屏幕轮流操作，其他座位由 AI 补上
  - **联机 / 局域网**：一台机器当主机，其他人用桌面版**或任何浏览器**加入；空位由 AI 补，掉线后可以重连
- **两套完整主题，在主菜单选择，互不混用**：每套都有自己的界面、背景、12 位玩家头像、3 位荷官、筹码、牌桌、牌面、文案、背景音乐和音效。
  - **西部荒野**：羊皮纸书信、木招牌、黄铜、陶土筹码，立式钢琴、单簧管和小提琴的酒馆乐队配乐。
  - **赛博霓虹**：全息 HUD 面板、灯带牌桌、六边形网格台面，电钢琴、次中音萨克斯和颤音琴的深夜爵士配乐。
- **可更换荷官**：每套主题三位可选，也可以上传自己的图片。
- **贴心功能**：牌型提示和可选的胜率显示、四色牌、动画速度、音乐和音效分开调节、联机时的表情和聊天。
- **配乐和音效**：两套主题各有一首循环配乐，乐谱用 MuseScore Studio 写成、用 Muse Sounds 真乐器音源演奏；音效仍由 Web Audio API 实时合成。

## 下载游玩（Windows）

到 [Releases 页面](../../releases/latest) 下载最新版本：

| 文件 | 说明 |
|---|---|
| `HoldemSaloon-Portable-x.y.z.exe` | 便携版，单个文件，免安装，双击就能玩。每次启动要先自解压，所以会慢几秒。 |
| `HoldemSaloon-Setup-x.y.z.exe` | 安装版，会创建开始菜单和桌面快捷方式，带卸载程序，启动更快。 |
| `HoldemSaloon-Share-x.y.z.zip` | 分享包：便携版 + 中文使用说明，适合直接发给朋友。 |

程序没有做代码签名，第一次打开时 Windows 可能提示「已保护你的电脑」，点「更多信息 → 仍要运行」即可。

## 联机

### 同一个 Wi-Fi / 局域网

1. **主机**：打开游戏（它会在后台启动一个小型游戏服务器）。Windows 防火墙询问时选「允许」。进入「联网对局 / 驿站集结」，大厅里会显示要分享的地址，比如 `192.168.1.23:7777`，然后创建房间。
2. **其他人**，二选一：
   - 打开游戏，进入联机菜单，填入主机地址后加入；
   - 或者直接用浏览器打开 `http://192.168.1.23:7777`，不用下载任何东西。

图书馆、咖啡馆、酒店这类公共 Wi-Fi，以及路由器的「访客网络」，通常会禁止设备之间互相访问，在那里局域网联机连不上。

### 通过互联网

在任何有公网地址的机器上（比如一台小云服务器）运行服务器，并用 HTTPS 反向代理挂到域名下：

```bash
# 在服务器上（Node.js 18 及以上）
npm install --omit=dev
PORT=7777 node server/server.js        # 也可以用 pm2 / systemd 让它常驻
```

```caddyfile
# /etc/caddy/Caddyfile —— Caddy 会自动申请 HTTPS 证书并转发 WebSocket
poker.example.com {
    reverse_proxy 127.0.0.1:7777
}
```

之后玩家用浏览器打开 `https://poker.example.com`，或者在桌面版的服务器地址栏填 `wss://poker.example.com`。

服务器如果放在中国大陆，域名需要先做 ICP 备案；放在香港或海外则不需要。

## 从源码运行

需要 [Node.js](https://nodejs.org/) 18 或更高版本。

```bash
git clone https://github.com/xingcanchen/holdem-saloon.git
cd holdem-saloon
npm install

npm start          # 桌面版（Electron）
npm run server     # 网页版 + 联机服务器，地址 http://localhost:7777
npm test           # 规则引擎、联机和服务器测试
npm run dist       # 打包 Windows 便携版和安装版，输出到 dist/
```

单机和同屏多人也可以直接用浏览器打开 `public/index.html` 来玩（联机需要服务器）。

## AI 是怎么打牌的

每个 AI 座位都是一个固定的**角色**（名字 + 头像），带一种固定的**打法风格**，再根据牌桌难度调整。在这个风格之内，每个决策都带有受控的随机性：性格稳定，但每一手牌不会完全可预测。

| 风格 | 特点 |
|---|---|
| 岩石型 | 非常紧，很少诈唬 |
| 紧凶型 | 挑牌玩，拿到好牌就下注加注 |
| 松凶型 | 入局多，喜欢施压 |
| 跟注站 | 太爱跟注，很少加注 |
| 疯子型 | 不停加注和诈唬 |
| 新手 | 松而被动，常犯错 |
| 职业高手 | 纪律好、判断准，会穿插诈唬 |

- **翻牌前**：按起手牌强度排名，结合人数和位置调整，用风格决定的阈值来判断开池加注、3-bet 还是跟注；筹码少时改为全下或弃牌的打法。
- **翻牌后**：用蒙特卡洛模拟计算自己对每个对手估计范围的胜率（会根据对手这手牌的下注动作收窄范围），再和底池赔率比较。下注大小、慢打、持续下注、设陷阱和诈唬都跟随风格的激进程度和诈唬频率。
- **水平值**决定胜率估算有多准、决策里混入多少噪声：简单难度的 AI 更容易误判，困难难度的 AI 更精准，打法也更强。

## 项目结构

```
public/                 游戏客户端（纯 HTML/CSS/JS，不需要构建）
  js/shared/            规则引擎、牌型判断、AI、房间逻辑，浏览器和服务器共用
  js/client/            界面、主题、两套皮肤的文案、配乐播放和实时合成音效、联网
  css/                  基础布局 + 每套主题一个样式表
  assets/               图片（头像、荷官、背景、牌背、界面）和两首循环配乐
  fonts/                内置网页字体及其许可证
server/server.js        静态文件服务器 + WebSocket 联机服务器
electron/main.js        桌面版外壳（启动服务器并打开游戏窗口）
test/                   引擎、联机和服务器测试
tools/build-fonts.js    把网页字体和许可证复制到 public/fonts
```

## 致谢

- **美术**：头像、荷官、背景和界面图片由 AI 图像工具（OpenAI Codex 图像生成）生成后再加工。两套主题只借鉴西部和赛博朋克这两种题材的整体风格，没有使用任何现有游戏的角色、名称、标志或素材。
- **配乐**：两套主题的乐谱都是为这个游戏写的，用 [MuseScore Studio](https://musescore.org/) 4 的 Muse Sounds 乐器演奏。
- **字体**：Noto Serif SC、霞鹜文楷、站酷庆科黄油体、Rye、Orbitron、Share Tech Mono、Rajdhani（SIL Open Font License 1.1），以及 Special Elite（Apache License 2.0）。许可证全文在 `public/fonts/*/` 中。
- **依赖库**：联机服务器使用 [ws](https://github.com/websockets/ws)，桌面版使用 [Electron](https://www.electronjs.org/) 和 [electron-builder](https://www.electron.build/)。

## 许可

本项目采用 [MIT 许可证](LICENSE)：代码和游戏自带的美术素材都可以自由使用、修改和再分发，只要保留版权声明和许可证文本。内置字体仍遵循各自的许可证（见 `public/fonts/*/`）。
