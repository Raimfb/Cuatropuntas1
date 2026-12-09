/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./public/**/*.html", "./public/*.js"],
  theme: {
    extend: {
      colors: {
        primary: '#0E1A24',
        secondary: '#00B4F0',
        accent: '#00B4F0',
        'brand-black': '#05080B',
        'brand-slate': '#0E1A24',
        'brand-cyan': '#00B4F0',
        'brand-white': '#FFFFFF',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        serif: ['Playfair Display', 'serif'],
      }
    }
  },
  plugins: [],
}
