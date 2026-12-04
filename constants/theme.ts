/**
 * Design tokens — taken from vamsee.tech (paper / ink / burnt orange, hard shadows).
 */
const LIGHT = {
  paper: '#f5efe6',
  paper2: '#ece3d4',
  card: '#fbf8f2',
  ink: '#191614',
  body: '#191614c7',
  mute: '#1916148f',
  line: '#19161424',
  accent: '#c8603a',
  accentD: '#a34a28',
  accentL: '#f08a5d',
  accentLight: '#f6d9cb',
  accentMuted: '#fbede5',
  teal: '#2f6f6a',
  tealLight: '#cfe6df',
  mint: '#7cc9b2',
  gold: '#e3a72f',
  night: '#151311',
  shadow: '#191614',
};


/** Always the paper + burnt-orange look, whatever the phone's dark-mode setting. */
export const C = LIGHT;

export const F = {
  display: 'Anton_400Regular',
  cond: 'BarlowCondensed_700Bold',
  body: 'Inter_400Regular',
  bodyBold: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoBold: 'JetBrainsMono_700Bold',
  hand: 'Caveat_400Regular',
};

export const BW = 2.5;
export const R = { card: 16, btn: 12, chip: 8, badge: 4 };
export const SH = {
  card: `5px 6px 0 ${C.shadow}`,
  btn: `4px 5px 0 ${C.shadow}`,
  sm: `3px 4px 0 ${C.shadow}`,
  pressed: `1px 1px 0 ${C.shadow}`,
};
