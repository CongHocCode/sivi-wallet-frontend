import React from 'react';
import { Wallet as WalletIcon } from 'lucide-react';

export const WalletsView: React.FC = () => {
  return (
    <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-8 text-center space-y-3 shadow-xs">
      <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
        <WalletIcon className="w-6 h-6" aria-hidden="true" />
      </div>
      <h1 className="text-lg font-extrabold text-slate-900">Ví Của Tôi</h1>
      <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
        Quản lý các ví tiền mặt, tài khoản ngân hàng, ví điện tử và chuyển tiền nội bộ.
      </p>
    </section>
  );
};
