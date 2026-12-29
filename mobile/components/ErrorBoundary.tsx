// components/ErrorBoundary.tsx — Global React Error Boundary with friendly fallback
import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, TouchTarget } from '../theme';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log to console or external crash reporting if needed
    console.error('ErrorBoundary caught an unhandled error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <View style={styles.container}>
          <View style={styles.content}>
            <View style={styles.iconCircle}>
              <Ionicons name="alert-circle-outline" size={36} color={Colors.danger} />
            </View>

            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.message}>
              An unexpected error occurred. Don't worry, your data is safe.
            </Text>

            {this.state.error?.message ? (
              <View style={styles.detailsBox}>
                <Text style={styles.detailsText} numberOfLines={3}>
                  {this.state.error.message}
                </Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={styles.retryButton}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={this.handleReset}
            >
              <Text style={styles.retryButtonText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  content: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.xxl,
    alignItems: 'center',
    ...Shadow.elevated,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.chip,
    backgroundColor: Colors.dangerSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: FontSize.xl,
    lineHeight: 32,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  message: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.lg,
  },
  detailsBox: {
    width: '100%',
    backgroundColor: Colors.dangerSoft,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.dangerLine,
    marginBottom: Spacing.lg,
  },
  detailsText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.dangerDark,
    textAlign: 'center',
  },
  retryButton: {
    width: '100%',
    backgroundColor: Colors.brand700,
    minHeight: 52,
    paddingVertical: Spacing.md,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
});
