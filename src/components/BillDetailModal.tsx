import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Receipt,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { BILL_STATUS_LABELS, formatDateTime, formatVND } from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type { UserResponse } from '../types';

interface BillDetailModalProps {
  billId: number | null;
  user: UserResponse | null;
  onClose: () => void;
  onCancelled?: (message: string) => void;
}

export const BillDetailModal: React.FC<BillDetailModalProps> = ({
  billId,
  user,
  onClose,
  onCancelled,
}) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const billQuery = useQuery({
    queryKey: ['bill', billId],
    queryFn: () => api.bills.getById(billId as number),
    enabled: billId !== null,
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => api.bills.cancelBill(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['bills'] });
      queryClient.invalidateQueries({ queryKey: ['debts'] });
      queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
      if (billId !== null) {
        queryClient.invalidateQueries({ queryKey: ['bill', billId] });
      }
      setConfirmingCancel(false);
      onCancelled?.('Đã hủy hóa đơn và hoàn tác công nợ thành công.');
      onClose();
    },
    onError: (err) => {
      setConfirmingCancel(false);
      setErrorText(getVietnameseErrorMessage(err));
    },
  });

  if (billId === null) return null;

  const bill = billQuery.data;
  const canCancel = Boolean(
    bill && bill.status === 'PENDING' && user?.id !== undefined && bill.payerId === user.id
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-detail-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Receipt className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 id="bill-detail-modal-title" className="text-base font-extrabold truncate">
              Chi tiết hóa đơn #{billId}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          {billQuery.isLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" aria-hidden="true" />
              <p className="text-xs font-semibold">Đang tải chi tiết hóa đơn...</p>
            </div>
          ) : billQuery.isError || !bill ? (
            <div className="p-6 text-center rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
              <p className="text-xs font-semibold text-rose-700">
                {getVietnameseErrorMessage(billQuery.error)}
              </p>
              <button
                type="button"
                onClick={() => billQuery.refetch()}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          ) : (
            <>
              {/* Title + Status + Total */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-base font-extrabold text-slate-900">
                      {bill.description || 'Hóa đơn chia tiền'}
                    </h3>
                    <div className="flex items-center gap-1.5 flex-wrap">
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
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[10px] font-semibold inline-flex items-center gap-1">
                          <Users className="w-3 h-3" aria-hidden="true" />
                          {bill.groupName}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Tổng tiền
                    </p>
                    <p className="text-lg font-black text-slate-900">
                      {maskAmount(formatVND(bill.totalAmount))}
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block">Người trả</span>
                    <span className="font-bold text-slate-900">{bill.payerName}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 block">Thời gian tạo</span>
                    <span className="font-semibold text-slate-700">
                      {formatDateTime(bill.createdAt)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Receipt Image */}
              {bill.receiptImageUrl && (
                <div className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      Ảnh hóa đơn
                    </span>
                    <a
                      href={bill.receiptImageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1 font-semibold"
                    >
                      <span>Mở ảnh</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                  <img
                    src={bill.receiptImageUrl}
                    alt={bill.description || `Hóa đơn #${bill.id}`}
                    className="w-full max-h-64 object-contain rounded-xl bg-slate-50 border border-slate-100"
                  />
                </div>
              )}

              {/* Split Details */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Chi tiết chia tiền ({bill.details?.length ?? 0} người)
                </h4>
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {(bill.details ?? []).map((detail) => (
                    <li
                      key={detail.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {detail.fullName || detail.username}
                          </span>
                          {detail.isGuest && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                              Khách
                            </span>
                          )}
                          {detail.userId === bill.payerId && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Người trả
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 inline-flex items-center gap-1">
                          {detail.isPaid ? (
                            <>
                              <CheckCircle2
                                className="w-3 h-3 text-emerald-600 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-emerald-700 font-semibold">
                                Đã thanh toán
                                {detail.paidAt ? ` • ${formatDateTime(detail.paidAt)}` : ''}
                              </span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3 h-3 text-amber-500 shrink-0" aria-hidden="true" />
                              <span>Chưa thanh toán</span>
                            </>
                          )}
                        </p>
                      </div>

                      <span className="text-xs sm:text-sm font-extrabold text-slate-900 shrink-0">
                        {maskAmount(formatVND(detail.amountShare))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Inline Cancel Confirmation */}
              {confirmingCancel && canCancel && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2.5">
                  <p className="text-xs font-semibold text-rose-800">
                    Xác nhận hủy hóa đơn này? Toàn bộ khoản nợ liên quan và giao dịch gốc (nếu có) sẽ
                    được hoàn tác.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingCancel(false)}
                      disabled={cancelMutation.isPending}
                      className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Không hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelMutation.mutate(bill.id)}
                      disabled={cancelMutation.isPending}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {cancelMutation.isPending && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>Xác nhận hủy</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 space-y-2.5 shrink-0">
          {errorText && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{errorText}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {canCancel && !confirmingCancel ? (
              <button
                type="button"
                onClick={() => setConfirmingCancel(true)}
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hủy hóa đơn</span>
              </button>
            ) : (
              <div />
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
