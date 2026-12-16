import { buildCustomColorScheme } from 'themes/utils';

/** The "Gallery" color scheme: warm neutral glass that lets the artwork lead. */
const theme = buildCustomColorScheme({
    palette: {
        mode: 'dark',
        primary: {
            main: '#d9cfbf',
            dark: '#b8ad9b',
            light: '#ebe4d8',
            contrastText: '#16140f'
        },
        secondary: {
            main: '#ebe4d8',
            contrastText: '#16140f'
        },
        background: {
            default: '#0c0c0d',
            paper: '#1a1918'
        },
        text: {
            primary: '#f1ede6',
            secondary: 'rgba(241, 237, 230, 0.64)'
        },
        divider: 'rgba(255, 255, 255, 0.08)',
        action: {
            focus: 'rgba(255, 255, 255, 0.12)',
            hover: 'rgba(255, 255, 255, 0.06)'
        },
        Alert: {
            infoFilledBg: 'rgba(40, 38, 35, 0.9)',
            infoFilledColor: '#f1ede6'
        },
        AppBar: {
            defaultBg: 'rgba(16, 15, 14, 0.55)'
        },
        Button: {
            inheritContainedBg: 'rgba(255, 255, 255, 0.08)',
            inheritContainedHoverBg: 'rgba(255, 255, 255, 0.14)'
        },
        FilledInput: {
            bg: 'rgba(255, 255, 255, 0.05)'
        },
        SnackbarContent: {
            bg: 'rgba(30, 29, 27, 0.92)',
            color: '#f1ede6'
        }
    }
});

export default theme;
