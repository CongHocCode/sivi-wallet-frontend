import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Receipt,
  Scale,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { AddBillModal } from '../components/AddBillModal';
import { BalanceToggleButton } from '../components/BalanceToggleButton';
import { BillDetailModal } from '../components/BillDetailModal';
import { BILL_STATUS_LABELS, formatDateTime, formatVND } from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type {
  BillStatus,
  CounterpartDebtResponse,
  DebtItemResponse,
  UserResponse,
} from '../types';

interface DebtsViewProps {
  user: UserResponse | null;
}

type DebtsTab = 'ledger' | 'history';
type StatusFilter = 'ALL' | BillStatus;

type SettleTarget =
  | { kind: 'single'; debt: DebtItemResponse }
  | { kind: 'all'; counterpart: CounterpartDebtResponse };

export const DebtsView: React.FC<DebtsViewProps> = ({ user }) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();

  const [activeTab, setActiveTab] = useState<DebtsTab>('ledger');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [expandedUserIds, setExpandedUserIds] = useState<Set<number>>(() => new Set());
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [settleTarget, setSettleTarget] = useState<SettleTarget | null>(null);
  const [settleWalletId, setSettleWalletId] = useState<string>('');
  const [selectedBillId, setSelectedBillId] = useState<number | null>(null);
  const [isCreateBillOpen, setIsCreateBillOpen] = useState(false);

  const debtsQuery = useQuery({
    queryKey: ['debts'],
    queryFn: () => api.bills.getDebts(),
  });

  const billsHistoryQuery = useQuery({
    queryKey: ['bills', statusFilter],
    queryFn: () =>
      api.bills.getAll(statusFilter === 'ALL' ? undefined : { status: statusFilter }),
  });

  const allBillsForModalQuery = useQuery({
    queryKey: ['bills'],
    queryFn: () => api.bills.getAll(),
    enabled: isCreateBillOpen,
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => api.wallets.getAll(),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.categories.getAll(),
  });

  const groupsQuery = useQuery({
    queryKey: ['groups'],
    queryFn: () => api.groups.getAll(),
  });

  const wallets = walletsQuery.data?.wallets ?? [];
  const categories = categoriesQuery.data ?? [];
  const groups = groupsQuery.data ?? [];
  const counterparts = debtsQuery.data?.counterparts ?? [];
  const bills = billsHistoryQuery.data ?? [];

  const invalidateAllFinancialQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['wallets'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['bills'] });
    queryClient.invalidateQueries({ queryKey: ['debts'] });
    queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
  };

  const settleDebtMutation = useMutation({
    mutationFn: ({ billDetailId, walletId }: { billDetailId: number; walletId?: number }) =>
      api.bills.settleDebt(billDetailId, walletId),
    onSuccess: () => {
      setSettleTarget(null);
      setSettleWalletId('');
      setFeedback({ type: 'success', text: 'Đã tất toán khoản nợ thành công!' });
      invalidateAllFinancialQueries();
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const settleAllMutation = useMutation({
    mutationFn: ({ otherUserId, walletId }: { otherUserId: number; walletId?: number }) =>
      api.bills.settleAllWithUser(otherUserId, walletId),
    onSuccess: () => {
      setSettleTarget(null);
      setSettleWalletId('');
      setFeedback({ type: 'success', text: 'Đã tất toán toàn bộ công nợ với đối tác thành công!' });
      invalidateAllFinancialQueries();
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const isSettling = settleDebtMutation.isPending || settleAllMutation.isPending;

  const toggleExpand = (userId: number) => {
    setExpandedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const openSettleSingle = (debt: DebtItemResponse) => {
    setFeedback(null);
    setSettleTarget({ kind: 'single', debt });
    setSettleWalletId(wallets[0] ? String(wallets[0].id) : '');
  };

  const openSettleAll = (counterpart: CounterpartDebtResponse) => {
    setFeedback(null);
    setSettleTarget({ kind: 'all', counterpart });
    setSettleWalletId(wallets[0] ? String(wallets[0].id) : '');
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const parsedWalletId = settleWalletId ? Number(settleWalletId) : undefined;

    if (settleTarget.kind === 'single') {
      settleDebtMutation.mutate({
        billDetailId: settleTarget.debt.billDetailId,
        walletId: parsedWalletId,
      });
    } else {
      settleAllMutation.mutate({
        otherUserId: settleTarget.counterpart.otherUserId,
        walletId: parsedWalletId,
      });
    }
  };

  const renderNetLabel = (cp: CounterpartDebtResponse) => {
    if (cp.netAmount === 0) {
      return (
        <span className="text-sm sm:text-base font-black text-slate-600">
          Hòa {maskAmount(formatVND(0))}
        </span>
      );
    }
    if (cp.netType === 'YOU_OWE') {
      return (
        <span className="text-sm sm:text-base font-black text-rose-600">
          Bạn nợ ròng {cp.otherUserName}: {maskAmount(formatVND(cp.netAmount))}
        </span>
      );
    }
    return (
      <span className="text-sm sm:text-base font-black text-emerald-600">
        {cp.otherUserName} nợ ròng bạn: {maskAmount(formatVND(cp.netAmount))}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Sổ Nợ &amp; Hóa Đơn Chia Tiền
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Tổng hợp công nợ ròng theo từng đối tác, tất toán gộp hoặc xem chi tiết từng hóa đơn.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <BalanceToggleButton showLabel />
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setIsCreateBillOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tạo hóa đơn &amp; Chia tiền</span>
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

      {/* Debt Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Bạn đang nợ</p>
          {debtsQuery.isLoading ? (
            <div className="h-8 w-36 bg-slate-200 rounded-lg animate-pulse mt-2" />
          ) : (
            <p className="text-2xl font-black text-rose-600 mt-1">
              {maskAmount(formatVND(debtsQuery.data?.totalYouOwe ?? 0))}
            </p>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Người khác nợ bạn
          </p>
          {debtsQuery.isLoading ? (
            <div className="h-8 w-36 bg-slate-200 rounded-lg animate-pulse mt-2" />
          ) : (
            <p className="text-2xl font-black text-emerald-600 mt-1">
              {maskAmount(formatVND(debtsQuery.data?.totalOwedToYou ?? 0))}
            </p>
          )}
        </div>
      </section>

      {/* Main View Tabs */}
      <div
        className="inline-flex p-1 bg-slate-100 rounded-2xl border border-slate-200 gap-1"
        role="tablist"
        aria-label="Chế độ xem sổ nợ"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ledger'}
          onClick={() => setActiveTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
            activeTab === 'ledger'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Scale className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Công nợ theo người ({counterparts.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
            activeTab === 'history'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Lịch sử hóa đơn</span>
        </button>
      </div>

      {/* TAB 1: Counterparts Accordion */}
      {activeTab === 'ledger' && (
        <section className="space-y-3">
          {debtsQuery.isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-24 bg-white border border-slate-200 rounded-2xl animate-pulse"
                />
              ))}
            </div>
          ) : debtsQuery.isError ? (
            <div className="p-6 text-center rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
              <p className="text-xs font-semibold text-rose-700">
                {getVietnameseErrorMessage(debtsQuery.error)}
              </p>
              <button
                type="button"
                onClick={() => debtsQuery.refetch()}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          ) : counterparts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-10 text-center space-y-2">
              <Scale className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-700">
                Không có công nợ nào đang chờ tất toán
              </p>
              <p className="text-xs text-slate-400">
                Tất cả các hóa đơn chia tiền của bạn đều đã được thanh toán.
              </p>
            </div>
          ) : (
            counterparts.map((cp) => {
              const isExpanded = expandedUserIds.has(cp.otherUserId);
              const initial = (cp.otherUserName || '?').charAt(0).toUpperCase();
              const items = cp.items ?? [];

              return (
                <article
                  key={cp.otherUserId}
                  className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl shadow-xs overflow-hidden"
                >
                  {/* Accordion Header */}
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleExpand(cp.otherUserId)}
                      aria-expanded={isExpanded}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                          cp.netAmount === 0
                            ? 'bg-slate-100 text-slate-600'
                            : cp.netType === 'YOU_OWE'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-emerald-50 text-emerald-600'
                        }`}
                      >
                        {initial}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                            {cp.otherUserName}
                          </span>
                          {cp.otherUserIsGuest && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[10px] font-bold">
                              Khách
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {cp.pendingBillsCount} hóa đơn
                          </span>
                        </div>

                        <div>{renderNetLabel(cp)}</div>

                        {(cp.totalYouOwe > 0 || cp.totalPersonOwesYou > 0) && (
                          <p className="text-[11px] text-slate-500">
                            Bạn nợ: <strong className="text-rose-600">{maskAmount(formatVND(cp.totalYouOwe))}</strong>
                            {' • '}
                            Họ nợ bạn: <strong className="text-emerald-600">{maskAmount(formatVND(cp.totalPersonOwesYou))}</strong>
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openSettleAll(cp)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tất toán tất cả</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleExpand(cp.otherUserId)}
                        aria-label={isExpanded ? 'Thu gọn chi tiết' : 'Mở rộng chi tiết'}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Items */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 sm:px-5 py-3">
                      {items.length === 0 ? (
                        <p className="text-xs text-slate-500 py-3 text-center">
                          Không có dòng nợ chờ tất toán.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-200/70">
                          {items.map((debt) => {
                            const isYouOwe = debt.type === 'YOU_OWE';
                            return (
                              <li
                                key={debt.billDetailId}
                                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                        isYouOwe
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      }`}
                                    >
                                      {isYouOwe ? 'Bạn nợ' : 'Nợ bạn'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedBillId(debt.billId)}
                                      className="text-xs sm:text-sm font-bold text-slate-900 hover:text-emerald-700 hover:underline truncate cursor-pointer text-left"
                                    >
                                      {debt.description || `Hóa đơn #${debt.billId}`}
                                    </button>
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-0.5">
                                    {formatDateTime(debt.createdAt)} • Nhấn tên hóa đơn để xem chi
                                    tiết
                                  </p>
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  <span
                                    className={`text-xs sm:text-sm font-extrabold ${
                                      isYouOwe ? 'text-rose-600' : 'text-emerald-600'
                                    }`}
                                  >
                                    {maskAmount(formatVND(debt.amount))}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openSettleSingle(debt)}
                                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                                  >
                                    Tất toán
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* TAB 2: Bills History */}
      {activeTab === 'history' && (
        <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Lịch sử hóa đơn chia tiền ({bills.length})
              </h2>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 overflow-x-auto">
              {(['ALL', 'PENDING', 'SETTLED', 'CANCELLED'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg whitespace-nowrap transition cursor-pointer ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'ALL' ? 'Tất cả' : BILL_STATUS_LABELS[status]}
                </button>
              ))}
            </div>
          </div>

          {billsHistoryQuery.isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : billsHistoryQuery.isError ? (
            <div className="p-6 text-center rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
              <p className="text-xs font-semibold text-rose-700">
                {getVietnameseErrorMessage(billsHistoryQuery.error)}
              </p>
              <button
                type="button"
                onClick={() => billsHistoryQuery.refetch()}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          ) : bills.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Không có hóa đơn nào phù hợp với bộ lọc.
            </p>
          ) : (
            <ul className="space-y-3">
              {bills.map((bill) => (
                <li
                  key={bill.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setSelectedBillId(bill.id)}
                          className="text-sm font-extrabold text-slate-900 hover:text-emerald-700 hover:underline truncate cursor-pointer text-left"
                        >
                          {bill.description || `Hóa đơn chia tiền #${bill.id}`}
                        </button>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            bill.status === 'SETTLED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : bill.status === 'CANCELLED'
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {BILL_STATUS_LABELS[bill.status]}
                        </span>
                        {bill.groupName && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[10px] font-semibold">
                            {bill.groupName}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Người trả:{' '}
                        <span className="font-semibold text-slate-700">{bill.payerName}</span> •{' '}
                        {formatDateTime(bill.createdAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-sm font-black text-slate-900">
                        {maskAmount(formatVND(bill.totalAmount))}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedBillId(bill.id)}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer"
                      >
                        Chi tiết
                      </button>
                    </div>
                  </div>

                  {bill.details && bill.details.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {bill.details.map((detail) => (
                        <span
                          key={detail.id}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                            detail.isPaid
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          {detail.fullName || detail.username}:{' '}
                          {maskAmount(formatVND(detail.amountShare))}
                          {detail.isPaid ? ' ✓' : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Settle Single Debt or Settle All Modal */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settle-debt-title"
        >
          <form
            onSubmit={handleConfirmSettle}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 shadow-xl space-y-4"
          >
            <h3 id="settle-debt-title" className="text-base font-extrabold text-slate-900">
              {settleTarget.kind === 'single'
                ? 'Tất toán khoản nợ'
                : `Tất toán tất cả với ${settleTarget.counterpart.otherUserName}`}
            </h3>

            <p className="text-xs text-slate-600 leading-relaxed">
              {settleTarget.kind === 'single' ? (
                settleTarget.debt.type === 'YOU_OWE' ? (
                  <>
                    Thanh toán <strong>{formatVND(settleTarget.debt.amount)}</strong> cho{' '}
                    <strong>{settleTarget.debt.otherUserName}</strong> (
                    {settleTarget.debt.description || `Hóa đơn #${settleTarget.debt.billId}`}).
                  </>
                ) : (
                  <>
                    Xác nhận <strong>{settleTarget.debt.otherUserName}</strong> đã trả{' '}
                    <strong>{formatVND(settleTarget.debt.amount)}</strong> (
                    {settleTarget.debt.description || `Hóa đơn #${settleTarget.debt.billId}`}).
                  </>
                )
              ) : settleTarget.counterpart.netAmount === 0 ? (
                <>
                  Cấn trừ toàn bộ <strong>{settleTarget.counterpart.pendingBillsCount}</strong> hóa
                  đơn đang chờ với <strong>{settleTarget.counterpart.otherUserName}</strong> (số dư
                  ròng 0 đ).
                </>
              ) : settleTarget.counterpart.netType === 'YOU_OWE' ? (
                <>
                  Thanh toán số dư ròng{' '}
                  <strong>{formatVND(settleTarget.counterpart.netAmount)}</strong> để tất toán{' '}
                  <strong>{settleTarget.counterpart.pendingBillsCount}</strong> hóa đơn với{' '}
                  <strong>{settleTarget.counterpart.otherUserName}</strong>.
                </>
              ) : (
                <>
                  Xác nhận <strong>{settleTarget.counterpart.otherUserName}</strong> đã trả số dư
                  ròng <strong>{formatVND(settleTarget.counterpart.netAmount)}</strong> để tất toán{' '}
                  <strong>{settleTarget.counterpart.pendingBillsCount}</strong> hóa đơn.
                </>
              )}
            </p>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                {settleTarget.kind === 'all' && settleTarget.counterpart.netAmount === 0
                  ? 'Ví mặc định (nếu cần ghi nhận)'
                  : 'Chọn ví cộng/trừ tiền'}
              </label>
              <select
                value={settleWalletId}
                onChange={(e) => setSettleWalletId(e.target.value)}
                className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
              >
                <option value="">Ví mặc định (ví đầu tiên đang hoạt động)</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({maskAmount(formatVND(w.balance))})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400 mt-1">
                Nếu không chọn ví, hệ thống sẽ tự dùng ví hoạt động đầu tiên của bạn.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                disabled={isSettling}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSettling}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSettling && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Xác nhận tất toán</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bill Detail Modal */}
      <BillDetailModal
        billId={selectedBillId}
        user={user}
        onClose={() => setSelectedBillId(null)}
        onCancelled={(msg) => setFeedback({ type: 'success', text: msg })}
      />

      {/* Create Split Bill Modal */}
      {isCreateBillOpen && (
        <AddBillModal
          isOpen
          onClose={() => setIsCreateBillOpen(false)}
          user={user}
          wallets={wallets}
          categories={categories}
          groups={groups}
          bills={allBillsForModalQuery.data ?? bills}
          onSuccess={(msg) => setFeedback({ type: 'success', text: msg })}
        />
      )}
    </div>
  );
};
