import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  PenLine,
  Scale,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { formatLocalISO, formatVND, toDatetimeLocalValue } from '../lib/formatters';
import { useBalancePrivacy } from '../lib/privacyContext';
import {
  matchCategoryId,
  matchWalletId,
  normalizeReceiptAmount,
  normalizeReceiptNote,
  safeParseReceiptOcr,
} from '../lib/receiptParser';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type {
  AiParsedTransactionResponse,
  TransactionRequest,
  TransactionType,
} from '../types';

export type QuickActionMode = 'manual' | 'nlp' | 'ocr' | 'bill';

interface QuickActionModalProps {
  isOpen: boolean;
  initialMode?: QuickActionMode;
  onClose: () => void;
  onOpenBillModal: () => void;
  onSuccess?: (message: string) => void;
}

interface ReviewDraft {
  type: TransactionType;
  amount: string;
  walletId: string;
  categoryId: string;
  note: string;
  transactionDate: string;
  merchantName?: string;
}

const FINTECH_NUMBER_INPUT_CLASS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  isOpen,
  initialMode = 'manual',
  onClose,
  onOpenBillModal,
  onSuccess,
}) => {
  const queryClient = useQueryClient();
  const { maskAmount } = useBalancePrivacy();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mouseDownOnBackdropRef = useRef(false);

  const [mode, setMode] = useState<QuickActionMode>(
    initialMode === 'bill' ? 'manual' : initialMode
  );
  const [errorText, setErrorText] = useState<string | null>(null);

  // Manual Form State
  const [manualType, setManualType] = useState<TransactionType>('EXPENSE');
  const [manualAmount, setManualAmount] = useState('');
  const [manualWalletId, setManualWalletId] = useState('');
  const [manualCategoryId, setManualCategoryId] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [manualDate, setManualDate] = useState(() => toDatetimeLocalValue());

  // AI NLP State
  const [nlpText, setNlpText] = useState('');
  const [nlpDraft, setNlpDraft] = useState<ReviewDraft | null>(null);

  // Receipt OCR State
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrInstruction, setOcrInstruction] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [ocrDraft, setOcrDraft] = useState<ReviewDraft | null>(null);
  const [ocrRawFallback, setOcrRawFallback] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: () => api.wallets.getAll(),
    enabled: isOpen,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.categories.getAll(),
    enabled: isOpen,
  });

  const wallets = useMemo(() => walletsQuery.data?.wallets ?? [], [walletsQuery.data?.wallets]);
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const effectiveManualWalletId = manualWalletId || (wallets[0] ? String(wallets[0].id) : '');
  const effectiveManualCategoryId =
    manualCategoryId ||
    ((manualType === 'EXPENSE' || manualType === 'INCOME')
      ? String(categories.find((c) => c.type === manualType)?.id ?? '')
      : '');

  // Derive preview URL and revoke on cleanup only
  const ocrPreviewUrl = useMemo(
    () => (ocrFile ? URL.createObjectURL(ocrFile) : null),
    [ocrFile]
  );

  useEffect(() => {
    if (!ocrPreviewUrl) return;
    return () => URL.revokeObjectURL(ocrPreviewUrl);
  }, [ocrPreviewUrl]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['wallets'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['debts'] });
    queryClient.invalidateQueries({ queryKey: ['bills'] });
    queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
  };

  const createTxMutation = useMutation({
    mutationFn: (payload: TransactionRequest) => api.transactions.create(payload),
    onSuccess: () => {
      invalidateAll();
      setManualAmount('');
      setManualNote('');
      setManualDate(toDatetimeLocalValue());
      setNlpText('');
      setNlpDraft(null);
      setOcrFile(null);
      setOcrInstruction('');
      setOcrDraft(null);
      setOcrRawFallback(null);
      onSuccess?.('Đã lưu giao dịch thành công!');
      onClose();
    },
    onError: (err) => {
      setErrorText(getVietnameseErrorMessage(err));
    },
  });

  const parseTextMutation = useMutation({
    mutationFn: (text: string) => api.ai.parseText({ text }),
    onSuccess: (parsed: AiParsedTransactionResponse) => {
      setErrorText(null);
      const txType: TransactionType = parsed.type ?? 'EXPENSE';
      const wId =
        parsed.walletId ??
        wallets.find((w) =>
          parsed.walletName
            ? w.name.toLowerCase().includes(parsed.walletName.toLowerCase())
            : false
        )?.id ??
        wallets[0]?.id;
      const cId =
        parsed.categoryId ??
        categories.find((c) =>
          parsed.categoryName
            ? c.name.toLowerCase().includes(parsed.categoryName.toLowerCase())
            : false
        )?.id ??
        categories.find((c) => c.type === (txType === 'INCOME' ? 'INCOME' : 'EXPENSE'))?.id;

      setNlpDraft({
        type: txType,
        amount: parsed.amount ? String(Math.round(parsed.amount)) : '',
        walletId: wId ? String(wId) : '',
        categoryId: cId ? String(cId) : '',
        note: (parsed.note ?? nlpText.trim()).slice(0, 1000),
        transactionDate: toDatetimeLocalValue(parsed.transactionDate),
      });
    },
    onError: (err) => {
      setErrorText(getVietnameseErrorMessage(err));
    },
  });

  const ocrMutation = useMutation({
    mutationFn: ({ file, instruction }: { file: File; instruction?: string }) =>
      api.ai.receiptOcr(file, instruction),
    onSuccess: (rawResponse) => {
      setErrorText(null);
      const { parsed, rawText } = safeParseReceiptOcr(rawResponse);
      const txType: TransactionType = parsed?.type ?? 'EXPENSE';
      const matchedWallet = matchWalletId(parsed, wallets);
      const matchedCategory = matchCategoryId(parsed, categories, txType);

      if (parsed) {
        setOcrRawFallback(null);
        setOcrDraft({
          type: txType,
          amount: normalizeReceiptAmount(parsed),
          walletId: matchedWallet ? String(matchedWallet) : '',
          categoryId: matchedCategory ? String(matchedCategory) : '',
          note: normalizeReceiptNote(parsed, rawText),
          transactionDate: toDatetimeLocalValue(parsed.transactionDate || parsed.date),
          merchantName: parsed.merchantName,
        });
      } else {
        setOcrRawFallback(rawText);
        setOcrDraft({
          type: 'EXPENSE',
          amount: '',
          walletId: matchedWallet ? String(matchedWallet) : '',
          categoryId: matchedCategory ? String(matchedCategory) : '',
          note: rawText.slice(0, 1000),
          transactionDate: toDatetimeLocalValue(),
        });
      }
    },
    onError: (err) => {
      setErrorText(getVietnameseErrorMessage(err));
    },
  });

  if (!isOpen) return null;

  const isBusy =
    createTxMutation.isPending || parseTextMutation.isPending || ocrMutation.isPending;
  const hasUnsavedContent = Boolean(
    manualAmount.trim() ||
      manualNote.trim() ||
      nlpText.trim() ||
      nlpDraft ||
      ocrFile ||
      ocrInstruction.trim() ||
      ocrDraft ||
      errorText
  );

  const renderErrorAlert = () =>
    errorText ? (
      <div
        role="alert"
        className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
      >
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{errorText}</span>
      </div>
    ) : null;

  const manualCategories =
    manualType === 'INCOME' || manualType === 'EXPENSE'
      ? categories.filter((c) => c.type === manualType)
      : categories;

  const saveDraft = (draft: ReviewDraft, sourceType: 'MANUAL' | 'AI_VOICE' | 'AI_VISION') => {
    setErrorText(null);
    const walletId = Number(draft.walletId);
    const amount = Number(draft.amount);
    const trimmedNote = draft.note.trim();

    if (!walletId) {
      setErrorText('Vui lòng chọn ví thanh toán.');
      return;
    }
    if (draft.amount.trim() === '' || Number.isNaN(amount) || amount < 0) {
      setErrorText('Số tiền phải lớn hơn hoặc bằng 0 đ.');
      return;
    }
    if (trimmedNote.length > 1000) {
      setErrorText('Ghi chú không được vượt quá 1.000 ký tự.');
      return;
    }

    const parsedDate = draft.transactionDate ? new Date(draft.transactionDate) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    createTxMutation.mutate({
      walletId,
      categoryId: draft.categoryId ? Number(draft.categoryId) : undefined,
      amount,
      type: draft.type,
      note: trimmedNote || undefined,
      sourceType,
      transactionDate: formatLocalISO(safeDate),
    });
  };

  const handleSelectOcrFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorText('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP...).');
      return;
    }
    setErrorText(null);
    setOcrDraft(null);
    setOcrRawFallback(null);
    setOcrFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleSelectOcrFile(e.dataTransfer.files?.[0]);
  };

  const renderReviewForm = (
    draft: ReviewDraft,
    setDraft: React.Dispatch<React.SetStateAction<ReviewDraft | null>>,
    sourceType: 'AI_VOICE' | 'AI_VISION',
    heading: string
  ) => {
    const draftCategories =
      draft.type === 'INCOME' || draft.type === 'EXPENSE'
        ? categories.filter((c) => c.type === draft.type)
        : categories;

    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveDraft(draft, sourceType);
        }}
        className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-emerald-900">{heading}</span>
          <button
            type="button"
            onClick={() => setDraft(null)}
            className="text-xs font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            Quét / Nhập lại
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Loại</label>
            <select
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value as TransactionType })}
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
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              Số tiền (VND)
            </label>
            <input
              type="number"
              min="0"
              required
              value={draft.amount}
              onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
              placeholder="45000"
              className={`w-full p-2 text-xs font-extrabold rounded-xl border border-slate-300 bg-white text-slate-900 ${FINTECH_NUMBER_INPUT_CLASS}`}
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Ví thanh toán</label>
            <select
              required
              value={draft.walletId}
              onChange={(e) => setDraft({ ...draft, walletId: e.target.value })}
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
              value={draft.categoryId}
              onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}
              className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
            >
              <option value="">Không chọn</option>
              {draftCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-700 block mb-1">
            Thời gian giao dịch (giờ địa phương)
          </label>
          <input
            type="datetime-local"
            required
            value={draft.transactionDate}
            onChange={(e) => setDraft({ ...draft, transactionDate: e.target.value })}
            className="w-full p-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-700 block mb-1">
            Mô tả / Ghi chú (tối đa 1.000 ký tự)
          </label>
          <textarea
            rows={2}
            maxLength={1000}
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            className="w-full p-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900 resize-none"
          />
          <p className="text-[10px] text-slate-500 text-right">{draft.note.length}/1000</p>
        </div>

        {renderErrorAlert()}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="submit"
            disabled={createTxMutation.isPending || wallets.length === 0}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {createTxMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Xác nhận &amp; Lưu giao dịch</span>
          </button>
        </div>
      </form>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-action-modal-title"
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          mouseDownOnBackdropRef.current &&
          !isBusy &&
          !hasUnsavedContent
        ) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div>
            <h2 id="quick-action-modal-title" className="text-base font-extrabold">
              Thêm giao dịch nhanh
            </h2>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Chọn phương thức: nhập tay, AI NLP, quét hóa đơn OCR hoặc chia tiền.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setErrorText(null);
              }}
              className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenLine className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Thủ công</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('nlp');
                setErrorText(null);
              }}
              className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition cursor-pointer ${
                mode === 'nlp'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>AI NLP</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('ocr');
                setErrorText(null);
              }}
              className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition cursor-pointer ${
                mode === 'ocr'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Quét OCR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBillModal();
              }}
              className="py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 text-slate-600 hover:text-emerald-700 hover:bg-white/60 transition cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Chia tiền</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          {/* MODE: MANUAL */}
          {mode === 'manual' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveDraft(
                  {
                    type: manualType,
                    amount: manualAmount,
                    walletId: effectiveManualWalletId,
                    categoryId: effectiveManualCategoryId,
                    note: manualNote,
                    transactionDate: manualDate,
                  },
                  'MANUAL'
                );
              }}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Loại giao dịch
                  </label>
                  <select
                    value={manualType}
                    onChange={(e) => {
                      const next = e.target.value as TransactionType;
                      setManualType(next);
                      if (next === 'INCOME' || next === 'EXPENSE') {
                        const first = categories.find((c) => c.type === next);
                        setManualCategoryId(first ? String(first.id) : '');
                      } else {
                        setManualCategoryId('');
                      }
                    }}
                    className="w-full p-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                  >
                    <option value="EXPENSE">Chi tiêu</option>
                    <option value="INCOME">Thu nhập</option>
                    <option value="TRANSFER">Chuyển ví</option>
                    <option value="SETTLEMENT">Tất toán</option>
                    <option value="ADJUSTMENT">Điều chỉnh số dư</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Số tiền (VND)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    placeholder="45000"
                    className={`w-full p-2.5 text-xs sm:text-sm font-extrabold rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 ${FINTECH_NUMBER_INPUT_CLASS}`}
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Ví</label>
                  <select
                    required
                    value={effectiveManualWalletId}
                    onChange={(e) => setManualWalletId(e.target.value)}
                    className="w-full p-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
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
                  <label className="text-xs font-bold text-slate-700 block mb-1">Danh mục</label>
                  <select
                    value={effectiveManualCategoryId}
                    onChange={(e) => setManualCategoryId(e.target.value)}
                    className="w-full p-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                  >
                    <option value="">Không chọn</option>
                    {manualCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Thời gian (giờ địa phương)
                </label>
                <input
                  type="datetime-local"
                  required
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full p-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 bg-slate-50 text-slate-900"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Ghi chú (tối đa 1.000 ký tự)
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="vd: Ăn sáng phở bò..."
                  className="w-full p-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white resize-none"
                />
                <p className="text-[10px] text-slate-400 text-right">{manualNote.length}/1000</p>
              </div>

              {renderErrorAlert()}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createTxMutation.isPending || wallets.length === 0}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {createTxMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Lưu giao dịch</span>
                </button>
              </div>
            </form>
          )}

          {/* MODE: AI NLP */}
          {mode === 'nlp' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = nlpText.trim();
                  if (!trimmed || parseTextMutation.isPending) return;
                  parseTextMutation.mutate(trimmed);
                }}
                className="space-y-2.5"
              >
                <label className="text-xs font-bold text-slate-700 block">
                  Mô tả giao dịch bằng tiếng Việt tự nhiên
                </label>
                <textarea
                  rows={2}
                  value={nlpText}
                  onChange={(e) => setNlpText(e.target.value)}
                  placeholder='Ví dụ: "Trưa nay ăn phở bò 55k trả bằng MoMo"'
                  className="w-full p-3 text-xs sm:text-sm rounded-2xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600 resize-none"
                />
                {!nlpDraft && renderErrorAlert()}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={parseTextMutation.isPending || !nlpText.trim()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {parseTextMutation.isPending ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Đang phân tích...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Phân tích bằng AI</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {nlpDraft &&
                renderReviewForm(
                  nlpDraft,
                  setNlpDraft,
                  'AI_VOICE',
                  'Kiểm tra lại giao dịch AI NLP trước khi lưu'
                )}
            </div>
          )}

          {/* MODE: RECEIPT OCR */}
          {mode === 'ocr' && (
            <div className="space-y-4">
              {!ocrDraft && (
                <>
                  {/* Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition space-y-2 ${
                      isDragging
                        ? 'border-emerald-500 bg-emerald-50'
                        : 'border-slate-300 bg-slate-50 hover:border-emerald-400 hover:bg-emerald-50/40'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleSelectOcrFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />

                    {ocrPreviewUrl ? (
                      <div className="space-y-2">
                        <img
                          src={ocrPreviewUrl}
                          alt="Xem trước hóa đơn"
                          className="max-h-48 mx-auto rounded-xl object-contain border border-slate-200 bg-white"
                        />
                        <p className="text-xs font-semibold text-slate-700 truncate">
                          {ocrFile?.name} — Nhấn để đổi ảnh khác
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                          <Upload className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-slate-800">
                          Kéo-thả ảnh hóa đơn vào đây hoặc nhấn để chọn ảnh
                        </p>
                        <p className="text-[11px] text-slate-500">Hỗ trợ JPG, PNG, WEBP</p>
                      </>
                    )}
                  </div>

                  {/* Optional Instruction */}
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Lời dặn / Yêu cầu bổ sung cho AI (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={ocrInstruction}
                      onChange={(e) => setOcrInstruction(e.target.value)}
                      placeholder='vd: "Trả bằng thẻ Techcombank, tính vào Ăn uống"'
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                    />
                  </div>

                  {renderErrorAlert()}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={!ocrFile || ocrMutation.isPending}
                      onClick={() => {
                        if (!ocrFile) return;
                        ocrMutation.mutate({
                          file: ocrFile,
                          instruction: ocrInstruction.trim() || undefined,
                        });
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {ocrMutation.isPending ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>Đang quét hóa đơn...</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Phân tích ảnh hóa đơn</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}

              {ocrRawFallback && ocrDraft && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                  <p className="font-bold">AI trả về văn bản tự do (chưa đúng cấu trúc JSON):</p>
                  <p className="whitespace-pre-wrap">{ocrRawFallback}</p>
                </div>
              )}

              {ocrDraft &&
                renderReviewForm(
                  ocrDraft,
                  setOcrDraft,
                  'AI_VISION',
                  'Xem lại & chỉnh sửa thông tin hóa đơn OCR'
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
