#!/usr/bin/env node

import 'dotenv/config';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
import { z } from 'zod';
import { setLanguage, t } from './i18n.js';

// Input validation schemas
const TaskIdSchema = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/, 'Task ID must contain only alphanumeric characters, underscores, and dashes');
const TextSchema = z.string().min(1, 'Text cannot be empty').max(1000, 'Text cannot exceed 1000 characters');
const NotesSchema = z.string().max(5000, 'Notes cannot exceed 5000 characters');
const TagNameSchema = z.string().min(1, 'Tag name cannot be empty').max(50, 'Tag name cannot exceed 50 characters').regex(/^[a-zA-Z0-9\s_-]+$/, 'Tag name contains invalid characters');
const ItemKeySchema = z.string().min(1, 'Item key cannot be empty').max(100, 'Item key cannot exceed 100 characters').regex(/^[a-zA-Z0-9_-]+$/, 'Item key must contain only alphanumeric characters, underscores, and dashes');
const SpellIdSchema = z.string().min(1, 'Spell ID cannot be empty').max(50, 'Spell ID cannot exceed 50 characters').regex(/^[a-zA-Z0-9_-]+$/, 'Spell ID must contain only alphanumeric characters, underscores, and dashes');
const DirectionSchema = z.enum(['up', 'down'], { errorMap: () => ({ message: 'Direction must be either "up" or "down"' }) });
const TaskTypeSchema = z.enum(['habit', 'daily', 'todo', 'reward'], { errorMap: () => ({ message: 'Task type must be one of: habit, daily, todo, reward' }) });
const TaskTypePluralSchema = z.enum(['habits', 'dailys', 'todos', 'rewards'], { errorMap: () => ({ message: 'Task type must be one of: habits, dailys, todos, rewards' }) });
const DifficultySchema = z.enum([0.1, 1, 1.5, 2], { errorMap: () => ({ message: 'Difficulty must be one of: 0.1 (trivial), 1 (easy), 1.5 (medium), 2 (hard)' }) });
const PrioritySchema = z.enum([0.1, 1, 1.5, 2], { errorMap: () => ({ message: 'Priority must be one of: 0.1 (trivial), 1 (easy), 1.5 (medium), 2 (hard)' }) });
const QuantitySchema = z.number().int('Quantity must be an integer').positive('Quantity must be positive').max(100, 'Quantity cannot exceed 100');
const PositionSchema = z.number().int('Position must be an integer').min(0, 'Position cannot be negative');
const ClassSchema = z.enum(['warrior', 'mage', 'healer', 'rogue'], { errorMap: () => ({ message: 'Class must be one of: warrior, mage, healer, rogue' }) });
const ShopTypeSchema = z.enum(['market', 'quests', 'time-travelers', 'seasonal', 'backgrounds', 'customizations', 'market-gear'], { errorMap: () => ({ message: 'Shop type must be one of: market, quests, time-travelers, seasonal, backgrounds, customizations, market-gear' }) });

// Helper function to sanitize string inputs
function sanitizeString(input, maxLength = 1000) {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .replace(/[<>"'&]/g, '') // Remove potential XSS characters
    .substring(0, maxLength);
}

// Helper function to filter user profile data
function filterUserProfile(user) {
  return {
    id: user.id,
    profile: {
      name: user.profile?.name
    },
    stats: {
      hp: user.stats?.hp,
      mp: user.stats?.mp,
      exp: user.stats?.exp,
      gp: user.stats?.gp,
      lvl: user.stats?.lvl,
      class: user.stats?.class
    },
    preferences: {
      language: user.preferences?.language
    }
  };
}

// Helper function to create safe error response
function createSafeError(error, defaultMessage = null) {
  // Don't expose sensitive API details
  if (error.response?.status === 401) {
    return t(
      'Authentication failed. Please check your API credentials.',
      '身份验证失败。请检查您的API凭据。',
      '身份驗證失敗。請檢查您的API憑據。'
    );
  }
  if (error.response?.status === 403) {
    return t(
      'Access denied. Insufficient permissions.',
      '访问被拒绝。权限不足。',
      '存取被拒絕。權限不足。'
    );
  }
  if (error.response?.status === 404) {
    return t(
      'Resource not found.',
      '找不到资源。',
      '找不到資源。'
    );
  }
  if (error.response?.status === 429) {
    const retryAfter = error.response?.headers?.['retry-after'];
    const rateLimit = error.response?.headers?.['x-ratelimit-limit'];
    const rateLimitRemaining = error.response?.headers?.['x-ratelimit-remaining'];
    const rateLimitReset = error.response?.headers?.['x-ratelimit-reset'];
    
    let message = t(
      'Rate limit exceeded. Please try again later.',
      '超出速率限制。请稍后再试。',
      '超出速率限制。請稍後再試。'
    );
    
    if (retryAfter) {
      message += ` ${t(`Retry after ${retryAfter} seconds.`, `请在 ${retryAfter} 秒后重试。`, `請在 ${retryAfter} 秒後重試。`)}`;
    }
    
    if (rateLimit && rateLimitRemaining !== undefined) {
      message += ` ${t(`Rate limit: ${rateLimitRemaining}/${rateLimit} remaining.`, `速率限制: 剩余 ${rateLimitRemaining}/${rateLimit}。`, `速率限制: 剩餘 ${rateLimitRemaining}/${rateLimit}。`)}`;
    }
    
    return message;
  }
  
  // Return localized generic message for other errors
  return defaultMessage || t(
    'Operation failed',
    '操作失败',
    '操作失敗'
  );
}

// Habitica API 基础配置
const HABITICA_API_BASE = 'https://habitica.com/api/v3';

// 验证环境变量
const HABITICA_USER_ID = process.env.HABITICA_USER_ID;
const HABITICA_API_TOKEN = process.env.HABITICA_API_TOKEN;

// Detect language (default EN)
setLanguage(process.env.MCP_LANG || process.env.LANG || 'en');

if (!HABITICA_USER_ID || !HABITICA_API_TOKEN) {
  console.error(t('Error: Please set HABITICA_USER_ID and HABITICA_API_TOKEN environment variables', '错误: 请设置 HABITICA_USER_ID 和 HABITICA_API_TOKEN 环境变量', '錯誤: 請設定 HABITICA_USER_ID 和 HABITICA_API_TOKEN 環境變數'));
  process.exit(1);
}

// 创建 Habitica API 客户端
const habiticaClient = axios.create({
  baseURL: HABITICA_API_BASE,
  headers: {
    'x-api-user': HABITICA_USER_ID,
    'x-api-key': HABITICA_API_TOKEN,
    'x-client': `${HABITICA_USER_ID}-MCP-Server`,
    'Content-Type': 'application/json',
  },
});

// 创建 MCP 服务器
const server = new Server(
  {
    name: 'habitica-mcp-server',
    version: '0.0.5',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 工具定义
const tools = [
  {
    name: 'get_user_profile',
    description: t('Get user profile', '获取用户档案信息', '獲取使用者檔案資訊'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_tasks',
    description: t('Get tasks list', '获取任务列表', '獲取任務清單'),
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['habits', 'dailys', 'todos', 'rewards'],
          description: t('Task type', '任务类型', '任務類型'),
        },
      },
    },
  },
  {
    name: 'create_task',
    description: t('Create new task', '创建新任务', '創建新任務'),
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['habit', 'daily', 'todo', 'reward'],
          description: t('Task type', '任务类型', '任務類型'),
        },
        text: {
          type: 'string',
          description: t('Task title', '任务标题', '任務標題'),
        },
        notes: {
          type: 'string',
          description: t('Task notes', '任务备注', '任務備註'),
        },
        difficulty: {
          type: 'number',
          enum: [0.1, 1, 1.5, 2],
          description: t('Difficulty (0.1=trivial, 1=easy, 1.5=medium, 2=hard)', '难度 (0.1=极简单, 1=简单, 1.5=中等, 2=困难)', '難度 (0.1=非常簡單, 1=簡單, 1.5=中等, 2=困難)'),
        },
        priority: {
          type: 'number',
          enum: [0.1, 1, 1.5, 2],
          description: t('Priority (0.1=trivial, 1=easy, 1.5=medium, 2=hard)', '优先级 (0.1=极简单, 1=简单, 1.5=中等, 2=困难)', '優先級 (0.1=非常簡單, 1=簡單, 1.5=中等, 2=困難)'),
        },
        checklist: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: {
                type: 'string',
                description: t('Checklist item text', '清单项目文本', '清單項目文字'),
              },
              completed: {
                type: 'boolean',
                description: t('Completed status', '完成状态', '完成狀態'),
                default: false,
              },
            },
            required: ['text'],
          },
          description: t('Checklist items', '清单项目', '清單項目'),
        },
      },
      required: ['type', 'text'],
    },
  },
  {
    name: 'score_task',
    description: t('Score task / habit', '完成任务或记录习惯', '完成任務或記錄習慣'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        direction: {
          type: 'string',
          enum: ['up', 'down'],
          description: t('Direction (up=positive, down=negative, habits only)', '方向 (up=正向, down=负向，仅适用于习惯)', '方向 (up=正向, down=負向，僅適用於習慣)'),
        },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'update_task',
    description: t('Update task', '更新任务', '更新任務'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        text: {
          type: 'string',
          description: t('Task title', '任务标题', '任務標題'),
        },
        notes: {
          type: 'string',
          description: t('Task notes', '任务备注', '任務備註'),
        },
        completed: {
          type: 'boolean',
          description: t('Completed flag', '是否完成', '是否完成'),
        },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'delete_task',
    description: t('Delete task', '删除任务', '刪除任務'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'get_stats',
    description: t('Get user stats', '获取用户统计信息', '獲取使用者統計資訊'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'buy_reward',
    description: t('Buy reward', '购买奖励', '購買獎勵'),
    inputSchema: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: t('Reward key or ID', '奖励的key或ID', '獎勵的key或ID'),
        },
      },
      required: ['key'],
    },
  },
  {
    name: 'get_inventory',
    description: t('Get inventory', '获取物品清单', '獲取物品清單'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'cast_spell',
    description: t('Cast spell', '施放技能', '施放技能'),
    inputSchema: {
      type: 'object',
      properties: {
        spellId: {
          type: 'string',
          description: t('Spell ID', '技能ID', '技能ID'),
        },
        targetId: {
          type: 'string',
          description: t('Target ID (optional)', '目标ID (可选)', '目標ID (可選)'),
        },
      },
      required: ['spellId'],
    },
  },
  {
    name: 'get_tags',
    description: t('Get tags list', '获取标签列表', '獲取標籤清單'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'create_tag',
    description: t('Create tag', '创建新标签', '創建新標籤'),
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: t('Tag name', '标签名称', '標籤名稱'),
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'get_pets',
    description: '获取宠物列表',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'feed_pet',
    description: '喂养宠物',
    inputSchema: {
      type: 'object',
      properties: {
        pet: {
          type: 'string',
          description: '宠物key',
        },
        food: {
          type: 'string',
          description: '食物key',
        },
      },
      required: ['pet', 'food'],
    },
  },
  {
    name: 'hatch_pet',
    description: '孵化宠物',
    inputSchema: {
      type: 'object',
      properties: {
        egg: {
          type: 'string',
          description: '蛋的key',
        },
        hatchingPotion: {
          type: 'string',
          description: '孵化药水的key',
        },
      },
      required: ['egg', 'hatchingPotion'],
    },
  },
  {
    name: 'get_mounts',
    description: '获取坐骑列表',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'equip_item',
    description: '装备物品',
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['mount', 'pet', 'costume', 'equipped'],
          description: '装备类型',
        },
        key: {
          type: 'string',
          description: '物品key',
        },
      },
      required: ['type', 'key'],
    },
  },
  {
    name: 'get_notifications',
    description: '获取通知列表',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'read_notification',
    description: '标记通知为已读',
    inputSchema: {
      type: 'object',
      properties: {
        notificationId: {
          type: 'string',
          description: '通知ID',
        },
      },
      required: ['notificationId'],
    },
  },
  {
    name: 'get_shop',
    description: t('Get shop items', '获取商店物品', '獲取商店物品'),
    inputSchema: {
      type: 'object',
      properties: {
        shopType: {
          type: 'string',
          enum: ['market', 'quests', 'time-travelers', 'seasonal', 'backgrounds', 'customizations', 'market-gear'],
          description: t('Shop type', '商店类型', '商店類型'),
        },
      },
    },
  },
  {
    name: 'buy_item',
    description: t('Buy shop item', '购买商店物品', '購買商店物品'),
    inputSchema: {
      type: 'object',
      properties: {
        itemKey: {
          type: 'string',
          description: t('Item key', '物品key', '物品key'),
        },
        quantity: {
          type: 'number',
          description: t('Purchase quantity', '购买数量', '購買數量'),
          default: 1,
        },
      },
      required: ['itemKey'],
    },
  },
  {
    name: 'add_checklist_item',
    description: t('Add checklist item to task', '向任务添加清单项目', '向任務添加清單項目'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        text: {
          type: 'string',
          description: t('Checklist item text', '清单项目文本'),
        },
      },
      required: ['taskId', 'text'],
    },
  },
  {
    name: 'update_checklist_item',
    description: t('Update checklist item', '更新清单项目', '更新清單項目'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        itemId: {
          type: 'string',
          description: t('Checklist item ID', '清单项目ID', '清單項目ID'),
        },
        text: {
          type: 'string',
          description: t('Checklist item text', '清单项目文本'),
        },
        completed: {
          type: 'boolean',
          description: t('Completed status', '完成状态'),
        },
      },
      required: ['taskId', 'itemId'],
    },
  },
  {
    name: 'delete_checklist_item',
    description: t('Delete checklist item', '删除清单项目', '刪除清單項目'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        itemId: {
          type: 'string',
          description: t('Checklist item ID', '清单项目ID', '清單項目ID'),
        },
      },
      required: ['taskId', 'itemId'],
    },
  },
  {
    name: 'get_task_checklist',
    description: t('Get task checklist items', '获取任务清单项目', '獲取任務清單項目'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'score_checklist_item',
    description: t('Score checklist item (mark complete/incomplete)', '为清单项目评分（标记完成/未完成）', '為清單項目評分（標記完成/未完成）'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        itemId: {
          type: 'string',
          description: t('Checklist item ID', '清单项目ID', '清單項目ID'),
        },
      },
      required: ['taskId', 'itemId'],
    },
  },
  {
    name: 'clear_completed_todos',
    description: t('Clear all completed todos', '清除所有已完成的待办事项', '清除所有已完成的待辦事項'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'move_task',
    description: t('Move task to position', '移动任务到指定位置', '移動任務到指定位置'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        position: {
          type: 'number',
          description: t('Target position (0-based index)', '目标位置（从0开始的索引）', '目標位置（從0開始的索引）'),
        },
      },
      required: ['taskId', 'position'],
    },
  },
  {
    name: 'add_task_tag',
    description: t('Add tag to task', '为任务添加标签', '為任務添加標籤'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        tagId: {
          type: 'string',
          description: t('Tag ID', '标签ID', '標籤ID'),
        },
      },
      required: ['taskId', 'tagId'],
    },
  },
  {
    name: 'remove_task_tag',
    description: t('Remove tag from task', '从任务移除标签', '從任務移除標籤'),
    inputSchema: {
      type: 'object',
      properties: {
        taskId: {
          type: 'string',
          description: t('Task ID', '任务ID', '任務ID'),
        },
        tagId: {
          type: 'string',
          description: t('Tag ID', '标签ID', '標籤ID'),
        },
      },
      required: ['taskId', 'tagId'],
    },
  },
  {
    name: 'toggle_sleep',
    description: t('Toggle sleep/rest in the inn', '切换旅馆休息状态', '切換旅館休息狀態'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'change_class',
    description: t('Change character class', '更改角色职业', '更改角色職業'),
    inputSchema: {
      type: 'object',
      properties: {
        class: {
          type: 'string',
          enum: ['warrior', 'mage', 'healer', 'rogue'],
          description: t('Character class', '角色职业', '角色職業'),
        },
      },
      required: ['class'],
    },
  },
  {
    name: 'buy_health_potion',
    description: t('Buy health potion', '购买生命药水', '購買生命藥水'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'release_pets',
    description: t('Release all pets', '释放所有宠物', '釋放所有寵物'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'release_mounts',
    description: t('Release all mounts', '释放所有坐骑', '釋放所有坐騎'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'release_both',
    description: t('Release all pets and mounts', '释放所有宠物和坐骑', '釋放所有寵物和坐騎'),
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

// 注册工具列表处理器
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: tools,
  };
});

// 注册工具调用处理器
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    // Validate and sanitize inputs based on tool type
    let validatedArgs = {};
    
    switch (name) {
      case 'create_task':
        validatedArgs = {
          type: TaskTypeSchema.parse(args.type),
          text: TextSchema.parse(sanitizeString(args.text)),
          notes: args.notes ? NotesSchema.parse(sanitizeString(args.notes, 5000)) : undefined,
          difficulty: args.difficulty ? DifficultySchema.parse(args.difficulty) : undefined,
          priority: args.priority ? PrioritySchema.parse(args.priority) : undefined,
          checklist: args.checklist ? args.checklist.map(item => ({
            text: TextSchema.parse(sanitizeString(item.text)),
            completed: Boolean(item.completed)
          })) : undefined
        };
        break;
        
      case 'score_task':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          direction: args.direction ? DirectionSchema.parse(args.direction) : 'up'
        };
        break;
        
      case 'update_task':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          text: args.text ? TextSchema.parse(sanitizeString(args.text)) : undefined,
          notes: args.notes ? NotesSchema.parse(sanitizeString(args.notes, 5000)) : undefined,
          completed: args.completed !== undefined ? Boolean(args.completed) : undefined
        };
        break;
        
      case 'delete_task':
      case 'get_task_checklist':
        validatedArgs = { taskId: TaskIdSchema.parse(args.taskId) };
        break;
        
      case 'get_tasks':
        validatedArgs = {
          type: args.type ? TaskTypePluralSchema.parse(args.type) : undefined
        };
        break;
        
      case 'buy_reward':
      case 'buy_item':
        validatedArgs = {
          key: args.key || args.itemKey ? ItemKeySchema.parse(args.key || args.itemKey) : undefined,
          quantity: args.quantity ? QuantitySchema.parse(args.quantity) : 1
        };
        break;
        
      case 'cast_spell':
        validatedArgs = {
          spellId: SpellIdSchema.parse(args.spellId),
          targetId: args.targetId ? TaskIdSchema.parse(args.targetId) : undefined
        };
        break;
        
      case 'create_tag':
        validatedArgs = { name: TagNameSchema.parse(sanitizeString(args.name, 50)) };
        break;
        
      case 'add_checklist_item':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          text: TextSchema.parse(sanitizeString(args.text))
        };
        break;
        
      case 'update_checklist_item':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          itemId: TaskIdSchema.parse(args.itemId),
          text: args.text ? TextSchema.parse(sanitizeString(args.text)) : undefined,
          completed: args.completed !== undefined ? Boolean(args.completed) : undefined
        };
        break;
        
      case 'delete_checklist_item':
      case 'score_checklist_item':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          itemId: TaskIdSchema.parse(args.itemId)
        };
        break;
        
      case 'clear_completed_todos':
        validatedArgs = {};
        break;
        
      case 'move_task':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          position: PositionSchema.parse(args.position)
        };
        break;
        
      case 'add_task_tag':
      case 'remove_task_tag':
        validatedArgs = {
          taskId: TaskIdSchema.parse(args.taskId),
          tagId: TaskIdSchema.parse(args.tagId)
        };
        break;
        
      case 'toggle_sleep':
      case 'buy_health_potion':
      case 'release_pets':
      case 'release_mounts':
      case 'release_both':
        validatedArgs = {};
        break;
        
      case 'change_class':
        validatedArgs = {
          class: ClassSchema.parse(args.class)
        };
        break;
        
      case 'feed_pet':
        validatedArgs = {
          pet: ItemKeySchema.parse(args.pet),
          food: ItemKeySchema.parse(args.food)
        };
        break;
        
      case 'hatch_pet':
        validatedArgs = {
          egg: ItemKeySchema.parse(args.egg),
          hatchingPotion: ItemKeySchema.parse(args.hatchingPotion)
        };
        break;
        
      case 'equip_item':
        validatedArgs = {
          type: z.enum(['mount', 'pet', 'costume', 'equipped']).parse(args.type),
          key: ItemKeySchema.parse(args.key)
        };
        break;
        
      case 'read_notification':
        validatedArgs = { notificationId: TaskIdSchema.parse(args.notificationId) };
        break;
        
      case 'get_shop':
        validatedArgs = {
          shopType: args.shopType ? ShopTypeSchema.parse(args.shopType) : 'market'
        };
        break;
        
      default:
        validatedArgs = args || {};
    }

    switch (name) {
      case 'get_user_profile':
        return await getUserProfile();
      
      case 'get_tasks':
        return await getTasks(validatedArgs.type);
      
      case 'create_task':
        return await createTask(validatedArgs);
      
      case 'score_task':
        return await scoreTask(validatedArgs.taskId, validatedArgs.direction);
      
      case 'update_task':
        return await updateTask(validatedArgs.taskId, validatedArgs);
      
      case 'delete_task':
        return await deleteTask(validatedArgs.taskId);
      
      case 'get_stats':
        return await getStats();
      
      case 'buy_reward':
        return await buyReward(validatedArgs.key);
      
      case 'get_inventory':
        return await getInventory();
      
      case 'cast_spell':
        return await castSpell(validatedArgs.spellId, validatedArgs.targetId);
      
      case 'get_tags':
        return await getTags();
      
      case 'create_tag':
        return await createTag(validatedArgs.name);
      
      case 'get_pets':
        return await getPets();
      
      case 'feed_pet':
        return await feedPet(validatedArgs.pet, validatedArgs.food);
      
      case 'hatch_pet':
        return await hatchPet(validatedArgs.egg, validatedArgs.hatchingPotion);
      
      case 'get_mounts':
        return await getMounts();
      
      case 'equip_item':
        return await equipItem(validatedArgs.type, validatedArgs.key);
      
      case 'get_notifications':
        return await getNotifications();
      
      case 'read_notification':
        return await readNotification(validatedArgs.notificationId);
      
      case 'get_shop':
        return await getShop(validatedArgs.shopType);
      
      case 'buy_item':
        return await buyItem(validatedArgs.key, validatedArgs.quantity);
      
      case 'get_task_checklist':
        return await getTaskChecklist(validatedArgs.taskId);
      
      case 'add_checklist_item':
        return await addChecklistItem(validatedArgs.taskId, validatedArgs.text);
      
      case 'update_checklist_item':
        return await updateChecklistItem(validatedArgs.taskId, validatedArgs.itemId, validatedArgs);
      
      case 'delete_checklist_item':
        return await deleteChecklistItem(validatedArgs.taskId, validatedArgs.itemId);
      
      case 'score_checklist_item':
        return await scoreChecklistItem(validatedArgs.taskId, validatedArgs.itemId);
      
      case 'clear_completed_todos':
        return await clearCompletedTodos();
      
      case 'move_task':
        return await moveTask(validatedArgs.taskId, validatedArgs.position);
      
      case 'add_task_tag':
        return await addTaskTag(validatedArgs.taskId, validatedArgs.tagId);
      
      case 'remove_task_tag':
        return await removeTaskTag(validatedArgs.taskId, validatedArgs.tagId);
      
      case 'toggle_sleep':
        return await toggleSleep();
      
      case 'change_class':
        return await changeClass(validatedArgs.class);
      
      case 'buy_health_potion':
        return await buyHealthPotion();
      
      case 'release_pets':
        return await releasePets();
      
      case 'release_mounts':
        return await releaseMounts();
      
      case 'release_both':
        return await releaseBoth();
      
      default:
        throw new McpError(ErrorCode.MethodNotFound, `未知工具: ${name}`);
    }
  } catch (error) {
    if (error instanceof McpError) {
      throw error;
    }
    
    // Handle validation errors
    if (error.name === 'ZodError') {
      const validationMessage = t(
        `Invalid input: ${error.errors.map(e => e.message).join(', ')}`,
        `输入无效: ${error.errors.map(e => e.message).join(', ')}`,
        `輸入無效: ${error.errors.map(e => e.message).join(', ')}`
      );
      throw new McpError(ErrorCode.InvalidParams, validationMessage);
    }
    
    // Create safe error message
    const safeErrorMessage = createSafeError(error, t(
      'Habitica API error occurred',
      '发生Habitica API错误',
      '發生Habitica API錯誤'
    ));
    throw new McpError(ErrorCode.InternalError, safeErrorMessage);
  }
});

// 工具实现函数
async function getUserProfile() {
  const response = await habiticaClient.get('/user');
  const user = response.data.data;
  const filteredUser = filterUserProfile(user);
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(filteredUser, null, 2),
      },
    ],
  };
}

async function getTasks(type) {
  const endpoint = type ? `/tasks/user?type=${type}` : '/tasks/user';
  const response = await habiticaClient.get(endpoint);
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data, null, 2),
      },
    ],
  };
}

async function createTask(taskData) {
  const response = await habiticaClient.post('/tasks/user', taskData);
  const task = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: `成功创建任务: ${task.text} (ID: ${task.id})`,
      },
    ],
  };
}

async function scoreTask(taskId, direction = 'up') {
  const response = await habiticaClient.post(`/tasks/${taskId}/score/${direction}`);
  const result = response.data.data;
  
  let message = `任务完成! `;
  if (result.exp) message += `获得 ${result.exp} 经验值 `;
  if (result.gp) message += `获得 ${result.gp} 金币 `;
  if (result.lvl) message += `升级到 ${result.lvl} 级! `;
  
  return {
    content: [
      {
        type: 'text',
        text: message,
      },
    ],
  };
}

async function updateTask(taskId, updates) {
  const response = await habiticaClient.put(`/tasks/${taskId}`, updates);
  const task = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: `成功更新任务: ${task.text}`,
      },
    ],
  };
}

async function deleteTask(taskId) {
  await habiticaClient.delete(`/tasks/${taskId}`);
  
  return {
    content: [
      {
        type: 'text',
        text: `成功删除任务 (ID: ${taskId})`,
      },
    ],
  };
}

async function getStats() {
  const response = await habiticaClient.get('/user');
  const stats = response.data.data.stats;
  
  // Filter sensitive stats information
  const safeStats = {
    hp: stats.hp,
    mp: stats.mp,
    exp: stats.exp,
    gp: stats.gp,
    lvl: stats.lvl,
    class: stats.class,
    points: stats.points,
    str: stats.str,
    int: stats.int,
    per: stats.per,
    con: stats.con
  };
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(safeStats, null, 2),
      },
    ],
  };
}

async function buyReward(key) {
  const response = await habiticaClient.post(`/user/buy/${key}`);
  const result = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: `成功购买奖励! 剩余金币: ${result.gp}`,
      },
    ],
  };
}

async function getInventory() {
  const response = await habiticaClient.get('/user');
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data.data.items, null, 2),
      },
    ],
  };
}

async function castSpell(spellId, targetId) {
  const endpoint = targetId ? `/user/class/cast/${spellId}?targetId=${targetId}` : `/user/class/cast/${spellId}`;
  const response = await habiticaClient.post(endpoint);
  
  return {
    content: [
      {
        type: 'text',
        text: `成功施放技能: ${spellId}`,
      },
    ],
  };
}

async function getTags() {
  const response = await habiticaClient.get('/tags');
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data, null, 2),
      },
    ],
  };
}

async function createTag(name) {
  const response = await habiticaClient.post('/tags', { name });
  const tag = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: `成功创建标签: ${tag.name} (ID: ${tag.id})`,
      },
    ],
  };
}

async function getPets() {
  const response = await habiticaClient.get('/user');
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data.data.items.pets, null, 2),
      },
    ],
  };
}

async function feedPet(pet, food) {
  const response = await habiticaClient.post(`/user/feed/${pet}/${food}`);
  const result = response.data.data;
  
  let message = `成功喂养宠物 ${pet}! `;
  if (result.message) {
    message += result.message;
  }
  
  return {
    content: [
      {
        type: 'text',
        text: message,
      },
    ],
  };
}

async function hatchPet(egg, hatchingPotion) {
  const response = await habiticaClient.post(`/user/hatch/${egg}/${hatchingPotion}`);
  const result = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: `成功孵化宠物! 获得了 ${egg}-${hatchingPotion}`,
      },
    ],
  };
}

async function getMounts() {
  const response = await habiticaClient.get('/user');
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data.data.items.mounts, null, 2),
      },
    ],
  };
}

async function equipItem(type, key) {
  const response = await habiticaClient.post(`/user/equip/${type}/${key}`);
  
  return {
    content: [
      {
        type: 'text',
        text: `成功装备 ${type}: ${key}`,
      },
    ],
  };
}

async function getNotifications() {
  const response = await habiticaClient.get('/notifications');
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data, null, 2),
      },
    ],
  };
}

async function readNotification(notificationId) {
  await habiticaClient.post(`/notifications/${notificationId}/read`);
  
  return {
    content: [
      {
        type: 'text',
        text: `成功标记通知为已读 (ID: ${notificationId})`,
      },
    ],
  };
}

async function getShop(shopType = 'market') {
  const response = await habiticaClient.get(`/shops/${shopType}`);
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(response.data, null, 2),
      },
    ],
  };
}

async function buyItem(itemKey, quantity = 1) {
  const response = await habiticaClient.post(`/user/buy/${itemKey}`, { quantity });
  const result = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: `成功购买 ${itemKey} x${quantity}! 剩余金币: ${result.gp}`,
      },
    ],
  };
}

async function getTaskChecklist(taskId) {
  const response = await habiticaClient.get(`/tasks/${taskId}`);
  const task = response.data.data;
  const checklist = task.checklist || [];
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Task: ${task.text}\nChecklist items (${checklist.length}):`, `任务: ${task.text}\n清单项目 (${checklist.length}):`, `任務: ${task.text}\n清單項目 (${checklist.length}):`), 
      },
      {
        type: 'text',
        text: checklist.length > 0 
          ? checklist.map(item => `${item.completed ? '✓' : '○'} ${item.text} (ID: ${item.id})`).join('\n')
          : t('No checklist items found', '未找到清单项目', '未找到清單項目'),
      },
    ],
  };
}

async function addChecklistItem(taskId, text) {
  const response = await habiticaClient.post(`/tasks/${taskId}/checklist`, { text });
  const item = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully added checklist item: ${item.text} (ID: ${item.id})`, `成功添加清单项目: ${item.text} (ID: ${item.id})`, `成功添加清單項目: ${item.text} (ID: ${item.id})`), 
      },
    ],
  };
}

async function updateChecklistItem(taskId, itemId, updates) {
  const response = await habiticaClient.put(`/tasks/${taskId}/checklist/${itemId}`, updates);
  const item = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully updated checklist item: ${item.text}`, `成功更新清单项目: ${item.text}`, `成功更新清單項目: ${item.text}`), 
      },
    ],
  };
}

async function deleteChecklistItem(taskId, itemId) {
  await habiticaClient.delete(`/tasks/${taskId}/checklist/${itemId}`);
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully deleted checklist item (ID: ${itemId})`, `成功删除清单项目 (ID: ${itemId})`, `成功刪除清單項目 (ID: ${itemId})`), 
      },
    ],
  };
}

async function scoreChecklistItem(taskId, itemId) {
  const response = await habiticaClient.post(`/tasks/${taskId}/checklist/${itemId}/score`);
  const item = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully scored checklist item: ${item.text} (completed: ${item.completed})`, `成功评分清单项目: ${item.text} (完成状态: ${item.completed})`, `成功評分清單項目: ${item.text} (完成狀態: ${item.completed})`), 
      },
    ],
  };
}

async function clearCompletedTodos() {
  const response = await habiticaClient.post('/tasks/clearCompletedTodos');
  const result = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully cleared completed todos. Removed ${result.length} tasks.`, `成功清除已完成的待办事项。删除了 ${result.length} 个任务。`, `成功清除已完成的待辦事項。刪除了 ${result.length} 個任務。`),
      },
    ],
  };
}

async function moveTask(taskId, position) {
  await habiticaClient.post(`/tasks/${taskId}/move/to/${position}`);
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully moved task to position ${position}`, `成功将任务移动到位置 ${position}`, `成功將任務移動到位置 ${position}`),
      },
    ],
  };
}

async function addTaskTag(taskId, tagId) {
  await habiticaClient.post(`/tasks/${taskId}/tags/${tagId}`);
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully added tag to task`, `成功为任务添加标签`, `成功為任務添加標籤`),
      },
    ],
  };
}

async function removeTaskTag(taskId, tagId) {
  await habiticaClient.delete(`/tasks/${taskId}/tags/${tagId}`);
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully removed tag from task`, `成功从任务移除标签`, `成功從任務移除標籤`),
      },
    ],
  };
}

async function toggleSleep() {
  const response = await habiticaClient.post('/user/sleep');
  const sleeping = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: sleeping 
          ? t('You are now resting in the inn', '您现在正在旅馆休息', '您現在正在旅館休息')
          : t('You have left the inn', '您已离开旅馆', '您已離開旅館'),
      },
    ],
  };
}

async function changeClass(characterClass) {
  await habiticaClient.post('/user/change-class', { class: characterClass });
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully changed class to ${characterClass}`, `成功更改职业为 ${characterClass}`, `成功更改職業為 ${characterClass}`),
      },
    ],
  };
}

async function buyHealthPotion() {
  const response = await habiticaClient.post('/user/buy-health-potion');
  const result = response.data.data;
  
  return {
    content: [
      {
        type: 'text',
        text: t(`Successfully bought health potion! HP: ${result.hp}, GP: ${result.gp}`, `成功购买生命药水！生命值: ${result.hp}，金币: ${result.gp}`, `成功購買生命藥水！生命值: ${result.hp}，金幣: ${result.gp}`),
      },
    ],
  };
}

async function releasePets() {
  await habiticaClient.post('/user/release-pets');
  
  return {
    content: [
      {
        type: 'text',
        text: t('Successfully released all pets', '成功释放所有宠物', '成功釋放所有寵物'),
      },
    ],
  };
}

async function releaseMounts() {
  await habiticaClient.post('/user/release-mounts');
  
  return {
    content: [
      {
        type: 'text',
        text: t('Successfully released all mounts', '成功释放所有坐骑', '成功釋放所有坐騎'),
      },
    ],
  };
}

async function releaseBoth() {
  await habiticaClient.post('/user/release-both');
  
  return {
    content: [
      {
        type: 'text',
        text: t('Successfully released all pets and mounts', '成功释放所有宠物和坐骑', '成功釋放所有寵物和坐騎'),
      },
    ],
  };
}

// 启动服务器
async function runServer() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Don't log sensitive information
  console.error('Habitica MCP server started');
}

runServer().catch((error) => {
  console.error('服务器启动失败:', error);
  process.exit(1);
}); 