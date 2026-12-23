import React, { useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Flame,
  Loader2,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet as WalletIcon,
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
  getGreetingName,
  toDatetimeLocalValue,
} from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type {
  AiParsedTransactionResponse,
  TransactionRequest,
  TransactionResponse,
  TransactionType,
  UserResponse,
} from '../types';

export type NavTab = 'dashboard' | 'transactions' | 'wallets' | 'debts' | 'groups';

interface DashboardViewProps {
  user: UserResponse | null;
  onNavigate: (tab: NavTab) => void;
}

function getTopExpenseCategory(transactions: TransactionResponse[]): string {
  const expenses = transactions.filter((t) => t.type === 'EXPENSE');
  if (expenses.length === 0) return 'Chưa có chi tiêu';

  const totals = new Map<string, number>();
  for (const tx of expenses) {
    const key = tx.categoryName || 'Khác';
    totals.set(key, (totals.get(key) ?? 0) + tx.amount);
  }

  let topCategory = 'Khác';
  let maxAmount = -1;
  for (const [name, sum] of totals.entries()) {
    if (sum > maxAmount) {
      maxAmount = sum;
      topCategory = name;
    }
  }
  return topCategory;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ user, onNavigate }) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  // Local UI state for Quick AI Bar & Recent Transactions filters
  const [nlpInput, setNlpInput] = useState('');
  const [parsedDraft, setParsedDraft] = useState<{
    amount: string;
    type: TransactionType;
    walletId: string;
    categoryId: string;
    note: string;
    transactionDate: string;
  } | null>(null);
  const [aiFeedback, setAiFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [ocrResult, setOcrResult] = useState<string | null>(null);

  const [txFilter, setTxFilter] = useState<'ALL' | TransactionType>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputId = useId();

  // --- Live Queries ---
  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: api.wallets.getAll,
  });

  const transactionsQuery = useQuery({
    queryKey: ['transactions', currentMonth, currentYear],
    queryFn: () => api.transactions.getAll({ month: currentMonth, year: currentYear }),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: api.categories.getAll,
  });

  const wallets = walletsQuery.data?.wallets ?? [];
  const totalBalance = walletsQuery.data?.totalBalance ?? 0;
  const transactions = useMemo(
    () => transactionsQuery.data ?? [],
    [transactionsQuery.data]
  );
  const categories = categoriesQuery.data ?? [];

  // Computed Cashflow Metrics
  const { monthlyIncome, monthlyExpense, todayExpense, topCategory } = useMemo(() => {
    const todayStr = new Date().toDateString();
    let income = 0;
    let expense = 0;
    let today = 0;

    for (const tx of transactions) {
      if (tx.type === 'INCOME') {
        income += tx.amount;
      } else if (tx.type === 'EXPENSE') {
        expense += tx.amount;
        if (new Date(tx.transactionDate).toDateString() === todayStr) {
          today += tx.amount;
        }
      }
    }

    return {
      monthlyIncome: income,
      monthlyExpense: expense,
      todayExpense: today,
      topCategory: getTopExpenseCategory(transactions),
    };
  }, [transactions]);

  // AI Coach Roast Query (runs when transactions finish loading)
  const roastQuery = useQuery({
    queryKey: ['coach-roast', monthlyIncome, monthlyExpense, topCategory],
    queryFn: () =>
      api.ai.coachRoast({
        totalIncome: monthlyIncome,
        totalExpense: monthlyExpense,
        topCategory,
      }),
    enabled: !transactionsQuery.isLoading && transactions.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // --- Mutations ---
  const parseTextMutation = useMutation({
    mutationFn: (text: string) => api.ai.parseText({ text }),
    onSuccess: (parsed: AiParsedTransactionResponse) => {
      setAiFeedback(null);
      const defaultWalletId =
        parsed.walletId ??
        wallets.find((w) =>
          parsed.walletName
            ? w.name.toLowerCase().includes(parsed.walletName.toLowerCase())
            : false
        )?.id ??
        wallets[0]?.id;

      const defaultCategoryId =
        parsed.categoryId ??
        categories.find((c) =>
          parsed.categoryName
            ? c.name.toLowerCase().includes(parsed.categoryName.toLowerCase())
            : false
        )?.id ??
        categories[0]?.id;

      setParsedDraft({
        amount: parsed.amount ? String(parsed.amount) : '',
        type: parsed.type ?? 'EXPENSE',
        walletId: defaultWalletId ? String(defaultWalletId) : '',
        categoryId: defaultCategoryId ? String(defaultCategoryId) : '',
        note: parsed.note ?? nlpInput.trim(),
        transactionDate: toDatetimeLocalValue(parsed.transactionDate),
      });
    },
    onError: (err) => {
      setAiFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const createTxMutation = useMutation({
    mutationFn: (payload: TransactionRequest) => api.transactions.create(payload),
    onSuccess: () => {
      setParsedDraft(null);
      setNlpInput('');
      setAiFeedback({ type: 'success', text: 'Đã lưu giao dịch thành công!' });
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
    },
    onError: (err) => {
      setAiFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const ocrMutation = useMutation({
    mutationFn: (file: File) => api.ai.receiptOcr(file),
    onSuccess: (data) => {
      setAiFeedback(null);
      setOcrResult(data);
    },
    onError: (err) => {
      setAiFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const deleteTxMutation = useMutation({
    mutationFn: (id: number) => api.transactions.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
    },
  });

  const handleNlpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nlpInput.trim();
    if (!trimmed || parseTextMutation.isPending) return;
    setOcrResult(null);
    parseTextMutation.mutate(trimmed);
  };

  const handleConfirmSaveParsed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedDraft) return;
    const amount = Number(parsedDraft.amount);
    const walletId = Number(parsedDraft.walletId);
    if (!walletId || Number.isNaN(amount) || amount <= 0) {
      setAiFeedback({ type: 'error', text: 'Vui lòng chọn ví và nhập số tiền hợp lệ.' });
      return;
    }

    const isoDate = parsedDraft.transactionDate
      ? formatLocalISO(new Date(parsedDraft.transactionDate))
      : formatLocalISO(new Date());

    createTxMutation.mutate({
      walletId,
      categoryId: parsedDraft.categoryId ? Number(parsedDraft.categoryId) : undefined,
      amount,
      type: parsedDraft.type,
      note: parsedDraft.note.trim() || undefined,
      sourceType: 'AI_VOICE',
      transactionDate: isoDate,
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    ocrMutation.mutate(file);
    e.target.value = '';
  };

  // Filtered recent transactions
  const filteredTransactions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        const matchesType = txFilter === 'ALL' || tx.type === txFilter;
        const matchesQuery =
          !q ||
          (tx.note || '').toLowerCase().includes(q) ||
          (tx.categoryName || '').toLowerCase().includes(q) ||
          (tx.walletName || '').toLowerCase().includes(q);
        return matchesType && matchesQuery;
      })
      .sort(
        (a, b) =>
          new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
      );
  }, [transactions, txFilter, searchTerm]);

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Chào buổi sáng';
    if (hour < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
  }, []);

  const expenseRatio =
    monthlyIncome > 0 ? Math.min((monthlyExpense / monthlyIncome) * 100, 100) : 0;

  return (
    <div className="space-y-6">
      {/* Page Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
            {greetingText}, {getGreetingName(user)}!
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Hôm nay bạn đã chi tiêu{' '}
            <span className="font-bold text-rose-600">{maskAmount(formatVND(todayExpense))}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('wallets')}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 text-slate-700 text-xs font-bold shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
          >
            <WalletIcon className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>Quản lý ví ({wallets.length})</span>
          </button>
        </div>
      </div>

      {/* Top Row: Balance Hero Card + AI Financial Coach Roast */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
        {/* Hero Balance & Monthly Cashflow */}
        <div className="lg:col-span-2 bg-slate-900 rounded-2xl sm:rounded-3xl p-5 sm:p-7 text-white relative overflow-hidden shadow-md flex flex-col justify-between min-h-[210px]">
          <div className="relative z-10 space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-widest font-bold text-slate-400">
                Tổng số dư khả dụng
              </p>
              {walletsQuery.isLoading ? (
                <div className="h-9 w-48 bg-slate-800 rounded-xl animate-pulse mt-1.5" />
              ) : (
                <div className="flex items-center gap-3 mt-1">
                  <BalanceToggleButton variant="light" />
                  <p className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                    {maskAmount(formatVND(totalBalance))}
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-3 sm:p-4">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-semibold uppercase">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Thu nhập tháng {currentMonth}</span>
                </div>
                {transactionsQuery.isLoading ? (
                  <div className="h-6 w-28 bg-slate-700 rounded-lg animate-pulse mt-1.5" />
                ) : (
                  <p className="font-extrabold text-sm sm:text-lg text-emerald-400 mt-1">
                    +{maskAmount(formatVND(monthlyIncome))}
                  </p>
                )}
              </div>

              <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-3 sm:p-4">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-semibold uppercase">
                  <TrendingDown className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  <span>Chi tiêu tháng {currentMonth}</span>
                </div>
                {transactionsQuery.isLoading ? (
                  <div className="h-6 w-28 bg-slate-700 rounded-lg animate-pulse mt-1.5" />
                ) : (
                  <p className="font-extrabold text-sm sm:text-lg text-rose-400 mt-1">
                    -{maskAmount(formatVND(monthlyExpense))}
                  </p>
                )}
              </div>
            </div>

            {/* Expense-to-Income Progress Bar */}
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className="text-slate-300">Tỉ lệ Chi / Thu tháng này</span>
                <span className="text-emerald-400 font-bold">
                  {monthlyIncome > 0 ? `${((monthlyExpense / monthlyIncome) * 100).toFixed(1)}%` : '0%'}
                </span>
              </div>
              <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    monthlyIncome > 0 && monthlyExpense / monthlyIncome > 1
                      ? 'bg-rose-500'
                      : monthlyIncome > 0 && monthlyExpense / monthlyIncome > 0.7
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${expenseRatio}%` }}
                />
              </div>
            </div>
          </div>

          <div className="absolute -right-12 -top-12 w-48 h-48 bg-emerald-500/15 rounded-full blur-2xl pointer-events-none" />
        </div>

        {/* AI Coach Roast Card */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                  <Flame className="w-5 h-5 text-amber-500" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-extrabold text-sm text-slate-900">Cố Vấn Sivi AI</h2>
                  <p className="text-[11px] text-slate-500">Nhận xét chi tiêu tháng {currentMonth}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => roastQuery.refetch()}
                disabled={roastQuery.isFetching || transactions.length === 0}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 disabled:opacity-40 transition cursor-pointer"
                title="Làm mới nhận xét AI"
                aria-label="Làm mới nhận xét AI"
              >
                <RefreshCw
                  className={`w-4 h-4 ${roastQuery.isFetching ? 'animate-spin text-emerald-600' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 min-h-[104px] flex items-center">
              {transactionsQuery.isLoading || roastQuery.isLoading ? (
                <div className="w-full space-y-2">
                  <div className="h-3 bg-slate-200 rounded animate-pulse w-5/6" />
                  <div className="h-3 bg-slate-200 rounded animate-pulse w-full" />
                  <div className="h-3 bg-slate-200 rounded animate-pulse w-2/3" />
                </div>
              ) : transactions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Hãy ghi nhận giao dịch đầu tiên để Sivi AI phân tích thói quen chi tiêu của bạn.
                </p>
              ) : roastQuery.isError ? (
                <p className="text-xs text-rose-600">
                  Không thể tải nhận xét AI lúc này. Nhấn làm mới để thử lại.
                </p>
              ) : (
                <p className="text-xs text-slate-700 leading-relaxed font-medium italic">
                  "{roastQuery.data}"
                </p>
              )}
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Danh mục chi nhiều nhất:</span>
            <span className="font-bold text-slate-800 truncate max-w-[140px]">{topCategory}</span>
          </div>
        </div>
      </section>

      {/* Quick AI Natural Language Bar */}
      <section
        id="quick-ai-bar"
        aria-label="Nhập giao dịch nhanh bằng AI"
        className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wider">
              Ghi giao dịch nhanh với AI
            </h2>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={ocrMutation.isPending}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
            >
              {ocrMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" aria-hidden="true" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              )}
              <span>Quét hóa đơn</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleNlpSubmit} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-2 focus-within:border-emerald-500 focus-within:bg-white transition">
          <label htmlFor="quick-ai-input" className="sr-only">
            Nhập mô tả giao dịch bằng ngôn ngữ tự nhiên
          </label>
          <input
            id="quick-ai-input"
            type="text"
            value={nlpInput}
            onChange={(e) => setNlpInput(e.target.value)}
            placeholder='Ví dụ: "Trưa nay ăn phở bò 55k trả bằng MoMo"'
            className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={parseTextMutation.isPending || !nlpInput.trim()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition shrink-0 cursor-pointer"
          >
            {parseTextMutation.isPending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Đang phân tích...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Phân tích</span>
              </>
            )}
          </button>
        </form>

        {/* Feedback Banner */}
        {aiFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 ${
              aiFeedback.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {aiFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              )}
              <span>{aiFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiFeedback(null)}
              className="p-1 hover:bg-black/5 rounded-lg"
              aria-label="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Receipt OCR Result */}
        {ocrResult && (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Kết quả quét hóa đơn</span>
              <button
                type="button"
                onClick={() => setOcrResult(null)}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Đóng kết quả quét"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-700 whitespace-pre-wrap">{ocrResult}</p>
          </div>
        )}

        {/* Parsed NLP Confirmation Form */}
        {parsedDraft && (
          <form
            onSubmit={handleConfirmSaveParsed}
            className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-emerald-900">
                Xác nhận giao dịch AI đã nhận diện
              </span>
              <button
                type="button"
                onClick={() => setParsedDraft(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                Hủy
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Loại</label>
                <select
                  value={parsedDraft.type}
                  onChange={(e) =>
                    setParsedDraft({ ...parsedDraft, type: e.target.value as TransactionType })
                  }
                  className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                >
                  <option value="EXPENSE">Chi tiêu</option>
                  <option value="INCOME">Thu nhập</option>
                  <option value="TRANSFER">Chuyển ví</option>
                  <option value="SETTLEMENT">Tất toán</option>
                  <option value="ADJUSTMENT">Điều chỉnh số dư</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Số tiền (VND)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={parsedDraft.amount}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, amount: e.target.value })}
                  className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Ví</label>
                <select
                  required
                  value={parsedDraft.walletId}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, walletId: e.target.value })}
                  className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                >
                  {wallets.length === 0 && <option value="">Chưa có ví</option>}
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({maskAmount(formatVND(w.balance))})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Danh mục</label>
                <select
                  value={parsedDraft.categoryId}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, categoryId: e.target.value })}
                  className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                >
                  <option value="">Không chọn</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={parsedDraft.note}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, note: e.target.value })}
                  className="w-full p-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Thời gian</label>
                <input
                  type="datetime-local"
                  value={parsedDraft.transactionDate}
                  onChange={(e) =>
                    setParsedDraft({ ...parsedDraft, transactionDate: e.target.value })
                  }
                  className="w-full p-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createTxMutation.isPending || wallets.length === 0}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {createTxMutation.isPending && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Lưu giao dịch</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Recent Transactions List */}
      <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">
                Giao dịch tháng {currentMonth}
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                ({filteredTransactions.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-bold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer"
            >
              Xem tất cả →
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <label htmlFor={searchInputId} className="sr-only">
                Tìm giao dịch
              </label>
              <input
                id={searchInputId}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm giao dịch..."
                className="w-full sm:w-48 pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:outline-2 focus:outline-emerald-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 overflow-x-auto">
              {(['ALL', 'EXPENSE', 'INCOME', 'TRANSFER', 'SETTLEMENT', 'ADJUSTMENT'] as const).map((filterKey) => (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setTxFilter(filterKey)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg whitespace-nowrap transition cursor-pointer ${
                    txFilter === filterKey
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {filterKey === 'ALL' ? 'Tất cả' : TX_TYPE_LABELS[filterKey]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* States: Loading / Error / Empty / List */}
        {transactionsQuery.isLoading ? (
          <div className="space-y-3 py-2">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50">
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
              Không thể tải danh sách giao dịch từ máy chủ.
            </p>
            <button
              type="button"
              onClick={() => transactionsQuery.refetch()}
              className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-600">Chưa có giao dịch nào</p>
            <p className="text-xs text-slate-400">
              Dùng thanh AI phía trên để ghi nhận giao dịch đầu tiên của bạn.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredTransactions.slice(0, 10).map((tx) => {
              const isExpense = tx.type === 'EXPENSE';
              const isIncome = tx.type === 'INCOME' || tx.type === 'SETTLEMENT';
              const isAdjustment = tx.type === 'ADJUSTMENT';
              return (
                <li
                  key={tx.id}
                  className="flex items-center justify-between py-3 px-2 hover:bg-slate-50 rounded-xl transition gap-3 group"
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
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                          {tx.note || tx.categoryName || TX_TYPE_LABELS[tx.type]}
                        </p>
                        {tx.categoryName && (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-semibold text-[10px] rounded-md">
                            {tx.categoryName}
                          </span>
                        )}
                        {tx.type === 'ADJUSTMENT' && (
                          <span className="px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[10px] rounded-md">
                            {TX_TYPE_LABELS.ADJUSTMENT}
                          </span>
                        )}
                        {tx.sourceType && (
                          <span className="px-1.5 py-0.5 bg-slate-50 border border-slate-200 text-slate-500 font-semibold text-[10px] rounded-md">
                            {SOURCE_TYPE_LABELS[tx.sourceType]}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        <span className="font-medium text-slate-700">{tx.walletName}</span>
                        <span>•</span>
                        <span>{formatDateTime(tx.transactionDate)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-extrabold text-xs sm:text-sm ${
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

                    <button
                      type="button"
                      onClick={() => deleteTxMutation.mutate(tx.id)}
                      disabled={deleteTxMutation.isPending}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                      title="Xóa giao dịch"
                      aria-label={`Xóa giao dịch ${tx.note || tx.id}`}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

