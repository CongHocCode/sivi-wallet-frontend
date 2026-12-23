import type { BillStatus, SourceType, TransactionType, UserResponse, WalletType } from '../types';

export function formatVND(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '0 đ';
  }
  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const formatted = new Intl.NumberFormat('vi-VN').format(absAmount);
  return `${isNegative ? '-' : ''}${formatted} đ`;
}

export function formatVNDShort(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '0 đ';
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace('.0', '')} tỷ đ`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace('.0', '')} tr đ`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(0)}k đ`;
  }
  return `${sign}${abs} đ`;
}

/**
 * Formats a Date into local time `YYYY-MM-DDTHH:mm:ss` (never UTC `.toISOString()`).
 */
export function formatLocalISO(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function toDatetimeLocalValue(rawDate?: string): string {
  const d = rawDate ? new Date(rawDate) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safe.getFullYear()}-${pad(safe.getMonth() + 1)}-${pad(safe.getDate())}T${pad(safe.getHours())}:${pad(safe.getMinutes())}`;
}

export function formatDateTime(isoString?: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;

  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (isToday) {
    return `Hôm nay, ${hours}:${minutes}`;
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();

  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function getWalletTypeLabel(type: WalletType): string {
  switch (type) {
    case 'CASH':
      return 'Tiền mặt';
    case 'BANK':
      return 'Ngân hàng';
    case 'E_WALLET':
      return 'Ví điện tử';
  }
}

export const TX_TYPE_LABELS: Record<TransactionType, string> = {
  EXPENSE: 'Chi tiêu',
  INCOME: 'Thu nhập',
  TRANSFER: 'Chuyển ví',
  SETTLEMENT: 'Tất toán',
  ADJUSTMENT: 'Điều chỉnh số dư',
};

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  MANUAL: 'Thủ công',
  AI_VISION: 'Quét hóa đơn',
  AI_VOICE: 'AI NLP',
};

export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  PENDING: 'Đang chờ',
  SETTLED: 'Đã tất toán',
  CANCELLED: 'Đã hủy',
};

export function getGreetingName(user?: UserResponse | null): string {
  if (!user) return 'bạn';
  const fullName = (user.fullName || '').trim();
  if (fullName) {
    if (fullName.length > 14) {
      const parts = fullName.split(/\s+/);
      return parts[parts.length - 1] || fullName;
    }
    return fullName;
  }
  return user.username?.trim() || 'bạn';
}

