// app/admin/inventory.tsx — Store Inventory & Stock Management
import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  Switch,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Animated,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { preparePhoto } from '../../services/photos';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, Radius, FontSize, Shadow, StatusColors, Fonts, TouchTarget } from '../../theme';
import { useItems } from '../../hooks/useItems';
import {
  createItem,
  updateItem,
  softDeleteItem,
  toggleStock,
} from '../../services/items';
import {
  ScreenHeader,
  Card,
  Button,
  EmptyState,
  ErrorState,
  CardSkeleton,
  useToast,
} from '../../components/ui';
import { getProductImage, getSuggestedPreset } from '../../utils/productImages';
import type { Item } from '../../types';
import OffersScreen from './offers';

const CATEGORIES = ['All', 'Vegetables', 'Fruits', 'Groceries', 'Water', 'Other'];
const UNITS = ['kg', 'g', 'ltr', 'ml', 'piece', 'bunch', 'can', 'packet'];

export default function InventoryScreen() {
  const { items, loading, error, refresh } = useItems(false);
  const { showToast } = useToast();

  const [activeSection, setActiveSection] = useState<'products' | 'offers'>('products');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [showStats, setShowStats] = useState(true);

  // Add / Edit Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [saving, setSaving] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Focus ref for rapid successive entry
  const nameInputRef = useRef<any>(null);
  const flatListRef = useRef<FlatList>(null);

  // Animated value for summary bar slide-up animation
  const headerTranslateY = useRef(new Animated.Value(0)).current;

  // Form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Vegetables');
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState('kg');
  const [inStock, setInStock] = useState(true);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [pickingImage, setPickingImage] = useState(false);

  // Filter items
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const matchesCategory =
        selectedCategory === 'All' || item.category === selectedCategory;
      const matchesSearch =
        !searchQuery ||
        (item.name || '').toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
        (item.category || '').toLowerCase().includes(searchQuery.toLowerCase().trim());
      const matchesStock =
        stockFilter === 'all'
          ? true
          : stockFilter === 'in_stock'
          ? item.inStock
          : !item.inStock;
      return matchesCategory && matchesSearch && matchesStock;
    });
  }, [items, selectedCategory, searchQuery, stockFilter]);

  // Inventory summary counts
  const summary = useMemo(() => {
    const total = items.length;
    const inStockCount = items.filter(i => i.inStock).length;
    const outOfStockCount = total - inStockCount;
    return { total, inStockCount, outOfStockCount };
  }, [items]);

  // Scroll to top when inventory tab is focused
  useFocusEffect(
    useCallback(() => {
      if (activeSection === 'products') {
        flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
        setShowStats(true);
        // Reset header animation
        Animated.timing(headerTranslateY, {
          toValue: 0,
          duration: 300,
          useNativeDriver: false,
        }).start();
      }
    }, [activeSection, headerTranslateY])
  );

  // Handle scroll event to slide header up/down and hide/show stats
  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    const maxScroll = 120; // Height of summary + search bars
    const clampedScroll = Math.min(offsetY, maxScroll);

    // Animate header slide-up
    Animated.timing(headerTranslateY, {
      toValue: -clampedScroll,
      duration: 0, // Use direct value without animation for smooth scroll
      useNativeDriver: false,
    }).start();

    setShowStats(offsetY < 50);
  }, [headerTranslateY]);

  const openAdd = () => {
    setEditingItem(null);
    setName('');
    setCategory(selectedCategory !== 'All' ? selectedCategory : 'Vegetables');
    setPrice('');
    setUnit('kg');
    setInStock(true);
    setImageUrl(null);
    setSuccessBanner(null);
    setModalVisible(true);
    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 200);
  };

  const openEdit = (item: Item) => {
    setEditingItem(item);
    setName(item.name);
    setCategory(item.category);
    setPrice(String(item.price));
    setUnit(item.unit);
    setInStock(item.inStock);
    setImageUrl(item.imageUrl || null);
    setSuccessBanner(null);
    setModalVisible(true);
  };

  // Image picking handler with camera or gallery
  const pickImage = async (useCamera: boolean) => {
    try {
      setPickingImage(true);
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.4,
        base64: true,
      };

      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const uri = await preparePhoto(asset, 'product');
        setImageUrl(uri);
        Haptics.selectionAsync();
        showToast('Photo attached to product!', 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not pick image';
      showToast(msg, 'error');
    } finally {
      setPickingImage(false);
    }
  };

  const handlePhotoAction = () => {
    Alert.alert(
      'Product Photo',
      'Choose an option for the product image:',
      [
        { text: 'Take Photo', onPress: () => pickImage(true) },
        { text: 'Choose from Gallery', onPress: () => pickImage(false) },
        imageUrl
          ? {
              text: 'Revert to Auto-Preset',
              style: 'destructive',
              onPress: () => {
                setImageUrl(null);
                showToast('Reverted to smart auto-preset', 'info');
              },
            }
          : { text: 'Cancel', style: 'cancel' },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  // Stock toggle
  const handleToggleStock = async (item: Item) => {
    try {
      Haptics.selectionAsync();
      const newStatus = !item.inStock;
      await toggleStock(item.id, newStatus);
      showToast(
        `${item.name} is now ${newStatus ? 'IN STOCK' : 'OUT OF STOCK'}`,
        newStatus ? 'success' : 'info',
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update stock';
      showToast(msg, 'error');
    }
  };

  // Soft delete
  const handleDelete = (item: Item) => {
    Alert.alert(
      'Remove Item',
      `Are you sure you want to remove "${item.name}" from the store catalog? Existing orders will preserve their item snapshot.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await softDeleteItem(item.id);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              showToast(`Removed "${item.name}"`, 'info');
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Could not remove item';
              showToast(msg, 'error');
            }
          },
        },
      ],
    );
  };

  // Save Item (Create or Update)
  // keepOpen: if true, saves, clears inputs, keeps modal open, and focuses name field for rapid adding
  const handleSave = async (keepOpen = false) => {
    const trimmedName = name.trim();
    const numPrice = parseFloat(price);

    if (!trimmedName) {
      showToast('Please enter product name', 'error');
      nameInputRef.current?.focus();
      return;
    }
    if (isNaN(numPrice) || numPrice < 0) {
      showToast('Please enter a valid price (₹)', 'error');
      return;
    }

    try {
      setSaving(true);
      if (editingItem) {
        await updateItem(editingItem.id, {
          name: trimmedName,
          category,
          price: numPrice,
          unit: unit.trim(),
          inStock,
          imageUrl: imageUrl || null,
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(`Updated "${trimmedName}"`, 'success');
        setModalVisible(false);
      } else {
        await createItem({
          name: trimmedName,
          category,
          price: numPrice,
          unit: unit.trim(),
          inStock,
          imageUrl: imageUrl || null,
          sortOrder: items.length + 1,
        });

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        if (keepOpen) {
          // Rapid-entry mode: clear name & price, keep window open, refocus for next item
          setName('');
          setPrice('');
          setImageUrl(null);
          setSuccessBanner(`"${trimmedName}" saved. Enter the next product.`);
          showToast(`"${trimmedName}" saved! Enter next product.`, 'success');
          setTimeout(() => {
            nameInputRef.current?.focus();
          }, 150);
        } else {
          showToast(`"${trimmedName}" added to catalog`, 'success');
          setModalVisible(false);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save item';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item }: { item: Item }) => (
    <View style={s.itemCard}>
      <View style={s.itemMain}>
        <Image
          source={{ uri: getProductImage(item) }}
          style={s.itemThumb}
          contentFit="cover"
          transition={200}
        />
        <View style={s.itemInfo}>
          <Text style={s.itemName} numberOfLines={2}>{item.name}</Text>
          <View style={s.itemMetaRow}>
            <View style={s.categoryBadge}>
              <Text style={s.categoryBadgeTxt} numberOfLines={1}>{item.category}</Text>
            </View>
            <Text style={s.unitTxt} numberOfLines={1}>per {item.unit}</Text>
          </View>
          <Text style={s.priceTxt}>₹{item.price}</Text>
        </View>

        {/* Stock Switch */}
        <View style={s.switchGroup}>
          <Text
            style={[
              s.stockLabel,
              item.inStock ? s.stockLabelIn : s.stockLabelOut,
            ]}
          >
            {item.inStock ? 'In Stock' : 'Out of Stock'}
          </Text>
          <Switch
            value={item.inStock}
            onValueChange={() => handleToggleStock(item)}
            trackColor={{ false: Colors.line, true: Colors.brand500 }}
            thumbColor={Colors.white}
          />
        </View>
      </View>

      {/* Action Footer */}
      <View style={s.cardFooter}>
        <TouchableOpacity
          style={[s.footerBtn, { minHeight: TouchTarget }]}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={() => openEdit(item)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${item.name}`}
        >
          <Ionicons name="create-outline" size={15} color={Colors.brand700} />
          <Text style={s.footerBtnTxt}>Edit Item</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.footerBtn, { borderColor: Colors.dangerLine, backgroundColor: Colors.dangerSoft, minHeight: TouchTarget }]}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={() => handleDelete(item)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${item.name}`}
        >
          <Ionicons name="trash-outline" size={15} color={Colors.danger} />
          <Text style={[s.footerBtnTxt, { color: Colors.danger }]}>Remove</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={s.container}>
      <ScreenHeader
        title={activeSection === 'products' ? 'Inventory & Stock' : 'Offers & Banners'}
        subtitle={
          activeSection === 'products'
            ? 'Manage product availability & prices'
            : 'Configure promo banners & discount offers'
        }
      />

      {/* Top Section Switcher: Products vs Offers */}
      <View style={s.sectionSwitcher}>
        <TouchableOpacity
          style={[s.sectionTab, activeSection === 'products' && s.sectionTabActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveSection('products');
          }}
          activeOpacity={0.8}
          accessibilityRole="tab"
          accessibilityLabel={`Products tab, ${items.length} items`}
          accessibilitySelected={activeSection === 'products'}
        >
          <Ionicons
            name="cube-outline"
            size={16}
            color={activeSection === 'products' ? Colors.brand700 : Colors.inkSoft}
          />
          <Text
            style={[
              s.sectionTabTxt,
              activeSection === 'products' && s.sectionTabTxtActive,
            ]}
          >
            Products ({items.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.sectionTab, activeSection === 'offers' && s.sectionTabActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveSection('offers');
          }}
          activeOpacity={0.8}
          accessibilityRole="tab"
          accessibilityLabel="Offers and Banners tab"
          accessibilitySelected={activeSection === 'offers'}
        >
          <Ionicons
            name="pricetag-outline"
            size={16}
            color={activeSection === 'offers' ? Colors.brand700 : Colors.inkSoft}
          />
          <Text
            style={[
              s.sectionTabTxt,
              activeSection === 'offers' && s.sectionTabTxtActive,
            ]}
          >
            Offers & Banners
          </Text>
        </TouchableOpacity>
      </View>

      {activeSection === 'offers' ? (
        <OffersScreen showHeader={false} />
      ) : (
        <>
          {/* Summary Strip & Search Bar - Slide Up Animation */}
          <Animated.View style={[{ transform: [{ translateY: headerTranslateY }] }]}>
          {/* Summary Strip — Interactive Quick Filtering */}
          <View style={s.summaryStrip}>
            <TouchableOpacity
              style={[s.summaryItem, stockFilter === 'all' && s.summaryItemActiveAll]}
              onPress={() => {
                Haptics.selectionAsync();
                setStockFilter('all');
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Filter all items, ${summary.total} total`}
            >
              <Text style={s.summaryVal}>{summary.total}</Text>
              <Text style={s.summaryLabel}>Total Items</Text>
            </TouchableOpacity>

            <View style={s.summaryDiv} />

            <TouchableOpacity
              style={[s.summaryItem, stockFilter === 'in_stock' && s.summaryItemActiveIn]}
              onPress={() => {
                Haptics.selectionAsync();
                setStockFilter('in_stock');
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Filter in stock items, ${summary.inStockCount} items`}
            >
              <Text style={[s.summaryVal, { color: Colors.successDark }]}>
                {summary.inStockCount}
              </Text>
              <Text style={s.summaryLabel}>In Stock</Text>
            </TouchableOpacity>

            <View style={s.summaryDiv} />

            <TouchableOpacity
              style={[s.summaryItem, stockFilter === 'out_of_stock' && s.summaryItemActiveOut]}
              onPress={() => {
                Haptics.selectionAsync();
                setStockFilter('out_of_stock');
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Filter out of stock items, ${summary.outOfStockCount} items`}
            >
              <Text style={[s.summaryVal, { color: Colors.danger }]}>
                {summary.outOfStockCount}
              </Text>
              <Text style={[s.summaryLabel, summary.outOfStockCount > 0 && { color: Colors.danger, fontFamily: Fonts.bold }]}>
                Out of Stock
              </Text>
            </TouchableOpacity>
          </View>

          {/* Search & Add Action Bar */}
          <View style={s.actionBar}>
            <View style={s.searchWrap}>
              <Ionicons name="search" size={16} color={Colors.inkSoft} style={{ marginRight: Spacing.xs }} />
              <TextInput
                style={s.searchInput}
                placeholder="Search items..."
                placeholderTextColor={Colors.inkMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery ? (
                <TouchableOpacity
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setSearchQuery('')}
                >
                  <Ionicons name="close-circle" size={16} color={Colors.inkSoft} />
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              style={s.addBtn}
              onPress={openAdd}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Add new product item"
            >
              <Ionicons name="add" size={18} color={Colors.white} />
              <Text style={s.addBtnTxt}>Add Item</Text>
            </TouchableOpacity>
          </View>
          </Animated.View>

          {/* Stock Status Filter Bar */}
          <View style={s.stockFilterRow}>
            <TouchableOpacity
              style={[s.stockChip, stockFilter === 'all' && s.stockChipActiveAll]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setStockFilter('all');
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Filter all items, ${summary.total} total items`}
              accessibilityState={{ selected: stockFilter === 'all' }}
            >
              <Ionicons
                name="grid-outline"
                size={13}
                color={stockFilter === 'all' ? Colors.white : Colors.inkSoft}
              />
              <Text style={[s.stockChipTxt, stockFilter === 'all' && s.stockChipTxtActiveAll]}>
                All ({summary.total})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.stockChip, stockFilter === 'in_stock' && s.stockChipActiveIn]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setStockFilter('in_stock');
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Filter in stock items, ${summary.inStockCount} items`}
              accessibilityState={{ selected: stockFilter === 'in_stock' }}
            >
              <Ionicons
                name="checkmark-circle"
                size={13}
                color={stockFilter === 'in_stock' ? Colors.white : Colors.success}
              />
              <Text style={[s.stockChipTxt, stockFilter === 'in_stock' && s.stockChipTxtActiveIn]}>
                In Stock ({summary.inStockCount})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.stockChip, stockFilter === 'out_of_stock' && s.stockChipActiveOut]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setStockFilter('out_of_stock');
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Filter out of stock items, ${summary.outOfStockCount} items`}
              accessibilityState={{ selected: stockFilter === 'out_of_stock' }}
            >
              <Ionicons
                name="alert-circle"
                size={13}
                color={stockFilter === 'out_of_stock' ? Colors.white : Colors.danger}
              />
              <Text style={[s.stockChipTxt, stockFilter === 'out_of_stock' && s.stockChipTxtActiveOut]}>
                Out of Stock ({summary.outOfStockCount})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Refill Prompt Banner when viewing Out of Stock */}
          {stockFilter === 'out_of_stock' && (
            <View style={s.refillBanner}>
              <Ionicons name="refresh-circle" size={20} color={Colors.warningDark} />
              <View style={{ flex: 1 }}>
                <Text style={s.refillBannerTitle}>
                  {summary.outOfStockCount > 0
                    ? `${summary.outOfStockCount} Product${summary.outOfStockCount > 1 ? 's' : ''} Need Refilling`
                    : 'All Products In Stock'}
                </Text>
                <Text style={s.refillBannerSub}>
                  {summary.outOfStockCount > 0
                    ? ''
                    : 'Everything is currently stocked and ready for customer orders!'}
                </Text>
              </View>
            </View>
          )}

          {/* Category Pills */}
          <View style={s.categoryBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.categoryScroll}
            >
              {CATEGORIES.map(cat => {
                const isSelected = selectedCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[s.categoryChip, isSelected && s.categoryChipActive]}
                    hitSlop={{ top: 4, bottom: 4 }}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedCategory(cat);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Filter by ${cat} category`}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text
                      style={[s.categoryChipTxt, isSelected && s.categoryChipTxtActive]}
                    >
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

      {/* List */}
      {error ? (
        <ErrorState
          message={`Could not load products. ${error.message}`}
          onRetry={refresh}
        />
      ) : loading ? (
        <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={filteredItems}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={refresh}
              tintColor={Colors.brand700}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title={
                stockFilter === 'out_of_stock'
                  ? 'All Items In Stock!'
                  : 'No Items Found'
              }
              subtitle={
                stockFilter === 'out_of_stock'
                  ? 'Great job! There are currently no out of stock items to refill in this category.'
                  : searchQuery
                  ? `No items matching "${searchQuery}".`
                  : `No products listed in ${selectedCategory}.`
              }
              actionLabel={
                stockFilter !== 'all'
                  ? 'Show All Items'
                  : '+ Add New Product'
              }
              onAction={
                stockFilter !== 'all'
                  ? () => setStockFilter('all')
                  : openAdd
              }
            />
          }
        />
      )}

      {/* Add / Edit Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalContent}>
            {/* Top Modal Header with Quick Action Buttons */}
            <View style={s.modalHeader}>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                style={s.headerCancelBtn}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="button"
                accessibilityLabel={editingItem ? 'Cancel editing' : 'Close modal'}
              >
                <Text style={s.headerCancelTxt}>{editingItem ? 'Cancel' : 'Close'}</Text>
              </TouchableOpacity>
              <Text style={s.modalTitle} numberOfLines={1}>
                {editingItem ? 'Edit Product' : 'Add Product'}
              </Text>
              <TouchableOpacity
                onPress={() => handleSave(false)}
                disabled={saving}
                style={[s.headerSaveBtn, { minHeight: TouchTarget }]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={saving ? 'Saving product changes' : editingItem ? 'Save product changes' : 'Save and close'}
              >
                <Text style={s.headerSaveTxt} numberOfLines={1}>
                  {saving ? 'Saving...' : editingItem ? 'Save' : 'Save & Close'}
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 400 }}
              contentContainerStyle={{ paddingBottom: Spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              <View style={s.formGap}>
                {/* Rapid-entry success banner */}
                {successBanner ? (
                  <View style={s.successBanner}>
                    <Ionicons name="checkmark-circle" size={16} color={Colors.success} />
                    <Text style={s.successBannerTxt}>{successBanner}</Text>
                  </View>
                ) : null}

                {/* Product Photo Selector */}
                <View style={s.photoPickerRow}>
                  <TouchableOpacity
                    style={s.photoBox}
                    onPress={handlePhotoAction}
                    activeOpacity={0.8}
                    disabled={pickingImage}
                    accessibilityRole="button"
                    accessibilityLabel={`Select or take photo for ${name || 'product'}`}
                  >
                    {pickingImage ? (
                      <ActivityIndicator size="small" color={Colors.brand700} />
                    ) : (
                      <>
                        <Image
                          source={{ uri: imageUrl || getProductImage({ name, category, imageUrl }) }}
                          style={s.photoImg}
                          contentFit="cover"
                          transition={150}
                        />
                        <View style={s.photoEditBadge}>
                          <Ionicons name="camera" size={13} color={Colors.white} />
                        </View>
                      </>
                    )}
                  </TouchableOpacity>

                  <View style={s.photoMeta}>
                    <View style={s.photoBadgeRow}>
                      <View style={[s.photoStatusPill, imageUrl ? s.photoStatusCustom : s.photoStatusAuto]}>
                        <Ionicons
                          name={imageUrl ? 'star' : 'sparkles'}
                          size={11}
                          color={imageUrl ? Colors.warningDark : Colors.brand700}
                        />
                        <Text style={[s.photoStatusTxt, imageUrl ? s.photoStatusTxtCustom : s.photoStatusTxtAuto]}>
                          {imageUrl ? 'Custom Photo' : 'Auto-Matched Preset'}
                        </Text>
                      </View>
                    </View>
                    <Text style={s.photoHint} numberOfLines={1}>
                      {imageUrl
                        ? 'Custom photo attached'
                        : `Preview: ${getSuggestedPreset(name, category)?.label || category}`}
                    </Text>
                    <TouchableOpacity
                      onPress={handlePhotoAction}
                      style={s.photoActionLink}
                      hitSlop={{ top: 6, bottom: 6 }}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={imageUrl ? 'Change product photo' : 'Take or upload product photo'}
                    >
                      <Ionicons name="images-outline" size={14} color={Colors.brand700} />
                      <Text style={s.photoActionLinkTxt}>
                        {imageUrl ? 'Change Photo' : 'Snap / Upload Photo'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Product Name */}
                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>Product Name *</Text>
                  <TextInput
                    ref={nameInputRef}
                    style={s.textInput}
                    placeholder="e.g. Fresh Tomatoes"
                    placeholderTextColor={Colors.inkMuted}
                    value={name}
                    onChangeText={setName}
                    returnKeyType="next"
                  />
                </View>

                {/* Category Picker */}
                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>Category</Text>
                  <View style={s.pickerRow}>
                    {CATEGORIES.filter(c => c !== 'All').map(c => {
                      const isSel = category === c;
                      return (
                        <TouchableOpacity
                          key={c}
                          style={[s.pickerPill, isSel && s.pickerPillActive]}
                          hitSlop={{ top: 4, bottom: 4 }}
                          onPress={() => setCategory(c)}
                          accessibilityRole="button"
                          accessibilityLabel={`Select ${c} category`}
                          accessibilityState={{ selected: isSel }}
                        >
                          <Text
                            style={[s.pickerPillTxt, isSel && s.pickerPillTxtActive]}
                          >
                            {c}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Price & Unit Row */}
                <View style={s.rowTwo}>
                  <View style={[s.inputGroup, { flex: 1 }]}>
                    <Text style={s.inputLabel}>Price (₹) *</Text>
                    <TextInput
                      style={s.textInput}
                      placeholder="0.00"
                      placeholderTextColor={Colors.inkMuted}
                      keyboardType="numeric"
                      value={price}
                      onChangeText={setPrice}
                    />
                  </View>

                  <View style={[s.inputGroup, { flex: 1 }]}>
                    <Text style={s.inputLabel}>Unit</Text>
                    <TextInput
                      style={s.textInput}
                      placeholder="kg, bunch, can"
                      placeholderTextColor={Colors.inkMuted}
                      value={unit}
                      onChangeText={setUnit}
                    />
                  </View>
                </View>

                {/* In Stock Toggle */}
                <View style={s.stockToggleRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.stockToggleTitle}>Product In Stock</Text>
                    <Text style={s.stockToggleSub}>
                      Available for customer orders
                    </Text>
                  </View>
                  <Switch
                    value={inStock}
                    onValueChange={setInStock}
                    trackColor={{ false: Colors.line, true: Colors.brand500 }}
                    thumbColor={Colors.white}
                  />
                </View>
              </View>
            </ScrollView>

            {/* Bottom Action Bar */}
            <View style={s.modalBtnRow}>
              {editingItem ? (
                <>
                  <Button
                    label="Cancel"
                    variant="ghost"
                    onPress={() => setModalVisible(false)}
                    style={{ flex: 1, minHeight: TouchTarget }}
                    fullWidth={false}
                    accessibilityLabel="Cancel editing"
                  />
                  <Button
                    label={saving ? 'Saving...' : 'Save Changes'}
                    variant="primary"
                    onPress={() => handleSave(false)}
                    loading={saving}
                    disabled={saving}
                    style={{ flex: 2, minHeight: TouchTarget }}
                    fullWidth={false}
                    accessibilityLabel="Save product changes"
                  />
                </>
              ) : (
                <>
                  <TouchableOpacity
                    style={[s.closeModalBtn, { minHeight: TouchTarget }]}
                    onPress={() => setModalVisible(false)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Close and discard"
                  >
                    <Text style={s.closeModalBtnTxt} numberOfLines={1}>Done</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[s.addNextBtn, { minHeight: TouchTarget }]}
                    onPress={() => handleSave(true)}
                    disabled={saving}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Save and add next product"
                  >
                    <Ionicons name="add-circle-outline" size={18} color={Colors.brand700} />
                    <Text style={s.addNextBtnTxt} numberOfLines={1}>
                      {saving ? 'Adding...' : 'Add & Next'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[s.saveCloseBtn, { minHeight: TouchTarget }]}
                    onPress={() => handleSave(false)}
                    disabled={saving}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Save and close"
                  >
                    <Text style={s.saveCloseBtnTxt} numberOfLines={1}>Save & Close</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },

  // Stats container
  statsContainer: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  statCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.brandSoft,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  statValue: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  statLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },

  // Section Switcher
  sectionSwitcher: {
    flexDirection: 'row',
    backgroundColor: Colors.surface2,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    marginBottom: Spacing.sm,
    padding: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  sectionTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget - Spacing.xs,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
  },
  sectionTabActive: {
    backgroundColor: Colors.card,
    ...Shadow.card,
  },
  sectionTabTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  sectionTabTxtActive: {
    color: Colors.brand700,
    fontFamily: Fonts.bold,
  },

  // Summary
  summaryStrip: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  summaryItem: {
    flex: 1,
    minHeight: TouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.xxs,
    borderRadius: Radius.sm,
  },
  summaryItemActiveAll: {
    backgroundColor: Colors.surface2,
  },
  summaryItemActiveIn: {
    backgroundColor: Colors.successSoft,
  },
  summaryItemActiveOut: {
    backgroundColor: Colors.dangerSoft,
  },
  summaryVal: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  summaryLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  summaryDiv: {
    width: 1,
    height: 24,
    backgroundColor: Colors.line,
    alignSelf: 'center',
  },

  // Stock Filter
  stockFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    backgroundColor: Colors.bg,
  },
  stockChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget - Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  stockChipActiveAll: {
    backgroundColor: Colors.ink,
    borderColor: Colors.ink,
  },
  stockChipActiveIn: {
    backgroundColor: Colors.success,
    borderColor: Colors.success,
  },
  stockChipActiveOut: {
    backgroundColor: Colors.danger,
    borderColor: Colors.danger,
  },
  stockChipTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  stockChipTxtActiveAll: {
    color: Colors.white,
  },
  stockChipTxtActiveIn: {
    color: Colors.white,
  },
  stockChipTxtActiveOut: {
    color: Colors.white,
  },
  refillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.warningSoft,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.warningLine,
  },
  refillBannerTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.warningDark,
  },
  refillBannerSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.warningDark,
    marginTop: Spacing.xxs,
    lineHeight: 16,
  },

  // Action bar
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.line,
    height: TouchTarget,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.md,
    height: TouchTarget,
    borderRadius: Radius.button,
    gap: Spacing.xs,
  },
  addBtnTxt: {
    color: Colors.white,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
  },

  // Categories
  categoryBar: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  categoryScroll: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.sm,
    gap: Spacing.xs,
  },
  categoryChip: {
    minHeight: TouchTarget - Spacing.sm,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  categoryChipActive: {
    backgroundColor: Colors.brand900,
    borderColor: Colors.brand900,
  },
  categoryChipTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  categoryChipTxtActive: {
    color: Colors.white,
    fontFamily: Fonts.bold,
  },

  // Items list
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.sm,
    paddingBottom: Spacing.xxl * 2,
  },
  itemCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
    gap: Spacing.sm,
  },
  itemMain: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  itemInfo: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.xxs,
  },
  itemName: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  itemMetaRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xxs,
  },
  categoryBadge: {
    maxWidth: '70%',
    backgroundColor: Colors.surface2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  categoryBadgeTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  unitTxt: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  priceTxt: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
    marginTop: Spacing.xxs,
  },
  switchGroup: {
    flexShrink: 0,
    alignItems: 'flex-end',
    gap: Spacing.xs,
  },
  stockLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
  },
  stockLabelIn: {
    color: Colors.successDark,
  },
  stockLabelOut: {
    color: Colors.danger,
  },

  cardFooter: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget - Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.line,
    gap: Spacing.xs,
  },
  footerBtnTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalContent: {
    width: '100%',
    maxHeight: '90%',
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    gap: Spacing.md,
    ...Shadow.card,
  },
  modalHeader: {
    gap: Spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  headerCancelBtn: {
    minHeight: TouchTarget - Spacing.sm,
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  headerCancelTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  headerSaveBtn: {
    minHeight: TouchTarget,
    justifyContent: 'center',
    flexShrink: 1,
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.button,
  },
  headerSaveTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  modalTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  formGap: {
    gap: Spacing.md,
  },
  inputGroup: {
    gap: Spacing.xs,
  },
  inputLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  textInput: {
    minHeight: TouchTarget,
    borderWidth: 1,
    borderColor: Colors.lineStrong,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    backgroundColor: Colors.card,
  },
  pickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  pickerPill: {
    minHeight: TouchTarget - Spacing.sm,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  pickerPillActive: {
    backgroundColor: Colors.brand900,
    borderColor: Colors.brand900,
  },
  pickerPillTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  pickerPillTxtActive: {
    color: Colors.white,
    fontFamily: Fonts.bold,
  },
  rowTwo: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  stockToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.bg,
    padding: Spacing.md,
    borderRadius: Radius.button,
  },
  stockToggleTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  stockToggleSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    width: '100%',
    alignItems: 'center',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.successSoft,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.successLine,
  },
  successBannerTxt: {
    flex: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.successDark,
  },
  closeModalBtn: {
    minHeight: TouchTarget,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeModalBtnTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.inkSoft,
  },
  addNextBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.button,
    backgroundColor: Colors.brandSoft,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  addNextBtnTxt: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  saveCloseBtn: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.button,
    backgroundColor: Colors.brand700,
  },
  saveCloseBtnTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },

  // Item List Thumbnail
  itemThumb: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
    marginRight: Spacing.sm,
  },

  // Modal Photo Selector
  photoPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.card,
    padding: Spacing.sm,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  photoBox: {
    width: 68,
    height: 68,
    borderRadius: Radius.md,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoImg: {
    width: '100%',
    height: '100%',
  },
  photoEditBadge: {
    position: 'absolute',
    bottom: Spacing.xs,
    right: Spacing.xs,
    backgroundColor: Colors.overlay,
    borderRadius: Radius.chip,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoMeta: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.xxs,
  },
  photoBadgeRow: {
    flexDirection: 'row',
  },
  photoStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  photoStatusAuto: {
    backgroundColor: Colors.brandSoft,
  },
  photoStatusCustom: {
    backgroundColor: Colors.warningSoft,
  },
  photoStatusTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
  },
  photoStatusTxtAuto: {
    color: Colors.brand900,
  },
  photoStatusTxtCustom: {
    color: Colors.warningDark,
  },
  photoHint: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  photoActionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 32,
    gap: Spacing.xs,
    marginTop: Spacing.xxs,
  },
  photoActionLinkTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
});
