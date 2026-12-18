/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        night: '#0f1012',
        panel: '#17181b',
        raised: '#1f2024',
        line: '#2c2d31',
        chalk: '#efeae0',
        dim: '#a19e96',
        faint: '#66645f',
        ball: '#ff6b2c',
        led: '#ffb547',
        wood: '#c98c52',
      },
      fontWeight: { 500: '500', 600: '600', 700: '700', 800: '800' },
      fontFamily: {
        display: ['"Barlow Condensed"', '"Arial Narrow"', 'sans-serif'],
        sans: ['Barlow', '-apple-system', '"Segoe UI"', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
