import { useState, useEffect } from 'react';
import { configApi } from '../api';
import { SyncConfig, PriorityRule, PriorityLevel } from '../types';

export default function Config() {
  const [config, setConfig] = useState<SyncConfig | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newPattern, setNewPattern] = useState('');
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRulePriority, setNewRulePriority] = useState<PriorityLevel>('normal');
  const [newRuleDescription, setNewRuleDescription] = useState('');

  useEffect(() => {
    loadConfig();
  }, []);

  async function loadConfig() {
    const data = await configApi.get();
    setConfig(data);
  }

  async function handleSave() {
    if (!config) return;
    
    setSaving(true);
    try {
      await configApi.update(config);
      setEditing(false);
      alert('配置已保存，同步服务已重启');
    } catch (error: any) {
      alert('保存失败: ' + error.message);
    } finally {
      setSaving(false);
    }
  }

  function handleChange(field: keyof SyncConfig, value: any) {
    if (!config) return;
    setConfig({ ...config, [field]: value });
  }

  function handleAddPattern() {
    if (!config || !newPattern.trim()) return;
    if (config.ignoredPatterns.includes(newPattern.trim())) {
      alert('该模式已存在');
      return;
    }
    setConfig({
      ...config,
      ignoredPatterns: [...config.ignoredPatterns, newPattern.trim()]
    });
    setNewPattern('');
  }

  function handleRemovePattern(pattern: string) {
    if (!config) return;
    setConfig({
      ...config,
      ignoredPatterns: config.ignoredPatterns.filter(p => p !== pattern)
    });
  }

  function handleAddPriorityRule() {
    if (!config || !newRulePattern.trim()) return;
    if (config.priorityRules.some(r => r.pattern === newRulePattern.trim())) {
      alert('该规则模式已存在');
      return;
    }
    const newRule: PriorityRule = {
      pattern: newRulePattern.trim(),
      priority: newRulePriority,
      description: newRuleDescription.trim() || undefined,
    };
    setConfig({
      ...config,
      priorityRules: [...config.priorityRules, newRule]
    });
    setNewRulePattern('');
    setNewRulePriority('normal');
    setNewRuleDescription('');
  }

  function handleRemovePriorityRule(pattern: string) {
    if (!config) return;
    setConfig({
      ...config,
      priorityRules: config.priorityRules.filter(r => r.pattern !== pattern)
    });
  }

  function handleUpdatePriorityRule(pattern: string, field: keyof PriorityRule, value: any) {
    if (!config) return;
    setConfig({
      ...config,
      priorityRules: config.priorityRules.map(r =>
        r.pattern === pattern ? { ...r, [field]: value } : r
      )
    });
  }

  function handleBatchConfigChange(field: string, value: number) {
    if (!config) return;
    setConfig({
      ...config,
      priorityBatchConfig: {
        ...config.priorityBatchConfig,
        [field]: value,
      }
    });
  }

  function getPriorityBadgeClass(priority: PriorityLevel): string {
    switch (priority) {
      case 'high': return 'badge-danger';
      case 'normal': return 'badge-warning';
      case 'low': return 'badge-success';
      case 'ignore': return 'badge-info';
      default: return 'badge-info';
    }
  }

  function getPriorityLabel(priority: PriorityLevel): string {
    switch (priority) {
      case 'high': return '高';
      case 'normal': return '普通';
      case 'low': return '低';
      case 'ignore': return '忽略';
      default: return priority;
    }
  }

  if (!config) {
    return (
      <div className="loading">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>⚙️ 同步配置</h2>
        <div style={{ display: 'flex', gap: '8px' }}>
          {editing ? (
            <>
              <button
                className="btn btn-secondary"
                onClick={() => { loadConfig(); setEditing(false); }}
                disabled={saving}
              >
                取消
              </button>
              <button
                className="btn btn-primary"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? '保存中...' : '💾 保存配置'}
              </button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={() => setEditing(true)}>
              ✏️ 编辑配置
            </button>
          )}
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>源目录路径</label>
          <input
            type="text"
            value={config.sourceDir}
            onChange={(e) => handleChange('sourceDir', e.target.value)}
            disabled={!editing}
          />
        </div>
        <div className="form-group">
          <label>目标目录路径</label>
          <input
            type="text"
            value={config.targetDir}
            onChange={(e) => handleChange('targetDir', e.target.value)}
            disabled={!editing}
          />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>同步间隔 (毫秒)</label>
          <input
            type="number"
            value={config.syncInterval}
            onChange={(e) => handleChange('syncInterval', parseInt(e.target.value) || 5000)}
            disabled={!editing}
            min="1000"
          />
        </div>
        <div className="form-group">
          <label>冲突解决策略</label>
          <select
            value={config.conflictStrategy}
            onChange={(e) => handleChange('conflictStrategy', e.target.value)}
            disabled={!editing}
          >
            <option value="manual">手动解决（推荐）</option>
            <option value="latest">保留最新版本</option>
            <option value="source">始终保留源目录版本</option>
            <option value="target">始终保留目标目录版本</option>
          </select>
        </div>
      </div>

      <div className="form-group">
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="checkbox"
            checked={config.autoResolve}
            onChange={(e) => handleChange('autoResolve', e.target.checked)}
            disabled={!editing}
          />
          自动解决冲突（不推荐，可能导致数据丢失）
        </label>
      </div>

      <div className="form-group">
        <label>忽略的文件/目录模式</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          {config.ignoredPatterns.map((pattern) => (
            <span
              key={pattern}
              className="badge badge-info"
              style={{ padding: '8px 12px', fontSize: '13px' }}
            >
              {pattern}
              {editing && (
                <span
                  onClick={() => handleRemovePattern(pattern)}
                  style={{
                    marginLeft: '8px',
                    cursor: 'pointer',
                    fontWeight: 'bold'
                  }}
                >
                  ×
                </span>
              )}
            </span>
          ))}
        </div>
        {editing && (
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              placeholder="添加忽略模式，如 node_modules 或 *.tmp"
              onKeyPress={(e) => e.key === 'Enter' && handleAddPattern()}
            />
            <button className="btn btn-secondary" onClick={handleAddPattern}>
              添加
            </button>
          </div>
        )}
      </div>

      <div className="form-group" style={{ marginTop: '20px' }}>
        <label style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px', display: 'block' }}>
          🏷️ 优先级调度规则
        </label>
        <table className="table" style={{ marginBottom: '12px' }}>
          <thead>
            <tr>
              <th>匹配模式</th>
              <th>优先级</th>
              <th>说明</th>
              {editing && <th>操作</th>}
            </tr>
          </thead>
          <tbody>
            {config.priorityRules.map((rule) => (
              <tr key={rule.pattern}>
                <td style={{ fontFamily: 'Consolas, monospace', fontSize: '13px' }}>
                  {rule.pattern}
                </td>
                <td>
                  {editing ? (
                    <select
                      value={rule.priority}
                      onChange={(e) => handleUpdatePriorityRule(rule.pattern, 'priority', e.target.value as PriorityLevel)}
                      style={{ fontSize: '12px', padding: '2px 6px' }}
                    >
                      <option value="high">高优先级</option>
                      <option value="normal">普通优先级</option>
                      <option value="low">低优先级</option>
                      <option value="ignore">忽略</option>
                    </select>
                  ) : (
                    <span className={`badge ${getPriorityBadgeClass(rule.priority)}`}>
                      {getPriorityLabel(rule.priority)}
                    </span>
                  )}
                </td>
                <td style={{ fontSize: '12px', color: '#718096' }}>
                  {editing ? (
                    <input
                      type="text"
                      value={rule.description || ''}
                      onChange={(e) => handleUpdatePriorityRule(rule.pattern, 'description', e.target.value)}
                      placeholder="描述"
                      style={{ fontSize: '12px', padding: '2px 6px', width: '100%' }}
                    />
                  ) : (
                    rule.description || '-'
                  )}
                </td>
                {editing && (
                  <td>
                    <button
                      className="btn btn-danger"
                      style={{ padding: '2px 8px', fontSize: '12px' }}
                      onClick={() => handleRemovePriorityRule(rule.pattern)}
                    >
                      删除
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {editing && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="form-group" style={{ margin: 0, flex: '1', minWidth: '150px' }}>
              <label style={{ fontSize: '12px' }}>匹配模式</label>
              <input
                type="text"
                value={newRulePattern}
                onChange={(e) => setNewRulePattern(e.target.value)}
                placeholder="如 *.conf"
                onKeyPress={(e) => e.key === 'Enter' && handleAddPriorityRule()}
              />
            </div>
            <div className="form-group" style={{ margin: 0, minWidth: '120px' }}>
              <label style={{ fontSize: '12px' }}>优先级</label>
              <select
                value={newRulePriority}
                onChange={(e) => setNewRulePriority(e.target.value as PriorityLevel)}
              >
                <option value="high">高优先级</option>
                <option value="normal">普通优先级</option>
                <option value="low">低优先级</option>
                <option value="ignore">忽略</option>
              </select>
            </div>
            <div className="form-group" style={{ margin: 0, flex: '1', minWidth: '100px' }}>
              <label style={{ fontSize: '12px' }}>说明</label>
              <input
                type="text"
                value={newRuleDescription}
                onChange={(e) => setNewRuleDescription(e.target.value)}
                placeholder="描述"
                onKeyPress={(e) => e.key === 'Enter' && handleAddPriorityRule()}
              />
            </div>
            <button className="btn btn-secondary" onClick={handleAddPriorityRule} style={{ height: '36px' }}>
              添加规则
            </button>
          </div>
        )}
      </div>

      <div className="form-group" style={{ marginTop: '20px' }}>
        <label style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px', display: 'block' }}>
          ⚡ 批量处理配置
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div className="form-group">
            <label>普通优先级批量大小</label>
            <input
              type="number"
              value={config.priorityBatchConfig.normalBatchSize}
              onChange={(e) => handleBatchConfigChange('normalBatchSize', parseInt(e.target.value) || 5)}
              disabled={!editing}
              min="1"
            />
          </div>
          <div className="form-group">
            <label>低优先级批量大小</label>
            <input
              type="number"
              value={config.priorityBatchConfig.lowBatchSize}
              onChange={(e) => handleBatchConfigChange('lowBatchSize', parseInt(e.target.value) || 10)}
              disabled={!editing}
              min="1"
            />
          </div>
          <div className="form-group">
            <label>普通优先级批量延迟 (毫秒)</label>
            <input
              type="number"
              value={config.priorityBatchConfig.normalBatchDelayMs}
              onChange={(e) => handleBatchConfigChange('normalBatchDelayMs', parseInt(e.target.value) || 3000)}
              disabled={!editing}
              min="500"
            />
          </div>
          <div className="form-group">
            <label>低优先级批量延迟 (毫秒)</label>
            <input
              type="number"
              value={config.priorityBatchConfig.lowBatchDelayMs}
              onChange={(e) => handleBatchConfigChange('lowBatchDelayMs', parseInt(e.target.value) || 5000)}
              disabled={!editing}
              min="1000"
            />
          </div>
        </div>
      </div>

      <div style={{ padding: '16px', background: '#f7fafc', borderRadius: '8px', marginTop: '16px' }}>
        <h4 style={{ marginBottom: '8px', color: '#4a5568' }}>💡 配置说明</h4>
        <ul style={{ fontSize: '13px', color: '#718096', paddingLeft: '20px' }}>
          <li><strong>同步间隔</strong>: 检测到文件变化后等待多久开始同步，默认 5000ms (5秒)</li>
          <li><strong>忽略模式</strong>: 支持目录名（如 node_modules）和通配符（如 *.log）</li>
          <li><strong>冲突策略</strong>: 建议使用"手动解决"以避免意外数据丢失</li>
          <li><strong>自动解决</strong>: 仅在完全信任自动策略时启用，可能覆盖重要修改</li>
          <li><strong>优先级规则</strong>: 支持通配符匹配（如 *.conf, *.db, **/*.log），高优先级文件立即同步，普通优先级批量处理，低优先级延迟批量，忽略级别不同步</li>
          <li><strong>批量大小</strong>: 普通/低优先级队列累积到指定数量后批量执行，减少 IO 开销</li>
          <li><strong>批量延迟</strong>: 队列未满时的最长等待时间，超时后即使未满也会执行</li>
        </ul>
      </div>
    </div>
  );
}
