import type { LottieComponent } from './lottieView.ts';

export type { LottieProps, LottieComponent } from './lottieView.ts';

/**
 * Web build: no Lottie. `Confetti` renders its Reanimated fallback, which needs
 * no extra dependency and looks the same.
 */
export const LottieView: LottieComponent | null = null;
