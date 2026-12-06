import { createContext, useContext } from 'react';

export interface PrivacyContextValue {
  isBalanceHidden: boolean;
  toggleBalanceVisibility: () => void;
  maskAmount: (formatted: string) => string;
}

export const PrivacyContext = createContext<PrivacyContextValue>({
  isBalanceHidden: false,
  toggleBalanceVisibility: () => {},
  maskAmount: (formatted: string) => formatted,
});

export function useBalancePrivacy(): PrivacyContextValue {
  return useContext(PrivacyContext);
}

