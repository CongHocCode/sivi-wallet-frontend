import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Receipt,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { AddBillModal } from '../components/AddBillModal';
import { BillDetailModal } from '../components/BillDetailModal';
import { useDebounce } from '../hooks/useDebounce';
import { BILL_STATUS_LABELS, formatDateTime, formatVND } from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type {
  GroupMemberResponse,
  MemberRole,
  UserResponse,
} from '../types';

interface GroupsViewProps {
  user: UserResponse | null;
}

type AddMemberMode = 'search' | 'guest';

export const GroupsView: React.FC<GroupsViewProps> = ({ user }) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();

  const [newGroupName, setNewGroupName] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [selectedBillId, setSelectedBillId] = useState<number | null>(null);
  const [isCreateBillOpen, setIsCreateBillOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Track newly added members per group so they show immediately even before a bill exists
  const [addedMembersByGroup, setAddedMembersByGroup] = useState<
    Record<number, GroupMemberResponse[]>
  >({});

  // Add Member Modal State
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [memberMode, setMemberMode] = useState<AddMemberMode>('search');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserResponse | null>(null);
  const [guestFullName, setGuestFullName] = useState('');
  const [memberRole, setMemberRole] = useState<MemberRole>('MEMBER');
  const [memberError, setMemberError] = useState<string | null>(null);

  const debouncedSearchKeyword = useDebounce(searchKeyword.trim(), 300);

  const groupsQuery = useQuery({
    queryKey: ['groups'],
    queryFn: () => api.groups.getAll(),
  });

  const groups = groupsQuery.data ?? [];
  const activeGroupId = selectedGroupId ?? groups[0]?.id ?? null;
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;

  // Directly fetch bills for the active group from the API (`GET /v1/bills?groupId=...`)
  const groupBillsQuery = useQuery({
    queryKey: ['bills', 'group', activeGroupId],
    queryFn: () => api.bills.getAll({ groupId: activeGroupId as number }),
    enabled: activeGroupId !== null,
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => api.wallets.getAll(),
    enabled: isCreateBillOpen,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.categories.getAll(),
    enabled: isCreateBillOpen,
  });

  const userSearchQuery = useQuery({
    queryKey: ['users-search', 'group-member', debouncedSearchKeyword],
    queryFn: () => api.users.search(debouncedSearchKeyword),
    enabled: isAddMemberOpen && memberMode === 'search' && debouncedSearchKeyword.length >= 2,
  });

  const groupBills = useMemo(() => groupBillsQuery.data ?? [], [groupBillsQuery.data]);

  // Combine members known from newly added responses + group bill history
  const knownMembers = useMemo(() => {
    if (!activeGroupId) return [];
    const map = new Map<
      number,
      { userId: number; fullName: string; isGuest?: boolean; role?: MemberRole }
    >();

    for (const m of addedMembersByGroup[activeGroupId] ?? []) {
      map.set(m.userId, {
        userId: m.userId,
        fullName: m.fullName || m.username,
        isGuest: m.isGuest,
        role: m.role,
      });
    }

    for (const bill of groupBills) {
      if (bill.payerId && bill.payerName && !map.has(bill.payerId)) {
        map.set(bill.payerId, { userId: bill.payerId, fullName: bill.payerName });
      }
      for (const d of bill.details ?? []) {
        if (!map.has(d.userId)) {
          map.set(d.userId, {
            userId: d.userId,
            fullName: d.fullName || d.username,
            isGuest: d.isGuest,
          });
        }
      }
    }

    return Array.from(map.values());
  }, [activeGroupId, addedMembersByGroup, groupBills]);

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

  const addMemberMutation = useMutation({
    mutationFn: ({
      groupId,
      payload,
    }: {
      groupId: number;
      payload: { userId?: number | null; fullName?: string; role: MemberRole };
    }) => api.groups.addMember(groupId, payload),
    onSuccess: (added) => {
      setAddedMembersByGroup((prev) => {
        const current = prev[added.groupId] ?? [];
        const filtered = current.filter((m) => m.userId !== added.userId);
        return { ...prev, [added.groupId]: [...filtered, added] };
      });
      setIsAddMemberOpen(false);
      setSelectedUser(null);
      setSearchKeyword('');
      setGuestFullName('');
      setMemberRole('MEMBER');
      setMemberError(null);
      setFeedback({
        type: 'success',
        text: `Đã thêm "${added.fullName || added.username}" vào nhóm.`,
      });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['bills', 'group', added.groupId] });
    },
    onError: (err) => {
      setMemberError(getVietnameseErrorMessage(err));
    },
  });

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    createGroupMutation.mutate(trimmed);
  };

  const openAddMemberModal = () => {
    setMemberError(null);
    setMemberMode('search');
    setSearchKeyword('');
    setSelectedUser(null);
    setGuestFullName('');
    setMemberRole('MEMBER');
    setIsAddMemberOpen(true);
  };

  const isGuestSelection =
    memberMode === 'guest' || Boolean(selectedUser && selectedUser.isGuest);

  const handleAddMemberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId) return;
    setMemberError(null);

    if (memberMode === 'search') {
      if (!selectedUser) {
        setMemberError('Vui lòng tìm và chọn một người dùng từ danh sách.');
        return;
      }
      addMemberMutation.mutate({
        groupId: activeGroupId,
        payload: {
          userId: Number(selectedUser.id),
          role: selectedUser.isGuest ? 'MEMBER' : memberRole,
        },
      });
    } else {
      const trimmed = guestFullName.trim();
      if (!trimmed) {
        setMemberError('Vui lòng nhập họ và tên khách vãng lai.');
        return;
      }
      addMemberMutation.mutate({
        groupId: activeGroupId,
        payload: {
          userId: null,
          fullName: trimmed,
          role: 'MEMBER', // Guests are strictly forced to MEMBER
        },
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
          Nhóm Chi Tiêu
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Tạo nhóm, quản lý thành viên (tài khoản thật &amp; khách) và theo dõi hóa đơn chia chung.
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

      {/* Group Sidebar + Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3 h-fit">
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
          ) : groupsQuery.isError ? (
            <p className="text-xs text-rose-600 py-3 text-center">
              {getVietnameseErrorMessage(groupsQuery.error)}
            </p>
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
          {!activeGroup ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Hãy chọn hoặc tạo một nhóm để quản lý thành viên và hóa đơn.
            </p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{activeGroup.name}</h2>
                  <p className="text-[11px] text-slate-500">
                    Tạo lúc {formatDateTime(activeGroup.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={openAddMemberModal}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Thêm thành viên</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreateBillOpen(true)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tạo hóa đơn</span>
                  </button>
                </div>
              </div>

              {/* Known Group Members Chips */}
              {knownMembers.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Thành viên ({knownMembers.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {knownMembers.map((m) => (
                      <span
                        key={m.userId}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-1"
                      >
                        <span>{m.fullName}</span>
                        {m.isGuest && (
                          <span className="px-1 py-0.2 bg-slate-200 text-slate-600 rounded text-[9px] font-bold">
                            Khách
                          </span>
                        )}
                        {m.role === 'ADMIN' && (
                          <span className="px-1 py-0.2 bg-emerald-100 text-emerald-800 rounded text-[9px] font-bold">
                            Admin
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Group Bills List */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Hóa đơn trong nhóm ({groupBills.length})
                  </h3>
                </div>

                {groupBillsQuery.isLoading ? (
                  <div className="space-y-2">
                    {[1, 2].map((i) => (
                      <div key={i} className="h-16 bg-slate-100 rounded-xl animate-pulse" />
                    ))}
                  </div>
                ) : groupBillsQuery.isError ? (
                  <div className="p-4 text-center rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                    <p className="text-xs font-semibold text-rose-700">
                      {getVietnameseErrorMessage(groupBillsQuery.error)}
                    </p>
                    <button
                      type="button"
                      onClick={() => groupBillsQuery.refetch()}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Thử lại
                    </button>
                  </div>
                ) : groupBills.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Chưa có hóa đơn nào trong nhóm này.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {groupBills.map((bill) => (
                      <li
                        key={bill.id}
                        className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setSelectedBillId(bill.id)}
                              className="text-sm font-bold text-slate-900 hover:text-emerald-700 hover:underline truncate cursor-pointer text-left"
                            >
                              {bill.description || `Hóa đơn nhóm #${bill.id}`}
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
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Người trả: {bill.payerName} • {formatDateTime(bill.createdAt)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-sm font-black text-slate-900">
                            {maskAmount(formatVND(bill.totalAmount))}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedBillId(bill.id)}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer"
                          >
                            Chi tiết
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Add Member Modal */}
      {isAddMemberOpen && activeGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-member-title"
          onClick={() => setIsAddMemberOpen(false)}
        >
          <form
            onSubmit={handleAddMemberSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 id="add-member-title" className="text-base font-extrabold truncate">
                Thêm thành viên — {activeGroup.name}
              </h2>
              <button
                type="button"
                onClick={() => setIsAddMemberOpen(false)}
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setMemberMode('search');
                    setMemberError(null);
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                    memberMode === 'search'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tìm tài khoản / khách cũ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMemberMode('guest');
                    setMemberRole('MEMBER');
                    setMemberError(null);
                  }}
                  className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                    memberMode === 'guest'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tạo khách mới
                </button>
              </div>

              {memberMode === 'search' ? (
                <div className="space-y-2.5">
                  {selectedUser ? (
                    <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-900 truncate">
                          {selectedUser.fullName || selectedUser.username}
                          {selectedUser.isGuest ? ' (Khách)' : ` (@${selectedUser.username})`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedUser(null)}
                        className="text-xs font-bold text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        Đổi
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search
                          className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={searchKeyword}
                          onChange={(e) => setSearchKeyword(e.target.value)}
                          placeholder="Nhập username hoặc tên (tối thiểu 2 ký tự)..."
                          className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                        />
                      </div>

                      {userSearchQuery.isFetching && (
                        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          Đang tìm kiếm...
                        </p>
                      )}

                      {userSearchQuery.data && userSearchQuery.data.length > 0 && (
                        <ul className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-40 overflow-y-auto bg-white">
                          {userSearchQuery.data.map((u) => (
                            <li key={u.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUser(u);
                                  if (u.isGuest) setMemberRole('MEMBER');
                                }}
                                className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                              >
                                <span className="font-semibold text-slate-900 truncate">
                                  {u.fullName || u.username}
                                  {u.isGuest ? ' (Khách)' : ` (@${u.username})`}
                                </span>
                                <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                                  Chọn
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      {debouncedSearchKeyword.length >= 2 &&
                        !userSearchQuery.isFetching &&
                        (userSearchQuery.data?.length ?? 0) === 0 && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-1.5">
                            <p className="text-xs text-slate-500">
                              Không tìm thấy tài khoản nào khớp &quot;{debouncedSearchKeyword}&quot;.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setGuestFullName(searchKeyword.trim());
                                setMemberMode('guest');
                                setMemberRole('MEMBER');
                              }}
                              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                            >
                              + Tạo khách mới tên &quot;{searchKeyword.trim()}&quot;
                            </button>
                          </div>
                        )}
                    </>
                  )}
                </div>
              ) : (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Họ và tên khách vãng lai
                  </label>
                  <input
                    type="text"
                    required
                    value={guestFullName}
                    onChange={(e) => setGuestFullName(e.target.value)}
                    placeholder="vd: Anh Tuấn (bạn công ty)"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Vai trò trong nhóm
                </label>
                <select
                  value={isGuestSelection ? 'MEMBER' : memberRole}
                  disabled={isGuestSelection}
                  onChange={(e) => setMemberRole(e.target.value as MemberRole)}
                  className="w-full p-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 disabled:bg-slate-100 disabled:text-slate-500 text-slate-900"
                >
                  <option value="MEMBER">Thành viên (MEMBER)</option>
                  <option value="ADMIN">Quản trị viên (ADMIN)</option>
                </select>
                {isGuestSelection && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Khách vãng lai được tự động gán vai trò MEMBER.
                  </p>
                )}
              </div>

              {memberError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{memberError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddMemberOpen(false)}
                  disabled={addMemberMutation.isPending}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={addMemberMutation.isPending}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {addMemberMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Thêm vào nhóm</span>
                </button>
              </div>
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

      {/* Create Group Bill Modal */}
      {isCreateBillOpen && activeGroup && (
        <AddBillModal
          isOpen
          onClose={() => setIsCreateBillOpen(false)}
          user={user}
          wallets={walletsQuery.data?.wallets ?? []}
          categories={categoriesQuery.data ?? []}
          groups={groups}
          bills={groupBills}
          initialGroupId={activeGroup.id}
          onSuccess={(msg) => setFeedback({ type: 'success', text: msg })}
        />
      )}
    </div>
  );
};
