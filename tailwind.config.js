/** @type {import('tailwindcss').Config} */
import plugin from 'tailwindcss/plugin'

export default {
  content: [
    "./index.html",
    "./src/**/*.{vue,js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Force consistent CJK-friendly UI font
        sans: ['"Microsoft YaHei"', 'sans-serif'],
      },
      colors: {
        cyber: {
          black: '#030712',      // deep night base
          dark: '#0a1324',       // primary panel base
          light: '#122138',      // card background
          text: '#9fb7d6',       // soft text
          'text-bright': '#e8f4ff',
        },
        neon: {
          blue: '#5be7ff',       // aurora teal
          pink: '#b388ff',       // aurora violet
          green: '#6af5c2',      // aurora mint
        }
      },
      backgroundImage: {
        'aurora-sky': "radial-gradient(circle at 20% 20%, rgba(91, 231, 255, 0.14), transparent 35%), radial-gradient(circle at 80% 10%, rgba(179, 136, 255, 0.18), transparent 30%), radial-gradient(circle at 30% 80%, rgba(106, 245, 194, 0.16), transparent 35%), linear-gradient(135deg, #030712 0%, #071021 30%, #0a1631 70%, #060b1a 100%)",
        'aurora-ribbon': "linear-gradient(120deg, rgba(91,231,255,0.25), rgba(179,136,255,0.2), rgba(106,245,194,0.25))",
        'aurora-mesh': "radial-gradient(circle at 10% 10%, rgba(91, 231, 255, 0.08), transparent 20%), radial-gradient(circle at 90% 20%, rgba(179, 136, 255, 0.07), transparent 25%), radial-gradient(circle at 20% 90%, rgba(106, 245, 194, 0.07), transparent 20%)",
      },
      boxShadow: {
        'neon-blue-inset': 'inset 0 0 18px -6px rgba(91, 231, 255, 0.4), 0 0 5px -2px rgba(91, 231, 255, 0.5)',
        'neon-pink-inset': 'inset 0 0 18px -6px rgba(179, 136, 255, 0.35), 0 0 5px -2px rgba(179, 136, 255, 0.4)',
        'neon-blue-glow': '0 0 18px rgba(91, 231, 255, 0.4), 0 0 35px rgba(179, 136, 255, 0.3)',
        'aurora-card': '0 10px 30px rgba(0,0,0,0.45), 0 0 40px rgba(91, 231, 255, 0.08), 0 0 60px rgba(179, 136, 255, 0.08)',
      },
      animation: {
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'light-flow': 'lightFlow 20s linear infinite',
        'aurora-shift': 'auroraShift 14s ease-in-out infinite',
      },
      keyframes: {
        lightFlow: {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '200% 50%' },
        },
        auroraShift: {
          '0%': { transform: 'translate3d(-10%, -5%, 0) scale(1)' },
          '50%': { transform: 'translate3d(8%, 6%, 0) scale(1.05)' },
          '100%': { transform: 'translate3d(-10%, -5%, 0) scale(1)' },
        },
      }
    },
  },
  plugins: [
    plugin(function({ addUtilities, theme }) {
      const neonUtilities = {
        '.border-neon-blue': {
          borderColor: theme('colors.neon.blue'),
          boxShadow: `0 0 5px ${theme('colors.neon.blue')}, inset 0 0 5px ${theme('colors.neon.blue')}`
        },
        '.text-neon-blue': {
          color: theme('colors.neon.blue'),
          textShadow: `0 0 5px ${theme('colors.neon.blue')}`
        },
        '.aurora-glow': {
          boxShadow: '0 0 22px rgba(91, 231, 255, 0.25), 0 0 40px rgba(179, 136, 255, 0.2)'
        }
      }
      addUtilities(neonUtilities)
    })
  ],
}
