# 《猛鬼敲门》经典模式交付说明

**2026-12-18 · 配置版本 2.5.21-classic.4**　按 [任务单](docs/codex-order-original-parity.md) 的 A–F 和第二轮规则修改现有经典模式。采用随项目提供的研究数据和截图，继续使用自绘角色与场景。验证结果、修改前后截图及未实现项见 [验收记录](docs/acceptance.md)。

## 运行与复核

在 `menggui-qiaomen/` 下使用 Node.js 22.13+ 和 npm。单端口地址为 [http://127.0.0.1:4180](http://127.0.0.1:4180)（可用 `PORT` 环境变量覆盖）。

```sh
npm install
npm run build
npm test
npm run smoke
REALTIME=1 SCREENSHOTS=1 npm run smoke
npm start
```

`web/` 为 React 19、TypeScript、CSS、SVG 及 Web Audio 客户端，`game/` 为独立的固定步长模拟，`shared/` 为配置、档案及经济规则，`server/` 为 Node HTTP 和 SQLite 服务。构建采用 esbuild。前后端产物在 `dist/web/` 和 `dist/server.mjs`。测试代码在 `tests/`，构建、取数和冒烟工具在 `scripts/`。构建不依赖上游资料或图片。详见 [README](README.md)、[模拟规则](docs/engine.md) 和 [接口文档](docs/api.md)。

## 本轮变更

| 范围 | 实现 |
|---|---|
| A 匹配 | `web/app.tsx` 根据已结算盘数分流。0–3 盘直达普通模式，4 盘起先选经典地图。每秒尝试补位，允许取消。 |
| B 宿舍地图 | 在已有的 map26 基础上，用 `scripts/extract-classic.mjs` 投影 8 张地图。房型、门洞、床位、出生点、引导及设施从配置读取。地图可拖动，摇杆与方向键均可进房。 |
| C 失败 | 前端离线档案和服务端 SQLite 账本共用 `shared/index.ts`。超时或破门失败入账 10 猛鬼币，退出不入账，结算页仅保留返回主页。 |
| D 文案 | 选房任务使用截图 03 原文，匹配和失败按截图 02、04。 |
| E 主页 | 楼窗提供未开放模式提示，公告牌打开三条公告。点楼门可达商店、排行榜和皮肤，顶栏保留设置、余额、闪电和购买。 |
| F 首启 | 隐私门后依次显示温馨提示与八条楼内公告。无需平台服务，已同意和已读状态分别存在本机。 |

## 第二轮交付

- 客户端资料由 `scripts/extract-classic.mjs` 离线核对。运行时读取 `game/floors.json`、`game/floor.json`、`game/numbers.json` 与 `shared/classic.json`、`shared/catalog.json`。服务端与离线客户端使用同一组规则，每局独立复制配置。
- 首日按累计经典胜场取图，默认分支使用 map0。房间包含外间与内间。AI 可抢同一张床，锁门后改道。房间设施占用实际槽位。摇杆、键盘、平移、缩放和队友视角可用。
- 房内有 11 条新手任务、5 组建造选择、拆除返还、修复和升级。普通入口按 `dbb` 炮价，其他四条线与 `zbm` 一致。战斗使用挠门经验、跨房齐射、撤退追击及出生点回血，详见[模拟规则](docs/engine.md)。
- 按 `xsq` 列出 16 件商品，其中 10 件可用猛鬼币购买。每次部署扣库存，魔盒单局最多 4 次。新档角色按 1、2、5 局领取，新档皮肤碎片为 0。旧档保留原有角色、已购库存和剩余碎片，新增品种补客户端初始数量。
- 胜利时长达到 210 秒，基础 10 另加 `floor(min(秒数/330,1) × 10)`。胜利另给 1 或 2 盒，上限 20。失败固定 10 猛鬼币。中途退出不计盘，使用道具和任务领奖已单独落账。
- 沿用项目的模拟支付演示，未接真实支付、广告或加倍奖励。当前版本仅可玩经典防守。爬塔、剧情冰雪图、神秘房间事件与部分特殊物品仍有缺口，详见[逐项对照](docs/acceptance.md)。

## 接口与数据

前缀 `/api/v1`。请求体、响应体和错误示例见 [API 文档](docs/api.md)。所有写入在 SQLite 事务中更新档案和流水，校验设备号 `X-Device-Id` 和动作参数。客户端不能覆盖余额、价格、奖励或库存。

| 方法和路径 | 功能及操作键 |
|---|---|
| GET /health、/bootstrap | 健康及版本，配置、服务器时间 |
| GET /profile、PUT /profile | 查询档案，按 `id` 幂等保存设置、角色、任务及道具消耗 |
| GET /matches、POST /matches | 查询对局，按 `matchId` 幂等结算并更新统计 |
| GET /shop、POST /shop/purchase | 目录与库存，按 `id` 购买单件库存。同单重放返回 409、重复标记及最新档案 |
| GET /coin-packages、POST /coins/purchase | 演示档位，必须明确确认，按 `id` 幂等入账 |
| GET /purchases | 设备购买流水，包含商品、时间、演示金额和币变动 |
| GET /leaderboard、/announcements | 当前服务累计榜及公告 |

400 为字段、格式或方法错误，404 为未知资源，409 为编号冲突、重复道具、超限等业务拒绝，500 为内部错误。默认数据库为 `data/猛鬼敲门.sqlite`，含 `profiles` 和 `ledger`。全量重置需关页停服、备份并移走整个数据目录，再清除对应站点存储。仅清浏览器会更换设备编号。

浏览器按设备在 localStorage 保存档案和待确认指令。启动、新的写入、网络恢复或点重试时依次补传。购买必须有服务端回执才展示入账。丢失回执时复用原订单号，确认前禁用新订单。Service Worker 在首次加载后缓存页面脚本和样式，不缓存 API。首次访问需能加载站点。更新构建后关闭旧标签页再打开，可让新版缓存接管。

## 验收与限制

[验收记录](docs/acceptance.md) 分开列出配置核对、本地模拟、浏览器实跑和待实机确认的项目。设备号只用于区分本机存档。服务端不复演单机战斗。
