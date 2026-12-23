// ============================================================
// V2 H5 纯模板渲染器
// 业务清单、分类、汇总、空态与节点可见性全部由 h5_export.display 下发。
// 这里只保留通用组件、纯格式化、页签/搜索/导航和自动刷新。
// ============================================================

let D = null;
let U = {};
const $ = id => document.getElementById(id);
const has = v => v !== null && v !== undefined && v !== '';

const STATUS_KEYS = { '🔴': 'ui_status_action', '⚠️': 'ui_status_watch', '🟢': 'ui_status_normal', '🟡': 'ui_status_hint', '💰': 'ui_status_cash' };
const statusText = v => String(v ?? '').replace(/🔴|⚠️|🟢|🟡|💰/g, c => U[STATUS_KEYS[c]] || c);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => !has(v) || !Number.isFinite(Number(v)) ? '—' : `${Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}${U.ui_unit_yuan || ''}`;
const pct = v => !has(v) || !Number.isFinite(Number(v)) ? '—' : `${Number(v).toFixed(2)}%`;
const dateText = v => has(v) ? String(v) : (U.ui_date_unrecorded || '');
const dateTimeText = v => has(v) ? String(v).replace('T', ' ').replace(/(\d{2}:\d{2}):\d{2}$/, '$1') : '';
// 时间轴日期统一带年份：避免 04-17 被误读成本年，也避免同一轴上年份口径不一致。
const timelineDate = v => {
  const s = String(v || '');
  if (!s) return '';
  return s.length >= 10 ? s.slice(0, 10) : s;
};

// 显示值是引擎投影中的格式化指令，不含任何业务判定。
function formatCell(cell) {
  if (Array.isArray(cell)) return cell.map(formatCell).join('');
  if (!has(cell)) return '—';
  if (typeof cell !== 'object') return esc(cell);
  if (!Object.prototype.hasOwnProperty.call(cell, 'value')) return esc(cell);
  const value = cell.value;
  if (Array.isArray(value)) return value.map(formatCell).join('');
  // 引擎组合显示值可能嵌套一层格式化指令；纯递归展开，禁止把对象直接显示为[object Object]。
  if (value && typeof value === 'object') return formatCell(value);
  switch (cell.format) {
    case 'money': return money(value);
    case 'pct': return pct(value);
    case 'score': return `${esc(value)}${esc(U.ui_unit_score)}`;
    case 'date': return esc(dateText(value));
    case 'datetime': return esc(dateTimeText(value));
    case 'period': {
      const period = value || {};
      return `${esc(dateTimeText(period.from))} ${esc(U.ui_range_sep || '')} ${esc(dateTimeText(period.to))}`;
    }
    default: return esc(value);
  }
}

function badge(spec) {
  return `<span class="badge ${esc(spec.kind || 'muted')}">${typeof spec.text === 'object' ? formatCell(spec.text) : esc(statusText(spec.text || '—'))}</span>`;
}

function renderChildren(children) {
  return (children || []).map(renderNode).join('');
}

function renderFundRows(rows) {
  return (rows || []).map(row => {
    const badges = (row.badges || []).map(badge).join(' ');
    const lines = (row.lines || []).map(line => `<div class="fund-numbers">${formatCell(line)}</div>`).join('');
    const detail = row.detail ? `<p class="${esc(row.detail_style || 'lead')}">${esc(row.detail)}</p>` : '';
    const amount = row.amount ? `<div class="action-amount">${formatCell(row.amount)}</div>` : '';
    return `<div class="fund-row"><div class="fund-top"><strong>${esc(row.name || '')}${row.code ? `<small> ${esc(row.code)}</small>` : ''}</strong><span>${badges}</span>${amount}</div>${lines}${detail}</div>`;
  }).join('');
}

function renderFundOperationsTable(node) {
  const headers = node.headers || [];
  const head = headers.map(label => `<th scope="col">${esc(label)}</th>`).join('');
  const actionCells = row => ['regular', 'addon', 'conversion'].map(key => {
    const cell = row[key] || {};
    return `<td class="action-cell">${esc(cell.compact_display || cell.display || '—')}</td>`;
  }).join('');
  const funds = (node.role_groups || []).map(group => {
    const heading = `<tr class="role-heading-row"><th scope="rowgroup">${esc(group.role_label)}${group.fund_count ? `（${esc(group.fund_count)}${esc(U.ui_fund_count_unit || '')}）` : ''}</th><td class="erp-cell">${esc(group.erp_amount)}</td><td class="role-heading-detail" colspan="4">${esc(group.detail)}</td></tr>`;
    const members = (group.rows || []).map(row =>
      `<tr class="fund-main"><th scope="row" colspan="2">${esc(row.fund_name)}</th>${actionCells(row)}<td class="fund-note-cell">${esc(row.detail)}</td></tr>`).join('');
    return heading + members;
  }).join('');
  const total = node.total_summary ? `<tr class="grand-total-row"><th scope="row">${esc(node.total_summary.label)}（${esc(node.total_summary.fund_count)}${esc(U.ui_fund_count_unit || '')}）</th><td class="erp-cell">${esc(node.total_summary.erp_amount)}</td>${actionCells(node.total_summary)}<td class="summary-detail">${esc(node.total_summary.detail)}</td></tr>` : '';
  return `<section class="operations-table-shell"><div class="operations-table-wrap"><table class="operations-table" aria-label="${esc(U.ui_aria_operations || '')}"><colgroup><col class="col-fund"><col class="col-erp"><col class="col-action"><col class="col-action"><col class="col-action"><col class="col-note"></colgroup><thead><tr>${head}</tr></thead><tbody>${funds}${total}</tbody></table></div></section>`;
}

function renderDailyFundOperationsTable(node) {
  const headers = node.headers || [];
  const head = headers.map(label => `<th scope="col">${esc(label)}</th>`).join('');
  const holdingCell = row => `<td class="erp-cell">${esc(row.holding_amount ?? row.erp_amount ?? '—')}</td>`;
  // 【2026-12-05 用户指出】日档必须显示本周定投（含暂停原因），
  // 否则卫星已停定投在 H5 上看不出来。
  const regularCell = row => {
    const reg = row.regular || {};
    const txt = reg.compact_display || reg.display || '—';
    const tone = reg.tone ? ` ${esc(reg.tone)}` : '';
    return `<td class="action-cell"><span class="num${tone}">${esc(txt)}</span></td>`;
  };
  const reduceCell = row => `<td class="action-cell">${esc((row.reduce || {}).compact_display || (row.reduce || {}).display || '—')}</td>`;
  const funds = (node.role_groups || []).map(group => {
    const heading = `<tr class="role-heading-row"><th scope="rowgroup">${esc(group.role_label)}${group.fund_count ? `（${esc(group.fund_count)}${esc(U.ui_fund_count_unit || '')}）` : ''}</th>${holdingCell(group)}<td class="action-cell">—</td><td class="role-heading-detail" colspan="2">${esc(group.detail)}</td></tr>`;
    const members = (group.rows || []).map(row =>
      `<tr class="fund-main"><th scope="row">${esc(row.fund_name)}</th>${holdingCell(row)}${regularCell(row)}${reduceCell(row)}<td class="fund-note-cell">${esc(row.detail)}</td></tr>`).join('');
    return heading + members;
  }).join('');
  const total = node.total_summary ? `<tr class="grand-total-row"><th scope="row">${esc(node.total_summary.label)}（${esc(node.total_summary.fund_count)}${esc(U.ui_fund_count_unit || '')}）</th>${holdingCell(node.total_summary)}<td class="action-cell">—</td>${reduceCell(node.total_summary)}<td class="summary-detail">${esc(node.total_summary.detail)}</td></tr>` : '';
  return `<section class="operations-table-shell"><div class="operations-table-wrap"><table class="operations-table daily-operations-table" aria-label="${esc(U.ui_aria_daily || '')}"><colgroup><col class="daily-col-fund"><col class="daily-col-erp"><col class="daily-col-action"><col class="daily-col-action"><col class="daily-col-note"></colgroup><thead><tr>${head}</tr></thead><tbody>${funds}${total}</tbody></table></div></section>`;
}

function renderChecks(items) {
  return (items || []).map(item => {
    const metrics = (item.metrics || []).map(metric => `<span class="check-metric"><span>${esc(metric.label || '')}</span><strong class="num ${esc(metric.tone || 'info')}">${formatCell(metric.value)}</strong></span>`).join('');
    return `<div class="check-item"><div class="money-row"><span>${esc(item.name || '')}</span>${badge({ text: item.status, kind: item.status_kind })}</div><p class="lead">${esc(item.detail || '')}</p>${metrics ? `<div class="check-metrics">${metrics}</div>` : ''}</div>`;
  }).join('');
}

function renderWorkflow(node) {
  const flows = node.flows || [];
  window.__bandActiveFlow = window.__bandActiveFlow || {};
  const selectedId = window.__bandActiveFlow[node.band];
  const flow = flows.find(item => item.id === selectedId) || flows[0];
  if (!flow) return '';
  const tabs = node.compact_heading ? `<div class="band-flow-tabs">${flows.map(item => `<button type="button" class="${item.id === flow.id ? 'active' : ''}" data-band-flow="${esc(item.id)}" data-band="${esc(node.band)}"><strong>${esc(item.title)}</strong><span>${esc(item.tab_state)}</span></button>`).join('')}</div>` : '';
  const heading = node.compact_heading
    ? `<div class="flow-progress-line">${esc(flow.progress)}</div>`
    : `<div class="band-flow-head"><div><strong>${esc(flow.title)}</strong><span>${esc(flow.progress)}</span></div>${badge({ text: flow.state_label, kind: flow.tone })}</div>`;
  const steps = (flow.steps || []).map((step, index) => `<div class="compact-step ${esc(step.status)}"><span class="workflow-index">${index + 1}</span><div><strong>${esc(step.name)}</strong><em>${esc(step.status_label || step.status)}</em></div></div>`).join('');
  const current = flow.current_detail ? `<div class="flow-current-detail ${esc(flow.current_detail.kind)}"><strong>${esc(flow.current_detail.label)}</strong><p>${esc(flow.current_detail.text)}</p></div>` : '';
  const times = (flow.time_rows || []).map(row => `<div class="flow-next-review"><span>${esc(row.label)}</span><strong>${formatCell(row.value)}</strong></div>`).join('');
  return `${tabs}${heading}<div class="compact-steps">${steps}</div>${current}${times}`;
}

function renderMonthlyFundOperationsTable(node) {
  const head = (node.headers || []).map(label => `<th scope="col">${esc(label)}</th>`).join('');
  const groups = (node.role_groups || []).map(group => {
    const heading = `<tr class="role-heading-row"><th scope="row">${esc(group.role_label || group.label || '')}（${group.fund_count || 0}${esc(U.ui_fund_count_unit || '')}）</th><td class="erp-cell">${esc(group.erp_amount ?? '—')}</td><td colspan="3" class="role-allocation-note">${esc(group.detail || '')}</td></tr>`;
    const funds = (group.rows || []).map(row => `<tr class="fund-row fund-main"><th colspan="2" scope="row">${esc(row.fund_name || '')}</th><td class="action-cell">${esc((row.month_end || {}).compact_display || '—')}</td><td class="action-cell">${esc((row.cash_inflow || {}).compact_display || '—')}</td><td class="fund-note-cell">${esc(row.detail || '—')}</td></tr>`).join('');
    return heading + funds;
  }).join('');
  const total = node.total_summary || {};
  const footer = `<tr class="fund-row grand-total-row"><th scope="row">${esc(total.label || '')}（${total.fund_count || 0}${esc(U.ui_fund_count_unit || '')}）</th><td class="erp-cell">${esc(total.erp_amount ?? '—')}</td><td class="action-cell">${esc((total.month_end || {}).compact_display || '—')}</td><td class="action-cell">${esc((total.cash_inflow || {}).compact_display || '—')}</td><td class="fund-note-cell">${esc(total.detail || '')}</td></tr>`;
  return `<div class="operations-table-shell"><div class="operations-table-wrap"><table class="operations-table monthly-operations-table"><colgroup><col class="monthly-col-fund"><col class="monthly-col-erp"><col class="monthly-col-close"><col class="monthly-col-inflow"><col class="monthly-col-note"></colgroup><thead><tr>${head}</tr></thead><tbody>${groups}${footer}</tbody></table></div><p class="table-caption">${esc(node.amount_rule || '')}</p></div>`;
}

function renderQuarterFundOperationsTable(node) {
  const headers = (node.headers || []).map(label => `<th scope="col">${esc(label)}</th>`).join('');
  const rows = node.rows || [];
  const groups = (node.role_groups || node.status_groups || []).map(group => {
    const members = group.fund_codes || [];
    const heading = `<tr class="role-heading-row"><th colspan="5" scope="rowgroup">${esc(group.status)}（${esc(group.fund_count)}${esc(U.ui_fund_count_unit || '')}）<span class="role-heading-detail">${esc(group.detail || '')}</span></th></tr>`;
    const body = members.map(code => {
      const row = rows.find(item => item.fund_code === code) || {};
      const detail = (row.detail_lines || []).filter(Boolean).map(esc).join('<br>');
      return `<tr class="fund-main"><th scope="row">${esc(row.display_name || row.fund_name || code)}</th><td>${esc(row.role_label || '—')}</td><td>${esc(row.status_display || row.status || '—')}</td><td>${esc(row.score_display || '—')}</td><td class="fund-note-cell">${detail}</td></tr>`;
    }).join('');
    return heading + body;
  }).join('');
  const total = node.total_summary || {};
  const footer = `<tr class="fund-row grand-total-row"><th scope="row">${esc(total.label || U.ui_total || '')}</th><td colspan="4" class="summary-detail">${esc(total.detail || '')}</td></tr>`;
  return `<div class="operations-table-shell"><div class="operations-table-wrap"><table class="operations-table quarter-operations-table"><colgroup><col class="quarter-col-fund"><col class="quarter-col-role"><col class="quarter-col-status"><col class="quarter-col-score"><col class="quarter-col-note"></colgroup><thead><tr>${headers}</tr></thead><tbody>${groups}${footer}</tbody></table></div></div>`;
}

function renderQuarterCandidateTable(node) {
  const meta = (label, value) => `<div class="candidate-meta-item"><em>${esc(label)}</em><span>${esc(value || '—')}</span></div>`;
  const cards = (node.rows || []).map(row => {
    const statusKind = row.status_tone || 'warn';
    const filterStatus = statusKind === 'ok' ? 'pass' : 'fail';
    return `<article class="candidate-card" data-candidate-status="${filterStatus}">
      <div class="candidate-head">
        <div class="candidate-name">${esc(row.fund_name || '—')}</div>
        <div class="candidate-valuation">${esc(row.valuation || '—')}</div>
      </div>
      <div class="candidate-meta">
        ${meta(U.ui_candidate_scale, row.scale)}
        ${meta(U.ui_candidate_fee, row.fee)}
        ${meta(U.ui_candidate_lifecycle, row.lifecycle)}
        ${meta(U.ui_candidate_next, row.next_review)}
      </div>
      <div class="candidate-status">${badge({ text: row.status || '—', kind: statusKind })}</div>
      <p class="candidate-reason">${esc(row.pending || '—')}</p>
    </article>`;
  }).join('');
  const filter = `<div class="candidate-filter" role="group" aria-label="${esc(U.ui_candidate_filter || '')}">
    <button type="button" class="active" data-candidate-filter="all">${esc(U.ui_candidate_filter_all || '')}</button>
    <button type="button" data-candidate-filter="pass">${esc(U.ui_candidate_filter_pass || '')}</button>
    <button type="button" data-candidate-filter="fail">${esc(U.ui_candidate_filter_fail || '')}</button>
  </div>`;
  return `<div class="candidate-section">${filter}<div class="candidate-list">${cards}</div></div>`;
}

function renderNode(node) {
  if (!node) return '';
  switch (node.type) {
    case 'hero': {
      const subs = (node.sub || []).map(it =>
        `<div class="hero-sub"><span>${esc(it.label || '')}</span><strong>${formatCell(it.value)}</strong></div>`).join('');
      return `<div class="hero"><div class="hero-label">${esc(node.label || '')}</div>`
        + `<div class="hero-value">${formatCell(node.value)}</div>`
        + `<div class="hero-subs">${subs}</div></div>`;
    }
    case 'alloc_bar': {
      const segs = (node.segments || []).filter(it => Number(it.pct) > 0)
        .map(it => `<i class="alloc-seg seg-${esc(it.key || '')}" style="width:${Number(it.pct).toFixed(1)}%"></i>`).join('');
      const legend = (node.segments || []).map(it =>
        `<span class="alloc-legend-item"><i class="alloc-dot seg-${esc(it.key || '')}"></i>${esc(it.label || '')} ${esc(String(it.pct || 0))}%</span>`).join('');
      return `<div class="alloc-bar">${segs}</div><div class="alloc-legend">${legend}</div>`;
    }
    case 'card':
      return `<div class="card ${esc(node.kind || '')}">${node.title ? `<h2>${esc(node.title)}</h2>` : ''}${renderChildren(node.children)}</div>`;
    case 'details':
      return `<details><summary>${esc(node.summary)}</summary>${renderChildren(node.children)}</details>`;
    case 'empty':
      return `<div class="empty">${node.title ? `<div class="empty-title">${esc(node.title)}</div>` : ''}${esc(node.note || '')}</div>`;
    case 'text':
      return `<p class="${esc(node.style || 'muted')}">${esc(node.text || '')}</p>`;
    case 'kv': {
      // 语义色修正：文本型"正面状态"(安全区/预算内/无需减仓)用绿，不用 A股"涨红"；
      // 数值 0 用中性灰（如回撤 0.00% 不该标红）。
      let tone = node.tone || '';
      const pick = v => (v && typeof v === 'object' && 'value' in v) ? pick(v.value) : v;
      const raw = pick(node.value);
      const isNum = typeof raw === 'number';
      if (isNum && raw === 0) tone = 'zero';
      else if (!isNum && tone === 'pos') tone = 'ok';
      return `<div class="money-row"><span>${esc(node.label)}${node.note ? `<small> ${esc(node.note)}</small>` : ''}</span><strong class="num ${esc(tone)}">${formatCell(node.value)}</strong></div>`;
    }
    case 'metrics':
      return `<div class="metric-grid">${(node.items || []).map(item => `<div class="metric ${esc(item.tone || '')}"><div class="metric-label">${esc(item.label)}</div><div class="metric-value ${esc(item.tone || '')}">${formatCell(item.value)}</div></div>`).join('')}</div>`;
    case 'table': {
      const aligns = node.aligns || [];
      const head = (node.headers || []).map((label, index) => `<th${aligns[index] ? ` style="text-align:${esc(aligns[index])}"` : ''}>${esc(label)}</th>`).join('');
      const rows = (node.rows || []).map(row => `<tr>${row.map((cell, index) => `<td${aligns[index] ? ` style="text-align:${esc(aligns[index])}"` : ''}>${formatCell(cell)}</td>`).join('')}</tr>`).join('');
      return `<div class="table-scroll ${esc(node.class_name || '')}" tabindex="0" role="region" aria-label="${esc(U.ui_aria_table || '')}"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    case 'fund_rows':
      return renderFundRows(node.rows);
    case 'fund_operations_table':
      return renderFundOperationsTable(node);
    case 'daily_fund_operations_table':
      return renderDailyFundOperationsTable(node);
    case 'monthly_fund_operations_table':
      return renderMonthlyFundOperationsTable(node);
    case 'quarter_fund_operations_table':
      return renderQuarterFundOperationsTable(node);
    case 'quarter_candidate_table':
      return renderQuarterCandidateTable(node);
    case 'pending':
      return `<div class="decision-blockers"><strong>${esc(node.title)}</strong><ul>${(node.items || []).map(item => `<li>${esc(item)}</li>`).join('')}</ul></div>`;
    case 'check_groups': {
      const normal = (node.normal || []).length ? `<details class="check-normal-rest"><summary>${esc(node.normal_title)}</summary>${renderChecks(node.normal)}</details>` : '';
      return renderChecks(node.attention) + normal;
    }
    case 'workflow':
      return renderWorkflow(node);
    case 'parameter_node':
      return `<details class="parameter-node"><summary><strong>${esc(node.title)}</strong><em>${esc(node.state_label)}</em></summary>${renderChildren(node.children)}</details>`;
    default:
      // R2019：未知节点类型以前兜底成「等待引擎生成行动结论」——那是行动页空态文案，
      // 数据里多一个新节点（如 hero/alloc_bar）而客户端还是旧 app.js 时，页面会满屏
      // 显示「等待引擎生成行动结论」，误导成"引擎没出结论"。改为留痕跳过，不编文案。
      console.warn('unknown node type:', node.type);
      return '';
  }
}

function renderBandHeader(header) {
  const times = renderChildren(header.time_rows);
  return `<div class="card accent"><h1 style="font-size:var(--fs-lg)">${esc(header.title || '')}</h1><div class="muted">${badge({ text: header.state_label, kind: header.state_kind })} ${esc(U.ui_base || '')} ${esc(dateText(header.base_date))}</div>${header.run_notice ? `<p class="status-banner live">${esc(header.run_notice)}</p>` : ''}${times ? `<div class="muted">${times}</div>` : ''}${header.legend ? `<p class="muted" style="font-size:var(--fs-xs);margin:4px 0 0">${esc(header.legend)}</p>` : ''}</div>`;
}

function renderRetirement(display) {
  if (!display) return `<div class="empty">${esc(U.ui_action_contract_missing || '')}</div>`;
  const header = display.header || {};
  return `<div class="card accent"><h1 style="font-size:var(--fs-lg)">${esc(header.title || '')}</h1><div class="muted">${esc(header.base_label || dateText(header.base_date))}</div></div>${renderChildren(display.children)}`;
}

function renderAppHeader(header) {
  return `<div class="app-page-heading"><div><h1>${esc(header.title || '')}</h1>${header.subtitle ? `<p>${esc(header.subtitle)}</p>` : ''}</div><span>${esc(header.base_label || dateText(header.base_date))}</span></div>`;
}

function renderAppMeta(items) {
  const rows = (items || []).filter(Boolean).map(item => `<div class="app-meta-item"><span>${esc(item.label || '')}</span><strong class="${esc(item.tone || '')}">${formatCell(item.value)}</strong></div>`).join('');
  return rows ? `<div class="app-meta-grid">${rows}</div>` : '';
}

function appCardInner(card) {
  // R1005：状态位=单一动作名词；金额+持有市值并入副标题行（用户口径：与基金代码同一行）
  const _stList = (card.lifecycle_status && card.lifecycle_status.text) ? [card.lifecycle_status]
                : ((card.actions && card.actions.length) ? card.actions : (card.status && card.status.text ? [card.status] : []));
  // R1403：风险标签直接挂在标题行，用户不用展开就能看到哪只带风险
  const _riskTag = card.risk_level
    ? `<span class="risk-tag ${esc(card.risk_level)}" title="${esc((card.risk_items || []).join('、'))}">${esc(card.risk_level === 'red' ? (U.ui_fund_risk_tag) : (U.ui_fund_risk_tag_warn))}</span>`
    : '';
  const status = _riskTag + _stList.map(s => badge({ text: s.text, kind: s.kind })).join(' ');
  const amtInline = card.amount
    ? `<span class="app-card-amount-inline ${esc((card.amount.tone || card.tone) || '')}">${formatCell(card.amount)}</span>`
    : '';
  const amtLabel = card.amount_label ? `<span class="app-card-amtlabel-inline">${esc(card.amount_label)}</span>` : '';
  const _subParts = card.amount_first
    ? [amtInline, amtLabel, card.subtitle ? esc(card.subtitle) : '']
    : [card.subtitle ? esc(card.subtitle) : '', amtInline, amtLabel];
  const sub = _subParts.filter(Boolean).join('<span class="app-card-sub-dot">·</span>');
  const tli = renderTimelineInline(card.timelines);
  return `<div class="app-card-title-row"><div class="app-card-name"><strong>${esc(card.title || '')}</strong>${sub ? `<span class="app-card-sub">${sub}</span>` : ''}</div>${status}</div>${tli ? `<div class="app-card-value-row">${tli}</div>` : ''}`;
}

function renderAppCard(card) {
  const ha = card.has_action ? '1' : '0';
  const ak = esc(card.action_key || '');
  const body = `${card.detail ? `<p class="app-card-detail">${esc(card.detail)}</p>` : ''}${renderAppMeta(card.meta)}`;
  if (!card.collapsible) {
    return `<article class="app-card ${esc(card.tone || 'info')}" id="${esc(card.id || '')}" data-has-action="${ha}" data-action-key="${ak}" data-risk="${esc(card.risk_level || '')}">${appCardInner(card)}${body}</article>`;
  }
  const reasons = (card.reasons || []).map(reason => `<li>${esc(reason)}</li>`).join('');
  // R1002：时间轴已移到金额右侧（appCardInner 内），折叠里不再重复
  return `<details class="app-card app-action-card ${esc(card.tone || 'info')}" id="${esc(card.id || '')}" data-has-action="${ha}" data-action-key="${ak}" data-risk="${esc(card.risk_level || '')}"><summary>${appCardInner(card)}<span class="app-card-chevron" aria-hidden="true">⌄</span></summary><div class="app-card-reasons"><h2>${esc(U.ui_action_reason_title || '')}</h2><ol>${reasons}</ol>${body}</div></details>`;
}

function renderTimelineInline(tls) {
  // R1005：轴线由 CSS ::after 绘制（保证所有节点严格同高对齐）
  if (!tls || !tls.length) return '';
  const rows = tls.map(t => {
    const steps = (t.nodes || []).map(n => {
      const _val = n.value != null ? n.value : n.amount;
      const amt = _val != null ? formatCell({ value: _val, format: n.format || 'money' }) : '';
      // 阶段文字不再挂 info/muted 色调，避免旧样式缓存把“评分/判定”染蓝、把“待执行”染灰。
      // 时间轴只表达进度/状态；具体执行日放在轴头“执行日”，不挂在每个节点上。
      return `<div class="app-tli-step"><span class="app-tli-dot ${esc(n.tone || '')}" aria-hidden="true"></span><span class="app-tli-stage">${esc(n.stage || '')}${amt ? ' ' + amt : ''}</span></div>`;
    }).join('');
    const dateLabel = (t.kind || t.title) === '定投' ? '评估日 ' : '执行日 ';
    const kindText = `${esc(t.kind || '')}${t.band_label ? ' · ' + esc(t.band_label) + '档' : ''}${t.plan_date ? ' · ' + dateLabel + timelineDate(t.plan_date) : ''}`;
    return `<div class="app-tli-row"><span class="app-tli-kind">${kindText}</span><div class="app-tli-track">${steps}</div></div>`;
  }).join('');
  return `<div class="app-tli">${rows}</div>`;
}

function renderFundTimelines(tls) {
  if (!tls || !tls.length) return '';
  const rows = tls.map(t => {
    const nodes = (t.nodes || []).map(n => {
      const _val = n.value != null ? n.value : n.amount;
      const amt = _val != null ? `<span class="app-tl-amt">${formatCell({ value: _val, format: n.format || 'money' })}</span>` : '';
      return `<li class="app-tl-node ${esc(n.tone || '')}"><span class="app-tl-dot" aria-hidden="true"></span><span class="app-tl-stage">${esc(n.stage || '')}</span>${amt}</li>`;
    }).join('');
    const flag = t.blocked ? `<span class="app-tl-flag warn">${esc(t.blocked)}</span>` : '';
    const dateLabel = (t.kind || t.title) === '定投' ? '评估日 ' : '执行日 ';
    const kindText = `${esc(t.title || '')}${t.band_label ? ' · ' + esc(t.band_label) + '档' : ''}${t.plan_date ? ' · ' + dateLabel + timelineDate(t.plan_date) : ''}`;
    return `<div class="app-tl-row"><span class="app-tl-kind">${kindText}</span><ol class="app-tl-track">${nodes}</ol>${flag}</div>`;
  }).join('');
  return `<div class="app-tl"><h2 class="app-tl-title">${esc(U.ui_fund_timeline_multi)}</h2>${rows}</div>`;
}

function renderActionPage(display) {
  if (!display) return `<div class="empty">${esc(U.ui_action_contract_missing || '')}</div>`;
  const hero = display.hero || {};
  const primary = hero.primary ? `<div class="app-summary-primary"><span>${esc(hero.primary.label || '')}</span><strong class="${esc(hero.primary.tone || '')}">${formatCell(hero.primary.value)}</strong></div>` : '';
  const summary = `<section class="card app-summary ${esc(hero.tone || '')}"><div class="app-summary-headline">${esc(hero.headline || '')}</div>${hero.note ? `<p>${esc(hero.note)}</p>` : ''}${primary}${renderAppMeta(hero.meta)}</section>`;
  const groups = (display.groups || []).map(group => `<details class="app-action-group" open><summary><h2>${esc(group.title || '')}</h2></summary><div class="app-card-list">${(group.cards || []).map(renderAppCard).join('')}</div></details>`).join('');
  const checkedNode = (display.checked && (display.checked.items || []).length)
    ? `<details class="app-action-group app-checked-group"><summary><h2>${esc(display.checked.title || '')}</h2><span class="app-card-chevron" aria-hidden="true">⌄</span></summary><div class="app-card-list"><ul class="app-checked-list">${display.checked.items.map(it => `<li><div class="app-checked-row"><span class="app-checked-k">${esc(it.label || '')}</span><span class="app-checked-r">${esc(it.result || '')}</span></div><div class="app-checked-d">${esc(it.detail || '')}</div>${it.trigger ? `<div class="app-checked-t">触发条件 · ${esc(it.trigger)}</div>` : ''}</li>`).join('')}</ul></div></details>`
    : '';
  return renderAppHeader(display.header || {}) + summary + groups + checkedNode + renderNode(display.empty);
}

function renderFundGroups(groups) {
  const opts = groups.map((g, i) => `<option value="${i}">${esc(g.title)} · ${(g.cards || []).length}${U.ui_fund_count_unit||''}</option>`).join('');
  // 2026-12-08 用户：分类筛选旁加动作筛选（按具体动作类型细化：定投/暂停/加仓/减仓…，按当前数据实际出现动态生成）
  const actCount = {};
  groups.forEach(g => (g.cards || []).forEach(c => {
    const k = c.action_key || '';
    if (k) actCount[k] = (actCount[k] || 0) + 1;
  }));
  const actOpts = Object.keys(actCount).map(k => `<option value="${esc(k)}" data-unit="${esc(U.ui_fund_count_unit||'')}">${esc(k)} ${actCount[k]}${U.ui_fund_count_unit||''}</option>`).join('');
  // R1403（2026-12-14 用户：推送说"2 项风险待看"，基金页找不到）：
  // 加第三维"状态"筛选——风险待看(N)/提示(N)，按卡片 risk_level 过滤。
  const riskCount = { red: 0, warn: 0 };
  groups.forEach(g => (g.cards || []).forEach(c => {
    if (c.risk_level === 'red') riskCount.red++;
    else if (c.risk_level === 'warn') riskCount.warn++;
  }));
  const unit = U.ui_fund_count_unit || '';
  let riskOpts = '';
  if (riskCount.red) riskOpts += `<option value="red" data-unit="${esc(unit)}">${esc(U.ui_fund_risk_red)} ${riskCount.red}${unit}</option>`;
  if (riskCount.warn) riskOpts += `<option value="warn" data-unit="${esc(unit)}">${esc(U.ui_fund_risk_warn)} ${riskCount.warn}${unit}</option>`;
  const riskSel = riskOpts
    ? `<select id="fund-risk-filter"><option value="all">${esc(U.ui_fund_risk_all)}</option>${riskOpts}</select>`
    : '';
  const filter = `<div class="fund-filter"><select id="fund-filter"><option value="all">${U.ui_fund_all||''}</option>${opts}</select><select id="fund-action-filter"><option value="all">${esc(U.ui_fund_action_all)}</option>${actOpts}</select>${riskSel}</div>`;
  const body = groups.map((g, i) => {
    const cards = (g.cards || []).map(c => renderAppCard(c)).join('');
    const empty = g.empty ? `<p class="fund-group-empty">${esc(g.empty)}</p>` : '';
    return `<details class="app-action-group fund-group" data-group="${i}" open><summary><h2>${esc(g.title)}<span class="fund-group-count">${(g.cards || []).length}</span></h2></summary><div class="app-card-list">${cards}${empty}</div></details>`;
  }).join('');
  return filter + body;
}

function bindFundFilter() {
  const sel = document.getElementById('fund-filter');
  const act = document.getElementById('fund-action-filter');
  const rsk = document.getElementById('fund-risk-filter');
  if (!sel && !act && !rsk) return;
  const apply = () => {
    const v = sel ? sel.value : 'all';
    const a = act ? act.value : 'all';
    const r = rsk ? rsk.value : 'all';
    // 1) 按分类+动作过滤卡片，更新每组标题可见计数（2026-12-08：叠加筛选时只数必须联动）
    document.querySelectorAll('.fund-group').forEach(sec => {
      const groupOk = (v === 'all' || sec.dataset.group === v);
      let visible = 0;
      sec.querySelectorAll('[data-action-key]').forEach(card => {
        const ak = card.getAttribute('data-action-key');
        const rl = card.getAttribute('data-risk') || '';
        const riskOk = (r === 'all' || rl === r);
        const cardOk = groupOk && (a === 'all' || ak === a) && riskOk;
        card.style.display = cardOk ? '' : 'none';
        if (cardOk) visible++;
      });
      const cnt = sec.querySelector('.fund-group-count');
      if (cnt) cnt.textContent = visible;
      sec.style.display = (groupOk && visible > 0) ? '' : 'none';
    });
    // 2) 动作下拉选项计数按当前分类范围重算（如选“卫星”后“定投 1只”），0 项隐藏
    if (act) {
      const inScope = {};
      document.querySelectorAll('.fund-group').forEach(sec => {
        if (v !== 'all' && sec.dataset.group !== v) return;
        sec.querySelectorAll('[data-action-key]').forEach(card => {
          const ak = card.getAttribute('data-action-key');
          if (ak) inScope[ak] = (inScope[ak] || 0) + 1;
        });
      });
      act.querySelectorAll('option').forEach(opt => {
        const k = opt.value;
        if (k === 'all') return;
        const n = inScope[k] || 0;
        opt.textContent = k + ' ' + n + (opt.getAttribute('data-unit') || '');
        opt.style.display = n === 0 ? 'none' : '';
      });
      if (a !== 'all' && !(inScope[a] > 0)) {
        act.value = 'all';
        document.querySelectorAll('.fund-group').forEach(sec => {
          const groupOk = (v === 'all' || sec.dataset.group === v);
          let visible = 0;
          sec.querySelectorAll('[data-action-key]').forEach(card => {
            card.style.display = groupOk ? '' : 'none';
            if (groupOk) visible++;
          });
          const cnt = sec.querySelector('.fund-group-count');
          if (cnt) cnt.textContent = visible;
          sec.style.display = (groupOk && visible > 0) ? '' : 'none';
        });
      }
    }
  };
  if (sel) sel.addEventListener('change', apply);
  if (act) act.addEventListener('change', apply);
  if (rsk) rsk.addEventListener('change', apply);
}

function renderAppSimplePage(display) {
  if (!display) return `<div class="empty">${esc(U.ui_action_contract_missing || '')}</div>`;
  const head = renderAppHeader(display.header || {});
  if (display.groups && display.groups.length) {
    // R2020：基金页同样带 hero（当前持有市值 + 成本/收益/收益率/只数），与资产页统一
    const fundHero = display.hero ? renderNode({ type: 'hero', label: display.hero.label, value: display.hero.value, sub: display.hero.sub }) : '';
    return head + fundHero + renderFundGroups(display.groups);
  }
  if (display.flat) {
    // R2018：资产页 children 直出（hero + 独立卡片 + 折叠块），不再整包进一张大卡（防卡套卡）
    return head + renderChildren(display.children) + `<div class="app-card-list">${(display.cards || []).map(renderAppCard).join('')}</div>` + renderNode(display.empty);
  }
  return head + `<div class="card">${renderChildren(display.children)}</div>` + `<div class="app-card-list">${(display.cards || []).map(renderAppCard).join('')}</div>` + renderNode(display.empty);
}

function ruleCards(chapters) {
  return chapters.map(chapter => `<div class="card" data-rule="${esc(chapter.title)}"><div class="fund-top"><strong>${esc(chapter.title)}</strong></div></div>`).join('') || `<div class="empty">${esc(U.ui_rule_no_match || '')}</div>`;
}

function renderRules() {
  const q = ($('rule-search') && $('rule-search').value || '').trim();
  const chapters = (D.rules || []).filter(chapter => !q || String(chapter.title || '').includes(q));
  return `<div class="search-wrap"><input id="rule-search" class="search" type="search" placeholder="${esc(U.ui_rule_search_placeholder || '')}" value="${esc(q)}"></div><div class="rule-results">${ruleCards(chapters)}</div><div class="rule-detail-host"></div>`;
}

function renderRuleDetail(chapter) {
  const blocks = (chapter.content || []).map(block => {
    if (block.type === 'table') return renderNode({ type: 'table', headers: (block.rows || [])[0] || [], rows: (block.rows || []).slice(1) });
    if (block.type === 'list') return `<ul>${(block.items || []).map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
    return `<p class="lead">${esc(block.text || '')}</p>`;
  }).join('');
  return `<div class="card rule-detail"><h2>${esc(chapter.title)}</h2>${blocks}</div>`;
}

function renderPage(pageId) {
  const el = $(pageId);
  if (!el) return;
  try {
    if (pageId === 'page-action') {
      el.innerHTML = renderActionPage(D.action_display);
      return;
    }
    if (pageId === 'page-funds') {
      el.innerHTML = renderAppSimplePage(D.fund_display);
      bindFundFilter();
      return;
    }
    if (pageId === 'page-assets') {
      el.innerHTML = renderAppSimplePage(D.asset_display);
      return;
    }
    if (pageId === 'page-retirement') {
      el.innerHTML = renderAppSimplePage(D.pension_display);
      return;
    }
  } catch (error) {
    el.innerHTML = `<div class="card"><div class="empty"><div class="empty-title">${esc(U.ui_render_error || '')}</div>${esc(error.message)}</div></div>`;
  }
}

const NAV = [
  { id: 'page-action', label: 'ui_nav_action' },
  { id: 'page-funds', label: 'ui_nav_funds' },
  { id: 'page-assets', label: 'ui_nav_assets' },
  { id: 'page-retirement', label: 'ui_nav_retirement' },
];

function renderNav() {
  $('nav').innerHTML = NAV.map(item => `<a href="#${item.id}" data-page="${item.id}">${esc(U[item.label] || '')}</a>`).join('');
}

function showPage(pageId) {
  const valid = NAV.some(item => item.id === pageId);
  const target = valid ? pageId : 'page-action';
  document.querySelectorAll('.page').forEach(page => page.classList.toggle('active', page.id === target));
  document.querySelectorAll('#nav a').forEach(link => link.classList.toggle('active', link.dataset.page === target));
  syncGlobalStatus(target);
  if (!$(target).dataset.rendered) {
    renderPage(target);
    $(target).dataset.rendered = '1';
  }
  window.scrollTo({ top: 0 });
}

function bindRuleSearch() {
  const input = $('rule-search');
  if (!input || input.dataset.bound) return;
  input.dataset.bound = '1';
  input.addEventListener('input', () => {
    const q = input.value.trim();
    const chapters = (D.rules || []).filter(chapter => !q || String(chapter.title || '').includes(q));
    const results = document.querySelector('.rule-results');
    if (results) results.innerHTML = ruleCards(chapters);
  });
}

document.addEventListener('click', event => {
  const candidateFilter = event.target.closest('[data-candidate-filter]');
  if (candidateFilter) {
    const section = candidateFilter.closest('.candidate-section');
    if (!section) return;
    const value = candidateFilter.dataset.candidateFilter || 'all';
    section.querySelectorAll('[data-candidate-filter]').forEach(button => {
      button.classList.toggle('active', button === candidateFilter);
    });
    section.querySelectorAll('.candidate-card').forEach(card => {
      card.hidden = value !== 'all' && card.dataset.candidateStatus !== value;
    });
    return;
  }
  const flowButton = event.target.closest('[data-band-flow]');
  if (flowButton) {
    window.__bandActiveFlow = window.__bandActiveFlow || {};
    window.__bandActiveFlow[flowButton.dataset.band] = flowButton.dataset.bandFlow;
    const page = $('page-' + flowButton.dataset.band);
    if (page) renderPage(page.id);
    return;
  }
  const rule = event.target.closest('[data-rule]');
  if (rule) {
    const chapter = (D.rules || []).find(item => item.title === rule.dataset.rule);
    const host = document.querySelector('.rule-detail-host');
    if (chapter && host) host.innerHTML = renderRuleDetail(chapter);
  }
});

const AUTO_REFRESH_MS = 15000;
let lastGeneratedAt = null;

function h5DataFile() {
  // R1394（2026-12-11）：GitHub Pages CDN 对固定名 h5_data.json 缓存不可靠，仅 ?t= 不能
  // 保证端上拿到新数据（发布脚本注释亦如此说明）。改为读 index.html 的 h5-data-version
  // （发布时按内容 sha256 前12位写入）→ 加载内容指纹文件；旧页面引用已清理指纹时
  // loadData() 自动回退固定名 + ?t=，保持可用。
  const m = document.querySelector('meta[name="h5-data-version"]');
  const v = m && (m.content || '').trim();
  if (v && /^[a-f0-9]{12}$/.test(v)) return `h5_data_${v}.json`;
  return 'h5_data.json';
}

async function loadData() {
  const primary = h5DataFile();
  let r = await fetch(primary, { cache: 'no-store' });
  if (!r.ok && primary !== 'h5_data.json') {
    r = await fetch(`h5_data.json?t=${Date.now()}`, { cache: 'no-store' });
  }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function pollForUpdates() {
  if (document.visibilityState !== 'visible' || !lastGeneratedAt) return;
  if (document.activeElement && document.activeElement.id === 'rule-search') return;
  try {
    const next = await loadData();
    if (!next.generated_at || next.generated_at === lastGeneratedAt) return;
    const activePage = document.querySelector('.page.active');
    const scrollY = window.scrollY;
    D = next;
    U = D.ui_labels || {};
    lastGeneratedAt = D.generated_at;
    renderShell();
    document.querySelectorAll('.page').forEach(page => { delete page.dataset.rendered; });
    if (activePage) {
      renderPage(activePage.id);
      activePage.dataset.rendered = '1';
    }
    window.scrollTo({ top: scrollY });
  } catch (error) {
    console.warn(U.ui_auto_refresh_warn || '', error);
  }
}

function startAutoRefresh() {
  lastGeneratedAt = D.generated_at || null;
  window.setInterval(pollForUpdates, AUTO_REFRESH_MS);
  document.addEventListener('visibilitychange', pollForUpdates);
}

function syncGlobalStatus(pageId) {
  const status = D.status || {};
  $('global-status').hidden = pageId !== status.display_page || !status.label;
}

function renderShell() {
  const _bd = dateText(D.base_date) || '', _gt = dateTimeText(D.generated_at) || '';
  $('header-date').textContent = `${U.ui_header_base||''} ${_bd.slice(5) || _bd} · ${U.ui_header_update||''} ${(_gt.split(' ')[1] || _gt)}`;
  const status = D.status || {};
  const banner = $('global-status');
  banner.className = 'status-banner live';
  banner.textContent = status.label ? `${status.label}${status.description ? ' · ' + status.description : ''}` : '';
  syncGlobalStatus(document.querySelector('.page.active')?.id || 'page-action');
}

async function init() {
  try {
    D = await loadData();
    U = D.ui_labels || {};
    renderShell();
    renderNav();
    $('boot-skeleton').remove();
    showPage(location.hash.slice(1) || 'page-action');
    startAutoRefresh();
    window.addEventListener('hashchange', () => showPage(location.hash.slice(1) || 'page-action'));
  } catch (error) {
    $('boot-skeleton').remove();
    $('main').innerHTML = `<div class="error-state"><div>${esc(U.ui_data_read_error || '')}：${esc(error.message)}</div><button onclick="location.reload()">${esc(U.ui_retry || '')}</button></div>`;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
