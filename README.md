# UnGrid

Run the Sheetless workbook from the repository root with Node.js 24 or later.

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000. For development, run `npm run dev`.

The Next.js server stores local data in `.ungrid` under your home directory. To reuse the original preview database, set `SHEETLESS_DATA` to the existing `sheetless-stage1/Sheetless/.local` directory before starting the server.

For hosting, select the Next.js preset and use the repository root. The build serves the existing workbook, Excel editor, sample files and meeting interface. Saved projects use SQLite and rooms keep live connections in memory. For durable saves and meetings across requests, run one Node.js instance with a persistent `SHEETLESS_DATA` directory. Vercel functions use temporary per-instance storage by default. Set `SHEETLESS_PUBLIC_ORIGIN` to the public HTTPS origin when hosting behind a reverse proxy.
