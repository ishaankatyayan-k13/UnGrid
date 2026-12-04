# Sheetless
A spreadsheet workspace for small shops, with reversible commands and an integrated meeting room.

## Open the preview
Run the Node preview below. Open **Call room**, enter your name, and choose **Start meeting**. Open **People → Copy invite** and join from another browser window on the same computer. The staged Call Room uses the Node server for its authenticated event stream. The previously published hosted preview is a separate build.

## Run from source
Use Node.js 24 or later. Extract all files together and run these commands from the project folder.

    npm ci
    npm start

Open the localhost URL printed by the server. It starts on port 4180 by default. Set PORT to use another port. The local preview uses a separate account for each browser cookie, so clearing cookies changes the local identity. Hosted projects are scoped to the signed-in user's stable platform identity. The local server writes encrypted payloads, its key, and index metadata under .local. Protect this directory with your operating system account. Downloaded files are ordinary unencrypted documents.

## Try the workspace

### Excel workbook

Open **Excel workbook** for the multi-sheet editor. **Commands** searches common editing, formatting, data and worksheet actions. The ribbon also offers tables, conditional formatting, validation, filters, sorting and find/replace. **Formula table** lists the functions registered by the calculation engine and shows their syntax, purpose and editable examples. **Excel basics** covers references, ranges, formulas, formatting and keyboard shortcuts.

For a quick check, open the sample workbook, select an empty cell and enter `=SUM(E2:E3)`. The result is **120.5**. To chart the sample, select **D1:E4**, then **Charts → Chart selected range**. Column and line charts use live cell values and can be downloaded as PNG.

**Apply & return** keeps the complete workbook in the current project and sends calculated values from the active sheet to the main workspace and Call Room. Use **Projects → Save project** to keep formulas, extra sheets, charts and workbook formatting across sessions. If you later change the workspace table, the editor opens those changes on an additional sheet and retains the earlier workbook. **Open XLSX** and **Download XLSX** transfer sheet names, values, formulas, merges and number formats. Sheetless charts, conditional formatting and validation rules are preserved in the Sheetless project. VBA, Power Query and desktop Excel add-ins are outside this editor's command set.

### Workspace examples
1. Preview “show only North region” on the sample. Apply it, then preview “total Amount by Customer”. Olive Market totals 171.00 and Alder Supply totals 128.00. Undo restores earlier views.
2. Import test/shop-orders.csv or the first worksheet of an XLSX workbook. Paste a tab-separated table through the same dialog. Run “clean Customer” and “sort Amount descending”. Excel import uses displayed cell text, reads cached formula results, and does not execute formulas.
3. Type “match customers with their orders”. Select a second file and a key on each side. Check the resulting rows before applying. Multiple lookup matches expand a row. Empty keys do not match. A saved recipe that uses a match includes the selected lookup data.
4. Use Saved projects to save a copy, then reopen it. Save applied commands under Recipes, import another file, and replay a recipe. A missing column stops the recipe before it changes your sheet.
5. Select the microphone, dictate a command, then preview the transcript. Recognition availability and audio processing depend on the browser. Select Appearance for a light or dark workspace and a typeface.
6. Export Excel, CSV, Word, or the current page as PNG. Formula-like text is escaped in CSV and Excel exports. Correctly typed negative numbers remain numeric.
7. Start a call with **Use waiting room** checked. Admit a guest from **People**, choose **Make host**, and confirm. The guest can now edit a selected cell through its value field. Send a chat linked to that cell. Click **Workspace** to use the rest of Sheetless during the meeting. Choose **Return to call** to reopen the shared workbook.

## Calls and data
| Stage | Run from the Sheetless directory | What to try |
|---|---|---|
| 1 | `npm run call:stage1` | Open the shared worksheet, resize the divider, switch layouts, open the workspace, and chat. This stage runs without a media provider. |
| 2 | `npm run call:stage2` | Configure LiveKit, then preview devices, publish camera/audio, share the sheet or a window, and promote a guest while connected. |
| 3 | `npm run call:stage3` | Grant per-person sheet access, annotate cells, install a palette or font, follow the owner, or turn on captions and recording. This is the default stage. |

For stages 2 and 3, set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in the server environment. An alternative for local development is the **call:local** launcher. It starts the official LiveKit executable with a fresh secret for each run and starts Sheetless. Set `LIVEKIT_BINARY` to the executable path or place `livekit-server` on PATH. The Windows test installation in this workspace uses:

    $env:LIVEKIT_BINARY = Join-Path $env:TEMP 'sheetless-livekit-test/livekit-server.exe'
    npm run call:local -- --stage=3

Use **L** to cycle layouts, **P** for mini, **M** for microphone, **V** for camera, **H** for hand, **C** for chat, and **Esc** for side by side. With the mobile grip focused, use the up/down arrows. On desktop, use the focused divider or the floating resize handle with the arrows. System PiP uses a separate document when supported, then tries video PiP, then in-page mini. Video-only PiP has browser-provided controls.

The app keeps one LiveKit Room per meeting. CSS positions the call panel, and Document PiP adopts that same panel. Server-sent events distribute chat, membership and workbook changes. The LiveKit data channel carries the owner's transient scroll position. The work-zone adapter is in `src/room-sheet.js`. `window.sheetlessRoomSource()` in `dist/book.js` supplies the workbook and commits meeting edits as one undoable change when the creator leaves. If the creator switched workbooks or edited the original independently, Sheetless downloads the meeting copy as CSV. The shared grid accepts up to 250 rows including headers and 52 columns.

Rooms, chat attachments and live transcripts are held in memory in one Node process. Reopening the stream gets a fresh authorized snapshot. Restarting Node clears active rooms. The SQLite table `call_audit` under `.local/preview.sqlite` records membership and moderation actions. The server checks the room credential and current role for each privileged request. Media tokens last two minutes. The local preview binds to loopback. A multi-device deployment needs an HTTPS application origin, authenticated hosting, shared room storage for multiple server instances, and a reachable LiveKit endpoint.

**Recording and captions.** Configure LiveKit Egress separately and set `SHEETLESS_RECORDING_DIR` to a private output directory on the Egress worker. The owner or a host can start recording after every admitted member consents. New admissions pause during recording. Recordings are accessible to the storage operator. The app serves no public recording URL. For captions, each speaker opts into browser speech recognition with their microphone enabled. Browser recognition can use the browser vendor's speech service. Active room members can read up to 1,000 recent finalized caption segments.

For a single-server HTTPS installation, set `SHEETLESS_PUBLIC_ORIGIN` to the exact public origin (for example `https://sheetless.example.com`). Put a TLS reverse proxy in front of the loopback Node listener, preserve the original Host header, and disable buffering for `/call/events`. Set `LIVEKIT_URL` to the secure media endpoint reachable by all participants. Room creation uses the browser's local account identity in this preview.

The hosted worker stores projects, recipes and meeting state in a private R2 binding named BUCKET. The backend derives project ownership from platform identity on each request. It checks meeting membership, participant tokens and the meeting owner on every privileged operation. Project versions are independent immutable saves, including applied steps and session history. Session undo is limited by browser memory. Save before closing the tab. Upload limits are 4 MB, 50,000 data rows and 256 columns. A preview shows up to 25 result rows.

## Command interpretation
The built-in interpreter supports filters, sorts, totals, trimming and guided matching without a model download or key. To use a local Ollama model with the preview, run Ollama with a downloaded text model, set SHEETLESS_MODEL to its name, then start the preview server. For the hosted worker, MODEL_ENDPOINT and MODEL_NAME support an operator-controlled Ollama-compatible service. Only command text and column names/types are sent to the model. The app validates structured actions and always asks for Apply. No hosted model endpoint is provisioned in this release.

## Verify
    npm test
    npm run build
    npm run test:call-browser

The browser test requires Chrome and `LIVEKIT_BINARY`. It launches isolated browser contexts with synthetic devices and shuts down its application and LiveKit processes afterward.

SheetJS Community Edition 0.20.3 is included for Excel imports. See SheetJS-LICENSE.txt.

## E-commerce business intelligence

Open **Business intelligence** from the workspace. Review the fictional demo or import Excel and CSV files, approve the quality report, then explore the 17 business modules. The Excel model is available in Data Management and in the samples folder. Setup, schemas, accounting definitions, module details and limitations are in [BUSINESS-INTELLIGENCE.md](BUSINESS-INTELLIGENCE.md).
