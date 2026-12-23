import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { ApiResponse, AuthResponse } from '../types';
import { getVietnameseErrorMessage } from '../utils/errorHelper';

const TOKEN_STORAGE_KEY = 'sivi_token';
const REFRESH_TOKEN_STORAGE_KEY = 'sivi_refresh_token';
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

interface FailedQueueItem {
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}

export class ApiError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export const tokenStorage = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string): void => {
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  },
  getRefresh: (): string | null => {
    try {
      return localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  },
  setRefresh: (token: string): void => {
    try {
      localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  },
  setTokens: (accessToken: string, refreshToken?: string): void => {
    tokenStorage.set(accessToken);
    if (refreshToken) {
      tokenStorage.setRefresh(refreshToken);
    }
  },
  clear: (): void => {
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  },
};

export const httpClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let isRefreshing = false;
let failedQueue: FailedQueueItem[] = [];

function processQueue(error: unknown, token: string | null): void {
  for (const item of failedQueue) {
    if (error || !token) {
      item.reject(error);
    } else {
      item.resolve(token);
    }
  }
  failedQueue = [];
}

function handleUnauthorized(): void {
  tokenStorage.clear();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('auth:unauthorized'));
  }
}

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false;
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/register') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout')
  );
}

httpClient.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

httpClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiResponse<unknown>>) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const payload = error.response?.data;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint(originalRequest.url)
    ) {
      const refreshToken = tokenStorage.getRefresh();
      if (!refreshToken) {
        handleUnauthorized();
        return Promise.reject(
          new ApiError(
            payload?.message || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
            status,
            payload?.code
          )
        );
      }

      if (isRefreshing) {
        return new Promise<string>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return httpClient(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post<ApiResponse<AuthResponse> | AuthResponse>(
          `${API_BASE_URL}/auth/refresh`,
          { refreshToken },
          {
            timeout: 15000,
            headers: { 'Content-Type': 'application/json' },
          }
        );

        const rawBody = refreshRes.data;
        const authData =
          rawBody && typeof rawBody === 'object' && 'data' in rawBody
            ? rawBody.data
            : (rawBody as AuthResponse);

        if (!authData?.accessToken) {
          throw new Error('Refresh token response missing accessToken');
        }

        tokenStorage.setTokens(authData.accessToken, authData.refreshToken);
        processQueue(null, authData.accessToken);

        originalRequest.headers.Authorization = `Bearer ${authData.accessToken}`;
        return httpClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        handleUnauthorized();
        return Promise.reject(
          new ApiError(
            'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
            401,
            payload?.code
          )
        );
      } finally {
        isRefreshing = false;
      }
    }

    const message = getVietnameseErrorMessage(error);

    return Promise.reject(new ApiError(message, status, payload?.code));
  }
);

/**
 * Unwraps the standard Spring Boot ApiResponse<T> envelope.
 */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await httpClient.request<ApiResponse<T>>(config);
  const body = response.data;

  if (body && typeof body === 'object' && 'success' in body) {
    if (!body.success) {
      throw new ApiError(body.message || 'Yêu cầu thất bại', response.status, body.code);
    }
    return body.data;
  }

  return response.data as unknown as T;
}

export const apiClient = {
  get: <T>(url: string, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: 'GET', url }),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: 'POST', url, data }),
  put: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: 'PUT', url, data }),
  delete: <T>(url: string, config?: AxiosRequestConfig) =>
    request<T>({ ...config, method: 'DELETE', url }),
  postForm: <T>(url: string, formData: FormData, config?: AxiosRequestConfig) =>
    request<T>({
      ...config,
      method: 'POST',
      url,
      data: formData,
      headers: {
        ...config?.headers,
        'Content-Type': 'multipart/form-data',
      },
    }),
};
