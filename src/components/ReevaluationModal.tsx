import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Modal, useToast } from './common';
import type { ReevalPrompt } from '../domain/reeval';
import type { ReevaluationRecord } from '../domain/types';
import { useAppState, submitReevaluation } from '../state/store';
import { fmt } from '../domain/nutrition';

type Choice<T extends string> = { value: T; label: string; hint?: string };

const SLEEP: Choice<'good' | 'ok' | 'bad'>[] = [{ value: 'good', label: '睡得好' }, { value: 'ok', label: '一般' }, { value: 'bad', label: '睡得差' }];
const FATIGUE: Choice<'low' | 'mid' | 'high'>[] = [{ value: 'low', label: '精力足' }, { value: 'mid', label: '有点累' }, { value: 'high', label: '很疲惫' }];
const PERFORMANCE: Choice<'better' | 'same' | 'worse'>[] = [{ value: 'better', label: '有进步' }, { value: 'same', label: '差不多' }, { value: 'worse', label: '不如以前' }];

export function ReevaluationModal({ prompt, onClose, onDone }: { prompt: ReevalPrompt; onClose: () => void; onDone?: (record?: ReevaluationRecord) => void }) {
  const state = useAppState();
  const profile = state.profile;
  const toast = useToast();
  const [weight, setWeight] = useState(profile ? String(profile.weightKg) : '');
  const [waist, setWaist] = useState(profile?.waistCm ? String(profile.waistCm) : '');
  const [bf, setBf] = useState(profile?.bodyFatPct ? String(profile.bodyFatPct) : '');
  const [sleep, setSleep] = useState<'good' | 'ok' | 'bad'>('ok');
  const [fatigue, setFatigue] = useState<'low' | 'mid' | 'high'>('mid');
  const [performance, setPerformance] = useState<'better' | 'same' | 'worse'>('same');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = () => {
    const w = Number(weight);
    if (!Number.isFinite(w) || w < 20 || w > 300) { setError('体重请填写 20–300 kg 之间的数值。'); return; }
    const waistNum = waist.trim() === '' ? null : Number(waist);
    const bfNum = bf.trim() === '' ? null : Number(bf);
    if (waistNum != null && (!Number.isFinite(waistNum) || waistNum < 40 || waistNum > 200)) { setError('腰围请填写 40–200 cm，或不填。'); return; }
    if (bfNum != null && (!Number.isFinite(bfNum) || bfNum < 3 || bfNum > 65)) { setError('体脂率请填写 3–65%，或不填。'); return; }
    setBusy(true);
    const res = submitReevaluation({ weightKg: w, waistCm: waistNum, bodyFatPct: bfNum, sleep, fatigue, performance, note: note.trim() });
    setBusy(false);
    if (!res.ok) { setError(res.error ?? '复评保存失败。'); return; }
    toast('身体复盘已保存，今日方案已按最新数据重新计算。', 'success');
    if (res.warnings && res.warnings.length > 0) toast(res.warnings.join(' '), 'info');
    onDone?.(res.record);
    onClose();
  };

  const pick = <T extends string>(options: Choice<T>[], value: T, set: (v: T) => void, label: string) => (
    <div className="choice-row" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className={`chip ${value === o.value ? 'active' : ''}`} aria-pressed={value === o.value} onClick={() => set(o.value)}>{o.label}</button>
      ))}
    </div>
  );

  return (
    <Modal title="身体复盘" subtitle={prompt.title} onClose={onClose} size="lg"
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>先不调整</button><button type="button" className="btn btn-primary" onClick={submit} disabled={busy}><RefreshCw size={16} />{busy ? '正在重新计算…' : '保存复盘并更新方案'}</button></>}>
      <div className="form-stack">
        <div className="callout callout-warm">
          <strong>{prompt.title}</strong>
          <p>{prompt.message}</p>
          {prompt.details.length > 0 ? <ul className="plain-list">{prompt.details.map((d) => <li key={d}>{d}</li>)}</ul> : null}
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="reeval-weight">当前体重</label>
            <div className="input-unit"><input id="reeval-weight" className="input" type="number" inputMode="decimal" step="0.1" value={weight} onChange={(e) => { setWeight(e.target.value); setError(''); }} /><span>kg</span></div>
          </div>
          <div className="field">
            <label htmlFor="reeval-waist">腰围 <span className="optional">选填</span></label>
            <div className="input-unit"><input id="reeval-waist" className="input" type="number" inputMode="decimal" step="0.5" value={waist} onChange={(e) => { setWaist(e.target.value); setError(''); }} /><span>cm</span></div>
          </div>
          <div className="field">
            <label htmlFor="reeval-bf">体脂率 <span className="optional">选填</span></label>
            <div className="input-unit"><input id="reeval-bf" className="input" type="number" inputMode="decimal" step="0.1" value={bf} onChange={(e) => { setBf(e.target.value); setError(''); }} /><span>%</span></div>
          </div>
        </div>
        <div className="field"><span className="label">最近这段时间的睡眠</span>{pick(SLEEP, sleep, setSleep, '睡眠')}</div>
        <div className="field"><span className="label">白天的精力和疲劳感</span>{pick(FATIGUE, fatigue, setFatigue, '精力')}</div>
        <div className="field"><span className="label">训练表现</span>{pick(PERFORMANCE, performance, setPerformance, '训练表现')}</div>
        <div className="field">
          <label htmlFor="reeval-note">想补充的情况 <span className="optional">选填</span></label>
          <textarea id="reeval-note" className="input textarea" rows={2} maxLength={300} placeholder="比如：最近加班多、训练时容易没劲、外食变多了…" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="hint">复评会更新你的基础身体数据并重新计算今日方案；如果近期体重变化过快或状态持续不好，方案会先保护性地降低强度，必要时请咨询医生或注册营养师。{profile ? ` 上次基线体重 ${fmt(profile.weightKg, 1)} kg。` : ''}</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
}
