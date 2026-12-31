// hooks/useRecommendations.ts — Smart Product Recommendations
// Rule-based recommendations: "Customers like you also buy..."

import type { Item } from '../types';

export interface ProductRecommendation {
  productId: string;
  productName: string;
  recommendationText: string;
  recommendedProductIds: string[];
}

// Recommendation rules - customize based on your products
export const PRODUCT_RECOMMENDATIONS: Record<string, ProductRecommendation> = {
  // Dairy products
  'milk-001': {
    productId: 'milk-001',
    productName: 'Milk',
    recommendationText: '🥛 Complete your dairy',
    recommendedProductIds: ['curd-001', 'paneer-001', 'ghee-001', 'butter-001']
  },
  'curd-001': {
    productId: 'curd-001',
    productName: 'Curd',
    recommendationText: '🥛 Dairy essentials',
    recommendedProductIds: ['milk-001', 'ghee-001']
  },
  'paneer-001': {
    productId: 'paneer-001',
    productName: 'Paneer',
    recommendationText: '🥛 Pair with dairy',
    recommendedProductIds: ['milk-001', 'curd-001', 'ghee-001']
  },

  // Bakery & Breakfast
  'bread-001': {
    productId: 'bread-001',
    productName: 'Bread',
    recommendationText: '🍞 Complete your breakfast',
    recommendedProductIds: ['butter-001', 'jam-001', 'cheese-001', 'milk-001']
  },
  'butter-001': {
    productId: 'butter-001',
    productName: 'Butter',
    recommendationText: '🧈 Breakfast essentials',
    recommendedProductIds: ['bread-001', 'jam-001', 'milk-001']
  },
  'jam-001': {
    productId: 'jam-001',
    productName: 'Jam',
    recommendationText: '🍓 Breakfast companions',
    recommendedProductIds: ['bread-001', 'butter-001']
  },

  // Essentials & Cooking
  'rice-001': {
    productId: 'rice-001',
    productName: 'Rice',
    recommendationText: '🍚 Cooking essentials',
    recommendedProductIds: ['dal-001', 'oil-001', 'salt-001', 'spices-001']
  },
  'dal-001': {
    productId: 'dal-001',
    productName: 'Dal',
    recommendationText: '🍚 Protein & staples',
    recommendedProductIds: ['rice-001', 'oil-001', 'salt-001']
  },
  'oil-001': {
    productId: 'oil-001',
    productName: 'Cooking Oil',
    recommendationText: '🫒 Cooking essentials',
    recommendedProductIds: ['rice-001', 'dal-001', 'salt-001', 'spices-001']
  },
  'salt-001': {
    productId: 'salt-001',
    productName: 'Salt',
    recommendationText: '🧂 Kitchen essentials',
    recommendedProductIds: ['rice-001', 'dal-001', 'oil-001']
  },

  // Vegetables & Fresh
  'vegetables-001': {
    productId: 'vegetables-001',
    productName: 'Vegetables',
    recommendationText: '🥬 Add flavor & spices',
    recommendedProductIds: ['spices-001', 'oil-001', 'salt-001']
  },
  'spices-001': {
    productId: 'spices-001',
    productName: 'Spices',
    recommendationText: '🌶️ Cooking essentials',
    recommendedProductIds: ['rice-001', 'dal-001', 'oil-001', 'vegetables-001']
  }
};

/**
 * Get recommendations for a specific product
 * @param productId - The product ID to get recommendations for
 * @returns Recommendation object or null if no recommendations defined
 */
export function getProductRecommendation(productId: string): ProductRecommendation | null {
  return PRODUCT_RECOMMENDATIONS[productId] || null;
}

/**
 * Get recommended products (full item objects)
 * @param productId - The product ID to get recommendations for
 * @param allProducts - Array of all available products
 * @returns Array of recommended Item objects
 */
export function getRecommendedProducts(
  productId: string,
  allProducts: Item[]
): Item[] {
  const recommendation = PRODUCT_RECOMMENDATIONS[productId];

  if (!recommendation) {
    return [];
  }

  return recommendation.recommendedProductIds
    .map(recId => allProducts.find(p => p.id === recId))
    .filter((item): item is Item => item !== undefined);
}

/**
 * Check if a product has recommendations
 * @param productId - The product ID to check
 * @returns true if recommendations exist for this product
 */
export function hasRecommendations(productId: string): boolean {
  return productId in PRODUCT_RECOMMENDATIONS;
}

/**
 * Update recommendation rules (admin can call this to customize)
 * @param productId - The product ID to update
 * @param recommendations - New recommendation product IDs
 * @param text - New recommendation text
 */
export function updateRecommendation(
  productId: string,
  recommendations: string[],
  text: string
): void {
  if (PRODUCT_RECOMMENDATIONS[productId]) {
    PRODUCT_RECOMMENDATIONS[productId].recommendedProductIds = recommendations;
    PRODUCT_RECOMMENDATIONS[productId].recommendationText = text;
  }
}
