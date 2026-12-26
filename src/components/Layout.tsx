import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookTemplate,
  Clock,
  Command,
  FileText,
  FlaskConical,
  GitCompare,
  HelpCircle,
  History,
  Info,
  Layers,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { api } from '../services/api';
import { TemplateLibraryDrawer } from './TemplateLibraryDrawer';
import type { SessionStatus } from '../types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Activity;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: Activity, group: 'Evaluate' },
  { to: '/compare', label: 'Live comparison', icon: GitCompare, group: 'Evaluate' },
  { to: '/batch', label: 'Batch suites', icon: Layers, group: 'Evaluate' },
  { to: '/documents', label: 'Document evaluation', icon: FileText, group: 'Evaluate' },
  { to: '/leaderboard', label: 'Model leaderboard', icon: BarChart3, group: 'Benchmark' },
  { to: '/experiments', label: 'Experiments', icon: FlaskConical, group: 'Benchmark' },
  { to: '/history', label: 'Evaluation history', icon: History, group: 'Benchmark' },
  { to: '/reports', label: 'Reports', icon: FileText, group: 'Benchmark' },
  { to: '/providers', label: 'AI providers', icon: Plug, group: 'Configure' },
  { to: '/settings', label: 'Settings', icon: Settings, group: 'Configure' },
];

const HEADER_INFO_ITEMS: NavItem[] = [
  { to: '/how-it-works', label: 'How it works', icon: HelpCircle, group: 'Learn' },
  { to: '/about', label: 'About', icon: Info, group: 'Learn' },
];

const ALL_NAV_ITEMS: NavItem[] = [...NAV_ITEMS, ...HEADER_INFO_ITEMS];

const GROUPS = ['Evaluate', 'Benchmark', 'Configure'];

function BrandLogo() {
  return (
    <div
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
      style={{
        backgroundColor: 'var(--ef-accent)',
        borderColor: 'var(--ef-accent-hover)',
        boxShadow: '0 1px 4px rgba(37, 99, 235, 0.38)',
      }}
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M2.5 5L8 2L13.5 5L8 8L2.5 5Z" fill="#ffffff" />
        <path d="M2.5 8.5L8 11.5L13.5 8.5" stroke="rgba(255,255,255,0.9)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M2.5 11.5L8 14.5L13.5 11.5" stroke="rgba(255,255,255,0.65)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { sidebarOpen, toggleSidebar, triggerHomeRefresh, refreshKey } = useWorkspace();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const handleBrandScrollRef = useRef<HTMLDivElement | null>(null);
  const glowWrapRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const applySession = (next: SessionStatus) => {
      const now = Date.now();
      setSession(next);
      setNowMs(now);
      if (next.activeKeyCount > 0 && typeof next.remainingMs === 'number') {
        setDeadlineMs(now + next.remainingMs);
      } else if (next.activeKeyCount > 0 && next.expiresAt) {
        setDeadlineMs(new Date(next.expiresAt).getTime());
      } else {
        setDeadlineMs(null);
      }
    };

    const fetchSession = () => {
      api
        .getSession()
        .then((res) => {
          if (active) applySession(res.session);
        })
        .catch(() => {});
    };
    fetchSession();

    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<SessionStatus>).detail;
      if (detail) {
        applySession(detail);
      } else {
        fetchSession();
      }
    };
    window.addEventListener('ef-session-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('ef-session-updated', onUpdated);
    };
  }, [refreshKey, location.pathname]);

  useEffect(() => {
    if (deadlineMs === null || !session || session.activeKeyCount === 0) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= deadlineMs) {
        window.clearInterval(timer);
        setDeadlineMs(null);
        setSession((prev) =>
          prev ? { ...prev, activeKeyCount: 0, expiresAt: null, remainingMs: null } : prev
        );
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineMs, session?.activeKeyCount]);

  const headerRemainingMs =
    deadlineMs !== null && session && session.activeKeyCount > 0
      ? Math.max(0, deadlineMs - nowMs)
      : null;

  const formatDurationShort = (minutes: number): string => {
    if (minutes % 60 === 0) return `${minutes / 60}h`;
    return `${minutes}m`;
  };

  const formatHeaderTimer = (ms: number): string => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const totalTtlMs = (session?.ttlMinutes ?? 60) * 60 * 1000;
  const progressRatio =
    headerRemainingMs !== null ? Math.max(0, Math.min(1, headerRemainingMs / totalTtlMs)) : 0;
  const ringRadius = 6;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);
  const urgency =
    headerRemainingMs === null
      ? 'idle'
      : headerRemainingMs < 60 * 1000
        ? 'critical'
        : headerRemainingMs < 5 * 60 * 1000
          ? 'warn'
          : 'normal';
  const badgePalette =
    urgency === 'critical'
      ? {
          border: 'var(--ef-fail)',
          bg: 'var(--ef-fail-soft)',
          fg: 'var(--ef-fail)',
          track: 'rgba(220, 38, 38, 0.2)',
        }
      : urgency === 'warn'
        ? {
            border: 'var(--ef-warn)',
            bg: 'var(--ef-warn-soft)',
            fg: 'var(--ef-warn)',
            track: 'rgba(217, 119, 6, 0.22)',
          }
        : urgency === 'normal'
          ? {
              border: 'var(--ef-accent-border)',
              bg: 'var(--ef-accent-soft)',
              fg: 'var(--ef-accent)',
              track: 'rgba(37, 99, 235, 0.2)',
            }
          : {
              border: 'var(--ef-line)',
              bg: 'var(--ef-surface)',
              fg: 'var(--ef-ink-muted)',
              track: 'var(--ef-line)',
            };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = glowWrapRef.current;
    if (!el || e.pointerType === 'touch') return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      el.style.setProperty('--ef-mouse-x', `${x}px`);
      el.style.setProperty('--ef-mouse-y', `${y}px`);
      el.style.setProperty('--ef-glow-opacity', '1');
    });
  };

  const handlePointerLeave = () => {
    const el = glowWrapRef.current;
    if (!el) return;
    el.style.setProperty('--ef-glow-opacity', '0');
  };

  const currentItem = ALL_NAV_ITEMS.find((i) => i.to === location.pathname);
  const currentTitle = currentItem?.label ?? 'Overview';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery('');
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const onOpenTemplates = () => setTemplatesOpen(true);
    window.addEventListener('ef-open-templates', onOpenTemplates);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('ef-open-templates', onOpenTemplates);
    };
  }, []);

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return ALL_NAV_ITEMS;
    return ALL_NAV_ITEMS.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [paletteQuery]);

  const handleBrandClick = () => {
    setDrawerOpen(false);
    setPaletteOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
    }
    triggerHomeRefresh();
    handleBrandScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navContent = (
    <div className="ef-rail-scroll flex h-full w-[248px] flex-col overflow-y-auto overscroll-contain">
      <div className="shrink-0 px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            setPaletteOpen(true);
            setPaletteQuery('');
            setDrawerOpen(false);
          }}
          className="ef-btn-secondary flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs"
          style={{ color: 'var(--ef-ink-subtle)' }}
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Jump to...</span>
          </span>
          <kbd className="ef-keycap inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]">
            <Command className="h-2.5 w-2.5" strokeWidth={1.5} />K
          </kbd>
        </button>
      </div>

      {/* Compact single-viewport navigation — all 10 links fit without scroll */}
      <nav className="flex-1 px-3 py-4" aria-label="Primary navigation">
        {GROUPS.map((group) => (
          <div key={group} className="mb-4 last:mb-0">
            <div
              className="mb-1.5 px-2.5 text-[11px] font-semibold"
              style={{ color: 'var(--ef-ink-subtle)' }}
            >
              {group}
            </div>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        [
                          'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-150 active:scale-[0.98] whitespace-nowrap',
                          isActive
                            ? 'text-[var(--ef-accent)] bg-[var(--ef-accent-soft)] border border-[var(--ef-accent-border)]'
                            : 'text-[var(--ef-ink-muted)] hover:text-[var(--ef-ink)] hover:bg-[var(--ef-surface-muted)] border border-transparent',
                        ].join(' ')
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className="h-4 w-4 shrink-0"
                            strokeWidth={isActive ? 1.85 : 1.5}
                          />
                          <span className="whitespace-nowrap">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div
      className="flex h-screen w-full flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
    >
      {/* Persistent Glass Top Header */}
      <header className="ef-glass-bar z-30 flex h-14 shrink-0 items-center justify-between px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {/* Desktop collapsible panel toggle */}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Close navigation panel' : 'Open navigation panel'}
            title={sidebarOpen ? 'Close navigation panel' : 'Open navigation panel'}
            className="ef-btn-secondary hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg lg:inline-flex"
            style={{ color: 'var(--ef-ink-muted)' }}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.6} />
            ) : (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.6} />
            )}
          </button>

          {/* Mobile drawer toggle */}
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? 'Close navigation panel' : 'Open navigation panel'}
            className="ef-btn-secondary inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg lg:hidden"
            style={{ color: 'var(--ef-ink-muted)' }}
          >
            {drawerOpen ? (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.6} />
            ) : (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.6} />
            )}
          </button>

          {/* Clickable Brand Title — returns home and refreshes live data */}
          <button
            type="button"
            onClick={handleBrandClick}
            className="flex shrink-0 items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-[var(--ef-surface-muted)] active:scale-[0.98] whitespace-nowrap"
            title="Go to Overview and refresh live data"
            aria-label="EvalForge home and refresh"
          >
            <BrandLogo />
            <span
              className="font-display text-[15px] font-bold tracking-tight"
              style={{ color: 'var(--ef-ink)' }}
            >
              EvalForge
            </span>
          </button>

          <span
            className="hidden select-none text-sm sm:inline"
            style={{ color: 'var(--ef-line-strong)' }}
            aria-hidden="true"
          >
            /
          </span>
          <span
            className="hidden truncate text-[13px] font-medium sm:inline"
            style={{ color: 'var(--ef-ink-muted)' }}
          >
            {currentTitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {session && (
            <button
              type="button"
              onClick={() => navigate('/providers')}
              title={
                headerRemainingMs !== null && session.activeKeyCount > 0
                  ? `${session.activeKeyCount} active key${session.activeKeyCount === 1 ? '' : 's'} — expires in ${formatHeaderTimer(headerRemainingMs)} of ${formatDurationShort(session.ttlMinutes)}. Click to manage or extend.`
                  : `Selected session duration: ${formatDurationShort(session.ttlMinutes)} (no active keys yet). Click to configure.`
              }
              aria-label={
                headerRemainingMs !== null && session.activeKeyCount > 0
                  ? `Session expires in ${formatHeaderTimer(headerRemainingMs)} of ${formatDurationShort(session.ttlMinutes)}`
                  : `Session duration set to ${formatDurationShort(session.ttlMinutes)}`
              }
              className="font-mono-num relative inline-flex h-9 items-center gap-2 overflow-hidden rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap transition-all hover:opacity-90"
              style={{
                borderColor: badgePalette.border,
                backgroundColor: badgePalette.bg,
                color: badgePalette.fg,
              }}
            >
              {headerRemainingMs !== null && session.activeKeyCount > 0 ? (
                <>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    className="shrink-0 -rotate-90"
                    aria-hidden="true"
                  >
                    <circle
                      cx="8"
                      cy="8"
                      r={ringRadius}
                      fill="none"
                      stroke={badgePalette.track}
                      strokeWidth="2"
                    />
                    <circle
                      cx="8"
                      cy="8"
                      r={ringRadius}
                      fill="none"
                      stroke={badgePalette.fg}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      style={{ transition: 'stroke-dashoffset 0.9s linear' }}
                    />
                  </svg>
                  <span className="font-semibold">{formatHeaderTimer(headerRemainingMs)}</span>
                  <span className="hidden opacity-75 sm:inline">
                    / {formatDurationShort(session.ttlMinutes)}
                  </span>
                  <span className="hidden opacity-60 md:inline">
                    · {session.activeKeyCount} key{session.activeKeyCount === 1 ? '' : 's'}
                  </span>
                  <span
                    className="pointer-events-none absolute bottom-0 left-0 h-[2px]"
                    style={{
                      width: `${progressRatio * 100}%`,
                      backgroundColor: badgePalette.fg,
                      opacity: 0.7,
                      transition: 'width 0.9s linear',
                    }}
                    aria-hidden="true"
                  />
                </>
              ) : (
                <>
                  <Clock className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.6} />
                  <span>{formatDurationShort(session.ttlMinutes)} session</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setTemplatesOpen(true)}
            title="Prompt evaluation templates"
            aria-label="Open prompt template library"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors hover:opacity-90"
            style={{
              borderColor: templatesOpen ? 'var(--ef-accent-border)' : 'var(--ef-line)',
              backgroundColor: templatesOpen ? 'var(--ef-accent-soft)' : 'var(--ef-surface-elevated)',
              color: templatesOpen ? 'var(--ef-accent)' : 'var(--ef-ink-muted)',
            }}
          >
            <BookTemplate className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            <span className="hidden md:inline">Templates</span>
          </button>

          {HEADER_INFO_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors hover:opacity-90"
                style={({ isActive }) => ({
                  borderColor: isActive ? 'var(--ef-accent-border)' : 'var(--ef-line)',
                  backgroundColor: isActive ? 'var(--ef-accent-soft)' : 'var(--ef-surface-elevated)',
                  color: isActive ? 'var(--ef-accent)' : 'var(--ef-ink-muted)',
                })}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
                <span className="hidden md:inline">{item.label}</span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={toggleTheme}
            className="ef-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.6} />
            ) : (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.6} />
            )}
            <span className="hidden sm:inline">{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>
        </div>
      </header>

      {/* Body shell: viewport-locked so left panel & main body scroll independently */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop collapsible left navigation panel */}
        <aside
          className="hidden h-full shrink-0 overflow-hidden border-r transition-[width,opacity,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block"
          style={{
            width: sidebarOpen ? 248 : 0,
            opacity: sidebarOpen ? 1 : 0,
            pointerEvents: sidebarOpen ? 'auto' : 'none',
            backgroundColor: 'var(--ef-rail)',
            borderColor: sidebarOpen ? 'var(--ef-line)' : 'transparent',
          }}
          aria-hidden={!sidebarOpen}
        >
          {navContent}
        </aside>

        {/* Mobile slide-over drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <button
              type="button"
              aria-label="Close navigation panel"
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
              onClick={() => setDrawerOpen(false)}
            />
            <aside
              className="relative z-10 flex h-full w-[260px] max-w-[85vw] flex-col overflow-hidden border-r pt-14"
              style={{
                backgroundColor: 'var(--ef-rail)',
                borderColor: 'var(--ef-line)',
                boxShadow: 'var(--ef-card-shadow-hover)',
              }}
            >
              <button
                type="button"
                onClick={handleBrandClick}
                className="absolute left-4 top-3.5 flex items-center gap-2 whitespace-nowrap"
                aria-label="EvalForge home and refresh"
              >
                <BrandLogo />
                <span className="font-display text-[15px] font-bold" style={{ color: 'var(--ef-ink)' }}>
                  EvalForge
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close panel"
                className="absolute right-3 top-3.5 rounded-lg p-1.5"
                style={{ color: 'var(--ef-ink-muted)' }}
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
              <div className="min-h-0 flex-1">{navContent}</div>
            </aside>
          </div>
        )}

        {/* Viewport-anchored dot-grid + cursor-following glow wrapper */}
        <div
          ref={glowWrapRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="ef-dot-canvas relative min-h-0 min-w-0 flex-1 overflow-hidden"
        >
          <div className="ef-pointer-glow" aria-hidden="true" />
          <div className="ef-pointer-dots" aria-hidden="true" />

          {/* Independent scrolling main workspace */}
          <div
            ref={handleBrandScrollRef}
            className="relative z-10 h-full overflow-y-auto overscroll-contain"
          >
            <main
              key={location.pathname}
              className="ef-enter mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8"
            >
              {children}
            </main>
          </div>
        </div>
      </div>

      {/* Command Palette (⌘K) */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[14vh]">
          <button
            type="button"
            aria-label="Close command palette"
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[3px]"
            onClick={() => setPaletteOpen(false)}
          />
          <div className="ef-glass-panel relative z-10 w-full max-w-lg overflow-hidden rounded-2xl p-2">
            <div
              className="flex items-center gap-2.5 border-b px-3 py-2.5"
              style={{ borderColor: 'var(--ef-line)' }}
            >
              <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--ef-ink-subtle)' }} />
              <input
                type="text"
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Navigate to any module..."
                className="w-full bg-transparent text-sm outline-none"
                style={{ color: 'var(--ef-ink)' }}
              />
              <kbd className="ef-keycap rounded px-1.5 py-0.5 text-[10px]">
                Esc
              </kbd>
            </div>
            <ul className="max-h-72 overflow-y-auto py-1.5">
              {filteredPalette.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <button
                      type="button"
                      onClick={() => {
                        navigate(item.to);
                        setPaletteOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-[var(--ef-surface-muted)] active:scale-[0.99]"
                      style={{ color: 'var(--ef-ink)' }}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" strokeWidth={1.5} style={{ color: 'var(--ef-ink-muted)' }} />
                        <span>{item.label}</span>
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                        {item.group}
                      </span>
                    </button>
                  </li>
                );
              })}
              <li className="mt-1 border-t pt-1" style={{ borderColor: 'var(--ef-line)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setTemplatesOpen(true);
                    setPaletteOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-[var(--ef-surface-muted)] active:scale-[0.99]"
                  style={{ color: 'var(--ef-ink-muted)' }}
                >
                  <BookTemplate className="h-4 w-4" strokeWidth={1.5} />
                  <span>Open prompt template library</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleTheme();
                    setPaletteOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-[var(--ef-surface-muted)] active:scale-[0.99]"
                  style={{ color: 'var(--ef-ink-muted)' }}
                >
                  {theme === 'dark' ? (
                    <Sun className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <Moon className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  <span>Switch to {theme === 'dark' ? 'light' : 'dark'} theme</span>
                </button>
              </li>
            </ul>
          </div>
        </div>
      )}

      <TemplateLibraryDrawer open={templatesOpen} onClose={() => setTemplatesOpen(false)} />
    </div>
  );
}
