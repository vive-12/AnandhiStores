// app/auth/login.tsx — Unified login for customer and agent
// Admin has a separate PIN entry on the home screen (app/index.jsx kept for now;
// migrated to Firestore admin user in P4).
import React, { useState, useCallback } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity,
  KeyboardAvoidingView, ScrollView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../hooks/useSession';
import { loginWithPhone, prepareDevelopmentAccounts } from '../../services/auth';
import { getDemoCredentials } from '../../config/demoCredentials';
import { isValidPhone, isValidPin, normalisePhone } from '../../utils/compute';
import { AccountSupport } from '../../components/ui/AccountSupport';
import { Colors, FontSize, Spacing, Radius, Fonts, TouchTarget, Shadow } from '../../theme';

export default function LoginScreen() {
  const router          = useRouter();
  const { showToast }   = useToast();
  const { setSession }  = useSession();

  const [attempts, setAttempts] = useState(0);
  const [phone,      setPhone]      = useState('');
  const [pin,        setPin]        = useState('');
  const [phoneErr,   setPhoneErr]   = useState('');
  const [pinErr,     setPinErr]     = useState('');
  const [submitting, setSubmitting] = useState(false);
  const demoCredentials = getDemoCredentials();

  const validateInputs = useCallback(() => {
    let ok = true;
    const p = normalisePhone(phone);
    if (!isValidPhone(p)) { setPhoneErr('Enter a valid 10-digit mobile number'); ok = false; }
    else setPhoneErr('');
    if (!isValidPin(pin)) { setPinErr('PIN must be exactly 4 digits'); ok = false; }
    else setPinErr('');
    return ok;
  }, [phone, pin]);

  const handleLogin = useCallback(async () => {
    if (!validateInputs() || submitting) return;
    setSubmitting(true);
    try {
      const user = await loginWithPhone({ phone: normalisePhone(phone), pin });
      setSession(user);
      // RouteGuard in _layout handles redirect
    } catch (e: any) {
      setAttempts(e.attempts || 0);
      showToast(e.message ?? 'Login failed. Try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [phone, pin, submitting, validateInputs, setSession, showToast]);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.logoCircle}>
            <Ionicons name="storefront" size={36} color={Colors.white} />
          </View>
          <Text style={styles.title}>Anandhi Stores</Text>
          <Text style={styles.subtitle}>Sign in to your account</Text>
        </View>

        {/* Phone */}
        <View style={styles.field}>
          <Text style={styles.label}>Phone number</Text>
          <TextInput
            style={[styles.input, phoneErr ? styles.inputErr : null]}
            testID="login-phone"
            placeholder="9xxxxxxxxx"
            placeholderTextColor={Colors.inkMuted}
            keyboardType="phone-pad"
            maxLength={10}
            value={phone}
            onChangeText={v => { setPhone(v); setPhoneErr(''); }}
            returnKeyType="next"
            autoComplete="tel"
            accessibilityLabel="Phone number, 10 digits"
          />
          {phoneErr ? <Text style={styles.errTxt}>{phoneErr}</Text> : null}
        </View>

        {attempts >= 3 && <AccountSupport />}
        {/* PIN */}
        <View style={styles.field}>
          <View style={styles.pinLabelRow}>
            <Text style={styles.label}>4-digit PIN</Text>
            <Text style={styles.pinProgressText}>
              {pin.length > 0 ? Array(Math.min(pin.length, 4)).fill('•').join(' ') + (pin.length < 4 ? ' ' + Array(4 - pin.length).fill('◯').join(' ') : '') : '• • • •'}
            </Text>
          </View>
          <TextInput
            style={[styles.input, pinErr ? styles.inputErr : null]}
            testID="login-pin"
            placeholder="• • • •"
            placeholderTextColor={Colors.inkMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            value={pin}
            onChangeText={v => { setPin(v); setPinErr(''); }}
            returnKeyType="done"
            onSubmitEditing={handleLogin}
            accessibilityLabel="4-digit PIN"
          />
          {pinErr ? <Text style={styles.errTxt}>{pinErr}</Text> : null}
        </View>

        {demoCredentials.length > 0 ? (
          <View style={styles.demoBox}>
            <Text style={styles.demoTitle}>Development test logins</Text>
            <Button label="Prepare named development accounts" variant="secondary" onPress={async () => { try { await prepareDevelopmentAccounts(); showToast('Vivek, Shivani and Suresh are ready. Existing PINs and order links were kept.', 'success'); } catch (e) { showToast(e instanceof Error ? e.message : 'Setup failed', 'error'); } }} />
            <Text style={styles.demoHint}>Tap a role to fill the phone and PIN fields.</Text>
            {demoCredentials.map(({ role, credential }) => (
              <TouchableOpacity
                key={role}
                testID={`login-demo-${role}`}
                style={styles.demoRow}
                onPress={() => {
                  setPhone(credential.phone);
                  setPin(credential.pin);
                  setPhoneErr('');
                  setPinErr('');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Fill ${role} test login`}
              >
                <Text style={styles.demoRole}>{role === 'agent' ? credential.name ?? 'Agent' : role[0].toUpperCase() + role.slice(1)}</Text>
                <Text style={styles.demoCredentials}>Phone {credential.phone}  ·  PIN {credential.pin}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        <View style={{ marginTop: Spacing.xl }}>
          <Button
            label="Sign in"
            testID="login-submit"
            onPress={handleLogin}
            loading={submitting}
            disabled={submitting}
          />
        </View>

        <TouchableOpacity
          onPress={() => router.push('/auth/register')}
          style={styles.link}
          accessibilityRole="button"
          accessibilityLabel="New customer? Create account"
        >
          <Text style={styles.linkTxt}>New customer? <Text style={styles.linkBold}>Create account</Text></Text>
        </TouchableOpacity>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex:       { flex: 1, backgroundColor: Colors.bg },
  container:  { flexGrow: 1, padding: Spacing.xl, justifyContent: 'center' },
  header:     { alignItems: 'center', marginBottom: Spacing.xl },
  logoCircle: { width: 72, height: 72, borderRadius: Radius.card, backgroundColor: Colors.brand700, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md, ...Shadow.elevated },
  title:      { fontSize: FontSize.xl, lineHeight: 32, fontFamily: Fonts.heavy, color: Colors.brand900, textAlign: 'center' },
  subtitle:   { fontSize: FontSize.sm, fontFamily: Fonts.regular, color: Colors.inkSoft, marginTop: Spacing.xs, textAlign: 'center' },
  field:      { marginBottom: Spacing.lg },
  label:      { fontSize: FontSize.sm, fontFamily: Fonts.medium, color: Colors.ink, marginBottom: Spacing.xs },
  input: {
    height: 52,
    borderWidth: 1.5,
    borderColor: Colors.lineStrong,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.lg,
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    backgroundColor: Colors.card,
  },
  inputErr:   { borderColor: Colors.danger, backgroundColor: Colors.dangerSoft },
  errTxt:     { fontSize: FontSize.xs, fontFamily: Fonts.regular, color: Colors.dangerDark, marginTop: Spacing.xs },
  adminLink:  { marginTop: Spacing.lg, minHeight: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  adminLinkTxt: { fontSize: FontSize.sm, fontFamily: Fonts.medium, color: Colors.brand700 },
  link:       { marginTop: Spacing.sm, minHeight: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  linkTxt:    { fontSize: FontSize.sm, fontFamily: Fonts.regular, color: Colors.inkSoft },
  linkBold:   { fontFamily: Fonts.bold, color: Colors.brand700 },
  demoBox:    { marginTop: Spacing.lg, padding: Spacing.md, borderRadius: Radius.button, backgroundColor: Colors.brandSoft, borderWidth: 1, borderColor: Colors.brandLine, gap: Spacing.xs },
  demoTitle:  { fontSize: FontSize.sm, fontFamily: Fonts.bold, color: Colors.brand900 },
  demoHint:   { fontSize: FontSize.xs, fontFamily: Fonts.regular, color: Colors.inkSoft, marginTop: Spacing.xxs, marginBottom: Spacing.xs },
  demoRow:    { minHeight: TouchTarget, justifyContent: 'center', paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.brandLine },
  demoRole:   { fontSize: FontSize.sm, fontFamily: Fonts.medium, color: Colors.brand700 },
  demoCredentials: { fontSize: FontSize.xs, fontFamily: Fonts.regular, color: Colors.ink, marginTop: Spacing.xxs },
  pinLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xs },
  pinProgressText: { fontSize: FontSize.xs, fontFamily: Fonts.medium, color: Colors.brand700, letterSpacing: 2 },
});
