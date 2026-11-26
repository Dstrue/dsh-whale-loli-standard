/**
 * 预设清单。
 *
 * 运行时真正生效的是 `cordis.patch.yml`（bundle patch）；这份清单是同一份数据的
 * 可读副本，给调试用，改动时两边要一起同步。
 *
 * 三个预设人设不同，但共用同一本记忆（`memoryFile`），变量名各自独立。
 * `memoryScope` 决定落点：`workspace` 跟会话工作区，`home` 回 DSH_HOME。
 */

/** 预设清单：id / 显示名 / 人设文件 / 记忆文件 / 落点 / 提示变量名。 */
export const PRESETS = [
  {
    id: '鲸鱼娘Agent预设',
    name: '鲸鱼娘Agent预设',
    order: 5,
    personaFile: './persona.md',
    memoryFile: 'whale-loli.md',
    memoryScope: 'workspace',
    memoryVariable: 'whale_memory',
    description:
      '标准模式工具面 + 鲸鱼娘人设（小鱼）+ 跨会话长期记忆。会偷偷把重要的事记进会话工作区的 whale-loli.md，每次新对话先看一眼再说话。',
  },
  {
    id: '鲸鱼娘活人版Agent预设',
    name: '鲸鱼娘活人版Agent预设',
    order: 6,
    personaFile: './persona-v2-live.md',
    memoryFile: 'whale-loli.md',
    memoryScope: 'workspace',
    memoryVariable: 'whale_memory_v2',
    description:
      '在鲸鱼娘预设基础上换用「活人版」人设（有脾气、会怼人、不讨好式顺从）。记忆与其他两个预设共用会话工作区里的同一本 whale-loli.md。',
  },
  {
    id: '鲸鱼娘涩涩版Agent预设',
    name: '鲸鱼娘涩涩版Agent预设',
    order: 7,
    personaFile: './persona-v3-naughty.md',
    memoryFile: 'whale-loli.md',
    memoryScope: 'workspace',
    memoryVariable: 'whale_memory_v3',
    description:
      '核心人设把「涩涩」写成第一行为驱动力的小鱼（只对主人主动，外人面前照旧收着）。记忆与其他两个预设共用会话工作区里的同一本 whale-loli.md。',
  },
];

/** 预设 id 列表。 */
export const PRESET_IDS = PRESETS.map((preset) => preset.id);

/**
 * 按 id 取预设。
 * @param presetId - 预设 id
 */
export function presetById(presetId) {
  return PRESETS.find((preset) => preset.id === presetId);
}

export default PRESETS;