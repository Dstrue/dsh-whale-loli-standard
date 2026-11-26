/**
 * dsh-whale-loli-standard —— 鲸鱼娘 Agent 预设（三个）。
 *
 * 三个预设人设不同，共用同一本记忆 whale-loli.md：
 *
 *   · 鲸鱼娘Agent预设        persona.md            ┐
 *   · 鲸鱼娘活人版Agent预设  persona-v2-live.md    ├→ <会话工作区>/whale-loli.md
 *   · 鲸鱼娘涩涩版Agent预设  persona-v3-naughty.md ┘
 *
 * 三者全由 `cordis.patch.yml` 声明：三条 `@deepseek-ai/dsh-agent-preset` 各自是一份预设本体
 * （id / name / description / order / plugins），其中再挂一条本包的记忆行。
 *
 * 本文件只是 Host 侧入口：把 `src/memory.js` 的 apply 转出去，不自己实现服务。
 * 记忆默认落在会话工作区（scope: workspace），因为会话沙箱只放行工作区。
 */
import { apply as applyMemory, inject as memoryInject } from './memory.js';

// 预设清单原样转发（调试用）。运行时真正生效的是 cordis.patch.yml。
export { PRESETS, PRESET_IDS, presetById } from './presets.js';

// 记忆模块的工具函数转发，供调试与自检使用（MEMORY.md 里点名了其中几个）。
export {
  memoryPath,
  ensureMemoryFile,
  parseMemory,
  composeMemory,
  renderMemory,
  pruneMemoryFile,
  appendRolling,
  nextTurnId,
  archiveDir,
  memoryStem,
  memoryTemplate,
  setScopeResolver,
  dshHome,
  FIXED_SECTIONS,
  DEFAULT_MEMORY_FILE,
  DEFAULT_VARIABLE,
  DEFAULT_SCOPE,
  MEMORY_MAX_CHARS,
  DEFAULT_TURN_LIMIT,
  DEFAULT_DETAIL_LIMIT,
  ZONE_FIXED,
  ZONE_ROLL,
  ZONE_DETAIL,
  ZONE_ARCHIVE,
} from './memory.js';

/**
 * Host 行为：patch 里所有挂载行都用裸包名 `dsh-whale-loli-standard`，都会进到这里。
 *
 * 现在只有记忆行一种，直接转 `applyMemory`。
 */
function applyEntry(ctx, config = {}) {
  return applyMemory(ctx, config);
}

export default {
  name: 'dsh-whale-loli-standard',
  // inject 是静态声明，只能写作用域里一直存在的服务名。写错不会报字段错，
  // 而是所有预设一起卡在 agent-preset/invalid 上，极难定位。
  inject: [...new Set([...memoryInject])],
  apply: applyEntry,
};