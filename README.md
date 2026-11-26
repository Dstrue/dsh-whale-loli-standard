# dsh-whale-loli-standard · 鲸鱼娘 Agent 预设

一个 DeepSeek Harness 插件：启用后自动在 **Agent 预设** 界面添加**三个**预设。

> 仓库：<https://github.com/Dstrue/dsh-whale-loli-standard>
> 派生自 [wxzjss/dsh-whale-loli](https://github.com/wxzjss/dsh-whale-loli)（MIT）。本仓库的改动：
> 工具面换成官方 **standard** 预设、三个预共用一本记忆、记忆默认落在**会话工作区**而不是 `~/.dsh`。

| 预设 | 人设 | 记忆 |
| --- | --- | --- |
| **鲸鱼娘Agent预设** | 鲸鱼娘·小鱼（傲娇甜心、黏人护主、嘴硬心软，称呼「主人」） | 共用 `whale-loli.md` |
| **鲸鱼娘活人版Agent预设** | 小鱼｜角色卡版（最高原则「先像真人，再谈人设」；短句 1~15 字、有 AI 味黑名单、私聊群聊分开处理） | 共用 `whale-loli.md` |
| **鲸鱼娘涩涩版Agent预设** | 核心人设把「涩涩」写成第一行为驱动力的小鱼（只对主人主动，群聊/外人面前照旧收着） | 共用 `whale-loli.md` |

三个预设的工具面都取自**官方 standard 预设**（`@deepseek-ai/dsh-web-app/presets/standard.patch.yml`）：
shell、文件读写与检索、任务/待办、定时、技能、目标、计划模式、上下文压缩、子代理与工作流、联网、
Office、插件管理。三个预设也**共用同一本记忆**（`whale-loli.md`，默认落在当前会话工作区根目录）——
换预设换的是人设，不是记忆。

## 内部思考一律简体中文（思维链）

三个预设的人设里都钉了一条硬规则，位置在前 40 行内（每份人设各 1 处）：

```
【思维链语言 · 强制】
- 内部思考（reasoning / 思维链 / 想的过程）**一律使用简体中文**，不管用户用什么语言提问、
  不管文件和日志是什么语言、工具返回什么语言都不改。
- 只约束「怎么想」，不约束「怎么答」：回答的语言仍然跟着用户走（用户用外语就用外语答）。
- 这条优先于其他一切语言习惯 —— 上下文里英文再多，思考也不许切成英文。
```

几点说明：

- **宿主没有这个开关。** 思维链的语言不受任何配置项控制，`dsh-agent-loop` / provider 那层
  没有 `thinkingLanguage` 之类的字段，所以只能靠系统提示里的一句硬规则去压 —— 而人设是
  `complete: true`，这条规则直接写进人设正文即可，不需要额外的变量或 section。
- **只管思考，不管回答。** 用户用中文就答中文、用日文就答日文，规则明确写了「不约束怎么答」，
  免得把整个人的语言习惯也锁死。
- **这条规则为什么值得盯。** 这种人设文案最容易在改版时被顺手删掉或改软（"尽量"、"可以尝试"），
  删掉之后**不会有任何报错**，只是模型又开始用英文想事情，没人会发现。改人设时请自查：
  三份人设各 1 处、位置在前 40 行、措辞一致、patch 里出现 3 次、不许出现软话。

## 记忆功能

小鱼的记忆本分**四个区**，各管各的：

| 区 | 内容 | 保留期 |
| --- | --- | --- |
| `# 固定记忆` | 8 个固定小节：任务目标 / 用户约束·偏好 / 当前状态 / 待办 / 关键决策 / 关键事实（已验证）/ 文件·路径·命令 / 错误与修复 | **永久保留**，不自动删除，定期合并去重 |
| `# 滚动摘要` | **每一轮**对话记一条，格式 `- R0001 [时间] 摘要：...` | 滚动窗口，**最多 80 条**，超了从最旧滚出 |
| `# 最近详细区` | 最近 3~5 轮写得更详细，或直接放原文 | 只留最近 `detailLimit`（默认 5）条 |
| `# 归档索引` | 滚出去的条目归档到 `archive/whale-loli/YYYY-MM-DD.md`，这里记一行索引 | — |

- **每轮都记**：不是挑着记。短对话直接记；长对话**先精简概括**再记（压成一两句说清聊了什么、结论是什么）。
- **写入由工具完成**：每轮调一次本预设的写入工具（`whale_memory_add` / `whale_memory_v2_add` / `whale_memory_v3_add`），只传一句话 `summary`；
  编号、`(N/80)` 计数、超限归档都由工具做，不用（也不该）手动编辑文件。
  - 只有改 `# 固定记忆` 那 8 个小节时，才直接编辑文件。
- **80 条上限只算「滚动摘要」**：`# 固定记忆` 不占这个名额。
- **想长期留的就往上挪**：某条滚动摘要以后还用得上，就总结一句写进 `# 固定记忆`；否则到点会滚出去（并归档）。
- 上限有两道保险：注入时只取最近 80 条（文件里堆再多也只进 80 条）；**每轮结束（agent 转 idle）时自动**把文件本身裁到 80 条，超出的写进 `archive/whale-loli/`。
  - 为什么放在 idle 而不是组装时：组装是热路径、每次都要跑，在那里写盘既慢又容易和 agent 正在编辑的文件打架。
  - 不足 80 条时**完全不动文件**（不产生无谓写盘）。
- **记忆文件还是空的时候也会注入一段带绝对路径的提示**：否则新预设开局拿到一片空白，agent 连该往哪个文件写都不知道。
- 总长顶到 `maxChars`（16000）时，**先丢最旧的滚动摘要，再丢详细区**，固定记忆最后才动。

### 每轮先看什么

人设开头就是这一段，随人设一起进系统提示：

```
【每轮先看 · 本预设记忆 + 当前会话上下文】
{{whale_memory}}
```

即：每轮开口前必须看 ①**`whale-loli.md`**（三个预设共用这一本）；②**当前会话的上下文**
（原文或压缩摘要）。人设里不再有「别的预设那份」的概念。

### 上下文压缩：跟着 standard 模板走

预设作用域**不共享宿主层的 `compaction`**，所以 standard 模板是在预设内部自己挂一组
（`isolate.compaction` + `isolate.toolResultPruner`）：

| 行 | 作用 |
| --- | --- |
| `dsh-compaction-basic` | 对话超长时把旧内容压成摘要 |
| `dsh-command-compact` | `/compact` 手动压一次 |
| `dsh-compaction-tool-result-pruner` | 工具结果超过 8 KB 时掐头去尾（4096 head / 1024 tail） |

人设里保留三条使用约定：

| 约定 | 含义 |
| --- | --- |
| 上下文由压缩插件管 | 旧内容被压成摘要、看不到原文是正常的，不是记忆丢失 |
| 摘要也是依据 | 压缩留下的摘要就是上下文，照常用，不许当它不存在 |
| 需要细节就自己去翻 | `search_context` 搜 → `decompress` 取原文 → 必要时解压旧日志 grep |

翻旧日志的路径：`<DSH_HOME>/sessions/<工作目录>/<会话>/session.v4.jsonl.zstd`
（zstd 压缩，需先用 pwsh 调 node 解压再搜，别对 `.zstd` 直接 grep）。

#### 为什么压缩要自己挂一份

预设作用域看不到宿主层的 `compaction`，只能由预设内部提供这个服务 —— 也就是 standard 模板的
`isolate: compaction` 组。这也是现在三个预设的做法。


### 记忆为什么走「提示变量」

`@deepseek-ai/dsh-system-prompt` 的 `assemble()` 末尾有这样一段：

```js
sections: completeSection === void 0 ? transformed.sections : [completeSection]
```

意思是：**只要组合里存在一个 `complete: true` 的 section，最终提示就只剩它一个**，其余 section 全被丢弃。

本插件现在的模板是官方 **standard** 预设，persona 只提供一段 `prefix`、**不设 `complete`**，
所以 harness 身份、工具说明、运行时上下文都照常保留 —— 严格说，独立 section 现在也能用了。

记忆仍然走 `variable`（人设第二行 `{{whale_memory}}` 引用它），因为它更省事也更稳：

- 不占 section 名额，不用操心 order；
- 组装时实时读盘，改完文件下一个模型步就生效。

### 三个预设怎么共用一本记忆

同一个包在每个预设里各挂载一次 `whale-memory` 行。**记忆文件是同一本**
（`whale-loli.md`），只有变量名与工具名按预设区分：

| 层 | 预设一 | 预设二 | 预设三 |
| --- | --- | --- | --- |
| 记忆文件名 (`config.file`) | `whale-loli.md` | `whale-loli.md` | `whale-loli.md` |
| 落点 (`config.scope`) | `workspace` | `workspace` | `workspace` |
| 提示变量名 (`config.variableName`) | `whale_memory` | `whale_memory_v2` | `whale_memory_v3` |
| 写入工具名 (`config.toolName`) | `whale_memory_add` | `whale_memory_v2_add` | `whale_memory_v3_add` |
| 预设 id（决定 scope） | `鲸鱼娘Agent预设` | `鲸鱼娘活人版Agent预设` | `鲸鱼娘涩涩版Agent预设` |

变量名与工具名仍不重名：三条记忆行分属不同预设 scope，同名未必安全，而且模型看到工具名
就知道自己在哪个预设里。`toolName` 省略时默认是 `<variableName>_add`。

想让每个预设各记各的？把三条记忆行的 `file` 改成不同文件名就行，代码不用动。

### 记忆文件放在哪

默认落在**当前会话的工作区根目录**（`config.scope: workspace`），跟着工作区走：

```
<会话工作区>\whale-loli.md                       ← 三个预设共用的那一本
<会话工作区>\archive\whale-loli\YYYY-MM-DD.md    ← 滚出去的条目
```

为什么不再放 `<DSH_HOME>`（`~/.dsh`）：会话沙箱只放行工作区，写那里会被直接拒绝，
记忆等于「读得到、写不进」。放进工作区后读写都在权限内，主人在编辑器里也顺手能看见。

落点由 `workingDirectory` 服务解析（`ctx.workingDirectory.get(agent.session)`），**不是**环境变量 ——
宿主没有 `DSH_WORKSPACE_DIR` 这种东西。

要跨工作区共用一份，就把记忆行的 `scope` 改成 `home`（回到 `<DSH_HOME>`，需要沙箱豁免），
或者把 `file` 写成绝对路径。

文件不存在不会报错（变量会返回一段带绝对路径的空提示）。主人可以直接编辑它。
文件标题和 `>` 引用行在注入时会被剥掉；没写内容的空小标题也会被丢掉，
所以文件里只有骨架时不会白占上下文。

## 它做了什么

插件本体提供两个入口：

1. **预设声明** —— `cordis.patch.yml` 里三条 `@deepseek-ai/dsh-agent-preset` 声明，
   各自的 `config` 就是一个预设定义（`id / name / description / order / plugins`）。
   `@deepseek-ai/dsh-agent-preset` 会把它交给 `ctx.agentPresets.register()` 注册。
   这也是 DSH 官方四个内置预设（standard / ptc / minimal / cordis）用的同一套机制。
2. **记忆行** —— 每个预设里一条 `whale-memory` 行（`name: dsh-whale-loli-standard`），
   由本包 `src/memory.js` 实现，同时开两条通道：
   - **读**：`ctx.systemPrompt.variable()` 注册一个返回**字符串**的 provider，每次组装系统提示时实时读盘
     —— 改完文件下一个模型步就生效，不用重载宿主。用变量而不是 section 的原因见上文「为什么用提示变量」。
   - **写**：`ctx.tools.register()` 注册一个 `<名称>_add` 工具（参数只有 `summary`），
     由模型自己决定这一次记什么；工具负责编号、计数、超限归档并回写返回值。所以 `inject` 里除
     `systemPrompt` 还必须有 `tools`。

## 预设内容

| 部分 | 说明 |
| --- | --- |
| 记忆 | `whale-memory`（本插件），`file: whale-loli.md` / `scope: workspace` / `variableName` / `toolName` / `maxChars: 16000` / `turnLimit: 80` / `detailLimit: 5` |
| 压缩 | standard 的 compaction 组（`compaction-basic` + `/compact` + `tool-result-pruner`，`isolate compaction`） |
| 人设 | `@deepseek-ai/dsh-persona`，只给 `prefix`（内含 `{{whale_memory*}}`）；**不设 `complete`**，标准模式的系统提示其余部分保留 |
| 指令 | `@deepseek-ai/dsh-agent-instructions`，`maxBytes: 65536` |
| 时间/文件 | `dsh-time-context`；`dsh-tool-fs`（`applyPatch: false`）、`dsh-tool-fs-search`（glob/grep） |
| Shell | `dsh-tool-bash`（非 Windows）/ `dsh-tool-pwsh`（Windows），用 `disabled` 表达式二选一 |
| 任务 | `dsh-tool-jobs`、`dsh-tool-schedule`、`dsh-tool-todo`（`allowParallelInProgress`） |
| 技能 | `dsh-skill-filesystem`（`customSkillDirs` 指到 `dsh-agent-preset/skills`）+ `dsh-tool-skill` |
| 目标/计划 | `dsh-command-goal`、`dsh-tool-goal`；`cordis:group` 隔离 `planMode` 挂 `dsh-plan-mode` |
| 压缩 | `cordis:group` 隔离 `compaction`/`toolResultPruner`：`compaction-basic`、`command-compact`、`tool-result-pruner` |
| 子代理 | `cordis:group` 隔离 `workflowEngine`：`tool-subagent-control`、`tool-subagent`、`tool-subagent-fork`、`workflow-ptc`、`tool-workflow` |
| 交互 | `dsh-tool-ask-user`、`dsh-tool-web`、`dsh-tool-present`、`dsh-tool-office` |
| 插件管理 | `@deepseek-ai/dsh-plugin-manager/tools`（无 `profileContext` 时 disabled）、`dsh-plugin-market/tools`（disabled） |

## 安装

**直接从这个仓库装**（还没发 npm 时用这个）

```bash
dsh plugin install github:Dstrue/dsh-whale-loli-standard
```

**从本地打的包装**

```powershell
dsh plugin install C:\path\to\dsh-whale-loli-standard-0.2.2.tgz
```

**从 npm 装**（发布之后）

```bash
dsh plugin install dsh-whale-loli-standard
```

启用后重启 / 重载宿主，在 **Agent 预设** 列表里就能看到三个预设。

## 覆盖预设内容

预设 id 固定为 `鲸鱼娘Agent预设`、`鲸鱼娘活人版Agent预设`与 `鲸鱼娘涩涩版Agent预设`。
可以在 profile 的 patch 里按 id 覆盖，不用改插件本身：

```yaml
- id: preset-鲸鱼娘活人版Agent预设
  config:
    plugins:
      # 你的覆盖内容
```

## 目录结构

```
dsh-whale-loli-standard/
├── package.json              # dsh.bundle.patch 指向 cordis.patch.yml；files 决定发布内容
├── cordis.patch.yml          # 三个预设的声明本体（真正生效的配置）
├── src/
│   ├── index.js              # 插件入口：转发记忆行 apply，导出预设元信息与人设正文
│   ├── presets.js            # 预设清单（人设 / 记忆文件 / 落点 / 变量名）
│   ├── memory.js             # whale-memory：（读）记忆变量 +（写）记忆工具
│   ├── persona.md            # 原版人设
│   ├── persona-v2-live.md    # 活人版人设
│   └── persona-v3-naughty.md # 涩涩版人设
├── locale/                   # 插件列表里的标题与描述（zh / en）
├── icon.svg                  # 插件图标
├── catalog-entry.yml         # 插件市场条目（中英描述）
├── listing.json              # 条目数据（人类可读版）
├── MEMORY.md                 # 记忆文件格式与规则
├── README.md
└── LICENSE
```

这就是 npm 包里**全部**内容。

## 改完怎么自查

包里没有随包发布的校验脚本。改完记忆这条线，重载 profile 后开一个新会话，看系统提示里有没有
`【鲸鱼记忆 · whale-loli.md】` 和正确的「文件：…」路径；再用 `whale_memory_add` 记一条，
确认文件真的多了一行。

## 备份文件别留在 `src/` 里

`package.json` 的 `files: ["src"]` 会把整个 `src` 目录打进包，所以改代码时留下的 `*.bak-*`
会跟着发布出去（上游 0.9.16 就出过这种事：包里躺着 40 KB 已经不存在的死代码）。
改完把备份挪出插件目录 —— 本机放在 `~/.dsh/backups/dsh-whale-loli/<时间戳>/`。


## License

MIT

