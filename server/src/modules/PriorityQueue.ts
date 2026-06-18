import path from 'path';
import { EventEmitter } from 'events';
import { FileChangeEvent } from './FileWatcher';
import { PriorityLevel, PriorityRule, PriorityQueueStatus, PriorityLevelStatus, SyncConfig } from '../types';

interface PriorityQueueEntry {
  event: FileChangeEvent;
  priority: PriorityLevel;
  enqueuedAt: number;
}

interface BatchConfig {
  normalBatchSize: number;
  lowBatchSize: number;
  normalBatchDelayMs: number;
  lowBatchDelayMs: number;
}

const DEFAULT_BATCH_CONFIG: BatchConfig = {
  normalBatchSize: 5,
  lowBatchSize: 10,
  normalBatchDelayMs: 3000,
  lowBatchDelayMs: 5000,
};

const DEFAULT_PRIORITY_RULES: PriorityRule[] = [
  { pattern: '*.conf', priority: 'high', description: '配置文件' },
  { pattern: '*.config.*', priority: 'high', description: '配置文件' },
  { pattern: '*.db', priority: 'high', description: '数据库文件' },
  { pattern: '*.sqlite', priority: 'high', description: '数据库文件' },
  { pattern: '*.json', priority: 'high', description: 'JSON配置文件' },
  { pattern: '*.yaml', priority: 'high', description: 'YAML配置文件' },
  { pattern: '*.yml', priority: 'high', description: 'YAML配置文件' },
  { pattern: '*.env', priority: 'high', description: '环境变量文件' },
  { pattern: '*.doc', priority: 'normal', description: '文档文件' },
  { pattern: '*.docx', priority: 'normal', description: '文档文件' },
  { pattern: '*.pdf', priority: 'normal', description: '文档文件' },
  { pattern: '*.xls', priority: 'normal', description: '表格文件' },
  { pattern: '*.xlsx', priority: 'normal', description: '表格文件' },
  { pattern: '*.txt', priority: 'normal', description: '文本文件' },
  { pattern: '*.tmp', priority: 'low', description: '临时文件' },
  { pattern: '*.temp', priority: 'low', description: '临时文件' },
  { pattern: '*.log', priority: 'low', description: '日志文件' },
  { pattern: '*.cache', priority: 'low', description: '缓存文件' },
];

const PRIORITY_ORDER: Record<PriorityLevel, number> = {
  high: 0,
  normal: 1,
  low: 2,
  ignore: 3,
};

const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  high: '高优先级',
  normal: '普通优先级',
  low: '低优先级',
  ignore: '忽略',
};

export class PriorityQueue extends EventEmitter {
  private queues: Map<PriorityLevel, PriorityQueueEntry[]> = new Map([
    ['high', []],
    ['normal', []],
    ['low', []],
  ]);

  private priorityRules: PriorityRule[] = [];
  private batchConfig: BatchConfig = { ...DEFAULT_BATCH_CONFIG };
  private normalBatchTimer: NodeJS.Timeout | null = null;
  private lowBatchTimer: NodeJS.Timeout | null = null;

  configure(config: SyncConfig): void {
    this.priorityRules = config.priorityRules && config.priorityRules.length > 0
      ? config.priorityRules
      : [...DEFAULT_PRIORITY_RULES];

    if (config.priorityBatchConfig) {
      this.batchConfig = { ...config.priorityBatchConfig };
    }
  }

  enqueue(event: FileChangeEvent): void {
    const priority = this.resolvePriority(event.path);

    if (priority === 'ignore') {
      console.log(`[PriorityQueue] Ignoring change: ${event.path}`);
      return;
    }

    const entry: PriorityQueueEntry = {
      event,
      priority,
      enqueuedAt: Date.now(),
    };

    const queue = this.queues.get(priority)!;
    const existingIndex = queue.findIndex(e => e.event.path === event.path);
    if (existingIndex >= 0) {
      queue[existingIndex] = entry;
    } else {
      queue.push(entry);
    }

    this.emit('enqueued', { priority, event });

    if (priority === 'high') {
      this.emit('highPriorityReady');
    } else if (priority === 'normal') {
      this.scheduleNormalBatch();
    } else if (priority === 'low') {
      this.scheduleLowBatch();
    }

    console.log(`[PriorityQueue] Enqueued ${event.path} as ${priority} priority`);
  }

  dequeue(): PriorityQueueEntry | null {
    for (const level of ['high', 'normal', 'low'] as PriorityLevel[]) {
      const queue = this.queues.get(level)!;
      if (queue.length > 0) {
        const entry = queue.shift()!;
        this.emit('dequeued', { priority: entry.priority, event: entry.event });
        return entry;
      }
    }
    return null;
  }

  dequeueBatch(maxEntries: number = 50): PriorityQueueEntry[] {
    const result: PriorityQueueEntry[] = [];

    const highQueue = this.queues.get('high')!;
    while (highQueue.length > 0 && result.length < maxEntries) {
      result.push(highQueue.shift()!);
    }

    if (result.length >= maxEntries) return result;

    const normalQueue = this.queues.get('normal')!;
    while (normalQueue.length > 0 && result.length < maxEntries) {
      result.push(normalQueue.shift()!);
    }

    if (result.length >= maxEntries) return result;

    const lowQueue = this.queues.get('low')!;
    while (lowQueue.length > 0 && result.length < maxEntries) {
      result.push(lowQueue.shift()!);
    }

    return result;
  }

  dequeueHighPriority(): PriorityQueueEntry[] {
    const queue = this.queues.get('high')!;
    const entries = [...queue];
    queue.length = 0;
    return entries;
  }

  dequeueNormalBatch(): PriorityQueueEntry[] {
    const queue = this.queues.get('normal')!;
    const batchSize = Math.min(this.batchConfig.normalBatchSize, queue.length);
    if (batchSize === 0) return [];
    return queue.splice(0, batchSize);
  }

  dequeueLowBatch(): PriorityQueueEntry[] {
    const queue = this.queues.get('low')!;
    const batchSize = Math.min(this.batchConfig.lowBatchSize, queue.length);
    if (batchSize === 0) return [];
    return queue.splice(0, batchSize);
  }

  getHighPriorityCount(): number {
    return this.queues.get('high')!.length;
  }

  getNormalPriorityCount(): number {
    return this.queues.get('normal')!.length;
  }

  getLowPriorityCount(): number {
    return this.queues.get('low')!.length;
  }

  getTotalCount(): number {
    return this.getHighPriorityCount() + this.getNormalPriorityCount() + this.getLowPriorityCount();
  }

  getStatus(): PriorityQueueStatus {
    const now = Date.now();
    const levels: PriorityLevelStatus[] = (['high', 'normal', 'low'] as PriorityLevel[]).map(priority => {
      const queue = this.queues.get(priority)!;
      const oldestEntry = queue.length > 0 ? queue[0] : null;
      return {
        priority,
        count: queue.length,
        oldestEntryAge: oldestEntry ? now - oldestEntry.enqueuedAt : 0,
        label: PRIORITY_LABELS[priority],
      };
    });

    return {
      totalPending: this.getTotalCount(),
      levels,
      batchConfig: { ...this.batchConfig },
    };
  }

  removeByPath(filePath: string): number {
    let removed = 0;
    for (const [, queue] of this.queues) {
      const before = queue.length;
      const index = queue.findIndex(e => e.event.path === filePath);
      if (index >= 0) {
        queue.splice(index, 1);
        removed += before - queue.length;
      }
    }
    return removed;
  }

  clear(): void {
    this.queues.get('high')!.length = 0;
    this.queues.get('normal')!.length = 0;
    this.queues.get('low')!.length = 0;
    this.clearTimers();
    console.log('[PriorityQueue] Cleared all queues');
  }

  clearTimers(): void {
    if (this.normalBatchTimer) {
      clearTimeout(this.normalBatchTimer);
      this.normalBatchTimer = null;
    }
    if (this.lowBatchTimer) {
      clearTimeout(this.lowBatchTimer);
      this.lowBatchTimer = null;
    }
  }

  resolvePriority(filePath: string): PriorityLevel {
    const basename = path.basename(filePath);

    for (const rule of this.priorityRules) {
      if (this.matchPattern(filePath, basename, rule.pattern)) {
        return rule.priority;
      }
    }

    return 'normal';
  }

  private matchPattern(filePath: string, basename: string, pattern: string): boolean {
    if (!pattern.includes('*') && !pattern.includes('?') && !pattern.includes('[')) {
      return filePath.includes(pattern) || basename === pattern;
    }

    const regex = this.globToRegex(pattern);
    return regex.test(filePath) || regex.test(basename);
  }

  private globToRegex(pattern: string): RegExp {
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '{{GLOBSTAR}}')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]')
      .replace(/\{\{GLOBSTAR\}\}/g, '.*');
    return new RegExp('^' + escaped + '$');
  }

  private scheduleNormalBatch(): void {
    if (this.normalBatchTimer) return;
    const queue = this.queues.get('normal')!;
    if (queue.length >= this.batchConfig.normalBatchSize) {
      this.emit('normalBatchReady');
      return;
    }
    this.normalBatchTimer = setTimeout(() => {
      this.normalBatchTimer = null;
      if (this.queues.get('normal')!.length > 0) {
        this.emit('normalBatchReady');
      }
    }, this.batchConfig.normalBatchDelayMs);
  }

  private scheduleLowBatch(): void {
    if (this.lowBatchTimer) return;
    const queue = this.queues.get('low')!;
    if (queue.length >= this.batchConfig.lowBatchSize) {
      this.emit('lowBatchReady');
      return;
    }
    this.lowBatchTimer = setTimeout(() => {
      this.lowBatchTimer = null;
      if (this.queues.get('low')!.length > 0) {
        this.emit('lowBatchReady');
      }
    }, this.batchConfig.lowBatchDelayMs);
  }

  static getDefaultPriorityRules(): PriorityRule[] {
    return [...DEFAULT_PRIORITY_RULES];
  }

  static getDefaultBatchConfig(): BatchConfig {
    return { ...DEFAULT_BATCH_CONFIG };
  }
}

export const priorityQueue = new PriorityQueue();
