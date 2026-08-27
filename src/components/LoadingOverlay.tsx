import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, fontFamily, fontSize, radius, shadow, spacing } from '../theme/tokens.ts';
// Deliberately extensionless: Metro picks `lottieView.web.ts` on web and
// `lottieView.ts` everywhere else.
import { LottieView } from './lottieView';
import { RenderBoundary } from './RenderBoundary.tsx';

type LoadingOverlayProps = {
  visible: boolean;
  message: string;
};

/**
 * The blocking overlay shown while a surprise map is being generated.
 *
 * It covers the whole screen and swallows every touch on purpose: this is the
 * one moment the app cannot respond, and a child tapping into a dead UI learns
 * that tapping does nothing. Better to be honestly, visibly busy.
 */
export function LoadingOverlay({ visible, message }: LoadingOverlayProps) {
  if (!visible) return null;

  return (
    <View
      style={styles.overlay}
      // `auto` is the point: every touch stops here.
      pointerEvents="auto"
      accessibilityViewIsModal
      accessibilityLabel={message}
    >
      <View style={styles.card}>
        <View style={styles.animation}>
          <RenderBoundary fallback={<BouncingDots />}>
            {LottieView ? (
              <LottieView
                source={require('../../assets/lottie/loading.json')}
                autoPlay
                loop
                resizeMode="contain"
                style={styles.lottie}
              />
            ) : (
              <BouncingDots />
            )}
          </RenderBoundary>
        </View>
        <Text style={styles.message}>{message}</Text>
      </View>
    </View>
  );
}

const DOT_COLORS = [colors.primary, colors.success, colors.warning];

/** The no-Lottie version of the same three hopping dots. */
function BouncingDots() {
  return (
    <View style={styles.dots}>
      {DOT_COLORS.map((color, index) => (
        <Dot key={color} color={color} index={index} />
      ))}
    </View>
  );
}

function Dot({ color, index }: { color: string; index: number }) {
  const lift = useSharedValue(0);

  useEffect(() => {
    lift.value = withDelay(
      index * 160,
      withRepeat(
        withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 })),
        -1,
        false,
      ),
    );
  }, [index, lift]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -22 * lift.value }],
  }));

  return <Animated.View style={[styles.dot, { backgroundColor: color }, animatedStyle]} />;
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248, 250, 252, 0.94)',
  },
  card: {
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  animation: {
    width: 160,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lottie: {
    width: 160,
    height: 120,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
    height: 60,
  },
  dot: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
  },
  message: {
    fontFamily: fontFamily.rounded,
    fontSize: fontSize.body,
    fontWeight: '900',
    color: colors.text,
    textAlign: 'center',
  },
});
