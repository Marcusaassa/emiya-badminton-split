# Emiya不糊涂 · 羽毛球 AA 记账小程序

**打完球，填好数字，直接出每人付多少。**

微信原生小程序，为固定球友群做的专属记账工具：记账 → 分摊 → 历史 → 排行，账单云端同步，多人可见，管理员可控。

---

## 能干什么

- **记账分摊**：人数、打球时长、用球数量×单价、水费、场地费总额、地点，六项填完实时出人均
- **提前走折算**：有人只打 N 小时，场地费按 `N : 总时长` 权重分，球费水费人人一样
- **账单明细**：一键生成明细页（场地/球/水拆分、分组人均、合计），可复制成文本发群里
- **历史账单**：自动留存，左滑删除，支持导出选中账单
- **云端同步**：账单存腾讯云开发 CloudBase（PostgreSQL），换手机、群友打开都能看到同一份账
- **成员与权限**：团队成员分管理员/普通成员，管理员可记账、改账、删账、管成员；普通成员只看和导出
- **排行**：按成员统计参与次数与累计金额
- **记住上次填写**：输入自动存本机，下次打开不用重填

金额全程用「分」整数运算 + 最大余数法分配，分摊总和严格等于总额，不差一分。

## 目录结构

```
├── app.js / app.json / app.wxss     全局配置（tabBar 四页签：记账/账单/排行/我的）
├── project.config.json              项目配置（AppID）
├── images/                          tabBar 图标与插图
├── utils/
│   ├── bill.js                      本地账单存取（上限 50 条、指纹去重、角标）
│   ├── cloud.js                     CloudBase REST 封装（查/增/改/删账单）
│   ├── sync.js                      本地⇄云端同步合并（见下「删除为什么不会复活」）
│   ├── config.js                    云开发环境配置（envId、publishable key、到期日）
│   ├── account.js / member.js       账号与成员
│   ├── perm.js                      权限判断（管理员/普通成员）
│   ├── store.js / share.js          本地存储与分享
│   └── expire.js / hash.js / quip.js / mizong.js / moment.js / cb.js
└── pages/
    ├── index/                       记账页：输入 + 人均 + 生成账单
    ├── history/                     历史账单：左滑删除、导出
    ├── bill/                        账单明细页
    ├── ranking/                     排行页
    ├── me/                          我的（成员管理）
    └── moments/                     动态页
```

## 删除为什么不会复活（v4.8 修复）

云同步最容易踩的坑：本地删了、云端没删，下次同步又把账单拉回来。v4.8 的做法：

- **删除墓碑**：删账先在本地记下墓碑（`emiya_deleted_ts`，保留 30 天），同步时墓碑里的账单绝不拉回、绝不重传，云端删除失败会自动重试
- **已知云端集合**：记下上次同步时云端有哪些账（`emiya_known_cloud_ts`），别人删掉的账本地自动跟删，不会被当成新账传回去
- 删除结果如实提示：云端删成功才说「已删除」，失败提示「本地已删，云端稍后自动重试」

## 跑起来 / 上传

1. 装[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)，导入本目录（AppID 已在 `project.config.json`）
2. 编译预览；真机看点「预览」扫码
3. 上传：工具栏「上传」填版本号，或命令行：

```bash
wechat-devtools-cli upload --project . -v <版本号> -d "<备注>" --lang zh
```

4. [微信公众平台](https://mp.weixin.qq.com) → 版本管理 → 提交审核 → 通过后发布

云开发 request 合法域名需在公众平台配置为 CloudBase 网关域名（见 `utils/config.js` 的 envId 对应域名）。

## 配置与安全

- `utils/config.js` 含 CloudBase 环境 ID 与 publishable key（客户端 anon 公钥），**本仓库必须保持私有，不要公开**
- `project.private.config.json` 是本机配置，已 gitignore，不要提交
- AppSecret、账号密码不要写进代码或仓库

## 版本

- **v4.8**（2026-12-15）：左滑删除；修复删除后被同步拉回（墓碑 + 已知云端集合）；删除结果如实提示
- v4.7：修复同步 400（去掉云端不存在的字段）
- 更早版本见备份包版本说明
