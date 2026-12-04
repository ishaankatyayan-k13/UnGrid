export default {
  outputFileTracingRoot: process.cwd(),
  outputFileTracingExcludes: { '/*': ['**/.local/**'] },
  turbopack: { root: process.cwd() },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', destination: '/api/workspace?view=home' },
        { source: '/index.html', destination: '/api/workspace?view=home' },
        ...['excel', 'business'].flatMap(view => [
          { source: '/' + view + '.html', destination: '/api/workspace?view=' + view },
          { source: '/workspace-assets/' + view + '.html', destination: '/api/workspace?view=' + view },
        ]),
        { source: '/call/:path*', destination: '/api/call/:path*' },
        { source: '/sample-workbook.xlsx', destination: '/api/download-excel' },
        { source: '/workspace-assets/sample-workbook.xlsx', destination: '/api/download-excel' },
      ],
      afterFiles: [],
      fallback: [{ source: '/:file([^/]+\\.(?:js|css|html|xlsx))', destination: '/workspace-assets/:file' }],
    };
  },
};
