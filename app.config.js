// The web build is served from a sub-path (GitHub Pages); everything else uses app.json as is.
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    ...(process.env.SAYSO_BASE_URL ? { baseUrl: process.env.SAYSO_BASE_URL } : {}),
  },
});
