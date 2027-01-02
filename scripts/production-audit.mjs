// Run against npm run start with AI_PROVIDER=openai and no keys.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const origin = process.env.AUDIT_ORIGIN || "http://localhost:3000";
const home = await fetch(origin);
assert.equal(home.status, 200);
console.log("GET /", home.status);
for (const [name, expected] of Object.entries({
  "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer",
})) {
  assert.equal(home.headers.get(name), expected);
  console.log(name, home.headers.get(name));
}
const policy = home.headers.get("content-security-policy");
assert.match(policy, /frame-ancestors 'none'/);
console.log("content-security-policy", policy);
const health = await fetch(origin + "/api/health");
assert.equal(health.status, 200);
assert.equal(health.headers.get("cache-control"), "no-store");
const json = await health.json();
assert.equal(json.status, "ok");
console.log("GET /api/health", health.status, "no-store", JSON.stringify(json));

const valid = { message: "Build a salon website", optIn: true };
for (const [label, body, status] of [
  ["empty object", "{}", 400],
  ["short", JSON.stringify({ ...valid, message: "short" }), 400],
  ["no consent", JSON.stringify({ ...valid, optIn: false }), 400],
  ["oversized", " ".repeat(32768) + JSON.stringify(valid), 413],
  ["missing key", JSON.stringify(valid), 503],
]) {
  const res = await fetch(origin + "/api/analyze", { method: "POST", body, headers: { "Content-Type": "application/json" } });
  const result = await res.json();
  console.log("POST /api/analyze", label, Buffer.byteLength(body), "bytes", res.status, res.headers.get("cache-control"), JSON.stringify(result));
  assert.equal(res.status, status);
  assert.equal(res.headers.get("cache-control"), "no-store");
  if (status === 503) assert.equal(result.fallbackToManual, true);
}

const browser = await chromium.launch({ executablePath: process.env.BRIEFREADY_CHROMIUM ||
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined) });
try {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.location().url + " " + msg.text()); });
  page.on("pageerror", err => errors.push(err.message));
  page.on("requestfailed", req => errors.push(req.url()));
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", e => window.violations.push([e.violatedDirective,e.blockedURI,e.sourceFile,e.lineNumber,e.sample]));
    window.addEventListener("beforeprint", () => { window.printStarted = true; });
  });
  await page.goto(origin, { waitUntil: "networkidle" });
  const icon = await page.locator('link[rel="icon"]').first().getAttribute("href");
  assert.equal((await fetch(new URL(icon, origin))).status, 200);
  console.log("Linked icon HTTP 200");
  const button = name => page.getByRole("button", { name, exact: true });
  const mark = page.locator(".evidence-text mark");
  const count = () => page.locator('[aria-label="Readiness"] h3').innerText();
  assert.equal(await button("Try a sample").count(), 1);
  assert(await button("Try a sample").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await button("Try a sample").click();
  assert.equal(await mark.innerText(), "customers should book online");
  assert.equal(await page.getByRole("article").count(), 3);
  await button("Mobile layout").click();
  assert.equal(await mark.innerText(), "Should look good on phone");
  await button("Online booking").click();
  assert.equal(await mark.innerText(), "customers should book online");
  const card = page.getByRole("article").filter({ has: button("Online booking") });
  await card.getByRole("radio", { name: /Lean/ }).check();
  assert.match(await card.innerText(), /Proposed exclusion — needs client confirmation/);
  const approve = async item => {
    await item.getByRole("checkbox").check();
    await item.getByRole("button", { name: "Approve", exact: true }).click();
  };
  await approve(card);
  await page.getByRole("tab", { name: "Deliverables Checklist" }).click();
  const output = page.getByRole("tabpanel");
  assert.match(await output.innerText(), /Online booking/);
  const before = await count();
  await card.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Claim title").fill("Salon online booking");
  await button("Save changes").click();
  const after = await count();
  const [, resolved, total] = before.match(/^(\d+) of (\d+) checks resolved$/);
  assert.equal(after, (Number(resolved) - 1) + " of " + total + " checks resolved");
  assert(await button("1 edited claim needs re-approval").isVisible());
  assert.doesNotMatch(await output.innerText(), /booking/i);
  assert.match(await page.locator(".ledger").textContent(), /Claim Edited \(Approval Expired\)/);
  console.log("Chromium", browser.version(), "sample → both highlights → Option A → approve → edit", before, "→", after);
  console.log("1 edited claim needs re-approval; checklist cleared; ledger entry present");
  await approve(page.getByRole("article").filter({ has: button("Salon online booking") }));
  await button("Copy").click();
  await page.getByText("Copied to clipboard").waitFor();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clipboard, /- \[ \] Salon online booking/);
  await button("Print / Save Client PDF").click();
  await page.waitForFunction(() => window.printStarted);
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("button:visible, .ledger:visible, .workspace:visible, header:visible").count(), 0);
  const headings = await page.locator(".client-print h2:visible").allTextContents();
  assert.equal(headings.length, 4);
  assert.equal(await page.locator("body").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
  const pdf = await page.pdf({ path: process.env.AUDIT_PDF, format: "A4", printBackground: true });
  console.log("Clipboard readback matched. Print event, white background, hidden chrome,", pdf.length, "PDF bytes,", headings.join(" / "));
  await page.emulateMedia({ media: "screen" });
  await button("Reset / New Request").click();
  await button("Try a sample").waitFor();
  assert.equal(await mark.count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("briefready:session:v1")), null);
  await button("Boutique shop").click();
  assert.equal(await mark.innerText(), "add an online shop for sarees");
  assert.equal(await page.locator("input:checked,.ledger li").count(), 0);
  assert.doesNotMatch(await page.locator("body").innerText(), /Salon online booking/);
  // Use two affirmative quotes for the restore control. The shop request is a question.
  await button("Salon website").click();
  await approve(page.getByRole("article").first());
  await approve(page.getByRole("article").nth(1));
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await button("Approved").count(), 2);
  const downloading = page.waitForEvent("download");
  await button("Export session").click();
  const download = await downloading;
  const stream = await download.createReadStream();
  let raw = "";
  for await (const chunk of stream) raw += chunk.toString();
  const session = JSON.parse(raw);
  assert.equal(session.claims[0].approvalState, "approved");
  session.claims[0].exactQuote = "This line is invented.";
  page.on("dialog", dialog => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({
    name: download.suggestedFilename(), mimeType: "application/json", buffer: Buffer.from(JSON.stringify(session)),
  });
  await page.getByText("Needs Re-Approval", { exact: true }).nth(1).waitFor();
  assert.equal(await button("Approved").count(), 0);
  assert.doesNotMatch(await output.innerText(), /Online booking/);
  assert.doesNotMatch(await output.innerText(), /Mobile layout/);
  await button("Wipe Local Data").click();
  await button("Try a sample").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("briefready:session:v1")), null);
  console.log("Two approvals restored after reload. Export → forged quote → import expired both external approvals. Wipe cleared browser storage.");
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  console.log("Clean reset → boutique sample. 0 console errors, 0 page errors, 0 failed requests, 0 CSP violations.");
} finally {
  await browser.close();
}
