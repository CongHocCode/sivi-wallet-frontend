import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  Plus,
  Scale,
  Search,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { useDebounce } from '../hooks/useDebounce';
import { rebalanceParticipants, type SplitParticipant } from '../lib/billUtils';
import { formatVND } from '../lib/formatters';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type {
  BillResponse,
  Category,
  GroupResponse,
  UserResponse,
  WalletResponse,
} from '../types';

interface AddBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserResponse | null;
  wallets: WalletResponse[];
  categories: Category[];
  groups: GroupResponse[];
  bills: BillResponse[];
  initialGroupId?: number | null;
  onSuccess?: (message: string) => void;
}

type PayerMode = 'ME' | 'OTHER';

interface SelectedOtherPayer {
  userId: number | null;
  localUserId: number;
  fullName: string;
  isGuest?: boolean;
  isAutoAddedFromPayer?: boolean;
}

const FINTECH_NUMBER_INPUT_CLASS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

export const AddBillModal: React.FC<AddBillModalProps> = ({
  isOpen,
  onClose,
  user,
  wallets,
  categories,
  groups,
  bills,
  initialGroupId = null,
  onSuccess,
}) => {
  const queryClient = useQueryClient();

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'EXPENSE'),
    [categories]
  );

  // Form States
  const [description, setDescription] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [categoryId, setCategoryId] = useState(() =>
    expenseCategories[0] ? String(expenseCategories[0].id) : ''
  );
  const [groupId, setGroupId] = useState<string>(() =>
    initialGroupId ? String(initialGroupId) : ''
  );

  // Payer Mode States
  const [payerMode, setPayerMode] = useState<PayerMode>('ME');
  const [walletId, setWalletId] = useState(() => (wallets[0] ? String(wallets[0].id) : ''));
  const [otherPayerKeyword, setOtherPayerKeyword] = useState('');
  const [selectedOtherPayer, setSelectedOtherPayer] = useState<SelectedOtherPayer | null>(null);

  // Participants & Smart Pin/Lock States
  const [participants, setParticipants] = useState<SplitParticipant[]>(() =>
    user
      ? [
          {
            userId: user.id,
            fullName: user.fullName || user.username,
            isGuest: user.isGuest,
            amountShare: 0,
            isLocked: false,
          },
        ]
      : []
  );
  const [participantKeyword, setParticipantKeyword] = useState('');
  const [isAddingGuest, setIsAddingGuest] = useState(false);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestAmount, setNewGuestAmount] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const tempGuestIdRef = useRef(-1);

  const debouncedParticipantKeyword = useDebounce(participantKeyword.trim(), 300);
  const debouncedPayerKeyword = useDebounce(otherPayerKeyword.trim(), 300);

  // Search users for participants (debounced 300ms, min 2 chars)
  const participantSearchQuery = useQuery({
    queryKey: ['users-search', 'participant', debouncedParticipantKeyword],
    queryFn: () => api.users.search(debouncedParticipantKeyword),
    enabled: isOpen && debouncedParticipantKeyword.length >= 2,
  });

  // Search users for external payer (debounced 300ms, min 2 chars)
  const payerSearchQuery = useQuery({
    queryKey: ['users-search', 'payer', debouncedPayerKeyword],
    queryFn: () => api.users.search(debouncedPayerKeyword),
    enabled:
      isOpen &&
      payerMode === 'OTHER' &&
      !selectedOtherPayer &&
      debouncedPayerKeyword.length >= 2,
  });

  // Derive known group members from existing bills in the selected group + current user
  const selectedGroupMembers = useMemo<
    Array<{ userId: number; fullName: string; isGuest?: boolean }>
  >(() => {
    if (!groupId) return [];
    const targetGroupId = Number(groupId);
    const map = new Map<number, { userId: number; fullName: string; isGuest?: boolean }>();

    if (user) {
      map.set(user.id, {
        userId: user.id,
        fullName: user.fullName || user.username,
        isGuest: user.isGuest,
      });
    }

    for (const bill of bills) {
      if (bill.groupId !== targetGroupId) continue;
      if (bill.payerId && bill.payerName && !map.has(bill.payerId)) {
        map.set(bill.payerId, {
          userId: bill.payerId,
          fullName: bill.payerName,
        });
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
  }, [groupId, bills, user]);

  const totalAmount = Math.max(0, Math.round(Number(totalAmountInput) || 0));

  const { allocatedSum, lockedSum, allLocked } = useMemo(() => {
    let total = 0;
    let locked = 0;
    for (const p of participants) {
      total += p.amountShare;
      if (p.isLocked) locked += p.amountShare;
    }
    return {
      allocatedSum: total,
      lockedSum: locked,
      allLocked: participants.length > 0 && participants.every((p) => p.isLocked),
    };
  }, [participants]);

  const diff = totalAmount - allocatedSum;
  const isOverBudget = lockedSum > totalAmount || allocatedSum > totalAmount;
  const isSplitValid = totalAmount > 0 && participants.length > 0 && diff === 0;
  const isPayerReady =
    payerMode === 'ME' ||
    Boolean(
      selectedOtherPayer &&
        ((selectedOtherPayer.userId !== null && selectedOtherPayer.userId > 0) ||
          selectedOtherPayer.fullName.trim().length > 0)
    );

  const isOtherPayerInSplit = useMemo(() => {
    if (payerMode !== 'OTHER' || !selectedOtherPayer) return false;
    return participants.some((p) => p.userId === selectedOtherPayer.localUserId);
  }, [payerMode, selectedOtherPayer, participants]);

  // Payer display name and current user's share for Live Debt Summary
  const payerDisplayName = useMemo(() => {
    if (payerMode === 'ME') return 'Bạn';
    if (selectedOtherPayer?.fullName.trim()) return selectedOtherPayer.fullName.trim();
    return '';
  }, [payerMode, selectedOtherPayer]);

  const myShareAmount = useMemo(() => {
    if (!user) return 0;
    return participants.find((p) => p.userId === user.id)?.amountShare ?? 0;
  }, [user, participants]);

  const myDebtToOtherPayer = useMemo(() => {
    if (payerMode !== 'OTHER' || !selectedOtherPayer) return 0;
    if (
      !isOtherPayerInSplit &&
      participants.length === 1 &&
      user &&
      participants[0].userId === user.id
    ) {
      return totalAmount;
    }
    return myShareAmount;
  }, [payerMode, selectedOtherPayer, isOtherPayerInSplit, participants, user, totalAmount, myShareAmount]);

  const createGuestInGroupMutation = useMutation({
    mutationFn: ({ gId, fullName }: { gId: number; fullName: string }) =>
      api.groups.addMember(gId, { userId: null, fullName, role: 'MEMBER' }),
  });

  const createBillMutation = useMutation({
    mutationFn: api.bills.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['bills'] });
      queryClient.invalidateQueries({ queryKey: ['debts'] });
      queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
      onSuccess?.('Đã tạo hóa đơn chia tiền thành công!');
      onClose();
    },
    onError: (err) => {
      setErrorText(getVietnameseErrorMessage(err));
    },
  });

  if (!isOpen) return null;

  const handleTotalAmountChange = (raw: string) => {
    setTotalAmountInput(raw);
    const nextTotal = Math.max(0, Math.round(Number(raw) || 0));
    setParticipants((prev) => rebalanceParticipants(prev, nextTotal));
  };

  const toggleParticipant = (candidate: {
    userId: number;
    fullName: string;
    isGuest?: boolean;
  }) => {
    setParticipants((prev) => {
      const exists = prev.some((p) => p.userId === candidate.userId);
      const next = exists
        ? prev.filter((p) => p.userId !== candidate.userId)
        : [...prev, { ...candidate, amountShare: 0, isLocked: false }];
      return rebalanceParticipants(next, totalAmount);
    });
  };

  const selectOtherPayer = (candidate: {
    userId: number | null;
    fullName: string;
    isGuest?: boolean;
  }) => {
    setErrorText(null);
    const trimmedName = candidate.fullName.trim();
    if (!trimmedName) return;

    const normalizedName = trimmedName.toLowerCase();
    const prevPayer = selectedOtherPayer;

    // Cleanly drop the previous payer only if it was auto-added from the payer selector
    const baseParticipants =
      prevPayer?.isAutoAddedFromPayer
        ? participants.filter((p) => p.userId !== prevPayer.localUserId)
        : participants;

    // Reuse existing row when picking an existing user or a brand-new guest with the same name
    const existingMatch =
      candidate.userId !== null && candidate.userId > 0
        ? baseParticipants.find((p) => p.userId === candidate.userId)
        : baseParticipants.find(
            (p) => p.userId < 0 && p.fullName.trim().toLowerCase() === normalizedName
          );

    const localUserId =
      existingMatch?.userId ??
      (candidate.userId !== null && candidate.userId > 0
        ? Number(candidate.userId)
        : (() => {
            const id = tempGuestIdRef.current;
            tempGuestIdRef.current -= 1;
            return id;
          })());

    const alreadyInList = Boolean(existingMatch);

    const nextPayer: SelectedOtherPayer = {
      userId: candidate.userId !== null && candidate.userId > 0 ? Number(candidate.userId) : null,
      localUserId,
      fullName: trimmedName,
      isGuest: candidate.isGuest,
      isAutoAddedFromPayer: !alreadyInList,
    };

    const nextParticipants = alreadyInList
      ? baseParticipants
      : [
          ...baseParticipants,
          {
            userId: localUserId,
            fullName: trimmedName,
            isGuest: Boolean(candidate.isGuest),
            amountShare: 0,
            isLocked: false,
          },
        ];

    setSelectedOtherPayer(nextPayer);
    setOtherPayerKeyword('');
    setParticipants(rebalanceParticipants(nextParticipants, totalAmount));
  };

  const clearSelectedOtherPayer = () => {
    const prevPayer = selectedOtherPayer;
    if (prevPayer?.isAutoAddedFromPayer) {
      setParticipants((prev) =>
        rebalanceParticipants(
          prev.filter((p) => p.userId !== prevPayer.localUserId),
          totalAmount
        )
      );
    }
    setSelectedOtherPayer(null);
    setOtherPayerKeyword('');
  };

  const handleRestoreOtherPayerToSplit = () => {
    if (!selectedOtherPayer) return;
    setParticipants((prev) => {
      if (prev.some((p) => p.userId === selectedOtherPayer.localUserId)) return prev;
      return rebalanceParticipants(
        [
          ...prev,
          {
            userId: selectedOtherPayer.localUserId,
            fullName: selectedOtherPayer.fullName,
            isGuest: Boolean(selectedOtherPayer.isGuest),
            amountShare: 0,
            isLocked: false,
          },
        ],
        totalAmount
      );
    });
  };

  const handleAddParticipantFromSearch = (u: UserResponse) => {
    const candidate = {
      userId: u.id,
      fullName: u.fullName || u.username,
      isGuest: u.isGuest,
    };
    setParticipants((prev) => {
      if (prev.some((p) => p.userId === candidate.userId)) return prev;
      return rebalanceParticipants(
        [...prev, { ...candidate, amountShare: 0, isLocked: false }],
        totalAmount
      );
    });
    setParticipantKeyword('');
  };

  const handleAddGuestParticipant = async (nameOverride?: string) => {
    setErrorText(null);
    const trimmedName = (nameOverride ?? newGuestName).trim();
    if (!trimmedName) {
      setErrorText('Vui lòng nhập tên khách cần thêm.');
      return;
    }

    const rawShare = newGuestAmount.trim();
    const hasCustomShare = rawShare !== '' && !Number.isNaN(Number(rawShare)) && Number(rawShare) >= 0;
    const lockedAmount = hasCustomShare ? Math.round(Number(rawShare)) : 0;

    let guestUserId: number;
    let guestFullName = trimmedName;

    const matchingGuestPayer =
      payerMode === 'OTHER' &&
      selectedOtherPayer &&
      selectedOtherPayer.userId === null &&
      selectedOtherPayer.fullName.trim().toLowerCase() === trimmedName.toLowerCase()
        ? selectedOtherPayer
        : null;

    let replacedTempGuestId: number | null = null;
    if (matchingGuestPayer && !groupId) {
      guestUserId = matchingGuestPayer.localUserId;
      guestFullName = matchingGuestPayer.fullName;
    } else if (groupId) {
      try {
        const created = await createGuestInGroupMutation.mutateAsync({
          gId: Number(groupId),
          fullName: trimmedName,
        });
        guestUserId = created.userId;
        guestFullName = created.fullName || trimmedName;
        if (matchingGuestPayer) {
          replacedTempGuestId = matchingGuestPayer.localUserId;
          setSelectedOtherPayer({
            userId: Number(guestUserId),
            localUserId: Number(guestUserId),
            fullName: guestFullName,
            isGuest: true,
            isAutoAddedFromPayer: false,
          });
        }
      } catch (err) {
        setErrorText(getVietnameseErrorMessage(err));
        return;
      }
    } else {
      guestUserId = tempGuestIdRef.current;
      tempGuestIdRef.current -= 1;
    }

    setParticipants((prev) => {
      const cleaned =
        replacedTempGuestId !== null
          ? prev.filter((p) => p.userId !== replacedTempGuestId)
          : prev;
      if (cleaned.some((p) => p.userId === guestUserId)) return cleaned;
      const next = [
        ...cleaned,
        {
          userId: guestUserId,
          fullName: guestFullName,
          isGuest: true,
          amountShare: hasCustomShare ? lockedAmount : 0,
          isLocked: hasCustomShare,
        },
      ];
      return rebalanceParticipants(next, totalAmount);
    });

    setNewGuestName('');
    setNewGuestAmount('');
    setParticipantKeyword('');
    setIsAddingGuest(false);
  };

  const handleParticipantAmountChange = (userId: number, raw: string) => {
    const parsed = Math.max(0, Math.round(Number(raw) || 0));
    setParticipants((prev) => {
      const updated = prev.map((p) =>
        p.userId === userId ? { ...p, amountShare: parsed, isLocked: true } : p
      );
      return rebalanceParticipants(updated, totalAmount);
    });
  };

  const handleToggleLock = (userId: number) => {
    setParticipants((prev) => {
      const updated = prev.map((p) =>
        p.userId === userId ? { ...p, isLocked: !p.isLocked } : p
      );
      return rebalanceParticipants(updated, totalAmount);
    });
  };

  const handleResetEqualSplit = () => {
    setParticipants((prev) =>
      rebalanceParticipants(
        prev.map((p) => ({ ...p, isLocked: false })),
        totalAmount
      )
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    if (totalAmount <= 0) {
      setErrorText('Vui lòng nhập tổng số tiền hợp lệ.');
      return;
    }
    if (!categoryId) {
      setErrorText('Vui lòng chọn danh mục chi tiêu.');
      return;
    }
    if (participants.length === 0) {
      setErrorText('Vui lòng chọn ít nhất 1 người tham gia chia tiền.');
      return;
    }
    if (payerMode === 'OTHER' && !isPayerReady) {
      setErrorText('Vui lòng chọn hoặc chốt tên người trả hộ trước khi lưu hóa đơn.');
      return;
    }
    if (allocatedSum !== totalAmount) {
      setErrorText('Tổng số tiền đã chia phải khớp với tổng hóa đơn.');
      return;
    }

    const items = participants.map((p) =>
      p.userId > 0
        ? {
            userId: Number(p.userId),
            amountShare: p.amountShare,
          }
        : {
            // Temporary negative IDs are local placeholders for brand-new personal guests;
            // backend requires userId: null with fullName (never userId: 0).
            userId: null,
            fullName: p.fullName,
            amountShare: p.amountShare,
          }
    );

    const hasExistingOtherPayer = Boolean(
      payerMode === 'OTHER' && selectedOtherPayer?.userId && selectedOtherPayer.userId > 0
    );

    createBillMutation.mutate({
      groupId: groupId ? Number(groupId) : null,
      payerId:
        payerMode === 'ME'
          ? null
          : hasExistingOtherPayer
            ? Number(selectedOtherPayer!.userId)
            : null,
      payerName:
        payerMode === 'ME'
          ? null
          : hasExistingOtherPayer
            ? null
            : selectedOtherPayer!.fullName.trim(),
      walletId: payerMode === 'ME' && walletId ? Number(walletId) : null,
      categoryId: Number(categoryId),
      totalAmount,
      description: description.trim() || 'Hóa đơn chia tiền',
      sourceType: 'MANUAL',
      items,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-bill-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <h2 id="add-bill-modal-title" className="text-base font-extrabold">
            Tạo hóa đơn &amp; Chia tiền
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Mô tả hóa đơn
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="vd: Ăn tối team, Tiền điện..."
                className="w-full p-2.5 text-xs rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:outline-2 focus:outline-emerald-600"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Tổng tiền (VND)
              </label>
              <input
                type="number"
                min="1"
                required
                value={totalAmountInput}
                onChange={(e) => handleTotalAmountChange(e.target.value)}
                placeholder="100000"
                className={`w-full p-2.5 text-xs font-extrabold rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Danh mục</label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Nhóm chi tiêu</label>
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
              >
                <option value="">Chia lẻ cá nhân</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Who Paid Segmented Toggle */}
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <span className="text-xs font-bold text-slate-700 block">Ai đã thanh toán?</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  clearSelectedOtherPayer();
                  setPayerMode('ME');
                }}
                className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                  payerMode === 'ME'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tôi đã trả tiền
              </button>
              <button
                type="button"
                onClick={() => setPayerMode('OTHER')}
                className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                  payerMode === 'OTHER'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Người khác trả hộ
              </button>
            </div>

            {payerMode === 'ME' ? (
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">
                  Ví thanh toán
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                >
                  <option value="">Không trừ ví</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatVND(w.balance)})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-600 block">
                  Chọn người trả hộ hoặc nhập tên khách mới
                </label>

                {selectedOtherPayer ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-xs font-extrabold text-emerald-900 truncate">
                        {selectedOtherPayer.fullName}
                      </span>
                      {selectedOtherPayer.isGuest && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                          Khách
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Người trả
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={clearSelectedOtherPayer}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:text-rose-600 hover:border-rose-200 cursor-pointer shrink-0 transition"
                    >
                      Đổi
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={otherPayerKeyword}
                        onChange={(e) => setOtherPayerKeyword(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && otherPayerKeyword.trim().length >= 2) {
                            e.preventDefault();
                            selectOtherPayer({
                              userId: null,
                              fullName: otherPayerKeyword.trim(),
                              isGuest: true,
                            });
                          }
                        }}
                        placeholder="Tìm người dùng hoặc gõ tên người trả..."
                        className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900"
                      />
                    </div>

                    {payerSearchQuery.data && payerSearchQuery.data.length > 0 && (
                      <ul className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-28 overflow-y-auto bg-white">
                        {payerSearchQuery.data.map((u) => (
                          <li key={u.id}>
                            <button
                              type="button"
                              onClick={() =>
                                selectOtherPayer({
                                  userId: u.id,
                                  fullName: u.fullName || u.username,
                                  isGuest: u.isGuest,
                                })
                              }
                              className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                            >
                              <span className="font-semibold text-slate-900">
                                {u.fullName || u.username}
                                {u.isGuest ? ' (Khách)' : ` (@${u.username})`}
                              </span>
                              <span className="text-[10px] font-bold text-emerald-700">Chọn</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {otherPayerKeyword.trim().length >= 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          selectOtherPayer({
                            userId: null,
                            fullName: otherPayerKeyword.trim(),
                            isGuest: true,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Thêm khách mới: &quot;{otherPayerKeyword.trim()}&quot;</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Group Quick-Selection Chips */}
          {groupId && selectedGroupMembers.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Users className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Chọn nhanh thành viên trong nhóm</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedGroupMembers.map((member) => {
                  const isAdded = participants.some((p) => p.userId === member.userId);
                  return (
                    <button
                      key={member.userId}
                      type="button"
                      onClick={() => toggleParticipant(member)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 transition cursor-pointer ${
                        isAdded
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-500'
                      }`}
                    >
                      {isAdded && <Check className="w-3 h-3" aria-hidden="true" />}
                      <span>{member.fullName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Smart Pin/Lock & Auto-Balance Participants Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Thành viên chia tiền ({participants.length})
              </span>

              <button
                type="button"
                onClick={handleResetEqualSplit}
                disabled={participants.length === 0}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Chia đều</span>
              </button>
            </div>

            {payerMode === 'OTHER' && selectedOtherPayer && !isOtherPayerInSplit && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
                <span className="text-[11px] font-semibold text-amber-900">
                  <strong>{selectedOtherPayer.fullName}</strong> đang trả hộ 100% (không chia phần
                  vào bill).
                </span>
                <button
                  type="button"
                  onClick={handleRestoreOtherPayerToSplit}
                  className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>Thêm {selectedOtherPayer.fullName} vào chia tiền</span>
                </button>
              </div>
            )}

            {/* Search Participants + Quick Add Guest Button */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={participantKeyword}
                  onChange={(e) => setParticipantKeyword(e.target.value)}
                  placeholder="Tìm thành viên theo username hoặc tên (≥ 2 ký tự)..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsAddingGuest((prev) => {
                    const next = !prev;
                    if (next && participantKeyword.trim()) {
                      setNewGuestName(participantKeyword.trim());
                    }
                    return next;
                  });
                }}
                className={`px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1 shrink-0 transition cursor-pointer ${
                  isAddingGuest
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Thêm khách</span>
              </button>
            </div>

            {/* Inline Add New Guest Form */}
            {isAddingGuest && (
              <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-emerald-900">
                    {groupId
                      ? 'Thêm khách mới vào nhóm & danh sách chia tiền'
                      : 'Thêm khách vãng lai mới vào hóa đơn'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAddingGuest(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Đóng thêm khách"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newGuestName}
                    onChange={(e) => setNewGuestName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddGuestParticipant();
                      }
                    }}
                    placeholder="Tên khách (vd: Minh bạn Nam)"
                    className="sm:col-span-2 px-3 py-2 text-xs rounded-xl border border-emerald-300 bg-white text-slate-900 focus:outline-2 focus:outline-emerald-600"
                  />
                  <input
                    type="number"
                    min="0"
                    value={newGuestAmount}
                    onChange={(e) => setNewGuestAmount(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddGuestParticipant();
                      }
                    }}
                    placeholder="Số tiền (tự chia nếu trống)"
                    className={`px-3 py-2 text-xs font-bold rounded-xl border border-emerald-300 bg-white text-slate-900 focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] text-emerald-800/80">
                    Để trống số tiền nếu muốn tự chia đều, hoặc nhập sẵn để ghim số tiền cho khách.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleAddGuestParticipant()}
                    disabled={createGuestInGroupMutation.isPending || !newGuestName.trim()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {createGuestInGroupMutation.isPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Thêm vào bill</span>
                  </button>
                </div>
              </div>
            )}

            {participantSearchQuery.data && participantSearchQuery.data.length > 0 && (
              <ul className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-32 overflow-y-auto bg-white">
                {participantSearchQuery.data.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => handleAddParticipantFromSearch(u)}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-semibold text-slate-900">
                        {u.fullName || u.username}
                        {u.isGuest ? ' (Khách)' : ` (@${u.username})`}
                      </span>
                      <UserPlus className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {!isAddingGuest &&
              debouncedParticipantKeyword.length >= 2 &&
              !participantSearchQuery.isFetching &&
              (participantSearchQuery.data?.length ?? 0) === 0 && (
                <button
                  type="button"
                  onClick={() => void handleAddGuestParticipant(participantKeyword.trim())}
                  disabled={createGuestInGroupMutation.isPending}
                  className="w-full px-3 py-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Không tìm thấy tài khoản — Thêm &quot;{participantKeyword.trim()}&quot; làm
                    khách mới
                  </span>
                </button>
              )}

            {/* Participants Horizontal Rows with Lock/Unlock & Auto-Balance */}
            {participants.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                Chưa có thành viên nào được chọn.
              </p>
            ) : (
              <ul className="space-y-2">
                {participants.map((p) => {
                  const isMe = user?.id === p.userId;
                  const isPayer =
                    (payerMode === 'ME' && isMe) ||
                    (payerMode === 'OTHER' &&
                      selectedOtherPayer !== null &&
                      selectedOtherPayer.localUserId === p.userId);

                  return (
                    <li
                      key={p.userId}
                      className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border transition ${
                        p.isLocked
                          ? 'bg-amber-50/50 border-amber-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {p.fullName}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            Tôi
                          </span>
                        )}
                        {p.isGuest && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                            Khách
                          </span>
                        )}
                        {isPayer && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Người trả
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleLock(p.userId)}
                          title={
                            p.isLocked
                              ? 'Đang ghim số tiền — Nhấn để mở khóa và tự cân bằng'
                              : 'Tự động cân bằng — Nhấn để ghim số tiền'
                          }
                          aria-label={
                            p.isLocked
                              ? `Mở khóa số tiền của ${p.fullName}`
                              : `Ghim số tiền của ${p.fullName}`
                          }
                          aria-pressed={p.isLocked}
                          className={`p-1.5 rounded-lg border transition cursor-pointer ${
                            p.isLocked
                              ? 'bg-amber-100 border-amber-300 text-amber-800 hover:bg-amber-200'
                              : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700'
                          }`}
                        >
                          {p.isLocked ? (
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>

                        <input
                          type="number"
                          min="0"
                          value={p.amountShare}
                          onChange={(e) => handleParticipantAmountChange(p.userId, e.target.value)}
                          aria-label={`Số tiền của ${p.fullName}`}
                          className={`w-28 px-2.5 py-1.5 text-right text-xs font-extrabold rounded-lg border bg-white text-slate-900 focus:outline-2 focus:outline-emerald-600 ${
                            p.isLocked ? 'border-amber-300' : 'border-slate-300'
                          } ${FINTECH_NUMBER_INPUT_CLASS}`}
                        />

                        <button
                          type="button"
                          onClick={() => toggleParticipant(p)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                          aria-label={`Xóa ${p.fullName}`}
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Live Allocation Status Bar */}
            {participants.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-bold">
                  <span className="text-slate-700">
                    Đã chia: {formatVND(allocatedSum)} / Tổng: {formatVND(totalAmount)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md ${
                        diff === 0 && totalAmount > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : isOverBudget
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {totalAmount === 0
                        ? 'Nhập tổng tiền'
                        : diff === 0
                          ? 'Khớp 100%'
                          : diff > 0
                            ? `Còn thiếu ${formatVND(diff)}`
                            : `Vượt quá ${formatVND(Math.abs(diff))}`}
                    </span>

                    {allLocked && diff !== 0 && (
                      <button
                        type="button"
                        onClick={handleResetEqualSplit}
                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold cursor-pointer transition"
                      >
                        Mở khóa chia lại
                      </button>
                    )}
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      diff === 0 && totalAmount > 0
                        ? 'bg-emerald-600'
                        : isOverBudget
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                    }`}
                    style={{
                      width: `${
                        totalAmount > 0 ? Math.min((allocatedSum / totalAmount) * 100, 100) : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer: Live Debt Summary + Actions */}
        <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 leading-relaxed">
            {payerMode === 'ME' ? (
              <span>
                Tóm tắt: <strong className="text-slate-900">Bạn</strong> trả{' '}
                <strong className="text-slate-900">{formatVND(totalAmount)}</strong> • Phần của bạn:{' '}
                <strong className="text-emerald-700">{formatVND(myShareAmount)}</strong>
              </span>
            ) : selectedOtherPayer ? (
              <span>
                Tóm tắt: <strong className="text-slate-900">{payerDisplayName}</strong> trả{' '}
                <strong className="text-slate-900">{formatVND(totalAmount)}</strong> • Bạn nợ{' '}
                <strong className="text-slate-900">{payerDisplayName}</strong>{' '}
                <strong className="text-rose-600">{formatVND(myDebtToOtherPayer)}</strong>
              </span>
            ) : (
              <span className="text-amber-700">
                Tóm tắt: Chưa chọn người trả hộ • Tổng hóa đơn:{' '}
                <strong className="text-slate-900">{formatVND(totalAmount)}</strong>
              </span>
            )}
          </div>

          {errorText ? (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{errorText}</span>
            </div>
          ) : payerMode === 'OTHER' && !isPayerReady ? (
            <div
              role="status"
              className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Vui lòng chọn người dùng hoặc nhấn &quot;Thêm khách mới&quot; ở mục Người khác trả
                hộ trước khi lưu hóa đơn.
              </span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={createBillMutation.isPending || !isSplitValid || !isPayerReady}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {createBillMutation.isPending && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>Lưu hóa đơn</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
