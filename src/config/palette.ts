// The project palette.
// The first nine tokens are the brief's palette, with `pine` brightened on
// request from the brief's #164B35. The three fog tones are derived (see
// docs/SPECS.md section 8.11) and still need on-device approval.

export const C = {
  // opening palette — from the brief, verbatim
  midnight:    '#081525',
  winterDeep:  '#12273E',
  winterMuted: '#243B54',
  snow:        '#F6F1E7',
  // later palette — from the brief, except `pine`
  amber:       '#B18B58',
  gold:        '#E8C580',
  cream:       '#F4DFB1',
  pine:        '#2A8A5E',
  red:         '#A62938',
  // V2 expanded palette
  lavender:      '#8B7AC8',
  twilight:      '#7065A8',
  auroraTeal:    '#70C4B5',
  crimson:       '#B52B3E',
  festiveGreen:  '#26734D',
  ornamentGold:  '#EBC65B',
  winterSky:     '#8AC9E8',
  // derived darks — NOT in the brief; see §8.11. Must be approved on-device.
  fogCool:     '#0E1E30',
  fogMid:      '#1B3148',
  fogWarm:     '#2A2018',
} as const;
