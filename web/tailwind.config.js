/** @type {import('tailwindcss').Config} */
module.exports = {
  content: { relative: true, files: ["./index.html", "./src/**/*.{ts,tsx}"] },
  theme: {
    extend: {
      // A phone on its side has short tiles: the picture goes beside the label.
      screens: { short: { raw: "(max-height: 519px)" } },
    },
  },
  plugins: [],
};
