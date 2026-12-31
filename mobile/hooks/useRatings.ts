// hooks/useRatings.ts — Customer Order Ratings & Reviews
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
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from '../config/firebase';

// Single-store app: use constant storeId
const STORE_ID = 'default';

export interface OrderRating {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  rating: number; // 1-5
  reviewText?: string;
  createdAt: Date;
  helpful: number; // Count of helpful votes
}

export interface AverageRating {
  average: number; // 1-5
  totalReviews: number;
  distribution: Record<number, number>; // { 5: 10, 4: 5, 3: 2, 2: 1, 1: 0 }
}

// ─── Helpers ──────────────────────────────────────────────────────────
export function getRatingEmoji(rating: number): string {
  if (rating >= 4.5) return '⭐⭐⭐⭐⭐';
  if (rating >= 3.5) return '⭐⭐⭐⭐';
  if (rating >= 2.5) return '⭐⭐⭐';
  if (rating >= 1.5) return '⭐⭐';
  return '⭐';
}

export function getRatingColor(rating: number): string {
  if (rating >= 4) return '#10b981'; // Green
  if (rating >= 3) return '#f59e0b'; // Amber
  return '#ef4444'; // Red
}

export function formatRating(rating: number): string {
  return rating.toFixed(1);
}

// ─── Firebase Functions ────────────────────────────────────────────────
export async function submitOrderRating(
  orderId: string,
  customerId: string,
  customerName: string,
  rating: number,
  reviewText?: string
): Promise<string> {
  const ratingsRef = collection(db, 'ratings');

  const docRef = await addDoc(ratingsRef, {
    orderId,
    customerId,
    customerName,
    rating,
    reviewText: reviewText || '',
    createdAt: Timestamp.now(),
    helpful: 0,
    storeId: STORE_ID,
  });

  // Update order with rating ID
  const orderRef = doc(db, 'orders', orderId);
  await updateDoc(orderRef, {
    ratingId: docRef.id,
    rated: true,
    ratedAt: Timestamp.now(),
  });

  return docRef.id;
}

export async function fetchOrderRatings(
  limit_count: number = 10
): Promise<OrderRating[]> {
  const ratingsRef = collection(db, 'ratings');
  const q = query(
    ratingsRef,
    where('storeId', '==', STORE_ID),
    orderBy('createdAt', 'desc'),
    limit(limit_count)
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...(doc.data() as any),
    createdAt: (doc.data() as any).createdAt?.toDate?.() || new Date(),
  }));
}

export async function calculateAverageRating(): Promise<AverageRating> {
  const ratingsRef = collection(db, 'ratings');
  const q = query(ratingsRef, where('storeId', '==', STORE_ID));

  const snapshot = await getDocs(q);
  const ratings = snapshot.docs.map(doc => (doc.data() as any).rating);

  if (ratings.length === 0) {
    return {
      average: 0,
      totalReviews: 0,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    };
  }

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const rating of ratings) {
    if (distribution[rating as keyof typeof distribution]) {
      distribution[rating as keyof typeof distribution]++;
    }
  }

  const average = ratings.reduce((a, b) => a + b, 0) / ratings.length;

  return {
    average,
    totalReviews: ratings.length,
    distribution,
  };
}

export async function markRatingHelpful(ratingId: string): Promise<void> {
  const ratingRef = doc(db, 'ratings', ratingId);
  const ratingDoc = await getDocs(query(collection(db, 'ratings'), where('id', '==', ratingId)));

  if (ratingDoc.docs.length > 0) {
    const currentHelpful = ratingDoc.docs[0].data().helpful || 0;
    await updateDoc(ratingRef, {
      helpful: currentHelpful + 1,
    });
  }
}

// ─── Hooks ────────────────────────────────────────────────────────────
export function useOrderRatings(orderId?: string) {
  const [ratings, setRatings] = useState<OrderRating[]>([]);
  const [loading, setLoading] = useState(false);
  const [average, setAverage] = useState<AverageRating | null>(null);

  useEffect(() => {
    const fetchRatings = async () => {
      setLoading(true);
      try {
        const fetched = await fetchOrderRatings(orderId ? 1 : 10);
        setRatings(fetched);

        const avg = await calculateAverageRating();
        setAverage(avg);
      } catch (error) {
        console.error('Failed to fetch ratings:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchRatings();
  }, [orderId]);

  const submitRating = useCallback(
    async (orderId: string, customerId: string, customerName: string, rating: number, reviewText?: string) => {
      try {
        const id = await submitOrderRating(orderId, customerId, customerName, rating, reviewText);
        // Refetch ratings after submission
        const updated = await fetchOrderRatings(10);
        setRatings(updated);
        return id;
      } catch (error) {
        console.error('Failed to submit rating:', error);
        throw error;
      }
    },
    []
  );

  return { ratings, loading, average, submitRating };
}
