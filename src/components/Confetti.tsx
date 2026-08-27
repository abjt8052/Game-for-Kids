import { Component, useEffect, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { colors, radius } from '../theme/tokens.ts';
// Deliberately extensionless: Metro picks `lottieView.web.ts` on web and
// `lottieView.ts` everywhere else.
import { LottieView } from './lottieView';

/**
 * Screen-wide confetti for a correct answer.
 *
 * The Lottie animation in `assets/lottie/confetti.json` is the intended
 * artwork. Because the celebration is the single most important piece of
 * feedback in the app, it is wrapped in an error boundary that falls back to a
 * pure Reanimated burst - if Lottie is missing or the animation fails to parse,
 * the child still gets a party rather than a blank screen.
 */

type BoundaryProps = { fallback: ReactNode; children: ReactNode };

class RenderBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type ConfettiProps = {
  /** Whether the celebration is on screen. */
  visible: boolean;
  /** Changes per celebration so the animation replays from the first frame. */
  token: number;
};

export function Confetti({ visible, token }: ConfettiProps) {
  if (!visible) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden>
      <RenderBoundary key={token} fallback={<FallbackConfetti />}>
        {LottieView ? (
          <LottieView
            source={require('../../assets/lottie/confetti.json')}
            autoPlay
            loop={false}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <FallbackConfetti />
        )}
      </RenderBoundary>
    </View>
  );
}

const PIECE_COLORS = [colors.primary, colors.success, colors.warning, '#FACC15', '#E879B9'];
const PIECE_COUNT = 28;

/** A deterministic spread so the burst looks scattered but never clumps. */
const PIECES = Array.from({ length: PIECE_COUNT }, (_, index) => ({
  index,
  xRatio: ((index * 37) % 100) / 100,
  driftRatio: (((index * 53) % 100) / 100 - 0.5) * 0.35,
  delay: (index % 7) * 55,
  duration: 1500 + ((index * 91) % 700),
  spin: (index % 2 === 0 ? 1 : -1) * (360 + ((index * 71) % 540)),
  size: 10 + (index % 4) * 3,
  color: PIECE_COLORS[index % PIECE_COLORS.length] as string,
}));

function FallbackConfetti() {
  const { width, height } = useWindowDimensions();

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {PIECES.map((piece) => (
        <ConfettiPiece key={piece.index} piece={piece} width={width} height={height} />
      ))}
    </View>
  );
}

type Piece = (typeof PIECES)[number];

function ConfettiPiece({ piece, width, height }: { piece: Piece; width: number; height: number }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      piece.delay,
      withTiming(1, { duration: piece.duration, easing: Easing.linear }),
    );
  }, [piece.delay, piece.duration, progress]);

  const startX = piece.xRatio * width;
  const drift = piece.driftRatio * width;

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: t === 0 ? 0 : 1 - Math.max(0, (t - 0.75) / 0.25),
      transform: [
        { translateX: startX + drift * t },
        { translateY: -60 + (height + 140) * t },
        { rotate: `${piece.spin * t}deg` },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.piece,
        { width: piece.size, height: piece.size * 1.6, backgroundColor: piece.color },
        animatedStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  piece: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: radius.md / 8,
  },
});
