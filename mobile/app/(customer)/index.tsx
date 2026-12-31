// app/(customer)/index.tsx — Customer Home / Shop screen
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  FlatList,
  Dimensions,
  Linking,
  Alert,
  RefreshControl,
  Platform,
  Modal,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import RNBottomSheet from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, TouchTarget } from '../../theme';
import { getBannerPalette } from '../../utils/bannerPalette';
import {
  buildItemBannerMatchMap,
  findBestMatchingItemForBanner,
} from '../../utils/bannerMatcher';
import { useSession } from '../../hooks/useSession';
import { useItems } from '../../hooks/useItems';
import { useCart, useCartCount } from '../../hooks/useCart';
import { useSettings } from '../../hooks/useSettings';
import { getRecommendedProducts, hasRecommendations } from '../../hooks/useRecommendations';
import { usePromotionalCalendar, getPromotionEmoji, formatPromotionText } from '../../hooks/usePromotionalCalendar';
import { supportPhoneFrom } from '../../hooks/useSupportPhone';
import { useBanners, AppBanner } from '../../hooks/useBanners';
import { useCustomerOrders } from '../../hooks/useOrders';
import { computeTotals, isStoreOpen, storeOpenLabel, canUseSlot, isImmediateSlot } from '../../utils/compute';
import { createOrder } from '../../services/orders';
import { getUser } from '../../services/users';
import {
  Button,
  Card,
  Chip,
  QtyStepper,
  Skeleton,
  ItemRowSkeleton,
  EmptyState,
  ErrorState,
  BottomSheet,
  StickyBar,
  StatusPill,
  NotificationBell,
  useToast,
} from '../../components/ui';
import { Image } from 'expo-image';
import { getProductImage } from '../../utils/productImages';
import type { Item, OrderItem, AddressSnapshot, OrderSlot } from '../../types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BANNER_WIDTH = SCREEN_WIDTH - Spacing.lg * 2;
const GRID_CARD_WIDTH = Math.floor((SCREEN_WIDTH - Spacing.lg * 2 - Spacing.sm) / 2);

const SORT_LABELS: Record<'popular' | 'price_asc' | 'price_desc' | 'offers' | 'recent', string> = {
  popular: 'Popular',
  price_asc: 'Price: Low → High',
  price_desc: 'Price: High → Low',
  offers: 'Deals & Offers',
  recent: 'New Arrivals',
};

const QUICK_SORT_OPTIONS: Array<{
  id: 'popular' | 'price_asc' | 'price_desc' | 'offers' | 'recent';
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { id: 'popular', label: 'Popular', icon: 'flame-outline' },
  { id: 'price_asc', label: 'Price: Low → High', icon: 'trending-up-outline' },
  { id: 'price_desc', label: 'Price: High → Low', icon: 'trending-down-outline' },
  { id: 'offers', label: 'Deals & Offers', icon: 'pricetag-outline' },
  { id: 'recent', label: 'New Arrivals', icon: 'sparkles-outline' },
];

export default function CustomerHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { uid, name, phone } = useSession();

  // Data hooks
  const { items, loading: itemsLoading, error: itemsError, refresh: refreshItems } = useItems();
  const { banners, loading: bannersLoading } = useBanners();
  const { settings, loading: settingsLoading } = useSettings();
  const supportPhone = supportPhoneFrom(settings?.supportPhone);
  const { orders, loading: ordersLoading } = useCustomerOrders(uid);
  const { activePromos } = usePromotionalCalendar();

  // Cart hook
  const { lines, addItem, removeItem, setQty, clearCart } = useCart();
  const totalCartCount = useCartCount();

  // Local UI State
  const [clock, setClock] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'popular' | 'price_asc' | 'price_desc' | 'offers' | 'recent'>('popular');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showSortModal, setShowSortModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('5 min');
  const [orderNotes, setOrderNotes] = useState('');
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  // Banner carousel state
  const [currentBannerIndex, setCurrentBannerIndex] = useState(0);
  const bannerFlatListRef = useRef<FlatList>(null);
  const mainScrollViewRef = useRef<any>(null);
  const scrollY = useRef(new Animated.Value(0)).current;
  const bannerMotion = {};

  // Cart Bottom Sheet Ref
  const cartSheetRef = useRef<RNBottomSheet>(null);

  // Scroll to top when customer home is focused
  useFocusEffect(
    useCallback(() => {
      mainScrollViewRef.current?.scrollToOffset?.({ offset: 0, animated: true });
    }, [])
  );

  // Items dictionary for fast lookup
  const itemsMap = useMemo(() => {
    const map: Record<string, Item> = {};
    for (const item of items) {
      map[item.id] = item;
    }
    return map;
  }, [items]);

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach(i => {
      if (i.category && !i.isDeleted) set.add(i.category);
    });
    return ['All', ...Array.from(set)];
  }, [items]);

  // Map of item ID -> banner match ranking info for active promotional banners
  const itemBannerMatchMap = useMemo(() => {
    return buildItemBannerMatchMap(items, banners);
  }, [items, banners]);

  // Map of item popularity based on historical customer orders
  const itemPopularityMap = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ord of orders) {
      if (ord.items) {
        for (const it of ord.items) {
          counts[it.itemId] = (counts[it.itemId] || 0) + (it.qty || 1);
        }
      }
    }
    return counts;
  }, [orders]);

  // Filtered & sorted items
  const filteredItems = useMemo(() => {
    const list = items.filter(item => {
      if (item.isDeleted) return false;
      const matchesCategory =
        selectedCategory === 'All' || item.category === selectedCategory;
      const matchesSearch =
        item.name.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase().trim());
      return matchesCategory && matchesSearch;
    });

    list.sort((a, b) => {
      // In-stock items always appear before out-of-stock items
      if (a.inStock && !b.inStock) return -1;
      if (!a.inStock && b.inStock) return 1;

      if (sortBy === 'price_asc') {
        return (a.price || 0) - (b.price || 0);
      }

      if (sortBy === 'price_desc') {
        return (b.price || 0) - (a.price || 0);
      }

      if (sortBy === 'offers') {
        const aMatch = itemBannerMatchMap.get(a.id);
        const bMatch = itemBannerMatchMap.get(b.id);
        const aHasMatch = Boolean(aMatch && aMatch.bannerIndex >= 0);
        const bHasMatch = Boolean(bMatch && bMatch.bannerIndex >= 0);

        // Active banner promotional offers ALWAYS come first
        if (aHasMatch && !bHasMatch) return -1;
        if (!aHasMatch && bHasMatch) return 1;

        if (aHasMatch && bHasMatch) {
          // Banner with lower carousel index comes first (Banner 0 items before Banner 1 items)
          if (aMatch!.bannerIndex !== bMatch!.bannerIndex) {
            return aMatch!.bannerIndex - bMatch!.bannerIndex;
          }
          // Within same banner, higher match score comes first (exact item before category item)
          if (bMatch!.score !== aMatch!.score) {
            return bMatch!.score - aMatch!.score;
          }
        }

        return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      }

      if (sortBy === 'recent') {
        const getMillis = (t: any) =>
          t?.toMillis ? t.toMillis() : t ? new Date(t).getTime() : 0;
        const aTime = Math.max(getMillis(a.updatedAt), getMillis(a.createdAt));
        const bTime = Math.max(getMillis(b.updatedAt), getMillis(b.createdAt));
        return bTime - aTime;
      }

      // 'popular' (Most commonly bought)
      const aCount = itemPopularityMap[a.id] || 0;
      const bCount = itemPopularityMap[b.id] || 0;
      if (bCount !== aCount) return bCount - aCount;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    });

    return list;
  }, [items, selectedCategory, searchQuery, sortBy, itemBannerMatchMap, itemPopularityMap]);

  // Dynamic batch slicing for ultra-fast 60 FPS scrolling through large inventories (500+ items)
  const [visibleCount, setVisibleCount] = useState(30);

  useEffect(() => {
    setVisibleCount(30);
  }, [selectedCategory, searchQuery, sortBy]);

  const displayedItems = useMemo(() => {
    return filteredItems.slice(0, visibleCount);
  }, [filteredItems, visibleCount]);

  // Cart totals
  const defaultSettings = useMemo(
    () =>
      settings ?? {
        minOrderValue: 99,
        deliveryFee: 20,
        freeDeliveryAbove: 299,
        openTime: '07:00',
        closeTime: '21:00',
        isStoreOpenOverride: null,
        slots: ['5 min', 'Morning 7–9 AM', 'Evening 5–7 PM'],
        agentFeePerDelivery: 30,
      },
    [settings],
  );

  const availableSlots = useMemo(() => {
    const raw = defaultSettings.slots && defaultSettings.slots.length > 0
      ? defaultSettings.slots
      : ['5 min', 'Morning 7–9 AM', 'Evening 5–7 PM'];
    return raw.map(s => (typeof s === 'string' && s.trim().toUpperCase() === 'ASAP' ? '5 min' : s));
  }, [defaultSettings.slots]);

  useEffect(() => {
    if (selectedSlot.trim().toUpperCase() === 'ASAP') {
      setSelectedSlot('5 min');
    }
  }, [selectedSlot]);

  const cartTotals = useMemo(() => {
    return computeTotals(lines, itemsMap, defaultSettings);
  }, [lines, itemsMap, defaultSettings]);

  // Store open status
  const storeIsOpen = useMemo(() => {
    return isStoreOpen(defaultSettings);
  }, [defaultSettings, clock]);

  const slotAllowed = canUseSlot(defaultSettings, selectedSlot);
  useEffect(() => {
    if (!canUseSlot(defaultSettings, selectedSlot)) {
      const next = availableSlots.find(slot => canUseSlot(defaultSettings, slot));
      if (next) setSelectedSlot(next);
    }
  }, [availableSlots, defaultSettings, selectedSlot, clock]);

  // Active customer order (not delivered and not cancelled)
  const activeOrder = useMemo(() => {
    return orders.find(
      o => o.type !== 'recovery' && o.status !== 'delivered' && o.status !== 'cancelled',
    );
  }, [orders]);

  // Pull to refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refreshItems();
    setRefreshing(false);
  }, [refreshItems]);

  // Handle banner press: take user directly to product and add to cart, or view all banner offers
  const handleBannerPress = (banner: AppBanner) => {
    const target = findBestMatchingItemForBanner(banner, items);

    if (target) {
      // Set category to All and search query so product is front and center
      setSelectedCategory('All');
      setSearchQuery(target.name);

      if (!target.inStock) {
        showToast(`${target.name} is currently out of stock.`, 'info');
        return;
      }

      addItem(target.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(`${target.name} added to cart at the displayed price.`, 'success');
    } else {
      // If broad banner promotion, show all deals & offers
      setSelectedCategory('All');
      setSearchQuery('');
      setSortBy('offers');
      Haptics.selectionAsync();
      showToast('Showing all current deals and offers.', 'info');
    }
  };

  // Open Cart
  const handleOpenCart = () => {
    cartSheetRef.current?.expand();
  };

  // Place Order Action
  const handlePlaceOrder = async () => {
    if (isPlacingOrder) return;
    if (lines.length === 0) {
      showToast('Add items before placing order.', 'error');
      return;
    }
    if (!canUseSlot(defaultSettings, selectedSlot)) {
      showToast(
        'Instant delivery is unavailable. Choose an available scheduled window.',
        'error',
      );
      return;
    }
    if (!cartTotals.meetsMinimum) {
      showToast(
        `Minimum order value is Rs ${defaultSettings.minOrderValue}.`,
        'error',
      );
      return;
    }

    setIsPlacingOrder(true);

    try {
      if (!uid) throw new Error('Not authenticated');

      // Fetch user profile for latest address
      const userProfile = await getUser(uid);
      if (!userProfile) throw new Error('User profile not found');

      const addr = userProfile.address || {
        door: '',
        street: '',
        locality: '',
        city: 'Chennai',
        landmark: '',
        lat: null,
        lng: null,
      };

      if (!addr.street && !addr.locality && !addr.door) {
        Alert.alert(
          'Address Required',
          'Please set your delivery address in your Account tab before placing an order.',
          [
            { text: 'Go to Account', onPress: () => router.push('/(customer)/account') },
            { text: 'Cancel', style: 'cancel' },
          ],
        );
        setIsPlacingOrder(false);
        return;
      }

      const addressSnapshot: AddressSnapshot = {
        door: addr.door || '',
        street: addr.street || '',
        locality: addr.locality || '',
        city: addr.city || 'Chennai',
        landmark: addr.landmark || '',
        lat: addr.lat ?? null,
        lng: addr.lng ?? null,
      };

      // Snapshot order items
      const orderItems: OrderItem[] = [];
      for (const line of lines) {
        const liveItem = itemsMap[line.itemId];
        if (!liveItem || !liveItem.inStock || liveItem.isDeleted) throw new Error('Your cart changed. Remove unavailable items before ordering.');
        if (liveItem && liveItem.inStock && !liveItem.isDeleted) {
          orderItems.push({
            itemId: liveItem.id,
            isWaterCan: liveItem.isWaterCan === true || liveItem.unit.toLowerCase() === 'can',
            name: liveItem.name,
            unit: liveItem.unit,
            price: liveItem.price,
            qty: line.qty,
            lineTotal: liveItem.price * line.qty,
          });
        }
      }

      if (orderItems.length === 0) {
        showToast('The items in your cart are currently out of stock.', 'error');
        setIsPlacingOrder(false);
        return;
      }

      const isImmediate = selectedSlot.toLowerCase().includes('asap') || selectedSlot.toLowerCase().includes('5 min');
      const slot: OrderSlot = {
        type: isImmediate ? 'asap' : 'scheduled',
        label: selectedSlot,
      };

      const newOrderId = await createOrder({
        actor: {
          uid,
          role: 'customer',
          name: name || userProfile.name || 'Customer',
        },
        items: orderItems,
        addressSnapshot,
        customerName: userProfile.name || name || 'Customer',
        customerPhone: userProfile.phone || phone || '',
        subtotal: cartTotals.subtotal,
        deliveryFee: cartTotals.deliveryFee,
        total: cartTotals.total,
        slot,
        notes: orderNotes.trim(),
        source: 'customer',
      });

      // Clear local cart
      clearCart();
      cartSheetRef.current?.close();

      showToast('Order placed successfully!', 'success');

      // Navigate to tracking
      router.push(`/track/${newOrderId}`);
    } catch (err: any) {
      console.error('Order creation error:', err);
      showToast(err.message || 'Please check your connection and try again.', 'error');
    } finally {
      setIsPlacingOrder(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* ─── Curved Top Header ────────────────────────────────────────────── */}
      <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
        <View style={styles.headerTop}>
          <View style={styles.headerLeft}>
            <Text style={styles.greeting} numberOfLines={1}>
              Hello, {name ? name.split(' ')[0] : 'Shopper'}
            </Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => router.push('/(customer)/account')}
              style={styles.addressChip}
              hitSlop={{ top: 8, bottom: 8 }}
            >
              <Ionicons name="location-outline" size={14} color={Colors.onBrandSoft} />
              <Text style={styles.addressText} numberOfLines={1}>
                Delivering to Home • Tap to edit
              </Text>
            </TouchableOpacity>
          </View>

          <NotificationBell />
        </View>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.inkMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search groceries, water cans..."
            placeholderTextColor={Colors.inkMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
            accessibilityLabel="Search products by name or category"
            accessibilityRole="search"
          />
          {searchQuery.length > 0 && Platform.OS !== 'ios' && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={14} accessibilityLabel="Clear search query">
              <Ionicons name="close-circle" size={18} color={Colors.inkMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ─── Scrollable Content ───────────────────────────────────────────── */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Animated.ScrollView
          ref={mainScrollViewRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: totalCartCount > 0 ? 120 : Spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
          stickyHeaderIndices={[1]}
          keyboardShouldPersistTaps="handled"
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            {
              useNativeDriver: false,
              listener: (e: any) => {
                const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
                const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 400;
                if (isCloseToBottom && visibleCount < filteredItems.length) {
                  setVisibleCount(prev => Math.min(prev + 30, filteredItems.length));
                }
              },
            },
          )}
          scrollEventThrottle={64}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[Colors.brand700]}
              tintColor={Colors.brand700}
            />
          }
        >
        {/* Child 0: Announcements, tracker & promotional banners */}
        <View>
          {/* Store Closed Banner */}
          {!storeIsOpen && (
            <View style={styles.closedBanner}>
              <Ionicons name="time-outline" size={22} color={Colors.warningDark} />
              <View style={styles.closedTextWrap}>
                <Text style={styles.closedTitle}>Instant delivery is unavailable</Text>
                <Text style={styles.closedSub}>
                  Choose another delivery window at checkout.
                </Text>
              </View>
            </View>
          )}

          {/* Active Order Tracker Pill */}
          {activeOrder && (
            <TouchableOpacity
              style={styles.activeOrderCard}
              activeOpacity={0.9}
              onPress={() => router.push(`/track/${activeOrder.id}`)}
            >
              <View style={styles.activeOrderLeft}>
                <View style={styles.activeOrderIcon}>
                  <Ionicons name="bicycle-outline" size={22} color={Colors.brand700} />
                </View>
                <View style={styles.activeOrderTextWrap}>
                  <Text style={styles.activeOrderTitle} numberOfLines={1}>
                    Order #{activeOrder.orderNo}
                  </Text>
                  <Text style={styles.activeOrderSub} numberOfLines={1}>Tap to view live tracking</Text>
                </View>
              </View>
              <StatusPill status={activeOrder.status} />
            </TouchableOpacity>
          )}

          {/* Promotional Carousel */}
          {banners.length > 0 && (
            <Animated.View style={[styles.bannerSection, bannerMotion]}>
              <FlatList
                ref={bannerFlatListRef}
                data={banners}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                keyExtractor={item => item.id}
                renderItem={({ item }) => {
                  const hasLink = Boolean(item.linkedItemId || item.linkedItemName);
                  const palette = getBannerPalette(item);
                  return (
                    <TouchableOpacity
                      style={[styles.bannerCardContainer, { width: BANNER_WIDTH }]}
                      activeOpacity={0.85}
                      onPress={() => handleBannerPress(item)}
                      accessibilityLabel={`${item.title}${item.subtitle ? ': ' + item.subtitle : ''}, tap to view offer`}
                      accessibilityRole="button"
                    >
                      <LinearGradient
                        colors={[palette.colors[0], palette.colors[1]]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.bannerGradient}
                      >
                        {/* Soft decorative background shapes */}
                        <View style={styles.bannerDecoCircleLarge} />
                        <View style={styles.bannerDecoCircleSmall} />

                        {/* Banner Inner Content */}
                        <View style={styles.bannerInner}>
                          <View style={styles.bannerContent}>
                            <Text style={styles.bannerTitle} numberOfLines={2}>
                              {item.title}
                            </Text>
                            {item.subtitle ? (
                              <Text style={styles.bannerSub} numberOfLines={2}>
                                {item.subtitle}
                              </Text>
                            ) : null}
                            <View style={styles.bannerTapPrompt}>
                              <Ionicons name="flash" size={12} color={Colors.white} />
                              <Text style={styles.bannerTapText} numberOfLines={1}>
                                {item.linkedItemName
                                  ? `Special Offer on ${item.linkedItemName} • Tap to view & add`
                                  : 'Special Offer • Tap to view deal'}
                              </Text>
                              <Ionicons name="arrow-forward" size={12} color={Colors.white} />
                            </View>
                          </View>

                          {/* Decorative Round Badge (Custom Image or Category Emoji) */}
                          <View style={styles.bannerEmojiBadge}>
                            {item.imageUrl ? (
                              <Image
                                source={{ uri: item.imageUrl }}
                                style={[
                                  styles.bannerBadgeImg,
                                  {
                                    transform: [
                                      { rotate: `${item.imageRotation || 0}deg` },
                                      { scale: item.imageScale || 1 },
                                      { translateX: (item.imageOffsetX ? (Math.abs(item.imageOffsetX) > 1 ? item.imageOffsetX / 200 : item.imageOffsetX) : 0) * 58 },
                                      { translateY: (item.imageOffsetY ? (Math.abs(item.imageOffsetY) > 1 ? item.imageOffsetY / 200 : item.imageOffsetY) : 0) * 58 },
                                    ],
                                  },
                                ]}
                                contentFit="cover"
                              />
                            ) : (
                              <Ionicons name={palette.icon as any} size={30} color={Colors.white} />
                            )}
                          </View>
                        </View>
                      </LinearGradient>
                    </TouchableOpacity>
                  );
                }}
                onScroll={e => {
                  const index = Math.round(
                    e.nativeEvent.contentOffset.x / BANNER_WIDTH,
                  );
                  setCurrentBannerIndex(index);
                }}
              />
              {banners.length > 1 && (
                <View style={styles.bannerDots}>
                  {banners.map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        currentBannerIndex === i && styles.dotActive,
                      ]}
                    />
                  ))}
                </View>
              )}
            </Animated.View>
          )}

          {/* Active Promotions Section */}
          {activePromos && activePromos.length > 0 && (
            <View style={styles.promotionsSection}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {activePromos.map(promo => (
                  <TouchableOpacity
                    key={promo.id}
                    style={styles.promoCard}
                    activeOpacity={0.8}
                    accessible={true}
                    accessibilityLabel={`${formatPromotionText(promo)}, ${promo.daysLeft} days left`}
                  >
                    <View style={styles.promoHeader}>
                      <Text style={styles.promoEmoji}>{getPromotionEmoji(promo.promoType)}</Text>
                      <Text style={styles.promoTitle} numberOfLines={1}>{formatPromotionText(promo)}</Text>
                    </View>
                    <Text style={styles.promoDesc} numberOfLines={1}>{promo.description}</Text>
                    <View style={styles.promoFooter}>
                      <View style={styles.promoProgress}>
                        <View style={[styles.promoProgressBar, { width: `${promo.progressPercent}%` }]} />
                      </View>
                      <Text style={styles.promoDaysLeft}>{promo.daysLeft}d left</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Child 1: Sticky Category & Quick Filter Bar */}
        <View style={styles.stickyFilterContainer}>
          {/* Category Pills */}
          <View style={styles.categoriesSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryPillsList}
            >
              {categories.map(cat => (
                <Chip
                  key={cat}
                  label={cat}
                  selected={selectedCategory === cat}
                  onPress={() => setSelectedCategory(cat)}
                />
              ))}
            </ScrollView>
          </View>

          {/* Quick Sort & Filter Chips Bar */}
          <View style={styles.sortChipsSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.sortChipsList}
            >
              <TouchableOpacity
                style={styles.sortFilterBtn}
                hitSlop={{ top: 4, bottom: 4 }}
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowSortModal(true);
                }}
                activeOpacity={0.7}
                accessibilityLabel="Open filters and sort options"
                accessibilityRole="button"
              >
                <Ionicons name="options-outline" size={14} color={Colors.ink} />
                <Text style={styles.sortFilterBtnText}>All Filters</Text>
              </TouchableOpacity>

              {QUICK_SORT_OPTIONS.map(opt => {
                const isActive = sortBy === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[
                      styles.sortQuickChip,
                      isActive && styles.sortQuickChipActive,
                    ]}
                    hitSlop={{ top: 4, bottom: 4 }}
                    onPress={() => {
                      Haptics.selectionAsync();
                      if (opt.id === 'offers') {
                        setSelectedCategory('All');
                        setSearchQuery('');
                      }
                      setSortBy(opt.id);
                    }}
                    activeOpacity={0.7}
                    accessibilityLabel={`Sort by ${opt.label}${isActive ? ', currently selected' : ''}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isActive }}
                  >
                    <Ionicons name={opt.icon} size={14} color={isActive ? Colors.white : Colors.inkSoft} />
                    <Text
                      style={[
                        styles.sortQuickChipText,
                        isActive && styles.sortQuickChipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {isActive && (
                      <Ionicons
                        name="checkmark-circle"
                        size={14}
                        color={Colors.white}
                        style={styles.sortQuickChipCheck}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>

        {/* Compact WhatsApp & Call Quick Ordering Ribbon */}
        <View style={styles.waSection}>
          <View style={styles.waHeaderRow}>
            <View style={styles.waTextContainer}>
              <View style={styles.waTitleRow}>
                <View style={styles.waBadge}>
                  <Text style={styles.waBadgeText}>QUICK ORDER</Text>
                </View>
              </View>
            </View>
            <View style={styles.waButtons}>
              <TouchableOpacity
                style={[styles.waBtn, { backgroundColor: Colors.whatsapp }]}
                onPress={() =>
                  Linking.openURL(
                    `whatsapp://send?phone=91${supportPhone}&text=Hi%20Anandhi%20Stores,%20I%20would%20like%20to%20place%20an%20order.`,
                  ).catch(() =>
                    Alert.alert('Error', 'WhatsApp is not installed on this device'),
                  )
                }
                activeOpacity={0.8}
              >
                <Ionicons name="logo-whatsapp" size={16} color={Colors.white} />
                <Text style={styles.waBtnTxt}>WhatsApp</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.waBtn, { backgroundColor: Colors.brand700 }]}
                onPress={() =>
                  Linking.openURL(`tel:${supportPhone}`).catch(() =>
                    Alert.alert('Error', 'Calling not supported'),
                  )
                }
                activeOpacity={0.8}
              >
                <Ionicons name="call" size={14} color={Colors.white} />
                <Text style={styles.waBtnTxt}>Call</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Product Catalogue Header */}
        <View style={styles.catalogueHeader}>
          <View style={styles.catalogueHeaderLeft}>
            <View style={styles.catalogueTitleRow}>
              <Text style={styles.catalogueTitle} numberOfLines={1}>
                {selectedCategory === 'All'
                  ? sortBy === 'offers'
                    ? 'Deals & Offers'
                    : 'All Products'
                  : selectedCategory}
              </Text>
              {sortBy === 'offers' && (
                <View style={styles.dealsActivePill}>
                  <Ionicons name="flash" size={11} color={Colors.warningDark} />
                  <Text style={styles.dealsActivePillText}>Banner Offers First</Text>
                </View>
              )}
            </View>
            <Text style={styles.itemCountBadge}>
              {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'} available
            </Text>
          </View>

          <View style={styles.catalogueHeaderRight}>
            <TouchableOpacity
              style={styles.viewToggleBtn}
              onPress={() => {
                Haptics.selectionAsync();
                setViewMode(prev => (prev === 'grid' ? 'list' : 'grid'));
              }}
              activeOpacity={0.7}
              accessibilityLabel={`Switch to ${viewMode === 'grid' ? 'list' : 'grid'} view`}
              accessibilityRole="button"
            >
              <Ionicons
                name={viewMode === 'grid' ? 'list' : 'grid'}
                size={16}
                color={Colors.ink}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sortByBtn}
              onPress={() => {
                Haptics.selectionAsync();
                setShowSortModal(true);
              }}
              activeOpacity={0.7}
              accessibilityLabel={`Currently sorting by ${SORT_LABELS[sortBy] || 'Popular'}, tap to change`}
              accessibilityRole="button"
            >
              <Ionicons name="swap-vertical" size={14} color={Colors.brand700} />
              <Text style={styles.sortByBtnText} numberOfLines={1}>
                {SORT_LABELS[sortBy] || 'Sort'}
              </Text>
              <Ionicons name="chevron-down" size={13} color={Colors.inkSoft} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Loading State */}
        {itemsLoading && (
          <View style={styles.skeletonsContainer}>
            <ItemRowSkeleton />
            <ItemRowSkeleton />
            <ItemRowSkeleton />
          </View>
        )}

        {/* Error State */}
        {itemsError && !itemsLoading && (
          <ErrorState
            message={itemsError.message}
            onRetry={refreshItems}
          />
        )}

        {/* Empty State */}
        {!itemsLoading && !itemsError && filteredItems.length === 0 && (
          <EmptyState
            title="No items found"
            subtitle={
              searchQuery
                ? `No items matching "${searchQuery}". Try a different keyword.`
                : 'No items currently in this category.'
            }
            actionLabel="Reset Filters"
            onAction={() => {
              setSearchQuery('');
              setSelectedCategory('All');
            }}
          />
        )}

        {/* Items List (2-column Grid or 1-column List) */}
        {!itemsLoading && !itemsError && filteredItems.length > 0 && (
          <View>
            {viewMode === 'grid' ? (
              <View style={styles.itemsGridTwoCol}>
                {displayedItems.map(item => {
                  const inStock = item.inStock;
                  const cartLine = lines.find(l => l.itemId === item.id);
                  const qty = cartLine ? cartLine.qty : 0;
                  const isCan =
                    item.name.toLowerCase().includes('can') ||
                    item.category.toLowerCase().includes('water');
                  const isOffer = itemBannerMatchMap.has(item.id);
                  const isPopular = (itemPopularityMap[item.id] || 0) >= 2;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.gridCard,
                        qty > 0 && styles.gridCardInCart,
                        !inStock && styles.productCardOutOfStock,
                      ]}
                    >
                      {/* In-Cart Pill */}
                      {qty > 0 && (
                        <View style={styles.gridInCartIndicator}>
                          <Ionicons name="cart" size={12} color={Colors.brand700} />
                          <Text style={styles.gridInCartIndicatorText}>
                            {qty} in cart
                          </Text>
                        </View>
                      )}

                      {/* Product Thumbnail with Badges */}
                      <View style={styles.gridImgWrapper}>
                        <Image
                          source={{ uri: getProductImage(item) }}
                          style={styles.gridImg}
                          contentFit="cover"
                          transition={200}
                        />
                        {!inStock ? (
                          <View style={styles.imgBadgeSoldOut}>
                            <Text style={styles.imgBadgeSoldOutText}>SOLD OUT</Text>
                          </View>
                        ) : isOffer ? (
                          <View style={styles.imgBadgeOffer}>
                            <Ionicons name="flame" size={11} color={Colors.white} />
                            <Text style={styles.imgBadgeText}>DEAL</Text>
                          </View>
                        ) : isCan ? (
                          <View style={styles.imgBadgeCan}>
                            <Ionicons name="water" size={11} color={Colors.white} />
                            <Text style={styles.imgBadgeText}>20L</Text>
                          </View>
                        ) : isPopular ? (
                          <View style={styles.imgBadgePopular}>
                            <Ionicons name="star" size={11} color={Colors.ink} />
                            <Text style={[styles.imgBadgeText, styles.imgBadgeTextDark]}>TOP</Text>
                          </View>
                        ) : null}
                      </View>

                      {/* Product Details */}
                      <View style={styles.gridInfo}>
                        <Text style={styles.categoryBadge} numberOfLines={1}>
                          {item.category.toUpperCase()}
                        </Text>

                        <Text style={styles.gridProductName} numberOfLines={2}>
                          {item.name}
                        </Text>

                        <View style={styles.unitBadge}>
                          <Text style={styles.unitBadgeText}>{item.unit}</Text>
                        </View>
                      </View>

                      {/* Price & Stepper Row */}
                      <View style={styles.gridBottomRow}>
                        <View style={styles.gridPriceWrap}>
                          <Text style={styles.gridPrice} numberOfLines={1} adjustsFontSizeToFit>₹{item.price}</Text>
                        </View>

                        <View style={styles.gridActionWrap}>
                          {!inStock ? (
                            <View style={styles.gridOutOfStockBadge}>
                              <Text style={styles.outOfStockText}>Unavailable</Text>
                            </View>
                          ) : (
                            <QtyStepper
                              qty={qty}
                              onAdd={() => addItem(item.id)}
                              onIncrement={() => addItem(item.id)}
                              onDecrement={() => removeItem(item.id)}
                              max={20}
                            />
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View style={styles.itemsGrid}>
                {displayedItems.map(item => {
                  const inStock = item.inStock;
                  const cartLine = lines.find(l => l.itemId === item.id);
                  const qty = cartLine ? cartLine.qty : 0;
                  const isCan =
                    item.name.toLowerCase().includes('can') ||
                    item.category.toLowerCase().includes('water');
                  const isOffer = itemBannerMatchMap.has(item.id);
                  const isPopular = (itemPopularityMap[item.id] || 0) >= 2;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.productCard,
                        qty > 0 && styles.productCardInCart,
                        !inStock && styles.productCardOutOfStock,
                      ]}
                    >
                      {/* In-Cart Top Ribbon */}
                      {qty > 0 && (
                        <View style={styles.inCartIndicator}>
                          <Ionicons name="cart" size={14} color={Colors.brand700} />
                          <Text style={styles.inCartIndicatorText} numberOfLines={1}>
                            {qty} in cart • Subtotal ₹{item.price * qty}
                          </Text>
                        </View>
                      )}

                      <View style={styles.productMainRow}>
                        {/* Left: Product Thumbnail with floating tag badges */}
                        <View style={styles.productImgWrapper}>
                          <Image
                            source={{ uri: getProductImage(item) }}
                            style={styles.productImg}
                            contentFit="cover"
                            transition={200}
                          />
                          {!inStock ? (
                            <View style={styles.imgBadgeSoldOut}>
                              <Text style={styles.imgBadgeSoldOutText}>SOLD OUT</Text>
                            </View>
                          ) : isOffer ? (
                            <View style={styles.imgBadgeOffer}>
                              <Ionicons name="flame" size={11} color={Colors.white} />
                              <Text style={styles.imgBadgeText}>DEAL</Text>
                            </View>
                          ) : isCan ? (
                            <View style={styles.imgBadgeCan}>
                              <Ionicons name="water" size={11} color={Colors.white} />
                              <Text style={styles.imgBadgeText}>20L</Text>
                            </View>
                          ) : isPopular ? (
                            <View style={styles.imgBadgePopular}>
                              <Ionicons name="star" size={11} color={Colors.ink} />
                              <Text style={[styles.imgBadgeText, styles.imgBadgeTextDark]}>TOP</Text>
                            </View>
                          ) : null}
                        </View>

                        {/* Middle: Details */}
                        <View style={styles.productInfo}>
                          <View style={styles.productMetaRow}>
                            <Text style={styles.categoryBadge} numberOfLines={1}>
                              {item.category.toUpperCase()}
                            </Text>
                            {inStock && (
                              <View style={styles.deliverySpeedTag}>
                                <Ionicons name="checkmark-circle" size={12} color={Colors.success} />
                                <Text style={styles.deliverySpeedTagText}>In Stock</Text>
                              </View>
                            )}
                          </View>

                          <Text style={styles.productName} numberOfLines={2}>
                            {item.name}
                          </Text>

                          <View style={styles.unitBadge}>
                            <Text style={styles.unitBadgeText}>{item.unit}</Text>
                          </View>
                        </View>
                      </View>

                      {/* Bottom: Price and Stepper */}
                      <View style={styles.productBottomRow}>
                        <View style={styles.productPriceWrap}>
                          <Text style={styles.productPrice}>₹{item.price}</Text>
                          <Text style={styles.productPriceSub} numberOfLines={1}>
                            {item.unit ? ` per ${item.unit}` : ''}
                          </Text>
                        </View>

                        <View style={styles.productActionWrap}>
                          {!inStock ? (
                            <View style={styles.outOfStockBadge}>
                              <Text style={styles.outOfStockText}>Unavailable</Text>
                            </View>
                          ) : (
                            <QtyStepper
                              qty={qty}
                              onAdd={() => addItem(item.id)}
                              onIncrement={() => addItem(item.id)}
                              onDecrement={() => removeItem(item.id)}
                              max={20}
                            />
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Load More Indicator for large catalogs */}
            {visibleCount < filteredItems.length && (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                onPress={() => {
                  Haptics.selectionAsync();
                  setVisibleCount(prev => Math.min(prev + 40, filteredItems.length));
                }}
                activeOpacity={0.8}
              >
                <ActivityIndicator size="small" color={Colors.brand700} />
                <Text style={styles.loadMoreText}>
                  Loaded {displayedItems.length} of {filteredItems.length} products • Tap to show more
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        </Animated.ScrollView>
      </KeyboardAvoidingView>

      {/* ─── Sticky Cart Bar ──────────────────────────────────────────────── */}
      <StickyBar
        itemCount={totalCartCount}
        total={cartTotals.total}
        onPress={handleOpenCart}
      />

      {/* ─── Cart Bottom Sheet ────────────────────────────────────────────── */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <BottomSheet
          ref={cartSheetRef}
          title="Your Cart"
          snapPoints={['60%', '90%']}
        >
          <View style={styles.sheetContent}>
          {lines.length === 0 ? (
            <EmptyState
              title="Your cart is empty"
              subtitle="Add grocery items or water cans to start your order."
              actionLabel="Browse Catalogue"
              onAction={() => cartSheetRef.current?.close()}
            />
          ) : (
            <View>
              {/* Free Delivery Progress */}
              {cartTotals.amountToFreeDelivery > 0 ? (
                <View style={styles.freeDeliveryBanner}>
                  <Text style={styles.freeDeliveryText}>
                    Add ₹{cartTotals.amountToFreeDelivery} more for FREE delivery!
                  </Text>
                  <View style={styles.progressBar}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.min(
                            100,
                            (cartTotals.subtotal / defaultSettings.freeDeliveryAbove) *
                              100,
                          )}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.freeDeliveryUnlocked}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.success} />
                  <Text style={styles.freeDeliveryUnlockedText}>
                    Free delivery unlocked!
                  </Text>
                </View>
              )}

              {/* Line Items */}
              <View style={styles.cartItemsList}>
                {lines.map(line => {
                  const item = itemsMap[line.itemId];
                  if (!item) return null;

                  return (
                    <View key={line.itemId} style={styles.cartRow}>
                      <Image
                        source={{ uri: getProductImage(item) }}
                        style={styles.cartItemThumb}
                        contentFit="cover"
                        transition={150}
                      />
                      <View style={styles.cartRowLeft}>
                        <Text style={styles.cartRowName} numberOfLines={2}>{item.name}</Text>
                        <Text style={styles.cartRowUnit}>
                          {item.unit} • ₹{item.price}
                        </Text>
                      </View>

                      <View style={styles.cartRowRight}>
                        <QtyStepper
                          qty={line.qty}
                          onAdd={() => addItem(line.itemId)}
                          onIncrement={() => addItem(line.itemId)}
                          onDecrement={() => removeItem(line.itemId)}
                        />
                        <Text style={styles.cartRowTotal}>
                          ₹{item.price * line.qty}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* Product Recommendations */}
              {lines.length > 0 && (
                <CartRecommendationsWidget
                  cartLines={lines}
                  itemsMap={itemsMap}
                  onAddItem={addItem}
                />
              )}

              {/* Delivery Slot Selection */}
              <View style={styles.sheetSection}>
                <Text style={styles.sheetSectionTitle}>Delivery Slot</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {availableSlots.map(slot => (
                    <TouchableOpacity
                      key={slot}
                      style={[
                        styles.slotChip,
                        selectedSlot === slot && styles.slotChipActive,
                        !canUseSlot(defaultSettings, slot) && styles.slotChipDisabled,
                      ]}
                      disabled={!canUseSlot(defaultSettings, slot)}
                      onPress={() => setSelectedSlot(slot)}
                    >
                      <Text
                        style={[
                          styles.slotChipText,
                          selectedSlot === slot && styles.slotChipTextActive,
                        ]}
                      >
                        {slot}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Order Notes */}
              <View style={styles.sheetSection}>
                <Text style={styles.sheetSectionTitle}>Delivery Notes (Optional)</Text>
                <TextInput
                  style={styles.notesInput}
                  placeholder="e.g. Leave at door, call before arrival"
                  placeholderTextColor={Colors.inkSoft}
                  value={orderNotes}
                  onChangeText={setOrderNotes}
                  maxLength={150}
                />
              </View>

              {/* Bill Details */}
              <View style={styles.billCard}>
                <Text style={styles.billTitle}>Bill Summary</Text>

                <View style={styles.billRow}>
                  <Text style={styles.billLabel}>Item Subtotal</Text>
                  <Text style={styles.billValue}>₹{cartTotals.subtotal}</Text>
                </View>

                <View style={styles.billRow}>
                  <Text style={styles.billLabel}>Delivery Fee</Text>
                  <Text style={styles.billValue}>
                    {cartTotals.deliveryFee === 0 ? (
                      <Text style={styles.billFree}>FREE</Text>
                    ) : (
                      `₹${cartTotals.deliveryFee}`
                    )}
                  </Text>
                </View>

                <View style={styles.billDivider} />

                <View style={styles.billRowTotal}>
                  <Text style={styles.billTotalLabel} numberOfLines={1}>To Pay (Cash on Delivery)</Text>
                  <Text style={styles.billTotalValue}>₹{cartTotals.total}</Text>
                </View>
              </View>

              {/* Minimum Order Warning */}
              {!cartTotals.meetsMinimum && (
                <View style={styles.minOrderWarning}>
                  <Ionicons name="alert-circle-outline" size={18} color={Colors.warningDark} />
                  <Text style={styles.minOrderWarningText}>
                    Minimum order amount is ₹{defaultSettings.minOrderValue}. Add
                    more items to place order.
                  </Text>
                </View>
              )}

              {/* Checkout Button */}
              {/* Visible Loading Spinner during order placement */}
              {isPlacingOrder && (
                <View style={styles.placingOrderOverlay}>
                  <ActivityIndicator size="large" color={Colors.brand700} />
                  <Text style={styles.placingOrderText}>Processing your order...</Text>
                </View>
              )}
              <View style={styles.checkoutBtnWrap}>
                <Button
                  label={isPlacingOrder ? 'Placing Order...' : 'Place Order (COD)'}
                  variant="primary"
                  loading={isPlacingOrder}
                  disabled={
                    isPlacingOrder ||
                    !cartTotals.meetsMinimum ||
                    !slotAllowed ||
                    lines.some(l => !itemsMap[l.itemId]?.inStock) ||
                    lines.length === 0
                  }
                  onPress={handlePlaceOrder}
                  accessibilityLabel={`Place order, minimum ₹${defaultSettings.minOrderValue} required`}
                />
              </View>
            </View>
          )}
          </View>
        </BottomSheet>
      </KeyboardAvoidingView>

      {/* Sort Options Modal */}
      <Modal
        visible={showSortModal}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setShowSortModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowSortModal(false)}
        >
          <View style={styles.sortModalSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.sortModalHeader}>
              <Text style={styles.sortModalTitle}>Sort Products By</Text>
              <TouchableOpacity
                onPress={() => setShowSortModal(false)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="close" size={22} color={Colors.inkSoft} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.sortOptionRow, sortBy === 'popular' && styles.sortOptionRowActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setSortBy('popular');
                setShowSortModal(false);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.sortOptionLeft}>
                <View style={styles.sortOptionIcon}>
                  <Ionicons name="flame-outline" size={20} color={Colors.brand700} />
                </View>
                <View style={styles.sortOptionTextWrap}>
                  <Text style={[styles.sortOptionTitle, sortBy === 'popular' && styles.sortOptionTitleActive]}>
                    Most Commonly Bought
                  </Text>
                  <Text style={styles.sortOptionSub}>Popular items based on customer purchases</Text>
                </View>
              </View>
              {sortBy === 'popular' && (
                <Ionicons name="checkmark-circle" size={22} color={Colors.brand700} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sortOptionRow, sortBy === 'price_asc' && styles.sortOptionRowActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setSortBy('price_asc');
                setShowSortModal(false);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.sortOptionLeft}>
                <View style={styles.sortOptionIcon}>
                  <Ionicons name="trending-up-outline" size={20} color={Colors.brand700} />
                </View>
                <View style={styles.sortOptionTextWrap}>
                  <Text style={[styles.sortOptionTitle, sortBy === 'price_asc' && styles.sortOptionTitleActive]}>
                    Price: Low to High
                  </Text>
                  <Text style={styles.sortOptionSub}>Affordable & everyday grocery essentials first</Text>
                </View>
              </View>
              {sortBy === 'price_asc' && (
                <Ionicons name="checkmark-circle" size={22} color={Colors.brand700} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sortOptionRow, sortBy === 'price_desc' && styles.sortOptionRowActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setSortBy('price_desc');
                setShowSortModal(false);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.sortOptionLeft}>
                <View style={styles.sortOptionIcon}>
                  <Ionicons name="trending-down-outline" size={20} color={Colors.brand700} />
                </View>
                <View style={styles.sortOptionTextWrap}>
                  <Text style={[styles.sortOptionTitle, sortBy === 'price_desc' && styles.sortOptionTitleActive]}>
                    Price: High to Low
                  </Text>
                  <Text style={styles.sortOptionSub}>Premium cans, family packs & large combos first</Text>
                </View>
              </View>
              {sortBy === 'price_desc' && (
                <Ionicons name="checkmark-circle" size={22} color={Colors.brand700} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sortOptionRow, sortBy === 'offers' && styles.sortOptionRowActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setSelectedCategory('All');
                setSearchQuery('');
                setSortBy('offers');
                setShowSortModal(false);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.sortOptionLeft}>
                <View style={styles.sortOptionIcon}>
                  <Ionicons name="pricetag-outline" size={20} color={Colors.brand700} />
                </View>
                <View style={styles.sortOptionTextWrap}>
                  <Text style={[styles.sortOptionTitle, sortBy === 'offers' && styles.sortOptionTitleActive]}>
                    Offers & Deals
                  </Text>
                  <Text style={styles.sortOptionSub}>Promotional discounts & featured specials</Text>
                </View>
              </View>
              {sortBy === 'offers' && (
                <Ionicons name="checkmark-circle" size={22} color={Colors.brand700} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sortOptionRow, sortBy === 'recent' && styles.sortOptionRowActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setSortBy('recent');
                setShowSortModal(false);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.sortOptionLeft}>
                <View style={styles.sortOptionIcon}>
                  <Ionicons name="sparkles-outline" size={20} color={Colors.brand700} />
                </View>
                <View style={styles.sortOptionTextWrap}>
                  <Text style={[styles.sortOptionTitle, sortBy === 'recent' && styles.sortOptionTitleActive]}>
                    Recently Added / Updated
                  </Text>
                  <Text style={styles.sortOptionSub}>New arrivals & freshly restocked products</Text>
                </View>
              </View>
              {sortBy === 'recent' && (
                <Ionicons name="checkmark-circle" size={22} color={Colors.brand700} />
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

// ─── Cart Recommendations Widget ──────────────────────────────────────
interface CartRecommendationsWidgetProps {
  cartLines: any[];
  itemsMap: Record<string, Item>;
  onAddItem: (itemId: string) => void;
}

function CartRecommendationsWidget({
  cartLines,
  itemsMap,
  onAddItem,
}: CartRecommendationsWidgetProps) {
  const allRecommendations = useMemo(() => {
    const recs = new Map<string, { itemId: string; itemName: string; confidence: number }>();

    for (const line of cartLines) {
      const item = itemsMap[line.itemId];
      if (!item || !hasRecommendations(item.id)) continue;

      const recommended = getRecommendedProducts(item.id);
      for (const rec of recommended) {
        const cartedIds = new Set(cartLines.map(l => l.itemId));
        if (!cartedIds.has(rec.itemId)) {
          const existing = recs.get(rec.itemId);
          recs.set(rec.itemId, {
            itemId: rec.itemId,
            itemName: rec.productName,
            confidence: (existing?.confidence ?? 0) + 1,
          });
        }
      }
    }

    return Array.from(recs.values())
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 4);
  }, [cartLines, itemsMap]);

  if (allRecommendations.length === 0) return null;

  return (
    <View
      style={styles.recommendationCard}
      accessible={true}
      accessibilityRole="summary"
      accessibilityLabel={`${allRecommendations.length} recommended products`}
    >
      <View style={styles.recHeader}>
        <Ionicons name="bulb-outline" size={20} color={Colors.brand700} />
        <Text style={styles.recTitle}>💡 Complete your order</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.recScroll}
        contentContainerStyle={styles.recContent}
      >
        {allRecommendations.map(rec => (
          <View
            key={rec.itemId}
            style={styles.recItem}
            accessible={true}
            accessibilityRole="summary"
            accessibilityLabel={`${rec.itemName}, tap to add to cart`}
          >
            <Text style={styles.recItemName} numberOfLines={2}>
              {rec.itemName}
            </Text>
            <TouchableOpacity
              style={styles.recAddBtn}
              onPress={() => onAddItem(rec.itemId)}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`Add ${rec.itemName} to cart`}
            >
              <Ionicons name="add" size={18} color={Colors.white} />
              <Text style={styles.recAddBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  header: {
    backgroundColor: Colors.brand900,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
    borderBottomLeftRadius: Radius.card,
    borderBottomRightRadius: Radius.card,
    ...Shadow.card,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
  },
  greeting: {
    fontSize: FontSize.md,
    lineHeight: 22,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  addressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: Spacing.xs,
    marginTop: Spacing.xxs,
  },
  addressText: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.onBrandSoft,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    height: 48,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  searchIcon: {
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontFamily: Fonts.regular,
    fontSize: FontSize.md,
    color: Colors.ink,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
  },
  closedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warningLine,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    gap: Spacing.md,
  },
  closedTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  closedTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.warningDark,
  },
  closedSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.warningDark,
    marginTop: Spacing.xxs,
  },
  activeOrderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    minHeight: 64,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.brandLine,
    ...Shadow.card,
  },
  activeOrderLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  activeOrderIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeOrderTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  activeOrderTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  activeOrderSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
    marginTop: Spacing.xxs,
  },
  bannerSection: {
    marginBottom: Spacing.lg,
  },
  bannerCardContainer: {
    marginRight: Spacing.md,
    borderRadius: Radius.card,
    ...Shadow.card,
  },
  bannerGradient: {
    borderRadius: Radius.card,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    minHeight: 118,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.white + '29',
  },
  bannerDecoCircleLarge: {
    position: 'absolute',
    top: -20,
    right: -20,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.white + '1F',
  },
  bannerDecoCircleSmall: {
    position: 'absolute',
    bottom: -25,
    right: 85,
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.white + '14',
  },
  bannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
    gap: Spacing.md,
  },
  bannerContent: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  bannerEmojiBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.white + '38',
    borderWidth: 1.5,
    borderColor: Colors.white + '66',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
    overflow: 'hidden',
  },
  bannerBadgeImg: {
    width: '100%',
    height: '100%',
    borderRadius: 26,
  },
  bannerTitle: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.bold,
    color: Colors.white,
    marginBottom: Spacing.xxs,
    textShadowColor: Colors.black + '26',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  bannerSub: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.white + 'F2',
    lineHeight: 20,
  },
  bannerTapPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: Colors.white + '40',
    borderWidth: 1,
    borderColor: Colors.white + '59',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  bannerTapText: {
    flexShrink: 1,
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.white,
  },
  bannerDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: Spacing.sm,
    gap: Spacing.xs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.lineStrong,
  },
  dotActive: {
    backgroundColor: Colors.brand700,
    width: 18,
  },
  stickyFilterContainer: {
    backgroundColor: Colors.bg,
    marginHorizontal: -Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    zIndex: 10,
    elevation: 3,
    shadowColor: Colors.brand900,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    marginBottom: Spacing.md,
  },
  categoriesSection: {
    marginBottom: Spacing.sm,
  },
  categoryPillsList: {
    gap: Spacing.sm,
  },
  sortChipsSection: {
    marginBottom: Spacing.xxs,
  },
  sortChipsList: {
    gap: Spacing.sm,
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  sortFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.lineStrong,
    borderRadius: Radius.chip,
    paddingHorizontal: Spacing.md,
    gap: Spacing.xs,
  },
  sortFilterBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  sortQuickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.chip,
    paddingHorizontal: Spacing.md,
    gap: Spacing.xs,
  },
  sortQuickChipActive: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  sortQuickChipCheck: {
    marginLeft: Spacing.xxs,
  },
  sortQuickChipText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  sortQuickChipTextActive: {
    color: Colors.white,
  },
  waSection: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  waHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  waTextContainer: {
    flex: 1,
    minWidth: 0,
  },
  waTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginBottom: Spacing.xxs,
  },
  waBadge: {
    backgroundColor: Colors.brandSoft,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
  },
  waBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
    letterSpacing: 0.5,
  },
  waTitle: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  waSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    lineHeight: 16,
  },
  waButtons: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  waBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    gap: Spacing.xs,
  },
  waBtnTxt: {
    color: Colors.white,
    fontFamily: Fonts.bold,
    fontSize: FontSize.xs,
  },
  catalogueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  catalogueHeaderLeft: {
    flex: 1,
    minWidth: 0,
  },
  catalogueTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexWrap: 'wrap',
  },
  dealsActivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.warningSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.warningLine,
  },
  dealsActivePillText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.warningDark,
  },
  catalogueTitle: {
    flexShrink: 1,
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  itemCountBadge: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  catalogueHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  viewToggleBtn: {
    width: TouchTarget,
    height: TouchTarget,
    borderRadius: Radius.button,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sortByBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget,
    maxWidth: 180,
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Colors.line,
    gap: Spacing.xs,
  },
  sortByBtnText: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  sortModalSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    padding: Spacing.xl,
    paddingBottom: Platform.OS === 'ios' ? 36 : Spacing.xl,
    ...Shadow.elevated,
  },
  sortModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  sortModalTitle: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  sortOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    minHeight: 64,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  sortOptionRowActive: {
    backgroundColor: Colors.brandSoft,
    borderColor: Colors.brand500,
  },
  sortOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
    minWidth: 0,
  },
  sortOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortOptionTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  sortOptionTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  sortOptionTitleActive: {
    color: Colors.brand700,
  },
  sortOptionSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  skeletonsContainer: {
    gap: Spacing.md,
  },
  itemsGrid: {
    gap: Spacing.md,
  },
  itemsGridTwoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.md,
  },
  gridCard: {
    width: GRID_CARD_WIDTH,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.line,
    justifyContent: 'space-between',
    ...Shadow.card,
  },
  gridCardInCart: {
    borderColor: Colors.brand500,
    borderWidth: 1.5,
  },
  gridInCartIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brandSoft,
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
    marginBottom: Spacing.xs,
    gap: Spacing.xs,
  },
  gridInCartIndicatorText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  gridImgWrapper: {
    position: 'relative',
    width: '100%',
    height: 114,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface2,
    borderWidth: 1,
    borderColor: Colors.line,
    overflow: 'hidden',
    marginBottom: Spacing.xs,
  },
  gridImg: {
    width: '100%',
    height: '100%',
  },
  gridInfo: {
    flex: 1,
    marginBottom: Spacing.xs,
  },
  gridProductName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    lineHeight: 18,
    marginTop: Spacing.xxs,
    marginBottom: Spacing.xs,
    minHeight: 36,
  },
  gridBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  gridPriceWrap: {
    flex: 1,
    minWidth: 0,
  },
  gridPrice: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  gridActionWrap: {
    alignItems: 'flex-end',
  },
  gridOutOfStockBadge: {
    backgroundColor: Colors.dangerSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
  },
  productCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  productCardInCart: {
    borderColor: Colors.brand500,
    borderWidth: 1.5,
  },
  productCardOutOfStock: {
    opacity: 0.6,
  },
  inCartIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brandSoft,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.sm,
    marginBottom: Spacing.sm,
    gap: Spacing.xs,
  },
  inCartIndicatorText: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  productMainRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  productImgWrapper: {
    position: 'relative',
    width: 82,
    height: 82,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface2,
    borderWidth: 1,
    borderColor: Colors.line,
    overflow: 'hidden',
  },
  productImg: {
    width: '100%',
    height: '100%',
  },
  imgBadgeOffer: {
    position: 'absolute',
    top: Spacing.xs,
    left: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.danger,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
  },
  imgBadgeCan: {
    position: 'absolute',
    top: Spacing.xs,
    left: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.info,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
  },
  imgBadgePopular: {
    position: 'absolute',
    top: Spacing.xs,
    left: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.warning,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
  },
  imgBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.white,
    letterSpacing: 0.3,
  },
  imgBadgeTextDark: {
    color: Colors.ink,
  },
  imgBadgeSoldOut: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.black + '99',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imgBadgeSoldOutText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.white,
    letterSpacing: 0.5,
  },
  productInfo: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
  },
  productMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.xxs,
  },
  categoryBadge: {
    flexShrink: 1,
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    letterSpacing: 0.5,
  },
  deliverySpeedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
  },
  deliverySpeedTagText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.successDark,
  },
  productName: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    lineHeight: 22,
    marginBottom: Spacing.xs,
  },
  unitBadge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
  },
  unitBadgeText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  productBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  productPriceWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs,
  },
  productPrice: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  productPriceSub: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  productActionWrap: {
    alignItems: 'flex-end',
  },
  outOfStockBadge: {
    backgroundColor: Colors.dangerSoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
  },
  outOfStockText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.dangerDark,
  },
  loadMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget + 4,
    backgroundColor: Colors.card,
    borderRadius: Radius.button,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    marginTop: Spacing.md,
    gap: Spacing.sm,
  },
  loadMoreText: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
    textAlign: 'center',
  },
  sheetContent: {
    padding: Spacing.lg,
  },
  freeDeliveryBanner: {
    backgroundColor: Colors.brandSoft,
    padding: Spacing.md,
    borderRadius: Radius.md,
    marginBottom: Spacing.lg,
  },
  freeDeliveryText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
    marginBottom: Spacing.sm,
    textAlign: 'center',
  },
  progressBar: {
    height: 6,
    backgroundColor: Colors.brandLine,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.brand500,
  },
  freeDeliveryUnlocked: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.successSoft,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    marginBottom: Spacing.lg,
    alignItems: 'center',
  },
  freeDeliveryUnlockedText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.successDark,
  },
  cartItemsList: {
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    paddingBottom: Spacing.sm,
  },
  cartItemThumb: {
    width: 44,
    height: 44,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface2,
    borderWidth: 1,
    borderColor: Colors.line,
    marginRight: Spacing.sm,
  },
  cartRowLeft: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.sm,
  },
  cartRowName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  cartRowUnit: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  cartRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cartRowTotal: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    minWidth: 50,
    textAlign: 'right',
  },
  sheetSection: {
    marginBottom: Spacing.lg,
  },
  sheetSectionTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginBottom: Spacing.sm,
  },
  slotChip: {
    minHeight: TouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    marginRight: Spacing.sm,
  },
  slotChipActive: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  slotChipDisabled: {
    opacity: 0.45,
  },
  slotChipText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  slotChipTextActive: {
    color: Colors.white,
  },
  notesInput: {
    minHeight: TouchTarget + 4,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.lineStrong,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.ink,
  },
  billCard: {
    backgroundColor: Colors.surface2,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  billTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginBottom: Spacing.sm,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  billLabel: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  billValue: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  billFree: {
    color: Colors.successDark,
    fontFamily: Fonts.bold,
  },
  billDivider: {
    height: 1,
    backgroundColor: Colors.line,
    marginVertical: Spacing.sm,
  },
  billRowTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  billTotalLabel: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  billTotalValue: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  minOrderWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warningLine,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  minOrderWarningText: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.warningDark,
  },
  checkoutBtnWrap: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.xl,
  },
  placingOrderOverlay: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    backgroundColor: Colors.brandSoft,
    borderRadius: Radius.md,
    marginBottom: Spacing.md,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  placingOrderText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },

  // Recommendations Card
  recommendationCard: {
    backgroundColor: Colors.brandSoft,
    borderRadius: Radius.card,
    padding: Spacing.md,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  recHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  recTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
  },
  recScroll: {
    marginHorizontal: -Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  recContent: {
    gap: Spacing.sm,
    paddingRight: Spacing.md,
  },
  recItem: {
    backgroundColor: Colors.white,
    borderRadius: Radius.chip,
    padding: Spacing.sm,
    minWidth: 100,
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  recItemName: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    textAlign: 'center',
  },
  recAddBtn: {
    flexDirection: 'row',
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.button,
    alignItems: 'center',
    gap: Spacing.xxs,
  },
  recAddBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.white,
  },

  // Promotions Section
  promotionsSection: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  promoCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginRight: Spacing.md,
    minWidth: 200,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  promoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  promoEmoji: {
    fontSize: 18,
  },
  promoTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    flex: 1,
  },
  promoDesc: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  promoFooter: {
    gap: Spacing.xs,
  },
  promoProgress: {
    height: 4,
    backgroundColor: Colors.line,
    borderRadius: 2,
    overflow: 'hidden',
  },
  promoProgressBar: {
    height: '100%',
    backgroundColor: Colors.brand700,
  },
  promoDaysLeft: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
});
