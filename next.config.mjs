export default {
  outputFileTracingRoot: process.cwd(),
  outputFileTracingExcludes: { '/*': ['**/.local/**'] },
  turbopack: { root: process.cwd() },
  async rewrites() {
    return {
      beforeFiles: [{ source: '/call/:path*', destination: '/api/call/:path*' }],
      afterFiles: [],
      fallback: [{ source: '/:file([^/]+\\.(?:js|css|html|xlsx))', destination: '/workspace-assets/:file' }],
    };
  },
};
