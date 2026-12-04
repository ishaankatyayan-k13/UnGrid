import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const port = 4438,
  base = process.env.SHEETLESS_TEST_URL || "http://127.0.0.1:" + port;
const child = process.env.SHEETLESS_TEST_URL ? null : spawn(process.execPath, ["preview.mjs"], {
  windowsHide: true,
  stdio: "ignore",
  env: {
    ...process.env,
    PORT: String(port),
    SHEETLESS_DATA: await mkdtemp(join(tmpdir(), "sheetless-excel-")),
  },
});
let browser;
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  let step = "startup";
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error("Page error at", step, e.message);
  });
  await page.goto(base);
  await page.keyboard.press("F10");
  await page.locator("#sheetlessDeck").getByRole("menuitem", { name: "Formulas" }).click();
  await page.locator("#deckRibbon").getByRole("menuitem", { name: "Function library" }).click();
  const frame = page.frameLocator("#excelFrame");
  try {
    await frame.locator("#search").fill("SUM");
    const count = await frame.locator("#count").innerText();
    assert.ok(Number(count.match(/of (\d+)/)?.[1]) > 200, count);
    await frame.getByRole("button", { name: "SUM", exact: true }).click();
    const syntax = await frame
      .locator("#functions tr")
      .filter({ has: frame.getByRole("button", { name: "SUM", exact: true }) })
      .innerText();
    assert.match(syntax, /number/i);
    step = "formula entry";
    await frame.locator("#expression").fill("=SUM(E2:E3)");
    await frame.locator("#insert").click();
    step = "apply workbook";
    await frame.locator("#back").click();
    await page
      .locator("#excelFrame")
      .waitFor({ state: "detached", timeout: 18000 });
    assert.equal(
      await page.evaluate(() => window.sheetlessExcel.read().sheet.headers[0]),
      "120.5",
    );
    step = "reopen workbook";
    await page.keyboard.press("F10");
    await page.locator("#sheetlessDeck").getByRole("menuitem", { name: "Formulas" }).click();
    await page.locator("#deckRibbon").getByRole("menuitem", { name: "Excel workbook" }).click();
    await frame.locator("#referenceButton").click();
    await frame.locator("#reference").waitFor();
    assert.equal(
      await frame.locator("#expression").inputValue(),
      "=SUM(E2:E3)",
      await frame.locator("#target").innerText(),
    );
    await frame.locator("#reference [data-close]").click();
    await frame.locator("#commandsButton").click();
    await frame.locator("#commandSearch").fill("Go to cell");
    page.once("dialog", (d) => d.accept("D1:E4"));
    await frame.getByRole("button", { name: "Go to cell or range" }).click();
    await frame.locator("#charts").click();
    await frame.locator("#newChart").click();
    await frame.locator("#chartDialog canvas").waitFor();
    assert.match(
      await frame.locator("#chartDialog output").innerText(),
      /3 values/,
    );
    await frame.locator("#chartDialog [data-close]").click();
    step = "download";
    const download = page.waitForEvent("download");
    await frame.locator("#exportFile").click();
    const dl = await download;
    assert.ok(dl.suggestedFilename().endsWith(".xlsx"));
    const stream = await dl.createReadStream(),
      chunks = [];
    for await (const part of stream) chunks.push(part);
    const bytes = Buffer.concat(chunks);
    assert.equal(
      await page.evaluate((base64) => {
        const book = XLSX.read(base64, { type: "base64" });
        return book.Sheets[book.SheetNames[0]].A1.f;
      }, bytes.toString("base64")),
      "SUM(E2:E3)",
    );
    page.on("dialog", (d) => d.accept());
    step = "import";
    await frame
      .locator("#file")
      .setInputFiles({
        name: "Roundtrip.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: bytes,
      });
    await frame.getByText("Opened Roundtrip.xlsx").waitFor();
    step = "apply workbook";
    await frame.locator("#back").click();
    await page.locator("#excelFrame").waitFor({ state: "detached" });
    assert.equal(
      await page.evaluate(() => window.sheetlessExcel.read().sheet.headers[0]),
      "120.5",
    );
    step = "undo";
    await page.keyboard.press("F10");
    await page.locator("#sheetlessDeck").getByRole("menuitem", { name: "Home" }).click();
    await page.locator("#deckRibbon").getByRole("menuitem", { name: "Undo" }).click();
    assert.equal(
      await page.evaluate(() => window.sheetlessExcel.read().sheet.headers[0]),
      "120.5",
    );
    assert.deepEqual(errors, []);
    await page.locator("#sheetlessDeck").getByRole("menuitem", { name: "File" }).click();
    await page.locator("#deckRibbon").getByRole("menuitem", { name: "Save / Projects" }).click();
    await page.getByLabel("project name").fill("Formula test");
    await page
      .getByRole("button", { name: "Save project", exact: true })
      .click();
    await page.getByRole("button", { name: /^Formula test ·/ }).waitFor();
    await page.reload();
    await page.keyboard.press("F10");
    await page.locator("#sheetlessDeck").getByRole("menuitem", { name: "File" }).click();
    await page.locator("#deckRibbon").getByRole("menuitem", { name: "Save / Projects" }).click();
    await page.getByRole("button", { name: /^Formula test ·/ }).click();
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    const saved = await page.evaluate(() => window.sheetlessExcel.read().excel);
    assert.equal(
      saved.book.sheets[saved.active].cellData[0][0].f,
      "=SUM(E2:E3)",
    );
    console.log(
      "Passed editor calculation, reference, apply/reopen, XLSX formula round trip and undo. " +
        count,
    );
  } catch (e) {
    console.error(
      "Workbook status:",
      await frame
        .locator("#msg")
        .textContent({ timeout: 2000 })
        .catch(() => ""),
    );
    throw e;
  }
} finally {
  await browser?.close();
  child?.kill();
}
