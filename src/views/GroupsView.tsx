import React from 'react';
import { Users } from 'lucide-react';

export const GroupsView: React.FC = () => {
  return (
    <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-8 text-center space-y-3 shadow-xs">
      <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
        <Users className="w-6 h-6" aria-hidden="true" />
      </div>
      <h1 className="text-lg font-extrabold text-slate-900">Nhóm Chi Tiêu</h1>
      <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
        Tạo nhóm, thêm thành viên và chia hóa đơn chung minh bạch.
      </p>
    </section>
  );
};
