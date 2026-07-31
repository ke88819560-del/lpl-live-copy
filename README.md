# LPL 对局速记

一个适合手机随时打开的 PWA。它会读取 LPL 正在进行的赛事，汇总：

- 比赛战队名称与系列赛比分
- 当前小局编号
- 蓝色方 / 红色方
- 上、野、中、下、辅的选手和英雄
- 紧凑版与完整版可复制文字

同时支持自动刷新、回到前台立即刷新、分享、添加到手机主屏幕，以及断网时显示上次成功快照。

## 最快上线：Vercel

1. 把整个文件夹上传到 GitHub 仓库。
2. 在 Vercel 选择 **Add New → Project**，导入该仓库并直接部署；无需构建命令。
3. 手机打开部署后的 HTTPS 地址，点页面右上角 `＋`，按提示“添加到主屏幕”。

可选：在 Vercel 项目设置里新增环境变量：

```text
LOLESPORTS_API_KEY=你的可用电竞接口 Key
```

未设置时，服务端会使用 LoL Esports 网页端公开使用的 key。该接口不是 Riot 面向第三方承诺稳定性的正式开放接口，未来可能变更；如用于商业或高可靠场景，应申请 Riot/GRID 官方电竞数据权限。

## 本地运行

需要 Node.js 18+：

```bash
npx vercel dev
```

然后打开终端显示的本地地址。

## 测试

```bash
npm test
```

## 数据说明

- 赛事列表与比赛详情：LoL Esports 网站所使用的赛事接口。
- 当前小局阵容：LoL Esports live stats window feed。
- 英雄中文名称：Riot Data Dragon。
- 阵容通常在 live feed 发布后显示。直播 BP 尚未写入 feed 时，页面会显示“待公布”。
- 本项目不会把缓存数据冒充实时数据；离线快照会有明显提示。

## 文件结构

```text
api/lpl.js              Vercel Serverless 代理与缓存
index.html              页面结构
app.js                  数据获取、自动刷新、复制与安装逻辑
core.js                 数据解析与文本格式化
styles.css              手机优先样式
manifest.webmanifest    PWA 配置
sw.js                   离线应用外壳缓存
tests/core.test.mjs     核心解析测试
```

## 免责声明

这是非官方粉丝工具，与 Riot Games、腾讯或 LPL 官方无隶属关系。League of Legends、LPL 及相关标识归各自权利人所有。
