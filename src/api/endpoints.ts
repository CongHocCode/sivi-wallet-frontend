import { apiClient, tokenStorage } from './client';
import type {
  AddMemberRequest,
  AiParsedTransactionResponse,
  AiParseTextRequest,
  AiRoastRequest,
  AuthRequest,
  AuthResponse,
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
    getAll: (): Promise<BillResponse[]> =>
      apiClient.get<BillResponse[]>('/bills'),
    create: (payload: CreateBillRequest): Promise<BillResponse> =>
      apiClient.post<BillResponse>('/bills', payload),
    getDebts: (): Promise<DebtLedgerResponse> =>
      apiClient.get<DebtLedgerResponse>('/bills/debts'),
    settleDebt: (billDetailId: number, walletId: number): Promise<void> =>
      apiClient.post<void>(`/bills/settle/${billDetailId}`, undefined, {
        params: { walletId },
      }),
    cancelBill: (billId: number): Promise<void> =>
      apiClient.delete<void>(`/bills/${billId}`),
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

