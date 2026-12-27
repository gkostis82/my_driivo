import { NavLink } from 'react-router-dom';
import { BarChart3, Bell, Clock, MoreHorizontal, Plus } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

interface NavTabItem {
  to: string;
  label: string;
  icon: typeof Clock;
  badge?: number;
}

const LEFT_TABS: NavTabItem[] = [
  { to: '/', label: 'Ιστορικό', icon: Clock },
  { to: '/reports', label: 'Αναφορές', icon: BarChart3 },
];

const RIGHT_TABS: NavTabItem[] = [
  { to: '/reminders', label: 'Υπενθυμίσεις', icon: Bell },
  { to: '/more', label: 'Περισσότερα', icon: MoreHorizontal },
];

export function BottomNav({ reminderBadge = 0 }: { reminderBadge?: number }) {
  const { setQuickAddOpen, quickAddOpen } = useAppStore();

  const renderTab = (tab: NavTabItem) => {
    const Icon = tab.icon;
    const count = tab.to === '/reminders' ? reminderBadge : 0;
    return (
      <NavLink
        key={tab.to}
        to={tab.to}
        end={tab.to === '/'}
        className={({ isActive }) =>
          `relative flex flex-col items-center justify-center gap-0.5 flex-1 h-14 text-[11px] font-medium transition-colors ${
            isActive
              ? 'text-[#006978] dark:text-[#4dd0e1]'
              : 'text-muted hover:text-primary'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <span
              className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                isActive ? 'bg-petrol-soft' : ''
              }`}
            >
              <Icon className="w-[21px] h-[21px]" strokeWidth={isActive ? 2.3 : 1.9} />
              {count > 0 && (
                <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {count}
                </span>
              )}
            </span>
            <span className="truncate max-w-[78px]">{tab.label}</span>
          </>
        )}
      </NavLink>
    );
  };

  return (
    <>
      {/* Mobile & Tablet Portrait Bottom Bar */}
      <nav
        aria-label="Κύρια πλοήγηση"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-nav border-t border-subtle safe-bottom"
      >
        <div className="max-w-xl mx-auto px-2 h-16 flex items-center justify-between relative">
          <div className="flex flex-1 items-center justify-around">{LEFT_TABS.map(renderTab)}</div>

          {/* Center FAB Slot */}
          <div className="w-16 flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={() => setQuickAddOpen(!quickAddOpen)}
              aria-label="Νέα καταχώρηση"
              aria-expanded={quickAddOpen}
              className="w-14 h-14 -mt-7 rounded-full bg-petrol hover:brightness-110 active:scale-95 text-white flex items-center justify-center fab-shadow border-4 border-[var(--surface-canvas)] transition-all"
            >
              <Plus
                className={`w-7 h-7 transition-transform duration-200 ${
                  quickAddOpen ? 'rotate-45' : ''
                }`}
                strokeWidth={2.5}
              />
            </button>
          </div>

          <div className="flex flex-1 items-center justify-around">{RIGHT_TABS.map(renderTab)}</div>
        </div>
      </nav>

      {/* Android Tablet Landscape Left Rail */}
      <aside
        aria-label="Πλαϊνή πλοήγηση"
        className="hidden lg:flex fixed left-0 top-0 bottom-0 w-24 z-40 flex-col items-center py-5 bg-nav border-r border-subtle"
      >
        <button
          type="button"
          onClick={() => setQuickAddOpen(true)}
          aria-label="Νέα καταχώρηση"
          className="w-14 h-14 rounded-2xl bg-petrol hover:brightness-110 active:scale-95 text-white flex items-center justify-center fab-shadow mb-6 transition-all"
        >
          <Plus className="w-7 h-7" strokeWidth={2.5} />
        </button>

        <nav className="flex flex-col items-center gap-2 w-full px-2">
          {[...LEFT_TABS, ...RIGHT_TABS].map((tab) => {
            const Icon = tab.icon;
            const count = tab.to === '/reminders' ? reminderBadge : 0;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === '/'}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-1 w-full py-2.5 rounded-xl text-[11px] font-medium transition-colors ${
                    isActive
                      ? 'text-[#006978] dark:text-[#4dd0e1] bg-petrol-soft'
                      : 'text-muted hover:text-primary hover:bg-elevated'
                  }`
                }
              >
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {count > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                      {count}
                    </span>
                  )}
                </span>
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
