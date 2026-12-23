import React, { useId, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail, User as UserIcon, AtSign, Loader2 } from 'lucide-react';
import { api } from '../api/endpoints';
import { getVietnameseErrorMessage } from '../utils/errorHelper';
import type { UserResponse } from '../types';
import { SiviLogo } from './SiviLogo';

interface AuthModalProps {
  isOpen: boolean;
  onAuthSuccess: (user: UserResponse) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onAuthSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const usernameId = useId();
  const passwordId = useId();
  const fullNameId = useId();
  const emailId = useId();

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' });
      return;
    }

    if (mode === 'register' && !fullName.trim()) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập họ và tên.' });
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        const isEmail = trimmedUsername.includes('@');
        await api.auth.login({
          username: trimmedUsername,
          email: isEmail ? trimmedUsername : undefined,
          password,
        });
      } else {
        await api.auth.register({
          username: trimmedUsername,
          fullName: fullName.trim(),
          email: email.trim() || undefined,
          password,
        });
      }

      const me = await api.auth.getMe();
      setFeedback({
        type: 'success',
        text: mode === 'login' ? 'Đăng nhập thành công!' : 'Tạo tài khoản thành công!',
      });
      onAuthSuccess(me);
    } catch (err) {
      setFeedback({ type: 'error', text: getVietnameseErrorMessage(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="bg-slate-900 p-6 text-white relative overflow-hidden shrink-0">
          <div className="relative z-10">
            <SiviLogo
              size="lg"
              variant="light"
              showTagline
              taglineText="Quản lý chi tiêu & Sổ nợ thông minh"
            />
            <h1 id="auth-dialog-title" className="text-lg font-bold mt-4 text-white">
              {mode === 'login' ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới'}
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              {mode === 'login'
                ? 'Theo dõi ví tiền, giao dịch và sổ nợ thời gian thực.'
                : 'Bắt đầu quản lý tài chính cá nhân và nhóm chi tiêu.'}
            </p>
          </div>
          <div className="absolute -right-8 -bottom-8 w-36 h-36 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none" />
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          <div
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-2xl border border-slate-200"
            role="tablist"
            aria-label="Chọn chế độ xác thực"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setFeedback(null);
              }}
              className={`py-2 text-xs font-bold rounded-xl transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng Nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setFeedback(null);
              }}
              className={`py-2 text-xs font-bold rounded-xl transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng Ký
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            <div>
              <label htmlFor={usernameId} className="text-xs font-bold text-slate-700 block mb-1">
                {mode === 'login' ? 'Tên đăng nhập hoặc Email' : 'Tên đăng nhập'}
              </label>
              <div className="relative">
                <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id={usernameId}
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={mode === 'login' ? 'vd: user1 hoặc email@domain.com' : 'vd: nguyenvana'}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                />
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor={fullNameId} className="text-xs font-bold text-slate-700 block mb-1">
                    Họ và tên
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                    <input
                      id={fullNameId}
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="vd: Nguyễn Văn A"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor={emailId} className="text-xs font-bold text-slate-700 block mb-1">
                    Email (không bắt buộc)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                    <input
                      id={emailId}
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="email@example.com"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor={passwordId} className="text-xs font-bold text-slate-700 block mb-1">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id={passwordId}
                  type="password"
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:outline-2 focus:outline-emerald-600"
                />
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                aria-live="polite"
                className={`p-3 rounded-2xl border text-xs flex items-center gap-2.5 font-semibold ${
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
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Đang xử lý...</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

