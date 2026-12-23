import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { BalanceToggleButton } from '../components/BalanceToggleButton';
import {
  SOURCE_TYPE_LABELS,
  TX_TYPE_LABELS,
  formatDateTime,
  formatLocalISO,
  formatVND,
  toDatetimeLocalValue,
} from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type { TransactionRequest, TransactionResponse, TransactionType } from '../types';

const FINTECH_NUMBER_INPUT_CLASS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const NOW = new Date();
const CURRENT_YEAR = NOW.getFullYear();
const CURRENT_MONTH = NOW.getMonth() + 1;
// Only allow current year and past 5 years (never future years)
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, idx) => CURRENT_YEAR - idx);

const TX_TYPE_BADGE_CLASS: Record<TransactionType, string> = {
  EXPENSE: 'bg-rose-50 text-rose-700 border-rose-200',
  INCOME: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  TRANSFER: 'bg-blue-50 text-blue-700 border-blue-200',
  SETTLEMENT: 'bg-teal-50 text-teal-700 border-teal-200',
  ADJUSTMENT: 'bg-amber-50 text-amber-800 border-amber-200',
};

function getDayGroupKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getDayGroupLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const target = new Date(y, m - 1, d);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (target.toDateString() === today.toDateString()) {
    return `Hôm nay, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  }
  if (target.toDateString() === yesterday.toDateString()) {
    return `Hôm qua, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  }
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export const TransactionsView: React.FC = () => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();

  const [monthFilter, setMonthFilter] = useState<string>(String(CURRENT_MONTH));
  const [yearFilter, setYearFilter] = useState<string>(String(CURRENT_YEAR));
  const [walletFilter, setWalletFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Manual Transaction Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('EXPENSE');
  const [txAmount, setTxAmount] = useState('');
  const [txWalletId, setTxWalletId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txNote, setTxNote] = useState('');
  const [txDate, setTxDate] = useState(() => toDatetimeLocalValue());
  const [createError, setCreateError] = useState<string | null>(null);

  // Detail & Delete Modal
  const [selectedTx, setSelectedTx] = useState<TransactionResponse | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => api.wallets.getAll(),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.categories.getAll(),
  });

  const queryParams = useMemo(
    () => ({
      month: yearFilter && monthFilter ? Number(monthFilter) : undefined,
      year: yearFilter ? Number(yearFilter) : undefined,
      walletId: walletFilter ? Number(walletFilter) : undefined,
    }),
    [monthFilter, yearFilter, walletFilter]
  );

  const transactionsQuery = useQuery({
    queryKey: [
      'transactions',
      queryParams.month ?? 'all',
      queryParams.year ?? 'all',
      queryParams.walletId ?? 'all',
    ],
    queryFn: () => api.transactions.getAll(queryParams),
  });

  const wallets = useMemo(() => walletsQuery.data?.wallets ?? [], [walletsQuery.data?.wallets]);
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const filteredCategories = useMemo(() => {
    if (txType === 'INCOME' || txType === 'EXPENSE') {
      return categories.filter((c) => c.type === txType);
    }
    return categories;
  }, [categories, txType]);

  const rawTransactions = useMemo(() => transactionsQuery.data ?? [], [transactionsQuery.data]);

  // Accounting rule: Income/Expense/Surplus ONLY counts INCOME and EXPENSE
  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of rawTransactions) {
      if (tx.type === 'INCOME') income += tx.amount;
      else if (tx.type === 'EXPENSE') expense += tx.amount;
    }
    return { income, expense, surplus: income - expense };
  }, [rawTransactions]);

  const visibleTransactions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...rawTransactions]
      .filter((tx) => {
        const matchesType = typeFilter === 'ALL' || tx.type === typeFilter;
        const matchesQuery =
          !q ||
          (tx.note || '').toLowerCase().includes(q) ||
          (tx.categoryName || '').toLowerCase().includes(q) ||
          (tx.walletName || '').toLowerCase().includes(q) ||
          TX_TYPE_LABELS[tx.type].toLowerCase().includes(q);
        return matchesType && matchesQuery;
      })
      .sort(
        (a, b) =>
          new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
      );
  }, [rawTransactions, typeFilter, searchTerm]);

  // Group visible transactions by calendar day
  const groupedByDay = useMemo(() => {
    const map = new Map<
      string,
      { dayKey: string; items: TransactionResponse[]; dayIncome: number; dayExpense: number }
    >();
    for (const tx of visibleTransactions) {
      const dayKey = getDayGroupKey(tx.transactionDate);
      const bucket = map.get(dayKey) ?? { dayKey, items: [], dayIncome: 0, dayExpense: 0 };
      bucket.items.push(tx);
      if (tx.type === 'INCOME') bucket.dayIncome += tx.amount;
      else if (tx.type === 'EXPENSE') bucket.dayExpense += tx.amount;
      map.set(dayKey, bucket);
    }
    return Array.from(map.values());
  }, [visibleTransactions]);

  const isAtCurrentMonthYear =
    Number(yearFilter) === CURRENT_YEAR && Number(monthFilter) === CURRENT_MONTH;
  const isDefaultFilter =
    yearFilter === String(CURRENT_YEAR) &&
    monthFilter === String(CURRENT_MONTH) &&
    walletFilter === '' &&
    typeFilter === 'ALL' &&
    searchTerm.trim() === '';

  const scopeLabel = useMemo(() => {
    const parts: string[] = [];
    if (yearFilter && monthFilter) parts.push(`Tháng ${monthFilter}/${yearFilter}`);
    else if (yearFilter) parts.push(`Năm ${yearFilter}`);
    else parts.push('Toàn bộ thời gian');

    if (walletFilter) {
      const w = wallets.find((item) => String(item.id) === walletFilter);
      if (w) parts.push(`Ví ${w.name}`);
    }
    return parts.join(' • ');
  }, [yearFilter, monthFilter, walletFilter, wallets]);

  const handleStepMonth = (delta: -1 | 1) => {
    const y = Number(yearFilter) || CURRENT_YEAR;
    const m = Number(monthFilter) || CURRENT_MONTH;
    const d = new Date(y, m - 1 + delta, 1);
    const nextY = d.getFullYear();
    const nextM = d.getMonth() + 1;
    if (nextY > CURRENT_YEAR || (nextY === CURRENT_YEAR && nextM > CURRENT_MONTH)) {
      return;
    }
    if (nextY < CURRENT_YEAR - 5) {
      return;
    }
    setYearFilter(String(nextY));
    setMonthFilter(String(nextM));
  };

  const handleResetFilters = () => {
    setYearFilter(String(CURRENT_YEAR));
    setMonthFilter(String(CURRENT_MONTH));
    setWalletFilter('');
    setTypeFilter('ALL');
    setSearchTerm('');
  };

  const invalidateFinancials = () => {
    queryClient.invalidateQueries({ queryKey: ['wallets'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['bills'] });
    queryClient.invalidateQueries({ queryKey: ['debts'] });
    queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: TransactionRequest) => api.transactions.create(payload),
    onSuccess: () => {
      setIsCreateOpen(false);
      setCreateError(null);
      setFeedback({ type: 'success', text: 'Đã thêm giao dịch thành công!' });
      invalidateFinancials();
    },
    onError: (err) => {
      setCreateError(getVietnameseErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.transactions.delete(id),
    onSuccess: () => {
      setSelectedTx(null);
      setConfirmingDelete(false);
      setFeedback({
        type: 'success',
        text: 'Đã xóa giao dịch thành công (các hóa đơn liên kết nếu có đã được hủy).',
      });
      invalidateFinancials();
    },
    onError: (err) => {
      setConfirmingDelete(false);
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const openCreateModal = () => {
    setFeedback(null);
    setCreateError(null);
    const defaultType: TransactionType = 'EXPENSE';
    const matchingCat = categories.find((c) => c.type === defaultType);
    setTxType(defaultType);
    setTxAmount('');
    setTxWalletId(walletFilter || (wallets[0] ? String(wallets[0].id) : ''));
    setTxCategoryId(matchingCat ? String(matchingCat.id) : '');
    setTxNote('');
    setTxDate(toDatetimeLocalValue());
    setIsCreateOpen(true);
  };

  const handleTypeChange = (nextType: TransactionType) => {
    setTxType(nextType);
    if (nextType === 'INCOME' || nextType === 'EXPENSE') {
      const matching = categories.find((c) => c.type === nextType);
      setTxCategoryId(matching ? String(matching.id) : '');
    } else {
      setTxCategoryId('');
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const walletId = Number(txWalletId);
    const amount = Number(txAmount);
    const trimmedNote = txNote.trim();

    if (!walletId) {
      setCreateError('Vui lòng chọn ví giao dịch.');
      return;
    }
    if (txAmount.trim() === '' || Number.isNaN(amount) || amount < 0) {
      setCreateError('Số tiền phải lớn hơn hoặc bằng 0 đ.');
      return;
    }
    if (trimmedNote.length > 1000) {
      setCreateError('Ghi chú không được vượt quá 1.000 ký tự.');
      return;
    }

    const parsedDate = txDate ? new Date(txDate) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    createMutation.mutate({
      walletId,
      categoryId: txCategoryId ? Number(txCategoryId) : undefined,
      amount,
      note: trimmedNote || undefined,
      type: txType,
      sourceType: 'MANUAL',
      transactionDate: formatLocalISO(safeDate),
    });
  };

  const renderAmountPrefixAndColor = (type: TransactionType) => {
    if (type === 'EXPENSE') return { prefix: '-', color: 'text-rose-600' };
    if (type === 'INCOME' || type === 'SETTLEMENT') return { prefix: '+', color: 'text-emerald-600' };
    if (type === 'ADJUSTMENT') return { prefix: '±', color: 'text-amber-700' };
    return { prefix: '↔', color: 'text-blue-600' };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Sổ Giao Dịch
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Theo dõi lịch sử thu chi nhóm theo từng ngày, chuyển tháng nhanh và ghi nhận thủ công.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <BalanceToggleButton showLabel />
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm giao dịch</span>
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

      {/* Accounting Summary (INCOME & EXPENSE only) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap px-1">
          <span className="text-xs font-bold text-slate-700">Tổng hợp: {scopeLabel}</span>
          <span className="text-xs font-semibold text-slate-500">
            Hiển thị <strong className="text-slate-900">{visibleTransactions.length}</strong> giao
            dịch
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tổng thu</span>
            </div>
            {transactionsQuery.isLoading ? (
              <div className="h-7 w-32 bg-slate-200 rounded-lg animate-pulse mt-2" />
            ) : (
              <p className="text-xl sm:text-2xl font-black text-emerald-600 mt-1">
                +{maskAmount(formatVND(summary.income))}
              </p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-700">
              <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tổng chi</span>
            </div>
            {transactionsQuery.isLoading ? (
              <div className="h-7 w-32 bg-slate-200 rounded-lg animate-pulse mt-2" />
            ) : (
              <p className="text-xl sm:text-2xl font-black text-rose-600 mt-1">
                -{maskAmount(formatVND(summary.expense))}
              </p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Thặng dư (Thu - Chi)
            </p>
            {transactionsQuery.isLoading ? (
              <div className="h-7 w-32 bg-slate-200 rounded-lg animate-pulse mt-2" />
            ) : (
              <p
                className={`text-xl sm:text-2xl font-black mt-1 ${
                  summary.surplus >= 0 ? 'text-slate-900' : 'text-rose-600'
                }`}
              >
                {summary.surplus >= 0 ? '+' : ''}
                {maskAmount(formatVND(summary.surplus))}
              </p>
            )}
          </div>
        </div>
        <p className="text-[11px] text-slate-500 px-1">
          * Chỉ tính giao dịch <strong>Thu nhập</strong> và <strong>Chi tiêu</strong>. Đã loại trừ{' '}
          <strong>Chuyển ví</strong>, <strong>Tất toán</strong> và <strong>Điều chỉnh số dư</strong>.
        </p>
      </section>

      {/* Filters & Grouped List */}
      <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
        {/* Filter Controls */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
            {/* Unified Period Selector (< Month Year >) */}
            <div className="lg:col-span-5">
              <label className="text-[11px] font-bold text-slate-500 block mb-1">
                Kỳ giao dịch
              </label>
              <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => handleStepMonth(-1)}
                  className="p-1.5 rounded-lg hover:bg-white text-slate-700 transition cursor-pointer shrink-0"
                  aria-label="Tháng trước"
                  title="Tháng trước"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>

                <select
                  aria-label="Tháng"
                  value={monthFilter}
                  disabled={!yearFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="flex-1 min-w-0 p-1.5 text-xs font-bold rounded-lg border border-transparent hover:border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-slate-900 cursor-pointer"
                >
                  <option value="">{yearFilter ? 'Cả năm' : 'Chọn năm'}</option>
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option
                      key={m}
                      value={m}
                      disabled={Number(yearFilter) === CURRENT_YEAR && m > CURRENT_MONTH}
                    >
                      Tháng {m}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Năm"
                  value={yearFilter}
                  onChange={(e) => {
                    const nextY = e.target.value;
                    setYearFilter(nextY);
                    if (!nextY) {
                      setMonthFilter('');
                    } else if (
                      Number(nextY) === CURRENT_YEAR &&
                      Number(monthFilter) > CURRENT_MONTH
                    ) {
                      setMonthFilter(String(CURRENT_MONTH));
                    }
                  }}
                  className="flex-1 min-w-0 p-1.5 text-xs font-bold rounded-lg border border-transparent hover:border-slate-200 bg-white text-slate-900 cursor-pointer"
                >
                  <option value="">Tất cả năm</option>
                  {YEAR_OPTIONS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleStepMonth(1)}
                  disabled={isAtCurrentMonthYear || !yearFilter}
                  className="p-1.5 rounded-lg hover:bg-white disabled:opacity-40 disabled:hover:bg-transparent text-slate-700 transition cursor-pointer shrink-0"
                  aria-label="Tháng sau"
                  title="Tháng sau"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className="text-[11px] font-bold text-slate-500 block mb-1">Ví</label>
              <select
                value={walletFilter}
                onChange={(e) => setWalletFilter(e.target.value)}
                className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-900"
              >
                <option value="">Tất cả ví</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-4">
              <label className="text-[11px] font-bold text-slate-500 block mb-1">Tìm kiếm</label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Ghi chú, danh mục..."
                    className="w-full pl-8 pr-2.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                  />
                </div>

                {!isDefaultFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-emerald-700 text-xs font-bold inline-flex items-center gap-1 shrink-0 transition cursor-pointer"
                    title="Đặt lại bộ lọc về mặc định"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Đặt lại</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Type Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl border border-slate-200">
            {(['ALL', 'EXPENSE', 'INCOME', 'TRANSFER', 'SETTLEMENT', 'ADJUSTMENT'] as const).map(
              (filterKey) => (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setTypeFilter(filterKey)}
                  className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg whitespace-nowrap transition cursor-pointer ${
                    typeFilter === filterKey
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {filterKey === 'ALL'
                    ? `Tất cả (${rawTransactions.length})`
                    : TX_TYPE_LABELS[filterKey]}
                </button>
              )
            )}
          </div>
        </div>

        {/* List Grouped by Day */}
        {transactionsQuery.isLoading ? (
          <div className="space-y-3 py-2">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-3 rounded-2xl bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-200 animate-pulse" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-36 bg-slate-200 rounded animate-pulse" />
                    <div className="h-3 w-24 bg-slate-200 rounded animate-pulse" />
                  </div>
                </div>
                <div className="h-4 w-20 bg-slate-200 rounded animate-pulse" />
              </div>
            ))}
          </div>
        ) : transactionsQuery.isError ? (
          <div className="p-6 text-center rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
            <p className="text-xs font-semibold text-rose-700">
              {getVietnameseErrorMessage(transactionsQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => transactionsQuery.refetch()}
              className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : groupedByDay.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <ReceiptText className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-600">Không có giao dịch nào</p>
            <p className="text-xs text-slate-400">
              Thử thay đổi bộ lọc hoặc nhấn &quot;Thêm giao dịch&quot; để ghi nhận mới.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedByDay.map((group) => (
              <div key={group.dayKey} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-xs font-extrabold text-slate-700">
                    {getDayGroupLabel(group.dayKey)}
                  </span>
                  <div className="flex items-center gap-2.5 text-[11px] font-bold">
                    {group.dayIncome > 0 && (
                      <span className="text-emerald-600">
                        +{maskAmount(formatVND(group.dayIncome))}
                      </span>
                    )}
                    {group.dayExpense > 0 && (
                      <span className="text-rose-600">
                        -{maskAmount(formatVND(group.dayExpense))}
                      </span>
                    )}
                  </div>
                </div>

                <ul className="divide-y divide-slate-100">
                  {group.items.map((tx) => {
                    const isExpense = tx.type === 'EXPENSE';
                    const isIncome = tx.type === 'INCOME' || tx.type === 'SETTLEMENT';
                    const isAdjustment = tx.type === 'ADJUSTMENT';
                    const { prefix, color } = renderAmountPrefixAndColor(tx.type);

                    return (
                      <li key={tx.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingDelete(false);
                            setSelectedTx(tx);
                          }}
                          className="w-full text-left flex items-center justify-between py-3 px-2 hover:bg-slate-50 rounded-xl transition gap-3 cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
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
                                <ArrowUpRight className="w-5 h-5" aria-hidden="true" />
                              ) : isIncome ? (
                                <ArrowDownLeft className="w-5 h-5" aria-hidden="true" />
                              ) : isAdjustment ? (
                                <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
                              ) : (
                                <ArrowRightLeft className="w-5 h-5" aria-hidden="true" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                  {tx.note || tx.categoryName || TX_TYPE_LABELS[tx.type]}
                                </p>
                                <span
                                  className={`px-1.5 py-0.5 border text-[10px] font-bold rounded-md ${TX_TYPE_BADGE_CLASS[tx.type]}`}
                                >
                                  {TX_TYPE_LABELS[tx.type]}
                                </span>
                                {tx.sourceType && (
                                  <span className="px-1.5 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-semibold rounded-md">
                                    {SOURCE_TYPE_LABELS[tx.sourceType]}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                                <span className="font-semibold text-slate-700">{tx.walletName}</span>
                                {tx.categoryName && (
                                  <>
                                    <span>•</span>
                                    <span>{tx.categoryName}</span>
                                  </>
                                )}
                                <span>•</span>
                                <span>{formatDateTime(tx.transactionDate)}</span>
                              </div>
                            </div>
                          </div>

                          <span className={`font-extrabold text-xs sm:text-sm shrink-0 ${color}`}>
                            {prefix} {maskAmount(formatVND(tx.amount))}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create Manual Transaction Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-tx-title"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h2 id="create-tx-title" className="text-base font-extrabold">
                Thêm giao dịch thủ công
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

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Loại giao dịch</label>
                <select
                  value={txType}
                  onChange={(e) => handleTypeChange(e.target.value as TransactionType)}
                  className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                >
                  <option value="EXPENSE">Chi tiêu</option>
                  <option value="INCOME">Thu nhập</option>
                  <option value="TRANSFER">Chuyển ví</option>
                  <option value="SETTLEMENT">Tất toán</option>
                  <option value="ADJUSTMENT">Điều chỉnh số dư</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Số tiền (VND)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="45000"
                    className={`w-full p-2.5 text-sm font-extrabold rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Ví</label>
                  <select
                    required
                    value={txWalletId}
                    onChange={(e) => setTxWalletId(e.target.value)}
                    className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                  >
                    {wallets.length === 0 && <option value="">Chưa có ví</option>}
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({maskAmount(formatVND(w.balance))})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Danh mục</label>
                <select
                  value={txCategoryId}
                  onChange={(e) => setTxCategoryId(e.target.value)}
                  className="w-full p-2.5 text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                >
                  <option value="">Không chọn</option>
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Thời gian giao dịch (giờ địa phương)
                </label>
                <input
                  type="datetime-local"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full p-2.5 text-sm rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Ghi chú (tối đa 1.000 ký tự)
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="vd: Ăn trưa cơm tấm..."
                  className="w-full p-2.5 text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 resize-none"
                />
                <p className="text-[11px] text-slate-400 text-right mt-0.5">
                  {txNote.length}/1000
                </p>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{createError}</span>
                </div>
              )}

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
                  disabled={createMutation.isPending || wallets.length === 0}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {createMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Lưu giao dịch</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Transaction Detail & Delete Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-detail-title"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h2 id="tx-detail-title" className="text-base font-extrabold">
                Chi tiết giao dịch #{selectedTx.id}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="text-center space-y-1.5 py-2">
                <span
                  className={`inline-block px-2.5 py-1 rounded-lg border text-xs font-bold ${TX_TYPE_BADGE_CLASS[selectedTx.type]}`}
                >
                  {TX_TYPE_LABELS[selectedTx.type]}
                </span>
                <p
                  className={`text-3xl font-black tracking-tight ${renderAmountPrefixAndColor(selectedTx.type).color}`}
                >
                  {renderAmountPrefixAndColor(selectedTx.type).prefix}{' '}
                  {maskAmount(formatVND(selectedTx.amount))}
                </p>
              </div>

              <dl className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 font-semibold">Ví</dt>
                  <dd className="text-slate-900 font-bold">{selectedTx.walletName}</dd>
                </div>
                {selectedTx.categoryName && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500 font-semibold">Danh mục</dt>
                    <dd className="text-slate-900 font-bold">{selectedTx.categoryName}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 font-semibold">Nguồn ghi nhận</dt>
                  <dd className="text-slate-900 font-bold">
                    {selectedTx.sourceType
                      ? SOURCE_TYPE_LABELS[selectedTx.sourceType]
                      : 'Không xác định'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500 font-semibold">Ngày giao dịch</dt>
                  <dd className="text-slate-900 font-bold">
                    {formatDateTime(selectedTx.transactionDate)}
                  </dd>
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <dt className="text-slate-500 font-semibold mb-1">Ghi chú</dt>
                  <dd className="text-slate-900 font-medium whitespace-pre-wrap">
                    {selectedTx.note || 'Không có ghi chú'}
                  </dd>
                </div>
              </dl>

              {confirmingDelete ? (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2.5">
                  <p className="text-xs font-semibold text-rose-800 leading-relaxed">
                    Lưu ý: Nếu giao dịch này gắn với một <strong>hóa đơn chia tiền</strong>, việc
                    xóa giao dịch sẽ <strong>tự động hủy luôn hóa đơn</strong> và hoàn tác công nợ
                    liên quan. Bạn có chắc muốn xóa?
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      disabled={deleteMutation.isPending}
                      className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Không xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(selectedTx.id)}
                      disabled={deleteMutation.isPending}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {deleteMutation.isPending && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>Xác nhận xóa</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Xóa giao dịch</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTx(null)}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
