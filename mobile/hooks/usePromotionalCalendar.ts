// hooks/usePromotionalCalendar.ts — Scheduled Promotions & Offers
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
  orderBy,
} from 'firebase/firestore';
import { db } from '../config/firebase';

// Single-store app: use constant storeId
const STORE_ID = 'default';

export interface Promotion {
  id: string;
  storeId: string;
  title: string;
  description: string;
  promoType: 'discount' | 'freebie' | 'combo' | 'seasonal';
  discountPercent?: number; // For discount type
  discountAmount?: number; // For discount type
  freeItem?: string; // For freebie type (item name)
  itemIds?: string[]; // Items included in promotion
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  bannerImage?: string;
  orderCount: number; // How many orders used this promo
  createdAt: Date;
}

export interface ActivePromotion extends Promotion {
  daysLeft: number;
  progressPercent: number; // How far through the promotion (0-100)
}

// ─── Helpers ──────────────────────────────────────────────────────────
export function getPromotionEmoji(promoType: string): string {
  const emojis: Record<string, string> = {
    discount: '💰',
    freebie: '🎁',
    combo: '🛍️',
    seasonal: '🎉',
  };
  return emojis[promoType] || '📢';
}

export function calculateDaysLeft(endDate: Date): number {
  const now = new Date();
  const diff = endDate.getTime() - now.getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function calculateProgressPercent(startDate: Date, endDate: Date): number {
  const now = new Date();
  const total = endDate.getTime() - startDate.getTime();
  const elapsed = now.getTime() - startDate.getTime();
  return Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
}

export function formatPromotionText(promo: Promotion): string {
  const emoji = getPromotionEmoji(promo.promoType);

  if (promo.promoType === 'discount') {
    if (promo.discountPercent) {
      return `${emoji} ${promo.discountPercent}% OFF`;
    } else if (promo.discountAmount) {
      return `${emoji} ₹${promo.discountAmount} OFF`;
    }
  } else if (promo.promoType === 'freebie') {
    return `${emoji} FREE ${promo.freeItem}`;
  } else if (promo.promoType === 'combo') {
    return `${emoji} ${promo.title}`;
  } else if (promo.promoType === 'seasonal') {
    return `${emoji} ${promo.title}`;
  }

  return `${emoji} ${promo.title}`;
}

// ─── Firebase Functions ────────────────────────────────────────────────
export async function createPromotion(
  title: string,
  description: string,
  promoType: 'discount' | 'freebie' | 'combo' | 'seasonal',
  startDate: Date,
  endDate: Date,
  options?: {
    discountPercent?: number;
    discountAmount?: number;
    freeItem?: string;
    itemIds?: string[];
    bannerImage?: string;
  }
): Promise<string> {
  const promoRef = collection(db, 'promotions');

  const docRef = await addDoc(promoRef, {
    storeId: STORE_ID,
    title,
    description,
    promoType,
    startDate: Timestamp.fromDate(startDate),
    endDate: Timestamp.fromDate(endDate),
    isActive: true,
    discountPercent: options?.discountPercent || null,
    discountAmount: options?.discountAmount || null,
    freeItem: options?.freeItem || null,
    itemIds: options?.itemIds || [],
    bannerImage: options?.bannerImage || null,
    orderCount: 0,
    createdAt: Timestamp.now(),
  });

  return docRef.id;
}

export async function fetchActivePromotions(): Promise<ActivePromotion[]> {
  const promoRef = collection(db, 'promotions');
  const now = new Date();
  const q = query(
    promoRef,
    where('storeId', '==', STORE_ID),
    where('isActive', '==', true),
    where('endDate', '>=', Timestamp.fromDate(now)),
    orderBy('endDate', 'asc')
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => {
    const data = doc.data() as any;
    const promo: ActivePromotion = {
      id: doc.id,
      storeId: data.storeId,
      title: data.title,
      description: data.description,
      promoType: data.promoType,
      discountPercent: data.discountPercent,
      discountAmount: data.discountAmount,
      freeItem: data.freeItem,
      itemIds: data.itemIds || [],
      startDate: data.startDate?.toDate?.() || new Date(),
      endDate: data.endDate?.toDate?.() || new Date(),
      isActive: data.isActive,
      bannerImage: data.bannerImage,
      orderCount: data.orderCount || 0,
      createdAt: data.createdAt?.toDate?.() || new Date(),
      daysLeft: 0,
      progressPercent: 0,
    };

    promo.daysLeft = calculateDaysLeft(promo.endDate);
    promo.progressPercent = calculateProgressPercent(promo.startDate, promo.endDate);

    return promo;
  });
}

export async function fetchAllPromotions(): Promise<Promotion[]> {
  const promoRef = collection(db, 'promotions');
  const q = query(promoRef, where('storeId', '==', STORE_ID), orderBy('createdAt', 'desc'));

  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => {
    const data = doc.data() as any;
    return {
      id: doc.id,
      storeId: data.storeId,
      title: data.title,
      description: data.description,
      promoType: data.promoType,
      discountPercent: data.discountPercent,
      discountAmount: data.discountAmount,
      freeItem: data.freeItem,
      itemIds: data.itemIds || [],
      startDate: data.startDate?.toDate?.() || new Date(),
      endDate: data.endDate?.toDate?.() || new Date(),
      isActive: data.isActive,
      bannerImage: data.bannerImage,
      orderCount: data.orderCount || 0,
      createdAt: data.createdAt?.toDate?.() || new Date(),
    };
  });
}

export async function updatePromotionOrderCount(promotionId: string): Promise<void> {
  const promoRef = doc(db, 'promotions', promotionId);
  const promoDoc = await getDocs(query(collection(db, 'promotions'), where('id', '==', promotionId)));

  if (promoDoc.docs.length > 0) {
    const current = promoDoc.docs[0].data() as any;
    await updateDoc(promoRef, {
      orderCount: (current.orderCount || 0) + 1,
    });
  }
}

export async function deactivatePromotion(promotionId: string): Promise<void> {
  const promoRef = doc(db, 'promotions', promotionId);
  await updateDoc(promoRef, { isActive: false });
}

export async function deletePromotion(promotionId: string): Promise<void> {
  const promoRef = doc(db, 'promotions', promotionId);
  await deleteDoc(promoRef);
}

// ─── Hooks ────────────────────────────────────────────────────────────
export function usePromotionalCalendar() {
  const [activePromos, setActivePromos] = useState<ActivePromotion[]>([]);
  const [allPromos, setAllPromos] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchPromos = async () => {
      setLoading(true);
      try {
        const active = await fetchActivePromotions();
        setActivePromos(active);

        const all = await fetchAllPromotions();
        setAllPromos(all);
      } catch (error) {
        console.error('Failed to fetch promotions:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchPromos();

    // Refresh every minute to update daysLeft and progressPercent
    const interval = setInterval(fetchPromos, 60000);
    return () => clearInterval(interval);
  }, []);

  const create = useCallback(
    async (
      title: string,
      description: string,
      promoType: 'discount' | 'freebie' | 'combo' | 'seasonal',
      startDate: Date,
      endDate: Date,
      options?: any
    ) => {
      try {
        const id = await createPromotion(
          title,
          description,
          promoType,
          startDate,
          endDate,
          options
        );

        const active = await fetchActivePromotions();
        setActivePromos(active);
        return id;
      } catch (error) {
        console.error('Failed to create promotion:', error);
        throw error;
      }
    },
    []
  );

  const deactivate = useCallback(
    async (promotionId: string) => {
      try {
        await deactivatePromotion(promotionId);
        const active = await fetchActivePromotions();
        setActivePromos(active);
      } catch (error) {
        console.error('Failed to deactivate promotion:', error);
        throw error;
      }
    },
    []
  );

  return { activePromos, allPromos, loading, create, deactivate };
}
