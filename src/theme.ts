import { alpha, createTheme, type Components, type Theme } from '@mui/material/styles';

const finePointer = '@media (hover: hover) and (pointer: fine)';
const touchPointer = '@media (hover: none), (pointer: coarse)';
const interactionDuration = 'var(--bw-interaction-duration)';

const circularFeedback = {
  borderRadius: '50%',
  transition: `background-color ${interactionDuration} ease, scale ${interactionDuration} ease-out`,
  [finePointer]: {
    '&:not(.Mui-disabled):hover': {
      backgroundColor: 'var(--bw-accent-soft)',
    },
  },
  '&:not(.Mui-disabled):is(:active, [data-bw-pressed])': {
    backgroundColor: 'color-mix(in srgb, var(--bw-accent) 24%, transparent)',
    scale: 'var(--bw-press-scale-icon)',
    filter: 'none',
  },
};

const buttonFeedback = {
  transition: `background-color ${interactionDuration} ease, border-color ${interactionDuration} ease,
    color ${interactionDuration} ease, box-shadow ${interactionDuration} ease,
    filter ${interactionDuration} ease-out, opacity ${interactionDuration} ease-out, scale ${interactionDuration} ease-out`,
  [touchPointer]: {
    '&:hover': {
      '--variant-textBg': 'transparent',
      '--variant-outlinedBg': 'transparent',
    },
  },
  '&:not(.Mui-disabled):is(:active, [data-bw-pressed])': {
    scale: 'var(--bw-press-scale)',
  },
  '&.MuiButton-text:not(.Mui-disabled):is(:active, [data-bw-pressed])': {
    scale: 1,
    opacity: 0.72,
    filter: 'none',
  },
};

const interactions: Components<Theme> = {
  MuiButtonBase: {
    defaultProps: { disableRipple: true },
    styleOverrides: {
      root: {
        '&:focus-visible, &.Mui-focusVisible': {
          outline: '2px solid var(--bw-text)',
          outlineOffset: 3,
        },
        '&:not(.Mui-disabled):is(:active, [data-bw-pressed])': {
          filter: 'var(--bw-press-filter)',
        },
      },
    },
  },
  MuiButton: {
    styleOverrides: { root: buttonFeedback },
  },
  MuiIconButton: {
    defaultProps: { disableRipple: true },
    styleOverrides: { root: circularFeedback },
  },
  MuiCheckbox: {
    defaultProps: { disableRipple: true },
    styleOverrides: { root: circularFeedback },
  },
  MuiMenu: {
    styleOverrides: {
      paper: {
        backgroundColor: 'var(--bw-surface)',
        color: 'var(--bw-text)',
        '& .MuiListItemIcon-root': { color: 'var(--bw-text-muted)' },
      },
    },
  },
  MuiMenuItem: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 8,
        transition: `background-color ${interactionDuration} ease`,
        '&:focus-visible, &.Mui-focusVisible': { outlineOffset: -2 },
        [finePointer]: {
          '&:hover:not(.Mui-disabled, .Mui-selected)': { backgroundColor: 'var(--bw-accent-soft)' },
        },
        [touchPointer]: {
          '&:hover:not(.Mui-focusVisible, .Mui-selected)': { backgroundColor: 'transparent' },
          '&.Mui-selected:hover:not(.Mui-focusVisible)': {
            backgroundColor: alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity),
          },
        },
        '&:not(.Mui-disabled):is(:active, [data-bw-pressed])': {
          backgroundColor: 'var(--bw-accent-soft)',
          filter: 'none',
        },
      }),
    },
  },
};

export const interactionTheme = createTheme({ components: interactions });

const paletteMap = {
  light: {
    bg: '#f3f3f7',
    surface: '#ffffff',
    text: '#111111',
    textMuted: '#666666',
    accent: '#ff3b8d',
  },
  dark: {
    bg: '#050509',
    surface: '#181824',
    text: '#f5f5ff',
    textMuted: '#a0a0b5',
    accent: '#ff3b8d',
  },
} as const;

export function createAppTheme(mode: 'light' | 'dark') {
  const colors = paletteMap[mode] ?? paletteMap.light;

  const muiTheme = createTheme({
    shape: {
      borderRadius: 24,
    },
    palette: {
      mode: mode === 'dark' ? 'dark' : 'light',
      primary: { main: colors.accent },
      background: {
        default: colors.bg,
        paper: colors.surface,
      },
      text: {
        primary: colors.text,
        secondary: colors.textMuted,
      },
    },
    components: {
      ...interactions,
      MuiButton: {
        styleOverrides: {
          root: {
            ...buttonFeedback,
            borderRadius: 24,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            backgroundColor: colors.surface,
            borderRadius: 24,
          },
          notchedOutline: {
            borderColor: colors.textMuted,
          },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          root: {
            color: colors.textMuted,
            backgroundColor: colors.surface,
            padding: '0 6px',
            borderRadius: 8,
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          outlined: {
            '&.MuiInputLabel-shrink': {
              transform: 'translate(14px, -8px) scale(0.75)',
              backgroundColor: colors.surface,
              padding: '0 6px',
              borderRadius: 8,
            },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundColor: colors.surface,
            color: colors.text,
          },
        },
      },
      MuiCheckbox: {
        ...interactions.MuiCheckbox,
        styleOverrides: {
          root: {
            ...circularFeedback,
            color: colors.textMuted,
          },
        },
      },
    },
  });

  return { colors, muiTheme };
}
