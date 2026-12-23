import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Database,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  ReceiptText,
  Scale,
  Users,
  Wallet as WalletIcon,
} from 'lucide-react';
import { api } from './api/endpoints';
import { AddBillModal } from './components/AddBillModal';
import { AuthModal } from './components/AuthModal';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { QuickActionModal, type QuickActionMode } from './components/QuickActionModal';
import { SiviLogo } from './components/SiviLogo';
import type { UserResponse } from './types';
import { DashboardView, type NavTab } from './views/DashboardView';
import { DebtsView } from './views/DebtsView';
import { GroupsView } from './views/GroupsView';
import { TransactionsView } from './views/TransactionsView';
import { WalletsView } from './views/WalletsView';

interface NavItem {
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Tổng quan', mobileLabel: 'Tổng quan', icon: LayoutDashboard },
  { id: 'transactions', label: 'Giao dịch', mobileLabel: 'Giao dịch', icon: ReceiptText },
  { id: 'wallets', label: 'Ví của tôi', mobileLabel: 'Ví', icon: WalletIcon },
  { id: 'debts', label: 'Sổ nợ', mobileLabel: 'Sổ nợ', icon: Scale },
  { id: 'groups', label: 'Nhóm chi tiêu', mobileLabel: 'Nhóm', icon: Users },
];

export default function App() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [user, setUser] = useState<UserResponse | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(() => api.auth.hasToken());

  // Global Quick Action, Bill & Backup Modals
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);
  const [quickActionMode, setQuickActionMode] = useState<QuickActionMode>('manual');
  const [isGlobalBillOpen, setIsGlobalBillOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => api.wallets.getAll(),
    enabled: Boolean(user && isGlobalBillOpen),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.categories.getAll(),
    enabled: Boolean(user && isGlobalBillOpen),
  });

  const groupsQuery = useQuery({
    queryKey: ['groups'],
    queryFn: () => api.groups.getAll(),
    enabled: Boolean(user && isGlobalBillOpen),
  });

  const billsQuery = useQuery({
    queryKey: ['bills'],
    queryFn: () => api.bills.getAll(),
    enabled: Boolean(user && isGlobalBillOpen),
  });

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      queryClient.clear();
    };
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, [queryClient]);

  useEffect(() => {
    if (!api.auth.hasToken()) {
      return;
    }

    let active = true;
    api.auth
      .getMe()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) {
          api.auth.logout();
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setIsCheckingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleAuthSuccess = (authenticatedUser: UserResponse) => {
    setUser(authenticatedUser);
    queryClient.invalidateQueries();
  };

  const handleLogout = async () => {
    await api.auth.logout();
    setUser(null);
    queryClient.clear();
    setActiveTab('dashboard');
  };

  const handleOpenQuickAction = (mode: QuickActionMode = 'manual') => {
    setQuickActionMode(mode);
    setIsQuickActionOpen(true);
  };

  const userInitial = (user?.fullName || user?.username || 'S').charAt(0).toUpperCase();

  return (
    <div className="flex flex-col md:flex-row h-dvh w-full bg-slate-50 text-slate-900 overflow-hidden">
      {/* Mobile Top Bar */}
      <header className="md:hidden flex items-center justify-between px-4 py-2.5 bg-slate-900 text-white shrink-0 z-30">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="text-left focus-visible:outline-2 focus-visible:outline-emerald-400 rounded-lg"
        >
          <SiviLogo size="sm" variant="light" />
        </button>

        {user && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsBackupOpen(true)}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition cursor-pointer"
              title="Sao lưu & Khôi phục"
              aria-label="Sao lưu & Khôi phục"
            >
              <Database className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('wallets')}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                activeTab === 'wallets'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700'
              }`}
              title="Ví của tôi"
              aria-label="Ví của tôi"
            >
              <WalletIcon className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition cursor-pointer"
              title="Đăng xuất"
              aria-label="Đăng xuất"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 bg-slate-900 text-slate-100 flex-col p-5 shrink-0 border-r border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="text-left mb-8 block rounded-xl focus-visible:outline-2 focus-visible:outline-emerald-400 cursor-pointer"
        >
          <SiviLogo
            size="md"
            variant="light"
            showTagline
            taglineText="Quản lý chi tiêu & Sổ nợ"
          />
        </button>

        <nav aria-label="Điều hướng chính" className="flex-1 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {user && (
            <div className="pt-3 mt-3 border-t border-slate-800 space-y-1.5">
              <button
                type="button"
                onClick={() => handleOpenQuickAction('manual')}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800/70 transition cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Thêm giao dịch nhanh</span>
              </button>

              <button
                type="button"
                onClick={() => setIsBackupOpen(true)}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
              >
                <Database className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Sao lưu &amp; Khôi phục</span>
              </button>
            </div>
          )}
        </nav>

        {/* User Footer */}
        {user && (
          <div className="mt-auto p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700/80 space-y-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-extrabold text-xs shrink-0">
                {userInitial}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {user.fullName || user.username}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {user.email || `@${user.username}`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2 px-3 rounded-xl bg-slate-900/70 hover:bg-slate-900 text-rose-400 hover:text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 pb-24 md:p-8 overflow-y-auto">
        {isCheckingAuth ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-600" aria-hidden="true" />
            <p className="text-xs font-semibold">Đang xác thực phiên đăng nhập...</p>
          </div>
        ) : !user ? (
          <AuthModal isOpen onAuthSuccess={handleAuthSuccess} />
        ) : (
          <div className="max-w-6xl mx-auto">
            {activeTab === 'dashboard' && (
              <DashboardView
                user={user}
                onNavigate={setActiveTab}
                onOpenQuickAction={handleOpenQuickAction}
              />
            )}
            {activeTab === 'transactions' && <TransactionsView />}
            {activeTab === 'wallets' && <WalletsView />}
            {activeTab === 'debts' && <DebtsView user={user} />}
            {activeTab === 'groups' && <GroupsView user={user} />}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Dock */}
      <nav
        aria-label="Điều hướng di động"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-2 flex items-center justify-around shadow-lg"
      >
        <button
          type="button"
          aria-current={activeTab === 'dashboard' ? 'page' : undefined}
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center gap-1 p-1 text-center transition flex-1 cursor-pointer ${
            activeTab === 'dashboard' ? 'text-emerald-600 font-bold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px]">Tổng quan</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'transactions' ? 'page' : undefined}
          onClick={() => setActiveTab('transactions')}
          className={`flex flex-col items-center gap-1 p-1 text-center transition flex-1 cursor-pointer ${
            activeTab === 'transactions' ? 'text-emerald-600 font-bold' : 'text-slate-500'
          }`}
        >
          <ReceiptText className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px]">Giao dịch</span>
        </button>

        {/* Floating Universal Quick Action Button (+) */}
        <div className="flex-1 flex justify-center">
          <button
            type="button"
            onClick={() => handleOpenQuickAction('manual')}
            className="w-12 h-12 bg-emerald-600 active:scale-95 hover:bg-emerald-700 text-white rounded-full flex items-center justify-center -mt-6 border-4 border-slate-50 shadow-lg transition cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600"
            title="Thêm giao dịch toàn năng"
            aria-label="Thêm giao dịch toàn năng"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          aria-current={activeTab === 'debts' ? 'page' : undefined}
          onClick={() => setActiveTab('debts')}
          className={`flex flex-col items-center gap-1 p-1 text-center transition flex-1 cursor-pointer ${
            activeTab === 'debts' ? 'text-emerald-600 font-bold' : 'text-slate-500'
          }`}
        >
          <Scale className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px]">Sổ nợ</span>
        </button>

        <button
          type="button"
          aria-current={activeTab === 'groups' ? 'page' : undefined}
          onClick={() => setActiveTab('groups')}
          className={`flex flex-col items-center gap-1 p-1 text-center transition flex-1 cursor-pointer ${
            activeTab === 'groups' ? 'text-emerald-600 font-bold' : 'text-slate-500'
          }`}
        >
          <Users className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px]">Nhóm</span>
        </button>
      </nav>

      {/* Global Modals */}
      {user && (
        <>
          {isQuickActionOpen && (
            <QuickActionModal
              key={quickActionMode}
              isOpen
              initialMode={quickActionMode}
              onClose={() => setIsQuickActionOpen(false)}
              onOpenBillModal={() => setIsGlobalBillOpen(true)}
            />
          )}

          {isGlobalBillOpen && (
            <AddBillModal
              isOpen
              onClose={() => setIsGlobalBillOpen(false)}
              user={user}
              wallets={walletsQuery.data?.wallets ?? []}
              categories={categoriesQuery.data ?? []}
              groups={groupsQuery.data ?? []}
              bills={billsQuery.data ?? []}
            />
          )}

          <BackupRestoreModal
            isOpen={isBackupOpen}
            onClose={() => setIsBackupOpen(false)}
          />
        </>
      )}
    </div>
  );
}
