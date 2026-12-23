import type { BillItemShareRequest } from '../types';

export interface SplitParticipant {
  userId: number;
  fullName: string;
  isGuest?: boolean;
  amountShare: number;
  isLocked: boolean;
}

/**
 * Splits `totalAmount` equally across `count` participants without losing
 * rounding remainders. Distributes +1 VND to the first `remainder` items so
 * the sum of all shares always equals `totalAmount` down to the exact VND.
 */
export function calculateEqualSplit(totalAmount: number, count: number): number[] {
  if (count <= 0) return [];
  const safeTotal = Math.max(0, Math.round(totalAmount));
  const baseShare = Math.floor(safeTotal / count);
  const remainder = safeTotal - baseShare * count;

  return Array.from({ length: count }, (_, index) =>
    index < remainder ? baseShare + 1 : baseShare
  );
}

/**
 * Rebalances unlocked participants evenly across the remaining unallocated
 * amount (`Math.max(0, totalAmount - lockedSum)`) while keeping locked
 * participants' amounts intact.
 */
export function rebalanceParticipants<T extends { amountShare: number; isLocked: boolean }>(
  participants: T[],
  totalAmount: number
): T[] {
  if (participants.length === 0) return participants;
  const safeTotal = Math.max(0, Math.round(totalAmount));

  let lockedSum = 0;
  const unlockedIndices: number[] = [];

  participants.forEach((p, idx) => {
    if (p.isLocked) {
      lockedSum += Math.max(0, Math.round(p.amountShare));
    } else {
      unlockedIndices.push(idx);
    }
  });

  if (unlockedIndices.length === 0) {
    return participants;
  }

  const remaining = Math.max(0, safeTotal - lockedSum);
  const shares = calculateEqualSplit(remaining, unlockedIndices.length);
  const shareByIndex = new Map<number, number>();
  unlockedIndices.forEach((participantIdx, k) => {
    shareByIndex.set(participantIdx, shares[k] ?? 0);
  });

  return participants.map((p, idx) =>
    p.isLocked ? p : { ...p, amountShare: shareByIndex.get(idx) ?? 0 }
  );
}

/**
 * Builds `BillItemShareRequest[]` for `POST /api/v1/bills` without `isPaid`
 * (backend v1.1.0 enforces `isPaid = false` for all debtors at creation).
 */
export function buildEqualBillShares(
  totalAmount: number,
  participants: Array<{ userId: number; fullName?: string }>
): BillItemShareRequest[] {
  const shares = calculateEqualSplit(totalAmount, participants.length);
  return participants.map((participant, index) => ({
    userId: participant.userId,
    fullName: participant.fullName,
    amountShare: shares[index] ?? 0,
  }));
}
