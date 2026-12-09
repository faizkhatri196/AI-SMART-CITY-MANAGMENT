/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        darkBg: '#080c14',
        surface: '#0d1320',
        cyanGlow: '#22d3ee',
        purpleAccent: '#8b5cf6',
        alertRed: '#ef4444',
        warningAmber: '#f59e0b',
        successGreen: '#10b981',
      },
    },
  },
  plugins: [],
};
