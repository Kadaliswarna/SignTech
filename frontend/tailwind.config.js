/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#0B1F3A',
        teal: {
          DEFAULT: '#0E8F83',
          50: '#F0FDFA',
          600: '#0D7F74',
        },
        lavender: {
          DEFAULT: '#E9E5FF',
          600: '#6B5FD6',
        },
        mist: '#F6F7FB',
      },
    },
  },
  plugins: [],
}
