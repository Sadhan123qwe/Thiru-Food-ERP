import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { urlFor } from "../integration/urls";
import { E2E_DATABASE, E2E_URL, OWNER } from "./settings";

/**
 * One working day from purchase to sales handover, in the order the business does it.
 * The steps depend on each other, and stock is checked after every one.
 */
test.describe.configure({ mode: "serial" });

const WORKER = { name: "Kumar", username: "kumar", password: "kumar-password" };
const OTHER = { name: "Devi", username: "devi", password: "devi-password" };
const PHONE = { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true };

let ownerContext: BrowserContext;
let workerContext: BrowserContext;
let owner: Page;
let worker: Page;
let orderId: string;
const problems: string[] = [];

/** A tab whose errors are collected. */
async function watched(context: BrowserContext) {
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) problems.push(`${page.url()}: ${message.text()}`);
  });
  return page;
}
async function signIn(browser: Browser, user: { username: string; password: string }, options = {}) {
  const context = await browser.newContext({ baseURL: E2E_URL, locale: "en-IN", viewport: { width: 1360, height: 850 }, ...options });
  const page = await watched(context);
  await page.goto("/login");
  await page.getByLabel("Username").fill(user.username);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/dashboard/);
  return { context, page };
}
const shot = (page: Page, name: string) => (process.env.E2E_SHOTS ? page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true }) : undefined);
const dialog = (page: Page) => page.getByRole("dialog");
async function confirm(page: Page, open: string, action: string, reason?: string) {
  await page.getByRole("button", { name: open, exact: true }).first().click();
  if (reason) await dialog(page).getByRole("textbox").fill(reason);
  await dialog(page).getByRole("button", { name: action, exact: true }).click();
  await expect(dialog(page)).toBeHidden();
}
/** The store figure as the owner sees it. */
async function expectStore(quantity: string) {
  await owner.goto("/owner/inventory/raw-materials");
  await expect(owner.getByRole("row", { name: /Ragi flour/ })).toContainText(quantity);
}
/** Packets that may be sold, and packets that wait for the owner's approval. */
async function expectFinished(ready: number, waiting = 0) {
  await owner.goto("/owner/finished-goods");
  const cells = owner.getByRole("row", { name: /Ragi mix/ }).getByRole("cell");
  await expect(cells.nth(1)).toHaveText(String(ready));
  await expect(cells.nth(2)).toHaveText(String(waiting));
}
/** A date some days from now, as a date field wants it. */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
async function buy(kg: string, rate: string, expiryDate: string, supplierBatch: string) {
  await owner.goto("/owner/purchases/new");
  await owner.getByLabel(/^Supplier( \*)?$/).selectOption({ label: "Sri Traders" });
  await owner.getByLabel("Material", { exact: true }).selectOption({ label: "Ragi flour" });
  await owner.getByLabel("Quantity").fill(kg);
  await owner.getByLabel("Unit", { exact: true }).selectOption({ label: "kg" });
  await owner.getByLabel("Rate (₹)").fill(rate);
  await owner.getByLabel("Expiry date").fill(expiryDate);
  await owner.getByLabel("Supplier batch").fill(supplierBatch);
  await owner.getByRole("button", { name: "Post and add to stock" }).click();
  await owner.waitForURL(/purchases\/[0-9a-f-]{36}/);
}
/** No page may be wider than the phone. */
async function expectFits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), page.url()).toBeLessThanOrEqual(0);
}

test.beforeAll(async ({ browser }) => {
  ({ context: ownerContext, page: owner } = await signIn(browser, OWNER));
});
test.afterAll(async () => {
  await ownerContext?.close();
  await workerContext?.close();
});

test("a wrong password is refused and pages need a sign-in", async ({ page }) => {
  await page.goto("/owner/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Username").fill(OWNER.username);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toBeVisible();
  await shot(page, "01-login");
});

test("owner adds employees, supplier and material", async () => {
  await shot(owner, "02-dashboard-empty");
  await owner.goto("/owner/employees");
  for (const person of [WORKER, OTHER]) {
    await owner.getByRole("button", { name: "Add employee" }).first().click();
    await dialog(owner).getByLabel("Full name").fill(person.name);
    await dialog(owner).getByLabel("Username").fill(person.username);
    await dialog(owner).getByLabel("Password").fill(person.password);
    await dialog(owner).getByRole("button", { name: "Add employee" }).click();
    await expect(dialog(owner)).toBeHidden();
    await expect(owner.getByRole("row", { name: new RegExp(person.name) })).toBeVisible();
  }
  await owner.goto("/owner/teams");
  await owner.getByRole("button", { name: "Add team" }).first().click();
  await dialog(owner).getByLabel("Team name").fill("Morning team");
  await dialog(owner).getByLabel(WORKER.name).check();
  await dialog(owner).getByRole("button", { name: "Add team" }).click();
  await expect(dialog(owner)).toBeHidden();
  await expect(owner.getByRole("row", { name: /Morning team/ })).toContainText(WORKER.name);
  await owner.goto("/owner/suppliers");
  await owner.getByRole("button", { name: "Add supplier" }).first().click();
  await dialog(owner).getByLabel("Supplier name").fill("Sri Traders");
  await dialog(owner).getByRole("button", { name: "Add supplier" }).click();
  await expect(owner.getByRole("row", { name: /Sri Traders/ })).toBeVisible();

  await owner.goto("/owner/inventory/raw-materials");
  await owner.getByRole("button", { name: "Add material" }).first().click();
  await dialog(owner).getByLabel("Material name").fill("Ragi flour");
  await dialog(owner).getByLabel("Low-stock level").fill("2");
  await dialog(owner).getByRole("button", { name: "Add material" }).click();
  await expect(dialog(owner)).toBeHidden();
  await expect(owner.getByRole("row", { name: /Ragi flour/ })).toContainText("Out of stock");
});

test("two purchases of the same material stay two batches", async () => {
  await buy("7", "60", inDays(200), "LATE-7");
  await expect(owner.getByText("₹420.00").first()).toBeVisible();
  await shot(owner, "02b-purchase");
  await buy("3", "70", inDays(20), "SOON-3");
  await expectStore("10 kg");
  await owner.goto("/owner/inventory/batches");
  const late = owner.getByRole("row", { name: /LATE-7/ }), soon = owner.getByRole("row", { name: /SOON-3/ });
  await expect(late).toContainText("7 kg");
  await expect(late).toContainText("₹420.00");
  await expect(soon).toContainText("3 kg");
  await expect(soon).toContainText("₹210.00");
  await expect(soon).toContainText("Expires soon");
  await shot(owner, "02c-batches");
});

test("owner creates a product and its recipe", async () => {
  await owner.goto("/owner/products");
  await owner.getByRole("button", { name: "Add product" }).first().click();
  await dialog(owner).getByLabel("Product name").fill("Ragi mix");
  await dialog(owner).getByLabel("Packet size").fill("250");
  await dialog(owner).getByRole("button", { name: "Add product" }).click();
  await expect(dialog(owner)).toBeHidden();
  await owner.getByRole("link", { name: "Ragi mix" }).click();
  await owner.waitForURL(/products\/[0-9a-f-]{36}/);
  await owner.getByRole("link", { name: /recipe/i }).last().click();
  await owner.waitForURL(/recipes\/new/);
  await owner.getByLabel("Ingredient", { exact: true }).selectOption({ label: "Ragi flour" });
  await owner.getByLabel("Quantity", { exact: true }).fill("200");
  await owner.getByLabel("Preparation").fill("Sieve the flour twice.");
  await owner.getByRole("button", { name: "Save and activate" }).click();
  await owner.waitForURL(/recipes\/[0-9a-f-]{36}/);
  await expect(owner.getByText("Active", { exact: true }).first()).toBeVisible();
  await shot(owner, "03-recipe");
});

test("owner plans 20 packets and sees the requirement and shortages", async () => {
  await owner.goto("/owner/production/plans/new");
  await owner.getByLabel(/^Product( \*)?$/).selectOption({ label: "Ragi mix" });
  await owner.getByLabel("Target packets").fill("60");
  const requirement = owner.getByRole("row", { name: /Ragi flour/ });
  await expect(requirement).toContainText("12 kg");
  await expect(requirement).toContainText("Short");
  await owner.getByLabel("Target packets").fill("20");
  await expect(requirement).toContainText("4 kg");
  await expect(requirement).toContainText("Enough");
  await owner.getByLabel("Finish by").fill("17:30");
  await owner.getByLabel("Morning team").check();
  await expect(owner.getByText(`1 person gets this order: ${WORKER.name}.`)).toBeVisible();
  await shot(owner, "04-plan-form");
  await owner.getByRole("button", { name: "Save and review" }).click();
  await owner.waitForURL(/plans\/[0-9a-f-]{36}/);
  await shot(owner, "05-plan-review");
  await confirm(owner, "Activate plan", "Activate plan");
  await expect(owner.getByText("Active", { exact: true }).first()).toBeVisible();
  await owner.getByRole("link", { name: "Ragi mix" }).click();
  await owner.waitForURL(/orders\/[0-9a-f-]{36}/);
  orderId = owner.url().split("/").at(-1)!;
  await expectStore("10 kg");
});

test("owner adds a product to the active plan and cancels it again", async () => {
  await owner.goto("/owner/production/plans");
  await owner.getByRole("link", { name: /PLAN-/ }).click();
  await owner.waitForURL(/plans\/[0-9a-f-]{36}/);
  await owner.getByRole("button", { name: "Add product" }).click();
  await dialog(owner).getByLabel(/^Product/).selectOption({ label: "Ragi mix" });
  await dialog(owner).getByLabel("Target packets").fill("5");
  await dialog(owner).getByRole("button", { name: "Add product" }).click();
  await expect(dialog(owner)).toBeHidden();
  const added = owner.getByRole("row", { name: /ORD-2\d{3}-0002/ });
  await expect(added).toContainText("Nobody yet");
  await added.getByRole("link", { name: "Ragi mix" }).click();
  await owner.waitForURL(/orders\/[0-9a-f-]{36}/);
  await confirm(owner, "Cancel order", "Cancel order", "Entered by mistake");
  await expect(owner.getByText("Cancelled because")).toBeVisible();
});

test("employee sees the order but cannot start without material", async ({ browser }) => {
  ({ context: workerContext, page: worker } = await signIn(browser, WORKER, PHONE));
  await expect(worker.getByRole("heading", { name: "Ragi mix" })).toBeVisible();
  await expect(worker.getByText("Waiting for ingredients")).toBeVisible();
  await expectFits(worker);
  await worker.getByRole("link", { name: "View sheet" }).click();
  await expect(worker.getByRole("button", { name: "Start production" })).toHaveCount(0);
});

test("owner issues material in two parts", async () => {
  await owner.goto(`/owner/production/allocation/${orderId}`);
  const quantity = owner.getByLabel("Quantity of Ragi flour to issue");
  await expect(quantity).toHaveValue("4000");
  await quantity.fill("1500");
  await owner.getByRole("button", { name: "Issue material" }).click();
  // The second part follows without a reload: it must be a new issue, not a repeat of the first.
  await expect(quantity).toHaveValue("2500");
  await expect(owner.getByRole("row", { name: /Ragi flour/ }).first()).toContainText("8.5 kg");
  await owner.getByRole("button", { name: "Issue material" }).click();
  await expect(owner.getByText("Everything the recipe needs has been issued.")).toBeVisible();
  // The batch that expires first is empty now, the rest came from the other one.
  await owner.goto("/owner/inventory/batches?view=IN_STOCK");
  await expect(owner.getByRole("row", { name: /SOON-3/ })).toContainText("0 g");
  await expect(owner.getByRole("row", { name: /LATE-7/ })).toContainText("6 kg");
  await owner.goto(`/owner/production/allocation/${orderId}`);
  await shot(owner, "06-allocation");
  await expectStore("6 kg");
});

test("employee reads the sheet, starts and saves a draft", async () => {
  await worker.goto("/employee/dashboard");
  await shot(worker, "07-employee-dashboard");
  await worker.getByRole("link", { name: "Open and start" }).click();
  await expect(worker.getByText("Sieve the flour twice.")).toBeVisible();
  await expect(worker.getByRole("row", { name: /Ragi flour/ })).toContainText("200 g");
  await expect(worker.locator("main")).not.toContainText("₹");
  await expectFits(worker);
  await shot(worker, "08-employee-sheet");
  await worker.getByRole("button", { name: "Start production" }).click();
  await worker.getByRole("link", { name: "Report progress" }).click();

  await worker.getByLabel("Good packets").fill("25");
  await expect(worker.getByText(/more than the 20 packets/)).toBeVisible();
  await expect(worker.getByRole("button", { name: "Send report" })).toBeDisabled();
  await worker.getByLabel("Good packets").fill("15");
  await worker.getByLabel("Rejected packets").fill("2");
  await worker.getByRole("button", { name: "Fill in from recipe" }).click();
  await expect(worker.getByLabel("Used (g)")).toHaveValue("3400");
  await worker.getByLabel("Returned (g)").fill("500");
  await worker.getByLabel("Wasted (g)").fill("100");
  await expect(worker.getByRole("button", { name: "Send report" })).toBeDisabled();
  await worker.getByLabel("Why was it wasted?").fill("Spilled");
  await expect(worker.getByText("0 g left with you")).toBeVisible();
  await expectFits(worker);
  await shot(worker, "09-employee-report");
  await worker.getByRole("button", { name: "Save for later" }).click();
  await expect(worker.getByRole("link", { name: "Continue your draft report" })).toBeVisible();
  await expectFinished(0);
  await expectStore("6 kg");
});

test("a sent report books the material, but its packets are not for sale", async () => {
  await worker.getByRole("link", { name: "Continue your draft report" }).click();
  await expect(worker.getByLabel("Used (g)")).toHaveValue("3400");
  await worker.getByRole("button", { name: "Send report" }).click();
  await dialog(worker).getByRole("button", { name: "Send", exact: true }).dblclick();
  await expect(worker.getByText("Waiting for approval", { exact: true })).toBeVisible();
  await shot(worker, "10-employee-after");
  await expectFinished(0, 15);
  await expectStore("6.5 kg");
  await owner.goto("/owner/sales-handover/new");
  await expect(owner.getByText("There is no finished stock to hand over")).toBeVisible();
  await owner.goto(`/owner/production/orders/${orderId}`);
  await owner.getByRole("button", { name: "Complete order" }).click();
  await expect(dialog(owner).getByText(/still waiting for your decision/)).toBeVisible();
  await expect(dialog(owner).getByRole("button", { name: "Complete order" })).toBeDisabled();
  await dialog(owner).getByRole("button", { name: "Close" }).last().click();
  await worker.goto("/employee/history");
  await expect(worker.getByText("Ragi mix")).toHaveCount(1);
});

test("a rejected report is taken back, and the employee corrects it", async () => {
  await owner.goto(`/owner/production/orders/${orderId}`);
  await confirm(owner, "Reject", "Reject and reverse", "Nothing was spilled");
  await expectFinished(0, 0);
  await expectStore("6 kg");

  await worker.goto(`/employee/orders/${orderId}`);
  await expect(worker.getByText(/The owner rejected this report: Nothing was spilled/)).toBeVisible();
  await worker.getByRole("link", { name: "Correct this report" }).click();
  await expect(worker.getByRole("heading", { name: "Correct your report" })).toBeVisible();
  await expect(worker.getByLabel("Good packets")).toHaveValue("15");
  await expect(worker.getByLabel("Used (g)")).toHaveValue("3400");
  await worker.getByLabel("Wasted (g)").fill("");
  await expect(worker.getByText("100 g left with you")).toBeVisible();
  await expectFits(worker);
  await shot(worker, "10b-employee-correct");
  await worker.getByRole("button", { name: "Send report" }).click();
  await dialog(worker).getByRole("button", { name: "Send", exact: true }).click();
  await expect(worker.getByText(/You corrected it with REP-/)).toBeVisible();
  await expect(worker.getByRole("link", { name: "Correct this report" })).toHaveCount(0);
  await expectFinished(0, 15);
  await expectStore("6.5 kg");
});

test("approval releases the packets, and completing accounts for all material", async () => {
  await owner.goto("/owner/dashboard");
  await expect(owner.getByText("15 of 20").first()).toBeVisible();
  await shot(owner, "11-dashboard");
  await owner.goto(`/owner/production/orders/${orderId}`);
  await expect(owner.getByText("15 packets not for sale yet")).toBeVisible();
  await confirm(owner, "Approve", "Approve report");
  await expectFinished(15);
  await owner.goto(`/owner/production/orders/${orderId}`);
  await owner.getByRole("button", { name: "Complete order" }).click();
  await dialog(owner).getByLabel(/Why are 5 good packets missing/).fill("Flour spilled, day ended");
  const complete = dialog(owner).getByRole("button", { name: "Complete order" });
  await expect(dialog(owner).getByLabel("Returned: Ragi flour")).toHaveValue("100");
  await dialog(owner).getByLabel("Returned: Ragi flour").fill("0");
  await expect(dialog(owner).getByText("100 g still open")).toBeVisible();
  await expect(complete).toBeDisabled();
  await dialog(owner).getByLabel("Wasted: Ragi flour").fill("100");
  await dialog(owner).getByLabel("Why was it wasted?").fill("Spilled at packing");
  await expect(dialog(owner).getByText("Adds up")).toBeVisible();
  await shot(owner, "11b-complete");
  await dialog(owner).getByRole("button", { name: "Complete order" }).click();
  await expect(dialog(owner)).toBeHidden();
  await expect(owner.getByText("Partly completed")).toHaveCount(0);
  await expect(owner.getByRole("button", { name: "Reopen order" })).toBeVisible();
  await expect(owner.getByText("Order completed").first()).toBeVisible();
  // Allocated 4 kg = used 3.4 kg + returned 500 g + wasted 100 g + remaining 0 g.
  const balance = owner.getByRole("table").first().getByRole("row", { name: /Ragi flour/ }).getByRole("cell");
  await expect(balance).toHaveText(["Ragi flour", "4 kg", "4 kg", "3.4 kg", "500 g", "100 g", "0 g", "Adds up"]);
  await expect(owner.getByText("Supplier: SOON-3")).toBeVisible();
  await expect(owner.getByText("Supplier: LATE-7")).toBeVisible();
  await shot(owner, "12-order");
  await expectFinished(15);
  await expectStore("6.5 kg");
});

test("a sales handover lowers finished stock", async () => {
  await owner.goto("/owner/sales-handover/new");
  await owner.getByLabel("Received by").fill("Main shop");
  await owner.getByLabel("Packets of Ragi mix").fill("16");
  await expect(owner.getByText("Only 15 available")).toBeVisible();
  await owner.getByRole("button", { name: "Confirm handover" }).click();
  await expect(owner.getByRole("alert").filter({ hasText: /Ragi mix/ }).first()).toBeVisible();
  await owner.getByLabel("Packets of Ragi mix").fill("10");
  await owner.getByRole("button", { name: "Confirm handover" }).click();
  await owner.waitForURL(/sales-handover\/[0-9a-f-]{36}/);
  await expect(owner.getByText("Confirmed", { exact: true }).first()).toBeVisible();
  await expectFinished(5);
});

test("reports show the day and can be exported", async () => {
  for (const [slug, text] of [
    ["production", "Ragi mix"], ["production-orders", "Flour spilled, day ended"], ["employee-production", WORKER.name], ["product-production", "11.8 %"], ["inventory", "6.5 kg"], ["purchases", "₹210.00"], ["batches", "LATE-7"], ["reconciliation", "All accounted for"], ["batch-trace", "SOON-3"],
    ["consumption", "3.4 kg"], ["wastage", "Spilled at packing"], ["returns", "500 g"], ["finished-goods", "Ragi mix"], ["sales-handovers", "Main shop"],
  ] as const) {
    await owner.goto(`/owner/reports/${slug}`);
    await expect(owner.getByRole("table"), slug).toContainText(text);
  }
  await shot(owner, "13-report");
  const csv = await owner.request.get("/api/reports/wastage?format=csv");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("Spilled");
  const xlsx = await owner.request.get("/api/reports/production?format=xlsx");
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
});

test("employees cannot reach owner data or each other's orders", async ({ browser, playwright }) => {
  await worker.goto("/owner/dashboard");
  await expect(worker).toHaveURL(/employee\/dashboard/);
  for (const path of ["/api/raw-materials", "/api/purchases", "/api/reports/purchases", "/api/employees", "/api/reports/dashboard", "/api/settings", "/api/teams", "/api/material-batches", `/api/production-orders/${orderId}`, "/api/finished-goods"]) {
    expect((await worker.request.get(path)).status(), path).toBe(403);
  }
  const headers = { origin: E2E_URL };
  expect((await worker.request.post(`/api/production-orders/${orderId}/complete`, { headers, data: {} })).status()).toBe(403);
  expect((await worker.request.post(`/api/production-orders/${orderId}/material-issues`, { headers, data: { items: [] } })).status()).toBe(403);

  const other = await signIn(browser, OTHER, PHONE);
  for (const path of [`/api/employee/my-orders/${orderId}`, `/api/production-orders/${orderId}/reports`]) {
    expect((await other.page.request.get(path)).status(), path).toBe(404);
    expect((await worker.request.get(path)).status(), path).toBe(200);
  }
  expect((await other.page.request.post(`/api/production-orders/${orderId}/start`, { headers })).status()).toBe(404);
  await other.page.goto(`/employee/orders/${orderId}`);
  await expect(other.page.getByText("Ragi mix")).toHaveCount(0);
  await other.context.close();

  // Without a session, and from a foreign website with one.
  const anonymous = await playwright.request.newContext({ baseURL: E2E_URL });
  expect((await anonymous.get("/api/products")).status()).toBe(401);
  await anonymous.dispose();
  const foreign = await owner.request.post("/api/suppliers", { headers: { origin: "https://evil.example" }, data: { supplierName: "x" } });
  expect(foreign.status()).toBe(403);
  const broken = await owner.request.post("/api/suppliers", { headers: { ...headers, "content-type": "application/json" }, data: "{not json" });
  expect(broken.status()).toBe(400);
  expect(await broken.text()).not.toMatch(/stack|node_modules|prisma/i);
});

test("every screen opens on desktop and phone without errors", async ({ browser }) => {
  const ids = {
    plan: (await (await owner.request.get("/api/production-plans")).json()).data.rows[0].id, material: (await (await owner.request.get("/api/raw-materials")).json()).data.rows[0].id,
    batch: (await (await owner.request.get("/api/material-batches")).json()).data.rows[0].id, product: (await (await owner.request.get("/api/finished-goods")).json()).data.rows[0].productId,
  };
  const pages = [
    "dashboard", "production/plans", `production/plans/${ids.plan}`, "production/plans/new", "production/allocation", "production/orders", `production/orders/${orderId}`, `production/orders/${orderId}/sheet`,
    "inventory/raw-materials", `inventory/raw-materials/${ids.material}`, "inventory/batches", `inventory/batches/${ids.batch}`, "inventory/ledger", "purchases", "purchases/new", "products", "recipes", "finished-goods", `finished-goods/${ids.product}`, "sales-handover", "sales-handover/new",
    "employees", "teams", "suppliers", "reports", "reports/consumption", "reports/reconciliation", "reports/batches", "reports/batch-trace", "settings", "settings/audit-log",
  ];
  const phone = await signIn(browser, OWNER, PHONE);
  // Two tabs per size, so that this does not take minutes.
  const visit = async (small: boolean, todo: string[]) => {
    const page = await watched(small ? phone.context : ownerContext);
    for (let path; (path = todo.shift()); ) {
      const response = await page.goto(`/owner/${path}`);
      expect(response!.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
      if (small) await expectFits(page);
      await picture(page, small, path);
    }
    await page.close();
  };
  const picture = async (page: Page, small: boolean, path: string) => {
    if (small && ["dashboard", `production/orders/${orderId}`, "settings", "production/orders"].includes(path)) await shot(page, `phone-${path.split("/")[1] ?? path}${path.length > 40 ? "-detail" : ""}`);
    if (!small && ["settings", "reports", "production/orders", "inventory/ledger", "inventory/raw-materials", "settings/audit-log"].includes(path)) await shot(page, `desk-${path.replaceAll("/", "-")}`);
  };
  const [wide, narrow] = [[...pages], [...pages]];
  await Promise.all([visit(false, wide), visit(false, wide), visit(true, narrow), visit(true, narrow)]);
  await phone.context.close();
  for (const path of ["dashboard", "orders", "orders?scope=done", `orders/${orderId}`, "history", "profile"]) {
    await worker.goto(`/employee/${path}`);
    await expect(worker.getByRole("heading", { level: 1 }), path).toBeVisible();
    await expectFits(worker);
  }
  await worker.getByRole("button", { name: /sign out|log out/i }).first().click();
  await expect(worker).toHaveURL(/login/);
  await worker.goto("/employee/dashboard");
  await expect(worker).toHaveURL(/login/);
  expect(problems).toEqual([]);
});

test("all balances match their ledgers at the end", () => {
  const output = execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/reconcile.ts"], { env: { ...process.env, DATABASE_URL: urlFor(E2E_DATABASE) }, encoding: "utf8" });
  expect(output).toContain("All stock balances match");
});
