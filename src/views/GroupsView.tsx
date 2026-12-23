import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { formatDateTime, formatVND } from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type { BillResponse, UserResponse } from '../types';

interface GroupsViewProps {
  user: UserResponse | null;
}

export const GroupsView: React.FC<GroupsViewProps> = ({ user }) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();

  const [newGroupName, setNewGroupName] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [billToCancel, setBillToCancel] = useState<BillResponse | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const groupsQuery = useQuery({
    queryKey: ['groups'],
    queryFn: api.groups.getAll,
  });

  const billsQuery = useQuery({
    queryKey: ['bills'],
    queryFn: () => api.bills.getAll(),
  });

  const groups = groupsQuery.data ?? [];
  const activeGroupId = selectedGroupId ?? groups[0]?.id ?? null;

  const groupBills = useMemo(() => {
    if (!activeGroupId) return [];
    return (billsQuery.data ?? []).filter((b) => b.groupId === activeGroupId);
  }, [billsQuery.data, activeGroupId]);

  const createGroupMutation = useMutation({
    mutationFn: (name: string) => api.groups.create({ name }),
    onSuccess: (created) => {
      setNewGroupName('');
      setSelectedGroupId(created.id);
      setFeedback({ type: 'success', text: `Đã tạo nhóm "${created.name}".` });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const cancelBillMutation = useMutation({
    mutationFn: (billId: number) => api.bills.cancelBill(billId),
    onSuccess: () => {
      setBillToCancel(null);
      setFeedback({ type: 'success', text: 'Đã hủy hóa đơn nhóm thành công.' });
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['bills'] });
      queryClient.invalidateQueries({ queryKey: ['debts'] });
    },
    onError: (err) => {
      setBillToCancel(null);
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    createGroupMutation.mutate(trimmed);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
          Nhóm Chi Tiêu
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Tạo nhóm và quản lý các hóa đơn chia chung trong nhóm.
        </p>
      </div>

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

      {/* Create Group Form */}
      <form
        onSubmit={handleCreateGroup}
        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center gap-2"
      >
        <input
          type="text"
          value={newGroupName}
          onChange={(e) => setNewGroupName(e.target.value)}
          placeholder="Tên nhóm mới (vd: Du lịch Đà Lạt, Phòng trọ...)"
          className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
        />
        <button
          type="submit"
          disabled={createGroupMutation.isPending || !newGroupName.trim()}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          {createGroupMutation.isPending ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>Tạo nhóm</span>
        </button>
      </form>

      {/* Group Tabs + Group Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">Danh sách nhóm ({groups.length})</h2>
          </div>

          {groupsQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Bạn chưa tham gia nhóm nào.</p>
          ) : (
            <ul className="space-y-1.5">
              {groups.map((g) => {
                const isSelected = g.id === activeGroupId;
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedGroupId(g.id)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      {g.name}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              Hóa đơn trong nhóm ({groupBills.length})
            </h2>
          </div>

          {billsQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div key={i} className="h-16 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : groupBills.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Chưa có hóa đơn nào trong nhóm này.
            </p>
          ) : (
            <ul className="space-y-3">
              {groupBills.map((bill) => {
                const canCancel =
                  bill.status === 'PENDING' && user?.id !== undefined && bill.payerId === user.id;

                return (
                  <li
                    key={bill.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {bill.description || 'Hóa đơn nhóm'}
                        </span>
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
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Người trả: {bill.payerName} • {formatDateTime(bill.createdAt)}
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
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hủy hóa đơn</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Cancel Bill Confirmation Modal */}
      {billToCancel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="group-cancel-bill-title"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 shadow-xl space-y-4">
            <h3 id="group-cancel-bill-title" className="text-base font-extrabold text-slate-900">
              Xác nhận hủy hóa đơn?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Hóa đơn <strong>{billToCancel.description || `#${billToCancel.id}`}</strong> (
              {formatVND(billToCancel.totalAmount)}) sẽ bị hủy và công nợ liên quan sẽ được hoàn tác.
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
    </div>
  );
};
