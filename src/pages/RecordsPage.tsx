import { useState } from 'react';
import { Activity, CalendarDays, History, Plus, RefreshCw } from 'lucide-react';
import { useToast } from '../components/common';
import { ReevaluationModal } from '../components/ReevaluationModal';
import { formatDateCn, formatDateFull, toDateKey } from '../domain/dates';
import { fmt } from '../domain/nutrition';
import { evaluateReevalPrompt, summarizeMetrics, type ReevalPrompt } from '../domain/reeval';
import type { MetricRecord, ReevaluationRecord } from '../domain/types';
import { recordDailyMetric, useAppState } from '../state/store';

const RATING_LABEL: Record<string, string> = {
  good: '不错', ok: '一般', bad: '较差', low: '低', mid: '中', high: '高', better: '变好', same: '差不多', worse: '变差',
};

function signed(n: number, digits = 1): string {
  if (n > 0) return `+${fmt(n, digits)}`;
  if (n < 0) return `−${fmt(Math.abs(n), digits)}`;
  return fmt(0, digits);
}

function WeightSparkline({ points }: { points: { date: string; value: number }[] }) {
  if (points.length < 2) return null;
  const W = 560; const H = 156; const P = 22;
  const values = points.map((p) => p.value);
  let lo = Math.min(...values); let hi = Math.max(...values);
  if (hi - lo < 1) { const mid = (hi + lo) / 2; lo = mid - 0.8; hi = mid + 0.8; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const x = (i: number) => P + (i / (points.length - 1)) * (W - P * 2);
  const y = (v: number) => P + (1 - (v - lo) / (hi - lo)) * (H - P * 2);
  const yTicks = [0, 0.5, 1].map((t) => ({ value: lo + (hi - lo) * t, y: y(lo + (hi - lo) * t) }));
  const coords = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  return (
    <svg className="trend-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`体重趋势：${points.map((p) => `${formatDateCn(p.date)} ${fmt(p.value, 1)} kg`).join('，')}`}>
      {yTicks.map((t) => <line key={t.value.toFixed(2)} x1={P} y1={t.y} x2={W - P} y2={t.y} className="trend-gridline" />)}
      {yTicks.map((t) => <text key={`label-${t.value.toFixed(2)}`} x={4} y={t.y + 4} className="trend-axis-label">{fmt(t.value, 1)}</text>)}
      <polyline points={coords} className="trend-line" />
      {points.map((p, i) => (
        <g key={`${p.date}-${i}`}>
          <circle cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 5 : 3.5} className={i === points.length - 1 ? 'trend-dot trend-dot-latest' : 'trend-dot'} />
          {(i === 0 || i === points.length - 1) ? <text x={i === 0 ? Math.max(P, x(i)) : Math.min(W - P, x(i))} y={Math.max(12, y(p.value) - 10)} textAnchor={i === 0 ? 'start' : 'end'} className="trend-point-label">{fmt(p.value, 1)} kg</text> : null}
        </g>
      ))}
      <text x={W - P} y={H - 4} textAnchor="end" className="trend-axis-label">{formatDateCn(points[points.length - 1].date)}</text>
    </svg>
  );
}

export function RecordsPage() {
  const state = useAppState();
  const toast = useToast();
  const profile = state.profile;
  const now = new Date();
  const summary = summarizeMetrics(state, now);
  const prompt = evaluateReevalPrompt(state, now);

  const [weight, setWeight] = useState('');
  const [waist, setWaist] = useState('');
  const [bf, setBf] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [reevalOpen, setReevalOpen] = useState(false);

  if (!profile) return null;

  const parseOptional = (text: string): number | null | 'invalid' => {
    if (!text.trim()) return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : 'invalid';
  };

  const saveMetric = () => {
    setFormError('');
    if (!weight.trim() && !waist.trim() && !bf.trim()) { setFormError('至少填写体重、腰围、体脂率中的一项再保存。'); return; }
    const w = parseOptional(weight); const wa = parseOptional(waist); const b = parseOptional(bf);
    if (w === 'invalid' || wa === 'invalid' || b === 'invalid') { setFormError('请填写有效的数字，或把没测量的项目留空。'); return; }
    const res = recordDailyMetric({ weightKg: w ?? undefined, waistCm: wa ?? undefined, bodyFatPct: b ?? undefined, note: note.trim() || undefined });
    if (!res.ok) { setFormError(res.error ?? '保存失败，请检查数值范围。'); return; }
    toast('今天的身体数据已保存。如果变化明显，上面的复评提醒会出现。', 'success');
    setWeight(''); setWaist(''); setBf(''); setNote('');
  };

  const metricsNewest = [...state.metrics].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const historyNewest = [...state.reevaluation.history].reverse();
  const weightPoints = [...state.metrics].filter((m): m is MetricRecord & { weightKg: number } => typeof m.weightKg === 'number').sort((a, b) => a.date.localeCompare(b.date)).map((m) => ({ date: m.date, value: m.weightKg }));
  const lastReevalAt = state.reevaluation.lastReevalAt;

  const manualPrompt: ReevalPrompt = {
    due: true, reason: 'interval', title: '身体复评', message: '花 1 分钟回顾最近的体重、腰围、睡眠、疲劳和训练表现。系统会据此重新核对你的每日热量与蛋白质目标，并刷新今天未吃的餐次。',
    details: [], signature: 'manual', daysSinceTimer: summary.daysSinceBaseline,
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow"><Activity size={14} aria-hidden="true" />记录与复评</p>
          <h1>看趋势，<br className="hide-desktop" />不盯一天的数字</h1>
          <p className="page-lead">偶尔记录体重、腰围和体脂就够了。单日的小波动大多来自水分和作息；真正值得关注的是两三周的趋势，以及你的睡眠、疲劳和训练表现。</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => setReevalOpen(true)}><RefreshCw size={16} />开始身体复评</button>
        </div>
      </header>

      {prompt.due ? (
        <div className="callout callout-warm records-reminder"><CalendarDays size={18} aria-hidden="true" /><div><strong>{prompt.title}</strong><p>{prompt.message}</p></div></div>
      ) : null}

      <div className="metric-grid">
        <section className="panel metric-card">
          <p className="eyebrow">当前体重</p>
          <div className="metric-value">{summary.latestWeight ? fmt(summary.latestWeight.value, 1) : '—'}<span>kg</span></div>
          <p className="hint">{summary.latestWeight ? `最近记录于 ${formatDateCn(summary.latestWeight.date, true)}` : '还没有体重记录'}</p>
        </section>
        <section className="panel metric-card">
          <p className="eyebrow">较上次评估</p>
          <div className={`metric-value ${summary.changeSinceBaselineKg != null && summary.changeSinceBaselineKg < 0 ? 'metric-down' : summary.changeSinceBaselineKg && summary.changeSinceBaselineKg > 0 ? 'metric-up' : ''}`}>{summary.changeSinceBaselineKg != null ? signed(summary.changeSinceBaselineKg, 1) : '—'}<span>kg</span></div>
          <p className="hint">{summary.changeSinceBaselinePct != null ? `${signed(summary.changeSinceBaselinePct, 1)}% · ` : ''}距离上次评估 {summary.daysSinceBaseline} 天</p>
        </section>
        <section className="panel metric-card">
          <p className="eyebrow">腰围变化</p>
          <div className="metric-value">{summary.waistChangeCm != null ? signed(summary.waistChangeCm, 1) : '—'}<span>cm</span></div>
          <p className="hint">{profile.waistCm != null ? `上次评估 ${fmt(profile.waistCm, 1)} cm` : '档案里还没有腰围数据'}</p>
        </section>
        <section className="panel metric-card">
          <p className="eyebrow">体脂率变化</p>
          <div className="metric-value">{summary.bodyFatChangePct != null ? signed(summary.bodyFatChangePct, 1) : '—'}<span>个百分点</span></div>
          <p className="hint">{profile.bodyFatPct != null ? `上次评估 ${fmt(profile.bodyFatPct, 1)}%` : '体脂率选填，没有也不影响使用'}</p>
        </section>
      </div>

      <div className="records-grid">
        <div className="records-main">
          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">10 秒就够</p><h2><Plus size={20} aria-hidden="true" />记录今天的一条数据</h2></div><span className="badge badge-neutral">{toDateKey(now)}</span></div>
            <p className="hint">可以只填一项，也可以全填。同一天再次保存会更新今天的记录；之前日期的记录不会被覆盖。这里只记录身体数据，不需要记录吃过的每一样东西。</p>
            <div className="metric-form-grid">
              <div className="field"><label htmlFor="metric-weight">体重 <span className="optional">kg</span></label><input id="metric-weight" className="input" type="number" inputMode="decimal" min={30} max={300} step={0.1} placeholder={`上次 ${profile.weightKg}`} value={weight} onChange={(e) => setWeight(e.target.value)} /></div>
              <div className="field"><label htmlFor="metric-waist">腰围 <span className="optional">cm · 选填</span></label><input id="metric-waist" className="input" type="number" inputMode="decimal" min={40} max={200} step={0.5} placeholder="例如 78.5" value={waist} onChange={(e) => setWaist(e.target.value)} /></div>
              <div className="field"><label htmlFor="metric-bf">体脂率 <span className="optional">% · 选填</span></label><input id="metric-bf" className="input" type="number" inputMode="decimal" min={3} max={65} step={0.1} placeholder="例如 22.0" value={bf} onChange={(e) => setBf(e.target.value)} /></div>
              <div className="field metric-note-field"><label htmlFor="metric-note">备注 <span className="optional">选填</span></label><input id="metric-note" className="input" maxLength={200} placeholder="例如：晨起空腹；最近睡眠一般" value={note} onChange={(e) => setNote(e.target.value)} /></div>
            </div>
            {formError ? <p className="form-error" role="alert">{formError}</p> : null}
            <div className="metric-form-actions">
              <p className="hint">建议固定在晨起、如厕后、进食前称重，更容易看出真实趋势。出现明显不适时不要只看体重数字，及时咨询医生或注册营养师。</p>
              <button type="button" className="btn btn-primary" onClick={saveMetric}><Plus size={16} />保存今天的记录</button>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">体重趋势</p><h2>最近记录的变化</h2></div><span className="badge badge-neutral">{weightPoints.length} 条体重记录</span></div>
            {weightPoints.length >= 2 ? (
              <>
                <div className="trend-wrap"><WeightSparkline points={weightPoints} /></div>
                <p className="hint">横轴为每次记录，纵轴为体重（kg）。这张图帮你看到整体方向；短期的水分和作息波动很常见，不建议因一两天的变化就大幅改目标。</p>
              </>
            ) : (
              <div className="soft-empty"><span aria-hidden="true">📈</span><p>再记录一次体重，这里就会出现趋势图。只有一次记录时，我们更建议关注你的饮食执行和训练感觉，而不是一个孤立的数字。</p></div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">每日记录</p><h2><History size={20} aria-hidden="true" />身体数据时间线</h2></div><span className="badge badge-neutral">{metricsNewest.length} 条</span></div>
            {metricsNewest.length > 0 ? (
              <ul className="timeline-list">
                {metricsNewest.map((m) => (
                  <li key={m.id} className="timeline-row">
                    <div className="timeline-date"><strong>{formatDateCn(m.date, true)}</strong>{m.baseline ? <span className="badge badge-cream">初始基线</span> : null}</div>
                    <div className="timeline-values">
                      {m.weightKg != null ? <span>体重 <strong>{fmt(m.weightKg, 1)} kg</strong></span> : null}
                      {m.waistCm != null ? <span>腰围 <strong>{fmt(m.waistCm, 1)} cm</strong></span> : null}
                      {m.bodyFatPct != null ? <span>体脂 <strong>{fmt(m.bodyFatPct, 1)}%</strong></span> : null}
                    </div>
                    {m.note ? <p className="timeline-note">{m.note}</p> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="soft-empty">还没有身体数据记录。填写今天的体重或腰围，保存后会出现在这里。</p>}
          </section>
        </div>

        <aside className="records-aside">
          <section className="panel">
            <p className="eyebrow">身体复评</p>
            <h3>为什么需要复评？</h3>
            <p className="hint">初始的每日热量和蛋白质目标是按当时的数据估算的。几周后你的体重、活动量和身体状态可能已经变化，继续用旧目标可能不再合适。</p>
            <ul className="how-list how-list-plain">
              <li><span>1</span><div><strong>什么时候？</strong><p>建议每 3 周一次；体重较基线变化达到 1.5%、腰围变化 2 cm 或体脂变化 1.5 个百分点时，也会提醒你复评。</p></div></li>
              <li><span>2</span><div><strong>会问什么？</strong><p>体重、腰围、体脂，以及最近睡眠、疲劳和训练表现。大约 1 分钟。</p></div></li>
              <li><span>3</span><div><strong>会发生什么？</strong><p>更新基础数据和目标，并重新搭配今日未吃的餐次。如果减重过快或增重太快，会用温和的方式提醒你，而不是自动加大热量缺口。</p></div></li>
            </ul>
            <button type="button" className="btn btn-primary btn-full" onClick={() => setReevalOpen(true)}><RefreshCw size={16} />开始身体复评</button>
            <p className="hint">上次复评：{lastReevalAt ? formatDateFull(toDateKey(new Date(lastReevalAt))) : '还没有做过'} · 建议间隔 21 天</p>
          </section>

          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">复评历史</p><h3>已完成的 {historyNewest.length} 次复评</h3></div></div>
            {historyNewest.length > 0 ? (
              <ul className="reeval-history">
                {historyNewest.map((r) => <ReevalRow key={r.id} record={r} />)}
              </ul>
            ) : <p className="soft-empty">还没有复评记录。第一次复评可以在记录 2–3 周数据后进行，也可以现在就开始。</p>}
          </section>

          <div className="disclaimer-mini"><CalendarDays size={15} aria-hidden="true" /><p>减脂或增肌都应以身体感觉、训练表现和长期趋势为准。如体重变化过快、持续疲劳、头晕心慌，或对体重产生强烈焦虑，请停止记录并寻求医生或注册营养师帮助。</p></div>
        </aside>
      </div>

      {reevalOpen ? <ReevaluationModal prompt={manualPrompt} onClose={() => setReevalOpen(false)} onDone={() => setReevalOpen(false)} /> : null}
    </div>
  );
}

function ReevalRow({ record }: { record: ReevaluationRecord }) {
  return (
    <li className="reeval-record">
      <div className="reeval-record-head"><strong>{formatDateFull(record.date)}</strong><span className="badge badge-cream">已完成</span></div>
      <div className="reeval-record-values">
        <span>体重 <strong>{fmt(record.weightKg, 1)} kg</strong></span>
        {record.waistCm != null ? <span>腰围 <strong>{fmt(record.waistCm, 1)} cm</strong></span> : null}
        {record.bodyFatPct != null ? <span>体脂 <strong>{fmt(record.bodyFatPct, 1)}%</strong></span> : null}
      </div>
      <p className="reeval-record-meta">睡眠：{RATING_LABEL[record.sleep] ?? record.sleep} · 疲劳：{RATING_LABEL[record.fatigue] ?? record.fatigue} · 训练表现：{RATING_LABEL[record.performance] ?? record.performance}{record.weeksSinceLast > 0 ? ` · 距上次 ${fmt(record.weeksSinceLast, 1)} 周` : ''}</p>
      {record.note ? <p className="timeline-note">{record.note}</p> : null}
      {record.warning ? <p className="callout callout-warm reeval-warning">{record.warning}</p> : null}
    </li>
  );
}
