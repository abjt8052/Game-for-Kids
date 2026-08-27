import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { GrownUpsModal } from './src/screens/GrownUpsModal.tsx';
import { HomeScreen } from './src/screens/HomeScreen.tsx';
import { PuzzleScreen } from './src/screens/PuzzleScreen.tsx';
import { RewardScreen } from './src/screens/RewardScreen.tsx';
import { useDailySession } from './src/state/useDailySession.ts';
import { colors } from './src/theme/tokens.ts';

/**
 * Daily Discovery.
 *
 * Three screens and one modal, switched by a single `phase` value. A router
 * would add a back stack, and a back stack is one more thing a five-year-old
 * can get lost in.
 */
export default function App() {
  const session = useDailySession();
  const [grownUpsOpen, setGrownUpsOpen] = useState(false);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <View style={styles.content}>
          {session.phase === 'home' ? (
            <HomeScreen
              childName={session.childName}
              progress={session.progress}
              ready={session.ready}
              onPlay={session.startSession}
              onOpenGrownUps={() => setGrownUpsOpen(true)}
            />
          ) : null}

          {session.phase === 'playing' ? (
            <PuzzleScreen
              game={session.game}
              onAnswer={session.answer}
              onQuit={session.goHome}
            />
          ) : null}

          {session.phase === 'reward' ? (
            <RewardScreen
              game={session.game}
              stars={session.stars}
              progress={session.progress}
              childName={session.childName}
              onPlayAgain={session.startSession}
              onHome={session.goHome}
            />
          ) : null}
        </View>

        <GrownUpsModal
          visible={grownUpsOpen}
          onClose={() => setGrownUpsOpen(false)}
          childName={session.childName}
          onNameChange={session.updateName}
          settings={session.settings}
          onSettingsChange={session.updateSettings}
          game={session.game}
          progress={session.progress}
          onResetProgress={session.resetProgress}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
    paddingVertical: 8,
  },
});
