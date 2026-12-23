import type { Category, TransactionType, WalletResponse } from '../types';

export interface ParsedReceiptData {
  merchantName?: string;
  totalAmount?: number;
  amount?: number;
  transactionDate?: string;
  date?: string;
  walletId?: number;
  wallet?: string;
  walletName?: string;
  categoryId?: number;
  category?: string;
  categoryName?: string;
  type?: TransactionType;
  note?: string;
  description?: string;
  rawText?: string;
}

/**
 * Safely parses receipt OCR output returned by `POST /v1/ai/receipt-ocr`.
 * Handles raw JSON strings, markdown-fenced JSON blocks, already-parsed objects,
 * and plain text fallbacks without throwing.
 */
export function safeParseReceiptOcr(raw: unknown): {
  parsed: ParsedReceiptData | null;
  rawText: string;
} {
  if (raw === null || raw === undefined) {
    return { parsed: null, rawText: '' };
  }

  if (typeof raw === 'object') {
    const obj = raw as ParsedReceiptData;
    return { parsed: obj, rawText: JSON.stringify(raw, null, 2) };
  }

  const text = String(raw).trim();
  if (!text) {
    return { parsed: null, rawText: '' };
  }

  // Strip optional ```json ... ``` markdown code fences
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : text;

  try {
    const json = JSON.parse(candidate);
    if (json && typeof json === 'object') {
      return { parsed: json as ParsedReceiptData, rawText: text };
    }
  } catch {
    // Try extracting the first JSON object block if surrounded by commentary
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        if (sliced && typeof sliced === 'object') {
          return { parsed: sliced as ParsedReceiptData, rawText: text };
        }
      } catch {
        // Fall through to plain-text fallback
      }
    }
  }

  return { parsed: null, rawText: text };
}

export function matchWalletId(
  parsed: ParsedReceiptData | null,
  wallets: WalletResponse[]
): number | undefined {
  if (!parsed || wallets.length === 0) return wallets[0]?.id;
  if (parsed.walletId && wallets.some((w) => w.id === parsed.walletId)) {
    return parsed.walletId;
  }
  const nameHint = (parsed.walletName || parsed.wallet || '').trim().toLowerCase();
  if (nameHint) {
    const found = wallets.find(
      (w) =>
        w.name.toLowerCase().includes(nameHint) || nameHint.includes(w.name.toLowerCase())
    );
    if (found) return found.id;
  }
  return wallets[0]?.id;
}

export function matchCategoryId(
  parsed: ParsedReceiptData | null,
  categories: Category[],
  txType: TransactionType
): number | undefined {
  if (categories.length === 0) return undefined;
  if (parsed?.categoryId && categories.some((c) => c.id === parsed.categoryId)) {
    return parsed.categoryId;
  }
  const nameHint = (parsed?.categoryName || parsed?.category || '').trim().toLowerCase();
  if (nameHint) {
    const found = categories.find(
      (c) =>
        c.name.toLowerCase().includes(nameHint) || nameHint.includes(c.name.toLowerCase())
    );
    if (found) return found.id;
  }
  return categories.find((c) => c.type === (txType === 'INCOME' ? 'INCOME' : 'EXPENSE'))?.id;
}

export function normalizeReceiptAmount(parsed: ParsedReceiptData | null): string {
  if (!parsed) return '';
  const raw: unknown = parsed.totalAmount ?? parsed.amount;
  if (typeof raw === 'number' && !Number.isNaN(raw) && raw >= 0) {
    return String(Math.round(raw));
  }
  if (typeof raw === 'string') {
    const digits = raw.replace(/[^\d]/g, '');
    return digits ? digits : '';
  }
  return '';
}

export function normalizeReceiptNote(parsed: ParsedReceiptData | null, rawText: string): string {
  if (!parsed) return rawText.slice(0, 1000);
  const parts: string[] = [];
  if (parsed.merchantName?.trim()) parts.push(parsed.merchantName.trim());
  const extra = (parsed.note || parsed.description || '').trim();
  if (extra && extra !== parsed.merchantName?.trim()) parts.push(extra);
  return parts.join(' - ').slice(0, 1000);
}
