/** Named colors, defined as variables in index.css, so that dark mode only changes those. */
const colors = [
    'surface', 'canvas', 'sunken', 'desk', 'line-soft', 'line', 'line-strong', 'ink', 'ink-soft', 'muted', 'subtle',
    'accent-soft', 'accent-wash', 'accent-line', 'accent-ink', 'warn-soft', 'warn-line', 'warn-ink',
    'danger-soft', 'danger-line', 'danger-ink', 'ok-ink',
];

/** @type {import('tailwindcss').Config} */
export default {
    darkMode: 'class',
    content: [
        "./index.html",
        "./components/**/*.{js,ts,jsx,tsx}",
        "./lib/**/*.{js,ts,jsx,tsx}",
        "./hooks/**/*.{js,ts,jsx,tsx}",
        "./App.tsx"
    ],
    theme: {
        extend: {
            colors: Object.fromEntries(colors.map((name) => [name, `rgb(var(--${name}) / <alpha-value>)`])),
        },
    },
    plugins: [],
}
