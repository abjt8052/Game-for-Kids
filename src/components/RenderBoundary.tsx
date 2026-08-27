import { Component, type ReactNode } from 'react';

type RenderBoundaryProps = {
  fallback: ReactNode;
  children: ReactNode;
};

/**
 * Swaps in a fallback if its children throw while rendering.
 *
 * Used around the two Lottie animations. Both are feedback a child is waiting
 * on - the celebration and the "finding something new" overlay - so neither is
 * allowed to fail into a blank screen.
 */
export class RenderBoundary extends Component<RenderBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
