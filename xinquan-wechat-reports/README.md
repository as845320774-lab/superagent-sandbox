# xinquan-wechat-reports — 市场日报采集器

把「新圈/私圈」两个微信群的推广日报（xlsx）从微信文件缓存采集出来，落盘后交给
Codex 更新市场数据，再把中文简报转发到飞书主群。

## 本次改动：消耗台账确定性同步到运行时（修复「消耗停在旧日期」）

每日经营看板/飞书简报的运行时部署（`~/Library/Application Support/XinquanDailyReport/project`）
读的是它自己的 `data/staging/ad-spend-history.csv`，而 Codex 只更新
`projectDir`（`~/Documents/新圈数据分析`）里的那一份。此前靠 Codex 每日跑的
「日报刷新」步骤把台账复制过去；一旦 Codex 因某渠道停投等原因「暂停」刷新，
运行时台账就停在旧日期，看板上的「消耗」随之冻结。

本次改为确定性同步：`collect.js` 在 Codex 跑完后（无论成功、暂停还是失败）都会执行
`syncLedgerToRuntime()`，把 `projectDir` 的台账按内容（sha256）对比、有变化就复制到
运行时部署。同步与 Codex 的刷新步骤解耦，运行时台账不再依赖 Codex 是否跑完刷新。

- 目标路径由 `config.runtimeProjectDir` 指定，默认
  `~/Library/Application Support/XinquanDailyReport/project`，可在 `config.json` 覆盖；
- 幂等：内容不变则跳过；源台账不存在则跳过并记日志，不报错。

## 本次改动：渠道动态化（缺失按 0 处理，不再为渠道变动发版）

渠道（如鸿蒙）会经常停投或新增。此前 `buildPrompt` 的 Codex 提示词把渠道清单写死
（如「新圈：小米、荣耀、华为、鸿蒙；私圈：小米、华为、苹果」），某渠道停投后其明细
不再更新，导入脚本要求明细到昨天的硬校验就会每天卡住，必须改代码、重新发版才能恢复。

本次改为动态口径：

- 渠道清单不再写死，以今天日报里实际出现、有投放记录的渠道为准；
- 某渠道停投或当天没有数据时按 0 消耗处理，不硬性要求它的明细更新到昨天，不中止导入；
- 只有整份日报类型确实未到才标「日报未到/未更新」，渠道停投不算缺日报。

这样渠道停投、新增都不再需要改代码或发版，采集与导入自动跟随日报内容。

## 本次改动：苹果（七麦ASA）日报邮箱自动抓取

苹果搜索广告（ASA）的日报不是走微信，而是由七麦邮局（`no-reply2@qimai.cn`）每天
推送到老板的 163 邮箱。本改动新增一个邮箱抓取步骤，接入现有采集链路：

- `fetch-asa-mail.py` — 用 Python 标准库 `imaplib` 连 163 邮箱（IMAP 993/SSL），
  抓取当天「七麦ASA … 数据推送」邮件的 xlsx 附件，按规范名
  `私圈-苹果-日报.xlsx` 落盘到 `destination` 目录。幂等（内容不变则跳过），
  当天未到则输出空、不算错误。
- `collect.js` — 新增 `fetchEmailReport()`，在微信扫描之后、计算当天清单之前调用，
  把邮箱抓到的苹果日报并入当天采集清单（`presentNames`），随其余日报一起复制进
  项目 inbox、交给 Codex。仅在当天微信日报已到位时才并入，避免单凭一封邮件触发 Codex。

### 简报口径更新（让市场数据简报真正展示苹果渠道）

- `requiredMissing()` 新增「苹果日报」检查（文件名 `私圈-苹果-日报.xlsx`），
  苹果日报未到时会像其它渠道一样标「日报未到」。
- Codex 提示词（`buildPrompt`）更新：
  - 「应到四类」→「应到五类」（新圈-小米、私圈-小米、新圈商店、新圈-华为/鸿蒙、私圈-苹果）；
  - 明确苹果报表是七麦ASA：读「广告系列组」sheet，消耗取「支出(¥)」列（文本列，需转数值），
    「广告系列组ID」作 campaign_id、platform 记 apple，导入 `ad-spend-history.csv`；
  - 简报第 2 行渠道枚举已含「私圈苹果」，因其只有安装数、无注册字段，注册单价写「—」、
    安装数放第 3 行附带说明，不把安装数冒充注册数。

### 163 邮箱的 IMAP 注意事项

163/Coremail 会拒绝不发 `IMAP ID` 扩展的客户端（`SELECT` 返回
`Unsafe Login. Please contact kefu@188.com`）。`fetch-asa-mail.py` 在登录前发送
`ID ("name" "Thunderbird" ...)` 解决。

163 只接受「客户端授权码」登录，不接受登录密码；授权码在 163 网页版
「设置 → POP3/SMTP/IMAP」里生成。

## 部署位置

这些文件部署在（不在本仓库之外有任何运行时依赖）：

```
~/Library/Application Support/XinquanWeChatReports/
├── collect.js          # 采集器（本仓库的完整拷贝）
├── fetch-asa-mail.py   # 邮箱抓取脚本（本仓库的完整拷贝）
├── config.json         # 本地私有配置（含授权码，不提交仓库）
└── ...
```

`config.example.json` 是配置模板；真实的 `config.json` 含 163 授权码，仅保存在本地，
不进 git。

## 验证

- `python3 fetch-asa-mail.py` 能连上 `imap.163.com:993`，抓到当天
  「七麦ASA - 私圈-同城兴趣小圈子 - 2026-11-20 数据推送」的 xlsx 附件（7911 字节），
  落盘为 `私圈-苹果-日报.xlsx`，重复运行显示 `unchanged`（幂等）。
- `node collect.js --no-codex` 完整跑通：微信 4 份日报 `unchanged` + 邮箱苹果日报
  并入清单 + 复制进项目 inbox（`data/inbox/wechat-reports/<date>/`），
  `last-run.json` 记录 `email: 私圈-苹果-日报.xlsx`。
- 简报口径无需改动：`collect.js` 的 Codex 提示词里「私圈：小米、华为、苹果」渠道
  枚举已包含苹果，明天采集起自然纳入。
