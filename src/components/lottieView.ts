import type { ReactNode } from 'react';

/**
 * The Lottie renderer, isolated behind a platform-resolved module.
 *
 * `lottie-react-native` pulls in a web-only package that this project does not
 * depend on, so the web build gets `lottieView.web.ts` (which exports nothing)
 * and falls back to the Reanimated confetti instead. Native builds get the real
 * thing from here.
 */

export type LottieProps = {
  source: unknown;
  autoPlay?: boolean;
  loop?: boolean;
  speed?: number;
  resizeMode?: 'cover' | 'contain' | 'center';
  style?: unknown;
};

export type LottieComponent = (props: LottieProps) => ReactNode;

export const LottieView: LottieComponent | null = (() => {
  try {
    const module = require('lottie-react-native') as { default?: unknown };
    return (module.default ?? null) as LottieComponent | null;
  } catch {
    // Missing native module: the caller falls back to its own animation.
    return null;
  }
})();
