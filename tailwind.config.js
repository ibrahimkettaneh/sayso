/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.tsx", "./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        background: "#f8f7f3",
        foreground: "#192d28",
        primary: { DEFAULT: "#27594c", foreground: "#ffffff" },
        secondary: { DEFAULT: "#e9eee7", foreground: "#27594c" },
        muted: { DEFAULT: "#f0efea", foreground: "#69756f" },
        border: "#dedfd6",
        input: "#dedfd6",
        card: { DEFAULT: "#ffffff", foreground: "#192d28" },
        destructive: { DEFAULT: "#b54134", foreground: "#ffffff" },
        accent: { DEFAULT: "#e4eee8", foreground: "#27594c" },
        ring: "#42836d",
      },
      borderRadius: { lg: "18px", md: "12px", sm: "8px" },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
