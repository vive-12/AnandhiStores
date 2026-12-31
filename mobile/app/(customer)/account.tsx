// app/(customer)/account.tsx — Customer Profile, Address & Settings Screen
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Linking,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, TouchTarget } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useCart } from '../../hooks/useCart';
import { useSupportPhone } from '../../hooks/useSupportPhone';
import { getUser, listenUser, updateAddress, updateUser } from '../../services/users';
import { logout } from '../../services/auth';
import {
  ScreenHeader,
  Card,
  Button,
  NotificationBell,
  ErrorState,
  useToast,
} from '../../components/ui';
import type { Address } from '../../types';

export default function AccountScreen() {
  const router = useRouter();
  const { uid, name: sessionName, phone: sessionPhone, clearSession } = useSession();
  const { clearCart } = useCart();
  const supportPhone = useSupportPhone();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [expandedSection, setExpandedSection] = useState<'profile' | 'address' | 'support' | null>(null);

  const toggleSection = (section: 'profile' | 'address' | 'support') => {
    setExpandedSection(current => current === section ? null : section);
  };

  // Profile Form state
  const [name, setName] = useState(sessionName || '');
  const [door, setDoor] = useState('');
  const [street, setStreet] = useState('');
  const [locality, setLocality] = useState('');
  const [city, setCity] = useState('Chennai');
  const [landmark, setLandmark] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);

  const dirty = React.useRef(false);
  const [profileError, setProfileError] = useState<Error | null>(null);
  const [profileRevision, setProfileRevision] = useState(0);
  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    setLoading(true); setProfileError(null);
    return listenUser(uid, user => {
      if (!user) { setProfileError(new Error('Your profile could not be loaded.')); setLoading(false); return; }
      if (!dirty.current) {
        setName(user.name || '');
        setDoor(user.address?.door || ''); setStreet(user.address?.street || '');
        setLocality(user.address?.locality || ''); setCity(user.address?.city || 'Chennai');
        setLandmark(user.address?.landmark || ''); setLat(user.address?.lat ?? null); setLng(user.address?.lng ?? null);
      }
      setLoading(false);
    }, error => { setProfileError(error); setLoading(false); });
  }, [uid, profileRevision]);

  // GPS Location detection using expo-location with timeout
  const handleDetectLocation = async () => {
    dirty.current = true;
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location Permission Needed',
          'Please allow location access to auto-detect your delivery address.',
          [{ text: 'OK' }],
        );
        setLocating(false);
        return;
      }

      // Set 20-second timeout for GPS detection
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Location detection timed out. Please try again.')), 20000)
      );

      const location = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        }),
        timeoutPromise,
      ]) as any;

      const { latitude, longitude } = location.coords;
      setLat(latitude);
      setLng(longitude);

      try {
        const [geo] = await Location.reverseGeocodeAsync({
          latitude,
          longitude,
        });

        if (geo) {
          if (geo.street || geo.name) {
            setStreet([geo.name, geo.street].filter(Boolean).join(', '));
          }
          if (geo.district || geo.subregion) {
            setLocality(geo.district || geo.subregion || '');
          }
          if (geo.city) {
            setCity(geo.city);
          }
        }
        showToast(`Location detected: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`, 'success');
      } catch (_) {
        showToast(`GPS captured: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`, 'info');
      }
    } catch (err: any) {
      console.error('Location error:', err);
      Alert.alert(
        'GPS Detection Failed',
        'Could not obtain your current location. Please ensure location/GPS is enabled on your phone and try again.',
      );
    } finally {
      setLocating(false);
    }
  };

  // Save address and profile
  const handleSave = async () => {
    if (saving || !uid) return;

    if (!locality.trim() || !street.trim()) {
      Alert.alert('Required Fields', 'Please enter your street name and locality. Door/flat number is optional.');
      return;
    }

    setSaving(true);
    try {
      const updatedAddress: Address = {
        door: door.trim(),
        street: street.trim(),
        locality: locality.trim(),
        city: city.trim() || 'Chennai',
        landmark: landmark.trim(),
        lat,
        lng,
      };

      await updateAddress(uid, updatedAddress);

      if (name.trim() && name.trim() !== sessionName) {
        await updateUser(uid, { name: name.trim() });
      }

      dirty.current = false;
      showToast('Delivery address updated successfully.', 'success');
    } catch (err: any) {
      console.error('Failed to save address:', err);
      showToast(err.message || 'Could not update address. Try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Logout
  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out of Anandhi Stores?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            try {
              router.replace('/auth/login');
              await logout();
              clearCart();
              clearSession();
            } catch (err) {
              console.error('Logout error:', err);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="My Account"
        subtitle="Manage your profile and delivery address"
        right={<NotificationBell />}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        {profileError ? (
          <View style={styles.errorContainer}>
            <ErrorState message={profileError.message} onRetry={() => setProfileRevision(n => n + 1)} />
          </View>
        ) : loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={Colors.brand700} />
            <Text style={styles.loadingText}>Loading profile...</Text>
          </View>
        ) : (
          <>
            <TouchableOpacity style={styles.sectionToggle} onPress={() => toggleSection('profile')} accessibilityRole="button" accessibilityState={{ expanded: expandedSection === 'profile' }} accessibilityLabel="Profile section: Name, phone and PIN">
              <View style={styles.sectionToggleText}><Text style={styles.sectionToggleTitle}>Profile</Text><Text style={styles.sectionToggleSub}>Name, phone and PIN</Text></View>
              <Ionicons name={expandedSection === 'profile' ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.brand700} />
            </TouchableOpacity>
            {expandedSection === 'profile' && (
            <>
            {/* ─── Profile Overview Card ────────────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.profileHeader}>
                <View style={styles.avatar}>
                  {name ? (
                    <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
                  ) : (
                    <Ionicons name="person" size={28} color={Colors.white} />
                  )}
                </View>
                <View style={styles.profileDetails}>
                  <Text style={styles.profileName} numberOfLines={1}>{name || 'Customer'}</Text>
                  <Text style={styles.profilePhone}>+91 {sessionPhone}</Text>
                  <View style={styles.statusBadge}>
                    <View style={styles.statusBadgeDot} />
                    <Text style={styles.statusBadgeText}>Approved Customer</Text>
                  </View>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Full Name</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter full name"
                  placeholderTextColor={Colors.inkSoft}
                  value={name}
                  onChangeText={value => { dirty.current = true; setName(value); }}
                />
              </View>
              <Button
                label="Change PIN"
                variant="secondary"
                onPress={() => router.push('/auth/reset-pin')}
                style={{ marginTop: Spacing.md }}
              />
            </View>
            </>
            )}

            <TouchableOpacity style={styles.sectionToggle} onPress={() => toggleSection('address')} accessibilityRole="button" accessibilityState={{ expanded: expandedSection === 'address' }} accessibilityLabel="Address section: Delivery location and GPS pin">
              <View style={styles.sectionToggleText}><Text style={styles.sectionToggleTitle}>Address</Text><Text style={styles.sectionToggleSub}>Delivery location and GPS pin</Text></View>
              <Ionicons name={expandedSection === 'address' ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.brand700} />
            </TouchableOpacity>
            {expandedSection === 'address' && (
            <>
            {/* ─── Delivery Address Card ────────────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.addressHeader}>
                <Text style={styles.cardTitle} numberOfLines={1}>Delivery Address</Text>
                <TouchableOpacity
                  style={styles.gpsBtn}
                  onPress={handleDetectLocation}
                  disabled={locating}
                >
                  {locating ? (
                    <ActivityIndicator size="small" color={Colors.brand700} />
                  ) : (
                    <>
                      <Ionicons name="locate-outline" size={16} color={Colors.brand700} />
                      <Text style={styles.gpsBtnText}>Use GPS</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              <Text style={styles.cardSubtitle}>
                Orders will be delivered to this address via Cash on Delivery.
              </Text>

              {/* GPS Coordinates Notice */}
              {lat && lng ? (
                <View style={styles.coordsChip}>
                  <Ionicons name="navigate-outline" size={16} color={Colors.infoDark} />
                  <Text style={styles.coordsText} numberOfLines={1}>
                    GPS Pin: {lat.toFixed(5)}, {lng.toFixed(5)}
                  </Text>
                </View>
              ) : null}

              {/* GPS Explanation */}
              <Text style={styles.gpsExplanation}>
                GPS coordinates are used for precise delivery navigation to your doorstep.
              </Text>

              {/* Form Fields */}
              <View style={styles.formGrid}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Door / Flat / Building No. (Optional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Flat 3B, Sunshine Apts, #12"
                    placeholderTextColor={Colors.inkSoft}
                    value={door}
                    onChangeText={value => { dirty.current = true; setDoor(value); }}
                    accessibilityLabel="Door or flat number, optional"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Street / Road *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 2nd Main Road, Gandhi Nagar"
                    placeholderTextColor={Colors.inkSoft}
                    value={street}
                    onChangeText={value => { dirty.current = true; setStreet(value); }}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Locality / Area *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Adyar, Velachery, T. Nagar"
                    placeholderTextColor={Colors.inkSoft}
                    value={locality}
                    onChangeText={value => { dirty.current = true; setLocality(value); }}
                  />
                </View>

                <View style={styles.rowFields}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text style={styles.fieldLabel}>City</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Chennai"
                      placeholderTextColor={Colors.inkSoft}
                      value={city}
                      onChangeText={value => { dirty.current = true; setCity(value); }}
                    />
                  </View>

                  <View style={[styles.fieldGroup, { flex: 1.5 }]}>
                    <Text style={styles.fieldLabel}>Landmark</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Near Bus Stop"
                      placeholderTextColor={Colors.inkSoft}
                      value={landmark}
                      onChangeText={value => { dirty.current = true; setLandmark(value); }}
                    />
                  </View>
                </View>
              </View>

              <View style={styles.saveBtnWrap}>
                <Button
                  label={saving ? 'Saving Address...' : 'Save Address'}
                  variant="primary"
                  loading={saving}
                  disabled={saving}
                  onPress={handleSave}
                />
              </View>
            </View>
            </>
            )}

            <TouchableOpacity style={styles.sectionToggle} onPress={() => toggleSection('support')} accessibilityRole="button" accessibilityState={{ expanded: expandedSection === 'support' }} accessibilityLabel="Support section: WhatsApp or call the store">
              <View style={styles.sectionToggleText}><Text style={styles.sectionToggleTitle}>Support</Text><Text style={styles.sectionToggleSub}>WhatsApp or call the store</Text></View>
              <Ionicons name={expandedSection === 'support' ? 'chevron-up' : 'chevron-down'} size={20} color={Colors.brand700} />
            </TouchableOpacity>
            {expandedSection === 'support' && (
            <>
            {/* ─── Store Help & Contact Card ─────────────────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Store & Customer Support</Text>
              <Text style={styles.cardSubtitle}>
                Need to add items, modify an order, or check timings?
              </Text>

              <View style={styles.supportButtons}>
                <TouchableOpacity
                  style={[styles.supportBtn, { backgroundColor: Colors.whatsapp }]}
                  onPress={() =>
                    Linking.openURL(
                      `whatsapp://send?phone=91${supportPhone}&text=Hi%20Anandhi%20Stores,%20I%20have%20a%20question%20regarding%20my%20order.`,
                    ).catch(() =>
                      Alert.alert('Error', 'WhatsApp is not installed.'),
                    )
                  }
                >
                  <Ionicons name="logo-whatsapp" size={18} color={Colors.white} />
                  <Text style={styles.supportBtnText} numberOfLines={1}>WhatsApp Store</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.supportBtn, { backgroundColor: Colors.brand700 }]}
                  onPress={() =>
                    Linking.openURL(`tel:${supportPhone}`).catch(() =>
                      Alert.alert('Error', 'Calling not supported.'),
                    )
                  }
                >
                  <Ionicons name="call-outline" size={18} color={Colors.white} />
                  <Text style={styles.supportBtnText} numberOfLines={1}>Call Store</Text>
                </TouchableOpacity>
              </View>
            </View>
            </>
            )}

            {/* ─── Logout Button ────────────────────────────────────────────── */}
            <View style={styles.logoutWrap}>
              <Button
                label="Log Out"
                variant="danger"
                onPress={handleLogout}
              />
            </View>
          </>
        )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
  loadingBox: {
    paddingVertical: 80,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
  },
  loadingText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  sectionToggle: {
    minHeight: 68,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  sectionToggleText: { flex: 1, minWidth: 0 },
  sectionToggleTitle: { color: Colors.ink, fontSize: FontSize.md, fontFamily: Fonts.bold },
  sectionToggleSub: { color: Colors.inkSoft, fontSize: FontSize.xs, fontFamily: Fonts.regular, marginTop: Spacing.xxs },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.brand700,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: FontSize.xl,
    color: Colors.white,
    fontFamily: Fonts.heavy,
  },
  profileDetails: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  profilePhone: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    backgroundColor: Colors.successSoft,
  },
  statusBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.success,
  },
  statusBadgeText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.successDark,
  },
  addressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  cardTitle: {
    flexShrink: 1,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  cardSubtitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginBottom: Spacing.md,
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    backgroundColor: Colors.brandSoft,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  gpsBtnText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  coordsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.infoSoft,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  coordsText: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  formGrid: {
    gap: Spacing.md,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  fieldLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  input: {
    minHeight: TouchTarget,
    backgroundColor: Colors.card,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.lineStrong,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.ink,
  },
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  saveBtnWrap: {
    marginTop: Spacing.lg,
  },
  supportButtons: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  supportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget + 4,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.button,
    gap: Spacing.sm,
  },
  supportBtnText: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  logoutWrap: {
    marginTop: Spacing.sm,
  },
  errorContainer: {
    paddingVertical: Spacing.lg,
  },
  gpsExplanation: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginBottom: Spacing.md,
    fontStyle: 'italic',
  },
});
