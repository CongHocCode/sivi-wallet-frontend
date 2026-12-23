import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  Loader2,
  RotateCcw,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/endpoints';
import { formatDateTime } from '../lib/formatters';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type {
  BackupExportResponse,
  BackupImportSummaryResponse,
  UserResponse,
} from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  user: UserResponse | null;
  onClose: () => void;
}

type BackupTab = 'export' | 'import';

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth() + 1;
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, idx) => CURRENT_YEAR - idx);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getMonthRangeStart(year: number, month: number): string {
  return `${year}-${pad2(month)}-01`;
}

function getMonthRangeEnd(year: number, month: number): string {
  const lastDay = new Date(year, month, 0).getDate();
  return `${year}-${pad2(month)}-${pad2(lastDay)}`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, user, onClose }) => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mouseDownOnBackdropRef = useRef(false);

  const [tab, setTab] = useState<BackupTab>('export');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Export state
  const [includeTransactions, setIncludeTransactions] = useState(true);
  const [includeDebts, setIncludeDebts] = useState(true);
  const [fromMonth, setFromMonth] = useState('');
  const [fromYear, setFromYear] = useState('');
  const [toMonth, setToMonth] = useState('');
  const [toYear, setToYear] = useState('');

  // Import state
  const [previewData, setPreviewData] = useState<Partial<BackupExportResponse> | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [importTransactions, setImportTransactions] = useState(true);
  const [importDebts, setImportDebts] = useState(true);
  const [importSummary, setImportSummary] = useState<BackupImportSummaryResponse | null>(null);
  const [revertedBatchId, setRevertedBatchId] = useState<string | null>(null);

  const invalidateFinancials = () => {
    queryClient.invalidateQueries({ queryKey: ['wallets'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['bills'] });
    queryClient.invalidateQueries({ queryKey: ['debts'] });
    queryClient.invalidateQueries({ queryKey: ['coach-roast'] });
  };

  const exportMutation = useMutation({
    mutationFn: async () => {
      const startDate =
        fromYear && fromMonth
          ? getMonthRangeStart(Number(fromYear), Number(fromMonth))
          : fromYear
            ? `${fromYear}-01-01`
            : undefined;
      const endDate =
        toYear && toMonth
          ? getMonthRangeEnd(Number(toYear), Number(toMonth))
          : toYear
            ? `${toYear}-12-31`
            : undefined;

      if (startDate && endDate && startDate > endDate) {
        throw new Error('Khoảng thời gian không hợp lệ: ngày bắt đầu phải trước ngày kết thúc.');
      }

      const data = await api.backup.export({
        includeTransactions,
        includeDebts,
        startDate,
        endDate,
      });

      const rangeSlug =
        startDate || endDate
          ? `${startDate || 'start'}_to_${endDate || 'now'}`
          : 'all';
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sivi_backup_${rangeSlug}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return data;
    },
    onSuccess: (data) => {
      setFeedback({
        type: 'success',
        text: `Đã xuất file sao lưu (${data.transactionsCount} giao dịch, ${data.debtsCount} khoản nợ).`,
      });
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const importMutation = useMutation({
    mutationFn: () => {
      if (!previewData) throw new Error('Vui lòng chọn file sao lưu JSON.');
      return api.backup.import({
        importTransactions,
        importDebts,
        transactions: importTransactions ? previewData.transactions ?? [] : [],
        debts: importDebts ? previewData.debts ?? [] : [],
      });
    },
    onSuccess: (summary) => {
      setImportSummary(summary);
      setRevertedBatchId(null);
      setFeedback({
        type: 'success',
        text: 'Khôi phục dữ liệu thành công!',
      });
      invalidateFinancials();
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  const revertMutation = useMutation({
    mutationFn: (batchId: string) => api.backup.revertBatch(batchId),
    onSuccess: (_, batchId) => {
      setRevertedBatchId(batchId);
      setFeedback({
        type: 'success',
        text: 'Đã hoàn tác đợt nhập dữ liệu và làm mới giao dịch / sổ nợ.',
      });
      invalidateFinancials();
    },
    onError: (err) => {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    },
  });

  if (!isOpen) return null;

  const isBusy = exportMutation.isPending || importMutation.isPending || revertMutation.isPending;

  const handleFileChange = async (file: File | undefined | null) => {
    if (!file) return;
    setFeedback(null);
    setImportSummary(null);
    setRevertedBatchId(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BackupExportResponse>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Nội dung file JSON không hợp lệ.');
      }
      if (!Array.isArray(parsed.transactions) && !Array.isArray(parsed.debts)) {
        throw new Error('File JSON không đúng định dạng sao lưu SIVI WALLET.');
      }
      setFileName(file.name);
      setPreviewData(parsed);
      setImportTransactions((parsed.transactions?.length ?? 0) > 0);
      setImportDebts((parsed.debts?.length ?? 0) > 0);
    } catch (err) {
      setPreviewData(null);
      setFileName('');
      setFeedback({
        type: 'error',
        text:
          err instanceof SyntaxError
            ? 'Không thể đọc file JSON. Vui lòng kiểm tra lại định dạng.'
            : getVietnameseErrorMessage(err),
      });
    }
  };

  const txCount = previewData?.transactionsCount ?? previewData?.transactions?.length ?? 0;
  const debtCount = previewData?.debtsCount ?? previewData?.debts?.length ?? 0;
  const userInitial = (user?.fullName || user?.username || 'S').charAt(0).toUpperCase();

  const renderFeedback = () =>
    feedback ? (
      <div
        role="status"
        aria-live="polite"
        className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
          feedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}
      >
        {feedback.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
        )}
        <span>{feedback.text}</span>
      </div>
    ) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && mouseDownOnBackdropRef.current && !isBusy) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-lg bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h2 id="settings-modal-title" className="text-base font-extrabold">
              Cài đặt
            </h2>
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

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Account Info */}
          {user && (
            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-extrabold text-sm shrink-0">
                {userInitial}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">
                  {user.fullName || user.username}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {user.email || `@${user.username}`}
                </p>
              </div>
            </div>
          )}

          {/* Backup & Restore Section */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Sao lưu &amp; Khôi phục dữ liệu
              </h3>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setTab('export');
                  setFeedback(null);
                }}
                className={`py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  tab === 'export'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Xuất sao lưu</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('import');
                  setFeedback(null);
                }}
                className={`py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  tab === 'import'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Upload className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Khôi phục</span>
              </button>
            </div>

            {/* TAB: EXPORT */}
            {tab === 'export' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-700 block">
                    Chọn loại dữ liệu cần xuất
                  </span>
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeTransactions}
                        onChange={(e) => setIncludeTransactions(e.target.checked)}
                        className="accent-emerald-600 w-4 h-4"
                      />
                      <span>Giao dịch</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeDebts}
                        onChange={(e) => setIncludeDebts(e.target.checked)}
                        className="accent-emerald-600 w-4 h-4"
                      />
                      <span>Công nợ</span>
                    </label>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <span className="text-xs font-bold text-slate-700 block">
                    Khoảng thời gian (để trống để xuất toàn bộ)
                  </span>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Từ năm
                      </label>
                      <select
                        value={fromYear}
                        onChange={(e) => {
                          setFromYear(e.target.value);
                          if (!e.target.value) setFromMonth('');
                        }}
                        className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                      >
                        <option value="">Toàn bộ</option>
                        {YEAR_OPTIONS.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Từ tháng
                      </label>
                      <select
                        value={fromMonth}
                        disabled={!fromYear}
                        onChange={(e) => setFromMonth(e.target.value)}
                        className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-slate-900"
                      >
                        <option value="">Đầu năm</option>
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                          <option
                            key={m}
                            value={m}
                            disabled={Number(fromYear) === CURRENT_YEAR && m > CURRENT_MONTH}
                          >
                            Tháng {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Đến năm
                      </label>
                      <select
                        value={toYear}
                        onChange={(e) => {
                          setToYear(e.target.value);
                          if (!e.target.value) setToMonth('');
                        }}
                        className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                      >
                        <option value="">Hiện tại</option>
                        {YEAR_OPTIONS.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Đến tháng
                      </label>
                      <select
                        value={toMonth}
                        disabled={!toYear}
                        onChange={(e) => setToMonth(e.target.value)}
                        className="w-full p-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-slate-900"
                      >
                        <option value="">Cuối năm</option>
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                          <option
                            key={m}
                            value={m}
                            disabled={Number(toYear) === CURRENT_YEAR && m > CURRENT_MONTH}
                          >
                            Tháng {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: IMPORT */}
            {tab === 'import' && (
              <div className="space-y-4">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 hover:border-emerald-400 bg-slate-50 hover:bg-emerald-50/40 rounded-2xl p-5 text-center cursor-pointer transition space-y-2"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      void handleFileChange(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <FileJson className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-slate-800">
                    {fileName ? `Đã chọn: ${fileName}` : 'Chọn file sao lưu sivi_backup_*.json'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Dữ liệu sẽ được xem trước trước khi nạp vào hệ thống
                  </p>
                </div>

                {/* Preview Box */}
                {previewData && !importSummary && (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-slate-900">Xem trước bản sao lưu</span>
                      {previewData.version && (
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                          v{previewData.version}
                        </span>
                      )}
                    </div>

                    <dl className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <dt className="text-[11px] text-slate-500">Khoảng ngày</dt>
                        <dd className="font-bold text-slate-900 mt-0.5">
                          {previewData.rangeStart || 'Đầu'} → {previewData.rangeEnd || 'Cuối'}
                        </dd>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <dt className="text-[11px] text-slate-500">Ngày xuất</dt>
                        <dd className="font-bold text-slate-900 mt-0.5">
                          {previewData.exportedAt ? formatDateTime(previewData.exportedAt) : '—'}
                        </dd>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <dt className="text-[11px] text-slate-500">Số giao dịch</dt>
                        <dd className="font-black text-emerald-700 mt-0.5">{txCount}</dd>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <dt className="text-[11px] text-slate-500">Số khoản nợ</dt>
                        <dd className="font-black text-amber-700 mt-0.5">{debtCount}</dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={importTransactions}
                          disabled={txCount === 0}
                          onChange={(e) => setImportTransactions(e.target.checked)}
                          className="accent-emerald-600 w-4 h-4"
                        />
                        <span>Nạp giao dịch ({txCount})</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={importDebts}
                          disabled={debtCount === 0}
                          onChange={(e) => setImportDebts(e.target.checked)}
                          className="accent-emerald-600 w-4 h-4"
                        />
                        <span>Nạp công nợ ({debtCount})</span>
                      </label>
                    </div>
                  </div>
                )}

                {/* Import Summary + Revert */}
                {importSummary && (
                  <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald-900">
                        Kết quả khôi phục dữ liệu
                      </span>
                      <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-emerald-200 text-emerald-800">
                        {importSummary.batchId}
                      </span>
                    </div>

                    <ul className="text-xs text-emerald-900 space-y-1">
                      <li>
                        Giao dịch đã nhập: <strong>{importSummary.importedTransactionsCount}</strong>
                      </li>
                      <li>
                        Khoản nợ đã nhập: <strong>{importSummary.importedDebtsCount}</strong>
                      </li>
                      <li>
                        Khách vãng lai tạo mới: <strong>{importSummary.createdGuestsCount}</strong>
                      </li>
                      {importSummary.archiveWalletName && (
                        <li>
                          Ví lưu trữ: <strong>{importSummary.archiveWalletName}</strong>
                        </li>
                      )}
                    </ul>

                    {revertedBatchId === importSummary.batchId ? (
                      <p className="text-xs font-bold text-slate-600 pt-1">
                        Đợt nhập này đã được hoàn tác.
                      </p>
                    ) : (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={revertMutation.isPending}
                          onClick={() => revertMutation.mutate(importSummary.batchId)}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {revertMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Hoàn tác đợt nhập này</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Fixed Footer with Feedback directly above Action Buttons */}
        <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0">
          {renderFeedback()}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
            >
              Đóng
            </button>

            {tab === 'export' && (
              <button
                type="button"
                disabled={(!includeTransactions && !includeDebts) || exportMutation.isPending}
                onClick={() => exportMutation.mutate()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {exportMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Tải file sao lưu JSON</span>
              </button>
            )}

            {tab === 'import' && previewData && !importSummary && (
              <button
                type="button"
                disabled={(!importTransactions && !importDebts) || importMutation.isPending}
                onClick={() => importMutation.mutate()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {importMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Bắt đầu khôi phục</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
