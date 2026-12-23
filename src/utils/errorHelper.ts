import { AxiosError } from 'axios';
import type { ApiResponse } from '../types';

const DEFAULT_ERROR_MESSAGE = 'Đã xảy ra lỗi, vui lòng thử lại.';

function mapKnownEnglishMessage(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (!lower) return null;

  if (lower.includes('bad credentials')) {
    return 'Tên đăng nhập hoặc mật khẩu không chính xác.';
  }
  if (lower.includes('network error') || lower.includes('failed to fetch')) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại mạng!';
  }
  if (lower.includes('timeout of') || lower.includes('econnaborted')) {
    return 'Kết nối quá hạn. Vui lòng thử lại.';
  }
  if (lower === 'unauthorized' || lower.includes('token expired') || lower.includes('jwt expired')) {
    return 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';
  }
  if (lower === 'forbidden' || lower.includes('access is denied')) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  if (lower.includes('internal server error')) {
    return 'Lỗi hệ thống, vui lòng thử lại sau.';
  }
  if (lower.startsWith('request failed with status code')) {
    return null;
  }

  return raw;
}

function mapStatusToVietnamese(status?: number): string | null {
  if (!status) return null;
  if (status === 401) return 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status >= 500) return 'Lỗi hệ thống, vui lòng thử lại sau.';
  return null;
}

export function getVietnameseErrorMessage(error: unknown): string {
  if (!error) return DEFAULT_ERROR_MESSAGE;

  if (error instanceof AxiosError) {
    const payload = error.response?.data as Partial<ApiResponse<unknown>> | undefined;
    const status = error.response?.status;
    const backendMessage = payload?.message;

    if (typeof backendMessage === 'string' && backendMessage.trim()) {
      const mapped = mapKnownEnglishMessage(backendMessage);
      if (mapped) return mapped;
    }

    const mappedAxios = mapKnownEnglishMessage(error.message || '');
    if (mappedAxios) return mappedAxios;

    const statusFallback = mapStatusToVietnamese(status);
    if (statusFallback) return statusFallback;

    return DEFAULT_ERROR_MESSAGE;
  }

  if (error instanceof Error) {
    const status = (error as { status?: number }).status;
    const mapped = mapKnownEnglishMessage(error.message || '');
    if (mapped) return mapped;

    const statusFallback = mapStatusToVietnamese(status);
    if (statusFallback) return statusFallback;

    return DEFAULT_ERROR_MESSAGE;
  }

  if (typeof error === 'string') {
    return mapKnownEnglishMessage(error) || DEFAULT_ERROR_MESSAGE;
  }

  return DEFAULT_ERROR_MESSAGE;
}

