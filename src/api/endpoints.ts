import { apiClient, tokenStorage } from './client';
import type {
  AddMemberRequest,
  AiParsedTransactionResponse,
  AiParseTextRequest,
  AiRoastRequest,
  AuthRequest,
  AuthResponse,
  BackupExportParams,
  BackupExportResponse,
  BackupImportRequest,
  BackupImportSummaryResponse,
  BillFilterParams,
  BillResponse,
  Category,
  CreateBillRequest,
  DebtLedgerResponse,
  GroupMemberResponse,
  GroupRequest,
  GroupResponse,
  TransactionFilterParams,
  TransactionRequest,
  TransactionResponse,
  UserResponse,
  WalletListResponse,
  WalletRequest,
  WalletResponse,
  WalletTransferRequest,
  WalletUpdateRequest,
} from '../types';

export const api = {
  auth: {
    login: async (payload: AuthRequest): Promise<AuthResponse> => {
      const data = await apiClient.post<AuthResponse>('/auth/login', payload);
      if (data?.accessToken) {
        tokenStorage.setTokens(data.accessToken, data.refreshToken);
      }
      return data;
    },
    register: async (payload: AuthRequest): Promise<AuthResponse> => {
      const data = await apiClient.post<AuthResponse>('/auth/register', payload);
      if (data?.accessToken) {
        tokenStorage.setTokens(data.accessToken, data.refreshToken);
      }
      return data;
    },
    getMe: (): Promise<UserResponse> => apiClient.get<UserResponse>('/auth/me'),
    logout: async (): Promise<void> => {
      const refreshToken = tokenStorage.getRefresh();
      try {
        if (refreshToken) {
          await apiClient.post<void>('/auth/logout', { refreshToken });
        }
      } finally {
        tokenStorage.clear();
      }
    },
    hasToken: (): boolean => Boolean(tokenStorage.get()),
  },

  wallets: {
    getAll: (): Promise<WalletListResponse> =>
      apiClient.get<WalletListResponse>('/wallets'),
    create: (payload: WalletRequest): Promise<WalletResponse> =>
      apiClient.post<WalletResponse>('/wallets', payload),
    update: (id: number, payload: WalletUpdateRequest): Promise<WalletResponse> =>
      apiClient.put<WalletResponse>(`/wallets/${id}`, payload),
    delete: (id: number): Promise<void> =>
      apiClient.delete<void>(`/wallets/${id}`),
    transfer: (payload: WalletTransferRequest): Promise<void> =>
      apiClient.post<void>('/wallets/transfer', payload),
  },

  transactions: {
    getAll: (params?: TransactionFilterParams): Promise<TransactionResponse[]> =>
      apiClient.get<TransactionResponse[]>('/transactions', { params }),
    create: (payload: TransactionRequest): Promise<TransactionResponse> =>
      apiClient.post<TransactionResponse>('/transactions', payload),
    delete: (id: number): Promise<void> =>
      apiClient.delete<void>(`/transactions/${id}`),
  },

  categories: {
    getAll: (): Promise<Category[]> =>
      apiClient.get<Category[]>('/categories'),
  },

  groups: {
    getAll: (): Promise<GroupResponse[]> =>
      apiClient.get<GroupResponse[]>('/groups'),
    create: (payload: GroupRequest): Promise<GroupResponse> =>
      apiClient.post<GroupResponse>('/groups', payload),
    addMember: (
      groupId: number,
      payload: AddMemberRequest
    ): Promise<GroupMemberResponse> =>
      apiClient.post<GroupMemberResponse>(`/groups/${groupId}/members`, payload),
  },

  bills: {
    getAll: (params?: BillFilterParams): Promise<BillResponse[]> =>
      apiClient.get<BillResponse[]>('/bills', { params }),
    getById: (id: number): Promise<BillResponse> =>
      apiClient.get<BillResponse>(`/bills/${id}`),
    create: (payload: CreateBillRequest): Promise<BillResponse> =>
      apiClient.post<BillResponse>('/bills', payload),
    getDebts: (): Promise<DebtLedgerResponse> =>
      apiClient.get<DebtLedgerResponse>('/bills/debts'),
    settleDebt: (billDetailId: number, walletId?: number): Promise<void> =>
      apiClient.post<void>(`/bills/settle/${billDetailId}`, undefined, {
        params: walletId !== undefined ? { walletId } : undefined,
      }),
    settleAllWithUser: (otherUserId: number, walletId?: number): Promise<void> =>
      apiClient.post<void>(`/bills/settle-all/${otherUserId}`, undefined, {
        params: walletId !== undefined ? { walletId } : undefined,
      }),
    cancelBill: (billId: number): Promise<void> =>
      apiClient.delete<void>(`/bills/${billId}`),
  },

  backup: {
    export: (params?: BackupExportParams): Promise<BackupExportResponse> =>
      apiClient.get<BackupExportResponse>('/backup/export', { params }),
    import: (payload: BackupImportRequest): Promise<BackupImportSummaryResponse> =>
      apiClient.post<BackupImportSummaryResponse>('/backup/import', payload),
    revertBatch: (batchId: string): Promise<void> =>
      apiClient.delete<void>(`/backup/batches/${encodeURIComponent(batchId)}`),
  },

  users: {
    search: (keyword: string): Promise<UserResponse[]> =>
      apiClient.get<UserResponse[]>('/users/search', { params: { keyword } }),
  },

  ai: {
    parseText: (
      payload: AiParseTextRequest
    ): Promise<AiParsedTransactionResponse> =>
      apiClient.post<AiParsedTransactionResponse>('/ai/parse-text', payload),
    receiptOcr: (file: File, instruction?: string): Promise<string> => {
      const formData = new FormData();
      formData.append('file', file);
      return apiClient.postForm<string>('/ai/receipt-ocr', formData, {
        params: instruction ? { instruction } : undefined,
      });
    },
    coachRoast: (payload: AiRoastRequest): Promise<string> =>
      apiClient.post<string>('/ai/coach-roast', payload),
  },
};
