import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import * as Font from 'expo-font';
import { Text } from 'react-native';

const FontContext = createContext(false);
export function FontsProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void Font.loadAsync({
      Fraunces700: require('../../assets/fonts/Fraunces-700.ttf'),
      Fraunces800: require('../../assets/fonts/Fraunces-800.ttf'),
      DMSans400: require('../../assets/fonts/DMSans-400.ttf'),
      DMSans500: require('../../assets/fonts/DMSans-500.ttf'),
      DMSans700: require('../../assets/fonts/DMSans-700.ttf'),
    }).then(() => { if (active) setReady(true); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <FontContext.Provider value={ready}>
    {failed ? <Text accessibilityLiveRegion="polite">Polices locales indisponibles : police système utilisée.</Text> : null}{children}
  </FontContext.Provider>;
}
export const useFontsReady = () => useContext(FontContext);
