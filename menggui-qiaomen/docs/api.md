# 《猛鬼敲门》本机 API

这是重制版的本机服务实现。Node.js 同一端口托管前端和 HTTP JSON API。默认地址为 `http://127.0.0.1:4180`（可用 `PORT` 环境变量覆盖），接口前缀为 `/api/v1`。下文路径均相对该前缀。

## 请求约定

- 档案、对局、购买流水和所有写请求都必须发送 `X-Device-Id`。前端首次启动时随机生成并保存到本机。它仅用于区分设备，没有身份认证能力。不要将本机服务直接暴露在公网。
- 写请求使用 `Content-Type: application/json`，大小上限 16 KiB。设备编号、操作编号和对局编号的允许字符为 `A-Z a-z 0-9 _ -`，长度 1 至 96。
- 每笔新操作使用新的 `id`，结算使用 `matchId`。重试必须带同一个编号和相同动作。编号在同一设备的所有写入间唯一，已成功操作长期去重。并发提交只落一笔。JSON 字段顺序可变。
- 成功写入返回 `{profile, reward, repeated}`。其中 `profile` 是最新档案，`reward` 仅用于对局结算。重放同编号同内容返回原结算奖励及最新档案，`repeated` 为真。道具重复订单按任务单返回 409，同时带最新档案与 `repeated: true`，客户端可据此确认原单。换内容复用编号一律拒绝。
- 金额、库存、解锁状态、对局统计均由服务端计算。客户端只提交动作，夹带余额或自选价格等多余字段会被拒绝。模拟支付（演示）没有真实扣费，也无需提交支付账号等信息。

## 路由清单

| 方法及路径 | 请求 | 返回内容 |
| --- | --- | --- |
| GET /health | 无 | `{"ok":true,"version":"2.5.21-classic.4"}` |
| GET /bootstrap | 无 | `version`、`serverTime`、`game`（建筑、鬼、经典规则）、`characters`、`modes`、`economy`、`shop`、`packs`、`announcements`、`welcome`、`consolation`。地图在 `game.floor` |
| GET /announcements | 无 | `{announcements: string[], welcome: string[]}` |
| GET /profile | 设备编号 | `{profile}` |
| PUT /profile | 设置、获取皮肤、领取或切换角色、任务、消耗 | 最新档案与重试标记 |
| POST /matches | 经典对局结果 | 最新档案、猛鬼币奖励与重试标记 |
| GET /matches | 设备编号 | `{matches: [{matchId,win,durationSec,reward,createdAt}]}`，新到旧 |
| GET /shop | 可带设备编号查询持有量 | `{items: [{id,name,price,cap,owned}]}`，价格单位为猛鬼币，未指定设备时持有量为 0 |
| POST /shop/purchase | 道具编号和订单号 | 扣款、库存入账后的档案与重试标记 |
| GET /coin-packages | 无 | `{packs:[{id,coins,priceFen}]}`，演示价格以分为单位 |
| POST /coins/purchase | 选择的档位、订单号、确认标志 | 已入账的档案与重试标记 |
| GET /purchases | 设备编号 | `{purchases:[{id,type,productId,coins,priceFen,createdAt}]}`，新到旧 |
| GET /leaderboard | 可带设备编号标记本人 | `{rows:[{name,games,wins,me}],updatedAt}`。重制版世界榜按本服务累计胜局降序，胜局相同优先局数较少者，再按首次写入顺序排列。未结算设备不入榜，查询实时刷新，最多 100 条 |

时间戳均为 ISO 8601 UTC。首次读取会得到默认档案，首次提交成功后写入数据库。

## 最小示例

以全新设备为例，以下命令在项目已启动时可用。调用这些命令会写入演示数据。

```sh
api=http://127.0.0.1:4180/api/v1
curl -sS "$api/health"
curl -sS "$api/profile" -H 'X-Device-Id: demo-1'
curl -sS "$api/coins/purchase" -H 'X-Device-Id: demo-1' -H 'Content-Type: application/json' \
  --data '{"type":"payment","id":"pay-1","packId":"small","confirmed":true}'
curl -sS "$api/shop/purchase" -H 'X-Device-Id: demo-1' -H 'Content-Type: application/json' \
  --data '{"type":"shop","id":"order-1","sku":"repair"}'
```

最后一条成功响应如下。

```json
{
  "profile": {
    "ghostCoin": 50,
    "taskProgress": 0, "claimed": [0],
    "skinFragments": 0,
    "hunterFragments": 0,
    "inventory": {"entrapment":1,"energyhood":1,"repair":11,"dice":3,"diceCP":3,"doorLevUp":0,"spell":1,"barb":1,"ice":1,"smoney":1,"meow":3,"longrange":1,"particlea":1,"solenoid":1,"guillotine":1,"splitter":1},
    "selectedCharacter": 0,
    "selectedSkins": [0, 0, 0, 0, 0, 0],
    "ownedSkins": [[0], [0], [0], [0], [0], [0]],
    "settings": {"music": true, "sound": true},
    "stats": {"games": 0, "wins": 0},
    "revision": 2
  },
  "reward": 0,
  "repeated": false
}
```

使用相同设备查询 `GET /purchases` 可看到两笔流水，时间仅为示例。

```json
{
  "purchases": [
    {"id":"order-1","type":"shop","productId":"repair","coins":-10,"priceFen":0,"createdAt":"2026-12-17T14:01:00.000Z"},
    {"id":"pay-1","type":"payment","productId":"small","coins":60,"priceFen":600,"createdAt":"2026-12-17T14:00:00.000Z"}
  ]
}
```

其余写请求的 JSON 示例

| 动作 | 请求体 |
| --- | --- |
| PUT /profile 保存偏好 | `{"type":"settings","id":"prefs-1","music":false,"sound":true}` |
| PUT /profile 购买并使用皮肤 | `{"type":"buy","id":"skin-1","character":0,"skin":1}` |
| PUT /profile 切换角色与皮肤 | `{"type":"equip","id":"skin-2","character":1,"skin":0}` |
| POST /matches 上报胜利 | `{"type":"match","matchId":"run-1","win":true,"durationSec":300}` |
| PUT /profile 扣一件库存 | `{"type":"consume","id":"use-1","sku":"dice"}` |
| PUT /profile 领取首步奖励 | `{"type":"task","id":"task-1","step":1}` |

角色和皮肤为从 0 开始的索引。新档无碎片，购买皮肤需余额足够。王小明需先完成一局才能装备。对局时长为整数秒，输入保护范围 0 至 86400。胜利示例的 `reward` 为 19，基础 10 加存活奖励 9。重复提交同局不会新增盘数或奖励。服务端校验结果格式和奖励算法，单机模式下不验证战斗过程。

## 错误与恢复

错误示例为 HTTP 409，响应体 `{"code":"NOT_ENOUGH","message":"猛鬼币不足"}`。未通过校验的操作不扣款、不增库存、不写成功账本。

| HTTP | 代码 | 处理 |
| --- | --- | --- |
| 400 | INVALID_DEVICE、INVALID_CONTENT_TYPE、INVALID_JSON、BODY_TOO_LARGE、INVALID_COMMAND、WRONG_ACTION | 检查请求头、JSON、字段类型、档位确认、方法与动作 |
| 404 | NOT_FOUND、UNKNOWN_SKU、UNKNOWN_PACK | 检查路径或重新读取目录 |
| 409 | ID_CONFLICT | 同编号对应了不同内容。核查旧单。新操作使用新编号 |
| 409 | DUPLICATE_PURCHASE | 道具原订单已成功，读取回执内最新档案 |
| 409 | TASK、EMPTY、UNAVAILABLE、LOCKED、ALREADY_OWNED、NOT_ENOUGH、SKIN_LOCKED、LIMIT_EXCEEDED | 进度不符、无库存、不可购买、未解锁、已持有、余额不足、皮肤未获取或超出整数范围 |
| 500 | INTERNAL | 暂时不可用。网络中断或回执丢失时使用原编号重试 |

## 数据来源、存档和边界

- 商店使用 `shared/classic.json` 的商品与初始数量。服务端检查任务顺序、限领进度和库存余额。任务目标及局内金币、电、放置位置由单机模拟验证。
- 角色六人各七套皮肤，默认使用孙小美。普通胜局满 210 秒加时长奖励并按 330 秒封顶，胜局魔盒数量按同一局号确定，重试不重复入账。详见交付说明。
- `shared/index.ts` 的模拟支付（演示）示例为 6 元得 60、18 元得 180、30 元得 300 猛鬼币，均待产品确认。
- 默认 `data/猛鬼敲门.sqlite`，可通过 `DATA_DIR` 改目录。SQLite 自动建表，`profiles` 保存档案，`ledger` 保存命令、猛鬼币变动、演示金额与时间。每次提交使用同一事务。要全量重置，先关闭游戏标签页并停服，备份并移走整个数据目录，再清除对应站点的浏览器本地存储并重启。仅清空浏览器会创建新设备，原设备仍保留在数据库中。
- 本机游玩时，对局、设置和皮肤动作先保存在浏览器并按顺序补传。交易等待后端确认，未获回执时原单保留，恢复连接后核对。若要独立试跑，可使用 `PORT=4174 DATA_DIR=.qa/demo npm start`，避免写入默认目录。

`GET /announcements` 返回 `welcome`（首启八条）和 `announcements`（主页三条）。`GET /shop` 返回三页签商品，price 为 0 表示无法购买。cap 为 0 表示没有设置商店持有上限。
