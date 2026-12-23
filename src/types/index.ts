/**
 * SIVI WALLET - Backend API DTOs & Domain Types
 * Strictly aligned with openapi.json (/api/v1)
 */

export interface ApiResponse<T> {
  success: boolean;
  code: string;
  message: string;
  data: T;
}

// --- Auth & Users ---

export interface AuthRequest {
  username?: string;
  email?: string;
  password?: string;
  fullName?: string;
}

export interface AuthResponse {
  userId: number;
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  username: string;
}

export interface UserResponse {
  id: number;
  username: string;
  email: string;
  fullName: string;
  isGuest: boolean;
}

// --- Wallets ---

export type WalletType = 'CASH' | 'BANK' | 'E_WALLET';

export interface WalletRequest {
  name: string;
  type: WalletType;
  balance: number;
  currency?: string;
}

export interface WalletUpdateRequest {
  name?: string;
  type?: WalletType;
  balance?: number;
}

export interface WalletResponse {
  id: number;
  name: string;
  type: WalletType;
  balance: number;
  currency: string;
  createdAt: string;
}

export interface WalletListResponse {
  totalBalance: number;
  wallets: WalletResponse[];
}

export interface WalletTransferRequest {
  fromWalletId: number;
  toWalletId: number;
  amount: number;
}

// --- Categories ---

export type CategoryType = 'INCOME' | 'EXPENSE';

export interface Category {
  id: number;
  userId: number;
  name: string;
  type: CategoryType;
  iconUrl?: string;
  isActive: boolean;
}

// --- Transactions ---

export type TransactionType = 'INCOME' | 'EXPENSE' | 'SETTLEMENT' | 'TRANSFER' | 'ADJUSTMENT';
export type SourceType = 'MANUAL' | 'AI_VISION' | 'AI_VOICE';

export interface TransactionRequest {
  walletId: number;
  categoryId?: number;
  amount: number;
  note?: string;
  type: TransactionType;
  sourceType?: SourceType;
  transactionDate: string;
}

export interface TransactionResponse {
  id: number;
  walletId: number;
  walletName: string;
  categoryId?: number;
  categoryName?: string;
  categoryIcon?: string;
  amount: number;
  type: TransactionType;
  note?: string;
  sourceType?: SourceType;
  transactionDate: string;
  createdAt: string;
}

export interface TransactionFilterParams {
  month?: number;
  year?: number;
  walletId?: number;
}

// --- Groups ---

export type MemberRole = 'ADMIN' | 'MEMBER';

export interface GroupRequest {
  name: string;
}

export interface GroupResponse {
  id: number;
  name: string;
  creatorId: number;
  createdAt: string;
}

export interface AddMemberRequest {
  userId?: number | null;
  fullName?: string;
  role?: MemberRole;
}

export interface GroupMemberResponse {
  groupId: number;
  userId: number;
  username: string;
  fullName: string;
  isGuest: boolean;
  role: MemberRole;
  joinedAt: string;
}

// --- Bills & Debts ---

export interface BillItemShareRequest {
  userId?: number | null;
  fullName?: string;
  amountShare: number;
}

export interface CreateBillRequest {
  groupId?: number | null;
  payerId?: number | null;
  payerName?: string | null;
  walletId?: number | null;
  categoryId: number;
  totalAmount: number;
  description?: string;
  receiptImageUrl?: string;
  sourceType?: SourceType;
  items: BillItemShareRequest[];
}

export type BillStatus = 'PENDING' | 'SETTLED' | 'CANCELLED';

export interface BillFilterParams {
  status?: BillStatus;
  groupId?: number;
}

export interface BillDetailResponse {
  id: number;
  userId: number;
  fullName: string;
  username: string;
  isGuest: boolean;
  amountShare: number;
  isPaid: boolean;
  paidAt?: string;
}

export interface BillResponse {
  id: number;
  payerId: number;
  payerName: string;
  groupId?: number;
  groupName?: string;
  transactionId?: number;
  totalAmount: number;
  description?: string;
  receiptImageUrl?: string;
  status: BillStatus;
  createdAt: string;
  details: BillDetailResponse[];
}

export type DebtType = 'YOU_OWE' | 'OWES_YOU';

export interface DebtItemResponse {
  billDetailId: number;
  billId: number;
  description: string;
  otherUserId: number;
  otherUserName: string;
  otherUserIsGuest: boolean;
  amount: number;
  type: DebtType;
  createdAt: string;
}

export interface CounterpartDebtResponse {
  otherUserId: number;
  otherUserName: string;
  otherUserIsGuest: boolean;
  netAmount: number;
  netType: DebtType;
  totalYouOwe: number;
  totalPersonOwesYou: number;
  pendingBillsCount: number;
  items: DebtItemResponse[];
}

export interface DebtLedgerResponse {
  totalYouOwe: number;
  totalOwedToYou: number;
  counterparts: CounterpartDebtResponse[];
}

// --- Backup & Restore ---

export interface BackupTransactionDto {
  amount: number;
  type: TransactionType;
  categoryName?: string;
  walletName?: string;
  note?: string;
  sourceType?: SourceType;
  transactionDate: string;
}

export interface BackupDebtDto {
  description?: string;
  counterpartName?: string;
  counterpartUsername?: string;
  counterpartIsGuest?: boolean;
  amount: number;
  type: DebtType;
  status: BillStatus;
  date: string;
}

export interface BackupExportParams {
  includeTransactions?: boolean;
  includeDebts?: boolean;
  startDate?: string;
  endDate?: string;
}

export interface BackupExportResponse {
  version: string;
  exportedAt: string;
  rangeStart?: string;
  rangeEnd?: string;
  transactionsCount: number;
  debtsCount: number;
  transactions: BackupTransactionDto[];
  debts: BackupDebtDto[];
}

export interface BackupImportRequest {
  importTransactions: boolean;
  importDebts: boolean;
  transactions?: BackupTransactionDto[];
  debts?: BackupDebtDto[];
}

export interface BackupImportSummaryResponse {
  batchId: string;
  importedTransactionsCount: number;
  importedDebtsCount: number;
  createdGuestsCount: number;
  archiveWalletName?: string;
  importedAt: string;
}

// --- AI Proxy Endpoints ---

export interface AiParseTextRequest {
  text: string;
}

export interface AiParsedTransactionResponse {
  amount?: number;
  type?: TransactionType;
  walletId?: number;
  walletName?: string;
  categoryId?: number;
  categoryName?: string;
  note?: string;
  transactionDate?: string;
}

export interface AiRoastRequest {
  totalIncome: number;
  totalExpense: number;
  topCategory: string;
}
