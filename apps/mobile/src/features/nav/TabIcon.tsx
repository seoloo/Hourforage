import { useEffect, useRef } from 'react';
import { Animated, Platform, type ColorValue } from 'react-native';
import { TAB_ICON } from '@/features/art/images';
import { NATIVE } from '@/features/scene/motion';
import { C, F } from '@/features/theme/theme';

// Bronze tiles: the picked tab is a gold tile with dark ink, the others dark wood.
const ACTIVE = C.stroke;
const INACTIVE = C.mute;

/**
 * On the iPhone home-screen app the bar must clear the home indicator. CSS env()
 * is the only reliable source there, so the web bar sizes itself with it
 * (at least 8px, so desktop browsers keep a little air too). Native keeps the
 * navigator's own safe-area handling.
 */
const BOTTOM_GAP = 'max(env(safe-area-inset-bottom), 8px)';
const webBarSize =
  Platform.OS === 'web'
    ? // CSS strings pass straight through react-native-web; RN's types only know numbers.
      ({ height: `calc(62px + ${BOTTOM_GAP})`, paddingBottom: BOTTOM_GAP } as unknown as { height: number; paddingBottom: number })
    : {};

/**
 * The same for the top: the home-screen app can report a 0 safe-area inset at
 * launch, and the header then hides under the status bar. On the web the header
 * takes the inset from CSS env() (64px is the web header's own height).
 */
const TOP_GAP = 'env(safe-area-inset-top, 0px)';
export const WEB_HEADER_INSET =
  Platform.OS === 'web'
    ? // CSS strings pass straight through react-native-web; RN's types only know numbers.
      {
        headerStatusBarHeight: TOP_GAP as unknown as number,
        headerHeight: `calc(64px + ${TOP_GAP})` as unknown as number,
      }
    : null;

/** Shared look for the tab screens: bronze header and tile tab bar, parchment pages, cross-fade between tabs. */
export const TAB_THEME = {
  headerStyle: {
    backgroundColor: C.head,
    borderBottomWidth: 2,
    borderBottomColor: C.gold,
    ...(WEB_HEADER_INSET ? { height: WEB_HEADER_INSET.headerHeight } : {}),
  },
  ...(WEB_HEADER_INSET ? { headerStatusBarHeight: WEB_HEADER_INSET.headerStatusBarHeight } : {}),
  headerTintColor: C.text,
  headerTitleStyle: { fontFamily: F.title, fontWeight: '800' as const },
  sceneStyle: { backgroundColor: '#efe6d4' },
  tabBarStyle: {
    backgroundColor: C.bg,
    borderTopWidth: 2,
    borderTopColor: C.gold,
    paddingTop: 6,
    paddingHorizontal: 9,
    ...webBarSize,
  },
  tabBarItemStyle: {
    marginHorizontal: 3,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.plate2,
    overflow: 'hidden' as const,
  },
  tabBarActiveBackgroundColor: C.tab,
  tabBarActiveTintColor: ACTIVE,
  tabBarInactiveTintColor: INACTIVE,
  tabBarLabelStyle: { fontFamily: F.body, fontWeight: '800' as const, fontSize: 10.5 },
  animation: 'fade' as const,
};

/** White silhouette icon (docs/ART_SPEC_IDLE.md) tinted by the tab state; it hops when its tab is picked. */
export function TabIcon({
  name,
  color,
  size,
  focused,
}: {
  name: keyof typeof TAB_ICON;
  color: ColorValue;
  size: number;
  focused: boolean;
}) {
  const v = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    if (!focused) {
      Animated.timing(v, { toValue: 0, duration: 150, useNativeDriver: NATIVE }).start();
      return;
    }
    v.setValue(0);
    Animated.spring(v, { toValue: 1, friction: 3, tension: 160, useNativeDriver: NATIVE }).start();
  }, [focused, v]);

  return (
    <Animated.Image
      source={TAB_ICON[name]}
      style={{
        width: size,
        height: size,
        tintColor: color,
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -6, -2] }) },
          { scale: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.3, 1.12] }) },
        ],
      }}
      resizeMode="contain"
    />
  );
}
