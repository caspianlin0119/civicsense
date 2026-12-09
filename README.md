# CivicSense · 社区公共设施问题地图

> **线上演示**：<https://gate-jelsoft-textbook-notebooks.trycloudflare.com>
> （临时隧道，进程或机器重启后地址会变；正式部署见第 9 节）

> AI 驱动的社区公共设施问题识别与地图分析平台 —— 纯软件实现，面向 DeepSeek Harness 的可实施项目。

居民拍照上报 → 地图定位 → AI 辅助分类 → 人工核实 → 状态公开。所有正式判断由人做出，
AI 只提供建议；位置公开前经过网格模糊。

| | |
|---|---|
| 前端 | Next.js 15（App Router）· React 19 · TypeScript · Tailwind CSS v4 |
| 地图 | Leaflet 1.9 · WGS84 对齐的 OSM 瓦片（可切换）· 自研像素网格聚合与密度图层 |
| 图表 | Recharts 3 |
| 数据层 | 本地 JSON 存储（零依赖运行）· `docs/schema.sql` 提供 PostgreSQL + PostGIS + RLS 迁移 |
| 校验 | Zod 4（前后端共享 schema） |
| 测试 | Vitest（94 个单元测试 / 10 个文件）+ Puppeteer（22 项端到端检查） |

![首页](qa/01-home-full.png)

---

## 0. 永久在线地址（一次性部署）

点击下面这个按钮，用 GitHub 账号登录 Render 即可（**不需要手机号、不需要信用卡**），
它会读取仓库里的 `render.yaml` 自动建服务、生成密钥并部署：

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/caspianlin0119/civicsense)

- 大约 3–5 分钟构建完成，得到一个永久的 `https://civicsense-xxxx.onrender.com`
- 免费实例闲置 15 分钟后休眠，再次访问会有约 30 秒冷启动
- Render 免费实例磁盘是临时的，所以线上是只读演示（浏览/地图/详情/统计正常，提交会提示只读）
- 要让线上也能提交，注册 Supabase（邮箱即可）→ 执行 `docs/schema.sql` → 在 Render 里加三个环境变量：
  `DATA_BACKEND=supabase`、`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`
**Netlify（免费档不需要信用卡，官方 Next.js 运行时）**

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/caspianlin0119/civicsense)

点按钮 → GitHub 授权 → 直接 Deploy，`netlify.toml` 已配置好构建与只读模式，无需额外环境变量。
## 1. 快速开始

环境要求：Node.js ≥ 20.9（本项目在 Node 22.23 上构建与验证）。

```bash
npm install
cp .env.example .env.local     # 已在仓库中预置一份可用的 .env.local
npm run dev                    # http://localhost:3000
```

首次访问会自动生成确定性演示数据（46 条报告 / 41 张演示图片），无需数据库、无需 API Key。

**演示账号**（管理后台 `/admin`，可在 `.env.local` 覆盖）：

```
admin@civicsense.local / CivicSense2026
```

常用命令：

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发服务器 |
| `npm run build` / `npm start` | 生产构建与启动 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint（next/core-web-vitals + next/typescript） |
| `npm run test` | Vitest 单元测试 |
| `npm run verify` | typecheck + lint + test |
| `npm run db:reset` | 删除 `.data/`，下次访问重建演示数据 |
| `npm run e2e` | 端到端检查（需要先启动 dev server） |
| `npm run qa` | 生成 `qa/*.png` 截图 |
| `npm run evaluate` | 重新生成算法评估数据（`docs/实验报告.md`） |
| `npm run publish:github` | 建仓并推送到 GitHub（需要 `GITHUB_TOKEN`） |

---

## 2. 页面与功能

| 路由 | 说明 | 截图 |
|---|---|---|
| `/` | 首页：实时点位预览、四步使用说明、片区数据、最近提交的问题 | [01](qa/01-home-full.png) |
| `/map` | 问题地图：全屏地图、聚合、筛选、联动列表、密度视图（管理员） | [02](qa/02-map.png) |
| `/report/new` | 提交报告：照片上传、地图选点、AI 建议、类别确认、提交 | [03](qa/03-report-new.png) |
| `/reports/[id]` | 报告详情：照片（可放大）、隐私模糊位置、状态历史、CPI 分项 | [04](qa/04-report-detail.png) |
| `/my-reports` | 我的报告：本机记录自己提交的编号与状态，无需注册 | [17](qa/17-my-reports.png) |
| `/admin/login` | 管理员登录 | [05](qa/05-admin-login.png) |
| `/admin` | 仪表盘：KPI、30 天趋势、待审核队列、疑似重复提醒 | [06](qa/06-admin-dashboard.png) |
| `/admin/reports` | 审核列表：搜索、类别/状态/时间/优先级筛选、分页 | [07](qa/07-admin-reports.png) |
| `/admin/reports/[id]` | 审核工作台：AI 原始结果、重复候选、CPI 评分、状态历史 | [08](qa/08-admin-review.png) |
| `/admin/analytics` | 分析页：趋势、类别、状态、优先级分布、热点、密度地图 | [09](qa/09-admin-analytics.png) |

**居民端**
- 最多 3 张照片，客户端预检 + 服务端二次校验文件头、MIME 与大小
- 浏览器定位（显示精度范围）或地图手动选点/拖动微调，定位失败不阻断流程
- AI 分类建议（类别 + 置信度 + 理由 + 模型标识），可一键改选
- 提交成功返回报告编号、当前状态与地图入口
- 「我的报告」用 `localStorage` 记录编号即可追踪进度，不收集任何身份信息

**管理端**
- 服务端会话校验（HMAC 签名 Cookie，8 小时有效）
- 状态机流转（待核实 / 已确认 / 处理中 / 已处理 / 无效 / 重复），每次变更写入历史
- 人工确认类别，**不覆盖** AI 原始结果
- 疑似重复候选逐条确认或排除，**从不自动合并**
- CPI 分项可调，实时复算总分并保存评分依据
- 导出 CSV（沿用列表筛选条件，UTF-8 BOM 便于 Excel 打开）
- 删除报告：二次确认 + 必填原因，级联清理关联记录并写入删除留痕

---

## 3. 架构

```
┌──────────────────────────┬──────────────────────────┐
│   居民浏览器（响应式）    │   管理员浏览器（控制台）   │
└────────────┬─────────────┴─────────────┬────────────┘
             │      Next.js App Router    │
             ▼                            ▼
      Server Components            Client Components
      （直接读数据层）        （地图 / 表单 / 审核台 / 图表）
             │                            │
             └────────────┬───────────────┘
                          ▼
                 Route Handlers (/api/*)
       输入校验 · 权限检查 · 限流 · 业务逻辑 · 错误归一化
                          │
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
  领域算法模块      AI 分类 Adapter       存储层
  · duplicates      · none / mock        · 本地 JSON（默认）
  · cpi             · openai-compatible  · PostgreSQL + PostGIS（schema.sql）
  · analytics       · 签名令牌防伪
  · geo
```

设计取舍：首版只有**一个** Next.js 应用，没有微服务、没有硬件。数据层被 `Database`
类型与 `repo.ts` 收口，替换成 Supabase 客户端时页面与算法无需改动。

### 目录结构

```
src/
├─ app/
│  ├─ (public)/            # 居民端：首页、地图、提交、详情、我的报告
│  ├─ admin/
│  │  ├─ login/            # 登录页（独立于受保护的 console 分组）
│  │  └─ (console)/        # 受保护的管理后台
│  ├─ api/                 # 报告 / AI / 统计 / 鉴权 / 导出 / 受控图片路由
│  ├─ globals.css          # 设计令牌 + Leaflet 主题
│  └─ layout.tsx
├─ components/
│  ├─ map/ReportMap.tsx    # Leaflet 封装：聚合、密度层、选点、隐私圆
│  ├─ map/MapExplorer.tsx  # 地图页交互外壳：筛选 + 列表联动
│  ├─ report/              # 提交表单、报告卡片、状态时间线、图片灯箱、我的报告
│  ├─ admin/               # 控制台外壳、审核台、图表
│  └─ ui/                  # 按钮、徽章、卡片、相对时间等设计系统原语
├─ lib/
│  ├─ algorithms/          # geo / duplicates / cpi / analytics（纯函数，含单测）
│  ├─ ai/                  # classify.ts（Adapter）、token.ts（结果签名）
│  ├─ client/              # 浏览器侧轻量状态（我的报告）
│  ├─ db/                  # store.ts / seed.ts / repo.ts / seed-images.json
│  ├─ auth.ts              # 会话签名与校验
│  ├─ storage.ts           # 上传校验、路径穿越防护、文件删除
│  ├─ validation.ts        # Zod schema（服务端唯一入口）
│  └─ types.ts             # 领域类型（与 SQL 表结构一一对应）
└─ scripts/                # 数据抓取、QA 截图、E2E、重置
```

---

## 4. 数据模型

七张表与 `docs/schema.sql` 完全对应：

| 表 | 关键字段 | 用途 |
|---|---|---|
| `profiles` | id, display_name, role | 角色只能由可信管理员设置 |
| `reports` | public_id, category, confirmed_category, 经纬度, public_location, status, is_public | 问题主记录 |
| `report_images` | report_id, storage_path, mime_type, size_bytes | 图片元数据 |
| `ai_classifications` | category, confidence, reason, model_name, available | **AI 原始输出，只增不改** |
| `duplicate_candidates` | distance_m, time_gap_hours, score, reasons, review_status | 疑似重复候选与匹配原因 |
| `priority_scores` | severity/exposure/frequency/duration, cpi, reason | CPI 分项与调整依据 |
| `report_status_history` | old_status, new_status, changed_by, note | 完整审计轨迹 |

关键规则：
- 每条报告必须有问题类别、有效经纬度、状态与创建时间（DB 约束 + Zod 双重校验）
- 人工确认类别写入 `confirmed_category`，AI 结果永远保留在 `ai_classifications`
- 未审核报告 `is_public = false`，公开地图与列表都查不到
- 删除报告时级联删除图片与关联记录（`on delete cascade`）

---

## 5. 算法

### 5.1 疑似重复检测（`src/lib/algorithms/duplicates.ts`）

三条硬条件 + 一条可解释评分：

1. **空间**：距离 ≤ 30 米（可配置，社区道路尺度建议 30–60）
2. **时间**：提交间隔 ≤ 7 天
3. **类别**：相同，或一方为 `other` / `uncertain`（无法排除同一问题）
4. **评分**：`score = 0.50×距离接近度 + 0.30×时间接近度 + 0.20×类别一致性`，
   距离用平方衰减 `1-(d/r)²`（近处衰减慢、接近阈值时快速下降），低于 0.55 不进入候选

阈值不是拍脑袋定的：[docs/实验报告.md](docs/实验报告.md) 用 161 条带真值样本扫描了 9 组半径/窗口
与 4 档匹配度下限。当前默认（30 米 / 7 天 / 0.55）**P=0.756、R=0.939、F1=0.838**；
相对计划书初值（45 米 / 14 天）误报减少约 64%，召回只下降 6 个百分点。

输出候选与逐条原因（`相距 23 米`、`相差 6.5 小时`、`类别相同`），**不自动合并**；
只有审核人员确认后，才把报告标记为重复。

### 5.2 优先级 Civic Priority Index（`src/lib/algorithms/cpi.ts`）

```
CPI = 0.40 × Severity + 0.25 × Exposure + 0.20 × Frequency + 0.15 × Duration
```

- 四项均为 1–5 分，越界自动裁剪并产生警告
- 权重可配置；和不为 1 时按比例归一化并记录提示
- 输出分项得分、权重、贡献值与逐项解释，可在管理端复算
- `suggestCpiInputs()` 从证据推导建议值（照片有无、描述关键词、附近同类报告数、开放天数），
  管理员可整组覆盖，覆盖原因写入 `priority_scores.reason`
- 优先级只用于排序，不代表官方危险等级、维修承诺或专业工程评估

### 5.3 统计（`src/lib/algorithms/analytics.ts`）

- 判重与无效记录不计入问题总数、类别分布与 CPI 均值
- 解决率 = 已处理 / （总数 − 无效 − 重复）
- 处理中位时长来自状态历史中的 `resolved` 事件
- 热点按 250 米网格聚合，标签含方位与距中心距离，密度层按 120 米网格

---

## 6. AI 分类 Adapter

`src/lib/ai/classify.ts` 只暴露 `classifyImage()`，业务代码不绑定任何供应商。

```bash
AI_PROVIDER=none                 # none | openai-compatible | mock
AI_BASE_URL=https://api.openai.com/v1
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
AI_CONFIDENCE_FLOOR=0.55
```

行为约定：
- 未配置或调用失败 → 返回 `available: false` 与明确原因，**不伪造模型输出**
- 置信度低于阈值 → 归类为 `uncertain`，理由中说明阈值与模型原始判断
- 输出严格 JSON（`category` / `confidence` / `reason`），服务端解析失败即降级
- 成功时返回 15 分钟有效的 HMAC 签名令牌，创建报告时回传，服务端验签后才落库
  —— 前端无法伪造「AI 原始输出」

演示数据的 AI 记录 `model_name = "seed-demo"`，界面标注「演示数据」，不会被误认为真实模型结果。

---

## 7. 安全与隐私

| 面向 | 措施 |
|---|---|
| 认证 | HMAC-SHA256 签名 Cookie，`timingSafeEqual` 比较，8 小时过期；登录不区分「账号不存在/密码错误」 |
| 授权 | 每个管理接口调用 `requireAdmin()`；`/admin/*` 布局二次校验；隐藏按钮不构成保护 |
| 输入校验 | Zod schema 统一入口；经纬度范围 + 颠倒检测；描述与说明长度限制 |
| 上传 | 只允许 JPEG/PNG/WebP；服务端读取文件头比对声明的 MIME；单文件 ≤ 6 MB；随机文件名 |
| 文件读取 | `/api/uploads/[...path]` 使用白名单正则 + 路径前缀校验，`../` 与绝对路径直接 404 |
| 限流 | 提交 12 次/分钟、识别 20 次/分钟、上传 30 次/分钟、登录 8 次/5 分钟（按 IP） |
| 位置隐私 | 公开坐标 = 网格吸附（约 90 米）+ 确定性抖动；精确坐标仅管理端；SQL 侧由触发器计算，前端无法覆盖 |
| 数据保留 | 删除报告需管理员二次确认并填写原因，级联删除图片/评分/历史，仅保留最小化删除留痕（不含照片与坐标） |
| 数据最小化 | 不收集姓名、电话、住址；详情页提示拍摄时避开人脸与门牌号；「我的报告」只用本机 localStorage |
| 响应头 | `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` |

数据层默认写入 `.data/`（已在 `.gitignore` 中排除），密钥只存在于 `.env.local`。

---

## 8. 测试与验收

```bash
npm run verify        # typecheck + lint + 94 个单元测试
node scripts/e2e.mjs  # 22 项端到端检查（需要先启动 dev server）
node scripts/qa.mjs   # 生成 qa/*.png 截图
```

单元测试覆盖：距离计算与隐私模糊（含确定性与偏移范围）、重复检测边界（距离/时间/类别/
自身/已关闭记录/排序）、CPI 公式与归一化、聚类建议、统计口径、Zod 校验规则、
上传文件头识别与路径穿越防护、AI 结果签名令牌（篡改/过期）、限流窗口、CSV 转义与公式注入防护。

端到端检查结果（`scripts/e2e.mjs`，22/22 通过）：

```
PASS  照片上传成功
PASS  AI 分类返回明确状态 :: unavailable
PASS  地图选点成功
PASS  提交成功并返回报告编号 :: CS-2026-0049
PASS  公开详情页可访问
PASS  我的报告本机记录
PASS  登录页表单渲染
PASS  管理员登录接口可用 :: status=200
PASS  错误密码被拒绝（401） :: status=401
PASS  登录后可进入后台
PASS  审核页加载
PASS  状态按钮可交互（hydration）
PASS  状态变更为已确认 :: confirmed
PASS  CPI 评分保存成功
PASS  未授权访问被拒绝（401） :: status=401
PASS  未登录访问后台被重定向
PASS  非法坐标被拒绝（422） :: status=422
PASS  上传图片可通过受控路由访问
PASS  CSV 导出可用（UTF-8 BOM + 表头 + 附件头） :: bom=true
PASS  删除报告后不可访问 :: delete=200 after=404
PASS  删除需要填写原因（400/404） :: status=422
PASS  图片路径穿越被拒绝 :: status=404
```

验收清单见 [`docs/验收清单.md`](docs/验收清单.md)。

## 8.1 文档

| 文档 | 内容 |
|---|---|
| [docs/技术报告.md](docs/技术报告.md) | 架构、数据一致性、算法依据、AI 不确定性、隐私与安全、决策清单 |
| [docs/实验报告.md](docs/实验报告.md) | 重复检测 P/R/F1 阈值扫描、CPI 权重敏感性（由 `npm run evaluate` 生成） |
| [docs/验收清单.md](docs/验收清单.md) | 计划书第 12 章逐条对照与验证方式 |
| [docs/schema.sql](docs/schema.sql) | PostgreSQL + PostGIS + RLS + 视图 + RPC 完整迁移 |
| [public/seed/CREDITS.md](public/seed/CREDITS.md) | 演示图片来源与授权 |

---

## 9. 部署

**部署到 Vercel（只读演示，5 分钟）**

Vercel 的文件系统不可写，本项目对此做了降级处理：数据目录写不进去时自动切换为
「内存演示数据」——首页、地图、报告详情、统计页面全部可用，提交与审核会提示只读并关闭入口。

1. 把仓库导入 Vercel，框架自动识别为 Next.js；
2. 环境变量填 `AUTH_SECRET`（随便一串 32 位随机字符）、`ADMIN_EMAIL`、`ADMIN_PASSWORD`；
3. Deploy 之后即可分享链接。要启用完整写入能力，再按下面的 Supabase 步骤接入数据库。

**单机 / 演示**

```bash
npm run build
AUTH_SECRET=<随机字符串> ADMIN_PASSWORD=<强密码> npm start
```

**切换到 Supabase（PostgreSQL + PostGIS + RLS）**

数据层已经做成两套实现，用 `DATA_BACKEND` 切换，页面与算法代码零改动：

```
src/lib/db/contract.ts        两套实现共同遵守的 DataRepository 接口
src/lib/db/repo.ts            本地 JSON 实现（默认）
src/lib/db/supabase/gateway.ts  极薄访问层（select/insert/upsert/update/rpc）
src/lib/db/supabase/repo.ts     Supabase 实现
src/lib/db/backend.ts          按 DATA_BACKEND 分发；对两套实现做编译期契约检查
```

步骤：

1. 在 Supabase 新建项目，执行 [docs/schema.sql](docs/schema.sql)
   （表、PostGIS 索引、RLS、Storage 桶、视图、服务端 RPC 全部包含）
2. 设置环境变量：
   ```bash
   DATA_BACKEND=supabase
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=...   # 仅服务端，禁止 NEXT_PUBLIC_ 前缀
   ```
3. 重启应用。未配置时 `DATA_BACKEND=local`，行为与现在完全一致。

服务端用 service role 连接会绕过 RLS，因此**可见性规则（未审核不公开、精确坐标不下发）
在仓储层显式实现**，RLS 作为第二道防线，防住「把 anon key 暴露到浏览器」这类误用。

> ⚠️ Supabase 实现通过 Gateway 契约测试（13 项，见 `src/lib/db/supabase/repo.test.ts`），
> 但尚未在真实 Supabase 项目上联调；图片上传目前仍写入本地磁盘，接入 Supabase Storage
> 需要替换 `src/lib/storage.ts` 的实现。这两点写在「已知限制」里，不假装已完成。

**地图底图**

| `MAP_TILE_PROVIDER` | 说明 | 备注 |
|---|---|---|
| `osm-de`（默认） | FOSSGIS 提供的 OSM 瓦片 | WGS84 对齐，本地实测可用；单瓦片约 1.5s，浏览器会缓存 |
| `osm` | OpenStreetMap 官方瓦片 | 大陆网络下经常超时，且有限流 |
| `osmfr` | OSM France | 可用但更慢 |
| `esri` / `esri-imagery` | Esri 街道图 / 卫星图 | 无锡 z≥15 街道图返回占位瓦片；卫星图可用 |
| `amap` | 高德瓦片 | **GCJ-02 坐标系**，与 WGS84 数据偏移数百米，仅限本地观感演示 |
| `custom` | 自建 / 商用瓦片 | 配合 `MAP_TILE_URL`、`MAP_TILE_ATTRIBUTION` |

公开部署前必须按所选服务商的政策确认授权、缓存与流量限制，推荐自建或购买瓦片服务。
底图加载失败时地图会显示「底图瓦片加载受限」提示，点位、筛选与交互不受影响。

---

## 10. 已知限制

1. **本地后端是单写者 JSON 文件**：多实例并发写会互相覆盖，正式部署请切到 Supabase。
2. **Supabase 实现未经真实项目联调**：契约测试覆盖调用与映射，但 SQL、RLS 与 PostgREST
   行为需要在真实项目验证；图片存储尚未接入 Supabase Storage。
3. **没有居民账号体系**：报告为匿名提交，报告编号为顺序编号，知道编号即可查看该报告
   （未审核报告只显示模糊坐标）。
4. **AI 未配置时为降级模式**：这是有意的设计，用于演示降级路径；开启需配置视觉模型。
5. **地图瓦片为公共演示服务**：不适合生产流量；聚合与密度为自研实现，未做百万级性能优化。
6. **演示图片来自 Wikimedia Commons**：都是海外街景，与试点城市无关，仅作占位；
   公开部署前请复核授权与署名，见 `public/seed/CREDITS.md`。

---

## 11. 与项目计划书的对应

| 计划书阶段 | 状态 |
|---|---|
| 1 项目骨架 | ✅ Next.js + TS + Tailwind，设计令牌与组件库 |
| 2 mock 地图 | ✅ Leaflet 地图、聚合、弹层、筛选、手动选点 |
| 3 报告表单 | ✅ 照片上传、定位、类别、描述、提交反馈 |
| 4 数据库与权限 | ✅ 本地存储 + `schema.sql`（PostGIS / RLS / Storage 策略） |
| 5 地图接真实数据 | ✅ `/api/reports` 按视野 bbox + 筛选查询，列表与地图共享状态 |
| 6 AI Adapter | ✅ 可替换供应商、结构化 JSON、不可用降级、结果签名 |
| 7 重复检测与 CPI | ✅ 纯函数模块 + 单元测试 + 管理员可覆盖 |
| 8 管理后台 | ✅ 仪表盘、审核列表、审核台、分析页 |
| 9 测试与部署 | ✅ typecheck / lint / 单测 / E2E / 截图；README 与部署说明 |

---

## 12. 版本记录

**v1.2（2026-12）**
- 数据层抽象：`DataRepository` 契约 + 本地 JSON / Supabase 两套实现，`DATA_BACKEND` 切换
- 新增 Supabase 仓储实现（13 项 Gateway 契约测试）与 `docs/schema.sql` 的视图 / RPC / 删除留痕表
- 底图可配置（`MAP_TILE_PROVIDER`），默认改用 WGS84 对齐且本地可用的 OSM 瓦片；瓦片失败时降级提示
- 试点数据迁移到**无锡市梁溪区**（崇安寺 / 火车站 / 南长街 / 太湖广场 / 蠡湖）
- 新增算法评估脚本 `npm run evaluate`，产出 [docs/实验报告.md](docs/实验报告.md)；
  据实验结果把重复检测默认阈值从 45 米/14 天收紧到 30 米/7 天、匹配度下限 0.55（F1 0.635 → 0.838）
- 距离衰减改为平方曲线；CSV 导出集中到 `src/lib/csv.ts` 并补公式注入防护
- 新增 [docs/技术报告.md](docs/技术报告.md)；单元测试 74 → 94

**v1.1（2026-12）**
- 新增「我的报告」：本机 localStorage 记录编号，无需注册即可跟踪状态
- 新增 CSV 导出（沿用筛选条件、UTF-8 BOM、附件头）
- 新增报告删除：二次确认 + 必填原因 + 级联清理 + 最小化删除留痕
- 报告照片支持点击放大（键盘 ←/→/Esc）
- 修复相对时间的 hydration mismatch（改用 `RelativeTime` 客户端组件）
- 修复 Recharts 在首屏测量为 0 时图表塌陷（先测宽再显式渲染）
- 增加 public/admin 错误边界；单元测试 57 → 74，E2E 14 → 22

**v1.0（2026-12）**
- 完成首版闭环：上报 → 地图 → 审核 → 分析
- 46 条演示数据、41 张授权演示图片、7 张业务表
- 57 个单元测试、14 项端到端检查全部通过
- 待办：Supabase 适配器实装、居民账号、图片 embedding 相似度、瓦片自建

---

## 13. 许可

代码以 [MIT](LICENSE) 许可发布，可自由用于学习、二次开发与部署。
演示图片来自 Wikimedia Commons，各自授权与署名见 [public/seed/CREDITS.md](public/seed/CREDITS.md)。






