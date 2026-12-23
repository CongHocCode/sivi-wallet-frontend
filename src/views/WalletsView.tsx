import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { BalanceToggleButton } from '../components/BalanceToggleButton';
import {
  SOURCE_TYPE_LABELS,
  TX_TYPE_LABELS,
  formatDateTime,
  formatVND,
  getWalletTypeLabel,
} from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type { WalletResponse, WalletType } from '../types';

const WALLET_TYPE_OPTIONS: { value: WalletType; label: string }[] = [
  { value: 'CASH', label: 'Tiền mặt' },
  { value: 'BANK', label: 'Ngân hàng' },
  { value: 'E_WALLET', label: 'Ví điện tử' },
];

const FINTECH_NUMBER_INPUT_CLASS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

function getWalletIcon(type: WalletType) {
  switch (type) {
    case 'CASH':
      return Banknote;
    case 'BANK':
      return Landmark;
    case 'E_WALLET':
      return Smartphone;
  }
}

export const WalletsView: React.FC = () => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedWalletId, setSelectedWalletId] = useState<number | null>(null);

  // Create Wallet Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createType, setCreateType] = useState<WalletType>('CASH');
  const [createBalance, setCreateBalance] = useState('0');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Wallet Modal
  const [walletToEdit, setWalletToEdit] = useState<WalletResponse | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<WalletType>('CASH');
  const [editBalance, setEditBalance] = useState('0');
  const [editError, setEditError] = useState<string | null>(null);

  // Transfer Modal
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [fromWalletId, setFromWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferError, setTransferError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [walletToDelete, setWalletToDelete] = useState<WalletResponse | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => api.wallets.getAll(),
  });

  const wallets = useMemo(() => walletsQuery.data?.wallets ?? [], [walletsQuery.data?.wallets]);
  const totalBalance = walletsQuery.data?.totalBalance ?? 0;

  const selectedWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) ?? null,
    [wallets, selectedWalletId]
  );

  // Statement query for selected wallet
  const statementQuery = useQuery({
    queryKey: ['transactions', 'wallet', selectedWalletId],
    queryFn: () => api.transactions.getAll({ walletId: selectedWalletId as number }),
    enabled: selectedWalletId !== null,
  });

  const statementTransactions = useMemo(
    () =>
      [...(statementQuery.data ?? [])].sort(
        (a, b) =>
          new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
      ),
    [statementQuery.data]
  );

  // Accounting rule: Income/Expense/Surplus ONLY counts INCOME and EXPENSE
  const statementTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of statementTransactions) {
      if (tx.type === 'INCOME') income += tx.amount;
      else if (tx.type === 'EXPENSE') expense += tx.amount;
    }
    return { income, expense, surplus: income - expense };
  }, [statementTransactions]);

  const invalidateFinancials = () => {
    queryClient.invalidateQueries({ queryKey: ['wallets'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
  };

  const createMutation = useMutation({
    mutationFn: api.wallets.create,
    onSuccess: (created) => {
      setIsCreateOpen(false);
      setCreateName('');
      setCreateType('CASH');
      setCreateBalance('0');
      setCreateError(null);
      setFeedback({ type: 'success', text: `Đã tạo ví "${created.name}" thành công!` });
      invalidateFinancials();
    },
    onError: (err) => {
      setCreateError(getVietnameseErrorMessage(err));
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: { name?: string; type?: WalletType; balance?: number };
    }) => api.wallets.update(id, payload),
    onSuccess: (updated) => {
      setWalletToEdit(null);
      setEditError(null);
      setFeedback({ type: 'success', text: `Đã cập nhật ví "${updated.name}" thành công!` });
      invalidateFinancials();
    },
    onError: (err) => {
      setEditError(getVietnameseErrorMessage(err));
    },
  });

  const transferMutation = useMutation({
    mutationFn: api.wallets.transfer,
    onSuccess: () => {
      setIsTransferOpen(false);
      setTransferAmount('');
      setTransferError(null);
      setFeedback({ type: 'success', text: 'Chuyển khoản nội bộ thành công!' });
      invalidateFinancials();
    },
    onError: (err) => {
      setTransferError(getVietnameseErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.wallets.delete(id),
    onSuccess: (_, deletedId) => {
      setWalletToDelete(null);
      if (selectedWalletId === deletedId) {
        setSelectedWalletId(null);
      }
      setFeedback({ type: 'success', text: 'Đã xóa ví thành công.' });
      invalidateFinancials();
    },
    onError: (err) => {
      setWalletToDelete(null);
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const openCreateModal = () => {
    setFeedback(null);
    setCreateError(null);
    setCreateName('');
    setCreateType('CASH');
    setCreateBalance('0');
    setIsCreateOpen(true);
  };

  const openEditModal = (wallet: WalletResponse) => {
    setFeedback(null);
    setEditError(null);
    setWalletToEdit(wallet);
    setEditName(wallet.name);
    setEditType(wallet.type);
    setEditBalance(String(wallet.balance));
  };

  const openTransferModal = () => {
    setFeedback(null);
    setTransferError(null);
    setFromWalletId(wallets[0] ? String(wallets[0].id) : '');
    setToWalletId(wallets[1] ? String(wallets[1].id) : '');
    setTransferAmount('');
    setIsTransferOpen(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmedName = createName.trim();
    const balance = Number(createBalance);

    if (!trimmedName) {
      setCreateError('Vui lòng nhập tên ví.');
      return;
    }
    if (trimmedName.length > 50) {
      setCreateError('Tên ví không được vượt quá 50 ký tự.');
      return;
    }
    if (Number.isNaN(balance) || balance < 0) {
      setCreateError('Số dư ban đầu phải lớn hơn hoặc bằng 0 đ.');
      return;
    }

    createMutation.mutate({
      name: trimmedName,
      type: createType,
      balance,
      currency: 'VND',
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletToEdit) return;
    setEditError(null);
    const trimmedName = editName.trim();
    const balance = Number(editBalance);

    if (!trimmedName) {
      setEditError('Vui lòng nhập tên ví.');
      return;
    }
    if (trimmedName.length > 50) {
      setEditError('Tên ví không được vượt quá 50 ký tự.');
      return;
    }
    if (Number.isNaN(balance) || balance < 0) {
      setEditError('Số dư phải lớn hơn hoặc bằng 0 đ.');
      return;
    }

    updateMutation.mutate({
      id: walletToEdit.id,
      payload: {
        name: trimmedName,
        type: editType,
        balance,
      },
    });
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    const fromId = Number(fromWalletId);
    const toId = Number(toWalletId);
    const amount = Number(transferAmount);

    if (!fromId || !toId) {
      setTransferError('Vui lòng chọn cả ví nguồn và ví đích.');
      return;
    }
    if (fromId === toId) {
      setTransferError('Ví nguồn và ví đích không được trùng nhau.');
      return;
    }
    if (Number.isNaN(amount) || amount < 1000) {
      setTransferError('Số tiền chuyển tối thiểu là 1.000 đ.');
      return;
    }

    // Strictly send only { fromWalletId, toWalletId, amount }
    transferMutation.mutate({
      fromWalletId: fromId,
      toWalletId: toId,
      amount,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Ví Của Tôi
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Quản lý tiền mặt, tài khoản ngân hàng, ví điện tử và chuyển tiền nội bộ.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <BalanceToggleButton showLabel />
          <button
            type="button"
            onClick={openTransferModal}
            disabled={wallets.length < 2}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 disabled:opacity-50 text-slate-800 text-xs font-bold shadow-2xs inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowRightLeft className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <span>Chuyển ví</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm ví mới</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:bg-black/5 rounded-lg cursor-pointer"
            aria-label="Đóng thông báo"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Total Assets Card */}
      <section className="bg-slate-900 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-widest font-bold text-slate-400">
              Tổng tài sản ({wallets.length} ví)
            </p>
            {walletsQuery.isLoading ? (
              <div className="h-9 w-48 bg-slate-800 rounded-xl animate-pulse mt-2" />
            ) : (
              <p className="text-2xl sm:text-4xl font-black tracking-tight text-white mt-1">
                {maskAmount(formatVND(totalBalance))}
              </p>
            )}
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <WalletIcon className="w-6 h-6 text-emerald-400" aria-hidden="true" />
          </div>
        </div>
        <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-emerald-500/15 rounded-full blur-2xl pointer-events-none" />
      </section>

      {/* Wallets Grid */}
      {walletsQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-36 bg-white border border-slate-200 rounded-2xl animate-pulse"
            />
          ))}
        </div>
      ) : walletsQuery.isError ? (
        <div className="p-6 text-center rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
          <p className="text-xs font-semibold text-rose-700">
            {getVietnameseErrorMessage(walletsQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => walletsQuery.refetch()}
            className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : wallets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-10 text-center space-y-3">
          <WalletIcon className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-700">Bạn chưa có ví nào</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tạo ví đầu tiên</span>
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {wallets.map((wallet) => {
            const Icon = getWalletIcon(wallet.type);
            const isSelected = selectedWalletId === wallet.id;
            const isLastWallet = wallets.length <= 1;

            return (
              <article
                key={wallet.id}
                className={`bg-white border rounded-2xl p-5 shadow-xs transition flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setSelectedWalletId((prev) => (prev === wallet.id ? null : wallet.id))
                  }
                  className="text-left space-y-3 cursor-pointer w-full"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          wallet.type === 'CASH'
                            ? 'bg-emerald-50 text-emerald-600'
                            : wallet.type === 'BANK'
                              ? 'bg-blue-50 text-blue-600'
                              : 'bg-purple-50 text-purple-600'
                        }`}
                      >
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-extrabold text-slate-900 truncate">
                          {wallet.name}
                        </h2>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {getWalletTypeLabel(wallet.type)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-xl font-black text-slate-900 tracking-tight">
                      {maskAmount(formatVND(wallet.balance))}
                    </p>
                    <p className="text-[11px] text-emerald-600 font-semibold mt-1">
                      {isSelected ? 'Đang xem sao kê ví này' : 'Nhấn để xem sao kê riêng →'}
                    </p>
                  </div>
                </button>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(wallet)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sửa / Điều chỉnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isLastWallet) {
                        setFeedback({
                          type: 'error',
                          text: 'Không thể xóa ví cuối cùng. Bạn cần giữ lại ít nhất 1 ví hoạt động.',
                        });
                        return;
                      }
                      setWalletToDelete(wallet);
                    }}
                    title={isLastWallet ? 'Không thể xóa ví cuối cùng' : 'Xóa ví'}
                    className={`p-1.5 rounded-xl transition cursor-pointer ${
                      isLastWallet
                        ? 'text-slate-300 hover:bg-slate-50'
                        : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                    }`}
                    aria-label={`Xóa ví ${wallet.name}`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Selected Wallet Statement Panel */}
      {selectedWallet && (
        <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Sao kê ví: {selectedWallet.name}
              </h2>
              <p className="text-xs text-slate-500">
                Thống kê Thu / Chi / Thặng dư chỉ tính giao dịch Thu nhập &amp; Chi tiêu (loại trừ
                Chuyển ví, Tất toán, Điều chỉnh số dư).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedWalletId(null)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold self-start sm:self-auto cursor-pointer"
            >
              Đóng sao kê
            </button>
          </div>

          {/* Statement Summary (INCOME & EXPENSE only) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <p className="text-[11px] font-bold uppercase text-emerald-700">Tổng thu</p>
              <p className="text-base font-black text-emerald-700 mt-0.5">
                +{maskAmount(formatVND(statementTotals.income))}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200">
              <p className="text-[11px] font-bold uppercase text-rose-700">Tổng chi</p>
              <p className="text-base font-black text-rose-700 mt-0.5">
                -{maskAmount(formatVND(statementTotals.expense))}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold uppercase text-slate-600">Thặng dư</p>
              <p
                className={`text-base font-black mt-0.5 ${
                  statementTotals.surplus >= 0 ? 'text-slate-900' : 'text-rose-600'
                }`}
              >
                {statementTotals.surplus >= 0 ? '+' : ''}
                {maskAmount(formatVND(statementTotals.surplus))}
              </p>
            </div>
          </div>

          {statementQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : statementQuery.isError ? (
            <p className="text-xs text-rose-600 py-4 text-center">
              {getVietnameseErrorMessage(statementQuery.error)}
            </p>
          ) : statementTransactions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Chưa có giao dịch nào trong ví này.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {statementTransactions.map((tx) => {
                const isExpense = tx.type === 'EXPENSE';
                const isIncome = tx.type === 'INCOME' || tx.type === 'SETTLEMENT';
                const isAdjustment = tx.type === 'ADJUSTMENT';
                return (
                  <li
                    key={tx.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isExpense
                            ? 'bg-rose-50 text-rose-600'
                            : isIncome
                              ? 'bg-emerald-50 text-emerald-600'
                              : isAdjustment
                                ? 'bg-amber-50 text-amber-600'
                                : 'bg-blue-50 text-blue-600'
                        }`}
                      >
                        {isExpense ? (
                          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                        ) : isIncome ? (
                          <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                        ) : isAdjustment ? (
                          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {tx.note || tx.categoryName || TX_TYPE_LABELS[tx.type]}
                          </p>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                            {TX_TYPE_LABELS[tx.type]}
                          </span>
                          {tx.sourceType && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-500 text-[10px] font-semibold">
                              {SOURCE_TYPE_LABELS[tx.sourceType]}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {formatDateTime(tx.transactionDate)}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-xs sm:text-sm font-extrabold shrink-0 ${
                        isExpense
                          ? 'text-rose-600'
                          : isIncome
                            ? 'text-emerald-600'
                            : isAdjustment
                              ? 'text-amber-700'
                              : 'text-blue-600'
                      }`}
                    >
                      {isExpense ? '-' : isIncome ? '+' : isAdjustment ? '±' : '↔'}{' '}
                      {maskAmount(formatVND(tx.amount))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Create Wallet Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-wallet-title"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 id="create-wallet-title" className="text-base font-extrabold">
                Tạo ví mới
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {createError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Tên ví (tối đa 50 ký tự)
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="vd: Tiền mặt, Vietcombank, MoMo..."
                  className="w-full p-2.5 text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                />
                <p className="text-[11px] text-slate-400 mt-1 text-right">
                  {createName.length}/50
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Loại ví</label>
                <select
                  value={createType}
                  onChange={(e) => setCreateType(e.target.value as WalletType)}
                  className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                >
                  {WALLET_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Số dư ban đầu (VND)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={createBalance}
                  onChange={(e) => setCreateBalance(e.target.value)}
                  className={`w-full p-2.5 text-sm font-extrabold rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={createMutation.isPending}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {createMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Tạo ví</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Edit Wallet / Adjust Balance Modal */}
      {walletToEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-wallet-title"
        >
          <form
            onSubmit={handleEditSubmit}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 id="edit-wallet-title" className="text-base font-extrabold">
                Sửa ví &amp; Điều chỉnh số dư
              </h2>
              <button
                type="button"
                onClick={() => setWalletToEdit(null)}
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium leading-relaxed">
                Thay đổi số dư sẽ tự tạo giao dịch <strong>Điều chỉnh số dư</strong> và không ảnh
                hưởng báo cáo Thu/Chi tháng.
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Tên ví (tối đa 50 ký tự)
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full p-2.5 text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                />
                <p className="text-[11px] text-slate-400 mt-1 text-right">{editName.length}/50</p>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Loại ví</label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as WalletType)}
                  className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                >
                  {WALLET_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Số dư mới (VND)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={editBalance}
                  onChange={(e) => setEditBalance(e.target.value)}
                  className={`w-full p-2.5 text-sm font-extrabold rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Số dư hiện tại: <strong>{maskAmount(formatVND(walletToEdit.balance))}</strong>
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWalletToEdit(null)}
                  disabled={updateMutation.isPending}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {updateMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Lưu thay đổi</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Internal Transfer Modal */}
      {isTransferOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="transfer-wallet-title"
        >
          <form
            onSubmit={handleTransferSubmit}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 id="transfer-wallet-title" className="text-base font-extrabold">
                Chuyển khoản nội bộ
              </h2>
              <button
                type="button"
                onClick={() => setIsTransferOpen(false)}
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {transferError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{transferError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Từ ví</label>
                <select
                  required
                  value={fromWalletId}
                  onChange={(e) => setFromWalletId(e.target.value)}
                  className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({maskAmount(formatVND(w.balance))})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Đến ví</label>
                <select
                  required
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                >
                  <option value="">Chọn ví đích</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id} disabled={String(w.id) === fromWalletId}>
                      {w.name} ({maskAmount(formatVND(w.balance))})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Số tiền chuyển (tối thiểu 1.000 đ)
                </label>
                <input
                  type="number"
                  min="1000"
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="vd: 500000"
                  className={`w-full p-2.5 text-sm font-extrabold rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTransferOpen(false)}
                  disabled={transferMutation.isPending}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={transferMutation.isPending}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {transferMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Xác nhận chuyển</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Delete Wallet Confirmation Modal */}
      {walletToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-wallet-title"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 shadow-xl space-y-4">
            <h3 id="delete-wallet-title" className="text-base font-extrabold text-slate-900">
              Xác nhận xóa ví?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Bạn có chắc chắn muốn xóa ví <strong>{walletToDelete.name}</strong> (
              {maskAmount(formatVND(walletToDelete.balance))})? Thao tác này không thể hoàn tác.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWalletToDelete(null)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(walletToDelete.id)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deleteMutation.isPending && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Xóa ví</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
