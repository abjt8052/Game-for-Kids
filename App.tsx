import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { LoadingOverlay } from './src/components/LoadingOverlay.tsx';
import { GrownUpsModal } from './src/screens/GrownUpsModal.tsx';
import { HomeScreen } from './src/screens/HomeScreen.tsx';
import { MapScreen } from './src/screens/MapScreen.tsx';
import { RewardScreen } from './src/screens/RewardScreen.tsx';
import { loadSpareMaps } from './src/services/storage.ts';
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
  const [spares, setSpares] = useState(0);

  // Only a grown-up ever sees the pre-fetch queue, so it is only counted when
  // the sheet opens.
  useEffect(() => {
    if (!grownUpsOpen) return;
    let cancelled = false;
    void loadSpareMaps().then((maps) => {
      if (!cancelled) setSpares(maps.length);
    });
    return () => {
      cancelled = true;
    };
  }, [grownUpsOpen, session.game.eventId]);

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
              onPlay={session.startDay}
              onOpenGrownUps={() => setGrownUpsOpen(true)}
            />
          ) : null}

          {session.phase === 'playing' ? (
            <MapScreen
              game={session.game}
              onAnswer={session.answer}
              onInteract={session.interact}
              onQuit={session.goHome}
            />
          ) : null}

          {session.phase === 'reward' ? (
            <RewardScreen
              game={session.game}
              stars={session.stars}
              progress={session.progress}
              childName={session.childName}
              onSurprise={session.surpriseMe}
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
          spares={spares}
          library={session.library}
          updating={session.updating}
          lastUpdate={session.lastUpdate}
          onUpdateContent={session.updateContent}
          onResetProgress={session.resetProgress}
        />

        <LoadingOverlay visible={session.busy} message={session.busyMessage} />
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
