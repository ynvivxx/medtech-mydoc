import { registerRootComponent } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { createElement } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';

import App from './App';
import { LIQUID_THEME } from './src/theme/tokens';

function Root() {
  useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return createElement(
    SafeAreaProvider,
    null,
    createElement(
      SafeAreaView,
      { style: { flex: 1, backgroundColor: LIQUID_THEME.bgVoid } },
      createElement(StatusBar, { style: 'light' }),
      createElement(App),
    ),
  );
}

registerRootComponent(Root);
