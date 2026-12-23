import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Receipt,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { AddBillModal } from '../components/AddBillModal';
import { BalanceToggleButton } from '../components/BalanceToggleButton';
import { formatDateTime, formatVND } from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type { BillResponse, DebtItemResponse, UserResponse } from '../types';

interface DebtsViewProps {
  user: UserResponse | null;
}

export const DebtsView: React.FC<DebtsViewProps> = ({ user }) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [billToCancel, setBillToCancel] = useState<BillResponse | null>(null);
  const [debtToSettle, setDebtToSettle] = useState<DebtItemResponse | null>(null);
  const [settleWalletId, setSettleWalletId] = useState<string>('');
  const [isCreateBillOpen, setIsCreateBillOpen] = useState(false);

  const debtsQuery = useQuery({
    queryKey: ['debts'],
    queryFn: api.bills.getDebts,
  });

  const billsQuery = useQuery({
    queryKey: ['bills'],
    queryFn: api.bills.getAll,
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: api.wallets.getAll,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: api.categories.getAll,
  });

  const groupsQuery = useQuery({
    queryKey: ['groups'],
    queryFn: api.groups.getAll,
  });

  const wallets = walletsQuery.data?.wallets ?? [];
  const categories = categoriesQuery.data ?? [];
  const groups = groupsQuery.data ?? [];
  const bills = billsQuery.data ?? [];
  const debts = debtsQuery.data?.debts ?? [];

  const invalidateAllFinancialQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['wallets'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['bills'] });
    queryClient.invalidateQueries({ queryKey: ['debts'] });
    queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
  };

  const cancelBillMutation = useMutation({
    mutationFn: (billId: number) => api.bills.cancelBill(billId),
    onSuccess: () => {
      setBillToCancel(null);
      setFeedback({ type: 'success', text: 'Đã hủy hóa đơn và hoàn tác công nợ thành công.' });
      invalidateAllFinancialQueries();
    },
    onError: (err) => {
      setBillToCancel(null);
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const settleDebtMutation = useMutation({
    mutationFn: ({ billDetailId, walletId }: { billDetailId: number; walletId: number }) =>
      api.bills.settleDebt(billDetailId, walletId),
    onSuccess: () => {
      setDebtToSettle(null);
      setSettleWalletId('');
      setFeedback({ type: 'success', text: 'Đã tất toán khoản nợ thành công!' });
      invalidateAllFinancialQueries();
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const handleOpenSettle = (debt: DebtItemResponse) => {
    setFeedback(null);
    setDebtToSettle(debt);
    setSettleWalletId(wallets[0] ? String(wallets[0].id) : '');
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtToSettle) return;
    const walletId = Number(settleWalletId);
    if (!walletId) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn ví để tất toán.' });
      return;
    }
    settleDebtMutation.mutate({ billDetailId: debtToSettle.billDetailId, walletId });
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
            Theo dõi công nợ cá nhân, tất toán hoặc hủy hóa đơn chưa thanh toán.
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
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Người khác nợ bạn</p>
          {debtsQuery.isLoading ? (
            <div className="h-8 w-36 bg-slate-200 rounded-lg animate-pulse mt-2" />
          ) : (
            <p className="text-2xl font-black text-emerald-600 mt-1">
              {maskAmount(formatVND(debtsQuery.data?.totalOwedToYou ?? 0))}
            </p>
          )}
        </div>
      </section>

      {/* Active Debts List */}
      <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Khoản nợ cần xử lý ({debts.length})
          </h2>
        </div>

        {debtsQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : debts.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Không có khoản nợ nào đang chờ tất toán.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {debts.map((debt) => {
              const isYouOwe = debt.type === 'YOU_OWE';
              return (
                <li
                  key={debt.billDetailId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {debt.otherUserName}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {debt.description} • {formatDateTime(debt.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-sm font-extrabold ${
                        isYouOwe ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {maskAmount(formatVND(debt.amount))}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleOpenSettle(debt)}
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
      </section>

      {/* My Bills List (with Cancel Bill action) */}
      <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Lịch sử hóa đơn chia tiền ({bills.length})
          </h2>
        </div>

        {billsQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : bills.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Chưa có hóa đơn chia tiền nào.
          </p>
        ) : (
          <ul className="space-y-3">
            {bills.map((bill) => {
              const canCancel =
                bill.status === 'PENDING' && user?.id !== undefined && bill.payerId === user.id;

              return (
                <li
                  key={bill.id}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-extrabold text-slate-900 truncate">
                          {bill.description || 'Hóa đơn chia tiền'}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            bill.status === 'SETTLED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : bill.status === 'CANCELLED'
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {bill.status === 'SETTLED'
                            ? 'Đã tất toán'
                            : bill.status === 'CANCELLED'
                              ? 'Đã hủy'
                              : 'Đang chờ'}
                        </span>
                        {bill.groupName && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[10px] font-semibold">
                            {bill.groupName}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Người trả: <span className="font-semibold text-slate-700">{bill.payerName}</span> •{' '}
                        {formatDateTime(bill.createdAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-sm font-black text-slate-900">
                        {maskAmount(formatVND(bill.totalAmount))}
                      </span>

                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => setBillToCancel(bill)}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hủy hóa đơn</span>
                        </button>
                      )}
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
              );
            })}
          </ul>
        )}
      </section>

      {/* Cancel Bill Confirmation Modal */}
      {billToCancel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-bill-title"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 shadow-xl space-y-4">
            <h3 id="cancel-bill-title" className="text-base font-extrabold text-slate-900">
              Xác nhận hủy hóa đơn?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Hóa đơn <strong>{billToCancel.description || `#${billToCancel.id}`}</strong> (
              {formatVND(billToCancel.totalAmount)}) sẽ bị hủy và các khoản nợ liên quan sẽ được gỡ bỏ.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBillToCancel(null)}
                disabled={cancelBillMutation.isPending}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => cancelBillMutation.mutate(billToCancel.id)}
                disabled={cancelBillMutation.isPending}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {cancelBillMutation.isPending && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Xác nhận hủy</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settle Debt Modal */}
      {debtToSettle && (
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
              Tất toán khoản nợ
            </h3>
            <p className="text-xs text-slate-600">
              {debtToSettle.type === 'YOU_OWE'
                ? `Thanh toán ${formatVND(debtToSettle.amount)} cho ${debtToSettle.otherUserName}`
                : `Xác nhận ${debtToSettle.otherUserName} đã trả ${formatVND(debtToSettle.amount)}`}
            </p>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Chọn ví giao dịch</label>
              <select
                required
                value={settleWalletId}
                onChange={(e) => setSettleWalletId(e.target.value)}
                className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
              >
                {wallets.length === 0 && <option value="">Chưa có ví</option>}
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({maskAmount(formatVND(w.balance))})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDebtToSettle(null)}
                disabled={settleDebtMutation.isPending}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={settleDebtMutation.isPending || wallets.length === 0}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {settleDebtMutation.isPending && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Xác nhận tất toán</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Upgraded Split Bill Modal */}
      {isCreateBillOpen && (
        <AddBillModal
          isOpen
          onClose={() => setIsCreateBillOpen(false)}
          user={user}
          wallets={wallets}
          categories={categories}
          groups={groups}
          bills={bills}
          onSuccess={(msg) => setFeedback({ type: 'success', text: msg })}
        />
      )}
    </div>
  );
};
