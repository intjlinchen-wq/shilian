import { useEffect, useState } from 'react';
import {
  AlertTriangle, CalendarCheck2, CheckCircle2, Leaf, LibraryBig, LineChart, Loader2,
  Settings2, SlidersHorizontal, UserRound, type LucideIcon,
} from 'lucide-react';
import { ToastProvider, useToast } from './components/common';
import { APP_NAME, APP_VERSION, GOAL_LABEL } from './domain/constants';
import { AdjustPage } from './pages/AdjustPage';
import { FoodsPage } from './pages/FoodsPage';
import { Onboarding } from './pages/Onboarding';
import { ProfilePage } from './pages/ProfilePage';
import { RecordsPage } from './pages/RecordsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import type { AppTab } from './appTabs';
import { TAB_LABEL } from './appTabs';
import { ensureTodayPlan, getHydrated, initStore, useAppState, usePersistInfo } from './state/store';

interface NavItem {
  id: AppTab;
  icon: LucideIcon;
  short: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'today', icon: CalendarCheck2, short: '今日' },
  { id: 'adjust', icon: SlidersHorizontal, short: '调整' },
  { id: 'profile', icon: UserRound, short: '档案' },
  { id: 'foods', icon: LibraryBig, short: '食物' },
  { id: 'records', icon: LineChart, short: '记录' },
  { id: 'settings', icon: Settings2, short: '设置' },
];

function PersistPill({ compact = false }: { compact?: boolean }) {
  const persist = usePersistInfo();
  const busy = persist.status === 'loading' || persist.status === 'saving';
  const warn = persist.status === 'memory' || persist.status === 'error';
  const label = warn ? '仅临时保存' : busy ? '保存中…' : '已保存在本机';
  const Icon = warn ? AlertTriangle : busy ? Loader2 : CheckCircle2;
  return (
    <span className={`persist-pill ${warn ? 'persist-warn' : ''}`} title={warn ? (persist.message ?? '请及时到设置里导出备份。') : '数据保存在这台设备的浏览器里。'}>
      <Icon size={14} className={busy ? 'spin' : undefined} aria-hidden="true" />
      {compact ? null : <span>{label}</span>}
    </span>
  );
}

function BrandMark({ size = 22 }: { size?: number }) {
  return <span className="brand-mark" aria-hidden="true"><Leaf size={size} /></span>;
}

function AppInner() {
  const state = useAppState();
  const toast = useToast();
  const [hydrated, setHydrated] = useState<boolean>(() => getHydrated());
  const [tab, setTab] = useState<AppTab>('today');

  useEffect(() => {
    let alive = true;
    void initStore().then(() => { if (alive) setHydrated(true); });
    return () => { alive = false; };
  }, []);

  const hasProfile = !!state.profile;

  // Create today's plan on first use and roll over automatically if the app stays open past midnight.
  useEffect(() => {
    if (!hydrated || !hasProfile) return;
    const tick = () => {
      const res = ensureTodayPlan();
      if (!res.ok) toast(res.error ?? '生成今日方案失败，请到「设置」导出备份后刷新重试。', 'error');
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hydrated, hasProfile, toast]);

  useEffect(() => {
    if (!hydrated) return;
    document.title = `${TAB_LABEL[tab]} · ${APP_NAME}`;
    window.scrollTo({ top: 0 });
  }, [tab, hydrated]);

  const navigate = (next: AppTab) => {
    setTab(next);
    window.scrollTo({ top: 0 });
  };

  if (!hydrated) {
    return (
      <div className="boot-screen" role="status" aria-live="polite">
        <BrandMark size={30} />
        <strong>{APP_NAME}</strong>
        <p><Loader2 size={15} className="spin" aria-hidden="true" />正在准备今天的餐盘…</p>
      </div>
    );
  }

  if (!state.profile) {
    return <Onboarding onDone={() => { setTab('today'); window.scrollTo({ top: 0 }); }} />;
  }

  const profile = state.profile;
  const initial = profile.nickname.trim().slice(0, 1) || '食';

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>

      <aside className="sidebar" aria-label="侧边栏">
        <button type="button" className="brand sidebar-brand" onClick={() => navigate('today')} aria-label={`${APP_NAME} · 回到今日方案`}>
          <BrandMark />
          <span className="brand-name">{APP_NAME}</span>
        </button>
        <p className="sidebar-tagline">为训练而吃，<br />也为生活而吃。</p>

        <nav className="side-nav" aria-label="主导航">
          <p className="side-nav-label">我的餐盘</p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} type="button" className={`side-nav-item ${tab === item.id ? 'active' : ''}`} aria-current={tab === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>
                <Icon size={18} aria-hidden="true" />
                <span>{TAB_LABEL[item.id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-persist">
            <PersistPill />
            <p>规则与数据都在本地，<br />AI 只是可选的加分项。</p>
          </div>
          <button type="button" className="sidebar-user" onClick={() => navigate('profile')} aria-label="查看我的档案">
            <span className="sidebar-avatar" aria-hidden="true">{initial}</span>
            <span className="sidebar-user-text">
              <strong>{profile.nickname.trim() || '我的档案'}</strong>
              <small>{GOAL_LABEL[profile.goal]} · {profile.age} 岁</small>
            </span>
          </button>
        </div>
      </aside>

      <div className="app-column">
        <header className="mobile-topbar">
          <button type="button" className="brand" onClick={() => navigate('today')} aria-label={`${APP_NAME} · 回到今日方案`}>
            <BrandMark size={18} />
            <span className="brand-name">{APP_NAME}</span>
          </button>
          <PersistPill compact />
        </header>

        <main id="main-content" className="main-content" tabIndex={-1}>
          <div className="main-inner">
            {tab === 'today' ? <TodayPage onNavigate={navigate} /> : null}
            {tab === 'adjust' ? <AdjustPage onNavigate={navigate} /> : null}
            {tab === 'profile' ? <ProfilePage /> : null}
            {tab === 'foods' ? <FoodsPage /> : null}
            {tab === 'records' ? <RecordsPage /> : null}
            {tab === 'settings' ? <SettingsPage /> : null}
          </div>
          <footer className="app-footer">
            <p><Leaf size={13} aria-hidden="true" /><span>{APP_NAME} {APP_VERSION} · 给一般健康成年人的每日饮食与训练搭配参考，不替代医生或注册营养师的专业意见。</span></p>
            <p>身体有特殊状况，或出现明显不适、持续疲劳、体重过快变化时，请优先寻求专业帮助。</p>
          </footer>
        </main>

        <nav className="bottom-nav" aria-label="底部导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} type="button" className={`bottom-nav-item ${tab === item.id ? 'active' : ''}`} aria-current={tab === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>
                <Icon size={20} aria-hidden="true" />
                <span>{item.short}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
