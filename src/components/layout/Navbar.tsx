import React, { useState } from 'react';
import {
  LayoutDashboard,
  ReceiptText,
  PiggyBank,
  Repeat,
  BarChart3,
  Settings,
  Target,
  Landmark,
  LucideIcon,
  MoreHorizontal,
  Plus,
  Wallet
} from 'lucide-react';
import { format } from 'date-fns';
import { useExpense } from '../../context/ExpenseContext';
import { Dialog } from '../common/Dialog';
import { isLive } from '../../utils/recurring';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenAddModal: () => void;
}

interface NavItem {
  id: string;
  label: string; // page title
  shortLabel: string; // under the icon
  icon: LucideIcon;
  tile: string; // block colour in the "More" menu
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, tile: 'bg-tile-mint' },
  { id: 'transactions', label: 'Transactions', shortLabel: 'Ledger', icon: ReceiptText, tile: 'bg-tile-peach' },
  { id: 'accounts', label: 'Accounts', shortLabel: 'Accounts', icon: Landmark, tile: 'bg-tile-sky' },
  { id: 'budgets', label: 'Budgets', shortLabel: 'Budgets', icon: PiggyBank, tile: 'bg-tile-mint' },
  { id: 'goals', label: 'Savings Goals', shortLabel: 'Goals', icon: Target, tile: 'bg-tile-mint' },
  { id: 'recurring', label: 'Subscriptions & Bills', shortLabel: 'Bills', icon: Repeat, tile: 'bg-tile-peach' },
  { id: 'analytics', label: 'Analytics & Insights', shortLabel: 'Insights', icon: BarChart3, tile: 'bg-tile-lilac' },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, tile: 'bg-tile-butter' },
];

export const navLabel = (id: string): string => NAV_ITEMS.find((item) => item.id === id)?.label ?? '';

/** Phone bar: two tabs, the add button, one more tab, and the rest one tap away under "More". */
const BAR_IDS = ['dashboard', 'transactions', 'budgets'];
const BAR_ITEMS = NAV_ITEMS.filter((item) => BAR_IDS.includes(item.id));
const MORE_ITEMS = NAV_ITEMS.filter((item) => !BAR_IDS.includes(item.id));
/** Position of each tab among the five equal columns of the bar; the add button is column 2. */
const BAR_COLUMNS = [0, 1, 3];
const MORE_COLUMN = 4;

/** The highlight behind the selected icon. It glides to its new place and stretches on the way. */
const GlidingPill: React.FC<{ index: number; vertical?: boolean }> = ({ index, vertical = false }) => (
  <span
    aria-hidden="true"
    className={`absolute top-0 flex flex-col items-center justify-center pointer-events-none motion-safe:transition-transform motion-safe:duration-500 ease-glide ${
      vertical ? 'inset-x-0 h-16 gap-1' : 'left-0 h-full w-1/5 gap-0.5'
    }`}
    style={{ transform: vertical ? `translateY(calc(${index} * (100% + 0.25rem)))` : `translateX(${index * 100}%)` }}
  >
    <span
      key={index}
      className={`h-8 rounded-full bg-hero-fg shadow-sm ${vertical ? 'w-14 animate-stretch-y' : 'w-12 animate-stretch-x'}`}
    />
    {/* Same height as the label, so the highlight lines up with the icon */}
    <span className="h-4" />
  </span>
);

const CountBadge: React.FC<{ count: number; className?: string }> = ({ count, className = '' }) => (
  <span className={`min-w-5 h-5 px-1.5 rounded-full bg-warn text-white text-xs font-semibold inline-flex items-center justify-center ${className}`}>
    {count}
    <span className="sr-only"> due</span>
  </span>
);

export const Navbar: React.FC<NavbarProps> = ({ activeTab, setActiveTab, onOpenAddModal }) => {
  const { recurring } = useExpense();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const today = format(new Date(), 'yyyy-MM-dd');
  const dueBillsCount = recurring.filter(r => isLive(r) && r.nextDueDate <= today).length;
  const isMoreActive = MORE_ITEMS.some((item) => item.id === activeTab);
  const railIndex = NAV_ITEMS.findIndex((item) => item.id === activeTab);
  const barIndex = isMoreActive ? MORE_COLUMN : BAR_COLUMNS[BAR_IDS.indexOf(activeTab)] ?? -1;

  const barButton = (isActive: boolean) =>
    `relative flex-1 min-w-0 min-h-[64px] flex flex-col items-center justify-center gap-0.5 text-xs text-hero-fg ${
      isActive ? 'font-semibold' : 'font-medium'
    }`;
  const barIcon = (isActive: boolean) =>
    `relative flex items-center justify-center w-12 h-8 rounded-full transition-colors duration-300 ${isActive ? 'text-hero motion-safe:delay-150' : ''}`;

  const barTab = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => setActiveTab(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={barButton(isActive)}
      >
        <span className={barIcon(isActive)}>
          <Icon size={21} aria-hidden="true" />
        </span>
        {item.shortLabel}
      </button>
    );
  };

  return (
    <>
      {/* Floating icon rail on computers, only as tall as its items */}
      <aside className="glass glass-rail on-hero hidden lg:flex fixed left-4 top-1/2 -translate-y-1/2 z-30 w-[84px] max-h-[calc(100vh-2rem)] flex-col items-center rounded-3xl text-hero-fg">
        <div className="h-20 flex items-center flex-shrink-0">
          <span className="w-11 h-11 rounded-2xl bg-hero-gold text-hero flex items-center justify-center" title="TrackWise Pro">
            <Wallet size={22} aria-hidden="true" />
            <span className="sr-only">TrackWise Pro</span>
          </span>
        </div>
        <nav aria-label="Main" className="w-full min-h-0 overflow-y-auto no-scrollbar px-1.5 pb-3">
          <div className="relative grid gap-1">
            {railIndex >= 0 && <GlidingPill index={railIndex} vertical />}
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                  className={`group relative w-full h-16 flex flex-col items-center justify-center gap-1 rounded-2xl text-xs text-hero-fg ${
                    isActive ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  <span
                    className={`relative w-14 h-8 rounded-full flex items-center justify-center transition-colors duration-300 ${
                      isActive ? 'text-hero motion-safe:delay-150' : 'group-hover:bg-hero-fg/15'
                    }`}
                  >
                    <Icon size={20} aria-hidden="true" />
                    {item.id === 'recurring' && dueBillsCount > 0 && (
                      <CountBadge count={dueBillsCount} className="absolute -top-1.5 -right-1" />
                    )}
                  </span>
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      {/* Floating glass bar on phones and tablets */}
      <nav
        aria-label="Main"
        className="glass on-hero lg:hidden fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 max-w-lg mx-auto rounded-full px-2"
      >
        <div className="relative flex items-center">
          {barIndex >= 0 && <GlidingPill index={barIndex} />}
          {BAR_ITEMS.slice(0, 2).map(barTab)}
          <div className="relative flex-1 flex justify-center">
            <button
              onClick={onOpenAddModal}
              aria-label="Add Transaction"
              className="w-12 h-12 rounded-full bg-hero-gold hover:brightness-105 active:scale-95 text-hero shadow-md flex items-center justify-center transition-transform"
            >
              <Plus size={26} aria-hidden="true" />
            </button>
          </div>
          {BAR_ITEMS.slice(2).map(barTab)}
          <button
            onClick={() => setIsMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isMoreOpen}
            className={barButton(isMoreActive)}
          >
            <span className={barIcon(isMoreActive)}>
              <MoreHorizontal size={21} aria-hidden="true" />
              {dueBillsCount > 0 && <CountBadge count={dueBillsCount} className="absolute -top-0.5 right-0" />}
            </span>
            More
          </button>
        </div>
      </nav>

      {isMoreOpen && (
        <Dialog title="More" onClose={() => setIsMoreOpen(false)}>
          <ul className="grid grid-cols-2 gap-3">
            {MORE_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <li key={item.id} className="last:odd:col-span-2">
                  <button
                    onClick={() => {
                      setActiveTab(item.id);
                      setIsMoreOpen(false);
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full h-28 p-4 flex flex-col justify-between rounded-2xl text-sm font-semibold text-left text-fg ${item.tile} ${
                      isActive ? 'ring-2 ring-accent-vivid' : ''
                    }`}
                  >
                    <span className="w-full flex items-center justify-between">
                      <Icon size={22} aria-hidden="true" />
                      {item.id === 'recurring' && dueBillsCount > 0 && <CountBadge count={dueBillsCount} />}
                    </span>
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </Dialog>
      )}
    </>
  );
};
