// hooks/useInventoryForecast.ts — Simple Inventory Demand Forecasting
// Predicts needed stock for next 7 days based on historical daily sales

import { useEffect, useState } from 'react';
import { collection, query, where, getDocs, Timestamp } from 'firebase/firestore';
import { db } from '../config/firebase';
import type { Order } from '../types';

export interface DailySalesData {
  date: string; // YYYY-MM-DD
  quantity: number;
}

export interface ProductForecast {
  productId: string;
  productName: string;
  avgPerDay: number; // Average units sold per day
  forecastFor7Days: number; // Rounded forecast for next 7 days
  lastWeekTotal: number; // Total sold last 7 days
  confidence: 'high' | 'medium' | 'low'; // Based on data points
}

/**
 * Calculate daily sales from orders
 * Groups orders by date and product, sums quantities
 */
export function calculateDailySales(
  orders: Order[],
  productId: string,
  days: number = 7
): DailySalesData[] {
  const now = new Date();
  const dailyData: Record<string, number> = {};

  // Initialize last N days with 0
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split('T')[0];
    dailyData[dateStr] = 0;
  }

  // Count items sold
  orders.forEach(order => {
    if (order.items && order.createdAt) {
      const orderDate = new Date(order.createdAt);
      const dateStr = orderDate.toISOString().split('T')[0];

      const item = order.items.find(i => i.id === productId);
      if (item && dateStr in dailyData) {
        dailyData[dateStr] += item.qty || 1;
      }
    }
  });

  return Object.entries(dailyData).map(([date, quantity]) => ({
    date,
    quantity
  }));
}

/**
 * Calculate forecast for a single product
 */
export function calculateProductForecast(
  productName: string,
  productId: string,
  dailySales: DailySalesData[]
): ProductForecast {
  if (dailySales.length === 0) {
    return {
      productId,
      productName,
      avgPerDay: 0,
      forecastFor7Days: 0,
      lastWeekTotal: 0,
      confidence: 'low'
    };
  }

  const quantities = dailySales.map(d => d.quantity);
  const totalSold = quantities.reduce((a, b) => a + b, 0);
  const avgPerDay = totalSold / dailySales.length;

  // Round to nearest integer, minimum 1 unit
  const forecastFor7Days = Math.max(1, Math.round(avgPerDay * 7));

  // Confidence based on data consistency
  const avgDeviation = quantities.reduce((sum, q) => sum + Math.abs(q - avgPerDay), 0) / quantities.length;
  const variationCoeff = avgDeviation / (avgPerDay || 1);

  let confidence: 'high' | 'medium' | 'low' = 'low';
  if (variationCoeff < 0.3) confidence = 'high'; // Low variation = consistent
  else if (variationCoeff < 0.6) confidence = 'medium';

  return {
    productId,
    productName,
    avgPerDay: Math.round(avgPerDay * 10) / 10, // Round to 1 decimal
    forecastFor7Days,
    lastWeekTotal: totalSold,
    confidence
  };
}

/**
 * Generate inventory forecast for multiple products
 */
export function generateInventoryForecast(
  orders: Order[],
  products: Array<{ id: string; name: string }>,
  days: number = 7
): ProductForecast[] {
  return products.map(product => {
    const dailySales = calculateDailySales(orders, product.id, days);
    return calculateProductForecast(product.name, product.id, dailySales);
  });
}

/**
 * Hook to fetch and calculate inventory forecast
 */
export function useInventoryForecast(enabled: boolean = true) {
  const [forecast, setForecast] = useState<ProductForecast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const fetchForecast = async () => {
      try {
        setLoading(true);

        // Get orders from last 14 days
        const fourteenDaysAgo = new Date();
        fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

        const q = query(
          collection(db, 'orders'),
          where('createdAt', '>=', Timestamp.fromDate(fourteenDaysAgo))
        );

        const querySnapshot = await getDocs(q);
        const orders = querySnapshot.docs.map(doc => ({
          ...doc.data(),
          id: doc.id
        })) as Order[];

        // Extract unique products from orders
        const productSet = new Set<string>();
        orders.forEach(order => {
          order.items?.forEach(item => {
            productSet.add(item.id);
          });
        });

        // Get product names from items (this is simplified - adjust based on your data structure)
        const products = Array.from(productSet).map(id => ({
          id,
          name: id.replace('-001', '').replace(/-/g, ' ').toUpperCase()
        }));

        // Generate forecast
        const newForecast = generateInventoryForecast(orders, products, 7);
        setForecast(newForecast.sort((a, b) => b.lastWeekTotal - a.lastWeekTotal)); // Sort by popularity
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to generate forecast');
        setForecast([]);
      } finally {
        setLoading(false);
      }
    };

    fetchForecast();
  }, [enabled]);

  return { forecast, loading, error };
}

/**
 * Format forecast message for sharing with suppliers
 */
export function formatForecastForSupplier(forecast: ProductForecast[]): string {
  let message = '📦 INVENTORY FORECAST (Next 7 Days)\n\n';

  forecast.forEach(item => {
    if (item.forecastFor7Days > 0) {
      message += `${item.productName}: ${item.forecastFor7Days} units (Avg: ${item.avgPerDay}/day)\n`;
    }
  });

  message += `\n📅 Generated: ${new Date().toLocaleDateString()}\n`;
  message += '✅ Please confirm availability and delivery date.';

  return message;
}

/**
 * Get forecast as CSV for Excel
 */
export function exportForecastAsCSV(forecast: ProductForecast[]): string {
  let csv = 'Product,Last Week Total,Average Per Day,Forecast (7 Days),Confidence\n';

  forecast.forEach(item => {
    csv += `"${item.productName}",${item.lastWeekTotal},${item.avgPerDay},${item.forecastFor7Days},${item.confidence}\n`;
  });

  return csv;
}
