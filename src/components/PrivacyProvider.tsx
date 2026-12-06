import React, { useCallback, useMemo, useState } from 'react';
import { PrivacyContext } from '../lib/privacyContext';

const STORAGE_KEY = 'sivi_hide_balance';

export const PrivacyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isBalanceHidden, setIsBalanceHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const toggleBalanceVisibility = useCallback(() => {
    setIsBalanceHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const maskAmount = useCallback(
    (formatted: string) => (isBalanceHidden ? '••••••••' : formatted),
    [isBalanceHidden]
  );

  const value = useMemo(
    () => ({ isBalanceHidden, toggleBalanceVisibility, maskAmount }),
    [isBalanceHidden, toggleBalanceVisibility, maskAmount]
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
};

