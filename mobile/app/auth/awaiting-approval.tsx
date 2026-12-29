// app/auth/awaiting-approval.tsx — Screen for pending customers
// Shown after registration until admin approves the account.
// RouteGuard redirects here automatically when status === 'pending'.
import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '../../hooks/useSession';
import { listenUser } from '../../services/users';
import { logout } from '../../services/auth';
import { Colors, FontSize, Spacing, Fonts, Radius, TouchTarget, Shadow } from '../../theme';

export default function AwaitingApprovalScreen() {
  const { uid, name, phone, setSession, clearSession } = useSession();

  // The root SessionMonitor owns approval, blocking and reset invalidation.

  const handleLogout = async () => {
    await logout();
    clearSession();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.iconCircle}>
          <Ionicons name="hourglass-outline" size={40} color={Colors.warningDark} />
        </View>
        <Text style={styles.title}>Awaiting approval</Text>
        <Text style={styles.body}>
          Hi <Text style={styles.bold}>{name}</Text>, your account is pending review.
          {'\n\n'}
          The store will verify your details and approve your account shortly.
          Once approved you can start ordering — no action needed from you!
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Registered phone</Text>
          <Text style={styles.cardValue}>{phone}</Text>
        </View>

        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn} accessibilityRole="button">
          <Text style={styles.logoutTxt}>Sign out</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:        { flex: 1, backgroundColor: Colors.bg },
  container:   { flex: 1, padding: Spacing.xl, justifyContent: 'center', alignItems: 'center' },
  iconCircle:  { width: 88, height: 88, borderRadius: Radius.chip, backgroundColor: Colors.warningSoft, borderWidth: 1, borderColor: Colors.warningLine, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xl },
  title:       { fontSize: FontSize.xl, fontFamily: Fonts.heavy, color: Colors.brand900, lineHeight: 32, marginBottom: Spacing.lg, textAlign: 'center' },
  body:        { fontSize: FontSize.sm, fontFamily: Fonts.regular, color: Colors.inkSoft, textAlign: 'center', lineHeight: 24, marginBottom: Spacing.xl },
  bold:        { fontFamily: Fonts.medium, color: Colors.ink },
  card:        { backgroundColor: Colors.card, borderRadius: Radius.card, borderWidth: 1, borderColor: Colors.line, padding: Spacing.lg, width: '100%', marginBottom: Spacing.xl, alignItems: 'center', ...Shadow.card },
  cardLabel:   { fontSize: FontSize.xs, fontFamily: Fonts.medium, color: Colors.inkSoft, marginBottom: Spacing.xs, textTransform: 'uppercase', letterSpacing: 0.8 },
  cardValue:   { fontSize: FontSize.lg, fontFamily: Fonts.heavy, color: Colors.brand900 },
  logoutBtn:   { minHeight: TouchTarget, paddingHorizontal: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  logoutTxt:   { fontSize: FontSize.md, fontFamily: Fonts.bold, color: Colors.dangerDark },
});
