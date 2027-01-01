// Two separate browsers share a sync code: what one adds to the cart, the other must show.
import { chromium } from "playwright";
const site = "http://localhost:8766/";
const code = "ci-" + Date.now();
const browser = await chromium.launch();
try {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  for (const page of [a, b]) {
    await page.goto(site + "index.html#sync=" + code);
    await page.getByTestId("sync-status").getByText("Synced").waitFor();
  }
  await a.locator('[data-add="1"]').first().click();
  await b.locator("#cart-count").getByText("1").waitFor({ timeout: 20000 });
  await b.goto(site + "cart.html");
  await b.getByText("Noise-cancelling Headphones").first().waitFor();
  const c = await (await browser.newContext()).newPage();
  await c.goto(site + "index.html");
  await c.getByTestId("sync-status").getByText("Off").waitFor();
  console.log("::notice title=Passed::web cart sync");
} catch (e) {
  console.log("::error title=Failed web sync::" + String(e.message).replace(/\s+/g, " ").slice(0, 900));
  process.exitCode = 1;
} finally {
  await browser.close();
}
