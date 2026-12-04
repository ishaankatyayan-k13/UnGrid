# UnGrid

### Excel downloads and Chrome installation

Use **Download Excel** on the workspace or inside **Excel workbook** to save current data on your device. **Export** still offers the other formats. Under **Business intelligence → Data Management**, **Download Excel model** fetches the original public ecommerce model. If Chrome blocks a download, use **Download directly** for the model or **Save another way** where the browser offers native file saving or sharing. Chrome controls the destination and multiple-download permission.

The model retains every part of its original XLSX package. In the workbook editor, downloading an unchanged import before closing the editor also uses its original file. Rebuilt editor workbooks export formulas, cell values, number formats and merges. Advanced charts, conditional formatting, freeze panes and validation are not guaranteed for edited workbooks. Keep the source file when editing a workbook that depends on those features.

Serve the Next.js app over HTTPS. On a reverse proxy, overwrite the forwarded protocol header and set `SHEETLESS_PUBLIC_ORIGIN` to the exact public origin. Chrome shows **Install App** when installation is available. After the first online visit, offline navigation shows a reconnect page. The worker stores only the icons, two stylesheets and that page.

The public download API accepts a parameterless GET. Private workbook data stays on the device during export. Anyone with access to that open workbook can export its visible data, including contact columns. The server logs a pseudonymous identifier, date and filename for model downloads. SQLite limits model downloads to ten per rolling minute per session or peer address. Configure trusted proxy client addressing for your host to avoid grouping users behind one proxy. Keep real customer data out of the bundled sample.

The following browser checks were written for the previous preview and assume direct workbook access. For the authenticated root app, follow [the manual sign-in checks](docs/google-login.md#verify-with-a-real-google-account). With desktop Chrome installed, run the following commands in `sheetless-stage1/Sheetless`, using an isolated preview database for testing.

```powershell
npm ci
npm test
$env:SHEETLESS_TEST_URL = 'http://127.0.0.1:3000'
node test/download-browser.mjs
node test/excel-browser.mjs
```

The download suite exercises the rate limit. Allow a minute between runs. For a physical Android check, open the HTTPS site in Chrome, download the workbook twice, check its filename under Downloads, install the app, then switch to airplane mode and reopen it. Open the downloaded model in Excel, LibreOffice and Google Sheets and inspect its formulas, charts and formatting. Upload only the public model when testing a cloud spreadsheet service.

Run the Sheetless workbook from the repository root with Node.js 24 or later.

```sh
npm ci
npm run build
npm start
```

Use the HTTPS setup and Google credentials described in [Phase 1 Google sign-in](docs/google-login.md) to run the authenticated app locally.

The Next.js server stores local data in `.ungrid` under your home directory. To reuse the original preview database, set `SHEETLESS_DATA` to the existing `sheetless-stage1/Sheetless/.local` directory before starting the server.

For hosting, build from the repository root and run one Node.js instance with a persistent `SHEETLESS_DATA` directory. Accounts, sessions and saved projects use SQLite, and rooms keep live connections in memory. Configure the public HTTPS origin, Google callback and proxy as described in [Google sign-in deployment](docs/google-login.md#host-the-app).
