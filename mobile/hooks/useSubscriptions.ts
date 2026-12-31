// hooks/useSubscriptions.ts — Recurring Orders & Subscriptions
import { useEffect, useState, useCallback } from 'react';
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  updateDoc,
  doc,
  Timestamp,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase';

// Single-store app: use constant storeId
const STORE_ID = 'default';

export interface SubscriptionItem {
  itemId: string;
  itemName: string;
  quantity: number;
  price: number;
}

export interface Subscription {
  id: string;
  customerId: string;
  storeId: string;
  items: SubscriptionItem[];
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly'; // daily = every day, weekly = every 7 days
  startDate: Date;
  endDate?: Date; // Optional: when subscription ends
  deliveryTime: string; // HH:mm format, e.g., "08:00"
  status: 'active' | 'paused' | 'cancelled';
  nextDeliveryDate: Date;
  totalPrice: number;
  pausedDates: Date[]; // Dates to skip delivery
  createdAt: Date;
}

export interface SubscriptionStats {
  totalSubscriptions: number;
  activeSubscriptions: number;
  pausedSubscriptions: number;
  monthlyRecurringRevenue: number; // MRR
}

// ─── Helpers ──────────────────────────────────────────────────────────
export function calculateNextDeliveryDate(
  startDate: Date,
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly'
): Date {
  const next = new Date(startDate);

  switch (frequency) {
    case 'daily':
      next.setDate(next.getDate() + 1);
      break;
    case 'weekly':
      next.setDate(next.getDate() + 7);
      break;
    case 'biweekly':
      next.setDate(next.getDate() + 14);
      break;
    case 'monthly':
      next.setMonth(next.getMonth() + 1);
      break;
  }

  return next;
}

export function getFrequencyLabel(frequency: string): string {
  const labels: Record<string, string> = {
    daily: '📅 Every day',
    weekly: '📅 Every week',
    biweekly: '📅 Every 2 weeks',
    monthly: '📅 Every month',
  };
  return labels[frequency] || frequency;
}

export function calculateMRR(subscriptions: Subscription[]): number {
  const active = subscriptions.filter(s => s.status === 'active');

  return active.reduce((total, sub) => {
    const pricePerMonth = sub.frequency === 'daily' ? sub.totalPrice * 30 :
                          sub.frequency === 'weekly' ? sub.totalPrice * 4 :
                          sub.frequency === 'biweekly' ? sub.totalPrice * 2 :
                          sub.totalPrice;
    return total + pricePerMonth;
  }, 0);
}

// ─── Firebase Functions ────────────────────────────────────────────────
export async function createSubscription(
  customerId: string,
  items: SubscriptionItem[],
  frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly',
  deliveryTime: string
): Promise<string> {
  const subsRef = collection(db, 'subscriptions');
  const totalPrice = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const startDate = new Date();
  const nextDeliveryDate = calculateNextDeliveryDate(startDate, frequency);

  const docRef = await addDoc(subsRef, {
    customerId,
    storeId: STORE_ID,
    items,
    frequency,
    startDate: Timestamp.fromDate(startDate),
    deliveryTime,
    status: 'active',
    nextDeliveryDate: Timestamp.fromDate(nextDeliveryDate),
    totalPrice,
    pausedDates: [],
    createdAt: Timestamp.now(),
  });

  return docRef.id;
}

export async function fetchCustomerSubscriptions(customerId: string): Promise<Subscription[]> {
  const subsRef = collection(db, 'subscriptions');
  const q = query(subsRef, where('customerId', '==', customerId));

  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as any),
    startDate: (doc.data() as any).startDate?.toDate?.() || new Date(),
    nextDeliveryDate: (doc.data() as any).nextDeliveryDate?.toDate?.() || new Date(),
    endDate: (doc.data() as any).endDate?.toDate?.(),
    createdAt: (doc.data() as any).createdAt?.toDate?.() || new Date(),
  }));
}

export async function fetchStoreSubscriptions(): Promise<Subscription[]> {
  const subsRef = collection(db, 'subscriptions');
  const q = query(subsRef, where('storeId', '==', STORE_ID), where('status', '==', 'active'));

  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as any),
    startDate: (doc.data() as any).startDate?.toDate?.() || new Date(),
    nextDeliveryDate: (doc.data() as any).nextDeliveryDate?.toDate?.() || new Date(),
    endDate: (doc.data() as any).endDate?.toDate?.(),
    createdAt: (doc.data() as any).createdAt?.toDate?.() || new Date(),
  }));
}

export async function pauseSubscription(subscriptionId: string): Promise<void> {
  const subRef = doc(db, 'subscriptions', subscriptionId);
  await updateDoc(subRef, { status: 'paused' });
}

export async function resumeSubscription(subscriptionId: string): Promise<void> {
  const subRef = doc(db, 'subscriptions', subscriptionId);
  await updateDoc(subRef, { status: 'active' });
}

export async function cancelSubscription(subscriptionId: string): Promise<void> {
  const subRef = doc(db, 'subscriptions', subscriptionId);
  await updateDoc(subRef, {
    status: 'cancelled',
    endDate: Timestamp.now(),
  });
}

export async function skipDeliveryDate(subscriptionId: string, date: Date): Promise<void> {
  const subRef = doc(db, 'subscriptions', subscriptionId);
  const subDoc = await getDocs(query(collection(db, 'subscriptions'), where('id', '==', subscriptionId)));

  if (subDoc.docs.length > 0) {
    const current = subDoc.docs[0].data() as any;
    const paused = current.pausedDates?.map((d: any) => d.toDate?.() || new Date()) || [];
    paused.push(date);

    await updateDoc(subRef, {
      pausedDates: paused.map(d => Timestamp.fromDate(d)),
    });
  }
}

export async function updateSubscriptionItems(
  subscriptionId: string,
  items: SubscriptionItem[]
): Promise<void> {
  const subRef = doc(db, 'subscriptions', subscriptionId);
  const totalPrice = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  await updateDoc(subRef, {
    items,
    totalPrice,
  });
}

export async function calculateSubscriptionStats(): Promise<SubscriptionStats> {
  const subs = await fetchStoreSubscriptions();

  return {
    totalSubscriptions: subs.length,
    activeSubscriptions: subs.filter(s => s.status === 'active').length,
    pausedSubscriptions: subs.filter(s => s.status === 'paused').length,
    monthlyRecurringRevenue: calculateMRR(subs),
  };
}

// ─── Hooks ────────────────────────────────────────────────────────────
export function useSubscriptions(customerId?: string) {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<SubscriptionStats | null>(null);

  useEffect(() => {
    if (!customerId) return;

    const fetchSubs = async () => {
      setLoading(true);
      try {
        const fetched = await fetchCustomerSubscriptions(customerId);
        setSubscriptions(fetched);
      } catch (error) {
        console.error('Failed to fetch subscriptions:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchSubs();
  }, [customerId]);

  const create = useCallback(
    async (items: SubscriptionItem[], frequency: string, deliveryTime: string) => {
      if (!customerId) return;

      try {
        const id = await createSubscription(
          customerId,
          items,
          frequency as 'daily' | 'weekly' | 'biweekly' | 'monthly',
          deliveryTime
        );

        const updated = await fetchCustomerSubscriptions(customerId);
        setSubscriptions(updated);
        return id;
      } catch (error) {
        console.error('Failed to create subscription:', error);
        throw error;
      }
    },
    [customerId]
  );

  const cancel = useCallback(
    async (subscriptionId: string) => {
      try {
        await cancelSubscription(subscriptionId);
        const updated = await fetchCustomerSubscriptions(customerId!);
        setSubscriptions(updated);
      } catch (error) {
        console.error('Failed to cancel subscription:', error);
        throw error;
      }
    },
    [customerId]
  );

  return { subscriptions, loading, stats, create, cancel };
}
