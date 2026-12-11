import { registerRootComponent } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { createElement } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import App from './App';
import { ui } from './ui';

function Root() {
  return createElement(SafeAreaProvider, null,
    createElement(SafeAreaView, { style: ui.screen },
      createElement(StatusBar, { style: 'dark' }),
      createElement(App),
    ),
  );
}

registerRootComponent(Root);
