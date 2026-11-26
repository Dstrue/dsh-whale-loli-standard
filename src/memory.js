/**
 * whale-memory —— 鲸鱼娘预设的长期记忆行。
 *
 * 一条记忆行只做两件事：
 *
 *   读：注册提示变量（默认 `whale_memory`），provider 每次组装都重新读盘。
 *       三个预设的 persona 都是 `complete: true`，宿主的 assemble() 最后会把
 *       其它 section 全丢掉、只留那一段，而变量仍会被插值 —— 所以记忆只能走
 *       变量通道，人设 prefix 里写 {{whale_memory}} 引用它。
 *
 *   写：注册一个写入工具（默认 `<variableName>_add`），由 agent 每轮自己追加
 *       一条滚动摘要。变量只是「读」，没有工具 agent 就没有笔。
 *
 * ── 记忆文件格式（区标题独占一行，内容写在标题的下一行）──────────────
 *
 *     # 固定记忆            8 个固定小节，永不自动删除，只靠人合并去重
 *     # 滚动摘要            每轮一条 `- R0001 [时间] 摘要：…`，上限 turnLimit 条，FIFO
 *     # 最近详细区          最近 detailLimit 条（比滚动区更详细，或原文）
 *     # 归档索引            滚出去的条目落在 archive/<stem>/YYYY-MM-DD.md，这里记一行
 *
 * ── 落点（config.scope）────────────────────────────────────────────
 *
 *   `workspace`（默认）落在**当前会话的工作目录**，跟着工作区走。选它是因为
 *   会话沙箱只放行工作区：写 `<DSH_HOME>`（~/.dsh）会被直接拒绝，记忆等于只能读不能写。
 *
 *   `home` 落在 `<DSH_HOME>`，跨工作区共用一份（老行为，需要沙箱豁免）。
 *
 * 落点由 `workingDirectory` 服务解析，不是环境变量 —— 宿主没有 DSH_WORKSPACE_DIR。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

/** Cordis 插件名（loader 诊断用）。 */
export const name = 'whale-memory';

/** 硬依赖：提示注册表负责读，工具注册表负责写。少任何一个，记忆都只是半条线。 */
export const inject = ['systemPrompt', 'tools'];

/** 默认记忆文件名。相对路径按落点模式解析，绝对路径原样使用。 */
export const DEFAULT_MEMORY_FILE = 'whale-loli.md';

/** 默认提示变量名。必须匹配 [a-z][a-z0-9_]*。 */
export const DEFAULT_VARIABLE = 'whale_memory';

/** 注入正文的字符上限；超了先丢旧摘要，再丢详细区，最后才截固定记忆。 */
export const MEMORY_MAX_CHARS = 16000;

/** 滚动摘要条数上限。固定记忆不占这个名额。 */
export const DEFAULT_TURN_LIMIT = 80;

/** 最近详细区保留条数。 */
export const DEFAULT_DETAIL_LIMIT = 5;

/** 固定记忆区标题。 */
export const ZONE_FIXED = '# 固定记忆';

/** 滚动摘要区标题。 */
export const ZONE_ROLL = '# 滚动摘要';

/** 最近详细区标题。 */
export const ZONE_DETAIL = '# 最近详细区';

/** 归档索引区标题。 */
export const ZONE_ARCHIVE = '# 归档索引';

/** 固定记忆区的小节（顺序即文件里的顺序）。 */
export const FIXED_SECTIONS = [
  '## 任务目标',
  '## 用户约束/偏好',
  '## 当前状态',
  '## 待办',
  '## 关键决策',
  '## 关键事实（已验证）',
  '## 文件/路径/命令',
  '## 错误与修复',
];

/** DSH 家目录：DSH_HOME 优先，否则 ~/.dsh。只给 `home` 落点和兜底用。 */
export function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh');
}

/**
 * 记忆落点模式。
 * @see 文件头「落点」一节
 */
export const DEFAULT_SCOPE = 'workspace';

/** 只认 `home`，其余一律按默认的 workspace 处理。 */
function normalizeScope(scope) {
  return scope === 'home' ? 'home' : DEFAULT_SCOPE;
}

/** 取数字配置，非数字就用默认值。 */
function num(value, fallback) {
  return typeof value === 'number' ? value : fallback;
}

/** 当前会话工作目录的取值函数，由 {@link apply} 挂载时注入；读和写共用同一个。 */
let scopeResolver;

/**
 * 落点根目录。
 * @param scope - 已规范化的落点模式
 */
function scopeRoot(scope) {
  if (scope === 'home') return dshHome();
  if (typeof scopeResolver === 'function') {
    try {
      const dir = scopeResolver();
      if (typeof dir === 'string' && dir !== '') return dir;
    } catch {
      // 取不到就退回 DSH_HOME
    }
  }
  // 兜底不用 process.cwd()：桌面版的 cwd 是安装目录，写进去等于往 app 里丢垃圾。
  return dshHome();
}

/**
 * 注入「当前会话工作目录」的取值函数。
 * @param fn 返回绝对目录；返回空值则由 {@link scopeRoot} 兜底。
 */
export function setScopeResolver(fn) {
  scopeResolver = fn;
}

/** 记忆文件绝对路径。绝对路径原样返回，相对路径挂到落点根下。 */
export function memoryPath(file = DEFAULT_MEMORY_FILE, scope = DEFAULT_SCOPE) {
  const name = file || DEFAULT_MEMORY_FILE;
  if (/^[a-zA-Z]:[\\/]/.test(name) || name.startsWith('/') || name.startsWith('\\')) return name;
  return join(scopeRoot(normalizeScope(scope)), name);
}

/** 记忆文件去扩展名的名字，用作归档子目录名。 */
export function memoryStem(file = DEFAULT_MEMORY_FILE, scope = DEFAULT_SCOPE) {
  return basename(memoryPath(file, scope)).replace(/\.[^.]+$/, '');
}

/** 归档目录：`<落点根>/archive/<stem>/`。 */
export function archiveDir(file = DEFAULT_MEMORY_FILE, scope = DEFAULT_SCOPE) {
  return join(scopeRoot(normalizeScope(scope)), 'archive', memoryStem(file, scope));
}

/** 新建记忆文件用的骨架（只有区标题，没有内容）。 */
export function memoryTemplate(file = DEFAULT_MEMORY_FILE, turnLimit = DEFAULT_TURN_LIMIT) {
  return `# 鲸鱼娘记忆 · ${file}

> 小鱼的长期记忆本。每次开口前先看这里；只追加有用的事实，别把寒暄塞进来。

${ZONE_FIXED}（不自动删除，定期合并去重）

${FIXED_SECTIONS.join('\n\n')}

${ZONE_ROLL}（最多${turnLimit}条，FIFO）

${ZONE_DETAIL}（最近 ${DEFAULT_DETAIL_LIMIT} 轮保留更详细摘要或原文）

${ZONE_ARCHIVE}

`;
}

/** 丢掉「标题下面什么都没写」的小节（骨架里预置的空标题不该占位）。 */
function keepPopulatedHeads(lines) {
  const out = [];
  let head = null;
  let body = [];
  const flush = () => {
    if (head !== null && body.length > 0) {
      if (out.length > 0) out.push('');
      out.push(head, ...body);
    }
    head = null;
    body = [];
  };
  for (const line of lines) {
    if (/^#{2,6}\s+\S/.test(line.trim())) {
      flush();
      head = line;
      continue;
    }
    if (head === null) out.push(line);
    else body.push(line);
  }
  flush();
  return out;
}

/**
 * 解析一条滚动摘要行。
 * @returns `{ id, num, text }`；不是 `- R####` 开头的行返回 null。
 */
function parseRollLine(line) {
  const m = /^-\s*(R\d+)\s*(.*)$/.exec(line.trim());
  if (!m) return null;
  return { id: m[1], num: Number(m[1].slice(1)), text: line.trim() };
}

/** 一级标题属于哪个区；不属于任何区的返回 null（例如文件标题）。 */
function zoneOfTitle(title) {
  if (title.startsWith('固定记忆')) return 'fixed';
  if (title.startsWith('滚动摘要')) return 'roll';
  if (title.startsWith('最近详细区')) return 'detail';
  if (title.startsWith('归档索引')) return 'archive';
  return null;
}

/**
 * 解析记忆文件。
 *
 * 兼容旧格式：一个分区标题都没有时，整篇按固定记忆处理，内容一条不丢。
 *
 * @returns `{ fixed, roll, detail, archive }`，其中 roll 是 `{id,num,text}[]`。
 */
export function parseMemory(raw) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n');
  const zones = { fixed: [], roll: [], detail: [], archive: [] };
  let zone = null;
  let sawZone = false;

  for (const line of text.split('\n')) {
    const h1 = /^#\s+(.+?)\s*$/.exec(line);
    if (h1) {
      const found = zoneOfTitle(h1[1]);
      if (found) {
        zone = found;
        sawZone = true;
      } else {
        zone = null;
      }
      continue;
    }
    if (zone === null) continue;
    if (zone === 'fixed') {
      zones.fixed.push(line.replace(/\s+$/, ''));
    } else if (zone === 'roll') {
      const entry = parseRollLine(line);
      if (entry) zones.roll.push(entry);
    } else if (zone === 'detail') {
      const trimmed = line.trim();
      if (trimmed !== '' && !trimmed.startsWith('>')) zones.detail.push(line.replace(/\s+$/, ''));
    } else if (zone === 'archive') {
      if (/^-\s+\S/.test(line.trim())) zones.archive.push(line.trim());
    }
  }

  /** 正文行：非空、不是 `>` 引用行。 */
  const isBodyLine = (line) => {
    const trimmed = line.trim();
    return trimmed !== '' && !trimmed.startsWith('>');
  };

  if (!sawZone) {
    // 旧格式：只丢掉文件标题（# 开头但非 ##）与引用行
    const legacy = keepPopulatedHeads(
      text
        .split('\n')
        .map((line) => line.replace(/\s+$/, ''))
        .filter((line) => isBodyLine(line) && !(/^#\s+/.test(line.trim()) && !/^##/.test(line.trim()))),
    )
      .join('\n')
      .trim();
    return { fixed: legacy, roll: [], detail: [], archive: [] };
  }

  return {
    fixed: keepPopulatedHeads(zones.fixed.filter(isBodyLine)).join('\n').trim(),
    roll: zones.roll,
    detail: keepPopulatedHeads(zones.detail.filter((line) => line.trim() !== '')).join('\n').trim(),
    archive: zones.archive,
  };
}

/**
 * 渲染整份记忆文件（写盘用）。
 * @param options.fixed/roll/detail/archive - 各区内容
 * @returns 文件全文
 */
export function renderMemory(file = DEFAULT_MEMORY_FILE, options = {}) {
  const {
    fixed = '',
    roll = [],
    detail = '',
    archive = [],
    turnLimit = DEFAULT_TURN_LIMIT,
    detailLimit = DEFAULT_DETAIL_LIMIT,
  } = options;

  const rollLines = roll.slice(-turnLimit).map((entry) => entry.text);
  const detailLines = String(detail ?? '')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .slice(-detailLimit);

  return [
    `# 鲸鱼娘记忆 · ${file}`,
    '',
    '> 小鱼的长期记忆本。每次开口前先看这里；只追加有用的事实，别把寒暄塞进来。',
    '',
    `${ZONE_FIXED}（不自动删除，定期合并去重）`,
    '',
    fixed.trim(),
    '',
    `${ZONE_ROLL}（最多${turnLimit}条，FIFO）`,
    '',
    rollLines.join('\n'),
    '',
    `${ZONE_DETAIL}（最近 ${detailLimit} 轮保留更详细摘要或原文）`,
    '',
    detailLines.join('\n'),
    '',
    ZONE_ARCHIVE,
    '',
    archive.join('\n'),
    '',
  ].join('\n');
}

/**
 * 组装要注入提示的正文（不含横幅，也不写盘）。
 *
 * 超长时按这个顺序丢：最旧的滚动摘要 → 详细区 → 归档索引 → 截固定记忆。
 *
 * @returns `{ text, totalRoll }`；文件不存在或一个字的真内容都没有时 text 为空串。
 */
export function composeMemory(file = DEFAULT_MEMORY_FILE, options = {}) {
  const scope = normalizeScope(options.scope);
  const maxChars = num(options.maxChars, MEMORY_MAX_CHARS);
  const turnLimit = num(options.turnLimit, DEFAULT_TURN_LIMIT);
  const detailLimit = num(options.detailLimit, DEFAULT_DETAIL_LIMIT);

  let raw;
  try {
    raw = readFileSync(memoryPath(file, scope), 'utf8');
  } catch {
    return { text: '', totalRoll: 0 };
  }

  const { fixed, roll, detail, archive } = parseMemory(raw);
  const detailLines = String(detail ?? '')
    .split('\n')
    .filter((line) => line.trim() !== '');

  // 骨架不算内容：没真东西就整个不注入，别白占提示位
  if (fixed === '' && roll.length === 0 && detailLines.length === 0 && archive.length === 0) {
    return { text: '', totalRoll: 0 };
  }

  const totalRoll = roll.length;
  let keptRoll = roll.slice(-turnLimit);
  let keptDetail = detailLines.slice(-detailLimit);
  let keptFixed = fixed;
  let keptArchive = archive;

  const build = () =>
    [
      `${ZONE_FIXED}（不自动删除）`,
      '',
      keptFixed || '（还没记下固定事实）',
      '',
      `${ZONE_ROLL}（${keptRoll.length}/${turnLimit} 条${totalRoll > turnLimit ? ` · 共 ${totalRoll} 条，更早的已滚出` : ''}）`,
      '',
      keptRoll.map((entry) => entry.text).join('\n'),
      '',
      `${ZONE_DETAIL}（最近 ${keptDetail.length} 轮）`,
      '',
      keptDetail.join('\n'),
      '',
      ZONE_ARCHIVE,
      '',
      keptArchive.join('\n'),
    ]
      .join('\n')
      .trim();

  let text = build();
  while (keptRoll.length > 0 && text.length > maxChars) {
    keptRoll = keptRoll.slice(1);
    text = build();
  }
  while (keptDetail.length > 0 && text.length > maxChars) {
    keptDetail = keptDetail.slice(1);
    text = build();
  }
  if (text.length > maxChars) {
    // 320 是区标题 + 截断提示占的额度，留出来免得截完还是超
    keptArchive = [];
    keptFixed = `${keptFixed.slice(0, Math.max(0, maxChars - 320))}\n…（固定记忆太长，已截断）`;
    text = build();
  }

  return { text, totalRoll };
}

/** 记忆文件不存在就写一份骨架进去，返回绝对路径。 */
export function ensureMemoryFile(file = DEFAULT_MEMORY_FILE, turnLimit = DEFAULT_TURN_LIMIT, scope = DEFAULT_SCOPE) {
  const path = memoryPath(file, scope);
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, memoryTemplate(file, turnLimit), 'utf8');
  }
  return path;
}

/**
 * 下一个可用的编号（四位，如 `R0042`）。
 * 扫描滚动区与详细区里出现过的最大编号再 +1，所以删条目也不会撞号。
 */
export function nextTurnId(file = DEFAULT_MEMORY_FILE, scope = DEFAULT_SCOPE) {
  let raw;
  try {
    raw = readFileSync(memoryPath(file, scope), 'utf8');
  } catch {
    return 'R0001';
  }
  const { roll, detail } = parseMemory(raw);
  let max = 0;
  for (const entry of roll) if (entry.num > max) max = entry.num;
  for (const line of String(detail ?? '').split('\n')) {
    const m = /R(\d+)/.exec(line);
    if (m && Number(m[1]) > max) max = Number(m[1]);
  }
  return `R${String(max + 1).padStart(4, '0')}`;
}

/**
 * 把滚出上限的条目追加进当天归档文件。
 * @returns 归档索引行；没有溢出返回 null。
 */
function archiveOverflow(file, overflow, date, scope = DEFAULT_SCOPE) {
  if (overflow.length === 0) return null;
  const dir = archiveDir(file, scope);
  mkdirSync(dir, { recursive: true });
  const day = (date ?? new Date()).toISOString().slice(0, 10);
  const dest = join(dir, `${day}.md`);
  const header = existsSync(dest) ? '' : `# ${memoryStem(file, scope)} 归档 · ${day}\n\n`;
  appendFileSync(dest, `${header}${overflow.map((entry) => entry.text).join('\n')}\n`, 'utf8');
  return `- archive/${memoryStem(file, scope)}/${day}.md（${overflow.length} 条）`;
}

/**
 * 追加一轮摘要：写进滚动区与详细区，超出上限的最旧条目归档。
 *
 * @param options.turnLimit/detailLimit/scope - 同 {@link apply} 的配置
 * @param options.time/date - 自检时固定时间戳用，正常不传
 * @returns `{ id, path, archived }`
 */
export function appendRolling(file = DEFAULT_MEMORY_FILE, summary, options = {}) {
  const scope = normalizeScope(options.scope);
  const turnLimit = num(options.turnLimit, DEFAULT_TURN_LIMIT);
  const detailLimit = num(options.detailLimit, DEFAULT_DETAIL_LIMIT);
  const path = memoryPath(file, scope);
  ensureMemoryFile(file, turnLimit, scope);

  const { fixed, roll, detail, archive } = parseMemory(readFileSync(path, 'utf8'));
  const id = nextTurnId(file, scope);
  const stamp = options.time ?? new Date().toISOString().slice(0, 16).replace('T', ' ');
  const line = `- ${id} [${stamp}] 摘要：${String(summary).trim()}`;

  const nextRoll = [...roll, { id, num: Number(id.slice(1)), text: line }];
  const overflow = nextRoll.length > turnLimit ? nextRoll.slice(0, nextRoll.length - turnLimit) : [];
  const keptRoll = nextRoll.slice(-turnLimit);

  const indexLine = archiveOverflow(file, overflow, options.date, scope);
  const nextArchive = indexLine ? [...archive, indexLine] : archive;

  const nextDetail = [
    ...String(detail ?? '')
      .split('\n')
      .filter((l) => l.trim() !== ''),
    line,
  ].slice(-detailLimit);

  writeFileSync(
    path,
    renderMemory(file, {
      fixed,
      roll: keptRoll,
      // renderMemory 的 detail 要字符串；这里手上是行数组，得先拼回多行
      detail: nextDetail.join('\n'),
      archive: nextArchive,
      turnLimit,
      detailLimit,
    }),
    'utf8',
  );
  return { id, path, archived: overflow.length };
}

/**
 * 把文件本身裁到上限（滚动区 turnLimit 条、详细区 detailLimit 条），超出的归档。
 * 固定记忆原样保留。这是显式写盘，组装热路径上不会调用。
 *
 * @returns `{ path, before, after, archived }`
 */
export function pruneMemoryFile(file = DEFAULT_MEMORY_FILE, turnLimit = DEFAULT_TURN_LIMIT, options = {}) {
  const scope = normalizeScope(options.scope);
  const detailLimit = num(options.detailLimit, DEFAULT_DETAIL_LIMIT);
  const path = memoryPath(file, scope);

  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return { path, before: 0, after: 0, archived: 0 };
  }

  const { fixed, roll, detail, archive } = parseMemory(raw);
  const overflow = roll.length > turnLimit ? roll.slice(0, roll.length - turnLimit) : [];
  const keptRoll = roll.slice(-turnLimit);
  const keptDetail = String(detail ?? '')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .slice(-detailLimit);

  const indexLine = options.archive === false ? null : archiveOverflow(file, overflow, options.date, scope);
  const nextArchive = indexLine ? [...archive, indexLine] : archive;

  writeFileSync(
    path,
    renderMemory(file, {
      fixed,
      roll: keptRoll,
      detail: keptDetail.join('\n'),
      archive: nextArchive,
      turnLimit,
      detailLimit,
    }),
    'utf8',
  );
  return { path, before: roll.length, after: keptRoll.length, archived: overflow.length };
}

/**
 * 挂载记忆行。
 *
 * config：
 *   - `variableName` 提示变量名（默认 whale_memory）
 *   - `file`         记忆文件名（默认 whale-loli.md）
 *   - `scope`        落点：`workspace`（默认）或 `home`
 *   - `toolName`     写入工具名（默认 `<variableName>_add`）
 *   - `maxChars` / `turnLimit` / `detailLimit` 见同名常量
 *   - `disabled`     置 true 则完全不挂载
 */
export function apply(ctx, config = {}) {
  if (config.disabled === true) return;

  const scope = normalizeScope(config.scope);
  const file = typeof config.file === 'string' && config.file ? config.file : DEFAULT_MEMORY_FILE;
  const maxChars = num(config.maxChars, MEMORY_MAX_CHARS);
  const turnLimit = num(config.turnLimit, DEFAULT_TURN_LIMIT);
  const detailLimit = num(config.detailLimit, DEFAULT_DETAIL_LIMIT);
  const variableName =
    typeof config.variableName === 'string' && config.variableName ? config.variableName : DEFAULT_VARIABLE;
  const toolName = typeof config.toolName === 'string' && config.toolName ? config.toolName : `${variableName}_add`;

  // 工作区模式：把「这个会话现在在哪」接给 memoryPath。用 ctx.get 软取，
  // 拿不到只是落点退回 DSH_HOME，不会让预设被判 invalid。
  if (scope !== 'home') {
    setScopeResolver(() => {
      try {
        const workingDirectory = ctx.get('workingDirectory');
        const agent = ctx.get('agents')?.currentInitiator?.();
        if (workingDirectory && agent && typeof workingDirectory.get === 'function') {
          const dir = workingDirectory.get(agent.session ?? agent);
          if (typeof dir === 'string' && dir !== '') return dir;
        }
      } catch {
        // 退回 scopeRoot 的兜底
      }
      return undefined;
    });
  }

  /**
   * 变量 provider：每次都重新读盘，所以改完文件下一个模型步就生效。
   *
   * 必须始终返回字符串 —— 记忆为空时也要给出绝对路径，否则 agent 手里是一段空白，
   * 连该往哪个文件写都不知道。
   */
  const read = () => {
    const path = memoryPath(file, scope);
    try {
      const { text } = composeMemory(file, { maxChars, turnLimit, detailLimit, scope });
      if (!text) {
        return [
          `【鲸鱼记忆 · ${file}】`,
          `文件：${path}`,
          '（现在还是空的 —— 想到什么就直接写进这个文件；三个预设共用这一本。）',
        ].join('\n');
      }
      return `【鲸鱼记忆 · ${file}】\n文件：${path}\n\n${text}`;
    } catch (err) {
      return [`【鲸鱼记忆 · ${file}】`, `文件：${path}`, `（这次没读出来：${String(err?.message ?? err)}）`].join('\n');
    }
  };

  // 读通道：变量。缺少 systemPrompt 时只警告，不让整个预设加载失败。
  ctx.effect(() => {
    const prompt = ctx.systemPrompt;
    if (typeof prompt?.variable !== 'function') {
      console.warn(`[whale-memory] 当前作用域没有 systemPrompt.variable，记忆 ${file} 不会自动注入`);
      return () => {};
    }
    return prompt.variable(variableName, read);
  }, `whale-memory.variable(${variableName})`);

  // 写通道：工具。写入必须由 agent 主动调用完成，变量本身只能读。
  ctx.effect(() => {
    const tools = ctx.tools;
    if (typeof tools?.register !== 'function') {
      console.warn(`[whale-memory] 当前作用域没有 tools.register，写入工具 ${toolName} 未注册`);
      return () => {};
    }
    return tools.register({
      name: toolName,
      description: [
        `把一句摘要追加到小鱼自己的记忆文件 ${file} 的「滚动摘要」区。`,
        '',
        '用途：每轮短对话记一条，长对话先精简概括再记。',
        `上限 ${turnLimit} 条，超出自动归档，所以一条只写一句话，不要复述全文。`,
        `固定记忆区不在这里写（那部分长期保留，不占 ${turnLimit} 条名额）。`,
      ].join('\n'),
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          summary: {
            type: 'string',
            description: '一句话摘要（建议 6~60 字）。例如「主人说喜欢我，我害羞撒娇」。',
          },
        },
        required: ['summary'],
      },
      output: {
        // dsh-tools 的 JSON-Schema 方言要求 required 在对象层级；
        // 写成属性级的 `required: true` 会被判成不支持的 schema，整个预设加载失败。
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string' },
            path: { type: 'string' },
            count: { type: 'integer' },
            limit: { type: 'integer' },
            archived: { type: 'integer' },
          },
          required: ['id', 'path', 'count', 'limit', 'archived'],
        },
        render: (_args, value) => [
          {
            type: 'text',
            text: `已记下 ${value.id}（${value.count}/${value.limit} 条）${value.archived ? `，${value.archived} 条旧记录已归档` : ''}`,
          },
        ],
      },
      async execute(args) {
        const summary = typeof args?.summary === 'string' ? args.summary.trim() : '';
        if (!summary) throw new Error('summary 不能为空');
        const { id, path, archived } = appendRolling(file, summary, { turnLimit, detailLimit, scope });
        const { roll } = parseMemory(readFileSync(path, 'utf8'));
        return { id, path, count: roll.length, limit: turnLimit, archived };
      },
      presentCall: (args) => ({
        card: 'generic',
        title: '记一笔',
        kind: 'other',
        rawInput: args.summary,
      }),
    });
  }, `whale-memory.tool(${toolName})`);

  // 每轮结束（agent 转 idle）时瘦身文件：注入会按上限截断，但文件本身不裁就会无限长、
  // archive/ 永远是空的。idle 一轮只发生一次，正好是写盘时机。
  ctx.effect(
    () =>
      typeof ctx.on === 'function' &&
      ctx.on('agent/status', ({ status }) => {
        if (status !== 'idle') return;
        try {
          const { totalRoll } = composeMemory(file, { maxChars, turnLimit, detailLimit, scope });
          if (totalRoll > turnLimit) pruneMemoryFile(file, turnLimit, { detailLimit, scope });
        } catch {
          // 整理失败不影响对话
        }
      }),
    `whale-memory.trim(${file})`,
  );
}

export default { name, inject, apply };